package inventory_v1_test

import (
	"context"
	"slices"
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// THE CREATED BATCHES AT A DAY'S END — CreatedBatchValueAsOf, the selling Neraca's Modal beside the accounts' capital
// (docs/business/inventory/batch_decision.md#the-selling-owner-creates-a-batch, point 3 — backlog #560 phase C): every
// batch a created batch's Terima MINTED of the team's own goods, received by the day's end (the stock transaction's
// clock), at its value at Terima — never today's value, never a claimed unit, never a restock, never another team's.
//
// The cba fixture (restock_create_batch_accept_test.go): Melati's Kaos in Gudang 5 from two RESTOCKS (8 at Rp 10.000, 2
// at Rp 12.000) — goods the team bought, so never here; Celana never stocked; Rak C where the tests receive.

// createdAsOf is CreatedBatchValueAsOf as Melati's Owner asks it, in-process (the policy as the app serves it:
// TestCreatedBatchValueAsOf_EveryReaderReadsItsOwnTeam).
func createdAsOf(t *testing.T, f *cbaFixture, team uint64, day string) (int64, float64) {
	t.Helper()

	res, err := f.svc.CreatedBatchValueAsOf(cbOwnerCtx(), connect.NewRequest(&inventoryv1.CreatedBatchValueAsOfRequest{
		TeamId: team, Day: day,
	}))
	if err != nil {
		t.Fatalf("created batches of team %d as of %s: %v", team, day, err)
	}

	return res.Msg.GetCreatedCount(), res.Msg.GetCreatedValue()
}

func wantCreated(t *testing.T, f *cbaFixture, team uint64, day string, units int64, value float64, why string) {
	t.Helper()

	gotUnits, gotValue := createdAsOf(t, f, team, day)
	if gotUnits != units || !san_money.Equal(gotValue, value) {
		t.Fatalf("%s: team %d's created batches as of %s = %d (Rp %v), want %d (Rp %v)", why, team, day, gotUnits, gotValue,
			units, value)
	}
}

// acceptOn is warehouse staff receiving every line in full on Rak C, `back` days ago on the stock transaction's clock.
func (f *cbaFixture) acceptOn(t *testing.T, rr *inventoryv1.RestockRequest, back int) *inventoryv1.RestockRequest {
	t.Helper()

	lines := make([]*inventoryv1.RestockRequestReceivedLine, 0, len(rr.GetItems()))
	for _, item := range rr.GetItems() {
		lines = append(lines, cbaCounted(item, item.GetCount(), 0, f.rakC))
	}

	got, err := f.accept(on(cbStaffCtx(), back), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: rr.GetId(), Lines: lines,
	})
	if err != nil {
		t.Fatalf("accept the created batch %d days ago: %v", back, err)
	}

	return got
}

// mintedBatch is the batch a created batch's Terima minted of one product.
func (f *cbaFixture) mintedBatch(t *testing.T, txID, product uint64) models.Batch {
	t.Helper()

	var b models.Batch

	err := f.db.
		Where("transaction_id = ? AND product_id = ?", txID, product).
		First(&b).
		Error
	if err != nil {
		t.Fatalf("the batch transaction %d minted of %d: %v", txID, product, err)
	}

	return b
}

// EACH DAY'S END: nothing before the Terima (a created batch waiting at Tiba, or cancelled, adds nothing — and the two
// restocks never do); from the Terima's day on, its minted units at the typed price (Celana's 0,1 exactly); a day to
// come reads today; a second Terima adds on its own day only. The value stays the one at Terima when the batch is later
// revalued (Koreksi Harga) and loses a unit. Never another selling team's, never the warehouse's: it owns no goods.
func TestCreatedBatchValueAsOf_EachDaysEnd(t *testing.T) {
	f := cbaStocked(t)

	wantCreated(t, f, otMelati, dayOf(0), 0, 0, "two restocks, no created batch")

	kaos := cbaLine(cbaKaos, 3, 12500)
	kaos.SupplierId = cbSupplier
	rr := f.create(t, kaos, cbaLine(cbaCelana, 2, cbDime))

	cancelled := f.create(t, cbaLine(cbaKaos, 7, 9000))

	_, err := f.svc.RestockRequestCancel(cbOwnerCtx(), connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
		TeamId: otMelati, RequestId: cancelled.GetId(),
	}))
	if err != nil {
		t.Fatalf("cancel the second created batch: %v", err)
	}

	f.create(t, cbaLine(cbaCelana, 4, 5000)) // waits at Tiba, never received

	wantCreated(t, f, otMelati, dayOf(0), 0, 0, "created, not yet received")

	first := f.acceptOn(t, rr, 3)
	minted := 3*12500 + 2*cbDime

	for _, c := range []struct {
		back  int
		units int64
		value float64
	}{{4, 0, 0}, {3, 5, minted}, {1, 5, minted}, {0, 5, minted}, {-3, 5, minted}} {
		wantCreated(t, f, otMelati, dayOf(c.back), c.units, c.value, "received 3 days ago")
	}

	second := f.acceptOn(t, f.create(t, cbaLine(cbaKaos, 1, 20000)), 0)

	wantCreated(t, f, otMelati, dayOf(3), 5, minted, "the second Terima is today's")
	wantCreated(t, f, otMelati, dayOf(0), 6, minted+20000, "both received by today")

	if first.GetTransactionId() == second.GetTransactionId() {
		t.Fatalf("both Terimas on one transaction %d", first.GetTransactionId())
	}

	// Koreksi Harga on the first Terima's Kaos batch, then a unit of it lost on the shelf: today's value moves, the
	// value at Terima does not.
	batch := f.mintedBatch(t, first.GetTransactionId(), cbaKaos)

	_, err = f.svc.BatchRevalue(cbOwnerCtx(), connect.NewRequest(&inventoryv1.BatchRevalueRequest{
		TeamId: otMelati, BatchId: batch.ID, ExpectedPriceUnit: 12500, NewPriceUnit: 99000, Reason: "salah ketik",
	}))
	if err != nil {
		t.Fatalf("revalue the minted batch: %v", err)
	}

	f.lose(t, f.mintedBatch(t, first.GetTransactionId(), cbaKaos), f.rakC, 1)

	if now := f.mintedBatch(t, first.GetTransactionId(), cbaKaos); now.StockCount != 2 || now.StockValuation != 198000 {
		t.Fatalf("the revalued batch holds %d worth %v, want 2 worth 198.000 — the check below would be vacuous",
			now.StockCount, now.StockValuation)
	}

	wantCreated(t, f, otMelati, dayOf(0), 6, minted+20000, "revalued and a unit lost — the value at Terima stays")

	wantCreated(t, f, otSinar, dayOf(0), 0, 0, "another selling team")
	wantCreated(t, f, otWarehouse, dayOf(0), 0, 0, "the warehouse that received them owns none")

	_, err = f.svc.CreatedBatchValueAsOf(cbOwnerCtx(), connect.NewRequest(&inventoryv1.CreatedBatchValueAsOfRequest{
		TeamId: otMelati, Day: "2026-02-31",
	}))
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("2026-02-31: %v — want InvalidArgument", err)
	}
}

