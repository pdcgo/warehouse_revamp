package selling_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// A WAREHOUSE SEES NO SELLER MONEY (a-warehouse-sees-no-seller-money, 🔄 2026-12-21 — the order reads too): every order
// read a warehouse can call leaves the seller's money unset, the warehouse's own fee kept, while the selling team and the
// root team read exactly what they read before. The cast: team 2 sells, testWarehouse (900) ships, root reads all.

// moneyOrder places team 2's order carrying every seller money field — the goods cost of a borrowed line with its owner's
// markup (product 1: 2 × 4.000 drawn at 9.000) and an own line (product 2: 6.000), the frozen fee (2.5% = 375), the
// total cost, the platform total and the marketplace's breakdown (sub_total 24.000, one deduction, 21.000 paid out).
func moneyOrder(t *testing.T, db *gorm.DB) (*selling_v1.Service, uint64) {
	t.Helper()

	picker := &fakePicker{costs: map[uint64]float64{1: 4000, 2: 6000}, totals: map[uint64]float64{1: 9000}}
	svc := newServiceWithFees(t, db, picker, &fakeFees{percent: 2.5})
	shop := insertShop(t, db, 2, "Melati Shopee", "MEL-S", "shopee")

	created, err := svc.OrderCreate(context.Background(), connect.NewRequest(feeOrderReq(shop)))
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	id := created.Msg.GetOrder().GetId()

	err = db.Exec(`UPDATE orders SET income_sub_total = 24000, income_total = 21000,
	                 income_deductions = '[{"name":"Biaya Administrasi","code":"admin","amount":-3000}]'::jsonb
	               WHERE id = ?`, id).Error
	if err != nil {
		t.Fatalf("give the order its breakdown: %v", err)
	}

	return svc, id
}

// wantSellerMoney asserts the order carries every seller money field — what its selling team and the root team read.
func wantSellerMoney(t *testing.T, who string, o *sellingv1.Order) {
	t.Helper()

	if o.GetGoodsCost() != 15000 || o.GetTotalCost() != 15375 || o.GetPlatformTotal() != testPlatformTotal {
		t.Fatalf("%s: goods_cost %v, total_cost %v, platform_total %v — want 15000, 15375 and %v",
			who, o.GetGoodsCost(), o.GetTotalCost(), o.GetPlatformTotal(), testPlatformTotal)
	}

	b := o.GetIncomeBreakdown()
	if b == nil || b.GetSubTotal() != 24000 || b.GetTotal() != 21000 || len(b.GetDeductions()) != 1 {
		t.Fatalf("%s: income breakdown %v, want sub_total 24000, total 21000 and one deduction", who, b)
	}

	if o.GetWarehouseFee() != 375 {
		t.Fatalf("%s: warehouse_fee %v, want 375", who, o.GetWarehouseFee())
	}

	for _, item := range o.GetItems() {
		if item.GetUnitCost() == 0 || item.Total == nil || item.UnitCostWithMarkup == nil || item.MarkupTotal == nil {
			t.Fatalf("%s: line %s's money %v — want its unit cost, total, unit cost with markup and markup total",
				who, item.GetProductCode(), item)
		}
	}
}

// wantNoSellerMoney asserts the order carries none of the seller's money — and still the warehouse's own fee, the lines
// and their quantities.
func wantNoSellerMoney(t *testing.T, who string, o *sellingv1.Order) {
	t.Helper()

	if o.GetGoodsCost() != 0 || o.GetTotalCost() != 0 || o.GetPlatformTotal() != 0 || o.GetIncomeBreakdown() != nil {
		t.Fatalf("%s: goods_cost %v, total_cost %v, platform_total %v, income breakdown %v — want all of it unset",
			who, o.GetGoodsCost(), o.GetTotalCost(), o.GetPlatformTotal(), o.GetIncomeBreakdown())
	}

	if o.WarehouseFee == nil || o.GetWarehouseFee() != 375 {
		t.Fatalf("%s: warehouse_fee %v, want its own fee 375 kept", who, o.WarehouseFee)
	}

	if o.GetItemQuantity() != 3 {
		t.Fatalf("%s: item_quantity %d, want 3", who, o.GetItemQuantity())
	}

	for _, item := range o.GetItems() {
		if item.GetUnitCost() != 0 || item.Total != nil || item.UnitCostWithMarkup != nil || item.MarkupTotal != nil {
			t.Fatalf("%s: line %s carries the seller's money %v", who, item.GetProductCode(), item)
		}

		if item.GetQuantity() == 0 || item.GetName() == "" || item.GetProductCode() == "" {
			t.Fatalf("%s: line %v lost what the crew picks by", who, item)
		}
	}
}

func detailAs(t *testing.T, svc *selling_v1.Service, teamID, orderID uint64) *sellingv1.Order {
	t.Helper()

	res, err := svc.OrderDetail(context.Background(), connect.NewRequest(&sellingv1.OrderDetailRequest{
		TeamId: teamID, OrderId: orderID,
	}))
	if err != nil {
		t.Fatalf("OrderDetail(team %d, order %d): %v", teamID, orderID, err)
	}

	return res.Msg.GetOrder()
}

