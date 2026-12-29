package inventory_v1_test

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// A CREATED BATCH AFTER ITS TERIMA, READ (docs/business/inventory/batch_decision.md#the-selling-owner-creates-a-batch,
// point 2 — its own kind — backlog #560 phase B2): its received-count correction is its own kind too and is refused
// where it meets a lost unit; the batch reads *Buat Batch #N*, the ledger names its rows as their own kind, the daily
// moves count them under their own types; the selling stock screens and Analytic's Ongoing Stock leave it out until
// its Terima; Analytic's Restock, the owner's last restock and the supplier's bought figures leave it out, while Ready
// stock, the stock value and the supplier's sold totals count it as any batch; the RestockAccepted / count-corrected
// backfill readers announce nothing of it. The fixture is cbaStocked's (restock_create_batch_accept_test.go).

func cbrWarehouseOwner() context.Context {
	return ctxAs(70, otWarehouse, role_basev1.Role_ROLE_WAREHOUSE_OWNER)
}

func cbrItem(t *testing.T, rr *inventoryv1.RestockRequest, product uint64) *inventoryv1.RestockRequestItem {
	t.Helper()

	for _, it := range rr.GetItems() {
		if it.GetProductId() == product {
			return it
		}
	}

	t.Fatalf("restock %d has no line of product %d", rr.GetId(), product)

	return nil
}

// cbrCorrect is the receiving warehouse's Owner correcting one line's received count from → to, the units on Rak C.
func (f *cbaFixture) cbrCorrect(t *testing.T, rr *inventoryv1.RestockRequest, product uint64, from, to int64) error {
	t.Helper()

	_, err := f.svc.RestockReceivedCountCorrect(cbrWarehouseOwner(), connect.NewRequest(&inventoryv1.RestockReceivedCountCorrectRequest{
		TeamId: otWarehouse, RequestId: rr.GetId(), Reason: "Salah ketik saat terima",
		Lines: []*inventoryv1.ReceivedCountLine{{
			ItemId: cbrItem(t, rr, product).GetId(), ExpectedReceivedCount: from, ReceivedCount: to, PlacementId: f.rakC,
		}},
	}))

	return err
}

// cbrTx is the restock's accept transaction.
func (f *cbaFixture) cbrTx(t *testing.T, restockID uint64) uint64 {
	t.Helper()

	var tx uint64

	err := f.db.Raw(`SELECT transaction_id FROM restocks WHERE id = ?`, restockID).Scan(&tx).Error
	if err != nil || tx == 0 {
		t.Fatalf("restock %d's transaction: %d, %v", restockID, tx, err)
	}

	return tx
}

// cbrCorrectionTypes is every change type the restock's correction transactions wrote, batch and rack rows alike.
func (f *cbaFixture) cbrCorrectionTypes(t *testing.T, restockID uint64) []string {
	t.Helper()

	var types []string

	err := f.db.Raw(`
		SELECT DISTINCT change_type FROM (
			SELECT change_type FROM batch_logs WHERE transaction_id IN
				(SELECT transaction_id FROM restock_count_corrections WHERE restock_id = @r)
			UNION ALL
			SELECT change_type FROM product_placement_logs WHERE transaction_id IN
				(SELECT transaction_id FROM restock_count_corrections WHERE restock_id = @r)
		) x ORDER BY 1`, map[string]any{"r": restockID}).
		Scan(&types).
		Error
	if err != nil {
		t.Fatalf("correction change types: %v", err)
	}

	return types
}

