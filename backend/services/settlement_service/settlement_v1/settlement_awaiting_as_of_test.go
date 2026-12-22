package settlement_v1_test

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// *Belum cair* AS OF A DAY (#450): the tab's `total_initial_total` as it stood at the end of a past day, read from the
// log by the day each row was POSTED (posted-on-buckets-the-report).

// aaoStep is one row of a fixture order, posted through the real write path and then stamped with the day it was
// posted — `posted_on` is the column default, so a past day is written back after the insert. `reverses` is a 1-based
// earlier step of the same order; `cancel` posts the sale's cancel (CancelSale, the order's own path).
type aaoStep struct {
	typ      settlementv1.SettlementType
	change   float64
	reverses int
	cancel   bool
	postedOn string
	occurred string
}

func aaoSale(amount float64, postedOn string) aaoStep {
	return aaoStep{typ: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL, change: -amount, postedOn: postedOn}
}

func aaoFund(amount float64, postedOn string) aaoStep {
	return aaoStep{typ: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, change: amount, postedOn: postedOn}
}

func aaoOrder(t *testing.T, db *gorm.DB, svc *settlement_v1.Service, teamID, orderID uint64, steps ...aaoStep) {
	t.Helper()

	ids := make([]uint64, 0, len(steps))

	for i, step := range steps {
		occurred := step.occurred
		if occurred == "" {
			occurred = step.postedOn
		}

		var (
			res settlement_v1.PostResult
			err error
		)

		if step.cancel {
			res, err = svc.CancelSale(context.Background(), settlement_v1.CancelInput{
				TeamID: teamID, ShopID: aaoShop, OrderID: orderID,
				UniqueID: fmt.Sprintf("aao-%d-%d", orderID, i), OccurredOn: occurred,
			})
		} else {
			in := settlement_v1.PostInput{
				TeamID:         teamID,
				ShopID:         aaoShop,
				OrderID:        orderID,
				UniqueID:       fmt.Sprintf("aao-%d-%d", orderID, i),
				SettlementType: step.typ,
				SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL,
				Change:         step.change,
				OccurredOn:     occurred,
			}

			if step.reverses != 0 {
				in.ReversesID = ids[step.reverses-1]
			}

			res, err = post(t, svc, in)
		}

		if err != nil {
			t.Fatalf("order %d step %d: %v", orderID, i+1, err)
		}

		ids = append(ids, res.Entry.ID)

		err = db.Exec(`UPDATE settlement_logs SET posted_on = CAST(? AS date) WHERE id = ?`, step.postedOn, res.Entry.ID).Error
		if err != nil {
			t.Fatalf("order %d step %d: stamp posted_on: %v", orderID, i+1, err)
		}
	}
}

// The orders, each a case, all of `team` but F. Sales in distinct hundreds of thousands so a wrong member shows.
const (
	aaoPaidLater   uint64 = 301 // sold 04-01, paid out 04-10
	aaoNeverPaid   uint64 = 302 // sold 04-01, never paid out
	aaoSoldLater   uint64 = 303 // sold 04-08
	aaoCancelled   uint64 = 304 // sold 04-01, cancelled 04-03
	aaoReversed    uint64 = 305 // sold 04-01, paid 04-02, the payout reversed 04-06
	aaoOtherTeam   uint64 = 306 // another team's, sold 04-01, never paid out
	aaoPostedLate  uint64 = 307 // sold 04-01, a payout the platform dated 04-01 but POSTED 04-04
	aaoOtherTeamID uint64 = 3
	aaoShop        uint64 = 30
)

func aaoSeed(t *testing.T) (*settlement_v1.Service, *gorm.DB) {
	t.Helper()

	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	aaoOrder(t, db, svc, team, aaoPaidLater, aaoSale(100_000, "2026-04-01"), aaoFund(95_000, "2026-04-10"))
	aaoOrder(t, db, svc, team, aaoNeverPaid, aaoSale(200_000, "2026-04-01"))
	aaoOrder(t, db, svc, team, aaoSoldLater, aaoSale(300_000, "2026-04-08"))
	aaoOrder(t, db, svc, team, aaoCancelled, aaoSale(400_000, "2026-04-01"),
		aaoStep{cancel: true, postedOn: "2026-04-03"})
	aaoOrder(t, db, svc, team, aaoReversed, aaoSale(500_000, "2026-04-01"), aaoFund(490_000, "2026-04-02"),
		aaoStep{typ: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, change: -490_000, reverses: 2, postedOn: "2026-04-06"})
	aaoOrder(t, db, svc, aaoOtherTeamID, aaoOtherTeam, aaoSale(600_000, "2026-04-01"))

	late := aaoFund(690_000, "2026-04-04")
	late.occurred = "2026-04-01"
	aaoOrder(t, db, svc, team, aaoPostedLate, aaoSale(700_000, "2026-04-01"), late)

	return svc, db
}

func awaitingAsOf(t *testing.T, svc *settlement_v1.Service, teamID uint64, day string) float64 {
	t.Helper()

	res, err := svc.OrderSettlementAwaitingAsOf(context.Background(), connect.NewRequest(&settlementv1.OrderSettlementAwaitingAsOfRequest{
		TeamId: teamID,
		Day:    day,
	}))
	if err != nil {
		t.Fatalf("OrderSettlementAwaitingAsOf(team=%d, %s): %v", teamID, day, err)
	}

	return res.Msg.GetTotalInitialTotal()
}

