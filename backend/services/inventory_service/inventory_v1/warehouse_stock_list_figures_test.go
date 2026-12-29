package inventory_v1_test

import (
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// THE WAREHOUSE'S PRODUCT LIST IN THE SELLING SHAPE (backlog #446 phase B — the-warehouse-product-pages-take-the-selling-
// shape): each row's picture (PRODUCT), its stock value and its last count here (FIGURES, the product page's rules —
// ProductStockSummary's ready_value and last_counted_unix), the owner-team filter, and the summary cards over the WHOLE
// narrowed list (TOTALS).
//
//	Gudang 5   Melati's Kaos Temuan   15 — 10 at 10.000 and 5 at 12.000: 160.000 · counted by a recount 2 Nov and a
//	                                       finished count 5 Nov → 5 Nov
//	           Sinar's  Kaos Temuan    3 at 10.000: 30.000 · a recount 1 Nov only
//	           Sinar's  Kaos Polos     0 — every unit taken: 0 · the finished count 5 Nov, then a recount 10 Nov → 10 Nov
//	           Sinar's  Kaos Ungu      1 at 5.000 · the finished count 5 Nov only
//	           Melati's Kemeja Lama    2 at 10.000: 20.000, archived · never counted HERE — an active and a cancelled count
//	                                   here, a recount and a finished count in Gudang 6
//	Gudang 6   Sinar's  Kaos Temuan    7 at 20.000 — another building's batch of a product Gudang 5 holds too
//
// product_service's half — the names, the tags, the owner filter, every match's id — is played by wslTagCatalogue; the
// real one is product_v1.SearchAmong / SearchAmongIDs (product_search_among_test.go), wired at the composition root
// (warehouse_stock_list_figures_seam_test.go).

const whfPicture = "https://img.example/kaos-melati.jpg"

var (
	whfNov1  = time.Date(2026, 11, 1, 3, 0, 0, 0, time.UTC)
	whfNov2  = time.Date(2026, 11, 2, 3, 0, 0, 0, time.UTC)
	whfNov5  = time.Date(2026, 11, 5, 3, 0, 0, 0, time.UTC)
	whfNov10 = time.Date(2026, 11, 10, 3, 0, 0, 0, time.UTC)
	whfNov20 = time.Date(2026, 11, 20, 3, 0, 0, 0, time.UTC)
)

// whfFixture is Gudang 5 and 6 stocked and counted as drawn above.
type whfFixture struct {
	svc   *inventory_v1.Service
	db    *gorm.DB
	asked *[]inventory_v1.ProductSearch
}

func whfStocked(t *testing.T) whfFixture {
	t.Helper()

	catalogue := wslProducts()

	melati := catalogue[wslKaosMelati]
	melati.DefaultImageURL = whfPicture
	melati.DefaultImageThumbnailURL = whfPicture + "?thumb"
	catalogue[wslKaosMelati] = melati

	laris := &productv1.ProductTag{Id: wtLaris, Name: "Laris", Type: productv1.ProductTagType_PRODUCT_TAG_TYPE_CUSTOM}
	asked := &[]inventory_v1.ProductSearch{}

	db := san_testdb.DB(t)
	svc := inventory_v1.NewService(db, nil, nil, nil, nil, wslTagCatalogue{
		wslCatalogue: catalogue,
		tags:         map[uint64][]*productv1.ProductTag{wslKaosMelati: {laris}, wslKaosSinar: {laris}},
		asked:        asked,
	}, nil, nil, nil, nil)

	rakA := newRack(t, svc, otWarehouse, "rak-a")
	rakB := newRack(t, svc, otWarehouse, "rak-b")
	rakOther := newRack(t, svc, wslOther, "rak-z")

	// Two batches of Melati's Kaos Temuan at two prices.
	otRestock(t, svc, otMelati, wslKaosMelati, 10, 100000, []*inventoryv1.RestockPlacement{
		{PlacementId: rakA, Quantity: 6}, {PlacementId: rakB, Quantity: 4},
	})
	otRestock(t, svc, otMelati, wslKaosMelati, 5, 60000, []*inventoryv1.RestockPlacement{{PlacementId: rakA, Quantity: 5}})
	otRestock(t, svc, otSinar, wslKaosSinar, 3, 30000, []*inventoryv1.RestockPlacement{{PlacementId: rakA, Quantity: 3}})
	otRestock(t, svc, otSinar, wslKaosPolos, 4, 40000, []*inventoryv1.RestockPlacement{{PlacementId: rakB, Quantity: 4}})
	otRestock(t, svc, otSinar, wslKaosUngu, 1, 5000, []*inventoryv1.RestockPlacement{{PlacementId: rakB, Quantity: 1}})
	otRestock(t, svc, otMelati, wslKemeja, 2, 20000, []*inventoryv1.RestockPlacement{{PlacementId: rakA, Quantity: 2}})

	// Every Kaos Polos leaves on an order: held here, at 0 units and 0 value now.
	_, err := take(svc, "key-whf-1", line(wslKaosPolos, 4))
	if err != nil {
		t.Fatalf("take every Kaos Polos: %v", err)
	}

	// Gudang 6 holds 7 of Sinar's Kaos Temuan at a dearer price.
	whfRestockAt(t, svc, otSinar, wslOther, wslKaosSinar, 7, 140000, rakOther)

	f := whfFixture{svc: svc, db: db, asked: asked}

	// THE COUNTS, each at its own instant (the test's transaction gives every NOW() one value).
	f.recount(t, otWarehouse, otSinar, wslKaosSinar, rakA, whfNov1)
	f.recount(t, otWarehouse, otMelati, wslKaosMelati, rakA, whfNov2)
	f.recount(t, otWarehouse, otSinar, wslKaosPolos, rakB, whfNov10)

	finished := f.opname(t, otWarehouse, "finish", &whfNov5)
	f.snapshot(t, finished, otWarehouse, otMelati, wslKaosMelati, rakA, true)
	f.snapshot(t, finished, otWarehouse, otSinar, wslKaosPolos, rakB, true)
	f.snapshot(t, finished, otWarehouse, otSinar, wslKaosUngu, rakB, true)

	// Kemeja Lama is never counted HERE: a cancelled count and an active one hold it, and Gudang 6 counted it (both
	// ways) — the newest instant of all, so a leak shows.
	cancelled := f.opname(t, otWarehouse, "cancel", nil)
	f.snapshot(t, cancelled, otWarehouse, otMelati, wslKemeja, rakA, true)

	f.recount(t, wslOther, otMelati, wslKemeja, rakOther, whfNov20)

	other := f.opname(t, wslOther, "finish", &whfNov20)
	f.snapshot(t, other, wslOther, otMelati, wslKemeja, rakOther, true)

	active := f.opname(t, otWarehouse, "active", nil)
	f.snapshot(t, active, otWarehouse, otMelati, wslKemeja, rakA, false)

	return f
}

// whfRestockAt receives a team's product into any warehouse, on one rack.
func whfRestockAt(t *testing.T, svc *inventory_v1.Service, team, warehouse, product uint64, count, total int64, rack uint64) {
	t.Helper()

	created, err := svc.RestockRequestCreate(ctxUser(1), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: team, WarehouseId: warehouse,
		Items: []*inventoryv1.RestockRequestItem{{ProductId: product, ProductCode: "SKU", Name: "Kaos", Count: count, Total: float64(total)}},
	}))
	if err != nil {
		t.Fatalf("restock create in %d: %v", warehouse, err)
	}

	r := created.Msg.GetRequest()

	_, err = svc.RestockRequestAccept(ctxUser(1), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
		TeamId: warehouse, RequestId: r.GetId(),
		Lines: []*inventoryv1.RestockRequestReceivedLine{{
			ItemId: r.GetItems()[0].GetId(), ReceivedCount: count,
			Placements: []*inventoryv1.RestockPlacement{{PlacementId: rack, Quantity: count}},
		}},
	}))
	if err != nil {
		t.Fatalf("restock accept in %d: %v", warehouse, err)
	}
}

