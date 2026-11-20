package stock_v1_test

import (
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

func listRestocks(t *testing.T, svc *stock_v1.Service, team uint64, filter *stockv1.RestockListFilter) []*stockv1.Restock {
	t.Helper()

	resp, err := svc.RestockList(as(staff), connect.NewRequest(&stockv1.RestockListRequest{
		TeamId: team, Filter: filter, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
	}))
	if err != nil {
		t.Fatal(err)
	}

	return resp.Msg.GetItems()
}

func idsOf(rows []*stockv1.Restock) []uint64 {
	out := []uint64{}
	for _, r := range rows {
		out = append(out, r.GetId())
	}

	return out
}

func TestRestockList(t *testing.T) {
	svc, _ := setup(t)

	first := mustRestock(t, svc, "R-1")
	second := mustRestock(t, svc, "R-2")
	mustArrive(t, svc, second)

	t.Run("the selling team sees its own, the warehouse the ones coming to it, newest first", func(t *testing.T) {
		for _, team := range []uint64{seller, warehouse} {
			if ids := idsOf(listRestocks(t, svc, team, nil)); !slices.Equal(ids, []uint64{second, first}) {
				t.Fatalf("team %d: %v", team, ids)
			}
		}
	})

	t.Run("anyone else sees none", func(t *testing.T) {
		for _, team := range []uint64{otherSeller, otherWh} {
			if rows := listRestocks(t, svc, team, nil); len(rows) != 0 {
				t.Fatalf("team %d: %v", team, idsOf(rows))
			}
		}
	})

	t.Run("a row carries its totals, its products and the date of each step", func(t *testing.T) {
		row := listRestocks(t, svc, seller, nil)[0]
		if row.GetUnitCount() != 15 || row.GetLineCount() != 2 || row.GetItemsTotal() != 152000 {
			t.Fatalf("totals: %+v", row)
		}

		if !slices.Equal(row.GetSkuIds(), []uint64{701, 702}) || !slices.Equal(row.GetSupplierIds(), []uint64{31, 32}) {
			t.Fatalf("ids: %v %v", row.GetSkuIds(), row.GetSupplierIds())
		}

		if row.GetArrivedAt() == nil || row.GetApprovedAt() != nil || row.GetStatus() != stockv1.RestockStatus_RESTOCK_STATUS_ARRIVED {
			t.Fatalf("steps: %+v", row)
		}
	})

	t.Run("the status filter reads the last status", func(t *testing.T) {
		ids := idsOf(listRestocks(t, svc, warehouse, &stockv1.RestockListFilter{
			Statuses: []stockv1.RestockStatus{stockv1.RestockStatus_RESTOCK_STATUS_ONGOING},
		}))
		if !slices.Equal(ids, []uint64{first}) {
			t.Fatalf("got %v", ids)
		}
	})

	t.Run("search matches the receipt, case-blind; from_team narrows", func(t *testing.T) {
		if ids := idsOf(listRestocks(t, svc, warehouse, &stockv1.RestockListFilter{Q: "r-1"})); !slices.Equal(ids, []uint64{first}) {
			t.Fatalf("q: %v", ids)
		}

		if rows := listRestocks(t, svc, warehouse, &stockv1.RestockListFilter{FromTeamId: otherSeller}); len(rows) != 0 {
			t.Fatalf("from: %v", idsOf(rows))
		}
	})

	t.Run("each filter narrows; a line filter matches any line; the sort flips", func(t *testing.T) {
		req := restockReq("R-3")
		req.ShippingId = 2
		store := uint64(52)
		req.Items = []*stockv1.RestockCreateItem{{SkuId: 702, SupplierId: 32, Count: 1, Total: 5000, SupplierChannelId: &store}}

		resp, err := svc.RestockCreate(as(staff), connect.NewRequest(req))
		if err != nil {
			t.Fatal(err)
		}

		third := resp.Msg.GetTxId()
		now := time.Now().Unix()

		cases := []struct {
			name   string
			filter *stockv1.RestockListFilter
			want   []uint64
		}{
			{"warehouse", &stockv1.RestockListFilter{WarehouseId: warehouse}, []uint64{third, second, first}},
			{"other warehouse", &stockv1.RestockListFilter{WarehouseId: otherWh}, []uint64{}},
			{"sku on one line of two", &stockv1.RestockListFilter{SkuId: 701}, []uint64{second, first}},
			{"sku on every restock", &stockv1.RestockListFilter{SkuId: 702}, []uint64{third, second, first}},
			{"supplier", &stockv1.RestockListFilter{SupplierId: 31}, []uint64{second, first}},
			{"store", &stockv1.RestockListFilter{SupplierChannelId: 52}, []uint64{third}},
			{"paid from", &stockv1.RestockListFilter{PaymentId: 2}, []uint64{}},
			{"raised by", &stockv1.RestockListFilter{CreatedBy: staff}, []uint64{third}},
			{"courier", &stockv1.RestockListFilter{ShippingId: 2}, []uint64{third}},
			{"created window holds now", &stockv1.RestockListFilter{FromUnix: now - 3600, ToUnix: now + 3600}, []uint64{third, second, first}},
			{"created window in the future", &stockv1.RestockListFilter{FromUnix: now + 3600}, []uint64{}},
			{"created window in the past", &stockv1.RestockListFilter{ToUnix: now - 3600}, []uint64{}},
			{"oldest first", &stockv1.RestockListFilter{SortType: commonv1.CommonSortType_COMMON_SORT_TYPE_ASC}, []uint64{first, second, third}},
		}
		for _, c := range cases {
			if ids := idsOf(listRestocks(t, svc, seller, c.filter)); !slices.Equal(ids, c.want) {
				t.Fatalf("%s: got %v, want %v", c.name, ids, c.want)
			}
		}

		// A date type reads when the restock ENTERED that step: second arrived, third is cancelled now, none approved.
		_, err = svc.RestockCancel(as(cs), connect.NewRequest(&stockv1.RestockCancelRequest{TeamId: seller, TxId: third}))
		if err != nil {
			t.Fatal(err)
		}

		holdsNow := func(dt stockv1.RestockDateType) *stockv1.RestockListFilter {
			return &stockv1.RestockListFilter{DateType: dt, FromUnix: now - 3600, ToUnix: now + 3600}
		}
		dated := []struct {
			name   string
			filter *stockv1.RestockListFilter
			want   []uint64
		}{
			{"arrived now", holdsNow(stockv1.RestockDateType_RESTOCK_DATE_TYPE_ARRIVED), []uint64{second}},
			{"cancelled now", holdsNow(stockv1.RestockDateType_RESTOCK_DATE_TYPE_CANCELLED), []uint64{third}},
			{"approved now: none reached it", holdsNow(stockv1.RestockDateType_RESTOCK_DATE_TYPE_APPROVED), []uint64{}},
			{"created now", holdsNow(stockv1.RestockDateType_RESTOCK_DATE_TYPE_CREATED), []uint64{third, second, first}},
			{
				"arrived in the past",
				&stockv1.RestockListFilter{DateType: stockv1.RestockDateType_RESTOCK_DATE_TYPE_ARRIVED, ToUnix: now - 3600},
				[]uint64{},
			},
			{
				"a date type with no window narrows nothing",
				&stockv1.RestockListFilter{DateType: stockv1.RestockDateType_RESTOCK_DATE_TYPE_APPROVED},
				[]uint64{third, second, first},
			},
		}
		for _, c := range dated {
			if ids := idsOf(listRestocks(t, svc, seller, c.filter)); !slices.Equal(ids, c.want) {
				t.Fatalf("%s: got %v, want %v", c.name, ids, c.want)
			}
		}
	})
}
