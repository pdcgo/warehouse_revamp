package supplier_v1_test

import (
	"context"
	"slices"
	"testing"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
)

func list(
	t *testing.T,
	svc *supplier_v1.Service,
	filter *supplierv1.SupplierListFilter,
	types ...supplierv1.SupplierListDataType,
) *supplierv1.SupplierListResponse {
	t.Helper()

	resp, err := svc.SupplierList(context.Background(), connect.NewRequest(&supplierv1.SupplierListRequest{
		TeamId:      sellingA,
		Filter:      filter,
		DataRequest: types,
		Page:        page(1, 50),
	}))
	if err != nil {
		t.Fatalf("SupplierList: %v", err)
	}

	return resp.Msg
}

// My Supplier: the caller's team's live suppliers only — never another team's, never a deleted one.
func TestSupplierList_OwnScopeIsMyLiveSuppliers(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mine := insertSupplier(t, db, sellingA, "Mine")
	gone := insertSupplier(t, db, sellingA, "Gone")
	insertSupplier(t, db, sellingB, "Theirs")
	softDelete(t, db, &supplier_service_models.Supplier{}, gone.ID)

	got := list(t, svc, nil)
	if !slices.Equal(got.GetIds(), []uint64{mine.ID}) || got.GetPageInfo().GetTotalItems() != 1 {
		t.Fatalf("own scope ids = %v (total %d), want [%d]", got.GetIds(), got.GetPageInfo().GetTotalItems(), mine.ID)
	}
}

// Discover: every team's live suppliers, newest first.
func TestSupplierList_EveryTeamScopeCrossesTeams(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mine := insertSupplier(t, db, sellingA, "Mine")
	theirs := insertSupplier(t, db, sellingB, "Theirs")
	gone := insertSupplier(t, db, sellingB, "Gone")
	softDelete(t, db, &supplier_service_models.Supplier{}, gone.ID)

	got := list(t, svc, &supplierv1.SupplierListFilter{Scope: supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_EVERY_TEAM})
	if !slices.Equal(got.GetIds(), []uint64{theirs.ID, mine.ID}) {
		t.Fatalf("every-team ids = %v, want [%d %d]", got.GetIds(), theirs.ID, mine.ID)
	}
}

// Discover's Team filter: only the suppliers one team keeps, its deleted ones still left out
// (discover-filters-by-the-team-that-keeps-it). Under OWN it can only agree with the scope or narrow to nothing.
func TestSupplierList_OwnerTeamFilter(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	insertSupplier(t, db, sellingA, "Mine")
	theirs := insertSupplier(t, db, sellingB, "Theirs")
	gone := insertSupplier(t, db, sellingB, "Gone")
	softDelete(t, db, &supplier_service_models.Supplier{}, gone.ID)

	got := list(t, svc, &supplierv1.SupplierListFilter{
		Scope:       supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_EVERY_TEAM,
		OwnerTeamId: sellingB,
	})
	if !slices.Equal(got.GetIds(), []uint64{theirs.ID}) || got.GetPageInfo().GetTotalItems() != 1 {
		t.Fatalf("owner team B ids = %v (total %d), want [%d]", got.GetIds(), got.GetPageInfo().GetTotalItems(), theirs.ID)
	}

	own := list(t, svc, &supplierv1.SupplierListFilter{OwnerTeamId: sellingB})
	if len(own.GetIds()) != 0 {
		t.Fatalf("OWN scope narrowed to another team = %v, want none", own.GetIds())
	}
}

// q reads the name, the address, the contact — and the live stores' names, not a deleted store's.
func TestSupplierList_SearchReachesTheStores(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	byName := insertSupplier(t, db, sellingA, "Kain Indah")
	byStore := insertSupplier(t, db, sellingA, "PT Lain")
	insertChannel(t, db, byStore.ID, "shopee", "Kain Grosir Official")
	byDeletedStore := insertSupplier(t, db, sellingA, "PT Ketiga")
	deadStore := insertChannel(t, db, byDeletedStore.ID, "shopee", "Kain Lama")
	softDelete(t, db, &supplier_service_models.SupplierChannel{}, deadStore.ID)
	insertSupplier(t, db, sellingA, "Benang Jaya")

	got := list(t, svc, &supplierv1.SupplierListFilter{Q: "kain"})
	if !slices.Equal(got.GetIds(), []uint64{byStore.ID, byName.ID}) {
		t.Fatalf("q=kain ids = %v, want [%d %d]", got.GetIds(), byStore.ID, byName.ID)
	}

	// A "%" is a character to find, not a wildcard.
	if got := list(t, svc, &supplierv1.SupplierListFilter{Q: "%"}); len(got.GetIds()) != 0 {
		t.Fatalf("q=%% matched %v", got.GetIds())
	}
}