// THE CORRECTION OF ITS OWN KIND: a created batch's line with no claim is corrected as a restock line — units out of
// its batch, a missing line's first good unit minted at the price the Owner typed EXACTLY (Celana's 0,1, which its total
// ÷ count is not) — but its batch and rack rows say `create_batch_correction`, its daily change rows too, nothing lands
// on Analytic's Restock (no door row) and no RestockReceivedCountCorrected is sent.
func TestCreatedBatchCorrection_RunsAsARestockLineUnderItsOwnKind(t *testing.T) {
	f := cbaStocked(t)

	kaos := cbaLine(cbaKaos, 3, 12500)
	kaos.SupplierId = cbSupplier
	rr := f.create(t, kaos, cbaLine(cbaCelana, 3, cbDime))

	// Kaos 3 in full; Celana 2 of 3 arrived, both broken — no good unit, no batch of its own.
	_, err := f.accept(cbStaffCtx(), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: rr.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{
			cbaCounted(cbrItem(t, rr, cbaKaos), 3, 0, f.rakC), cbaCounted(cbrItem(t, rr, cbaCelana), 2, 2, f.rakC),
		},
	})
	if err != nil {
		t.Fatalf("accept: %v", err)
	}

	if got := f.batches(t, cbaCelana); len(got) != 0 {
		t.Fatalf("Celana has %d batch(es) after an all-broken Terima, want none", len(got))
	}

	analytic := f.analytic(t)
	f.sent.events = nil

	err = f.cbrCorrect(t, rr, cbaKaos, 3, 2)
	if err != nil {
		t.Fatalf("correct Kaos 3 → 2: %v", err)
	}

	err = f.cbrCorrect(t, rr, cbaCelana, 2, 3)
	if err != nil {
		t.Fatalf("correct Celana 2 → 3: %v", err)
	}

	if got := f.cbrCorrectionTypes(t, rr.GetId()); len(got) != 1 || got[0] != models.ChangeCreateBatchCorrection {
		t.Fatalf("the corrections' batch and rack rows say %v, want [create_batch_correction]", got)
	}

	var daily []string

	f.db.Raw(`SELECT DISTINCT change_type FROM inventory_stock_daily_changes
		WHERE warehouse_id = ? AND change_type LIKE '%correction' ORDER BY 1`, otWarehouse).Scan(&daily)

	if len(daily) != 1 || daily[0] != models.ChangeCreateBatchCorrection {
		t.Fatalf("daily change rows of the corrections say %v, want [create_batch_correction]", daily)
	}

	kaosBatch := f.batches(t, cbaKaos)
	minted := kaosBatch[len(kaosBatch)-1]

	if minted.StockCount != 2 || minted.StockValuation != 25000 {
		t.Fatalf("Kaos's batch holds %d worth %v, want 2 worth 25000 (one phantom unit out at 12.500)",
			minted.StockCount, minted.StockValuation)
	}

	// The batch's own record reads the unit out as Hilang (koreksi), never Terpakai — by its value as by its units.
	detail, err := f.svc.BatchDetail(cbStaffCtx(), connect.NewRequest(&inventoryv1.BatchDetailRequest{
		TeamId: otWarehouse, BatchId: minted.ID,
	}))
	if err != nil {
		t.Fatalf("BatchDetail: %v", err)
	}

	if b := detail.Msg.GetBatch(); b.GetLost() != 1 || b.GetUsed() != 0 || detail.Msg.GetLostValue() != 12500 ||
		detail.Msg.GetUsedValue() != 0 {
		t.Fatalf("the batch reads Hilang %d (Rp %v), Terpakai %d (Rp %v) — want 1 (Rp 12.500) and 0 (Rp 0)",
			b.GetLost(), detail.Msg.GetLostValue(), b.GetUsed(), detail.Msg.GetUsedValue())
	}

	celana := f.batches(t, cbaCelana)
	if len(celana) != 1 || celana[0].StockCount != 1 || celana[0].PriceUnit != cbDime {
		t.Fatalf("Celana's batches = %+v, want one of 1 unit at exactly %v (the typed price)", celana, cbDime)
	}

	if got := f.analytic(t); got != analytic {
		t.Fatal("the corrections wrote onto Analytic's Restock (a door row) — a created batch is not on it")
	}

	if len(f.sent.events) != 0 {
		t.Fatalf("the corrections sent %d event(s), want none (no RestockReceivedCountCorrected)", len(f.sent.events))
	}
}

