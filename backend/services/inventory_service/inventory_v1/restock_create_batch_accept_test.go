package inventory_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// A CREATED BATCH'S TERIMA (docs/business/inventory/batch_decision.md#the-selling-owner-creates-a-batch, points 1, 2
// and 7 — backlog #560 phase B): the warehouse receives it as a restock — count, broken, racks, expiry — except that it
// has no courier, each line lands at the unit price the Owner typed, its good units FIRST claim the team's open losses
// of the product here (oldest first, back into each loss's batch at its price, the warehouse's debt given back) and only
// the rest mint, in ONE `create_batch` transaction; it writes nothing on Analytic's Restock and announces no
// RestockAccepted.
//
// Gudang 5 (otWarehouse), Melati's (otMelati) products:
//
//	Kaos    Rak A 5 · Rak B 5   batch 1: 8 at Rp 10.000 (A 5, B 3) · batch 2: 2 at Rp 12.000 (B 2)
//	Celana  never stocked here
//	Rak C   empty — where the tests put what they receive

const (
	cbaKaos   uint64 = 761
	cbaCelana uint64 = 762
)

type cbaFixture struct {
	svc              *inventory_v1.Service
	db               *gorm.DB
	sent             *sentEvents
	poster           *recordingPoster
	rakA, rakB, rakC uint64
}

func cbaFacts() fakeFacts {
	return fakeFacts{
		cbaKaos:   {TeamID: otMelati, ProductCode: "KS-01", Name: "Kaos"},
		cbaCelana: {TeamID: otMelati, ProductCode: "CL-01", Name: "Celana"},
	}
}

func cbaStocked(t *testing.T) *cbaFixture {
	t.Helper()

	db := san_testdb.DB(t)
	f := &cbaFixture{db: db, sent: &sentEvents{}, poster: &recordingPoster{}}
	f.svc = inventory_v1.NewService(db, f.poster, nil, fakeSuppliers{cbSupplier: true}, f.sent.send, cbaFacts(), nil, nil,
		nil, nil)

	f.rakA = newRack(t, f.svc, otWarehouse, "rak-a")
	f.rakB = newRack(t, f.svc, otWarehouse, "rak-b")
	f.rakC = newRack(t, f.svc, otWarehouse, "rak-c")

	otRestock(t, f.svc, otMelati, cbaKaos, 8, 80000, []*inventoryv1.RestockPlacement{
		{PlacementId: f.rakA, Quantity: 5}, {PlacementId: f.rakB, Quantity: 3},
	})
	otRestock(t, f.svc, otMelati, cbaKaos, 2, 24000, []*inventoryv1.RestockPlacement{{PlacementId: f.rakB, Quantity: 2}})

	f.sent.events = nil

	return f
}

func (f *cbaFixture) batches(t *testing.T, product uint64) []models.Batch {
	t.Helper()

	var out []models.Batch

	err := f.db.
		Where("product_id = ? AND warehouse_id = ?", product, otWarehouse).
		Order("id").
		Find(&out).
		Error
	if err != nil {
		t.Fatalf("batches of %d: %v", product, err)
	}

	return out
}

// lose reports n units of a batch lost at the shelf (Stock Adjust, the warehouse Admin) — an open loss on the register,
// its debt owed — and forgets that posting, so a test sees only what the accept posts.
func (f *cbaFixture) lose(t *testing.T, batch models.Batch, rack uint64, n int64) {
	t.Helper()

	_, err := f.svc.StockAdjust(opAdmin(opBudi), connect.NewRequest(&inventoryv1.StockAdjustRequest{
		WarehouseId: otWarehouse, ProductId: batch.ProductID, Place: &inventoryv1.StockAdjustRequest_RackId{RackId: rack},
		ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_LOST, BatchId: batch.ID, Quantity: n,
		Reason: "gone from the shelf",
	}))
	if err != nil {
		t.Fatalf("lose %d of batch %d: %v", n, batch.ID, err)
	}

	f.poster.damaged = nil
}

func cbaLine(product uint64, count int64, price float64) *inventoryv1.RestockRequestItem {
	return &inventoryv1.RestockRequestItem{ProductId: product, ProductCode: "SKU", Name: "line", Count: count, PriceUnit: price}
}