// channel_type keeps suppliers with at least one LIVE store of that type.
func TestSupplierList_ChannelTypeFilter(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	onShopee := insertSupplier(t, db, sellingA, "On Shopee")
	insertChannel(t, db, onShopee.ID, "shopee", "Store")
	onTiktok := insertSupplier(t, db, sellingA, "On TikTok")
	insertChannel(t, db, onTiktok.ID, "tiktok", "Store")
	wasShopee := insertSupplier(t, db, sellingA, "Was on Shopee")
	old := insertChannel(t, db, wasShopee.ID, "shopee", "Old store")
	softDelete(t, db, &supplier_service_models.SupplierChannel{}, old.ID)

	got := list(t, svc, &supplierv1.SupplierListFilter{ChannelType: marketplacev1.Marketplace_MARKETPLACE_SHOPEE})
	if !slices.Equal(got.GetIds(), []uint64{onShopee.ID}) {
		t.Fatalf("shopee ids = %v, want [%d]", got.GetIds(), onShopee.ID)
	}
}

// The CHANNELS slice: every supplier on the page gets its live stores — an empty set included.
func TestSupplierList_ChannelsSlice(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	withStores := insertSupplier(t, db, sellingA, "With stores")
	a := insertChannel(t, db, withStores.ID, "shopee", "A")
	b := insertChannel(t, db, withStores.ID, "other", "b.example")
	dead := insertChannel(t, db, withStores.ID, "tiktok", "Dead")
	softDelete(t, db, &supplier_service_models.SupplierChannel{}, dead.ID)
	bare := insertSupplier(t, db, sellingA, "Bare")

	got := list(t, svc, nil,
		supplierv1.SupplierListDataType_SUPPLIER_LIST_DATA_TYPE_SUPPLIER,
		supplierv1.SupplierListDataType_SUPPLIER_LIST_DATA_TYPE_CHANNELS,
	)

	var channels map[uint64]*supplierv1.SupplierChannelSet

	for _, item := range got.GetItems() {
		if m := item.GetChannels(); m != nil {
			channels = m.GetMapData()
		}
	}

	if channels == nil {
		t.Fatal("no CHANNELS slice in the response")
	}

	var ids []uint64
	for _, c := range channels[withStores.ID].GetChannels() {
		ids = append(ids, c.GetId())
	}

	if !slices.Equal(ids, []uint64{a.ID, b.ID}) {
		t.Fatalf("stores of %d = %v, want [%d %d]", withStores.ID, ids, a.ID, b.ID)
	}

	if channels[withStores.ID].GetChannels()[1].GetChannelType() != marketplacev1.Marketplace_MARKETPLACE_OTHER {
		t.Fatal("a stored `other` must read back as MARKETPLACE_OTHER")
	}

	set, ok := channels[bare.ID]
	if !ok || len(set.GetChannels()) != 0 {
		t.Fatalf("a supplier with no stores must answer an empty set, got %v (present %v)", set, ok)
	}
}

func TestSupplierList_Pages(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	for _, name := range []string{"A", "B", "C"} {
		insertSupplier(t, db, sellingA, name)
	}

	resp, err := svc.SupplierList(context.Background(), connect.NewRequest(&supplierv1.SupplierListRequest{
		TeamId: sellingA, Page: page(2, 2),
	}))
	if err != nil {
		t.Fatalf("SupplierList page 2: %v", err)
	}

	info := resp.Msg.GetPageInfo()
	if len(resp.Msg.GetIds()) != 1 || info.GetTotalItems() != 3 || info.GetTotalPage() != 2 || info.GetCurrentPage() != 2 {
		t.Fatalf("page 2 = %d ids, info %+v", len(resp.Msg.GetIds()), info)
	}
}

