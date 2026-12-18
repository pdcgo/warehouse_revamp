package stock_v1_test

import (
	"slices"
	"strings"
	"testing"
	"time"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

const (
	isBroken = stockv1.AdjustmentType_ADJUSTMENT_TYPE_BROKEN
	isLost   = stockv1.AdjustmentType_ADJUSTMENT_TYPE_LOST
	isFound  = stockv1.AdjustmentType_ADJUSTMENT_TYPE_FOUND
)

func units(sku uint64, count int64) *stockv1.StockAdjustItem {
	return &stockv1.StockAdjustItem{SkuId: sku, Count: count}
}

// adjust records one adjustment as the admin; broken goods stay on their rack.
func adjust(svc *stock_v1.Service, kind stockv1.AdjustmentType, rack uint64, items ...*stockv1.StockAdjustItem) (uint64, error) {
	req := &stockv1.StockAdjustRequest{WarehouseId: warehouse, Type: kind, RackId: rack, Items: items}
	if kind == isBroken {
		req.BrokenRackId = rack
	}

	resp, err := svc.StockAdjust(as(staff), connect.NewRequest(req))
	if err != nil {
		return 0, err
	}

	return resp.Msg.GetAdjustmentId(), nil
}

func mustAdjust(t *testing.T, svc *stock_v1.Service, kind stockv1.AdjustmentType, rack uint64, items ...*stockv1.StockAdjustItem) uint64 {
	t.Helper()

	id, err := adjust(svc, kind, rack, items...)
	if err != nil {
		t.Fatalf("adjust: %v", err)
	}

	return id
}

func lostOf(t *testing.T, db *gorm.DB, sku uint64) []m.SkuLostSlot {
	t.Helper()

	rows := []m.SkuLostSlot{}

	err := db.Where("sku_id = ?", sku).Order("created_at, id").Find(&rows).Error
	if err != nil {
		t.Fatal(err)
	}

	return rows
}

func wantStatement(t *testing.T, db *gorm.DB, sku uint64, ready, broken, lost int64) {
	t.Helper()

	s := statement(t, db, sku)
	if s.StockReady != ready || s.StockBroken != broken || s.StockLost != lost {
		t.Fatalf("statement %d: ready %d broken %d lost %d, want %d %d %d", sku, s.StockReady, s.StockBroken, s.StockLost, ready, broken, lost)
	}
}

// wantBalanced: every statement figure equals what its slots hold.
func wantBalanced(t *testing.T, db *gorm.DB) {
	t.Helper()

	var off int64

	err := db.Raw(`
		SELECT COUNT(*) FROM stock_sku_statements st
		WHERE st.stock_ready  <> (SELECT COALESCE(SUM(count), 0) FROM stock_sku_slots s WHERE s.sku_id = st.sku_id AND s.warehouse_id = st.warehouse_id)
		   OR st.stock_broken <> (SELECT COALESCE(SUM(count), 0) FROM stock_sku_broken_slots s WHERE s.sku_id = st.sku_id AND s.warehouse_id = st.warehouse_id)
		   OR st.stock_lost   <> (SELECT COALESCE(SUM(count), 0) FROM stock_sku_lost_slots s WHERE s.sku_id = st.sku_id AND s.warehouse_id = st.warehouse_id)`,
	).Scan(&off).Error
	if err != nil || off != 0 {
		t.Fatalf("%d statements disagree with their slots (%v)", off, err)
	}
}

// twoAges puts 10 × 701 on rack a twice; the one placed SECOND is October's, at its own price.
func twoAges(t *testing.T, svc *stock_v1.Service, db *gorm.DB, a uint64) (october, november uint64, oct time.Time) {
	t.Helper()

	onA := func(i, j uint64) []*stockv1.Placement { return []*stockv1.Placement{slot(i, 10, a), slot(j, 5, a)} }
	november, october = placed(t, svc, "R-NOV", onA), placed(t, svc, "R-OCT", onA)
	oct = time.Date(2026, 10, 1, 8, 0, 0, 0, time.UTC)

	err := db.Model(&m.SkuSlot{}).Where("tx_id = ?", october).Updates(map[string]any{"created_at": oct, "unit_price": 7777}).Error
	if err != nil {
		t.Fatal(err)
	}

	return october, november, oct
}

func TestStockAdjust_BrokenTakesTheOldestOntoTheRackPicked(t *testing.T) {
	svc, db := setup(t)
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	october, november, _ := twoAges(t, svc, db, a)
	note, proof, blank := "sobek", "doc-1", " "

	resp, err := svc.StockAdjust(as(staff), connect.NewRequest(&stockv1.StockAdjustRequest{
		WarehouseId: warehouse, Type: isBroken, RackId: a, BrokenRackId: b,
		Items: []*stockv1.StockAdjustItem{
			{SkuId: 702, Count: 1, Notes: &blank},
			{SkuId: 701, Count: 12, Notes: &note, ImageOfProofUrl: &proof},
		},
	}))
	if err != nil {
		t.Fatal(err)
	}

	left := goodOn(t, db, a, 701)
	if left[0].Count != 0 || left[1].Count != 8 {
		t.Fatalf("left on A-01: %+v", left)
	}

	got := []m.SkuBrokenSlot{}
	if err := db.Where("rack_id = ?", b).Order("sku_id, id").Find(&got).Error; err != nil {
		t.Fatal(err)
	}

	if len(got) != 3 || got[0].Count != 10 || got[1].Count != 2 || got[2].Count != 1 {
		t.Fatalf("broken on B-02: %+v", got)
	}

	for i, g := range got[:2] {
		src := left[i]
		if g.TxID != src.TxID || g.TxItemID != src.TxItemID || g.SupplierID != src.SupplierID || g.TeamID != src.TeamID ||
			g.WarehouseID != warehouse || g.UnitPrice != src.UnitPrice || g.UnitShippingCost != src.UnitShippingCost ||
			g.UnitAdditionalShippingCost != src.UnitAdditionalShippingCost || *g.AdjustmentID != resp.Msg.GetAdjustmentId() ||
			*g.Notes != note || *g.ImageOfProofURL != proof {
			t.Fatalf("broken slot %d is not a copy of its source: %+v", i, g)
		}
	}

	if got[0].TxID != october || got[1].TxID != november || got[2].Notes != nil {
		t.Fatalf("oldest first, and a blank note is none: %+v", got)
	}

	head := m.Adjustment{}
	if err := db.First(&head, resp.Msg.GetAdjustmentId()).Error; err != nil {
		t.Fatal(err)
	}

	if head.WarehouseID != warehouse || head.Type != m.AdjustmentBroken || head.RackID != a || head.CreatedBy != staff {
		t.Fatalf("head: %+v", head)
	}

	lines := []m.AdjustmentItem{}
	if err := db.Where("sku_id = 701").Order("id").Find(&lines).Error; err != nil {
		t.Fatal(err)
	}

	if len(lines) != 2 || *lines[0].FromSlotID != left[0].ID || lines[0].ToSlotID != got[0].ID || lines[0].Count != 10 ||
		*lines[1].FromSlotID != left[1].ID || lines[1].ToSlotID != got[1].ID || lines[1].Count != 2 {
		t.Fatalf("lines: %+v", lines)
	}

	wantStatement(t, db, 701, 8, 12, 0)
	wantStatement(t, db, 702, 9, 1, 0)
	wantBalanced(t, db)
}

// adjustment_flow.md's example: goods lost off the October slot, some found again elsewhere — the loss shrinks, and the new
// slot carries October's price and date, so it is still the next one taken.
func TestStockAdjust_FoundClosesTheLossWithItsPriceAndDate(t *testing.T) {
	svc, db := setup(t)
	a, c := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "C-02")
	october, _, oct := twoAges(t, svc, db, a)

	mustAdjust(t, svc, isLost, a, units(701, 2))
	wantStatement(t, db, 701, 18, 0, 2)

	gone := lostOf(t, db, 701)
	if len(gone) != 1 || gone[0].Count != 2 || gone[0].UnitPrice != 7777 || gone[0].TxID != october || gone[0].AdjustmentID == nil {
		t.Fatalf("lost: %+v", gone)
	}

	mustAdjust(t, svc, isFound, c, units(701, 1))

	back := goodOn(t, db, c, 701)
	if len(back) != 1 || back[0].Count != 1 || back[0].UnitPrice != 7777 || back[0].TxID != october || !back[0].CreatedAt.Equal(oct) {
		t.Fatalf("found: %+v", back)
	}

	if left := lostOf(t, db, 701); left[0].Count != 1 {
		t.Fatalf("the loss still says %d", left[0].Count)
	}

	wantStatement(t, db, 701, 19, 0, 1)
	wantBalanced(t, db)

	// Found beyond what was lost: one unit closes the loss, two take the newest slot's price, dated now.
	before := time.Now().Add(-time.Minute)
	id := mustAdjust(t, svc, isFound, c, units(701, 3))

	back = goodOn(t, db, c, 701)
	if len(back) != 3 || back[1].Count != 1 || back[1].UnitPrice != 7777 || back[2].Count != 2 || back[2].UnitPrice != 10000 || back[2].CreatedAt.Before(before) {
		t.Fatalf("found beyond the loss: %+v", back)
	}

	lines := []m.AdjustmentItem{}
	if err := db.Where("adjustment_id = ?", id).Order("count").Find(&lines).Error; err != nil {
		t.Fatal(err)
	}

	if len(lines) != 2 || *lines[0].FromSlotID != gone[0].ID || lines[1].FromSlotID != nil || lines[1].ToSlotID != back[2].ID {
		t.Fatalf("lines: %+v", lines)
	}

	wantStatement(t, db, 701, 22, 0, 0)
	wantBalanced(t, db)
}