// create is the Owner's created batch at Gudang 5.
func (f *cbaFixture) create(t *testing.T, lines ...*inventoryv1.RestockRequestItem) *inventoryv1.RestockRequest {
	t.Helper()

	res, err := f.svc.RestockRequestCreate(cbOwnerCtx(), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: otMelati, WarehouseId: otWarehouse, Kind: cbKind, Items: lines,
	}))
	if err != nil {
		t.Fatalf("the Owner's created batch: %v", err)
	}

	f.sent.events = nil

	return res.Msg.GetRequest()
}

// analytic is every row Analytic's Restock is read from — the door's daily report and the metric's transactions — as
// one digest of their CONTENT (last_updated aside): an accept upserts into rows its create already wrote, so a count of
// rows would not see it.
func (f *cbaFixture) analytic(t *testing.T) string {
	t.Helper()

	var digest string

	err := f.db.
		Raw(`SELECT md5(
			COALESCE((SELECT string_agg((to_jsonb(d) - 'last_updated')::text, ',' ORDER BY (to_jsonb(d) - 'last_updated')::text)
				FROM inventory_door_daily_reports d), '') || '#' ||
			COALESCE((SELECT string_agg((to_jsonb(m) - 'last_updated')::text, ',' ORDER BY (to_jsonb(m) - 'last_updated')::text)
				FROM inventory_metric_transactions m), ''))`).
		Scan(&digest).
		Error
	if err != nil {
		t.Fatalf("digest Analytic's Restock rows: %v", err)
	}

	return digest
}

// raiseRestock is a plain restock of 10 Kaos raised by the selling Admin — an account, a resi, a total.
func (f *cbaFixture) raiseRestock(t *testing.T, receipt string) *inventoryv1.RestockRequest {
	t.Helper()

	res, err := f.svc.RestockRequestCreate(cbAdminCtx(), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: otMelati, WarehouseId: otWarehouse, FinanceAccountId: cbAccount, Receipt: receipt, ShipmentCost: 20000,
		Items: []*inventoryv1.RestockRequestItem{{ProductId: cbaKaos, ProductCode: "KS-01", Name: "Kaos", Count: 10, Total: 100000}},
	}))
	if err != nil {
		t.Fatalf("restock: %v", err)
	}

	f.sent.events = nil

	return res.Msg.GetRequest()
}

// cbaCounted is a line as Terima counts it: n in the box, `broken` of them broken, the good ones on one rack.
func cbaCounted(item *inventoryv1.RestockRequestItem, n, broken int64, rack uint64) *inventoryv1.RestockRequestReceivedLine {
	line := &inventoryv1.RestockRequestReceivedLine{ItemId: item.GetId(), ReceivedCount: n, BrokenCount: broken}
	if good := n - broken; good > 0 {
		line.Placements = []*inventoryv1.RestockPlacement{{PlacementId: rack, Quantity: good}}
	}

	return line
}

func (f *cbaFixture) accept(
	ctx context.Context,
	req *inventoryv1.RestockRequestAcceptRequest,
) (*inventoryv1.RestockRequest, error) {
	res, err := f.svc.RestockRequestAccept(ctx, connect.NewRequest(req))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetRequest(), nil
}

// mustAccept is warehouse staff receiving every line in full on Rak C.
func (f *cbaFixture) mustAccept(t *testing.T, rr *inventoryv1.RestockRequest) *inventoryv1.RestockRequest {
	t.Helper()

	lines := make([]*inventoryv1.RestockRequestReceivedLine, 0, len(rr.GetItems()))
	for _, item := range rr.GetItems() {
		lines = append(lines, cbaCounted(item, item.GetCount(), 0, f.rakC))
	}

	got, err := f.accept(cbStaffCtx(), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: rr.GetId(), Lines: lines,
	})
	if err != nil {
		t.Fatalf("accept the created batch: %v", err)
	}

	return got
}

func (f *cbaFixture) tx(t *testing.T, id uint64) models.InventoryTransaction {
	t.Helper()

	var out models.InventoryTransaction

	err := f.db.
		Where("id = ?", id).
		First(&out).
		Error
	if err != nil {
		t.Fatalf("transaction %d: %v", id, err)
	}

	return out
}

