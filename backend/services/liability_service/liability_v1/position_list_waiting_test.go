package liability_v1_test

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// ── the WAITING slice: the team page's two waiting-payment cards (the-team-page-links-its-payments-to-pembayaran) ──

// waitingPayment writes one payment row of `amount` in `status` — the slice reads rows; how a payment reaches a status
// is its act's tests' business.
func waitingPayment(t *testing.T, db *gorm.DB, payer, creditor uint64, amount float64, status string) {
	t.Helper()

	err := db.Create(&liability_service_models.LiabilityPayment{
		PayerTeamID: payer, CreditorTeamID: creditor, Amount: amount, Status: status, CreatedAt: time.Now(),
	}).Error
	if err != nil {
		t.Fatalf("seed a %s payment %d → %d: %v", status, payer, creditor, err)
	}
}

func waitingPairs(t *testing.T, db *gorm.DB, counterparties ...uint64) {
	t.Helper()

	for _, id := range counterparties {
		err := db.Create(&liability_service_models.LiabilityBalance{TeamID: selling, CounterpartyID: id}).Error
		if err != nil {
			t.Fatalf("seed the pair with %d: %v", id, err)
		}
	}
}

func waitingRead(
	t *testing.T,
	svc *liability_v1.Service,
	filter *liabilityv1.LiabilityPositionListFilter,
	types ...liabilityv1.LiabilityPositionListDataType,
) *liabilityv1.LiabilityPositionListResponse {
	t.Helper()

	res, err := svc.LiabilityPositionList(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPositionListRequest{
		TeamId:      selling,
		Filter:      filter,
		DataRequest: types,
		Page:        &commonv1.CommonPagination{Page: 1, Limit: 20},
	}))
	if err != nil {
		t.Fatalf("LiabilityPositionList(%v, %v): %v", filter, types, err)
	}

	return res.Msg
}

// waitingSlice is the WAITING slice's map, or nil when the response carries none.
func waitingSlice(res *liabilityv1.LiabilityPositionListResponse) map[uint64]*liabilityv1.LiabilityPairWaiting {
	for _, it := range res.GetItems() {
		w := it.GetWaiting()
		if w != nil {
			return w.GetMapData()
		}
	}

	return nil
}

var (
	positionType = liabilityv1.LiabilityPositionListDataType_LIABILITY_POSITION_LIST_DATA_TYPE_POSITION
	waitingType  = liabilityv1.LiabilityPositionListDataType_LIABILITY_POSITION_LIST_DATA_TYPE_WAITING
)

const (
	waitingOther  uint64 = 4581 // a second pair of selling's, on the same page
	waitingQuiet  uint64 = 4582 // a pair with nothing waiting
	waitingAbroad uint64 = 4583 // a third team: its payments to warehouse are another pair's
)

// THE PAIR'S WAITING PAYMENTS, BOTH WAYS: selling's own to warehouse (*Pembayaran saya menunggu*) and warehouse's to
// selling (*Menunggu persetujuan Anda*), each counted and summed by the server — only RECORDED ones; a confirmed,
// rejected or cancelled payment waits on nobody, and another pair's never counts. Every amount differs, so a sum taking
// a wrong row is caught; the cents prove the total is exact.
func TestPositionList_WaitingCountsAndSumsBothSidesOfThePair(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	waitingPairs(t, db, warehouse, waitingOther, waitingQuiet)

	// selling → warehouse: two waiting (1 000 + 2 500,25), then one of each decided status.
	waitingPayment(t, db, selling, warehouse, 1000, "recorded")
	waitingPayment(t, db, selling, warehouse, 2500.25, "recorded")
	waitingPayment(t, db, selling, warehouse, 70000, "confirmed")
	waitingPayment(t, db, selling, warehouse, 80000, "rejected")
	waitingPayment(t, db, selling, warehouse, 90000, "cancelled")

	// warehouse → selling: one waiting (400,5), and decided ones.
	waitingPayment(t, db, warehouse, selling, 400.5, "recorded")
	waitingPayment(t, db, warehouse, selling, 60000, "confirmed")
	waitingPayment(t, db, warehouse, selling, 50000, "cancelled")

	// The other pair on the page: one waiting each way.
	waitingPayment(t, db, selling, waitingOther, 300, "recorded")
	waitingPayment(t, db, waitingOther, selling, 700, "recorded")

	// Another pair's payments — never selling's.
	waitingPayment(t, db, waitingAbroad, warehouse, 123, "recorded")
	waitingPayment(t, db, warehouse, waitingAbroad, 456, "recorded")

	res := waitingRead(t, svc, &liabilityv1.LiabilityPositionListFilter{}, positionType, waitingType)
	got := waitingSlice(res)

	want := map[uint64]*liabilityv1.LiabilityPairWaiting{
		warehouse:    {CounterpartyId: warehouse, MineCount: 2, MineAmount: 3500.25, TheirsCount: 1, TheirsAmount: 400.5},
		waitingOther: {CounterpartyId: waitingOther, MineCount: 1, MineAmount: 300, TheirsCount: 1, TheirsAmount: 700},
		// A card at 0 still shows: the pair is in the answer, at zeros.
		waitingQuiet: {CounterpartyId: waitingQuiet},
	}

	if len(got) != len(want) {
		t.Fatalf("waiting slice = %v, want one entry per pair of the page (%d)", got, len(want))
	}

	for id, w := range want {
		g := got[id]
		if g == nil {
			t.Fatalf("pair %d missing from the waiting slice", id)
		}

		if g.GetCounterpartyId() != w.GetCounterpartyId() || g.GetMineCount() != w.GetMineCount() ||
			g.GetMineAmount() != w.GetMineAmount() || g.GetTheirsCount() != w.GetTheirsCount() ||
			g.GetTheirsAmount() != w.GetTheirsAmount() {
			t.Fatalf("pair %d waiting = %v, want %v", id, g, w)
		}
	}

	// *Menunggu persetujuan Anda*'s count is the pair's own `awaiting_confirmation` — one rule, never two.
	for _, p := range positionRows(res) {
		if p.GetAwaitingConfirmation() != got[p.GetCounterpartyId()].GetTheirsCount() {
			t.Fatalf("pair %d: awaiting_confirmation %d but theirs_count %d", p.GetCounterpartyId(),
				p.GetAwaitingConfirmation(), got[p.GetCounterpartyId()].GetTheirsCount())
		}
	}
}

