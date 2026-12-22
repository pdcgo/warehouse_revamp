package financial_account_v1_test

import (
	"context"
	"fmt"
	"math"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
)

// THE ACCOUNT-ONLY SHIPPING (#450): the courier costs two listeners post straight onto an account with no Biaya record —
// a warehouse transfer's (TransferShippingHandler) and a *Kami bayar* parcel's (CustomShipmentShippingHandler) — summed
// over a window of Jakarta days, as a positive cost. Every row below is posted through its REAL listener.

// fstAt is a moment on the Jakarta clock.
func fstAt(day string, hour, minute int) time.Time {
	at, err := time.ParseInLocation("2006-01-02", day, jakarta)
	if err != nil {
		panic(err)
	}

	return at.Add(time.Duration(hour)*time.Hour + time.Duration(minute)*time.Minute)
}

func fstTransfer(team, transfer, account uint64, amount float64, at time.Time) *eventsv1.Event {
	return &eventsv1.Event{
		EventId:     fmt.Sprintf("fst-transfer-created:%d", transfer),
		OccurredAt:  timestamppb.New(at),
		AggregateId: fmt.Sprintf("warehouse-transfer:%d", transfer),
		Message: &eventsv1.Event_WarehouseTransferCreated{WarehouseTransferCreated: &eventsv1.WarehouseTransferCreated{
			TransferId: transfer, TeamId: team, FromWarehouseId: teamB + 10, ToWarehouseId: teamB + 11,
			FinanceAccountId: account, Amount: amount, ActorId: ani, CreatedAtUnix: at.Unix(),
		}},
	}
}

func fstTransferEdited(team, transfer, account uint64, oldAmount, newAmount float64, at time.Time) *eventsv1.Event {
	return &eventsv1.Event{
		EventId:     fmt.Sprintf("fst-transfer-updated:%d", transfer),
		OccurredAt:  timestamppb.New(at),
		AggregateId: fmt.Sprintf("warehouse-transfer:%d", transfer),
		Message: &eventsv1.Event_WarehouseTransferUpdated{WarehouseTransferUpdated: &eventsv1.WarehouseTransferUpdated{
			TransferId: transfer, TeamId: team, OldFinanceAccountId: account, NewFinanceAccountId: account,
			OldAmount: oldAmount, NewAmount: newAmount, ActorId: ani, UpdatedAtUnix: at.Unix(),
		}},
	}
}

func fstTransferCancelled(team, transfer, account uint64, amount float64, at time.Time) *eventsv1.Event {
	return &eventsv1.Event{
		EventId:     fmt.Sprintf("fst-transfer-cancelled:%d", transfer),
		OccurredAt:  timestamppb.New(at),
		AggregateId: fmt.Sprintf("warehouse-transfer:%d", transfer),
		Message: &eventsv1.Event_WarehouseTransferCancelled{WarehouseTransferCancelled: &eventsv1.WarehouseTransferCancelled{
			TransferId: transfer, TeamId: team, FinanceAccountId: account,
			Amount: amount, ActorId: ani, CancelledAtUnix: at.Unix(),
		}},
	}
}

func fstParcel(team, parcel, account uint64, amount float64, at time.Time) *eventsv1.Event {
	return &eventsv1.Event{
		EventId:     fmt.Sprintf("fst-parcel-created:%d", parcel),
		OccurredAt:  timestamppb.New(at),
		AggregateId: fmt.Sprintf("custom-shipment:%d", parcel),
		Message: &eventsv1.Event_CustomShipmentCreated{CustomShipmentCreated: &eventsv1.CustomShipmentCreated{
			CustomShipmentId: parcel, TeamId: team, WarehouseId: teamB + 10,
			Kind:  inventoryv1.CustomShipmentKind_CUSTOM_SHIPMENT_KIND_SAMPLE,
			Payer: inventoryv1.CustomShipmentPayer_CUSTOM_SHIPMENT_PAYER_TEAM, FinanceAccountId: account, Amount: amount,
			ActorId: ani, CreatedAtUnix: at.Unix(),
		}},
	}
}