// changeTypes is every change type a transaction's batch and rack rows carry, each once.
func (f *cbaFixture) changeTypes(t *testing.T, txID uint64) (batch, rack []string) {
	t.Helper()

	f.db.Raw(`SELECT DISTINCT change_type FROM batch_logs WHERE transaction_id = ? ORDER BY 1`, txID).Scan(&batch)
	f.db.Raw(`SELECT DISTINCT change_type FROM product_placement_logs WHERE transaction_id = ? ORDER BY 1`, txID).Scan(&rack)

	return batch, rack
}

func (f *cbaFixture) claims(t *testing.T, txID uint64) map[uint64]int64 {
	t.Helper()

	var rows []models.ProblemClaimedTransaction

	err := f.db.
		Where("transaction_id = ?", txID).
		Find(&rows).
		Error
	if err != nil {
		t.Fatalf("claims of %d: %v", txID, err)
	}

	out := map[uint64]int64{}
	for _, r := range rows {
		out[r.ProblemID] += r.ClaimedStockCount
	}

	return out
}

func (f *cbaFixture) losses(t *testing.T, product uint64) []models.WarehouseStockProblem {
	t.Helper()

	var out []models.WarehouseStockProblem

	err := f.db.
		Where("product_id = ? AND problem_type = ?", product, models.ProblemLost).
		Order("created_at, id").
		Find(&out).
		Error
	if err != nil {
		t.Fatalf("losses of %d: %v", product, err)
	}

	return out
}

// item is the transaction's item row of one product: units and value.
func (f *cbaFixture) item(t *testing.T, txID, product uint64) (int64, float64) {
	t.Helper()

	var row models.InventoryTransactionItem

	err := f.db.
		Where("transaction_id = ? AND product_id = ?", txID, product).
		First(&row).
		Error
	if err != nil {
		t.Fatalf("item of product %d on %d: %v", product, txID, err)
	}

	return row.Quantity, row.Total
}