// REFUSED WHERE IT MEETS A LOST UNIT (the spec's ⚠ correction row): a line whose good units claimed a lost unit at its
// Terima is refused either way, and a RAISE of a line while the team has an open loss of that product here is refused —
// FailedPrecondition, created_batch_correction_claims naming the product, nothing written. Lowering beside the open
// loss runs.
func TestCreatedBatchCorrection_RefusedWhereItMeetsALostUnit(t *testing.T) {
	f := cbaStocked(t)

	f.lose(t, f.batches(t, cbaKaos)[0], f.rakA, 2)

	rr := f.create(t, cbaLine(cbaKaos, 1, 15000), cbaLine(cbaCelana, 3, cbDime))

	// Kaos's one unit claims a lost unit back into batch 1; Celana 2 of 3 arrived and mint.
	_, err := f.accept(cbStaffCtx(), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: rr.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{
			cbaCounted(cbrItem(t, rr, cbaKaos), 1, 0, f.rakC), cbaCounted(cbrItem(t, rr, cbaCelana), 2, 0, f.rakC),
		},
	})
	if err != nil {
		t.Fatalf("accept: %v", err)
	}

	refused := func(what string, err error, product uint64) {
		t.Helper()

		if connect.CodeOf(err) != connect.CodeFailedPrecondition {
			t.Fatalf("%s: err = %v, want FailedPrecondition", what, err)
		}

		if got := refusalOf(t, err).GetCreatedBatchCorrectionClaims(); got == nil || got.GetProductId() != product {
			t.Fatalf("%s: refusal = %v, want created_batch_correction_claims naming product %d", what, refusalOf(t, err), product)
		}
	}

	refused("Kaos (claimed at Terima) 1 → 0", f.cbrCorrect(t, rr, cbaKaos, 1, 0), cbaKaos)

	// Celana claimed nothing — but one of its units is now lost on Rak C: an open loss of Celana here.
	f.lose(t, f.batches(t, cbaCelana)[0], f.rakC, 1)

	refused("Celana raised 2 → 3 beside an open loss", f.cbrCorrect(t, rr, cbaCelana, 2, 3), cbaCelana)

	var corrections int64

	f.db.Model(&models.RestockCountCorrection{}).Where("restock_id = ?", rr.GetId()).Count(&corrections)

	if corrections != 0 {
		t.Fatalf("%d correction row(s) after two refusals, want none", corrections)
	}

	err = f.cbrCorrect(t, rr, cbaCelana, 2, 1)
	if err != nil {
		t.Fatalf("Celana lowered 2 → 1 beside the open loss: %v, want it to run", err)
	}
}

