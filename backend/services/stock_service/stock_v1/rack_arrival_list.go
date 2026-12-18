package stock_v1

import (
	"context"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
)

// RackArrivalList — the restocks whose units of one SKU still lie on the rack, the one put away first on top, each with
// what is left of it there. A unit keeps its restock through a rack move, a break and a find, so it is listed under the
// day it was put away, not the day it reached this rack.
func (s *Service) RackArrivalList(
	ctx context.Context,
	req *connect.Request[stockv1.RackArrivalListRequest],
) (*connect.Response[stockv1.RackArrivalListResponse], error) {
	msg := req.Msg
	db := s.db.WithContext(ctx)

	rack, err := rackOfWarehouse(db, msg.GetWarehouseId(), msg.GetRackId())
	if err != nil {
		return nil, err
	}

	from := `
		FROM (
			SELECT s.tx_id, s.count AS good, 0 AS broken FROM stock_sku_slots s
			WHERE s.rack_id = ? AND s.sku_id = ? AND s.count > 0
			UNION ALL
			SELECT s.tx_id, 0, s.count FROM stock_sku_broken_slots s
			WHERE s.rack_id = ? AND s.sku_id = ? AND s.count > 0
		) u`
	args := []any{rack.ID, msg.GetSkuId(), rack.ID, msg.GetSkuId()}

	var total uint64

	err = db.Raw("SELECT COUNT(DISTINCT u.tx_id)"+from, args...).Scan(&total).Error
	if err != nil {
		return nil, dbError(err)
	}

	page := max(msg.GetPage().GetPage(), 1)
	limit := max(msg.GetPage().GetLimit(), 1)

	rows := []struct {
		TxID         uint64
		Receipt      string
		PlacedAt     time.Time
		Good, Broken int64
	}{}

	err = db.Raw(`
		SELECT u.tx_id, t.receipt, l.created_at AS placed_at, SUM(u.good)::bigint AS good, SUM(u.broken)::bigint AS broken`+from+`
		JOIN stock_transactions t ON t.id = u.tx_id
		JOIN stock_transaction_status_logs l ON l.tx_id = u.tx_id AND l.status = 'approved'
		GROUP BY u.tx_id, t.receipt, l.created_at
		ORDER BY l.created_at, u.tx_id
		LIMIT ? OFFSET ?`, append(args, limit, uint64(page-1)*uint64(limit))...,
	).Scan(&rows).Error
	if err != nil {
		return nil, dbError(err)
	}

	out := make([]*stockv1.RackArrival, 0, len(rows))
	for _, r := range rows {
		out = append(out, &stockv1.RackArrival{
			TxId: r.TxID, Receipt: r.Receipt, PlacedAt: timestamppb.New(r.PlacedAt), Good: r.Good, Broken: r.Broken,
		})
	}

	return connect.NewResponse(&stockv1.RackArrivalListResponse{
		Rows: out,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page,
			TotalPage:   uint32((total + uint64(limit) - 1) / uint64(limit)),
			TotalItems:  total,
		},
	}), nil
}