// NO OPEN LOSS: every good unit mints, at the price the Owner typed EXACTLY (Celana's 0,1 — whose total ÷ count is not
// 0,1 in floating point), in ONE `create_batch` transaction whose batch and rack rows and daily change rows say
// `create_batch`. Nothing on Analytic's Restock, no RestockAccepted, no debt. A plain restock accepted in the same test
// still writes all three, so none of the checks is vacuous. Root's accept is stamped as an override.
func TestCreatedBatchAccept_NoOpenLossMintsEveryUnitAtTheTypedPrice(t *testing.T) {
	f := cbaStocked(t)

	kaos := cbaLine(cbaKaos, 3, 12500)
	kaos.SupplierId = cbSupplier
	rr := f.create(t, kaos, cbaLine(cbaCelana, 3, cbDime))

	before := f.analytic(t)
	txBefore := txCount(t, f.db)

	got := f.mustAccept(t, rr)

	if got.GetStatus() != inventoryv1.RestockRequestStatus_RESTOCK_REQUEST_STATUS_ACCEPTED || got.GetKind() != cbKind {
		t.Fatalf("status %v kind %v, want ACCEPTED, CREATE_BATCH", got.GetStatus(), got.GetKind())
	}

	if n := txCount(t, f.db) - txBefore; n != 1 {
		t.Fatalf("the accept wrote %d transactions, want ONE", n)
	}

	tx := f.tx(t, got.GetTransactionId())
	if tx.TxType != models.TxCreateBatch || tx.TeamID != otMelati || tx.WarehouseID != otWarehouse || tx.IsOverride {
		t.Fatalf("transaction %+v, want create_batch of Melati at Gudang 5, no override", tx)
	}

	batchTypes, rackTypes := f.changeTypes(t, tx.ID)
	if len(batchTypes) != 1 || batchTypes[0] != models.ChangeCreateBatch || len(rackTypes) != 1 || rackTypes[0] != models.ChangeCreateBatch {
		t.Fatalf("batch rows %v, rack rows %v — want create_batch only", batchTypes, rackTypes)
	}

	var daily []string
	f.db.Raw(`SELECT DISTINCT change_type FROM inventory_stock_daily_changes WHERE product_id = ?`, cbaCelana).Scan(&daily)

	if len(daily) != 1 || daily[0] != models.ChangeCreateBatch {
		t.Fatalf("Celana's daily change rows %v, want create_batch", daily)
	}

	var minted []models.Batch
	f.db.Where("transaction_id = ?", tx.ID).Order("product_id").Find(&minted)

	if len(minted) != 2 {
		t.Fatalf("%d batches minted, want 2 — one per line", len(minted))
	}

	if minted[0].ProductID != cbaKaos || minted[0].PriceUnit != 12500 || minted[0].InitStockCount != 3 ||
		minted[0].SupplierID != cbSupplier {
		t.Fatalf("Kaos batch %+v, want 3 at Rp 12.500 from supplier %d", minted[0], cbSupplier)
	}

	if minted[1].ProductID != cbaCelana || minted[1].PriceUnit != cbDime || minted[1].InitStockCount != 3 {
		t.Fatalf("Celana batch at %v (%d units), want exactly the typed %v", minted[1].PriceUnit, minted[1].InitStockCount, cbDime)
	}

	if q, v := f.item(t, tx.ID, cbaKaos); q != 3 || v != 37500 {
		t.Fatalf("Kaos item %d / %v, want 3 / 37.500", q, v)
	}

	if rackCount(t, f.db, cbaCelana, f.rakC) != 3 || rackCount(t, f.db, cbaKaos, f.rakC) != 3 {
		t.Fatalf("Rak C does not hold the 3 + 3 received")
	}

	verifyTx(t, f.db, tx.ID)

	if ledgersAgree(t, f.db, cbaKaos) != 13 {
		t.Fatalf("Kaos does not total 10 + 3")
	}

	if n := f.analytic(t); n != before {
		t.Fatalf("Analytic's Restock rows changed (%s → %s) — a created batch writes none", before, n)
	}

	if len(f.sent.events) != 0 {
		t.Fatalf("the accept published %d event(s), want none — no RestockAccepted", len(f.sent.events))
	}

	if len(f.poster.damaged) != 0 {
		t.Fatalf("liability %+v — nothing was claimed, nothing is given back", f.poster.damaged)
	}

	// Root, through the root-team bypass, receives the next one: stamped as an override.
	rootRR := f.create(t, cbaLine(cbaCelana, 1, 500))

	rootGot, err := f.accept(opRootCtx(), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: rootRR.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{
			cbaCounted(rootRR.GetItems()[0], 1, 0, f.rakC),
		},
	})
	if err != nil {
		t.Fatalf("Root's accept: %v", err)
	}

	if rootTx := f.tx(t, rootGot.GetTransactionId()); rootTx.TxType != models.TxCreateBatch || !rootTx.IsOverride {
		t.Fatalf("Root's transaction %+v, want create_batch stamped as an override", rootTx)
	}

	// A plain restock accepted beside it still writes its facts and announces itself.
	restock := f.raiseRestock(t, "RESI-CBA-1")
	f.sent.events = nil
	before = f.analytic(t)

	res, err := f.accept(cbStaffCtx(), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: restock.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{
			cbaCounted(restock.GetItems()[0], 10, 0, f.rakC),
		},
	})
	if err != nil {
		t.Fatalf("accept the restock: %v", err)
	}

	if rt := f.tx(t, res.GetTransactionId()); rt.TxType != models.TxRestock {
		t.Fatalf("the restock's transaction is %q, want restock", rt.TxType)
	}

	if f.analytic(t) == before || len(f.sent.events) != 1 || f.sent.events[0].GetRestockAccepted() == nil {
		t.Fatalf("the restock wrote no Analytic rows or did not announce RestockAccepted (%d events)", len(f.sent.events))
	}
}