// recount writes a recount's rack row — the placement ledger's adjustment line an Adjust ▸ Recount leaves — at `at`.
func (f whfFixture) recount(t *testing.T, warehouse, team, product, rack uint64, at time.Time) {
	t.Helper()

	var tx uint64

	err := f.db.Raw(`INSERT INTO inventory_transactions (warehouse_id, team_id, tx_type, create_by_user_id, description)
		VALUES (?, ?, 'adjustment', 1, 'whf recount') RETURNING id`, warehouse, team).Scan(&tx).Error
	if err != nil {
		t.Fatalf("recount transaction: %v", err)
	}

	err = f.db.Exec(`INSERT INTO product_placement_logs (warehouse_id, team_id, product_id, placement_id, transaction_id,
		change_type, stock_change, stock_after, created_at) VALUES (?, ?, ?, ?, ?, 'adjustment', 0, 0, ?)`,
		warehouse, team, product, rack, tx, at).Error
	if err != nil {
		t.Fatalf("recount row: %v", err)
	}
}

// opname opens a stock count in `status` — finalized at `finalized` when finished.
func (f whfFixture) opname(t *testing.T, warehouse uint64, status string, finalized *time.Time) uint64 {
	t.Helper()

	var by *uint64

	if finalized != nil {
		one := uint64(1)
		by = &one
	}

	var id uint64

	err := f.db.Raw(`INSERT INTO opname_sessions (warehouse_id, status, plan, created_by_id, finalized_by_id, finalized_at)
		VALUES (?, ?, 'product', 1, ?, ?) RETURNING id`, warehouse, status, by, finalized).Scan(&id).Error
	if err != nil {
		t.Fatalf("opname %s: %v", status, err)
	}

	return id
}

