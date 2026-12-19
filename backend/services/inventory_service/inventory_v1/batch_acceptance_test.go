package inventory_v1_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// THE BATCH SCREENS' `unittest` ACCEPTANCE GIVENS — docs/acceptances/inventory/batch.md (backlog #196), one test per id
// (TestBatchAcceptance_<id>_…), one subtest per role the given names, each in a database of its own, on the inventory
// counts' harness (opname_acceptance_test.go: the seed, icMount, icReq). The WHEN goes through the validator and the
// real access interceptor as the role; the batches, racks and moves of the case are made in-process before it.

// icUser1 is the seed's `User 1` — a Warehouse 1 admin.
const icUser1 uint64 = 9_196_499

// bacList is the WHEN of the batch list: BatchList through the interceptor, as the warehouse role.
func (w *icWorld) bacList(t *testing.T, role role_basev1.Role, filter *inventoryv1.BatchListFilter) *inventoryv1.BatchListResponse {
	t.Helper()

	res, err := w.stock().BatchList(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.BatchListRequest{
		TeamId: icWarehouse1, Filter: filter, Page: page1(),
	}))
	icMust(t, role, "BatchList", err)

	return res.Msg
}

func bacIDs(res *inventoryv1.BatchListResponse) []uint64 {
	var out []uint64
	for _, b := range batchRows(res) {
		out = append(out, b.GetId())
	}

	slices.Sort(out)

	return out
}

// bacExpiries is the case of 3 and 6: four batches of Product 1 — expiring in 10 and 25 days, one in 60, one never.
func (w *icWorld) bacExpiries(t *testing.T) (in10, in25, in60, never uint64) {
	t.Helper()

	in10 = w.receive(t, icProduct1, 10_000, icPut{w.rack1, 1})
	in25 = w.receive(t, icProduct1, 10_000, icPut{w.rack1, 1})
	in60 = w.receive(t, icProduct1, 10_000, icPut{w.rack1, 1})
	never = w.receive(t, icProduct1, 10_000, icPut{w.rack1, 1})

	now := time.Now()

	for id, at := range map[uint64]any{in10: now.AddDate(0, 0, 10), in25: now.AddDate(0, 0, 25), in60: now.AddDate(0, 0, 60), never: nil} {
		err := w.db.Exec(`UPDATE batches SET expired_at = ? WHERE id = ?`, at, id).Error
		if err != nil {
			t.Fatalf("the case's expiry: %v", err)
		}
	}

	return in10, in25, in60, never
}

// 3 · warehouse:owner warehouse:admin warehouse:staff (2 batches of Product 1 expire within 30 days: in 10 and 25 days ·
// 1 batch expires in 60 days · 1 batch with no expiry) · BatchList → 2 batches counted as expiring within 30 days.
func TestBatchAcceptance_3_TwoCountedAsExpiringSoon(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		w.bacExpiries(t)

		if n := w.bacList(t, role, nil).GetExpiringSoonCount(); n != 2 {
			t.Fatalf("expiring within 30 days: %d — want 2", n)
		}
	})
}

// 4 · warehouse:all (Product 1 10 accepted: 6 on Rack 1 and 4 on Rack 2) · BatchList → both racks on its row.
func TestBatchAcceptance_4_BothRacksOnItsRow(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		batch := w.receive(t, icProduct1, 10_000, icPut{w.rack1, 6}, icPut{w.rack2, 4})

		rows := batchRows(w.bacList(t, role, nil))
		if len(rows) != 1 || rows[0].GetId() != batch {
			t.Fatalf("rows %+v — want the one batch", rows)
		}

		racks := slices.Clone(rows[0].GetRackCodes())
		slices.Sort(racks)

		if !slices.Equal(racks, []string{"rack-1", "rack-2"}) {
			t.Fatalf("racks on its row %v — want Rack 1 and Rack 2", racks)
		}
	})
}

// 5 · warehouse:all (batches of Selling 1 and Selling 2 · filter team: Selling 1) · BatchList → only Selling 1's batches.
func TestBatchAcceptance_5_FilterTeamOnlyThatTeam(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		selling1 := w.receive(t, icProduct1, 10_000, icPut{w.rack1, 3})
		w.receive(t, icProduct4, 10_000, icPut{w.rack1, 3})

		if got := bacIDs(w.bacList(t, role, &inventoryv1.BatchListFilter{OwnerTeamId: icSelling1})); !slices.Equal(got, []uint64{selling1}) {
			t.Fatalf("listed %v — want only Selling 1's batch %d", got, selling1)
		}
	})
}