func listRowAs(t *testing.T, svc *selling_v1.Service, teamID, orderID uint64) *sellingv1.Order {
	t.Helper()

	for _, row := range orderRows(listOrders(t, svc, teamID, sellingv1.OrderStatus_ORDER_STATUS_UNSPECIFIED)) {
		if row.GetId() == orderID {
			return row
		}
	}

	t.Fatalf("team %d's list has no order %d", teamID, orderID)

	return nil
}

// OrderDetail: the warehouse opens the order it ships with every line and none of the seller's money.
func TestOrderDetail_AWarehouseReadsNoSellerMoney(t *testing.T) {
	db := san_testdb.DB(t)
	svc, id := moneyOrder(t, db)

	wantSellerMoney(t, "the selling team", detailAs(t, svc, 2, id))
	wantSellerMoney(t, "the root team", detailAs(t, svc, san_auth.RootTeamID, id))
	wantNoSellerMoney(t, "the warehouse", detailAs(t, svc, testWarehouse, id))
}

// OrderList: the warehouse's row of the same order carries no seller money; the seller's and root's rows do.
func TestOrderList_AWarehouseReadsNoSellerMoney(t *testing.T) {
	db := san_testdb.DB(t)
	svc, id := moneyOrder(t, db)

	// The list carries no lines — the row's money is the order's.
	seller := listRowAs(t, svc, 2, id)
	if seller.GetGoodsCost() != 15000 || seller.GetPlatformTotal() != testPlatformTotal || seller.GetIncomeBreakdown() == nil {
		t.Fatalf("the seller's row: goods_cost %v, platform_total %v, breakdown %v — want them as the order keeps them",
			seller.GetGoodsCost(), seller.GetPlatformTotal(), seller.GetIncomeBreakdown())
	}

	root := listRowAs(t, svc, san_auth.RootTeamID, id)
	if root.GetTotalCost() != 15375 || root.GetIncomeBreakdown() == nil {
		t.Fatalf("root's row: total_cost %v, breakdown %v — want them as the order keeps them",
			root.GetTotalCost(), root.GetIncomeBreakdown())
	}

	wantNoSellerMoney(t, "the warehouse's row", listRowAs(t, svc, testWarehouse, id))
}

func sortedList(svc *selling_v1.Service, teamID uint64, by sellingv1.OrderRowSort) error {
	_, err := svc.OrderList(context.Background(), connect.NewRequest(&sellingv1.OrderListRequest{
		TeamId: teamID,
		Filter: &sellingv1.OrderListFilter{},
		Sort: &sellingv1.OrderListFilterSort{
			SortType: commonv1.CommonSortType_COMMON_SORT_TYPE_DESC,
			S:        &sellingv1.OrderListFilterSort_Order{Order: by},
		},
		Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))

	return err
}

// A MONEY SORT IS REFUSED TO A WAREHOUSE ("a sort on a money field · refused, InvalidArgument"): a page ranked by the
// seller's total tells that total by its rank. The selling team and root sort as before; the warehouse sorts by id.
func TestOrderList_AWarehouseCannotSortBySellerMoney(t *testing.T) {
	db := san_testdb.DB(t)
	svc, _ := moneyOrder(t, db)

	for _, by := range []sellingv1.OrderRowSort{
		sellingv1.OrderRowSort_ORDER_ROW_SORT_TOTAL,
		sellingv1.OrderRowSort_ORDER_ROW_SORT_PLATFORM_TOTAL,
	} {
		err := sortedList(svc, testWarehouse, by)
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Fatalf("the warehouse sorting by %v = %v, want InvalidArgument", by, err)
		}
		wantRefusal(t, err, "money_sort_for_a_warehouse")

		for _, team := range []uint64{2, san_auth.RootTeamID} {
			err = sortedList(svc, team, by)
			if err != nil {
				t.Fatalf("team %d sorting by %v: %v", team, by, err)
			}
		}
	}

	err := sortedList(svc, testWarehouse, sellingv1.OrderRowSort_ORDER_ROW_SORT_ID)
	if err != nil {
		t.Fatalf("the warehouse sorting by id: %v", err)
	}
}