// snapshot puts a product's rack row in a count — released once the count is over.
func (f whfFixture) snapshot(t *testing.T, session, warehouse, team, product, rack uint64, released bool) {
	t.Helper()

	var releasedAt *time.Time

	if released {
		at := whfNov20
		releasedAt = &at
	}

	err := f.db.Exec(`INSERT INTO opname_session_snapshots (warehouse_id, team_id, product_id, placement_id, opname_session_id,
		status, system_stock_count, recounted_stock_count, recounted, released_at) VALUES (?, ?, ?, ?, ?, 'counted', 0, 0, TRUE, ?)`,
		warehouse, team, product, rack, session, releasedAt).Error
	if err != nil {
		t.Fatalf("snapshot of %d: %v", product, err)
	}
}

// list is one page of Gudang 5's list as its staff read it.
func (f whfFixture) list(
	t *testing.T,
	filter *inventoryv1.WarehouseStockListFilter,
	limit uint32,
	types ...inventoryv1.WarehouseStockListDataType,
) *inventoryv1.WarehouseStockListResponse {
	t.Helper()

	res, err := f.svc.WarehouseStockList(ctxAs(41, otWarehouse, role_basev1.Role_ROLE_WAREHOUSE_STAFF), connect.NewRequest(
		&inventoryv1.WarehouseStockListRequest{
			WarehouseId: otWarehouse,
			Filter:      filter,
			DataRequest: types,
			Page:        &commonv1.CommonPagination{Page: 1, Limit: limit},
		},
	))
	if err != nil {
		t.Fatalf("WarehouseStockList %v: %v", filter, err)
	}

	return res.Msg
}

var (
	whfFigures = inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_FIGURES
	whfTotals  = inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_TOTALS
	whfProduct = inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_PRODUCT
	whfStock   = inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_STOCK
)

// figuresOf is the FIGURES slice of an answer, by product id.
func figuresOf(res *inventoryv1.WarehouseStockListResponse) map[uint64]*inventoryv1.WarehouseHeldFigures {
	for _, item := range res.GetItems() {
		if f := item.GetFigures(); f != nil {
			return f.GetMapData()
		}
	}

	return nil
}

// lastCounted is one product's *Last counted* on Gudang 5's list.
func (f whfFixture) lastCounted(t *testing.T, product uint64) int64 {
	t.Helper()

	figures := figuresOf(f.list(t, &inventoryv1.WarehouseStockListFilter{}, 20, whfFigures))

	got, ok := figures[product]
	if !ok {
		t.Fatalf("product %d has no figures row: %v", product, figures)
	}

	return got.GetLastCountedUnix()
}

