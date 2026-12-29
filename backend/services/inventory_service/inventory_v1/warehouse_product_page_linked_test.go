package inventory_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// A LINKED PRODUCT NEVER RECEIVED OPENS ITS PAGE (a-warehouses-product-list-is-its-links, its ⚠ *the product page*:
// `/inventories/products/:id` opens for a linked product at 0 too, its sections empty). Sinar's Kaos Ungu is only asked
// for — a restock raised into Gudang 5, nothing arrived — so it is on Gudang 5's list at 0, and a row opens its page.
// Every inventory read that page makes answers, none refuses, and each answers empty: no ready unit or value, never
// counted, no batch, no cost layer, no rack row, no place, no history. Only the restock on its way shows, as ongoing.
func TestWarehouseProductPage_ALinkedProductNeverReceivedOpensEmpty(t *testing.T) {
	svc := wslStocked(t)

	_, err := svc.RestockRequestCreate(ctxUser(1), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: otSinar, WarehouseId: otWarehouse,
		Items: []*inventoryv1.RestockRequestItem{{ProductId: wslKaosUngu, ProductCode: "SIN-KU-01", Name: "Kaos Ungu", Count: 5, Total: 50000}},
	}))
	if err != nil {
		t.Fatalf("restock Kaos Ungu into Gudang 5: %v", err)
	}

	if listed, _ := wslOnTheList(t, svc, otWarehouse, wslKaosUngu); !listed {
		t.Fatal("the given: Kaos Ungu is not on Gudang 5's list")
	}

	ctx := ctxAs(41, otWarehouse, role_basev1.Role_ROLE_WAREHOUSE_STAFF)
	page := func(limit uint32) *commonv1.CommonPagination { return &commonv1.CommonPagination{Page: 1, Limit: limit} }

	summary, err := svc.ProductStockSummary(ctx, connect.NewRequest(&inventoryv1.ProductStockSummaryRequest{
		TeamId: otWarehouse, ProductId: wslKaosUngu,
	}))
	if err != nil {
		t.Fatalf("ProductStockSummary: %v", err)
	}

	s := summary.Msg
	if s.GetReadyQty() != 0 || s.GetReadyValue() != 0 || s.GetLastCountedUnix() != 0 {
		t.Errorf("summary = ready %d / Rp %v / counted %d, want nothing ready, never counted", s.GetReadyQty(), s.GetReadyValue(), s.GetLastCountedUnix())
	}

	batches, err := svc.BatchList(ctx, connect.NewRequest(&inventoryv1.BatchListRequest{
		TeamId: otWarehouse, Filter: &inventoryv1.BatchListFilter{ProductId: wslKaosUngu}, Page: page(200),
	}))
	if err != nil || len(batches.Msg.GetIds()) != 0 {
		t.Errorf("BatchList = %v, %v — want no batch, no refusal", batches.Msg.GetIds(), err)
	}

	layers, err := svc.CostLayerList(ctx, connect.NewRequest(&inventoryv1.CostLayerListRequest{
		TeamId: otWarehouse, Filter: &inventoryv1.CostLayerListFilter{ProductId: wslKaosUngu}, Page: page(100),
	}))
	if err != nil || len(layers.Msg.GetIds()) != 0 || layers.Msg.GetTotalValue() != 0 {
		t.Errorf("CostLayerList = %v, %v — want no layer, no refusal", layers.Msg.GetIds(), err)
	}

	racks, err := svc.PlacementList(ctx, connect.NewRequest(&inventoryv1.PlacementListRequest{
		TeamId: otWarehouse, Filter: &inventoryv1.PlacementListFilter{ProductId: wslKaosUngu}, Page: page(100),
	}))
	if err != nil || len(racks.Msg.GetIds()) != 0 {
		t.Errorf("PlacementList = %v, %v — want no rack row, no refusal", racks.Msg.GetIds(), err)
	}

	places, err := svc.ProductPlaces(ctx, connect.NewRequest(&inventoryv1.ProductPlacesRequest{
		WarehouseId: otWarehouse, Filter: &inventoryv1.ProductPlacesFilter{Ids: []uint64{wslKaosUngu}},
	}))
	if err != nil {
		t.Errorf("ProductPlaces refused: %v", err)
	} else {
		for _, item := range places.Msg.GetItems()[wslKaosUngu].GetItems() {
			if n := len(item.GetPlace().GetMapData()); n != 0 {
				t.Errorf("ProductPlaces names %d places of Kaos Ungu, want none", n)
			}
		}
	}

	_, err = svc.StockCost(ctx, connect.NewRequest(&inventoryv1.StockCostRequest{
		TeamId: otWarehouse, Filter: &inventoryv1.StockCostFilter{WarehouseId: otWarehouse, Ids: []uint64{wslKaosUngu}},
	}))
	if err != nil {
		t.Errorf("StockCost refused: %v", err)
	}

	history, err := svc.StockHistory(ctx, connect.NewRequest(&inventoryv1.StockHistoryRequest{
		WarehouseId: otWarehouse, Filter: &inventoryv1.StockHistoryFilter{ProductId: wslKaosUngu}, Page: page(50),
	}))
	if err != nil || len(history.Msg.GetIds()) != 0 {
		t.Errorf("StockHistory = %v, %v — want no history, no refusal", history.Msg.GetIds(), err)
	}
}
