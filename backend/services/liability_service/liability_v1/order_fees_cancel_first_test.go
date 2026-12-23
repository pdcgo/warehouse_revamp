package liability_v1_test

import (
	"context"
	"slices"
	"testing"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// ordering-is-each-services-job (docs/technical/event_architecture/context_decision.md), backlog #549 — the order's
// placement and its cancel ride two topics with no ordering key, so the cancel can arrive FIRST and find no fee to
// reverse. Liability keeps every cancel (liability_order_cancels) before it reads what was charged, and a placement that
// arrives after it charges its fees and reverses them at once, named by the canceller: a cancelled order is never left
// charged.

// placer is the person who placed the order — the fees name them; the reversals name the canceller.
const placer uint64 = 41

func placedBy(orderID uint64) liability_v1.PlacedOrder {
	order := anOrder(orderID)
	order.ActorID = placer

	return order
}

// cfLeg is what a reader sees of one leg on the selling team's side — everything but its ids and its timestamp.
type cfLeg struct {
	Counterparty uint64
	SourceType   string
	Amount       float64
	Reversal     bool
	ActorID      uint64
	IsOverride   bool
}

// cfLegsOf is the selling team's legs of the order, in a stable order (counterparty, then fee before its reversal).
func cfLegsOf(t *testing.T, db *gorm.DB, orderID uint64) []cfLeg {
	t.Helper()

	var rows []liability_service_models.LiabilityLog

	err := db.
		Where("team_id = ? AND source_id = ?", selling, orderID).
		Where("source_type IN ?", []string{"order_fee", "product_fee"}).
		Find(&rows).
		Error
	if err != nil {
		t.Fatalf("order %d: read the legs: %v", orderID, err)
	}

	out := make([]cfLeg, 0, len(rows))
	for _, row := range rows {
		out = append(out, cfLeg{
			Counterparty: row.CounterpartyID,
			SourceType:   row.SourceType,
			Amount:       row.Amount,
			Reversal:     row.Reversal,
			ActorID:      row.ActorID,
			IsOverride:   row.IsOverride,
		})
	}

	slices.SortFunc(out, func(a, b cfLeg) int {
		if a.Counterparty != b.Counterparty {
			if a.Counterparty < b.Counterparty {
				return -1
			}

			return 1
		}

		if a.Reversal == b.Reversal {
			return 0
		}

		if !a.Reversal {
			return -1
		}

		return 1
	})

	return out
}

// cfWantRefunded fails unless both fees of anOrder were charged by the placer and reversed by the canceller, once each,
// and both balances are back at 0.
func cfWantRefunded(t *testing.T, db *gorm.DB, orderID uint64, override bool, what string) {
	t.Helper()

	legs := cfLegsOf(t, db, orderID)

	want := []cfLeg{
		{Counterparty: productOwner, SourceType: "product_fee", Amount: -72000, ActorID: placer},
		{Counterparty: productOwner, SourceType: "product_fee", Amount: 72000, Reversal: true, ActorID: canceller,
			IsOverride: override},
		{Counterparty: warehouse, SourceType: "order_fee", Amount: -12000, ActorID: placer},
		{Counterparty: warehouse, SourceType: "order_fee", Amount: 12000, Reversal: true, ActorID: canceller,
			IsOverride: override},
	}

	if !slices.Equal(legs, want) {
		t.Fatalf("%s: the selling team's legs\n got  %+v\n want %+v", what, legs, want)
	}

	if got := balanceOf(t, db, warehouse, selling); got != 0 {
		t.Fatalf("%s: the warehouse is still owed %v", what, got)
	}

	if got := balanceOf(t, db, productOwner, selling); got != 0 {
		t.Fatalf("%s: the product owner is still owed %v", what, got)
	}
}

// A CANCEL FIRST IS KEPT, AND THE LATE PLACEMENT REVERSES WHAT IT CHARGES — both fees posted by the placer, both
// reversed by the canceller with the cancel's override flag, both balances back at 0.
func TestOrderFeesCancelFirst_TheLatePlacementReversesEveryFee(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	err := svc.ReverseOrder(context.Background(), selling, 412, canceller, true)
	if err != nil {
		t.Fatalf("the cancel: %v", err)
	}

	if legs := cfLegsOf(t, db, 412); len(legs) != 0 {
		t.Fatalf("the cancel alone wrote %+v — there is nothing charged yet", legs)
	}

	err = svc.ChargeOrder(context.Background(), placedBy(412))
	if err != nil {
		t.Fatalf("the late placement: %v", err)
	}

	cfWantRefunded(t, db, 412, true, "cancel, then placed")
}

// WHICHEVER ARRIVES FIRST, THE SAME LEDGER — order 412 placed then cancelled, 413 cancelled first: the same legs.
func TestOrderFeesCancelFirst_EitherArrivalOrderEndsTheSame(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)
	ctx := context.Background()

	err := svc.ChargeOrder(ctx, placedBy(412))
	if err != nil {
		t.Fatalf("412 placed: %v", err)
	}

	err = svc.ReverseOrder(ctx, selling, 412, canceller, false)
	if err != nil {
		t.Fatalf("412 cancelled: %v", err)
	}

	err = svc.ReverseOrder(ctx, selling, 413, canceller, false)
	if err != nil {
		t.Fatalf("413 cancelled: %v", err)
	}

	err = svc.ChargeOrder(ctx, placedBy(413))
	if err != nil {
		t.Fatalf("413 placed: %v", err)
	}

	inOrder := cfLegsOf(t, db, 412)
	cancelFirst := cfLegsOf(t, db, 413)

	if len(inOrder) != 4 || !slices.Equal(inOrder, cancelFirst) {
		t.Fatalf("the two arrival orders differ\n in order     %+v\n cancel first %+v", inOrder, cancelFirst)
	}
}

