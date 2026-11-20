package stock_v1_test

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

// The fixture: selling team 9001 owns products 701 and 702, team 9002 owns 703; 8001 and 8002 are warehouses.
const (
	seller      = uint64(9001)
	otherSeller = uint64(9002)
	warehouse   = uint64(8001)
	otherWh     = uint64(8002)
	cs          = uint64(41)
	staff       = uint64(42)
)

type fakeProducts map[uint64]uint64

// SearchAmong names each id "P<id>", owned as the map says, and keeps those whose name holds q — enough to see which ids
// stock_service handed over.
func (f fakeProducts) SearchAmong(_ context.Context, ids []uint64, q string, offset, limit int) ([]stock_v1.ProductMatch, int64, error) {
	slices.Sort(ids)
	all := []stock_v1.ProductMatch{}
	for _, id := range ids {
		name := fmt.Sprintf("P%d", id)
		if strings.Contains(name, q) {
			all = append(all, stock_v1.ProductMatch{ID: id, TeamID: f[id], ProductCode: name, Name: name})
		}
	}

	end := min(offset+limit, len(all))
	if offset > end {
		return nil, int64(len(all)), nil
	}

	return all[offset:end], int64(len(all)), nil
}

func (f fakeProducts) Owners(_ context.Context, _ uint64, ids []uint64) (map[uint64]uint64, error) {
	out := map[uint64]uint64{}
	for _, id := range ids {
		if owner, ok := f[id]; ok {
			out[id] = owner
		}
	}

	return out, nil
}

type fakeTeams map[uint64]bool

func (f fakeTeams) IsWarehouse(_ context.Context, id uint64) (bool, error) {
	return f[id], nil
}

// Account 1 may pay a restock; 2 is the team's but not operational; 3 is archived; any other id is unknown or another team's.
type fakeAccounts map[uint64]stock_v1.PayingAccount

func (f fakeAccounts) Account(_ context.Context, _, id uint64) (stock_v1.PayingAccount, bool, error) {
	a, ok := f[id]

	return a, ok, nil
}

// Store 51 is supplier 31's, 52 is supplier 32's; any other store is unknown or deleted.
type fakeStores map[uint64]uint64

func (f fakeStores) Suppliers(_ context.Context, _ uint64, ids []uint64) (map[uint64]uint64, error) {
	out := map[uint64]uint64{}
	for _, id := range ids {
		if supplier, ok := f[id]; ok {
			out[id] = supplier
		}
	}

	return out, nil
}

func setup(t *testing.T) (*stock_v1.Service, *gorm.DB) {
	t.Helper()

	db := san_testdb.DB(t)
	svc := stock_v1.NewService(
		db,
		fakeProducts{701: seller, 702: seller, 703: otherSeller},
		fakeTeams{warehouse: true, otherWh: true},
		fakeAccounts{
			1: {Name: "Kas", Active: true, Operational: true},
			2: {Name: "Tabungan", Active: true},
			3: {Name: "Lama", Operational: true},
		},
		fakeStores{51: 31, 52: 32},
	)

	return svc, db
}

func as(user uint64) context.Context {
	return san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: user})
}

func codeOf(t *testing.T, err error) connect.Code {
	t.Helper()

	if err == nil {
		t.Fatal("expected an error, got nil")
	}

	return connect.CodeOf(err)
}

func mustRack(t *testing.T, svc *stock_v1.Service, wh uint64, name string) uint64 {
	t.Helper()

	resp, err := svc.RackCreate(as(staff), connect.NewRequest(&stockv1.RackCreateRequest{WarehouseId: wh, Name: name}))
	if err != nil {
		t.Fatalf("rack %q: %v", name, err)
	}

	return resp.Msg.GetId()
}

// restockReq is a valid restock of 10 × product 701 (Rp 100.000) and 5 × product 702 (Rp 52.000), shipping Rp 16.000.
func restockReq(receipt string) *stockv1.RestockCreateRequest {
	return &stockv1.RestockCreateRequest{
		TeamId:      seller,
		WarehouseId: warehouse,
		ShippingId:  1,
		Receipt:     receipt,
		PaymentId:   1,
		ShippingFee: 16000,
		Items: []*stockv1.RestockCreateItem{
			{SkuId: 701, SupplierId: 31, Count: 10, Total: 100000},
			{SkuId: 702, SupplierId: 32, Count: 5, Total: 52000},
		},
	}
}

func mustRestock(t *testing.T, svc *stock_v1.Service, receipt string) uint64 {
	t.Helper()

	resp, err := svc.RestockCreate(as(cs), connect.NewRequest(restockReq(receipt)))
	if err != nil {
		t.Fatalf("restock %q: %v", receipt, err)
	}

	return resp.Msg.GetTxId()
}

func mustArrive(t *testing.T, svc *stock_v1.Service, txID uint64) {
	t.Helper()

	_, err := svc.RestockArrive(as(staff), connect.NewRequest(&stockv1.RestockArriveRequest{WarehouseId: warehouse, TxId: txID}))
	if err != nil {
		t.Fatalf("arrive %d: %v", txID, err)
	}
}

func detail(t *testing.T, svc *stock_v1.Service, team, txID uint64) *stockv1.RestockDetailResponse {
	t.Helper()

	resp, err := svc.RestockDetail(as(staff), connect.NewRequest(&stockv1.RestockDetailRequest{TeamId: team, TxId: txID}))
	if err != nil {
		t.Fatalf("detail %d: %v", txID, err)
	}

	return resp.Msg
}

func statement(t *testing.T, db *gorm.DB, sku uint64) m.SkuStatement {
	t.Helper()

	var s m.SkuStatement

	err := db.Where("sku_id = ? AND warehouse_id = ?", sku, warehouse).First(&s).Error
	if err != nil {
		t.Fatalf("statement %d: %v", sku, err)
	}

	return s
}

func slot(item, count, rack uint64) *stockv1.Placement {
	return &stockv1.Placement{Placement: &stockv1.Placement_Slot{Slot: &stockv1.SlotPlacement{ItemId: item, Count: count, RackId: rack}}}
}

func broken(item, count, rack uint64) *stockv1.Placement {
	return &stockv1.Placement{Placement: &stockv1.Placement_Broken{Broken: &stockv1.BrokenSlotPlacement{ItemId: item, Count: count, RackId: rack}}}
}

func lost(item, count uint64) *stockv1.Placement {
	return &stockv1.Placement{Placement: &stockv1.Placement_Lost{Lost: &stockv1.LostSlotPlacement{ItemId: item, Count: count}}}
}