// 6 · warehouse:all (filter expiry: expiring soon) · BatchList → only batches expiring within 30 days.
func TestBatchAcceptance_6_FilterExpiringSoon(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		in10, in25, _, _ := w.bacExpiries(t)

		got := bacIDs(w.bacList(t, role, &inventoryv1.BatchListFilter{Expiry: inventoryv1.BatchExpiryFilter_BATCH_EXPIRY_FILTER_EXPIRING_SOON}))
		if want := []uint64{in10, in25}; !slices.Equal(got, want) {
			t.Fatalf("listed %v — want only the two expiring within 30 days %v", got, want)
		}
	})
}

// 7 · warehouse:all (filter arrived: 1–7 Nov) · BatchList → only batches arrived that week.
func TestBatchAcceptance_7_FilterArrivedThatWeek(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		before := w.receive(t, icProduct1, 10_000, icPut{w.rack1, 1})
		inWeek := w.receive(t, icProduct1, 10_000, icPut{w.rack1, 1})
		after := w.receive(t, icProduct1, 10_000, icPut{w.rack1, 1})

		for id, at := range map[uint64]time.Time{
			before: time.Date(2026, 10, 31, 12, 0, 0, 0, wibZone),
			inWeek: time.Date(2026, 11, 4, 12, 0, 0, 0, wibZone),
			after:  time.Date(2026, 11, 8, 12, 0, 0, 0, wibZone),
		} {
			err := w.db.Exec(`UPDATE batches SET created_at = ? WHERE id = ?`, at, id).Error
			if err != nil {
				t.Fatalf("the case's arrival: %v", err)
			}
		}

		got := bacIDs(w.bacList(t, role, &inventoryv1.BatchListFilter{
			DateField: inventoryv1.BatchDateField_BATCH_DATE_FIELD_ARRIVED,
			FromUnix:  time.Date(2026, 11, 1, 0, 0, 0, 0, wibZone).Unix(),
			ToUnix:    time.Date(2026, 11, 7, 23, 59, 59, 0, wibZone).Unix(),
		}))
		if !slices.Equal(got, []uint64{inWeek}) {
			t.Fatalf("listed %v — want only the batch arrived 1–7 Nov (%d)", got, inWeek)
		}
	})
}

// 9 · warehouse:all (Product 1 put away 6 on Rack 1 and 4 on Rack 2 when accepted · later all moved to Rack 3) ·
// BatchPlacementList → put away at accept still shows Rack 1 6 and Rack 2 4, not Rack 3.
func TestBatchAcceptance_9_ThePutAwayAtAcceptStays(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		batch := w.receive(t, icProduct1, 10_000, icPut{w.rack1, 6}, icPut{w.rack2, 4})
		w.move(t, icProduct1, w.rack1, w.rack3, 6)
		w.move(t, icProduct1, w.rack2, w.rack3, 4)

		res, err := w.stock().BatchPlacementList(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.BatchPlacementListRequest{
			TeamId: icWarehouse1, Filter: &inventoryv1.BatchPlacementListFilter{BatchId: batch}, Page: page1(),
		}))
		icMust(t, role, "BatchPlacementList", err)

		got := map[uint64]int64{}
		for _, s := range batchShelfRows(res.Msg) {
			got[s.GetRackId()] += s.GetQty()
		}

		if len(got) != 2 || got[w.rack1] != 6 || got[w.rack2] != 4 {
			t.Fatalf("put away %v — want Rack 1 6 and Rack 2 4, not Rack 3", got)
		}
	})
}

// bacDetail is the WHEN of open batch: BatchDetail through the interceptor, as the warehouse role.
func bacDetail(t *testing.T, a *icApp, warehouse uint64, role role_basev1.Role, batch uint64) *inventoryv1.StockBatch {
	t.Helper()

	res, err := a.stock().BatchDetail(context.Background(), icReq(t, a, icPerson(warehouse, role), &inventoryv1.BatchDetailRequest{
		TeamId: warehouse, BatchId: batch,
	}))
	icMust(t, role, "BatchDetail", err)

	return res.Msg.GetBatch()
}

