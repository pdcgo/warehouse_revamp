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

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

// placed raises, receives and puts away a restock of 10 × 701 and 5 × 702 as told, and returns its id.
func placed(t *testing.T, svc *stock_v1.Service, receipt string, put func(a, b uint64) []*stockv1.Placement) uint64 {
	t.Helper()

	tx := mustRestock(t, svc, receipt)
	mustArrive(t, svc, tx)

	items := detail(t, svc, warehouse, tx).GetItems()

	_, err := svc.RestockPlace(as(staff), connect.NewRequest(&stockv1.RestockPlaceRequest{
		WarehouseId: warehouse, TxId: tx, Placements: put(items[0].GetId(), items[1].GetId()),
	}))
	if err != nil {
		t.Fatalf("place: %v", err)
	}

	return tx
}

func move(svc *stock_v1.Service, from, to uint64, items ...*stockv1.RackMoveItem) (uint64, error) {
	resp, err := svc.RackMove(as(staff), connect.NewRequest(&stockv1.RackMoveRequest{
		WarehouseId: warehouse, FromRackId: from, ToRackId: to, Items: items,
	}))
	if err != nil {
		return 0, err
	}

	return resp.Msg.GetMoveId(), nil
}

func mustMove(t *testing.T, svc *stock_v1.Service, from, to uint64, items ...*stockv1.RackMoveItem) uint64 {
	t.Helper()

	id, err := move(svc, from, to, items...)
	if err != nil {
		t.Fatalf("move: %v", err)
	}

	return id
}

func goodOn(t *testing.T, db *gorm.DB, rack, sku uint64) []m.SkuSlot {
	t.Helper()

	rows := []m.SkuSlot{}

	err := db.Where("rack_id = ? AND sku_id = ?", rack, sku).Order("created_at, id").Find(&rows).Error
	if err != nil {
		t.Fatalf("slots: %v", err)
	}

	return rows
}

func countOf(t *testing.T, db *gorm.DB, model any) int64 {
	t.Helper()

	var n int64

	err := db.Model(model).Count(&n).Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	return n
}

// rack_flow.md's example, in this fixture's numbers: two slots of 10, 14 units moved — the OLDER slot gives its 10, the
// newer 4, each into a new slot that keeps its source's date and costs.
func TestRackMove_TakesTheOldestSlotsIntoNewOnes(t *testing.T) {
	svc, db := setup(t)
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	onA := func(i, j uint64) []*stockv1.Placement { return []*stockv1.Placement{slot(i, 10, a), slot(j, 5, a)} }
	november := placed(t, svc, "R-NOV", onA)
	october := placed(t, svc, "R-OCT", onA)

	// The restock placed SECOND is the older stock: the date decides, not the id.
	oct := time.Date(2026, 10, 1, 8, 0, 0, 0, time.UTC)
	if err := db.Model(&m.SkuSlot{}).Where("tx_id = ?", october).
		Updates(map[string]any{"created_at": oct, "unit_price": 7777}).Error; err != nil {
		t.Fatal(err)
	}

	before := statement(t, db, 701)
	moveID := mustMove(t, svc, a, b, &stockv1.RackMoveItem{SkuId: 701, Good: 14})

	left, moved := goodOn(t, db, a, 701), goodOn(t, db, b, 701)
	if len(left) != 2 || left[0].Count != 0 || left[1].Count != 6 {
		t.Fatalf("left on A-01: %+v", left)
	}

	if len(moved) != 2 || moved[0].Count != 10 || moved[1].Count != 4 {
		t.Fatalf("on B-02: %+v", moved)
	}

	if moved[0].TxID != october || moved[1].TxID != november {
		t.Fatalf("the older restock's units go first: %+v", moved)
	}

	for i := range moved {
		want, got := left[i], moved[i]
		want.ID, want.RackID, want.Count = got.ID, b, got.Count

		if !want.CreatedAt.Equal(got.CreatedAt) {
			t.Fatalf("slot %d dated %v, its source %v", i, got.CreatedAt, want.CreatedAt)
		}

		want.CreatedAt = got.CreatedAt
		if want != got {
			t.Fatalf("slot %d is not a copy:\n got %+v\nwant %+v", i, got, want)
		}
	}

	if after := statement(t, db, 701); after != before {
		t.Fatalf("a move changed the statement: %+v → %+v", before, after)
	}

	head := m.SlotMove{}
	if err := db.First(&head, moveID).Error; err != nil {
		t.Fatal(err)
	}

	if head.WarehouseID != warehouse || head.FromRackID != a || head.ToRackID != b || head.CreatedBy != staff {
		t.Fatalf("head: %+v", head)
	}

	lines := []m.SlotMoveItem{}
	if err := db.Where("move_id = ?", moveID).Order("id").Find(&lines).Error; err != nil {
		t.Fatal(err)
	}

	for i := range lines {
		lines[i].ID = 0
	}

	if len(lines) != 2 ||
		lines[0] != (m.SlotMoveItem{MoveID: moveID, SkuID: 701, Kind: "good", FromSlotID: left[0].ID, ToSlotID: moved[0].ID, Count: 10}) ||
		lines[1] != (m.SlotMoveItem{MoveID: moveID, SkuID: 701, Kind: "good", FromSlotID: left[1].ID, ToSlotID: moved[1].ID, Count: 4}) {
		t.Fatalf("lines: %+v", lines)
	}
}

