package liability_v1_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

func positionAsOf(t *testing.T, svc *liability_v1.Service, teamID uint64, day string) *liabilityv1.LiabilityPositionAsOfResponse {
	t.Helper()

	res, err := svc.LiabilityPositionAsOf(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPositionAsOfRequest{
		TeamId: teamID,
		Day:    day,
	}))
	if err != nil {
		t.Fatalf("LiabilityPositionAsOf(team=%d, %s): %v", teamID, day, err)
	}

	return res.Msg
}

func wantTiles(t *testing.T, label string, got *liabilityv1.LiabilityPositionAsOfResponse, receivable, payable float64) {
	t.Helper()

	if !san_money.Equal(got.GetTotalReceivable(), receivable) || !san_money.Equal(got.GetTotalPayable(), payable) {
		t.Fatalf("%s: receivable %v payable %v, want %v / %v",
			label, got.GetTotalReceivable(), got.GetTotalPayable(), receivable, payable)
	}
}

// wibAt is a moment on the Jakarta clock — the calendar a liability day is read on.
func wibAt(day string, hour, minute int) time.Time {
	at, err := time.ParseInLocation("2006-01-02", day, wib)
	if err != nil {
		panic(err)
	}

	return at.Add(time.Duration(hour)*time.Hour + time.Duration(minute)*time.Minute)
}

// One ledger, read at several days' ends. The selling team (2) owes the warehouse (900) in two steps; team 7 owes the
// selling team, once late on 15 March WIB and once just after that Jakarta midnight; team 8 owed it and was squared
// by a reversal; and the warehouse has a pair of its own with team 50 that the selling team must never read.
func seedPositionHistory(t *testing.T) *liability_v1.Service {
	t.Helper()

	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	const (
		seven uint64 = 7
		eight uint64 = 8
		fifty uint64 = 50
	)

	// Pair A — the selling team owes the warehouse: −10 000 on 10 March, −15 000 from 20 March.
	postOn(t, db, svc, handling(10000, 1), wibAt("2026-03-10", 10, 0))
	postOn(t, db, svc, handling(5000, 2), wibAt("2026-03-20", 9, 0))

	// Pair B — team 7 owes the selling team: 4 000 at 23:30 WIB on 15 March (that day's — its UTC date is the same
	// day), 1 000 more at 00:30 WIB on 16 March (the NEXT Jakarta day, though its UTC instant is still 15 March).
	postOn(t, db, svc, liability_v1.Posting{
		DebtorTeamID: seven, CreditorTeamID: selling, Amount: 4000,
		SourceType: liability_v1.SourceTypeOrderFee, SourceID: 11,
	}, wibAt("2026-03-15", 23, 30))
	postOn(t, db, svc, liability_v1.Posting{
		DebtorTeamID: seven, CreditorTeamID: selling, Amount: 1000,
		SourceType: liability_v1.SourceTypeOrderFee, SourceID: 12,
	}, wibAt("2026-03-16", 0, 30))

	// Pair C — team 8 owed the selling team 3 000 on 10 March; the fee was reversed on 12 March: square from then.
	fee := liability_v1.Posting{
		DebtorTeamID: eight, CreditorTeamID: selling, Amount: 3000,
		SourceType: liability_v1.SourceTypeOrderFee, SourceID: 21,
	}
	postOn(t, db, svc, fee, wibAt("2026-03-10", 8, 0))

	fee.Reversal = true
	postOn(t, db, svc, fee, wibAt("2026-03-12", 8, 0))

	// Another team's pair — the warehouse is owed by team 50. Neither leg is the selling team's.
	postOn(t, db, svc, liability_v1.Posting{
		DebtorTeamID: fifty, CreditorTeamID: warehouse, Amount: 9999,
		SourceType: liability_v1.SourceTypeOrderFee, SourceID: 31,
	}, wibAt("2026-03-11", 12, 0))

	return svc
}

