package stock_v1

import (
	"context"
	"strings"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// The parts of a rack's history, each one row per SKU per event. `kind` is the contract's RackHistoryKind.
const (
	// A put-away, rebuilt: a slot's count only ever falls, so what moves and adjustments took off it is added back, and
	// the slots they made are left out. An order's take must be added back here too once it exists.
	rackPlacedSQL = `
		SELECT 1 AS kind, l.created_at, l.created_by, p.tx_id AS ref_id, p.sku_id, p.good, p.broken, 0 AS other_rack_id, p.notes
		FROM (
			SELECT u.tx_id, u.sku_id, SUM(u.good)::bigint AS good, SUM(u.broken)::bigint AS broken,
			       string_agg(DISTINCT u.notes, ', ') AS notes
			FROM (
				SELECT s.tx_id, s.sku_id, s.count + ` + movedOffSQL + ` + ` + adjustedOffSQL + ` AS good, 0 AS broken, NULL AS notes
				FROM stock_sku_slots s
				WHERE s.rack_id = ? AND ` + notMadeByMoveSQL + ` AND ` + notFoundAgainSQL + `
				UNION ALL
				SELECT s.tx_id, s.sku_id, 0, s.count + ` + movedOffSQL + `, s.notes
				FROM stock_sku_broken_slots s
				WHERE s.rack_id = ? AND s.adjustment_id IS NULL AND ` + notMadeByMoveSQL + `
			) u
			GROUP BY u.tx_id, u.sku_id
		) p JOIN stock_transaction_status_logs l ON l.tx_id = p.tx_id AND l.status = 'approved'`

	rackMovedSQL = `
		SELECT CASE WHEN v.to_rack_id = ? THEN 2 ELSE 3 END, v.created_at, v.created_by, v.id, i.sku_id,
		       SUM(CASE WHEN i.kind = 'good' THEN i.count ELSE 0 END * CASE WHEN v.to_rack_id = ? THEN 1 ELSE -1 END)::bigint,
		       SUM(CASE WHEN i.kind = 'broken' THEN i.count ELSE 0 END * CASE WHEN v.to_rack_id = ? THEN 1 ELSE -1 END)::bigint,
		       CASE WHEN v.to_rack_id = ? THEN v.from_rack_id ELSE v.to_rack_id END, NULL
		FROM stock_slot_moves v JOIN stock_slot_move_items i ON i.move_id = v.id
		WHERE v.from_rack_id = ? OR v.to_rack_id = ?
		GROUP BY v.id, i.sku_id`

	// Recorded on this rack; broken units may have been put on another one.
	rackAdjustedSQL = `
		SELECT CASE a.type WHEN 'broken' THEN 4 WHEN 'lost' THEN 5 ELSE 6 END, a.created_at, a.created_by, a.id, i.sku_id,
		       SUM(CASE a.type WHEN 'found' THEN i.count ELSE -i.count END)::bigint,
		       SUM(CASE WHEN b.rack_id = a.rack_id THEN i.count ELSE 0 END)::bigint,
		       COALESCE(MAX(NULLIF(b.rack_id, a.rack_id)), 0), COALESCE(MAX(b.notes), MAX(l.notes))
		FROM stock_adjustments a JOIN stock_adjustment_items i ON i.adjustment_id = a.id
		LEFT JOIN stock_sku_broken_slots b ON a.type = 'broken' AND b.id = i.to_slot_id
		LEFT JOIN stock_sku_lost_slots l ON a.type = 'lost' AND l.id = i.to_slot_id
		WHERE a.rack_id = ?
		GROUP BY a.id, i.sku_id`

	// Broken units brought here by an adjustment recorded on another rack.
	rackBroughtSQL = `
		SELECT 4, a.created_at, a.created_by, a.id, s.sku_id, 0, SUM(i.count)::bigint, a.rack_id, MAX(s.notes)
		FROM stock_sku_broken_slots s
		JOIN stock_adjustments a ON a.id = s.adjustment_id AND a.rack_id <> s.rack_id
		JOIN stock_adjustment_items i ON i.adjustment_id = a.id AND i.to_slot_id = s.id
		WHERE s.rack_id = ? AND ` + notMadeByMoveSQL + `
		GROUP BY a.id, s.sku_id`
)

// RackHistoryList — what changed one rack's units, newest first: one row per SKU per put-away, move or adjustment, with
// the units it added or took, signed. Nothing is stored for it; it is read off the slots, the moves and the adjustments.
// Goods lost on the way in never reached a rack, so they are on none's history.
func (s *Service) RackHistoryList(
	ctx context.Context,
	req *connect.Request[stockv1.RackHistoryListRequest],
) (*connect.Response[stockv1.RackHistoryListResponse], error) {
	msg := req.Msg
	db := s.db.WithContext(ctx)

	rack, err := rackOfWarehouse(db, msg.GetWarehouseId(), msg.GetRackId())
	if err != nil {
		return nil, err
	}

	parts, args := []string{}, []any{}
	add := func(group stockv1.RackHistoryGroup, sql string, values ...any) {
		if msg.GetGroup() == group || msg.GetGroup() == stockv1.RackHistoryGroup_RACK_HISTORY_GROUP_UNSPECIFIED {
			parts, args = append(parts, sql), append(args, values...)
		}
	}

	add(stockv1.RackHistoryGroup_RACK_HISTORY_GROUP_PLACEMENT, rackPlacedSQL,
		m.SlotKindGood, rack.ID, m.SlotKindGood, m.SlotKindBroken, rack.ID, m.SlotKindBroken)
	add(stockv1.RackHistoryGroup_RACK_HISTORY_GROUP_MOVE, rackMovedSQL, rack.ID, rack.ID, rack.ID, rack.ID, rack.ID, rack.ID)
	add(stockv1.RackHistoryGroup_RACK_HISTORY_GROUP_ADJUSTMENT, rackAdjustedSQL, rack.ID)
	add(stockv1.RackHistoryGroup_RACK_HISTORY_GROUP_ADJUSTMENT, rackBroughtSQL, rack.ID, m.SlotKindBroken)

	// Each part alone names its columns only when it comes first, so the names are given here.
	events := "(" + strings.Join(parts, " UNION ALL ") +
		") e (kind, created_at, created_by, ref_id, sku_id, good, broken, other_rack_id, notes)"

	page := max(msg.GetPage().GetPage(), 1)
	limit := max(msg.GetPage().GetLimit(), 1)

	rows := []struct {
		Kind          int32
		CreatedAt     time.Time
		CreatedBy     uint64
		RefID         uint64
		SkuID         uint64
		Good, Broken  int64
		OtherRackID   uint64
		Notes         string
		Receipt       string
		OtherRackName string
		Total         uint64
	}{}

	err = db.Raw(`
		SELECT e.kind, e.created_at, e.created_by, e.ref_id, e.sku_id, e.good, e.broken, e.other_rack_id,
		       COALESCE(e.notes, '') AS notes, COALESCE(t.receipt, '') AS receipt, COALESCE(r.name, '') AS other_rack_name,
		       COUNT(*) OVER () AS total
		FROM `+events+`
		LEFT JOIN stock_transactions t ON e.kind = 1 AND t.id = e.ref_id
		LEFT JOIN stock_racks r ON r.id = e.other_rack_id
		ORDER BY e.created_at DESC, e.kind DESC, e.ref_id DESC, e.sku_id
		LIMIT ? OFFSET ?`, append(args, limit, uint64(page-1)*uint64(limit))...,
	).Scan(&rows).Error
	if err != nil {
		return nil, dbError(err)
	}

	var total uint64

	// The count rides on the rows, so the events are put together once. Only a page past the last one has no row to say it.
	if len(rows) > 0 {
		total = rows[0].Total
	} else if page > 1 {
		err = db.Raw("SELECT COUNT(*) FROM "+events, args...).Scan(&total).Error
		if err != nil {
			return nil, dbError(err)
		}
	}

	ids := []uint64{}
	products := map[uint64]ProductMatch{}

	for _, r := range rows {
		if _, seen := products[r.SkuID]; !seen {
			products[r.SkuID] = ProductMatch{}
			ids = append(ids, r.SkuID)
		}
	}

	found, _, err := s.products.SearchAmong(ctx, ids, "", 0, len(ids))
	if err != nil {
		return nil, err
	}

	for _, p := range found {
		products[p.ID] = p
	}

	out := make([]*stockv1.RackHistory, 0, len(rows))

	for _, r := range rows {
		p := products[r.SkuID]
		row := &stockv1.RackHistory{
			Kind: stockv1.RackHistoryKind(r.Kind), SkuId: r.SkuID, TeamId: p.TeamID, ProductCode: p.ProductCode, Name: p.Name,
			Good: r.Good, Broken: r.Broken, CreatedBy: r.CreatedBy, CreatedAt: timestamppb.New(r.CreatedAt),
			Receipt: r.Receipt, OtherRackId: r.OtherRackID, OtherRackName: r.OtherRackName, Notes: r.Notes,
		}

		if row.Kind == stockv1.RackHistoryKind_RACK_HISTORY_KIND_PLACED {
			row.TxId = r.RefID
		}

		out = append(out, row)
	}

	return connect.NewResponse(&stockv1.RackHistoryListResponse{
		Rows: out,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page,
			TotalPage:   uint32((total + uint64(limit) - 1) / uint64(limit)),
			TotalItems:  total,
		},
	}), nil
}