// THE BATCH, ITS HISTORY AND ITS DAILY MOVES: the batch a created batch minted reads origin CREATE_BATCH with its
// restock as the delivery (*Buat Batch #N*) on the warehouse's list, its detail and the owner's list; the OLD batch its
// claim returned a unit to keeps RESTOCK. The ledger names the Terima's rows (claim and mint) CREATE_BATCH — a filter
// of that kind finds them alone, RECEIVE reaches them beside the restocks' — and the correction ADJUST with its
// KOREKSI JUMLAH TERIMA label. The daily moves count them as CREATE_BATCH and CREATE_BATCH_CORRECTION.
func TestCreatedBatchReads_OriginHistoryAndDailyMoves(t *testing.T) {
	f := cbaStocked(t)

	f.lose(t, f.batches(t, cbaKaos)[0], f.rakA, 2)

	rr := f.create(t, cbaLine(cbaKaos, 5, 15000), cbaLine(cbaCelana, 3, cbDime))
	f.mustAccept(t, rr)

	err := f.cbrCorrect(t, rr, cbaCelana, 3, 2)
	if err != nil {
		t.Fatalf("correct Celana 3 → 2: %v", err)
	}

	kaos := f.batches(t, cbaKaos)
	minted := kaos[len(kaos)-1]

	if minted.TransactionID != f.cbrTx(t, rr.GetId()) || minted.InitStockCount != 3 {
		t.Fatalf("Kaos's newest batch = %+v, want the Terima's mint of 3", minted)
	}

	origins := func(what string, batches []*inventoryv1.StockBatch) {
		t.Helper()

		seen := 0

		for _, b := range batches {
			want, delivery := inventoryv1.BatchOrigin_BATCH_ORIGIN_RESTOCK, b.GetDeliveryId()
			if b.GetId() == minted.ID {
				want, delivery = inventoryv1.BatchOrigin_BATCH_ORIGIN_CREATE_BATCH, rr.GetId()
				seen++
			}

			if b.GetOrigin() != want || b.GetDeliveryId() != delivery {
				t.Fatalf("%s: batch %d origin %v delivery %d, want %v delivery %d", what, b.GetId(), b.GetOrigin(),
					b.GetDeliveryId(), want, delivery)
			}
		}

		if seen != 1 || len(batches) != 3 {
			t.Fatalf("%s: %d batch(es), the minted one %d time(s) — want 3 and once", what, len(batches), seen)
		}
	}

	list, err := f.svc.BatchList(cbStaffCtx(), connect.NewRequest(&inventoryv1.BatchListRequest{
		TeamId: otWarehouse, Filter: &inventoryv1.BatchListFilter{ProductId: cbaKaos}, Page: page1(),
	}))
	if err != nil {
		t.Fatalf("BatchList: %v", err)
	}

	origins("the warehouse's list", batchRows(list.Msg))
	origins("the owner's list", ownerBatches(t, f.svc, otMelati, cbaKaos, otWarehouse))

	detail, err := f.svc.BatchDetail(cbStaffCtx(), connect.NewRequest(&inventoryv1.BatchDetailRequest{
		TeamId: otWarehouse, BatchId: minted.ID,
	}))
	if err != nil {
		t.Fatalf("BatchDetail: %v", err)
	}

	if b := detail.Msg.GetBatch(); b.GetOrigin() != inventoryv1.BatchOrigin_BATCH_ORIGIN_CREATE_BATCH || b.GetDeliveryId() != rr.GetId() {
		t.Fatalf("the detail reads origin %v delivery %d, want CREATE_BATCH delivery %d", b.GetOrigin(), b.GetDeliveryId(), rr.GetId())
	}

	history := func(product uint64, kinds ...inventoryv1.MovementKind) map[inventoryv1.MovementKind]int64 {
		t.Helper()

		res, err := f.svc.StockHistory(cbStaffCtx(), connect.NewRequest(&inventoryv1.StockHistoryRequest{
			WarehouseId: otWarehouse, Filter: &inventoryv1.StockHistoryFilter{ProductId: product, Kinds: kinds},
			Page: page1(),
		}))
		if err != nil {
			t.Fatalf("StockHistory: %v", err)
		}

		out := map[inventoryv1.MovementKind]int64{}
		for _, m := range stockHistoryRows(res.Msg) {
			out[m.GetKind()] += m.GetDelta()
		}

		return out
	}

	all := history(cbaKaos)
	if all[inventoryv1.MovementKind_MOVEMENT_KIND_CREATE_BATCH] != 5 || all[inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE] != 10 {
		t.Fatalf("Kaos's history = %v, want CREATE_BATCH +5 (2 claimed, 3 minted) beside RECEIVE +10", all)
	}

	if got := history(cbaKaos, inventoryv1.MovementKind_MOVEMENT_KIND_CREATE_BATCH); len(got) != 1 ||
		got[inventoryv1.MovementKind_MOVEMENT_KIND_CREATE_BATCH] != 5 {
		t.Fatalf("Kaos's history narrowed to CREATE_BATCH = %v, want its +5 alone", got)
	}

	if got := history(cbaKaos, inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE); len(got) != 2 ||
		got[inventoryv1.MovementKind_MOVEMENT_KIND_CREATE_BATCH] != 5 || got[inventoryv1.MovementKind_MOVEMENT_KIND_RECEIVE] != 10 {
		t.Fatalf("Kaos's history narrowed to RECEIVE = %v, want the restocks' +10 and the created batch's +5", got)
	}

	celanaHistory, err := f.svc.StockHistory(cbStaffCtx(), connect.NewRequest(&inventoryv1.StockHistoryRequest{
		WarehouseId: otWarehouse, Filter: &inventoryv1.StockHistoryFilter{ProductId: cbaCelana}, Page: page1(),
	}))
	if err != nil {
		t.Fatalf("StockHistory Celana: %v", err)
	}

	labelled := 0

	for _, m := range stockHistoryRows(celanaHistory.Msg) {
		if m.GetKind() != inventoryv1.MovementKind_MOVEMENT_KIND_ADJUST {
			continue
		}

		label := m.GetReceivedCountCorrection()
		if m.GetDelta() != -1 || label.GetFromCount() != 3 || label.GetToCount() != 2 || label.GetRestockId() != rr.GetId() {
			t.Fatalf("Celana's correction row = %v, want ADJUST −1 labelled 3 → 2 of restock %d", m, rr.GetId())
		}

		labelled++
	}

	if labelled != 1 {
		t.Fatalf("Celana's history has %d correction row(s), want 1", labelled)
	}

	if got := history(cbaCelana, inventoryv1.MovementKind_MOVEMENT_KIND_ADJUST); len(got) != 1 ||
		got[inventoryv1.MovementKind_MOVEMENT_KIND_ADJUST] != -1 {
		t.Fatalf("Celana's history narrowed to ADJUST = %v, want the correction's −1 alone", got)
	}

	moves := func(product uint64) *inventoryv1.ProductDailyMove {
		t.Helper()

		res, err := f.svc.ProductDailyMoves(context.Background(), connect.NewRequest(&inventoryv1.ProductDailyMovesRequest{
			TeamId: otMelati, Filter: &inventoryv1.ProductDailyMovesFilter{ProductId: product, WarehouseId: otWarehouse},
		}))
		if err != nil {
			t.Fatalf("ProductDailyMoves: %v", err)
		}

		return pdmDays(t, res.Msg)[0]
	}

	kinds := func(d *inventoryv1.ProductDailyMove) map[inventoryv1.StockChangeType]int64 {
		out := map[inventoryv1.StockChangeType]int64{}
		for _, k := range d.GetKinds() {
			out[k.GetChangeType()] += k.GetUnits()
		}

		return out
	}

	celana := moves(cbaCelana)
	if got := kinds(celana); len(got) != 2 || got[inventoryv1.StockChangeType_STOCK_CHANGE_TYPE_CREATE_BATCH] != 3 ||
		got[inventoryv1.StockChangeType_STOCK_CHANGE_TYPE_CREATE_BATCH_CORRECTION] != -1 ||
		celana.GetInUnits() != 3 || celana.GetOutUnits() != 1 {
		t.Fatalf("Celana's day = %v in %d out %d, want CREATE_BATCH +3, CREATE_BATCH_CORRECTION −1, in 3, out 1",
			got, celana.GetInUnits(), celana.GetOutUnits())
	}

	if got := kinds(moves(cbaKaos)); got[inventoryv1.StockChangeType_STOCK_CHANGE_TYPE_CREATE_BATCH] != 5 ||
		got[inventoryv1.StockChangeType_STOCK_CHANGE_TYPE_RESTOCK] != 10 {
		t.Fatalf("Kaos's day = %v, want CREATE_BATCH +5 (claims and mint) beside RESTOCK +10", got)
	}
}