// Slots of one second are told apart by id, so the copies must be numbered in their sources' order — or the next move
// off the new rack would take them the other way round.
func TestRackMove_SlotsOfOneSecondKeepTheirOrder(t *testing.T) {
	svc, db := setup(t)
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 1, a), slot(i, 2, a), slot(i, 3, a), slot(i, 4, a), slot(j, 5, a)}
	})

	mustMove(t, svc, a, b, &stockv1.RackMoveItem{SkuId: 701, Good: 10}, &stockv1.RackMoveItem{SkuId: 702, Good: 5})

	moved := goodOn(t, db, b, 701)
	if len(moved) != 4 {
		t.Fatalf("four slots give four slots: %+v", moved)
	}

	for i, s := range moved {
		if s.Count != uint64(i+1) {
			t.Fatalf("order lost: %+v", moved)
		}
	}
}

func TestRackMove_BrokenUnitsGoApartWithTheirProof(t *testing.T) {
	svc, db := setup(t)
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	note, proof := "penyok", "doc-1"
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		bad := broken(i, 3, a)
		bad.GetBroken().Notes, bad.GetBroken().ImageOfProofUrl = &note, &proof

		return []*stockv1.Placement{slot(i, 7, a), bad, slot(j, 5, a)}
	})

	mustMove(t, svc, a, b, &stockv1.RackMoveItem{SkuId: 701, Broken: 2})

	if len(goodOn(t, db, b, 701)) != 0 {
		t.Fatal("a broken move took good units")
	}

	got := m.SkuBrokenSlot{}
	if err := db.Where("rack_id = ?", b).First(&got).Error; err != nil {
		t.Fatal(err)
	}

	if got.Count != 2 || *got.Notes != note || *got.ImageOfProofURL != proof || got.UnitPrice != 10000 {
		t.Fatalf("the broken slot is not a copy: %+v", got)
	}
}

// One SKU short refuses ALL of it, and says which product and how many are left.
func TestRackMove_ShortageRefusesTheWholeMove(t *testing.T) {
	svc, db := setup(t)
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 9, a), broken(i, 1, a), slot(j, 5, a)}
	})

	cases := map[string]struct {
		items []*stockv1.RackMoveItem
		want  string
	}{
		"the second SKU":        {[]*stockv1.RackMoveItem{{SkuId: 701, Good: 9}, {SkuId: 702, Good: 6}}, "P702: only 5 good"},
		"broken only":           {[]*stockv1.RackMoveItem{{SkuId: 701, Good: 9, Broken: 2}}, "P701: only 1 broken"},
		"one SKU on two lines":  {[]*stockv1.RackMoveItem{{SkuId: 701, Good: 5}, {SkuId: 701, Good: 5}}, "P701: only 9 good"},
		"a SKU not on the rack": {[]*stockv1.RackMoveItem{{SkuId: 703, Good: 1}}, "P703: only 0 good"},
	}

	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := move(svc, a, b, c.items...)
			if codeOf(t, err) != connect.CodeFailedPrecondition || !strings.Contains(err.Error(), c.want) {
				t.Fatalf("got %v, want %q", err, c.want)
			}

			if n := countOf(t, db, &m.SlotMove{}) + countOf(t, db, &m.SlotMoveItem{}); n != 0 {
				t.Fatalf("a refused move left %d rows", n)
			}

			if s := goodOn(t, db, a, 701); len(s) != 1 || s[0].Count != 9 || len(goodOn(t, db, b, 701)) != 0 {
				t.Fatalf("a refused move moved units: %+v", s)
			}
		})
	}
}