// THE TEAM PAGE'S READ — one pair (`counterparty_id`): the slice carries that pair alone, its figures the whole pair's.
func TestPositionList_WaitingForOnePair(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	waitingPairs(t, db, warehouse, waitingOther)
	waitingPayment(t, db, selling, warehouse, 1500, "recorded")
	waitingPayment(t, db, warehouse, selling, 250, "recorded")
	waitingPayment(t, db, selling, waitingOther, 999, "recorded")

	res := waitingRead(t, svc, &liabilityv1.LiabilityPositionListFilter{CounterpartyId: warehouse}, positionType, waitingType)
	got := waitingSlice(res)

	w := got[warehouse]
	if len(got) != 1 || w == nil {
		t.Fatalf("one pair's read: waiting slice = %v, want warehouse's alone", got)
	}

	if w.GetMineCount() != 1 || w.GetMineAmount() != 1500 || w.GetTheirsCount() != 1 || w.GetTheirsAmount() != 250 {
		t.Fatalf("warehouse waiting = %v, want mine 1 · 1500, theirs 1 · 250", w)
	}
}

// NEVER BY DEFAULT: a read that does not name the slice gets none — the list and the menu's count never pay for its
// query (counted: asking for it costs exactly one statement more) — and an empty data_request is POSITION alone.
func TestPositionList_WaitingOnlyWhenAsked(t *testing.T) {
	base := san_testdb.DB(t)
	db, probe := san_perf.Wrap(base)
	svc := liability_v1.NewService(db, nil, nil, nil)

	waitingPairs(t, base, warehouse)
	waitingPayment(t, base, selling, warehouse, 1500, "recorded")

	statements := map[bool]int{}

	for _, types := range [][]liabilityv1.LiabilityPositionListDataType{nil, {positionType}} {
		probe.Reset()

		res := waitingRead(t, svc, &liabilityv1.LiabilityPositionListFilter{}, types...)

		statements[false] = probe.Count()

		if waitingSlice(res) != nil {
			t.Fatalf("data_request %v: carried a waiting slice it never asked for", types)
		}

		if len(positionRows(res)) != 1 {
			t.Fatalf("data_request %v: positions = %v, want the one pair", types, positionRows(res))
		}
	}

	probe.Reset()

	_ = waitingRead(t, svc, &liabilityv1.LiabilityPositionListFilter{}, positionType, waitingType)

	statements[true] = probe.Count()

	if statements[true] != statements[false]+1 {
		t.Fatalf("statements: %d without the slice, %d with it — want exactly one more, and none unasked",
			statements[false], statements[true])
	}

	// Asked alone, it comes alone.
	res := waitingRead(t, svc, &liabilityv1.LiabilityPositionListFilter{}, waitingType)
	if len(positionRows(res)) != 0 || waitingSlice(res)[warehouse].GetMineCount() != 1 {
		t.Fatalf("WAITING alone = %v, want the waiting slice and no positions", res.GetItems())
	}
}