// THE TWIN: read at today, the as-of read IS LiabilityPositionList's tiles — on the same ledger, the same two sums.
func TestLiabilityPositionAsOf_TodayEqualsThePositionListsTotals(t *testing.T) {
	svc := seedPositionHistory(t)
	today := time.Now().In(wib).Format("2006-01-02")

	for _, team := range []uint64{selling, warehouse, 7, 8} {
		list := positions(t, svc, team, false)
		asOf := positionAsOf(t, svc, team, today)

		wantTiles(t, fmt.Sprintf("team %d at today", team), asOf, list.GetTotalReceivable(), list.GetTotalPayable())
	}

	// And the figures themselves, so the twin cannot pass by both reading nothing.
	wantTiles(t, "selling at today", positionAsOf(t, svc, selling, today), 5000, 15000)
	wantTiles(t, "warehouse at today", positionAsOf(t, svc, warehouse, today), 15000+9999, 0)
}

// A PAST DAY is not today: the leg posted after it is left out, the pair's earlier balance stands.
func TestLiabilityPositionAsOf_APastDayLeavesOutTheLegsAfterIt(t *testing.T) {
	svc := seedPositionHistory(t)

	// 10 March: A owes 10 000 (not yet the 20 March 5 000), C is owed 3 000 (its reversal is the 12th's).
	wantTiles(t, "10 March", positionAsOf(t, svc, selling, "2026-03-10"), 3000, 10000)

	// 19 March: C squared (counts 0), B 5 000, A still 10 000 — the day before A's second leg.
	wantTiles(t, "19 March", positionAsOf(t, svc, selling, "2026-03-19"), 5000, 10000)

	// The day of A's second leg: it counts.
	wantTiles(t, "20 March", positionAsOf(t, svc, selling, "2026-03-20"), 5000, 15000)
}

// A LEG ON THE DAY ITSELF counts at that day's end — 23:30 WIB is the day's — and one 00:30 WIB the next morning does
// not, though its UTC instant is still the same calendar date.
func TestLiabilityPositionAsOf_TheDaysOwnLegCountsTheNextJakartaDaysDoesNot(t *testing.T) {
	svc := seedPositionHistory(t)

	wantTiles(t, "15 March", positionAsOf(t, svc, selling, "2026-03-15"), 4000, 10000)
	wantTiles(t, "16 March", positionAsOf(t, svc, selling, "2026-03-16"), 5000, 10000)
}

// ANOTHER TEAM'S PAIRS are never summed: the warehouse's pair with team 50 is not the selling team's, and the selling
// team's own pairs read from the other side are the other side's.
func TestLiabilityPositionAsOf_NeverSumsAnotherTeamsPairs(t *testing.T) {
	svc := seedPositionHistory(t)

	// 11 March: the warehouse is owed 10 000 by the selling team and 9 999 by team 50.
	wantTiles(t, "warehouse 11 March", positionAsOf(t, svc, warehouse, "2026-03-11"), 19999, 0)
	// The selling team the same day: A and C only — never team 50's 9 999.
	wantTiles(t, "selling 11 March", positionAsOf(t, svc, selling, "2026-03-11"), 3000, 10000)
	// Team 7 sees its own side of B: what it owes.
	wantTiles(t, "team 7 16 March", positionAsOf(t, svc, 7, "2026-03-16"), 0, 5000)
}

// A team with nothing — or a day before its first leg — reads zero, not an error.
func TestLiabilityPositionAsOf_NothingIsZero(t *testing.T) {
	svc := seedPositionHistory(t)

	wantTiles(t, "a team with no ledger", positionAsOf(t, svc, 4242, "2026-03-20"), 0, 0)
	wantTiles(t, "before the first leg", positionAsOf(t, svc, selling, "2026-03-09"), 0, 0)
}

// A day that matches the pattern but is not a day is refused — the handler is called in-process with no interceptor.
func TestLiabilityPositionAsOf_RefusesANonDay(t *testing.T) {
	svc := liability_v1.NewService(san_testdb.DB(t), nil, nil, nil)

	for _, day := range []string{"2026-02-31", "", "20260301"} {
		_, err := svc.LiabilityPositionAsOf(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPositionAsOfRequest{
			TeamId: selling,
			Day:    day,
		}))

		var connectErr *connect.Error
		if !errors.As(err, &connectErr) || connectErr.Code() != connect.CodeInvalidArgument {
			t.Fatalf("day %q: err = %v, want InvalidArgument", day, err)
		}

		wantRefusal(t, err, "bad_date")
	}
}