// THE SELLING STOCK SCREENS (the spec's *selling stock screens' "ongoing"* row): a created batch waiting for its Terima
// is not stock on its way — OwnerStockStat, OwnerStockByIds, DiscoverStockByIds and ProductStockSummary count the
// ongoing restock's 10 units and Rp 100.000 and nothing of it. After its Terima it is Ready stock and stock value as any
// batch, while the owner's last restock stays the restocks' (a created batch is never a restock).
func TestCreatedBatchReads_TheSellingStockScreensTakeItOnlyAtTerima(t *testing.T) {
	f := cbaStocked(t)

	f.raiseRestock(t, "RESI-ONGOING")
	rr := f.create(t, cbaLine(cbaKaos, 4, 15000))

	stat := func() *inventoryv1.OwnerStockPreview {
		t.Helper()

		res, err := f.svc.OwnerStockStat(cbOwnerCtx(), connect.NewRequest(&inventoryv1.OwnerStockStatRequest{
			TeamId: otMelati, Filter: &inventoryv1.OwnerStockStatFilter{WarehouseId: otWarehouse},
		}))
		if err != nil {
			t.Fatalf("OwnerStockStat: %v", err)
		}

		return res.Msg.GetPreview()
	}

	summary := func() *inventoryv1.ProductStockSummaryResponse {
		t.Helper()

		res, err := f.svc.ProductStockSummary(cbStaffCtx(), connect.NewRequest(&inventoryv1.ProductStockSummaryRequest{
			TeamId: otWarehouse, ProductId: cbaKaos,
		}))
		if err != nil {
			t.Fatalf("ProductStockSummary: %v", err)
		}

		return res.Msg
	}

	discover := func() int64 {
		t.Helper()

		res, err := f.svc.DiscoverStockByIds(ctxUser(9), connect.NewRequest(&inventoryv1.DiscoverStockByIdsRequest{
			TeamId: otMelati, ProductIds: []uint64{cbaKaos}, WarehouseId: otWarehouse,
		}))
		if err != nil {
			t.Fatalf("DiscoverStockByIds: %v", err)
		}

		for _, it := range res.Msg.GetItems() {
			if it.GetProductId() == cbaKaos {
				return it.GetOngoingQty()
			}
		}

		return 0
	}

	ongoing := func(when string) {
		t.Helper()

		s := stat()
		item := ownerStock(t, f.svc, otMelati, otWarehouse, []uint64{cbaKaos})[cbaKaos]
		p := summary()

		if s.GetOngoingQty() != 10 || s.GetOngoingValueEst() != 100000 ||
			item.GetOngoingQty() != 10 || item.GetOngoingValueEst() != 100000 ||
			discover() != 10 || p.GetOngoingQty() != 10 || p.GetOngoingValueEst() != 100000 {
			t.Fatalf("%s: ongoing stat %d/%v, by ids %d/%v, discover %d, summary %d/%v — want 10 / Rp 100.000 each "+
				"(the restock's alone)", when, s.GetOngoingQty(), s.GetOngoingValueEst(), item.GetOngoingQty(),
				item.GetOngoingValueEst(), discover(), p.GetOngoingQty(), p.GetOngoingValueEst())
		}
	}

	ongoing("before Terima")

	lastRestock := stat().GetLastRestockUnix()
	lastByID := ownerStock(t, f.svc, otMelati, otWarehouse, []uint64{cbaKaos})[cbaKaos].GetLastRestockUnix()

	f.mustAccept(t, rr)

	// The minted batch a day newer than every restock's, so a last restock that counted it would move.
	f.db.Exec(`UPDATE batches SET created_at = created_at + interval '1 day' WHERE transaction_id = ?`, f.cbrTx(t, rr.GetId()))

	ongoing("after Terima")

	s := stat()
	item := ownerStock(t, f.svc, otMelati, otWarehouse, []uint64{cbaKaos})[cbaKaos]
	p := summary()

	// Ready: batch 1's 8 at 10.000 and batch 2's 2 at 12.000, plus the created batch's 4 at 15.000.
	if s.GetReadyQty() != 14 || s.GetReadyValue() != 164000 || item.GetReadyQty() != 14 || item.GetReadyValue() != 164000 ||
		p.GetReadyQty() != 14 || p.GetReadyValue() != 164000 {
		t.Fatalf("ready stat %d/%v, by ids %d/%v, summary %d/%v — want 14 worth Rp 164.000 each", s.GetReadyQty(),
			s.GetReadyValue(), item.GetReadyQty(), item.GetReadyValue(), p.GetReadyQty(), p.GetReadyValue())
	}

	if s.GetLastRestockUnix() != lastRestock || item.GetLastRestockUnix() != lastByID || lastRestock == 0 {
		t.Fatalf("last restock stat %d (was %d), by ids %d (was %d) — a created batch is never a restock",
			s.GetLastRestockUnix(), lastRestock, item.GetLastRestockUnix(), lastByID)
	}
}