// THE RANGE PILLS NARROW ON THE SERVER, BEFORE THE PAGE (the-range-pills-are-a-fixed-set): 30 suppliers, by name; the
// only one selling 1.000–2.500 sorts last, on page 2 of 25 — the band finds it on page 1 and counts one item.
func TestSupplierList_ABandFindsASupplierBeyondTheFirstPage(t *testing.T) {
	db := san_testdb.DB(t)
	goods := &fakeGoods{sold: map[uint64]int64{}, ready: map[uint64]int64{}}
	svc := supplier_v1.NewService(db, nil, nil, goods, nil, nil)

	var last supplier_service_models.Supplier
	for i := range 30 {
		last = insertSupplier(t, db, sellingA, "Pemasok "+string(rune('A'+i/26))+string(rune('a'+i%26)))
		goods.sold[last.ID] = int64(i * 10)
	}

	goods.sold[last.ID] = 1_200

	all, err := svc.SupplierList(context.Background(), connect.NewRequest(&supplierv1.SupplierListRequest{
		TeamId: sellingA, Page: page(1, 25),
		Sort: &supplierv1.SupplierListFilterSort{SortType: commonv1.CommonSortType_COMMON_SORT_TYPE_ASC, S: &supplierv1.SupplierListFilterSort_Supplier{
			Supplier: supplierv1.SupplierRowSort_SUPPLIER_ROW_SORT_NAME,
		}},
	}))
	if err != nil {
		t.Fatalf("SupplierList: %v", err)
	}

	if slices.Contains(all.Msg.GetIds(), last.ID) {
		t.Fatalf("the last supplier is already on page 1 — the fixture proves nothing")
	}

	got, err := svc.SupplierList(context.Background(), connect.NewRequest(&supplierv1.SupplierListRequest{
		TeamId: sellingA, Page: page(1, 25),
		Filter: &supplierv1.SupplierListFilter{Sold: &supplierv1.SupplierFigureBand{Min: 1_000, Max: 2_500}},
	}))
	if err != nil {
		t.Fatalf("SupplierList with a band: %v", err)
	}

	if ids := got.Msg.GetIds(); len(ids) != 1 || ids[0] != last.ID || got.Msg.GetPageInfo().GetTotalItems() != 1 {
		t.Fatalf("Terjual 1.000–2.500 = %v (total %d), want only %d", ids, got.Msg.GetPageInfo().GetTotalItems(), last.ID)
	}
}

// A BAND'S EDGES: the bottom is in, the top is out; a band from 0 keeps a supplier that never sold (inventory lists only
// suppliers with goods, so it is asked as its complement); an empty band is no supplier; Terjual and Siap AND.
func TestSupplierList_BandsAreLowerInclusiveUpperExclusive(t *testing.T) {
	db := san_testdb.DB(t)

	never := insertSupplier(t, db, sellingA, "Belum Pernah")
	at500 := insertSupplier(t, db, sellingA, "Tepat 500")
	at499 := insertSupplier(t, db, sellingA, "Kurang Satu")
	big := insertSupplier(t, db, sellingA, "Besar")

	goods := &fakeGoods{
		sold:  map[uint64]int64{at500.ID: 500, at499.ID: 499, big.ID: 5_000},
		ready: map[uint64]int64{at500.ID: 50, at499.ID: 10, big.ID: 49},
	}
	svc := supplier_v1.NewService(db, nil, nil, goods, nil, nil)

	band := func(lo, hi int64) *supplierv1.SupplierFigureBand {
		return &supplierv1.SupplierFigureBand{Min: lo, Max: hi}
	}

	cases := []struct {
		name  string
		sold  *supplierv1.SupplierFigureBand
		ready *supplierv1.SupplierFigureBand
		want  []uint64
	}{
		{"< 500 keeps 499 and the never-sold", band(0, 500), nil, []uint64{never.ID, at499.ID}},
		{"500–1.000 starts at 500", band(500, 1_000), nil, []uint64{at500.ID}},
		{"≥ 5.000 is open-ended", band(5_000, 0), nil, []uint64{big.ID}},
		{"2.500–5.000 is empty", band(2_500, 5_000), nil, nil},
		{"Siap ≥ 50 and Terjual < 1.000", band(0, 1_000), band(50, 0), []uint64{at500.ID}},
		{"Semua", nil, nil, []uint64{never.ID, at500.ID, at499.ID, big.ID}},
	}

	for _, c := range cases {
		got := list(t, svc, &supplierv1.SupplierListFilter{Sold: c.sold, Ready: c.ready}).GetIds()
		slices.Sort(got)

		want := slices.Clone(c.want)
		slices.Sort(want)

		if !slices.Equal(got, want) {
			t.Fatalf("%s = %v, want %v", c.name, got, want)
		}
	}

	// Inventory not answering is an error, never an empty list.
	goods.err = errTeamServiceDown

	_, err := svc.SupplierList(context.Background(), connect.NewRequest(&supplierv1.SupplierListRequest{
		TeamId: sellingA, Page: page(1, 50), Filter: &supplierv1.SupplierListFilter{Sold: band(0, 500)},
	}))
	if connect.CodeOf(err) != connect.CodeInternal {
		t.Fatalf("a band with inventory down = %v, want Internal", err)
	}
}