// 10 · warehouse:all (Product 1 from a restock · accepted by User 1) · BatchDetail → from the restock, accepted by
// User 1.
func TestBatchAcceptance_10_FromTheRestockAcceptedByUser1(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		batch := w.receiveBy(t, icUser1, icProduct1, 10_000, icPut{w.rack1, 5})

		var restock uint64

		err := w.db.Raw(`SELECT id FROM restocks ORDER BY id DESC LIMIT 1`).Scan(&restock).Error
		if err != nil || restock == 0 {
			t.Fatalf("the restock: %d, %v", restock, err)
		}

		b := bacDetail(t, w.icApp, icWarehouse1, role, batch)

		if b.GetOrigin() == inventoryv1.BatchOrigin_BATCH_ORIGIN_RETURN || b.GetDeliveryId() != restock || b.GetAcceptedBy() != icUser1 {
			t.Fatalf("batch origin %v, delivery %d, accepted by %d — want the restock #%d, accepted by User 1 (%d)",
				b.GetOrigin(), b.GetDeliveryId(), b.GetAcceptedBy(), restock, icUser1)
		}
	})
}

// 11 · warehouse:all (Product 1 10 arrived · 3 sold · 1 lost at an opname) · StockHistory → each in its history with the
// change and ready after.
func TestBatchAcceptance_11_EachInItsHistory(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		batch := w.receive(t, icProduct1, 10_000, icPut{w.rack1, 10})

		_, err := w.svc.OrderTransactionCreate(icCtx(icSelling1, role_basev1.Role_ROLE_SELLING_OWNER), connect.NewRequest(&inventoryv1.OrderTransactionCreateRequest{
			TeamId: icSelling1, IdempotencyKey: "bac-11", WarehouseId: icWarehouse1,
			Lines: []*inventoryv1.OrderTransactionLine{{ProductId: icProduct1, Quantity: 3}},
		}))
		if err != nil {
			t.Fatalf("3 sold: %v", err)
		}

		s := w.countProduct1(t)
		w.countRow(t, s.GetId(), icProduct1, w.rack1, 6, 0)
		w.finalizeAsOwner(t, s.GetId())

		res, err := w.stock().StockHistory(context.Background(), icReq(t, w.icApp, icPerson(icWarehouse1, role), &inventoryv1.StockHistoryRequest{
			WarehouseId: icWarehouse1, Filter: &inventoryv1.StockHistoryFilter{ProductId: icProduct1, BatchId: batch}, Page: page1(),
		}))
		icMust(t, role, "StockHistory", err)

		type step struct{ delta, after int64 }

		var got []step
		for _, m := range stockHistoryRows(res.Msg) {
			got = append(got, step{m.GetDelta(), m.GetBalance()})
		}

		if want := []step{{-1, 6}, {-3, 7}, {10, 10}}; !slices.Equal(got, want) {
			t.Fatalf("history (newest first) %+v — want lost −1 → 6, sold −3 → 7, arrived +10 → 10", got)
		}
	})
}

// 12 · warehouse:all (batch of Product 1 made by a return) · BatchDetail → from a return.
func TestBatchAcceptance_12_FromAReturn(t *testing.T) {
	icEach(t, icWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		f := rtStocked(t)

		_, err := f.ret(rtShipWarehouse,
			rtLine(otKaosHitam, otKaosHitam, 0, 3, 0, 0, f.rakA),
			rtLine(otKaosPolos, rtOwnPolos, 0.2, 3, 0, 0, f.rakA))
		if err != nil {
			t.Fatalf("the return: %v", err)
		}

		var batch uint64

		err = f.db.Raw(`SELECT id FROM batches WHERE product_id = ? AND warehouse_id = ? ORDER BY id DESC LIMIT 1`, otKaosHitam, rtShipWarehouse).
			Scan(&batch).
			Error
		if err != nil || batch == 0 {
			t.Fatalf("the return's batch: %d, %v", batch, err)
		}

		a := icMount(t, f.svc, rtShipWarehouse, rtReturnWarehouse)

		if b := bacDetail(t, a, rtShipWarehouse, role, batch); b.GetOrigin() != inventoryv1.BatchOrigin_BATCH_ORIGIN_RETURN {
			t.Fatalf("batch origin %v — want made by a return", b.GetOrigin())
		}
	})
}