// THE SUPPLIER AND THE BACKFILL READERS: a created batch of a supplier's goods is never BOUGHT from it — SupplierGoods
// counts one restock, ProductSupplierGoods one delivery whose units its own correction moves and the created batch's
// correction does not — while its units SOLD count to the supplier (by the batch) and its units on the shelf are
// ready. AcceptedRestocks, RestockAcceptedEventsOn and the count-corrected readers announce the restock alone.
func TestCreatedBatchReads_TheSupplierAndTheBackfillReaders(t *testing.T) {
	f := cbaStocked(t)

	res, err := f.svc.RestockRequestCreate(cbAdminCtx(), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: otMelati, WarehouseId: otWarehouse, FinanceAccountId: cbAccount, Receipt: "RESI-SUPPLIER",
		Items: []*inventoryv1.RestockRequestItem{{
			ProductId: cbaCelana, ProductCode: "CL-01", Name: "Celana", Count: 5, Total: 50000, SupplierId: cbSupplier,
		}},
	}))
	if err != nil {
		t.Fatalf("restock: %v", err)
	}

	restock := res.Msg.GetRequest()
	f.mustAccept(t, restock)

	cl := cbaLine(cbaCelana, 3, cbDime)
	cl.SupplierId = cbSupplier
	rr := f.create(t, cl)
	f.mustAccept(t, rr)

	for _, c := range []struct {
		rr       *inventoryv1.RestockRequest
		from, to int64
	}{{restock, 5, 4}} {
		err = f.cbrCorrect(t, c.rr, cbaCelana, c.from, c.to)
		if err != nil {
			t.Fatalf("correct restock %d: %v", c.rr.GetId(), err)
		}
	}

	f.sent.events = nil

	// One order takes 5 Celana: the restock's 4, then 1 of the created batch's 3.
	_, err = f.svc.OrderTransactionCreate(ctxUser(8), connect.NewRequest(&inventoryv1.OrderTransactionCreateRequest{
		TeamId: otMelati, IdempotencyKey: "cbr-order-1", WarehouseId: otWarehouse,
		Lines: []*inventoryv1.OrderTransactionLine{line(cbaCelana, 5)},
	}))
	if err != nil {
		t.Fatalf("order take: %v", err)
	}

	// A second created batch of Celana from the supplier: 3 ordered, 2 arrived broken — no batch — then counted 3, its
	// one good unit minted by the correction (as a restock line's would be, a delivery of its restock).
	cl2 := cbaLine(cbaCelana, 3, cbDime)
	cl2.SupplierId = cbSupplier
	rr2 := f.create(t, cl2)

	_, err = f.accept(cbStaffCtx(), &inventoryv1.RestockRequestAcceptRequest{
		TeamId: otWarehouse, RequestId: rr2.GetId(), Lines: []*inventoryv1.RestockRequestReceivedLine{
			cbaCounted(cbrItem(t, rr2, cbaCelana), 2, 2, f.rakC),
		},
	})
	if err != nil {
		t.Fatalf("accept the broken created batch: %v", err)
	}

	err = f.cbrCorrect(t, rr2, cbaCelana, 2, 3)
	if err != nil {
		t.Fatalf("correct the broken created batch 2 → 3: %v", err)
	}

	goods, err := f.svc.SupplierGoods(ctxUser(1), connect.NewRequest(&inventoryv1.SupplierGoodsRequest{
		TeamId: otMelati, SupplierIds: []uint64{cbSupplier}, Group: inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_SUPPLIER,
	}))
	if err != nil {
		t.Fatalf("SupplierGoods: %v", err)
	}

	if rows := goods.Msg.GetRows(); len(rows) != 1 || rows[0].GetRestocks() != 1 || rows[0].GetSoldUnits() != 5 ||
		rows[0].GetReadyUnits() != 3 {
		t.Fatalf("supplier goods = %v, want 1 restock (bought), 5 sold (1 of them the created batch's), 3 ready", rows)
	}

	psg, err := f.svc.ProductSupplierGoods(cbOwnerCtx(), connect.NewRequest(&inventoryv1.ProductSupplierGoodsRequest{
		TeamId: otMelati, Filter: &inventoryv1.ProductSupplierGoodsFilter{ProductId: cbaCelana}, Page: page1(),
	}))
	if err != nil {
		t.Fatalf("ProductSupplierGoods: %v", err)
	}

	if rows := psgRows(psg.Msg); len(rows) != 1 || rows[0].GetDeliveries() != 1 || rows[0].GetUnits() != 4 {
		t.Fatalf("Pemasok = %v, want one row: 1 delivery of 4 units (5 corrected to 4 — the created batch's never)", rows)
	}

	var accepted []models.Restock

	err = inventory_v1.AcceptedRestocks(f.db).Find(&accepted).Error
	if err != nil {
		t.Fatalf("AcceptedRestocks: %v", err)
	}

	for _, a := range accepted {
		if a.ID == rr.GetId() {
			t.Fatalf("AcceptedRestocks lists the created batch %d", rr.GetId())
		}
	}

	if len(accepted) != 1 || accepted[0].ID != restock.GetId() {
		t.Fatalf("AcceptedRestocks = %d row(s), want the supplier's restock %d alone", len(accepted), restock.GetId())
	}

	today := time.Now().In(metricWIB).Format("2006-01-02")

	events, err := inventory_v1.RestockAcceptedEventsOn(f.db, today)
	if err != nil {
		t.Fatalf("RestockAcceptedEventsOn: %v", err)
	}

	if len(events) != 1 || events[0].GetRestockAccepted().GetRestockId() != restock.GetId() {
		t.Fatalf("RestockAcceptedEventsOn = %d event(s), want the restock's alone", len(events))
	}

	corrected, err := inventory_v1.RestockCountCorrectionEventsOn(f.db, today)
	if err != nil {
		t.Fatalf("RestockCountCorrectionEventsOn: %v", err)
	}

	if len(corrected) != 1 || corrected[0].GetRestockReceivedCountCorrected().GetRestockId() != restock.GetId() {
		t.Fatalf("RestockCountCorrectionEventsOn = %d event(s), want the restock's alone", len(corrected))
	}

	days, err := inventory_v1.RestockCountCorrectionDays(f.db, []uint64{restock.GetId(), rr2.GetId()})
	if err != nil {
		t.Fatalf("RestockCountCorrectionDays: %v", err)
	}

	if len(days) != 1 || len(days[restock.GetId()]) != 1 {
		t.Fatalf("RestockCountCorrectionDays = %v, want the restock's one day alone", days)
	}
}