// Losses close oldest first, in this warehouse only; goods lost at the door keep the loss's own date.
func TestStockAdjust_FoundTakesTheOldestLossHere(t *testing.T) {
	svc, db := setup(t)
	a := mustRack(t, svc, warehouse, "A-01")
	put := func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 7, a), lost(i, 3), slot(j, 5, a)}
	}
	younger, older := placed(t, svc, "R-1", put), placed(t, svc, "R-2", put)
	foreign := placed(t, svc, "R-3", put)
	day := func(d int) time.Time { return time.Date(2026, 9, d, 8, 0, 0, 0, time.UTC) }

	for tx, set := range map[uint64]map[string]any{
		younger: {"created_at": day(9)}, older: {"created_at": day(5)}, foreign: {"created_at": day(1), "warehouse_id": otherWh},
	} {
		if err := db.Model(&m.SkuLostSlot{}).Where("tx_id = ?", tx).Updates(set).Error; err != nil {
			t.Fatal(err)
		}
	}

	mustAdjust(t, svc, isFound, a, units(701, 4))

	back := goodOn(t, db, a, 701)
	if back[0].TxID != older || back[0].Count != 3 || !back[0].CreatedAt.Equal(day(5)) || back[1].TxID != younger || back[1].Count != 1 {
		t.Fatalf("found: %+v", back)
	}

	for _, l := range lostOf(t, db, 701) {
		if want := map[uint64]uint64{older: 0, younger: 2, foreign: 3}[l.TxID]; l.Count != want {
			t.Fatalf("loss of %d left at %d, want %d", l.TxID, l.Count, want)
		}
	}
}