func TestRackMove_BothRacksMustBeTheWarehouses(t *testing.T) {
	svc, _ := setup(t)
	a, foreign := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, otherWh, "X-01")
	placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement { return []*stockv1.Placement{slot(i, 10, a), slot(j, 5, a)} })

	for _, pair := range [][2]uint64{{a, foreign}, {foreign, a}, {a, 999999}} {
		_, err := move(svc, pair[0], pair[1], &stockv1.RackMoveItem{SkuId: 701, Good: 1})
		if codeOf(t, err) != connect.CodeInvalidArgument {
			t.Fatalf("%v: %v", pair, err)
		}
	}
}

// What only the contract enforces — the handler tests above never pass its interceptors.
func TestMoveContract(t *testing.T) {
	one := []*stockv1.RackMoveItem{{SkuId: 701, Good: 1}}
	page := &commonv1.CommonPagination{Page: 1, Limit: 20}

	for name, c := range map[string]struct {
		msg proto.Message
		ok  bool
	}{
		"a move":                {&stockv1.RackMoveRequest{WarehouseId: 1, FromRackId: 1, ToRackId: 2, Items: one}, true},
		"onto the same rack":    {&stockv1.RackMoveRequest{WarehouseId: 1, FromRackId: 1, ToRackId: 1, Items: one}, false},
		"a line moving nothing": {&stockv1.RackMoveRequest{WarehouseId: 1, FromRackId: 1, ToRackId: 2, Items: []*stockv1.RackMoveItem{{SkuId: 701}}}, false},
		"one rack's stock":      {&stockv1.RackStockListRequest{WarehouseId: 1, RackId: 1, Page: page}, true},
		"one product's racks":   {&stockv1.RackStockListRequest{WarehouseId: 1, SkuId: 1, Page: page}, true},
		"the whole warehouse":   {&stockv1.RackStockListRequest{WarehouseId: 1, Page: page}, false},
	} {
		if err := protovalidate.Validate(c.msg); (err == nil) != c.ok {
			t.Errorf("%s: %v", name, err)
		}
	}

	policy := proto.GetExtension((&stockv1.RackMoveRequest{}).ProtoReflect().Descriptor().Options(), role_basev1.E_RequestPolicy)
	want := []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}

	if got := policy.(*role_basev1.RequestPolicy).GetRoles(); !slices.Equal(got, want) {
		t.Fatalf("every member of the warehouse may move: %v", got)
	}
}

// The restock's page says where its units were PUT. A chain of moves must neither move that nor list a unit twice.
func TestRestockDetail_PlacementsStandAfterMoves(t *testing.T) {
	svc, _ := setup(t)
	a, b, c := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02"), mustRack(t, svc, warehouse, "C-03")
	tx := placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 6, a), broken(i, 3, a), lost(i, 1), slot(j, 5, b)}
	})

	want := detail(t, svc, seller, tx)
	mustMove(t, svc, a, b, &stockv1.RackMoveItem{SkuId: 701, Good: 4, Broken: 3})
	mustMove(t, svc, b, c, &stockv1.RackMoveItem{SkuId: 701, Good: 2, Broken: 1}, &stockv1.RackMoveItem{SkuId: 702, Good: 5})
	mustMove(t, svc, a, c, &stockv1.RackMoveItem{SkuId: 701, Good: 2})

	if got := detail(t, svc, seller, tx); got.String() != want.String() {
		t.Fatalf("the placement changed:\n got %v\nwant %v", got, want)
	}
}