// A CLAIM IS NOT MINTED: a created batch's units first claim the team's open losses (back into their OLD batches, the
// warehouse's debt given back) and only the rest mint — Modal takes the minted part alone, at the typed price. A
// created batch whose every unit was claimed adds nothing.
func TestCreatedBatchValueAsOf_AClaimLeavesOnlyTheMint(t *testing.T) {
	f := cbaStocked(t)
	bs := f.batches(t, cbaKaos)

	f.lose(t, bs[0], f.rakA, 2)

	got := f.mustAccept(t, f.create(t, cbaLine(cbaKaos, 5, 15000)))

	if claims := f.claims(t, got.GetTransactionId()); len(claims) != 1 {
		t.Fatalf("claims %v, want the open loss of 2 claimed — the check below would be vacuous", claims)
	}

	wantCreated(t, f, otMelati, dayOf(0), 3, 45000, "2 claimed back at Rp 10.000, 3 minted at Rp 15.000")

	// Every unit of the next one claims: nothing minted, nothing added.
	f.lose(t, bs[1], f.rakB, 1)

	all := f.mustAccept(t, f.create(t, cbaLine(cbaKaos, 1, 20000)))

	if claims := f.claims(t, all.GetTransactionId()); len(claims) != 1 {
		t.Fatalf("claims %v, want the open loss of 1 claimed", claims)
	}

	wantCreated(t, f, otMelati, dayOf(0), 3, 45000, "a created batch wholly claimed")
}

// AS THE APP SERVES IT — inventory's register behind the validator and the REAL access interceptor: every reader of
// WarehouseTransferInTransitAsOf reads its OWN team's. Melati's three roles read the minted Rp 25.000; Gudang 5's three
// roles read their own team, which owns no goods — 0, the payload carrying no seller money
// (a-warehouse-sees-no-seller-money) — and are refused Melati's (use_scope), as Melati's roles are another seller's.
func TestCreatedBatchValueAsOf_EveryReaderReadsItsOwnTeam(t *testing.T) {
	f := cbaStocked(t)
	f.mustAccept(t, f.create(t, cbaLine(cbaKaos, 2, 12500)))

	ask := func(r *imReader, team uint64) (*inventoryv1.CreatedBatchValueAsOfResponse, error) {
		req := connect.NewRequest(&inventoryv1.CreatedBatchValueAsOfRequest{TeamId: team, Day: dayOf(0)})
		req.Header().Set("Authorization", "Bearer "+r.token)

		res, err := r.client.CreatedBatchValueAsOf(context.Background(), req)
		if err != nil {
			return nil, err
		}

		return res.Msg, nil
	}

	for _, role := range imEveryone {
		r := imServe(t, f.svc, otMelati, otWarehouse, role)

		got, err := ask(r, r.team)
		if err != nil {
			t.Fatalf("APP BUG — %s is refused its own team's created batches: %v", role, err)
		}

		other, wantUnits, wantValue := otSinar, int64(2), 25000.0
		if slices.Contains(imWarehouseAll, role) {
			other, wantUnits, wantValue = otMelati, 0, 0
		}

		if got.GetCreatedCount() != wantUnits || !san_money.Equal(got.GetCreatedValue(), wantValue) {
			t.Fatalf("%s reads %d (Rp %v), want %d (Rp %v)", role, got.GetCreatedCount(), got.GetCreatedValue(),
				wantUnits, wantValue)
		}

		_, err = ask(r, other)
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Fatalf("%s asking for team %d: %v — want PermissionDenied", role, other, err)
		}
	}
}