// EVERY REDELIVERY IS SAFE, in any order — the cancel twice before the placement, the placement twice after, the cancel
// once more: each fee charged once and reversed once.
func TestOrderFeesCancelFirst_EveryRedeliveryIsSafe(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)
	ctx := context.Background()

	steps := []func() error{
		func() error { return svc.ReverseOrder(ctx, selling, 412, canceller, false) },
		func() error { return svc.ReverseOrder(ctx, selling, 412, canceller, false) },
		func() error { return svc.ChargeOrder(ctx, placedBy(412)) },
		func() error { return svc.ChargeOrder(ctx, placedBy(412)) },
		func() error { return svc.ReverseOrder(ctx, selling, 412, canceller, false) },
		func() error { return svc.ChargeOrder(ctx, placedBy(412)) },
	}

	for i, step := range steps {
		err := step()
		if err != nil {
			t.Fatalf("delivery %d: %v", i, err)
		}
	}

	cfWantRefunded(t, db, 412, false, "after every redelivery")
}

// THE CANCEL LANDS BETWEEN TWO FEES — the warehouse fee posted, the product fee not yet (each fee is its own
// transaction). The cancel reverses the one it finds; the placement then posts the product fee and, reading the kept
// cancel, reverses it too. Without that read the product owner stays owed for a cancelled order.
func TestOrderFeesCancelFirst_AFeePostedAfterTheCancelIsReversed(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)
	ctx := context.Background()

	// The placement's first fee, exactly as chargeWarehouseFee posts it.
	_, err := svc.PostEntry(ctx, nil, liability_v1.Posting{
		DebtorTeamID: selling, CreditorTeamID: warehouse, Amount: 12000,
		SourceType: liability_v1.SourceTypeOrderFee, SourceID: 412, ActorID: placer,
	})
	if err != nil {
		t.Fatalf("the placement's warehouse fee: %v", err)
	}

	err = svc.ReverseOrder(ctx, selling, 412, canceller, false)
	if err != nil {
		t.Fatalf("the cancel: %v", err)
	}

	if got := balanceOf(t, db, warehouse, selling); got != 0 {
		t.Fatalf("the cancel left the warehouse owed %v", got)
	}

	err = svc.ChargeOrder(ctx, placedBy(412))
	if err != nil {
		t.Fatalf("the rest of the placement: %v", err)
	}

	cfWantRefunded(t, db, 412, false, "a fee after the cancel")
}

// THE CANCEL IS KEPT ONCE — the first delivery's actor; a redelivery keeps nothing new.
func TestOrderFeesCancelFirst_TheFirstCancelIsTheOneKept(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)
	ctx := context.Background()

	err := svc.ReverseOrder(ctx, selling, 412, canceller, true)
	if err != nil {
		t.Fatalf("the cancel: %v", err)
	}

	err = svc.ReverseOrder(ctx, selling, 412, canceller+1, false)
	if err != nil {
		t.Fatalf("the cancel again: %v", err)
	}

	var kept []liability_service_models.LiabilityOrderCancel

	err = db.Where("order_id = ?", 412).Find(&kept).Error
	if err != nil {
		t.Fatalf("read the kept cancel: %v", err)
	}

	if len(kept) != 1 || kept[0].TeamID != selling || kept[0].ActorID != canceller || !kept[0].IsOverride {
		t.Fatalf("kept %+v, want the first cancel only — team %d, by %d, an override", kept, selling, canceller)
	}

	err = svc.ChargeOrder(ctx, placedBy(412))
	if err != nil {
		t.Fatalf("the late placement: %v", err)
	}

	cfWantRefunded(t, db, 412, true, "two cancels, then placed")
}

// A CANCEL NAMING ANOTHER TEAM is not this order's cancel: the placement of the order's own selling team charges as
// ever, and nothing is reversed.
func TestOrderFeesCancelFirst_ACancelOfAnotherTeamIsNotApplied(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)
	ctx := context.Background()

	err := svc.ReverseOrder(ctx, selling+100, 412, canceller, false)
	if err != nil {
		t.Fatalf("the foreign cancel: %v", err)
	}

	err = svc.ChargeOrder(ctx, placedBy(412))
	if err != nil {
		t.Fatalf("the placement: %v", err)
	}

	if got := balanceOf(t, db, warehouse, selling); got != 12000 {
		t.Fatalf("the warehouse is owed %v, want the order's 12000 still charged", got)
	}

	if got := balanceOf(t, db, productOwner, selling); got != 72000 {
		t.Fatalf("the product owner is owed %v, want the line's 72000 still charged", got)
	}
}