// A band's top must sit above its bottom, or be 0 (open-ended); neither edge is negative — the proto's own rules, which
// the interceptor applies before the handler runs.
func TestSupplierList_ABandIsValidated(t *testing.T) {
	cases := []struct {
		band *supplierv1.SupplierFigureBand
		ok   bool
	}{
		{&supplierv1.SupplierFigureBand{Min: 500, Max: 1_000}, true},
		{&supplierv1.SupplierFigureBand{Min: 5_000}, true},
		{&supplierv1.SupplierFigureBand{Min: 1_000, Max: 1_000}, false},
		{&supplierv1.SupplierFigureBand{Min: 1_000, Max: 500}, false},
		{&supplierv1.SupplierFigureBand{Min: -1, Max: 500}, false},
	}

	for _, c := range cases {
		err := protovalidate.Validate(&supplierv1.SupplierListRequest{
			TeamId: sellingA, Page: page(1, 50), Filter: &supplierv1.SupplierListFilter{Sold: c.band},
		})
		if (err == nil) != c.ok {
			t.Fatalf("band [%d, %d): err %v, want ok=%v", c.band.GetMin(), c.band.GetMax(), err, c.ok)
		}
	}
}

// ── THE GUDANG FILTER (the-warehouse-filters-before-the-team, the-warehouse-filter-narrows-only-the-rows) ──────────────

const (
	gudang1 uint64 = 21
	gudang2 uint64 = 22
	gudang3 uint64 = 23 // received nobody's goods
)

// atWarehouse: Melati (sellingA) keeps one supplier received only at Gudang 1, one at both, one nowhere; Sinar
// (sellingB) keeps one received at Gudang 1. Whole Terjual: 100, 600, 0, 700.
type atWarehouse struct {
	svc                      *supplier_v1.Service
	goods                    *fakeGoods
	onlyAt1, atBoth, nowhere supplier_service_models.Supplier
	theirsAt1                supplier_service_models.Supplier
}

func atWarehouseFixture(t *testing.T) atWarehouse {
	t.Helper()

	db := san_testdb.DB(t)

	f := atWarehouse{
		onlyAt1:   insertSupplier(t, db, sellingA, "Kain Satu Gudang"),
		atBoth:    insertSupplier(t, db, sellingA, "Benang Dua Gudang"),
		nowhere:   insertSupplier(t, db, sellingA, "Kain Belum Datang"),
		theirsAt1: insertSupplier(t, db, sellingB, "Kain Sinar"),
	}

	f.goods = &fakeGoods{
		sold: map[uint64]int64{f.onlyAt1.ID: 100, f.atBoth.ID: 600, f.theirsAt1.ID: 700},
		at: map[uint64][]uint64{
			gudang1: {f.onlyAt1.ID, f.atBoth.ID, f.theirsAt1.ID},
			gudang2: {f.atBoth.ID},
		},
	}
	f.svc = supplier_v1.NewService(db, nil, nil, f.goods, nil, nil)

	return f
}

