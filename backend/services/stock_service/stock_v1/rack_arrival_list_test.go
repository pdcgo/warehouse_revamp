package stock_v1_test

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

func TestRackArrivalList(t *testing.T) {
	svc, db := setup(t)
	a, b := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02")
	onA := func(i, j uint64) []*stockv1.Placement {
		return []*stockv1.Placement{slot(i, 8, a), broken(i, 2, a), slot(j, 5, a)}
	}
	second, first := placed(t, svc, "R-2", onA), placed(t, svc, "R-1", onA)
	oct := time.Date(2026, 10, 1, 8, 0, 0, 0, time.UTC)

	// R-1 was put away in October, so its slots are the oldest.
	for _, q := range []any{&m.SkuSlot{}, &m.TransactionStatusLog{}} {
		if err := db.Model(q).Where("tx_id = ?", first).Update("created_at", oct).Error; err != nil {
			t.Fatal(err)
		}
	}

	// 5 of October's leave for B-02, another breaks and stays.
	mustMove(t, svc, a, b, &stockv1.RackMoveItem{SkuId: 701, Good: 5})
	mustAdjust(t, svc, isBroken, a, units(701, 1))

	list := func(wh, rack uint64, page uint32, limit uint32) (*stockv1.RackArrivalListResponse, error) {
		resp, err := svc.RackArrivalList(context.Background(), connect.NewRequest(&stockv1.RackArrivalListRequest{
			WarehouseId: wh, RackId: rack, SkuId: 701, Page: &commonv1.CommonPagination{Page: page, Limit: limit},
		}))
		if err != nil {
			return nil, err
		}

		return resp.Msg, nil
	}

	cases := map[string]struct {
		rack        uint64
		page, limit uint32
		want        []string
		total       uint64
	}{
		"oldest first":    {a, 1, 50, []string{"R-1 2/3", "R-2 8/2"}, 2},
		"the second page": {a, 2, 1, []string{"R-2 8/2"}, 2},
		// The moved units keep October's day, not the day of the move.
		"a moved unit": {b, 1, 50, []string{"R-1 5/0"}, 1},
	}

	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			resp, err := list(warehouse, c.rack, c.page, c.limit)
			if err != nil {
				t.Fatal(err)
			}

			got := []string{}

			for _, r := range resp.GetRows() {
				got = append(got, fmt.Sprintf("%s %d/%d", r.GetReceipt(), r.GetGood(), r.GetBroken()))

				if (r.GetTxId() == first) != r.GetPlacedAt().AsTime().Equal(oct) || (r.GetTxId() != first && r.GetTxId() != second) {
					t.Fatalf("placed at: %+v", r)
				}
			}

			if !slices.Equal(got, c.want) || resp.GetPageInfo().GetTotalItems() != c.total {
				t.Fatalf("got %v (%d), want %v (%d)", got, resp.GetPageInfo().GetTotalItems(), c.want, c.total)
			}
		})
	}

	if _, err := list(otherWh, a, 1, 50); codeOf(t, err) != connect.CodeNotFound {
		t.Fatalf("another warehouse's rack: %v", err)
	}

	// The rack's contents carry the same day: the oldest of the units on it.
	rows := rackStock(t, svc, &stockv1.RackStockListRequest{
		WarehouseId: warehouse, SkuId: 701, Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
	}).GetRows()
	if len(rows) != 2 || !rows[0].GetOldestAt().AsTime().Equal(oct) || !rows[1].GetOldestAt().AsTime().Equal(oct) {
		t.Fatalf("oldest: %+v", rows)
	}
}