// fstBiaya is a Biaya expense of type Transport — shipping-like money the Expenses screen DOES hold, so the financial
// report reads it from Biaya and this read must never count it.
func fstBiaya(team, expense, account uint64, amount float64, on string) *eventsv1.Event {
	return &eventsv1.Event{
		EventId:     fmt.Sprintf("fst-expense-created:%d", expense),
		OccurredAt:  timestamppb.Now(),
		AggregateId: fmt.Sprintf("expense:%d", expense),
		Message: &eventsv1.Event_ExpenseCreated{ExpenseCreated: &eventsv1.ExpenseCreated{
			ExpenseId: expense, TeamId: team, Kind: expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL,
			Type: expensev1.ExpenseType_EXPENSE_TYPE_TRANSPORT, FinanceAccountId: account, Amount: amount,
			OccurredOn: on, ActorId: ani, CreatedAtUnix: time.Now().Unix(),
		}},
	}
}

func fstDeliver(t *testing.T, handler func(context.Context, *eventsv1.Event) error, event *eventsv1.Event) {
	t.Helper()

	err := handler(context.Background(), event)
	if err != nil {
		t.Fatalf("deliver %s: %v", event.GetEventId(), err)
	}
}

// fstSeed: team A's May, with its edges, its Biaya and another team's shipping.
func fstSeed(t *testing.T) *financial_account_v1.Service {
	t.Helper()

	db := san_testdb.DB(t)
	svc := newService(t, db)

	bank := mustCreate(t, svc, bca(teamA, "BCA Ongkir", "7700112233", 0))
	box := mustCreate(t, svc, cash(teamA, "Kas Ongkir", 0))
	theirs := mustCreate(t, svc, cash(teamB, "Kas B", 0))

	transfers := svc.TransferShippingHandler()
	parcels := svc.CustomShipmentShippingHandler()
	expenses := svc.ExpensePaymentHandler()

	// Counted in May: a transfer's 50 000 on the 10th, edited up to 65 000 on the 12th (+15 000); a parcel's 30 000 on
	// the 11th; a transfer of 40 000 on the 13th cancelled on the 14th (nets to 0); the window's two edges — 19 000 at
	// 00:30 WIB on 1 May and 17 000 at 23:30 WIB on 31 May.
	fstDeliver(t, transfers, fstTransfer(teamA, 701, bank.GetId(), 50_000, fstAt("2026-05-10", 10, 0)))
	fstDeliver(t, transfers, fstTransferEdited(teamA, 701, bank.GetId(), 50_000, 65_000, fstAt("2026-05-12", 9, 0)))
	fstDeliver(t, parcels, fstParcel(teamA, 702, box.GetId(), 30_000, fstAt("2026-05-11", 14, 0)))
	fstDeliver(t, transfers, fstTransfer(teamA, 703, bank.GetId(), 40_000, fstAt("2026-05-13", 8, 0)))
	fstDeliver(t, transfers, fstTransferCancelled(teamA, 703, bank.GetId(), 40_000, fstAt("2026-05-14", 8, 0)))
	fstDeliver(t, transfers, fstTransfer(teamA, 704, bank.GetId(), 19_000, fstAt("2026-05-01", 0, 30)))
	fstDeliver(t, transfers, fstTransfer(teamA, 705, bank.GetId(), 17_000, fstAt("2026-05-31", 23, 30)))

	// Outside May: 23:30 WIB on 30 April and 00:30 WIB on 1 June — the next Jakarta day, its UTC date still 31 May.
	fstDeliver(t, transfers, fstTransfer(teamA, 706, bank.GetId(), 11_000, fstAt("2026-04-30", 23, 30)))
	fstDeliver(t, parcels, fstParcel(teamA, 707, box.GetId(), 13_000, fstAt("2026-06-01", 0, 30)))

	// A Biaya expense on the same account, in May — an `expense` row too, but Biaya's: never counted here.
	fstDeliver(t, expenses, fstBiaya(teamA, 8_901, bank.GetId(), 70_000, "2026-05-11"))

	// Money that is not an expense, with no Biaya id either: an account opened with 500 000 on 5 May — an
	// `opening_balance` row in the window that the read must leave out by its TYPE.
	opened := cash(teamA, "Kas Modal", 500_000)
	opened.on = "2026-05-05"
	mustCreate(t, svc, opened)

	// Another team's transfer shipping in May.
	fstDeliver(t, transfers, fstTransfer(teamB, 708, theirs.GetId(), 99_000, fstAt("2026-05-15", 12, 0)))

	return svc
}

func shippingTotal(t *testing.T, svc *financial_account_v1.Service, team uint64, from, to string) float64 {
	t.Helper()

	res, err := svc.FinancialAccountShippingTotal(context.Background(), connect.NewRequest(&financial_accountv1.FinancialAccountShippingTotalRequest{
		TeamId: team,
		From:   from,
		To:     to,
	}))
	if err != nil {
		t.Fatalf("FinancialAccountShippingTotal(team=%d, %s..%s): %v", team, from, to, err)
	}

	return res.Msg.GetAmount()
}