// THE PICTURE rides the PRODUCT slice — the cover and its thumbnail, as product_service answered them; a product with
// none reads empty.
func TestWarehouseStockList_RowCarriesThePicture(t *testing.T) {
	f := whfStocked(t)

	rows := wtRows(f.list(t, &inventoryv1.WarehouseStockListFilter{}, 20))

	if p := rows[wslKaosMelati]; p.GetDefaultImageUrl() != whfPicture || p.GetDefaultImageThumbnailUrl() != whfPicture+"?thumb" {
		t.Fatalf("Kaos Temuan's picture = %q / %q, want the cover and its thumbnail", p.GetDefaultImageUrl(), p.GetDefaultImageThumbnailUrl())
	}

	if p := rows[wslKaosSinar]; p.GetDefaultImageUrl() != "" || p.GetDefaultImageThumbnailUrl() != "" {
		t.Fatalf("Sinar's Kaos Temuan has no picture, reads %q / %q", p.GetDefaultImageUrl(), p.GetDefaultImageThumbnailUrl())
	}
}

// The PICKER over the same set (WarehouseProductSearch) leaves the picture out — its answer is what it was.
func TestWarehouseProductSearch_LeavesThePictureOut(t *testing.T) {
	f := whfStocked(t)

	res, err := f.svc.WarehouseProductSearch(ctxAs(41, otWarehouse, role_basev1.Role_ROLE_WAREHOUSE_STAFF), connect.NewRequest(
		&inventoryv1.WarehouseProductSearchRequest{
			WarehouseId: otWarehouse,
			Filter:      &inventoryv1.WarehouseProductSearchFilter{Q: "temuan"},
			Page:        &commonv1.CommonPagination{Page: 1, Limit: 10},
		},
	))
	if err != nil {
		t.Fatalf("WarehouseProductSearch: %v", err)
	}

	found := false

	for _, item := range res.Msg.GetItems() {
		for id, p := range item.GetProduct().GetMapData() {
			if id == wslKaosMelati {
				found = true
			}

			if p.GetDefaultImageUrl() != "" || p.GetDefaultImageThumbnailUrl() != "" {
				t.Fatalf("the picker's %d carries a picture: %q / %q", id, p.GetDefaultImageUrl(), p.GetDefaultImageThumbnailUrl())
			}
		}
	}

	if !found {
		t.Fatalf("the picker did not find Kaos Temuan: %v", res.Msg.GetIds())
	}
}

// STOCK VALUE — each row's batches here summed at their own prices (two batches, two prices); a product emptied to 0 is
// 0; another building's batch of the same product never counts.
func TestWarehouseStockList_StockValue(t *testing.T) {
	f := whfStocked(t)

	figures := figuresOf(f.list(t, &inventoryv1.WarehouseStockListFilter{}, 20, whfFigures))

	for product, want := range map[uint64]float64{
		wslKaosMelati: 160000, // 10 at 10.000 + 5 at 12.000
		wslKaosSinar:  30000,  // never Gudang 6's 140.000
		wslKaosPolos:  0,      // every unit taken
		wslKaosUngu:   5000,
		wslKemeja:     20000,
	} {
		got := figures[product]
		if got == nil || got.GetProductId() != product || got.GetStockValue() != want {
			t.Errorf("product %d stock value = %v, want %v", product, got, want)
		}
	}
}

// LAST COUNTED from a recount only — its rack row's instant.
func TestWarehouseStockList_LastCountedFromARecount(t *testing.T) {
	f := whfStocked(t)

	if got := f.lastCounted(t, wslKaosSinar); got != whfNov1.Unix() {
		t.Fatalf("Sinar's Kaos Temuan last counted %d, want the recount's %d", got, whfNov1.Unix())
	}
}

// LAST COUNTED from a finished count only — the count's finalize instant.
func TestWarehouseStockList_LastCountedFromAFinishedCount(t *testing.T) {
	f := whfStocked(t)

	if got := f.lastCounted(t, wslKaosUngu); got != whfNov5.Unix() {
		t.Fatalf("Kaos Ungu last counted %d, want the finished count's %d", got, whfNov5.Unix())
	}
}

// LAST COUNTED from both — the newer, whichever it is.
func TestWarehouseStockList_LastCountedIsTheNewerOfBoth(t *testing.T) {
	f := whfStocked(t)

	if got := f.lastCounted(t, wslKaosMelati); got != whfNov5.Unix() {
		t.Fatalf("Melati's Kaos Temuan last counted %d, want the count's %d over the older recount", got, whfNov5.Unix())
	}

	if got := f.lastCounted(t, wslKaosPolos); got != whfNov10.Unix() {
		t.Fatalf("Kaos Polos last counted %d, want the recount's %d over the older count", got, whfNov10.Unix())
	}
}

