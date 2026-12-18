package stock_v1_test

import (
	"context"
	"fmt"
	"slices"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

func history(svc *stock_v1.Service, wh, rack uint64, group stockv1.RackHistoryGroup, page, limit uint32) (*stockv1.RackHistoryListResponse, error) {
	resp, err := svc.RackHistoryList(context.Background(), connect.NewRequest(&stockv1.RackHistoryListRequest{
		WarehouseId: wh, RackId: rack, Group: group, Page: &commonv1.CommonPagination{Page: page, Limit: limit},
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

// lines says each row as "KIND product good/broken other-rack receipt note".
func lines(resp *stockv1.RackHistoryListResponse) []string {
	out := []string{}

	for _, r := range resp.GetRows() {
		kind := r.GetKind().String()[len("RACK_HISTORY_KIND_"):]
		out = append(out, fmt.Sprintf("%s %s %+d/%+d %s|%s|%s", kind, r.GetName(), r.GetGood(), r.GetBroken(), r.GetOtherRackName(), r.GetReceipt(), r.GetNotes()))
	}

	return out
}

// Every write in a test shares one transaction, and so one NOW(): spread them, each event an hour after the one before.
func spread(t *testing.T, db *gorm.DB, table string, where string, args ...any) func(hour int) {
	return func(hour int) {
		t.Helper()

		err := db.Exec(fmt.Sprintf("UPDATE %s SET created_at = TIMESTAMPTZ '2026-12-01 00:00+00' + %d * INTERVAL '1 hour' WHERE %s", table, hour, where), args...).Error
		if err != nil {
			t.Fatal(err)
		}
	}
}

func TestRackHistoryList(t *testing.T) {
	svc, db := setup(t)
	a, b, c := mustRack(t, svc, warehouse, "A-01"), mustRack(t, svc, warehouse, "B-02"), mustRack(t, svc, warehouse, "C-03")
	torn, gone := "sobek", "tidak ada saat dicek"

	tx := placed(t, svc, "R-1", func(i, j uint64) []*stockv1.Placement {
		// Two slots of one SKU on one rack are ONE put-away of it; the lost unit reached no rack.
		return []*stockv1.Placement{slot(i, 4, a), slot(i, 3, a), broken(i, 2, a), lost(i, 1), slot(j, 5, a)}
	})
	spread(t, db, "stock_transaction_status_logs", "tx_id = ?", tx)(1)

	at := func(hour int, id uint64) { spread(t, db, "stock_slot_moves", "id = ?", id)(hour) }
	adj := func(hour int, id uint64) { spread(t, db, "stock_adjustments", "id = ?", id)(hour) }

	// Good units broken on A-01 and brought to B-02, with a note.
	resp, err := svc.StockAdjust(as(staff), connect.NewRequest(&stockv1.StockAdjustRequest{
		WarehouseId: warehouse, Type: isBroken, RackId: a, BrokenRackId: b,
		Items: []*stockv1.StockAdjustItem{{SkuId: 701, Count: 5, Notes: &torn}},
	}))
	if err != nil {
		t.Fatal(err)
	}

	adj(2, resp.Msg.GetAdjustmentId())
	adj(3, mustAdjust(t, svc, isBroken, a, units(702, 1)))
	adj(4, mustAdjust(t, svc, isLost, a, &stockv1.StockAdjustItem{SkuId: 702, Count: 2, Notes: &gone}))
	adj(5, mustAdjust(t, svc, isFound, b, units(702, 1)))
	// Moved out of A-01 with one of each, then some of it back.
	at(6, mustMove(t, svc, a, b, &stockv1.RackMoveItem{SkuId: 701, Good: 2, Broken: 2}))
	at(7, mustMove(t, svc, b, a, &stockv1.RackMoveItem{SkuId: 701, Good: 1}))
	// The units broken on A-01 move on from B-02: C-03 got them by the move only.
	at(8, mustMove(t, svc, b, c, &stockv1.RackMoveItem{SkuId: 701, Broken: 7}))

	const (
		every      = stockv1.RackHistoryGroup_RACK_HISTORY_GROUP_UNSPECIFIED
		placements = stockv1.RackHistoryGroup_RACK_HISTORY_GROUP_PLACEMENT
		moves      = stockv1.RackHistoryGroup_RACK_HISTORY_GROUP_MOVE
		adjusts    = stockv1.RackHistoryGroup_RACK_HISTORY_GROUP_ADJUSTMENT
	)

	onA := []string{
		"MOVED_IN P701 +1/+0 B-02||",
		"MOVED_OUT P701 -2/-2 B-02||",
		"LOST P702 -2/+0 ||tidak ada saat dicek",
		"BROKEN P702 -1/+1 ||",
		"BROKEN P701 -5/+0 B-02||sobek",
		"PLACED P701 +7/+2 |R-1|",
		"PLACED P702 +5/+0 |R-1|",
	}

	cases := map[string]struct {
		rack        uint64
		group       stockv1.RackHistoryGroup
		page, limit uint32
		want        []string
		total       uint64
	}{
		"everything, newest first": {a, every, 1, 50, onA, 7},
		"the second page":          {a, every, 2, 3, onA[3:6], 7},
		"past the last page":       {a, every, 9, 50, []string{}, 7},
		"put-aways":                {a, placements, 1, 50, onA[5:], 2},
		"moves":                    {a, moves, 1, 50, onA[:2], 2},
		"adjustments":              {a, adjusts, 1, 50, onA[2:5], 3},
		"the other rack": {b, every, 1, 50, []string{
			"MOVED_OUT P701 +0/-7 C-03||",
			"MOVED_OUT P701 -1/+0 A-01||",
			"MOVED_IN P701 +2/+2 A-01||",
			"FOUND P702 +1/+0 ||",
			"BROKEN P701 +0/+5 A-01||sobek",
		}, 5},
		"a moved broken unit is not brought twice": {c, every, 1, 50, []string{"MOVED_IN P701 +0/+7 B-02||"}, 1},
	}

	for name, k := range cases {
		t.Run(name, func(t *testing.T) {
			got, err := history(svc, warehouse, k.rack, k.group, k.page, k.limit)
			if err != nil {
				t.Fatal(err)
			}

			if !slices.Equal(lines(got), k.want) || got.GetPageInfo().GetTotalItems() != k.total {
				t.Fatalf("got %q (%d), want %q (%d)", lines(got), got.GetPageInfo().GetTotalItems(), k.want, k.total)
			}
		})
	}

	// What a history adds up to is what the rack holds.
	for _, rack := range []uint64{a, b, c} {
		got, err := history(svc, warehouse, rack, every, 1, 50)
		if err != nil {
			t.Fatal(err)
		}

		var good, bad int64
		for _, r := range got.GetRows() {
			good, bad = good+r.GetGood(), bad+r.GetBroken()

			if r.GetCreatedBy() != staff || r.GetTeamId() != seller || r.GetProductCode() == "" || (r.GetTxId() == tx) != (r.GetReceipt() == "R-1") {
				t.Fatalf("row: %+v", r)
			}
		}

		held, err := rackDetail(svc, warehouse, rack)
		if err != nil || int64(held.GetGood()) != good || int64(held.GetBroken()) != bad {
			t.Fatalf("rack %d holds %d/%d, its history says %d/%d (%v)", rack, held.GetGood(), held.GetBroken(), good, bad, err)
		}
	}

	if _, err := history(svc, otherWh, a, every, 1, 50); codeOf(t, err) != connect.CodeNotFound {
		t.Fatalf("another warehouse's rack: %v", err)
	}
}