// 14 · selling:owner selling:admin (Product 1 7 ready at Rp 10.000 · new price Rp 11.000 · reason) · BatchRevalue →
// ready value up by Rp 7.000 · correction in the batch's history with its reason.
func TestBatchAcceptance_14_ACorrectedPriceRaisesTheReadyValue(t *testing.T) {
	icEach(t, []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		batch := w.receive(t, icProduct1, 10_000, icPut{w.rack1, 7})

		res, err := w.stock().BatchRevalue(context.Background(), icReq(t, w.icApp, icPerson(icSelling1, role), &inventoryv1.BatchRevalueRequest{
			TeamId: icSelling1, BatchId: batch, ExpectedPriceUnit: 10_000, NewPriceUnit: 11_000, Reason: "supplier invoice corrected",
		}))
		icMust(t, role, "BatchRevalue", err)

		var b models.Batch

		err = w.db.Take(&b, batch).Error
		if err != nil || !san_money.Equal(res.Msg.GetValueChange(), 7_000) || !san_money.Equal(b.StockValuation, 77_000) {
			t.Fatalf("value change %v, ready value %v (%v) — want up by Rp 7.000 to Rp 77.000", res.Msg.GetValueChange(), b.StockValuation, err)
		}

		history, err := w.svc.StockHistory(icCtx(icWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN), connect.NewRequest(&inventoryv1.StockHistoryRequest{
			WarehouseId: icWarehouse1, Filter: &inventoryv1.StockHistoryFilter{ProductId: icProduct1, BatchId: batch}, Page: page1(),
		}))
		if err != nil {
			t.Fatalf("the batch's history: %v", err)
		}

		rows := stockHistoryRows(history.Msg)
		if len(rows) == 0 || rows[0].GetKind() != inventoryv1.MovementKind_MOVEMENT_KIND_REVALUATION ||
			rows[0].GetReason() != "supplier invoice corrected" || !san_money.Equal(rows[0].GetPriceUnitAfter(), 11_000) {
			t.Fatalf("the batch's newest history row %+v — want the price correction with its reason", rows)
		}
	})
}

// ═════ the team's batches (## team's batches, backlog #478) ══════════════════════════════════════════════════════════
//
// The selling team's Batch list (Products ▸ Batches, the-selling-team-has-a-batch-list) reads OwnerBatchList with no
// product: every batch the team owns, in every warehouse. The WHEN goes through the validator and the real access
// interceptor as the SELLING role; the batches are received in-process before it — at Warehouse 1 through the seed's
// harness, at Warehouse 2 onto a rack of its own (acceptOwnedBy, owner_stock_test.go).

// bacOwned is the WHEN of the team's Batch list: OwnerBatchList with no product, as Selling 1's `role`, narrowed to
// `warehouse` (0 = every warehouse) — its batches in the answer's order and the ready value it adds up.
func (w *icWorld) bacOwned(t *testing.T, role role_basev1.Role, warehouse uint64, page *commonv1.CommonPagination) ([]*inventoryv1.StockBatch, float64) {
	t.Helper()

	res, err := w.stock().OwnerBatchList(context.Background(), icReq(t, w.icApp, icPerson(icSelling1, role), &inventoryv1.OwnerBatchListRequest{
		TeamId: icSelling1, Filter: &inventoryv1.OwnerBatchListFilter{WarehouseId: warehouse}, Page: page,
	}))
	icMust(t, role, "OwnerBatchList", err)

	var rows map[uint64]*inventoryv1.StockBatch

	for _, item := range res.Msg.GetItems() {
		batch := item.GetBatch()
		if batch != nil {
			rows = batch.GetMapData()
		}
	}

	out := make([]*inventoryv1.StockBatch, 0, len(res.Msg.GetIds()))

	for _, id := range res.Msg.GetIds() {
		row, ok := rows[id]
		if ok {
			out = append(out, row)
		}
	}

	return out, res.Msg.GetReadyValueTotal()
}

// bacAtWarehouse2 receives n of a Selling 1 product at `unit` a piece into Warehouse 2, on its rack; it answers the batch.
func (w *icWorld) bacAtWarehouse2(t *testing.T, rack, product uint64, n, unit int64) uint64 {
	t.Helper()

	acceptOwnedBy(t, w.svc, icSelling1, icWarehouse2, rack, product, n, n*unit)

	var batch uint64

	err := w.db.Raw(`SELECT id FROM batches WHERE product_id = ? AND warehouse_id = ? ORDER BY id DESC LIMIT 1`, product, icWarehouse2).
		Scan(&batch).
		Error
	if err != nil || batch == 0 {
		t.Fatalf("the batch at Warehouse 2: %d, %v", batch, err)
	}

	return batch
}