// An active or cancelled count counts nothing; another warehouse's recount and finished count never reach this one; a
// product never counted here reads 0.
func TestWarehouseStockList_LastCountedIgnoresUnfinishedAndOtherWarehouses(t *testing.T) {
	f := whfStocked(t)

	if got := f.lastCounted(t, wslKemeja); got != 0 {
		t.Fatalf("Kemeja Lama last counted %d, want 0 — never counted HERE (%s is Gudang 6's)", got, time.Unix(got, 0).UTC())
	}
}

// The product page's tiles read the same rules (ProductStockSummary) — one definition, so the list and the page agree.
func TestWarehouseStockList_FiguresAreTheProductPages(t *testing.T) {
	f := whfStocked(t)

	figures := figuresOf(f.list(t, &inventoryv1.WarehouseStockListFilter{}, 20, whfFigures))

	for _, product := range []uint64{wslKaosMelati, wslKaosSinar, wslKaosPolos, wslKaosUngu, wslKemeja} {
		summary, err := f.svc.ProductStockSummary(ctxAs(41, otWarehouse, role_basev1.Role_ROLE_WAREHOUSE_STAFF), connect.NewRequest(
			&inventoryv1.ProductStockSummaryRequest{TeamId: otWarehouse, ProductId: product},
		))
		if err != nil {
			t.Fatalf("ProductStockSummary %d: %v", product, err)
		}

		row := figures[product]
		if summary.Msg.GetReadyValue() != row.GetStockValue() || summary.Msg.GetLastCountedUnix() != row.GetLastCountedUnix() {
			t.Errorf("product %d: page %v / %d, list %v / %d", product, summary.Msg.GetReadyValue(),
				summary.Msg.GetLastCountedUnix(), row.GetStockValue(), row.GetLastCountedUnix())
		}
	}
}

// totalsOf is an answer's totals as plain numbers.
func totalsOf(t *testing.T, res *inventoryv1.WarehouseStockListResponse) [4]float64 {
	t.Helper()

	totals := res.GetTotals()
	if totals == nil {
		t.Fatalf("no totals in %v", res)
	}

	if totals.GetProducts() != res.GetPageInfo().GetTotalItems() {
		t.Fatalf("totals count %d products, the list %d", totals.GetProducts(), res.GetPageInfo().GetTotalItems())
	}

	return [4]float64{float64(totals.GetProducts()), float64(totals.GetAtZero()), float64(totals.GetUnits()), totals.GetValue()}
}

// THE TOTALS are the whole list's, never the page's — a page of ONE still counts five products, the one at 0 among them,
// and every unit and every rupiah here.
func TestWarehouseStockList_TotalsOverTheWholeList(t *testing.T) {
	f := whfStocked(t)

	res := f.list(t, &inventoryv1.WarehouseStockListFilter{}, 1, whfProduct, whfTotals)

	if len(res.GetIds()) != 1 {
		t.Fatalf("page = %v, want one row", res.GetIds())
	}

	// 15 + 3 + 0 + 1 + 2 units; 160.000 + 30.000 + 0 + 5.000 + 20.000.
	if got, want := totalsOf(t, res), [4]float64{5, 1, 21, 215000}; got != want {
		t.Fatalf("totals = %v, want %v (products, at zero, units, value)", got, want)
	}

	// Totals only when asked.
	if plain := f.list(t, &inventoryv1.WarehouseStockListFilter{}, 1, whfProduct); plain.GetTotals() != nil {
		t.Fatalf("unasked totals = %v", plain.GetTotals())
	}
}