func wantShipping(t *testing.T, svc *financial_account_v1.Service, team uint64, from, to string, want float64) {
	t.Helper()

	got := shippingTotal(t, svc, team, from, to)
	if !san_money.Equal(got, want) {
		t.Fatalf("team %d shipping %s..%s = %v, want %v", team, from, to, got, want)
	}
}

// A transfer's shipping and a parcel's are counted, as a POSITIVE cost; the Biaya expense on the same account is not.
func TestFinancialAccountShippingTotal_CountsTheTransfersAndTheParcelsNeverABiayaExpense(t *testing.T) {
	svc := fstSeed(t)

	// 50 000 + 15 000 + 30 000 + (40 000 − 40 000) + 19 000 + 17 000 — the 70 000 Biaya Transport is not in it.
	wantShipping(t, svc, teamA, "2026-05-01", "2026-05-31", 131_000)

	// The Biaya expense's own day: the parcel's 30 000 alone.
	wantShipping(t, svc, teamA, "2026-05-11", "2026-05-11", 30_000)
	// A transfer's day and its edit's day.
	wantShipping(t, svc, teamA, "2026-05-10", "2026-05-10", 50_000)
	wantShipping(t, svc, teamA, "2026-05-12", "2026-05-12", 15_000)
}

// A CANCEL's money back nets against its transfer — each on its own day.
func TestFinancialAccountShippingTotal_ACancelNetsOnItsOwnDay(t *testing.T) {
	svc := fstSeed(t)

	wantShipping(t, svc, teamA, "2026-05-13", "2026-05-13", 40_000)
	wantShipping(t, svc, teamA, "2026-05-14", "2026-05-14", -40_000)
	wantShipping(t, svc, teamA, "2026-05-13", "2026-05-14", 0)

	// …and the net zero is +0, never −0 (a total negated after its sum): a screen formats −0 as "-0".
	got := shippingTotal(t, svc, teamA, "2026-05-13", "2026-05-14")
	if math.Signbit(got) {
		t.Fatalf("a net zero reads %v, want +0", got)
	}
}

// A row outside the window is not counted: the window's edges are Jakarta midnights, its last day in full.
func TestFinancialAccountShippingTotal_TheWindowIsJakartaDays(t *testing.T) {
	svc := fstSeed(t)

	wantShipping(t, svc, teamA, "2026-04-30", "2026-04-30", 11_000)
	wantShipping(t, svc, teamA, "2026-06-01", "2026-06-01", 13_000)
	wantShipping(t, svc, teamA, "2026-05-31", "2026-05-31", 17_000)
	wantShipping(t, svc, teamA, "2026-05-01", "2026-05-01", 19_000)
	wantShipping(t, svc, teamA, "2026-03-01", "2026-03-31", 0)
}

// Another team's shipping is never counted — and reads as its own team's.
func TestFinancialAccountShippingTotal_NeverCountsAnotherTeams(t *testing.T) {
	svc := fstSeed(t)

	wantShipping(t, svc, teamB, "2026-05-01", "2026-05-31", 99_000)
	wantShipping(t, svc, teamA, "2026-05-15", "2026-05-15", 0)
	wantShipping(t, svc, 9_999, "2026-05-01", "2026-05-31", 0)
}

// A window that is not two days in order is refused — the handler is called in-process with no interceptor.
func TestFinancialAccountShippingTotal_RefusesABadWindow(t *testing.T) {
	svc := newService(t, san_testdb.DB(t))

	for _, w := range [][2]string{{"2026-02-31", "2026-03-01"}, {"2026-03-01", ""}, {"2026-03-02", "2026-03-01"}} {
		_, err := svc.FinancialAccountShippingTotal(context.Background(), connect.NewRequest(&financial_accountv1.FinancialAccountShippingTotalRequest{
			TeamId: teamA,
			From:   w[0],
			To:     w[1],
		}))
		if connectCode(t, err) != connect.CodeInvalidArgument {
			t.Fatalf("window %v: err = %v, want InvalidArgument", w, err)
		}

		want := "bad_day"
		if w[0] == "2026-03-02" {
			want = "shipping_window_backwards"
		}

		wantRefusal(t, err, want)
	}
}