// A product that only ever arrived as a loss has that loss's price, so it can be found — but not one unit more.
func TestStockAdjust_FoundNeedsAPrice(t *testing.T) {
	svc, db := setup(t)
	a := mustRack(t, svc, warehouse, "A-01")

	if _, err := adjust(svc, isFound, a, units(703, 1)); codeOf(t, err) != connect.CodeFailedPrecondition ||
		!strings.Contains(err.Error(), "P703: belum pernah ada stoknya") {
		t.Fatalf("never here: %v", err)
	}

	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement { return []*stockv1.Placement{lost(i, 10), slot(j, 5, a)} })

	if _, err := adjust(svc, isFound, a, units(701, 11)); codeOf(t, err) != connect.CodeFailedPrecondition {
		t.Fatalf("one more than was lost: %v", err)
	}

	wantStatement(t, db, 701, 0, 0, 10)
	mustAdjust(t, svc, isFound, a, units(701, 10))
	wantStatement(t, db, 701, 10, 0, 0)
	wantBalanced(t, db)
}

func TestStockAdjust_OneShortRefusesTheWholeRecord(t *testing.T) {
	svc, db := setup(t)
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 6, a), slot(i, 4, b), slot(j, 5, a)}
	})

	for _, kind := range []stockv1.AdjustmentType{isBroken, isLost} {
		_, err := adjust(svc, kind, a, units(702, 5), units(701, 7))
		if codeOf(t, err) != connect.CodeFailedPrecondition || !strings.Contains(err.Error(), "P701: barang baik di rak ini tinggal 6") {
			t.Fatalf("%v: %v", kind, err)
		}
	}

	if n := countOf(t, db, &m.Adjustment{}) + countOf(t, db, &m.AdjustmentItem{}) + countOf(t, db, &m.SkuLostSlot{}) + countOf(t, db, &m.SkuBrokenSlot{}); n != 0 {
		t.Fatalf("a refused record left %d rows", n)
	}

	wantStatement(t, db, 702, 5, 0, 0)
	wantBalanced(t, db)
}