// OrderStat: the warehouse's header counts its orders and their units, and sums none of the seller's money.
func TestOrderStat_AWarehouseReadsNoSellerMoney(t *testing.T) {
	db := san_testdb.DB(t)
	svc, _ := moneyOrder(t, db)

	for _, team := range []uint64{2, san_auth.RootTeamID} {
		got := orderStat(t, svc, team, 0)
		row := pendingRow(t, got)

		// The sale is the breakdown's sub_total (harga-jual-is-the-subtotal-when-the-order-has-its-deductions).
		if row.GetCount() != 1 || row.GetItemCount() != 3 || row.GetValue() != 24000 || row.GetMpValue() != 24000 ||
			row.GetGoodsCost() != 15000 || row.GetFees() != 375 || row.GetMarginUnknown() != 0 {
			t.Fatalf("team %d's pending row %v — want 1 order, 3 units, value and mp 24000, goods 15000, fees 375", team, row)
		}

		if got.GetPreview().GetOrders_30D() != 1 || got.GetPreview().GetRevenue_30D() != 24000 {
			t.Fatalf("team %d's preview %v — want 1 order and 24000", team, got.GetPreview())
		}
	}

	got := orderStat(t, svc, testWarehouse, 0)
	row := pendingRow(t, got)

	if row.GetCount() != 1 || row.GetItemCount() != 3 {
		t.Fatalf("the warehouse's pending row counts %d orders and %d units, want 1 and 3", row.GetCount(), row.GetItemCount())
	}

	if row.GetValue() != 0 || row.GetMpValue() != 0 || row.GetGoodsCost() != 0 || row.GetFees() != 0 ||
		row.GetMarginUnknown() != 0 {
		t.Fatalf("the warehouse's pending row %v carries the seller's money — want value, mp, goods, fees and "+
			"margin_unknown unset", row)
	}

	if got.GetPreview().GetOrders_30D() != 1 || got.GetPreview().GetRevenue_30D() != 0 {
		t.Fatalf("the warehouse's preview %v — want 1 order and no revenue", got.GetPreview())
	}
}

// columnOf is a header's column in an exported file.
func columnOf(t *testing.T, header []string, name string) int {
	t.Helper()

	for i, h := range header {
		if h == name {
			return i
		}
	}

	t.Fatalf("no %q column in %v", name, header)

	return -1
}

// OrderExport: a warehouse asking for the SELLER's columns gets them with no figure in them — its own fee kept.
func TestOrderExport_AWarehouseAskingForTheSellersViewGetsNoSellerMoney(t *testing.T) {
	db := san_testdb.DB(t)
	_, id := moneyOrder(t, db)

	read := func(teamID uint64) (string, string, string) {
		t.Helper()

		run := export(t, db, &fakeExports{}, &sellingv1.OrderExportRequest{
			TeamId: teamID, Filter: &sellingv1.OrderListFilter{}, View: sellingv1.OrderExportView_ORDER_EXPORT_VIEW_SELLER,
		})
		if len(run.rows) != 2 {
			t.Fatalf("team %d's file holds %d rows, want the header and order %d", teamID, len(run.rows), id)
		}

		header, row := run.rows[0], run.rows[1]
		cell := func(name string) string {
			i := columnOf(t, header, name)
			if i >= len(row) {
				return ""
			}

			return row[i]
		}

		return cell("Goods cost"), cell("Platform total"), cell("Warehouse fee")
	}

	goods, platform, fee := read(2)
	if goods != "15000" || platform != "12000" || fee != "375" {
		t.Fatalf("the seller's file: goods %q, platform %q, fee %q — want 15000, 12000 and 375", goods, platform, fee)
	}

	goods, platform, fee = read(testWarehouse)
	if goods != "" || platform != "" || fee != "375" {
		t.Fatalf("the warehouse's seller-view file: goods %q, platform %q, fee %q — want the money empty, its fee 375",
			goods, platform, fee)
	}
}

// OrderReturnAccept answers the accepting warehouse — and so carries none of the seller's money.
func TestOrderReturnAccept_AnswersTheWarehouseNoSellerMoney(t *testing.T) {
	db := san_testdb.DB(t)
	rec := &recorder{}
	svc := selling_v1.NewService(db, &fakePicker{costs: map[uint64]float64{100: 5000}}, rec.send, &fakeCatalog{},
		&fakeCredit{}, everyoneMayWrite{}, nil, nil, nil, nil, nil)
	shop := insertShop(t, db, mapTeam, "Toko A", "TOKO-A", "shopee")
	configureReturnWarehouse(t, db, mapTeam, testWarehouse)

	orderID, items := returnedOrder(t, svc, orderReq(shop))

	if detail := detailAs(t, svc, mapTeam, orderID); detail.GetGoodsCost() != 15000 || detail.GetPlatformTotal() == 0 {
		t.Fatalf("the seller's order: goods_cost %v, platform_total %v — want 15000 and its figure",
			detail.GetGoodsCost(), detail.GetPlatformTotal())
	}

	got, err := acceptReturn(svc, asUser(31), testWarehouse, orderID, whole(items), nil)
	if err != nil {
		t.Fatalf("OrderReturnAccept: %v", err)
	}

	order := got.GetOrder()
	if order.GetGoodsCost() != 0 || order.GetTotalCost() != 0 || order.GetPlatformTotal() != 0 {
		t.Fatalf("the warehouse's answer: goods_cost %v, total_cost %v, platform_total %v — want none of it",
			order.GetGoodsCost(), order.GetTotalCost(), order.GetPlatformTotal())
	}

	for _, item := range order.GetItems() {
		if item.GetUnitCost() != 0 || item.Total != nil {
			t.Fatalf("the warehouse's answer: line %v carries the seller's money", item)
		}
	}
}