// MORE UNITS THAN OPEN LOSSES: the oldest loss first (batch 2's 1 at 12.000), then the next (batch 1's 2 at 10.000) —
// each back into its own batch at its own price — and only the 2 left over mint at the typed 15.000. One transaction
// holds the claims and the mint; the warehouse's debt for the claimed units (Rp 32.000) is given back, keyed by it.
func TestCreatedBatchAccept_ClaimsTheOldestOpenLossesFirstThenMints(t *testing.T) {
	f := cbaStocked(t)
	bs := f.batches(t, cbaKaos)

	f.lose(t, bs[1], f.rakB, 1)
	f.lose(t, bs[0], f.rakA, 2)

	losses := f.losses(t, cbaKaos)
	if len(losses) != 2 || losses[0].BatchID != bs[1].ID {
		t.Fatalf("losses %+v, want batch 2's first", losses)
	}

	rr := f.create(t, cbaLine(cbaKaos, 5, 15000))
	got := f.mustAccept(t, rr)
	txID := got.GetTransactionId()

	if tx := f.tx(t, txID); tx.TxType != models.TxCreateBatch {
		t.Fatalf("transaction %q, want create_batch", tx.TxType)
	}

	claims := f.claims(t, txID)
	if len(claims) != 2 || claims[losses[0].ID] != 1 || claims[losses[1].ID] != 2 {
		t.Fatalf("claims %v, want 1 of the oldest loss and 2 of the next, on the create_batch transaction", claims)
	}

	for _, l := range f.losses(t, cbaKaos) {
		if l.ClaimedStockCount != l.ClaimableStockCount {
			t.Fatalf("loss %+v left open", l)
		}
	}

	after := f.batches(t, cbaKaos)
	if len(after) != 3 || after[0].StockCount != 8 || after[1].StockCount != 2 || after[2].StockCount != 2 ||
		after[2].PriceUnit != 15000 || after[2].TransactionID != txID {
		t.Fatalf("batches %+v, want 8 · 2 (each loss back) · a new 2 at Rp 15.000", after)
	}

	batchTypes, rackTypes := f.changeTypes(t, txID)
	if len(batchTypes) != 1 || batchTypes[0] != models.ChangeCreateBatch || len(rackTypes) != 1 || rackTypes[0] != models.ChangeCreateBatch {
		t.Fatalf("batch rows %v, rack rows %v — the claims too are create_batch rows", batchTypes, rackTypes)
	}

	if len(f.poster.damaged) != 1 || f.poster.damaged[0].kind != inventory_v1.StockDamageFound ||
		f.poster.damaged[0].amount != 32000 || f.poster.damaged[0].ownerTeamID != otMelati ||
		f.poster.damaged[0].warehouseID != otWarehouse || f.poster.damaged[0].movementID != txID {
		t.Fatalf("liability %+v, want the claims' Rp 32.000 given back to Gudang 5 by Melati, keyed by the transaction", f.poster.damaged)
	}

	if q, v := f.item(t, txID, cbaKaos); q != 5 || v != 62000 {
		t.Fatalf("item %d / %v, want 5 / 62.000 (32.000 claimed + 30.000 minted)", q, v)
	}

	// Every good unit on the rack the accept named, claimed or minted.
	if n := rackCount(t, f.db, cbaKaos, f.rakC); n != 5 {
		t.Fatalf("Rak C holds %d, want 5", n)
	}

	verifyTx(t, f.db, txID)

	if ledgersAgree(t, f.db, cbaKaos) != 12 {
		t.Fatalf("Kaos does not total 10 − 3 lost + 5")
	}

	if len(f.sent.events) != 0 {
		t.Fatalf("the accept published %d event(s), want none", len(f.sent.events))
	}
}