// ANALYTIC (ogBook, asset_metric_fixture_test.go): a created batch waiting for its Terima is not Ongoing stock (it reads
// `restocks` directly, so this is a rule of the read, not of the facts); after its Terima it is Ready stock and its value
// as any batch, and Analytic's Restock leaves it out — created and accepted alike.
func TestCreatedBatchAnalytic_OngoingAndRestockLeaveItOutReadyCountsIt(t *testing.T) {
	b := newOgBook(t)
	now := time.Now()
	owner := role_basev1.Role_ROLE_SELLING_OWNER

	b.stock(t, ogProduct1, 4)
	b.restock(t, now, ogSelling1, ogWarehouse1, octLine{ogProduct1, 3})

	res, err := b.svc.RestockRequestCreate(ctxAs(51, ogSelling1, owner), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: ogSelling1, WarehouseId: ogWarehouse1, Kind: cbKind,
		Items: []*inventoryv1.RestockRequestItem{{ProductId: ogProduct1.id, ProductCode: "P1", Name: "Product 1", Count: 5, PriceUnit: 7000}},
	}))
	b.must(t, "the Owner's created batch", err)

	created := res.Msg.GetRequest()

	onTheWay := func(when string) {
		t.Helper()

		og := b.today(t, owner)
		if og.GetOngoingCount() != 3 || og.GetOngoingAmount() != 30000 || og.GetOngoingTransactionCount() != 1 {
			t.Fatalf("%s: ongoing %d units Rp %v on %d transaction(s), want the restock's 3, Rp 30.000, 1", when,
				og.GetOngoingCount(), og.GetOngoingAmount(), og.GetOngoingTransactionCount())
		}
	}

	onTheWay("before Terima")

	b.accept(t, created, now)

	onTheWay("after Terima")

	ready := b.readyToday(t, owner)
	if ready.GetOnHandCount() != 9 || ready.GetOnHandValue() != 75000 {
		t.Fatalf("ready %d worth %v, want 9 worth Rp 75.000 (4 × 10.000 + the created batch's 5 × 7.000)",
			ready.GetOnHandCount(), ready.GetOnHandValue())
	}

	restock := imServe(t, b.svc, ogSelling1, ogWarehouse1, owner).today(t, restockMetricID).GetRestockByDay().GetItems()[dayOf(0)]
	if restock.GetAcceptedCount() != 4 || restock.GetAcceptedValue() != 40000 || restock.GetCreatedTransactionCount() != 2 {
		t.Fatalf("Analytic's Restock: accepted %d / %v, created %d — want the restocks' 4 / Rp 40.000 and 2",
			restock.GetAcceptedCount(), restock.GetAcceptedValue(), restock.GetCreatedTransactionCount())
	}
}