func wantAwaiting(t *testing.T, svc *settlement_v1.Service, day string, want float64) {
	t.Helper()

	got := awaitingAsOf(t, svc, team, day)
	if !san_money.Equal(got, want) {
		t.Fatalf("Belum cair at the end of %s = %v, want %v", day, got, want)
	}
}

// THE TWIN: at today the read IS the tab — the list's *Belum cair* `total_initial_total` on the same fixture.
func TestOrderSettlementAwaitingAsOf_TodayEqualsTheTabsTotal(t *testing.T) {
	svc, db := aaoSeed(t)

	var today string

	err := db.Raw(`SELECT CAST(CURRENT_DATE AS text)`).Scan(&today).Error
	if err != nil {
		t.Fatal(err)
	}

	for _, teamID := range []uint64{team, aaoOtherTeamID} {
		tab := list(t, svc, &settlementv1.OrderSettlementListRequest{
			TeamId: teamID,
			Filter: &settlementv1.OrderSettlementListFilter{Tab: settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_AWAITING},
		})

		got := awaitingAsOf(t, svc, teamID, today)
		if !san_money.Equal(got, tab.GetTotalInitialTotal()) {
			t.Fatalf("team %d today: as-of %v, the tab %v", teamID, got, tab.GetTotalInitialTotal())
		}
	}

	// The figure itself, so the twin cannot pass by both reading nothing: B 200 000 · C 300 000 · E 500 000.
	wantAwaiting(t, svc, today, 1_000_000)
}

// AN ORDER PAID OUT AFTER THE DAY is still awaiting at the day; one SOLD after it is not there yet.
func TestOrderSettlementAwaitingAsOf_PaidAfterStillCountsSoldAfterDoesNot(t *testing.T) {
	svc, _ := aaoSeed(t)

	// 04-05: A (paid 04-10) and B; C is sold 04-08; D cancelled 04-03; E paid 04-02; G's payout posted 04-04.
	wantAwaiting(t, svc, "2026-04-05", 100_000+200_000)
	// 04-10: A's payout posted — out; C sold 04-08 — in; E's payout reversed 04-06 — back in.
	wantAwaiting(t, svc, "2026-04-10", 200_000+300_000+500_000)
}

// A CANCEL posted by the day zeroes the sale; the day before it, the sale is awaiting.
func TestOrderSettlementAwaitingAsOf_ACancelZeroesTheSaleFromItsDay(t *testing.T) {
	svc, _ := aaoSeed(t)

	// 04-02: A, B, D (cancel not yet), G (its payout posted 04-04); E is paid.
	wantAwaiting(t, svc, "2026-04-02", 100_000+200_000+400_000+700_000)
	// 04-03: D's cancel posted.
	wantAwaiting(t, svc, "2026-04-03", 100_000+200_000+700_000)
}

// A PAYOUT REVERSED after the day still paid the order out at the day; from the reversal's day it is awaiting again.
func TestOrderSettlementAwaitingAsOf_AReversalCountsFromTheDayItWasPosted(t *testing.T) {
	svc, _ := aaoSeed(t)

	wantAwaiting(t, svc, "2026-04-05", 100_000+200_000)
	wantAwaiting(t, svc, "2026-04-06", 100_000+200_000+500_000)
}

// THE DAY IS posted_on, never occurred_on: G's payout dated 04-01 by the platform but posted 04-04 leaves G awaiting
// through 04-03, as the tab showed it.
func TestOrderSettlementAwaitingAsOf_ThePayoutCountsFromItsPostedDay(t *testing.T) {
	svc, _ := aaoSeed(t)

	wantAwaiting(t, svc, "2026-04-03", 100_000+200_000+700_000)
	wantAwaiting(t, svc, "2026-04-04", 100_000+200_000)
}

// ANOTHER TEAM'S ORDER is never summed — and reads as its own team's.
func TestOrderSettlementAwaitingAsOf_NeverSumsAnotherTeamsOrders(t *testing.T) {
	svc, _ := aaoSeed(t)

	got := awaitingAsOf(t, svc, aaoOtherTeamID, "2026-04-05")
	if !san_money.Equal(got, 600_000) {
		t.Fatalf("the other team at 04-05 = %v, want its own 600000", got)
	}

	wantAwaiting(t, svc, "2026-03-31", 0)
}

// A day that matches the pattern but is not a day is refused — the handler is called in-process with no interceptor.
func TestOrderSettlementAwaitingAsOf_RefusesANonDay(t *testing.T) {
	svc := settlement_v1.NewService(san_testdb.DB(t), nil, nil, nil, nil, nil, nil)

	for _, day := range []string{"2026-02-31", "", "20260301"} {
		_, err := svc.OrderSettlementAwaitingAsOf(context.Background(), connect.NewRequest(&settlementv1.OrderSettlementAwaitingAsOfRequest{
			TeamId: team,
			Day:    day,
		}))

		var connectErr *connect.Error
		if !errors.As(err, &connectErr) || connectErr.Code() != connect.CodeInvalidArgument {
			t.Fatalf("day %q: err = %v, want InvalidArgument", day, err)
		}

		wantRefusal(t, err, "bad_date")
	}
}