func (f atWarehouse) list(t *testing.T, ctx context.Context, team uint64, filter *supplierv1.SupplierListFilter) (*supplierv1.SupplierListResponse, error) {
	t.Helper()

	resp, err := f.svc.SupplierList(ctx, connect.NewRequest(&supplierv1.SupplierListRequest{
		TeamId: team, Filter: filter, Page: page(1, 50),
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

// A picked warehouse keeps the suppliers received there — at it alone or at both, never one received nowhere — in the
// list's own order, counted before the page; another team's supplier only on Discover, where the team filter narrows
// it again; q and the team filter AND with it.
func TestSupplierList_TheWarehouseKeepsTheSuppliersReceivedThere(t *testing.T) {
	f := atWarehouseFixture(t)
	every := supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_EVERY_TEAM

	cases := []struct {
		name   string
		filter *supplierv1.SupplierListFilter
		want   []uint64
	}{
		{"own, Gudang 1", &supplierv1.SupplierListFilter{WarehouseId: gudang1}, []uint64{f.atBoth.ID, f.onlyAt1.ID}},
		{"own, Gudang 2", &supplierv1.SupplierListFilter{WarehouseId: gudang2}, []uint64{f.atBoth.ID}},
		{"own, Gudang 3 — nobody's goods", &supplierv1.SupplierListFilter{WarehouseId: gudang3}, nil},
		{"own, any warehouse", &supplierv1.SupplierListFilter{}, []uint64{f.nowhere.ID, f.atBoth.ID, f.onlyAt1.ID}},
		{"Discover, Gudang 1 — both teams", &supplierv1.SupplierListFilter{Scope: every, WarehouseId: gudang1},
			[]uint64{f.theirsAt1.ID, f.atBoth.ID, f.onlyAt1.ID}},
		{"Discover, Gudang 1 + Sinar's team", &supplierv1.SupplierListFilter{Scope: every, WarehouseId: gudang1, OwnerTeamId: sellingB},
			[]uint64{f.theirsAt1.ID}},
		{"Discover, Gudang 2 + Sinar's team", &supplierv1.SupplierListFilter{Scope: every, WarehouseId: gudang2, OwnerTeamId: sellingB}, nil},
		{"own, Gudang 1 + q kain", &supplierv1.SupplierListFilter{WarehouseId: gudang1, Q: "kain"}, []uint64{f.onlyAt1.ID}},
		{"Discover, Gudang 1 + q kain", &supplierv1.SupplierListFilter{Scope: every, WarehouseId: gudang1, Q: "kain"},
			[]uint64{f.theirsAt1.ID, f.onlyAt1.ID}},
	}

	for _, c := range cases {
		got, err := f.list(t, context.Background(), sellingA, c.filter)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}

		if !slices.Equal(got.GetIds(), c.want) || got.GetPageInfo().GetTotalItems() != uint64(len(c.want)) {
			t.Fatalf("%s = %v (total %d), want %v", c.name, got.GetIds(), got.GetPageInfo().GetTotalItems(), c.want)
		}
	}
}

// Only the rows narrow: a band tests the supplier's WHOLE figure, over every warehouse — Benang sold 600 in all, so under
// Gudang 2 it is in 500–1.000 however little it sold there; a band from 0 (< 500, asked as its complement) keeps Kain
// Satu Gudang's 100. The two sets are cut together in Go, and once the warehouse leaves nobody the band is never asked.
func TestSupplierList_TheWarehouseAndABandAreCutTogether(t *testing.T) {
	f := atWarehouseFixture(t)

	band := func(lo, hi int64) *supplierv1.SupplierFigureBand {
		return &supplierv1.SupplierFigureBand{Min: lo, Max: hi}
	}

	cases := []struct {
		name   string
		filter *supplierv1.SupplierListFilter
		want   []uint64
	}{
		{"Gudang 2 + Terjual 500–1.000", &supplierv1.SupplierListFilter{WarehouseId: gudang2, Sold: band(500, 1_000)}, []uint64{f.atBoth.ID}},
		{"Gudang 1 + Terjual < 500", &supplierv1.SupplierListFilter{WarehouseId: gudang1, Sold: band(0, 500)}, []uint64{f.onlyAt1.ID}},
		{"Gudang 1 + Terjual ≥ 5.000", &supplierv1.SupplierListFilter{WarehouseId: gudang1, Sold: band(5_000, 0)}, nil},
		{"Gudang 1 + Siap < 50 (nobody has a shelf)", &supplierv1.SupplierListFilter{WarehouseId: gudang1, Ready: band(0, 50)},
			[]uint64{f.atBoth.ID, f.onlyAt1.ID}},
	}

	for _, c := range cases {
		got, err := f.list(t, context.Background(), sellingA, c.filter)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}

		if !slices.Equal(got.GetIds(), c.want) || got.GetPageInfo().GetTotalItems() != uint64(len(c.want)) {
			t.Fatalf("%s = %v (total %d), want %v", c.name, got.GetIds(), got.GetPageInfo().GetTotalItems(), c.want)
		}
	}

	asked := f.goods.asked

	got, err := f.list(t, context.Background(), sellingA, &supplierv1.SupplierListFilter{WarehouseId: gudang3, Sold: band(500, 1_000)})
	if err != nil || len(got.GetIds()) != 0 {
		t.Fatalf("Gudang 3 + a band = %v, %v — want none", got.GetIds(), err)
	}

	if f.goods.asked != asked {
		t.Fatalf("the band was asked %d more time(s) after the warehouse left nobody", f.goods.asked-asked)
	}
}

// Narrowed BEFORE the count and the page, so the pager counts only the warehouse's suppliers and a sort by name reads
// across all of them: 30 of 60 received at Gudang 1, page 2 of 25 holds the last 5, Z to A.
func TestSupplierList_TheWarehouseNarrowsBeforeThePage(t *testing.T) {
	db := san_testdb.DB(t)
	goods := &fakeGoods{at: map[uint64][]uint64{}}
	svc := supplier_v1.NewService(db, nil, nil, goods, nil, nil)

	var received []string

	for i := range 60 {
		name := "Pemasok " + string(rune('A'+i/26)) + string(rune('a'+i%26))
		s := insertSupplier(t, db, sellingA, name)

		if i%2 == 0 {
			goods.at[gudang1] = append(goods.at[gudang1], s.ID)
			received = append(received, name)
		}
	}

	slices.Sort(received)
	slices.Reverse(received)

	resp, err := svc.SupplierList(context.Background(), connect.NewRequest(&supplierv1.SupplierListRequest{
		TeamId: sellingA, Filter: &supplierv1.SupplierListFilter{WarehouseId: gudang1}, Page: page(2, 25),
		Sort: &supplierv1.SupplierListFilterSort{SortType: commonv1.CommonSortType_COMMON_SORT_TYPE_DESC, S: &supplierv1.SupplierListFilterSort_Supplier{
			Supplier: supplierv1.SupplierRowSort_SUPPLIER_ROW_SORT_NAME,
		}},
		DataRequest: []supplierv1.SupplierListDataType{supplierv1.SupplierListDataType_SUPPLIER_LIST_DATA_TYPE_SUPPLIER},
	}))
	if err != nil {
		t.Fatalf("SupplierList: %v", err)
	}

	info := resp.Msg.GetPageInfo()
	if info.GetTotalItems() != 30 || info.GetTotalPage() != 2 || len(resp.Msg.GetIds()) != 5 {
		t.Fatalf("page 2 = %d ids, info %+v — want 5 of 30 over 2 pages", len(resp.Msg.GetIds()), info)
	}

	var names []string

	for _, item := range resp.Msg.GetItems() {
		for _, id := range resp.Msg.GetIds() {
			if s, ok := item.GetSupplier().GetMapData()[id]; ok {
				names = append(names, s.GetName())
			}
		}
	}

	if !slices.Equal(names, received[25:]) {
		t.Fatalf("page 2 by name, Z to A = %v, want %v", names, received[25:])
	}
}

// Inventory not answering is an error, never an empty list — nor is a reader that cannot answer the question at all.
func TestSupplierList_TheWarehouseUnansweredIsAnError(t *testing.T) {
	f := atWarehouseFixture(t)
	f.goods.err = errTeamServiceDown

	_, err := f.list(t, context.Background(), sellingA, &supplierv1.SupplierListFilter{WarehouseId: gudang1})
	if connect.CodeOf(err) != connect.CodeInternal {
		t.Fatalf("a warehouse with inventory down = %v, want Internal", err)
	}

	svc := supplier_v1.NewService(san_testdb.DB(t), nil, nil, onlyGoods{f.goods}, nil, nil)

	_, err = svc.SupplierList(context.Background(), connect.NewRequest(&supplierv1.SupplierListRequest{
		TeamId: sellingA, Filter: &supplierv1.SupplierListFilter{WarehouseId: gudang1}, Page: page(1, 50),
	}))
	if connect.CodeOf(err) != connect.CodeInternal {
		t.Fatalf("a warehouse asked of a reader without WarehouseGoods = %v, want Internal", err)
	}
}

// onlyGoods hides the fake's WarehouseGoods — a GoodsReader that cannot say where goods were received.
type onlyGoods struct{ supplier_v1.GoodsReader }

// A warehouse role may name only its own building: the chips are the selling side's, and use_scope checks team_id alone.
func TestSupplierList_AWarehouseFiltersOnlyByItself(t *testing.T) {
	f := atWarehouseFixture(t)
	every := supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_EVERY_TEAM
	staff := san_auth.WithCallerRole(context.Background(), role_basev1.Role_ROLE_WAREHOUSE_STAFF)

	_, err := f.list(t, staff, gudang1, &supplierv1.SupplierListFilter{Scope: every, WarehouseId: gudang2})
	if connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Fatalf("Gudang 1's staff filtering by Gudang 2 = %v, want PermissionDenied", err)
	}

	got, err := f.list(t, staff, gudang1, &supplierv1.SupplierListFilter{Scope: every, WarehouseId: gudang1})
	if err != nil || len(got.GetIds()) != 3 {
		t.Fatalf("Gudang 1's staff filtering by itself = %v, %v — want its 3 suppliers", got.GetIds(), err)
	}

	owner := san_auth.WithCallerRole(context.Background(), role_basev1.Role_ROLE_SELLING_OWNER)

	got, err = f.list(t, owner, sellingA, &supplierv1.SupplierListFilter{WarehouseId: gudang2})
	if err != nil || !slices.Equal(got.GetIds(), []uint64{f.atBoth.ID}) {
		t.Fatalf("a seller filtering by any warehouse = %v, %v — want Benang", got.GetIds(), err)
	}
}

// sellingC is a third selling team, for the OTHER_TEAMS scope — "every other team" must reach more than one.
const sellingC uint64 = 14

// THE OTHER SUPPLIER TAB (the-supplier-popup-has-my-supplier-and-other-supplier-tabs): OTHER_TEAMS lists every other
// team's live suppliers — two other teams here — and never the caller's own, never a deleted one; the total counts the
// same set, so the tab's number and its pages agree.
func TestSupplierList_OtherTeamsScopeIsEveryTeamButMine(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	insertSupplier(t, db, sellingA, "Mine")
	theirsB := insertSupplier(t, db, sellingB, "Theirs B")
	goneB := insertSupplier(t, db, sellingB, "Gone B")
	theirsC := insertSupplier(t, db, sellingC, "Theirs C")
	softDelete(t, db, &supplier_service_models.Supplier{}, goneB.ID)

	others := supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_OTHER_TEAMS

	got := list(t, svc, &supplierv1.SupplierListFilter{Scope: others})
	if !slices.Equal(got.GetIds(), []uint64{theirsC.ID, theirsB.ID}) || got.GetPageInfo().GetTotalItems() != 2 {
		t.Fatalf("other-teams ids = %v (total %d), want [%d %d] (total 2)",
			got.GetIds(), got.GetPageInfo().GetTotalItems(), theirsC.ID, theirsB.ID)
	}

	// A page of one still counts both — the count is the scope's, not the page's.
	resp, err := svc.SupplierList(context.Background(), connect.NewRequest(&supplierv1.SupplierListRequest{
		TeamId: sellingA,
		Filter: &supplierv1.SupplierListFilter{Scope: others},
		Page:   page(1, 1),
	}))
	if err != nil {
		t.Fatalf("SupplierList other-teams page 1: %v", err)
	}

	info := resp.Msg.GetPageInfo()
	if !slices.Equal(resp.Msg.GetIds(), []uint64{theirsC.ID}) || info.GetTotalItems() != 2 || info.GetTotalPage() != 2 {
		t.Fatalf("other-teams page 1 of 1 = %v, info %+v — want [%d], 2 items over 2 pages", resp.Msg.GetIds(), info, theirsC.ID)
	}

	// The same scope asked by team B: A's and C's, never B's own.
	respB, err := svc.SupplierList(context.Background(), connect.NewRequest(&supplierv1.SupplierListRequest{
		TeamId: sellingB,
		Filter: &supplierv1.SupplierListFilter{Scope: others},
		Page:   page(1, 50),
	}))
	if err != nil {
		t.Fatalf("SupplierList other-teams as B: %v", err)
	}

	if slices.Contains(respB.Msg.GetIds(), theirsB.ID) || respB.Msg.GetPageInfo().GetTotalItems() != 2 {
		t.Fatalf("other-teams as B = %v (total %d), want A's and C's only", respB.Msg.GetIds(), respB.Msg.GetPageInfo().GetTotalItems())
	}
}

// OTHER_TEAMS combines with q and with channel_type — each narrows the other teams' suppliers, and the caller's own
// match stays out (it is the My Supplier tab's), counted right.
func TestSupplierList_OtherTeamsScopeCombinesWithSearchAndChannelType(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mine := insertSupplier(t, db, sellingA, "Kain Mine")
	insertChannel(t, db, mine.ID, "shopee", "Mine Store")
	kainB := insertSupplier(t, db, sellingB, "Kain B")
	insertChannel(t, db, kainB.ID, "tiktok", "B Store")
	byStoreC := insertSupplier(t, db, sellingC, "PT C")
	insertChannel(t, db, byStoreC.ID, "shopee", "Kain Grosir C")
	insertSupplier(t, db, sellingC, "Benang C")

	others := supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_OTHER_TEAMS

	byQ := list(t, svc, &supplierv1.SupplierListFilter{Scope: others, Q: "kain"})
	if !slices.Equal(byQ.GetIds(), []uint64{byStoreC.ID, kainB.ID}) || byQ.GetPageInfo().GetTotalItems() != 2 {
		t.Fatalf("other-teams q=kain ids = %v (total %d), want [%d %d]",
			byQ.GetIds(), byQ.GetPageInfo().GetTotalItems(), byStoreC.ID, kainB.ID)
	}

	byType := list(t, svc, &supplierv1.SupplierListFilter{Scope: others, ChannelType: marketplacev1.Marketplace_MARKETPLACE_SHOPEE})
	if !slices.Equal(byType.GetIds(), []uint64{byStoreC.ID}) || byType.GetPageInfo().GetTotalItems() != 1 {
		t.Fatalf("other-teams shopee ids = %v (total %d), want [%d]",
			byType.GetIds(), byType.GetPageInfo().GetTotalItems(), byStoreC.ID)
	}

	both := list(t, svc, &supplierv1.SupplierListFilter{
		Scope:       others,
		Q:           "kain",
		ChannelType: marketplacev1.Marketplace_MARKETPLACE_TIKTOK,
	})
	if !slices.Equal(both.GetIds(), []uint64{kainB.ID}) || both.GetPageInfo().GetTotalItems() != 1 {
		t.Fatalf("other-teams q=kain + tiktok ids = %v (total %d), want [%d]",
			both.GetIds(), both.GetPageInfo().GetTotalItems(), kainB.ID)
	}
}

// owner_team_id still ANDs under OTHER_TEAMS: naming another team keeps that team's, naming the caller's own team
// narrows to nothing.
func TestSupplierList_OtherTeamsWithMyOwnTeamIsEmpty(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	insertSupplier(t, db, sellingA, "Mine")
	theirsB := insertSupplier(t, db, sellingB, "Theirs B")
	insertSupplier(t, db, sellingC, "Theirs C")

	others := supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_OTHER_TEAMS

	mineOnly := list(t, svc, &supplierv1.SupplierListFilter{Scope: others, OwnerTeamId: sellingA})
	if len(mineOnly.GetIds()) != 0 || mineOnly.GetPageInfo().GetTotalItems() != 0 {
		t.Fatalf("other-teams narrowed to my own team = %v (total %d), want none",
			mineOnly.GetIds(), mineOnly.GetPageInfo().GetTotalItems())
	}

	onlyB := list(t, svc, &supplierv1.SupplierListFilter{Scope: others, OwnerTeamId: sellingB})
	if !slices.Equal(onlyB.GetIds(), []uint64{theirsB.ID}) || onlyB.GetPageInfo().GetTotalItems() != 1 {
		t.Fatalf("other-teams narrowed to team B = %v (total %d), want [%d]",
			onlyB.GetIds(), onlyB.GetPageInfo().GetTotalItems(), theirsB.ID)
	}
}
