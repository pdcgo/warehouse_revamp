package liability_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// ── "owed only": the teams a payment can be recorded to (each-payment-tab-splits-by-status: Buat Pembayaran) ───────

// owedPair writes selling's side of one pair as it stands — the list and the record's refusal both read this row, so
// the edge values (float dust) are written exactly rather than summed out of postings.
func owedPair(t *testing.T, db *gorm.DB, counterparty uint64, balance float64) {
	t.Helper()

	err := db.Create(&liability_service_models.LiabilityBalance{
		TeamID: selling, CounterpartyID: counterparty, Balance: balance,
	}).Error
	if err != nil {
		t.Fatalf("seed the pair with %d: %v", counterparty, err)
	}
}

func owedPositions(
	t *testing.T,
	svc *liability_v1.Service,
	filter *liabilityv1.LiabilityPositionListFilter,
) *liabilityv1.LiabilityPositionListResponse {
	t.Helper()

	res, err := svc.LiabilityPositionList(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPositionListRequest{
		TeamId: selling,
		Filter: filter,
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 20},
	}))
	if err != nil {
		t.Fatalf("LiabilityPositionList(%v): %v", filter, err)
	}

	return res.Msg
}

// The pairs: who selling owes, who owes selling, a square pair, and float dust on both sides of the 4-place tolerance.
const (
	owedWarehouse   uint64 = 4521 // selling owes it 5 000
	owedByIt        uint64 = 4522 // it owes selling 3 000
	owedSquare      uint64 = 4523 // square
	owedEdge        uint64 = 4524 // -0.00005: AT the tolerance — 0.0001 to 4 places, a debt
	owedDust        uint64 = 4525 // -0.00004: under it — zero to 4 places, square
	owedJustPast    uint64 = 4526 // -0.0001
	owedPositiveEnd uint64 = 4527 // +0.00005: owed TO selling at the edge
)

func seedOwedPairs(t *testing.T, db *gorm.DB) {
	t.Helper()

	for id, balance := range map[uint64]float64{
		owedWarehouse:   -5000,
		owedByIt:        3000,
		owedSquare:      0,
		owedEdge:        -0.00005,
		owedDust:        -0.00004,
		owedJustPast:    -0.0001,
		owedPositiveEnd: 0.00005,
	} {
		owedPair(t, db, id, balance)
	}
}

// ONLY THE PAIRS THIS TEAM OWES — and EXACTLY the ones LiabilityPaymentRecord would accept a payment to: every pair is
// asked of the record itself, and listed iff the record takes it (payerOwes: san_money.Positive(-balance)). Applied
// before the page — the rows and page_info narrow — while the summary tiles stay ALL balance.
func TestPositionList_OwedOnlyIsExactlyWhoARecordAccepts(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	seedOwedPairs(t, db)

	every := owedPositions(t, svc, &liabilityv1.LiabilityPositionListFilter{})
	owedOnly := owedPositions(t, svc, &liabilityv1.LiabilityPositionListFilter{OwedOnly: true})

	listed := map[uint64]bool{}
	for _, p := range positionRows(owedOnly) {
		listed[p.GetCounterpartyId()] = true
	}

	want := map[uint64]bool{owedWarehouse: true, owedEdge: true, owedJustPast: true}

	for _, id := range []uint64{owedWarehouse, owedByIt, owedSquare, owedEdge, owedDust, owedJustPast, owedPositiveEnd} {
		if listed[id] != want[id] {
			t.Fatalf("pair %d: listed %v, want %v", id, listed[id], want[id])
		}

		// The record's own refusal is the rule the filter must match, pair by pair.
		_, err := svc.LiabilityPaymentRecord(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPaymentRecordRequest{
			TeamId: selling, CreditorTeamId: id, Amount: 1000,
		}))

		accepted := err == nil
		if !accepted && connect.CodeOf(err) != connect.CodeFailedPrecondition {
			t.Fatalf("record to %d: %v", id, err)
		}

		if !accepted {
			wantRefusal(t, err, "nothing_to_pay")
		}

		if accepted != listed[id] {
			t.Fatalf("pair %d: the record accepted=%v but owed-only listed=%v — the filter is not the record's rule",
				id, accepted, listed[id])
		}
	}

	if got := owedOnly.GetPageInfo().GetTotalItems(); got != 3 {
		t.Fatalf("page_info total = %d, want 3 — the filter must narrow the count with the rows", got)
	}

	if owedOnly.GetTotalPayable() != every.GetTotalPayable() || owedOnly.GetTotalReceivable() != every.GetTotalReceivable() {
		t.Fatalf("the tiles moved with the filter: payable %v / receivable %v, want %v / %v — they are ALL balance",
			owedOnly.GetTotalPayable(), owedOnly.GetTotalReceivable(), every.GetTotalPayable(), every.GetTotalReceivable())
	}
}

// OWED ONLY NARROWS A SEARCH, never widens it: the search and the debt both hold, or the pair is out.
func TestPositionList_OwedOnlyCombinesWithTheSearch(t *testing.T) {
	db := san_testdb.DB(t)
	names := &fakeNames{facts: map[uint64]liability_v1.TeamFact{
		owedWarehouse: {Name: "Gudang Melati"},
		owedByIt:      {Name: "Gudang Mawar"},
		owedJustPast:  {Name: "Toko Kenanga"},
	}}
	svc := liability_v1.NewService(db, nil, nil, names)

	seedOwedPairs(t, db)

	res := owedPositions(t, svc, &liabilityv1.LiabilityPositionListFilter{Q: "gudang", OwedOnly: true})

	rows := positionRows(res)
	if len(rows) != 1 || rows[0].GetCounterpartyId() != owedWarehouse || res.GetPageInfo().GetTotalItems() != 1 {
		t.Fatalf("\"gudang\" owed only = %v (total %d), want only Gudang Melati (%d) — owed, and matching",
			rows, res.GetPageInfo().GetTotalItems(), owedWarehouse)
	}
}