// FEWER UNITS THAN OPEN LOSSES: 2 units over 3 open — the oldest loss in full, the next for 1 — and nothing mints. The
// second loss stays open for its last unit; the debt given back is what was claimed (12.000 + 10.000).
func TestCreatedBatchAccept_FewerUnitsThanOpenClaimOnlyAndMintNothing(t *testing.T) {
	f := cbaStocked(t)
	bs := f.batches(t, cbaKaos)

	f.lose(t, bs[1], f.rakB, 1)
	f.lose(t, bs[0], f.rakA, 2)

	rr := f.create(t, cbaLine(cbaKaos, 2, 15000))
	txID := f.mustAccept(t, rr).GetTransactionId()

	var minted int64
	f.db.Model(&models.Batch{}).Where("transaction_id = ?", txID).Count(&minted)

	if minted != 0 {
		t.Fatalf("%d batch(es) minted, want none — every unit claimed a loss", minted)
	}

	losses := f.losses(t, cbaKaos)
	if losses[0].ClaimedStockCount != 1 || losses[1].ClaimedStockCount != 1 || losses[1].ClaimableStockCount != 2 {
		t.Fatalf("losses %+v, want the oldest claimed 1/1, the next 1/2", losses)
	}

	if len(f.poster.damaged) != 1 || f.poster.damaged[0].amount != 22000 || f.poster.damaged[0].kind != inventory_v1.StockDamageFound {
		t.Fatalf("liability %+v, want Rp 22.000 given back", f.poster.damaged)
	}

	if q, v := f.item(t, txID, cbaKaos); q != 2 || v != 22000 {
		t.Fatalf("item %d / %v, want 2 / 22.000", q, v)
	}

	verifyTx(t, f.db, txID)
	ledgersAgree(t, f.db, cbaKaos)
}

// TWO LINES, ONE CLAIMED AND ONE MINTED: Kaos's 2 claim its open loss (no mint), Celana — never lost here — mints its 3
// at 0,1; both in the ONE create_batch transaction, the debt given back the Kaos claim's alone.
func TestCreatedBatchAccept_TwoLinesOneClaimedOneMinted(t *testing.T) {
	f := cbaStocked(t)
	bs := f.batches(t, cbaKaos)

	f.lose(t, bs[0], f.rakA, 2)

	rr := f.create(t, cbaLine(cbaKaos, 2, 15000), cbaLine(cbaCelana, 3, cbDime))
	txID := f.mustAccept(t, rr).GetTransactionId()

	var minted []models.Batch
	f.db.Where("transaction_id = ?", txID).Find(&minted)

	if len(minted) != 1 || minted[0].ProductID != cbaCelana || minted[0].InitStockCount != 3 || minted[0].PriceUnit != cbDime {
		t.Fatalf("minted %+v, want Celana's 3 at 0,1 only", minted)
	}

	if q, v := f.item(t, txID, cbaKaos); q != 2 || v != 20000 {
		t.Fatalf("Kaos item %d / %v, want 2 / 20.000 claimed", q, v)
	}

	if q, v := f.item(t, txID, cbaCelana); q != 3 || v != 3*cbDime {
		t.Fatalf("Celana item %d / %v, want 3 / %v minted", q, v, 3*cbDime)
	}

	if len(f.poster.damaged) != 1 || f.poster.damaged[0].amount != 20000 {
		t.Fatalf("liability %+v, want Kaos's Rp 20.000 given back", f.poster.damaged)
	}

	verifyTx(t, f.db, txID)
}

// BROKEN AND MISSING AT ITS TERIMA, as on a restock — at the line's typed price: Kaos 3 in the box, 1 broken; Celana 2
// of 3, 1 missing. The problem rows carry 12.500 and EXACTLY 0,1; the good units (2 + 2) mint at the same prices.
func TestCreatedBatchAccept_BrokenAndMissingAtTheTypedPrice(t *testing.T) {
	f := cbaStocked(t)

	rr := f.create(t, cbaLine(cbaKaos, 3, 12500), cbaLine(cbaCelana, 3, cbDime))
	items := rr.GetItems()

	got, err := f.accept(cbStaffCtx(), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: rr.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{
			cbaCounted(items[0], 3, 1, f.rakC), cbaCounted(items[1], 2, 0, f.rakC),
		},
	})
	if err != nil {
		t.Fatalf("accept: %v", err)
	}

	var problems []models.RestockProblemItem
	f.db.Where("restock_id = ?", rr.GetId()).Order("product_id").Find(&problems)

	if len(problems) != 2 {
		t.Fatalf("problem rows %+v, want Kaos broken and Celana missing", problems)
	}

	if problems[0].ProductID != cbaKaos || problems[0].ProblemType != "broken" || problems[0].Count != 1 ||
		problems[0].PriceUnit != 12500 || problems[0].Total != 12500 {
		t.Fatalf("Kaos problem %+v, want 1 broken at Rp 12.500", problems[0])
	}

	if problems[1].ProductID != cbaCelana || problems[1].ProblemType != "missing" || problems[1].Count != 1 ||
		problems[1].PriceUnit != cbDime || problems[1].Total != cbDime {
		t.Fatalf("Celana problem %+v, want 1 missing at exactly %v", problems[1], cbDime)
	}

	var minted []models.Batch
	f.db.Where("transaction_id = ?", got.GetTransactionId()).Order("product_id").Find(&minted)

	if len(minted) != 2 || minted[0].InitStockCount != 2 || minted[0].PriceUnit != 12500 ||
		minted[1].InitStockCount != 2 || minted[1].PriceUnit != cbDime {
		t.Fatalf("minted %+v, want Kaos 2 at 12.500 and Celana 2 at exactly %v", minted, cbDime)
	}

	verifyTx(t, f.db, got.GetTransactionId())
}