// THE OWNER FILTER narrows the page, its total and the totals to one selling team's goods; with a term or tags, every
// narrowing at once (AND). A page of one, so totals over the page would differ.
func TestWarehouseStockList_OwnerFilter(t *testing.T) {
	f := whfStocked(t)

	cases := []struct {
		name   string
		filter *inventoryv1.WarehouseStockListFilter
		ids    []uint64
		totals [4]float64
	}{
		{"Melati", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: otMelati},
			[]uint64{wslKaosMelati}, [4]float64{2, 0, 17, 180000}},
		{"Sinar", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: otSinar},
			[]uint64{wslKaosPolos}, [4]float64{3, 1, 4, 35000}},
		{"Melati + kemeja", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: otMelati, Q: "kemeja"},
			[]uint64{wslKemeja}, [4]float64{1, 0, 2, 20000}},
		{"Sinar + kaos", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: otSinar, Q: "kaos"},
			[]uint64{wslKaosPolos}, [4]float64{3, 1, 4, 35000}},
		{"Sinar + Laris", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: otSinar, TagIds: []uint64{wtLaris}},
			[]uint64{wslKaosSinar}, [4]float64{1, 0, 3, 30000}},
		{"Melati + Laris", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: otMelati, TagIds: []uint64{wtLaris}},
			[]uint64{wslKaosMelati}, [4]float64{1, 0, 15, 160000}},
	}

	for _, c := range cases {
		res := f.list(t, c.filter, 1, whfProduct, whfTotals)

		if !slices.Equal(res.GetIds(), c.ids) {
			t.Errorf("%s: page = %v, want %v", c.name, res.GetIds(), c.ids)
		}

		if got := totalsOf(t, res); got != c.totals {
			t.Errorf("%s: totals = %v, want %v", c.name, got, c.totals)
		}

		last := (*f.asked)[len(*f.asked)-1]
		if last.OwnerTeamID != c.filter.GetOwnerTeamId() || !last.AllIDs {
			t.Errorf("%s: product_service was asked owner %d, every id %v", c.name, last.OwnerTeamID, last.AllIDs)
		}
	}

	// Every owner's totals add up to the whole warehouse's — the filtered path and the unfiltered one agree.
	var sum [4]float64

	for _, owner := range []uint64{otMelati, otSinar} {
		got := totalsOf(t, f.list(t, &inventoryv1.WarehouseStockListFilter{OwnerTeamId: owner}, 20, whfTotals))
		for i := range sum {
			sum[i] += got[i]
		}
	}

	if whole := totalsOf(t, f.list(t, &inventoryv1.WarehouseStockListFilter{}, 20, whfTotals)); sum != whole {
		t.Fatalf("owners' totals add to %v, the warehouse's are %v", sum, whole)
	}

	// With nothing narrowing, no id list is asked for.
	if last := (*f.asked)[len(*f.asked)-1]; last.AllIDs {
		t.Fatal("the unfiltered totals asked product_service for every id")
	}
}

// With NOTHING narrowing the list is every product linked here, so the totals sum the warehouse's links directly — and
// that path answers exactly what the id path answers when handed every linked id.
func TestWarehouseStockList_TotalsPathsAgreeWhenNothingNarrows(t *testing.T) {
	f := whfStocked(t)

	var linked []uint64

	err := f.db.Raw(`SELECT product_id FROM warehouse_products WHERE warehouse_id = ?`, otWarehouse).Scan(&linked).Error
	if err != nil {
		t.Fatalf("linked: %v", err)
	}

	byIDs, err := inventory_v1.HeldTotals(f.db, otWarehouse, linked, false, int64(len(linked)))
	if err != nil {
		t.Fatalf("id path: %v", err)
	}

	whole, err := inventory_v1.HeldTotals(f.db, otWarehouse, nil, true, int64(len(linked)))
	if err != nil {
		t.Fatalf("whole path: %v", err)
	}

	if !proto.Equal(byIDs, whole) || whole.GetUnits() != 21 || whole.GetValue() != 215000 || whole.GetAtZero() != 1 {
		t.Fatalf("id path %v, whole path %v — want both 5 / 1 at zero / 21 / 215.000", byIDs, whole)
	}

	// A narrowing that matches nothing sums nothing — never the whole warehouse.
	none, err := inventory_v1.HeldTotals(f.db, otWarehouse, nil, false, 0)
	if err != nil {
		t.Fatalf("empty path: %v", err)
	}

	if !proto.Equal(none, &inventoryv1.WarehouseStockListTotals{}) {
		t.Fatalf("an empty narrowed list totals %v", none)
	}

	res := f.list(t, &inventoryv1.WarehouseStockListFilter{Q: "zzz"}, 20, whfTotals)
	if got := totalsOf(t, res); got != [4]float64{} {
		t.Fatalf("a search matching nothing totals %v", got)
	}
}