// bacWhere is each listed batch's warehouse and product, by its id.
func bacWhere(rows []*inventoryv1.StockBatch) map[uint64][2]uint64 {
	out := map[uint64][2]uint64{}
	for _, b := range rows {
		out[b.GetId()] = [2]uint64{b.GetWarehouseId(), b.GetProductId()}
	}

	return out
}

// 25 · selling:owner selling:admin selling:cs (Product 1 and Product 2 at Warehouse 1 and Warehouse 2 · a batch of
// Selling 2 at Warehouse 1) · OwnerBatchList → every batch of Selling 1 listed, both products, both warehouses ·
// Selling 2's batch not listed · ready value over every batch.
func TestBatchAcceptance_25_EveryBatchOfTheTeamListed(t *testing.T) {
	icEach(t, icSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		rack := newRack(t, w.svc, icWarehouse2, "W2-1")

		p1w1 := w.receive(t, icProduct1, 10_000, icPut{w.rack1, 10})
		p2w1 := w.receive(t, icProduct2, 12_000, icPut{w.rack1, 4})
		p1w2 := w.bacAtWarehouse2(t, rack, icProduct1, 5, 15_000)
		p2w2 := w.bacAtWarehouse2(t, rack, icProduct2, 2, 20_000)
		selling2 := w.receive(t, icProduct4, 10_000, icPut{w.rack1, 3})

		want := map[uint64][2]uint64{
			p1w1: {icWarehouse1, icProduct1},
			p2w1: {icWarehouse1, icProduct2},
			p1w2: {icWarehouse2, icProduct1},
			p2w2: {icWarehouse2, icProduct2},
		}

		rows, value := w.bacOwned(t, role, 0, page1())
		got := bacWhere(rows)

		// every batch of Selling 1 listed, both products, both warehouses
		for id, at := range want {
			if got[id] != at {
				t.Errorf("batch %d listed at %v — want warehouse/product %v", id, got[id], at)
			}
		}

		// Selling 2's batch not listed
		if _, listed := got[selling2]; listed || len(got) != len(want) {
			t.Errorf("listed %v — want Selling 1's four batches only, not Selling 2's %d", got, selling2)
		}

		// ready value over every batch: 100.000 + 48.000 + 75.000 + 40.000, Selling 2's 30.000 not in it
		if !san_money.Equal(value, 263_000) {
			t.Errorf("ready value %v — want Rp 263.000 over Selling 1's every batch", value)
		}

		// …over EVERY batch, not the page: a page of one still adds up all four.
		one, onePageValue := w.bacOwned(t, role, 0, &commonv1.CommonPagination{Page: 1, Limit: 1})
		if len(one) != 1 || !san_money.Equal(onePageValue, 263_000) {
			t.Errorf("a page of one: %d rows, ready value %v — want 1 row and still Rp 263.000", len(one), onePageValue)
		}
	})
}

// 26 · selling:owner selling:admin selling:cs (batches at Warehouse 1 and Warehouse 2 · filter warehouse: Warehouse 1)
// · OwnerBatchList → only Warehouse 1's batches.
func TestBatchAcceptance_26_FilterWarehouseOnlyThatWarehouse(t *testing.T) {
	icEach(t, icSellingAll, func(t *testing.T, role role_basev1.Role) {
		w := icSeed(t)
		rack := newRack(t, w.svc, icWarehouse2, "W2-1")

		inWarehouse1 := []uint64{
			w.receive(t, icProduct1, 10_000, icPut{w.rack1, 10}),
			w.receive(t, icProduct2, 12_000, icPut{w.rack1, 4}),
		}
		w.bacAtWarehouse2(t, rack, icProduct1, 5, 15_000)

		rows, _ := w.bacOwned(t, role, icWarehouse1, page1())

		var got []uint64
		for _, b := range rows {
			got = append(got, b.GetId())
		}

		slices.Sort(got)
		slices.Sort(inWarehouse1)

		if !slices.Equal(got, inWarehouse1) {
			t.Fatalf("listed %v — want only Warehouse 1's batches %v", got, inWarehouse1)
		}
	})
}