// NO COURIER: a courier's charge at a created batch's Terima is refused — InvalidArgument, created_batch_no_courier —
// before anything is written (never 00076's CHECK as an Internal error). With no charge, a note is kept as typed and a
// slip is dropped, as on a restock; a restock still takes its charge.
func TestCreatedBatchAccept_ACourierChargeIsRefused(t *testing.T) {
	f := cbaStocked(t)

	rr := f.create(t, cbaLine(cbaCelana, 2, 500))
	line := cbaCounted(rr.GetItems()[0], 2, 0, f.rakC)
	txBefore := txCount(t, f.db)

	_, err := f.accept(cbStaffCtx(), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: rr.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{line},
		WarehouseAdditionalCost: 5000, WarehouseAdditionalCostNote: courierNote,
	})
	if connect.CodeOf(err) != connect.CodeInvalidArgument || refusalOf(t, err).GetCreatedBatchNoCourier() == nil {
		t.Fatalf("err = %v, want InvalidArgument created_batch_no_courier", err)
	}

	if n := txCount(t, f.db); n != txBefore {
		t.Fatalf("a refused accept wrote %d transaction(s)", n-txBefore)
	}

	var still models.Restock
	f.db.Where("id = ?", rr.GetId()).First(&still)

	if still.Status != "arrived" || still.TransactionID != 0 {
		t.Fatalf("restock %s / tx %d after the refusal, want arrived and untouched", still.Status, still.TransactionID)
	}

	got, err := f.accept(cbStaffCtx(), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: rr.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{line},
		WarehouseAdditionalCostNote: courierNote, WarehouseAdditionalCostFile: "doc-slip-1",
	})
	if err != nil {
		t.Fatalf("accept with no charge: %v", err)
	}

	if got.GetWarehouseAdditionalCost() != 0 || got.GetWarehouseAdditionalCostNote() != courierNote ||
		got.GetWarehouseAdditionalCostFile() != "" {
		t.Fatalf("charge %v note %q slip %q, want 0, the note kept, no slip", got.GetWarehouseAdditionalCost(),
			got.GetWarehouseAdditionalCostNote(), got.GetWarehouseAdditionalCostFile())
	}

	restock := f.raiseRestock(t, "RESI-CBA-2")

	_, err = f.accept(cbStaffCtx(), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: restock.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{
			cbaCounted(restock.GetItems()[0], 10, 0, f.rakC),
		},
		WarehouseAdditionalCost: 5000, WarehouseAdditionalCostNote: courierNote,
	})
	if err != nil {
		t.Fatalf("a restock's charge was refused: %v", err)
	}
}

// RECEIVED ONCE: a second Terima of a received created batch is refused as a restock's is, and nothing more is written.
func TestCreatedBatchAccept_TheSecondAcceptIsRefused(t *testing.T) {
	f := cbaStocked(t)

	rr := f.create(t, cbaLine(cbaCelana, 2, 500))
	f.mustAccept(t, rr)

	txBefore := txCount(t, f.db)

	_, err := f.accept(cbStaffCtx(), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: rr.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{
			cbaCounted(rr.GetItems()[0], 2, 0, f.rakC),
		},
	})
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("err = %v, want FailedPrecondition", err)
	}

	if n := txCount(t, f.db); n != txBefore {
		t.Fatalf("the refused second accept wrote %d transaction(s)", n-txBefore)
	}
}