// THE CARDS SUM THE LIST'S SET (a-warehouses-product-list-is-its-links): a product only asked for counts as one more
// product, at 0; a product with stock here but NO link — as a warehouse's rows stood before inventory 00077 linked every
// product a batch names — counts nowhere: not on the list, not in its units or value. The picker, which reads the
// batches, still finds it.
func TestWarehouseStockList_TotalsSumTheLinkedSet(t *testing.T) {
	f := whfStocked(t)

	// Kaos Kuning only asked for: linked, never received.
	_, err := f.svc.RestockRequestCreate(ctxUser(1), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: otSinar, WarehouseId: otWarehouse,
		Items: []*inventoryv1.RestockRequestItem{{ProductId: wslKaosKuning, ProductCode: "SIN-KK-01", Name: "Kaos Kuning", Count: 9, Total: 90000}},
	}))
	if err != nil {
		t.Fatalf("restock Kaos Kuning: %v", err)
	}

	// Six products — Kaos Polos and Kaos Kuning at 0 — and the same 21 units and Rp 215.000 as before it.
	if got, want := totalsOf(t, f.list(t, &inventoryv1.WarehouseStockListFilter{}, 1, whfTotals)), [4]float64{6, 2, 21, 215000}; got != want {
		t.Fatalf("totals with Kaos Kuning asked for = %v, want %v (products, at zero, units, value)", got, want)
	}

	// Sinar's Kaos Temuan unlinked by hand; its 3 units at Rp 30.000 stay on Rak A.
	err = f.db.Exec(`DELETE FROM warehouse_products WHERE warehouse_id = ? AND product_id = ?`, otWarehouse, wslKaosSinar).Error
	if err != nil {
		t.Fatalf("unlink: %v", err)
	}

	res := f.list(t, &inventoryv1.WarehouseStockListFilter{}, 20, whfProduct, whfTotals)
	if slices.Contains(res.GetIds(), wslKaosSinar) {
		t.Fatalf("the list %v still holds Sinar's Kaos Temuan, which has no link", res.GetIds())
	}

	if got, want := totalsOf(t, res), [4]float64{5, 2, 18, 185000}; got != want {
		t.Fatalf("totals without Sinar's link = %v, want %v — its 3 units and Rp 30.000 left out", got, want)
	}

	picked, _ := wpsSearch(t, f.svc, otWarehouse, "temuan", 1, 20)
	if !slices.Contains(wpsIDs(picked), wslKaosSinar) {
		t.Fatalf("the picker offers %v, want Sinar's Kaos Temuan — it has batches here", wpsIDs(picked))
	}
}

// THE DEFAULT ANSWER is what it was: PRODUCT and STOCK, no figures, no totals — the same as asking those two; the
// reprint count only when asked. An empty warehouse asked for totals answers zeros.
func TestWarehouseStockList_DefaultAnswerUnchanged(t *testing.T) {
	f := whfStocked(t)

	plain := f.list(t, &inventoryv1.WarehouseStockListFilter{}, 20)
	asked := f.list(t, &inventoryv1.WarehouseStockListFilter{}, 20, whfProduct, whfStock)

	if !proto.Equal(plain, asked) {
		t.Fatalf("the default answer differs from PRODUCT + STOCK:\n%v\n%v", plain, asked)
	}

	if len(plain.GetItems()) != 2 || plain.GetItems()[0].GetProduct() == nil || plain.GetItems()[1].GetStock() == nil ||
		figuresOf(plain) != nil || plain.GetTotals() != nil || plain.GetReprintWaiting() != 0 {
		t.Fatalf("the default answer = %v, want PRODUCT then STOCK and nothing else", plain)
	}

	empty, err := f.svc.WarehouseStockList(ctxAs(41, wslEmpty, role_basev1.Role_ROLE_WAREHOUSE_STAFF), connect.NewRequest(
		&inventoryv1.WarehouseStockListRequest{
			WarehouseId: wslEmpty,
			DataRequest: []inventoryv1.WarehouseStockListDataType{whfFigures, whfTotals},
			Page:        &commonv1.CommonPagination{Page: 1, Limit: 20},
		},
	))
	if err != nil {
		t.Fatalf("empty warehouse: %v", err)
	}

	if !proto.Equal(empty.Msg.GetTotals(), &inventoryv1.WarehouseStockListTotals{}) || len(empty.Msg.GetIds()) != 0 {
		t.Fatalf("an empty warehouse answers %v", empty.Msg)
	}
}