func TestStockAdjust_RacksMustBeTheWarehouses(t *testing.T) {
	svc, _ := setup(t)
	a, foreign := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, otherWh, "X-01")
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement { return []*stockv1.Placement{slot(i, 10, a), slot(j, 5, a)} })

	for _, pair := range [][2]uint64{{foreign, a}, {a, foreign}, {999999, a}} {
		_, err := svc.StockAdjust(as(staff), connect.NewRequest(&stockv1.StockAdjustRequest{
			WarehouseId: warehouse, Type: isBroken, RackId: pair[0], BrokenRackId: pair[1],
			Items: []*stockv1.StockAdjustItem{units(701, 1)},
		}))
		if codeOf(t, err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), "rak tidak ditemukan") {
			t.Fatalf("%v: %v", pair, err)
		}
	}
}

// The restock's page says what was RECEIVED: nothing the warehouse breaks, loses, finds or moves later changes it.
func TestRestockDetail_PlacementsStandAfterAdjustments(t *testing.T) {
	svc, db := setup(t)
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	tx := placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 6, a), broken(i, 1, a), lost(i, 3), slot(j, 5, b)}
	})

	want := detail(t, svc, seller, tx)
	mustAdjust(t, svc, isBroken, a, units(701, 2))
	mustAdjust(t, svc, isLost, a, units(701, 1))
	mustAdjust(t, svc, isFound, b, units(701, 5)) // 3 lost at the door, 1 lost here, 1 nobody recorded
	mustMove(t, svc, a, b, &stockv1.RackMoveItem{SkuId: 701, Good: 2, Broken: 3})
	mustAdjust(t, svc, isLost, b, units(701, 4), units(702, 2))

	if got := detail(t, svc, seller, tx); got.String() != want.String() {
		t.Fatalf("the placement changed:\n got %v\nwant %v", got, want)
	}

	wantBalanced(t, db)

	// A move keeps saying where broken goods came from: one arrived broken, two broke here.
	rows := []m.SkuBrokenSlot{}
	if err := db.Where("rack_id = ? AND count > 0", b).Order("count").Find(&rows).Error; err != nil {
		t.Fatal(err)
	}

	if len(rows) != 2 || rows[0].AdjustmentID != nil || rows[1].AdjustmentID == nil {
		t.Fatalf("moved broken slots: %+v", rows)
	}
}

// What only the contract enforces — the handler tests above never pass its interceptors.
func TestStockAdjustContract(t *testing.T) {
	note := "x"
	req := func(kind stockv1.AdjustmentType, brokenRack uint64, items ...*stockv1.StockAdjustItem) *stockv1.StockAdjustRequest {
		return &stockv1.StockAdjustRequest{WarehouseId: 1, Type: kind, RackId: 1, BrokenRackId: brokenRack, Items: items}
	}

	for name, c := range map[string]struct {
		msg *stockv1.StockAdjustRequest
		ok  bool
	}{
		"broken":                   {req(isBroken, 1, &stockv1.StockAdjustItem{SkuId: 1, Count: 1, Notes: &note, ImageOfProofUrl: &note}), true},
		"lost":                     {req(isLost, 0, &stockv1.StockAdjustItem{SkuId: 1, Count: 1, Notes: &note}), true},
		"found":                    {req(isFound, 0, units(1, 1), units(2, 1)), true},
		"no type":                  {req(0, 0, units(1, 1)), false},
		"broken without its rack":  {req(isBroken, 0, units(1, 1)), false},
		"lost onto a rack":         {req(isLost, 1, units(1, 1)), false},
		"a lost photo":             {req(isLost, 0, &stockv1.StockAdjustItem{SkuId: 1, Count: 1, ImageOfProofUrl: &note}), false},
		"a found note":             {req(isFound, 0, &stockv1.StockAdjustItem{SkuId: 1, Count: 1, Notes: &note}), false},
		"nothing":                  {req(isLost, 0), false},
		"no units":                 {req(isLost, 0, units(1, 0)), false},
		"one product on two lines": {req(isLost, 0, units(1, 1), units(1, 1)), false},
	} {
		if err := protovalidate.Validate(c.msg); (err == nil) != c.ok {
			t.Errorf("%s: %v", name, err)
		}
	}

	policy := proto.GetExtension((&stockv1.StockAdjustRequest{}).ProtoReflect().Descriptor().Options(), role_basev1.E_RequestPolicy)
	want := []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN}

	if got := policy.(*role_basev1.RequestPolicy).GetRoles(); !slices.Equal(got, want) {
		t.Fatalf("only the warehouse's admin adjusts: %v", got)
	}
}
