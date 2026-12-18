package stock_v1

import (
	"context"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
)

// RackStockList — what one rack holds, or the racks holding one SKU (the contract asks for at least one of the two): the
// slots' remaining units, good and broken apart, named by product_service — and searched there, with `q` — and ordered by
// product, then rack. Another warehouse's rack reads as empty.
func (s *Service) RackStockList(
	ctx context.Context,
	req *connect.Request[stockv1.RackStockListRequest],
) (*connect.Response[stockv1.RackStockListResponse], error) {
	msg := req.Msg

	type held struct {
		RackID       uint64
		RackName     string
		SkuID        uint64
		Good, Broken int64
		OldestAt     *time.Time
	}

	where, args := "s.count > 0", []any{}

	if msg.GetRackId() != 0 {
		where, args = where+" AND s.rack_id = ?", append(args, msg.GetRackId())
	}

	if msg.GetSkuId() != 0 {
		where, args = where+" AND s.sku_id = ?", append(args, msg.GetSkuId())
	}

	rows := []held{}

	// shortcut: the whole answer is read and the page is cut below, because its order is product_service's names — one
	// rack's SKUs or one SKU's racks, so hundreds; page in SQL if a rack ever holds tens of thousands of SKUs.
	err := s.db.WithContext(ctx).Raw(`
		SELECT r.id AS rack_id, r.name AS rack_name, u.sku_id, SUM(u.good)::bigint AS good, SUM(u.broken)::bigint AS broken,
		       MIN(l.created_at) AS oldest_at
		FROM (
			SELECT s.rack_id, s.sku_id, s.tx_id, s.count AS good, 0 AS broken FROM stock_sku_slots s WHERE `+where+`
			UNION ALL
			SELECT s.rack_id, s.sku_id, s.tx_id, 0, s.count FROM stock_sku_broken_slots s WHERE `+where+`
		) u JOIN stock_racks r ON r.id = u.rack_id
		LEFT JOIN stock_transaction_status_logs l ON l.tx_id = u.tx_id AND l.status = 'approved'
		WHERE r.warehouse_id = ?
		GROUP BY r.id, u.sku_id
		ORDER BY lower(r.name), r.id`,
		append(append(append([]any{}, args...), args...), msg.GetWarehouseId())...,
	).Scan(&rows).Error
	if err != nil {
		return nil, dbError(err)
	}

	bySku := map[uint64][]held{}
	ids := []uint64{}

	for _, r := range rows {
		if bySku[r.SkuID] == nil {
			ids = append(ids, r.SkuID)
		}

		bySku[r.SkuID] = append(bySku[r.SkuID], r)
	}

	products, _, err := s.products.SearchAmong(ctx, ids, msg.GetQ(), 0, len(ids))
	if err != nil {
		return nil, err
	}

	all := make([]*stockv1.RackStock, 0, len(rows))

	for _, p := range products {
		for _, r := range bySku[p.ID] {
			row := &stockv1.RackStock{
				RackId:      r.RackID,
				RackName:    r.RackName,
				SkuId:       p.ID,
				TeamId:      p.TeamID,
				ProductCode: p.ProductCode,
				Name:        p.Name,
				Good:        r.Good,
				Broken:      r.Broken,
			}

			if r.OldestAt != nil {
				row.OldestAt = timestamppb.New(*r.OldestAt)
			}

			all = append(all, row)
		}
	}

	page := max(msg.GetPage().GetPage(), 1)
	limit := max(msg.GetPage().GetLimit(), 1)
	total := uint64(len(all))
	from := min(uint64(page-1)*uint64(limit), total)

	return connect.NewResponse(&stockv1.RackStockListResponse{
		Rows: all[from:min(from+uint64(limit), total)],
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page,
			TotalPage:   uint32((total + uint64(limit) - 1) / uint64(limit)),
			TotalItems:  total,
		},
	}), nil
}
