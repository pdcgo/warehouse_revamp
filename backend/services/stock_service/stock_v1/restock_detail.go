package stock_v1

import (
	"context"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RestockDetail — one restock, for the selling team that raised it or the warehouse it is going to: its lines (with
// the unit costs frozen at placement, once approved), every step and who took it, and where each unit was placed.
// Any other team reads NotFound — a restock it has no part in does not exist for it.
func (s *Service) RestockDetail(
	ctx context.Context,
	req *connect.Request[stockv1.RestockDetailRequest],
) (*connect.Response[stockv1.RestockDetailResponse], error) {
	msg := req.Msg
	db := s.db.WithContext(ctx)

	heads := []restockHead{}

	err := db.Model(&m.Transaction{}).
		Select(selectHead).
		Where("stock_transactions.id = ? AND stock_transactions.type = ?", msg.GetTxId(), m.TypeRestock).
		Where("(stock_transactions.team_id = ? OR stock_transactions.warehouse_id = ?)", msg.GetTeamId(), msg.GetTeamId()).
		Scan(&heads).Error
	if err != nil {
		return nil, dbError(err)
	}

	if len(heads) == 0 {
		return nil, errRestockMissing
	}

	rows, err := restocksOut(db, heads)
	if err != nil {
		return nil, err
	}

	lines := []m.TransactionItem{}

	err = db.Where("tx_id = ?", msg.GetTxId()).Order("id").Find(&lines).Error
	if err != nil {
		return nil, dbError(err)
	}

	logs := []m.TransactionStatusLog{}

	err = db.Where("tx_id = ?", msg.GetTxId()).Order("id").Find(&logs).Error
	if err != nil {
		return nil, dbError(err)
	}

	placements, costs, err := placedLines(db, msg.GetTxId())
	if err != nil {
		return nil, err
	}

	resp := &stockv1.RestockDetailResponse{
		Restock:    rows[0],
		Items:      make([]*stockv1.RestockItem, 0, len(lines)),
		Logs:       make([]*stockv1.RestockStatusLog, 0, len(logs)),
		Placements: placements,
	}

	for _, l := range lines {
		item := &stockv1.RestockItem{
			Id:                l.ID,
			SkuId:             l.SkuID,
			SupplierId:        l.SupplierID,
			SupplierChannelId: l.SupplierChannelID,
			Count:             l.Count,
			Total:             l.Total,
		}

		if c, ok := costs[l.ID]; ok {
			item.UnitPrice = &c.UnitPrice
			item.UnitShippingCost = &c.UnitShippingCost
			item.UnitAdditionalShippingCost = &c.UnitAdditionalShippingCost
		}

		resp.Items = append(resp.Items, item)
	}

	for _, l := range logs {
		resp.Logs = append(resp.Logs, &stockv1.RestockStatusLog{
			Status:    statusToProto[l.Status],
			CreatedBy: l.CreatedBy,
			CreatedAt: timestamppb.New(l.CreatedAt),
		})
	}

	return connect.NewResponse(resp), nil
}

// What rack moves did to slot `s`, each asking for the slot's kind: the units they took off it, and whether one made it.
// Then what adjustments did to a good slot: the units broken or lost off it, and whether found goods made it.
const (
	movedOffSQL = `COALESCE((
				SELECT SUM(i.count)::bigint FROM stock_slot_move_items i WHERE i.kind = ? AND i.from_slot_id = s.id
			), 0)`
	notMadeByMoveSQL = `NOT EXISTS (
				SELECT 1 FROM stock_slot_move_items i WHERE i.kind = ? AND i.to_slot_id = s.id
			)`
	adjustedOffSQL = `COALESCE((
				SELECT SUM(i.count)::bigint FROM stock_adjustment_items i JOIN stock_adjustments a ON a.id = i.adjustment_id
				WHERE i.from_slot_id = s.id AND a.type <> 'found'
			), 0)`
	notFoundAgainSQL = `NOT EXISTS (
				SELECT 1 FROM stock_adjustment_items i JOIN stock_adjustments a ON a.id = i.adjustment_id
				WHERE i.to_slot_id = s.id AND a.type = 'found'
			)`
	foundSinceSQL = `COALESCE((
				SELECT SUM(i.count)::bigint FROM stock_adjustment_items i JOIN stock_adjustments a ON a.id = i.adjustment_id
				WHERE i.from_slot_id = l.id AND a.type = 'found'
			), 0)`
)

// unitCosts are the three costs a placement froze on every slot of one line.
type unitCosts struct {
	UnitPrice                  uint64
	UnitShippingCost           uint64
	UnitAdditionalShippingCost uint64
}

// placedLines reads the three slot tables of one restock in one query, good then broken then lost, with each rack's
// name — and the unit costs per line, which every slot of a line carries alike.
//
// A slot is read as it was PLACED, not as it stands: the units a rack move took off it are added back, and a slot a move
// made is left out — otherwise the moved units would be listed twice, or the first rack at 0. The same for what an
// adjustment broke, lost or found again in the warehouse since.
func placedLines(db *gorm.DB, txID uint64) ([]*stockv1.PlacedLine, map[uint64]unitCosts, error) {
	type placed struct {
		TxItemID                   uint64
		Kind                       int32
		Count                      uint64
		RackID                     *uint64
		RackName                   *string
		Notes                      *string
		ImageOfProofURL            *string `gorm:"column:image_of_proof_url"`
		UnitPrice                  uint64
		UnitShippingCost           uint64
		UnitAdditionalShippingCost uint64
	}

	rows := []placed{}

	err := db.Raw(`
		SELECT * FROM (
			SELECT s.id, 1 AS kind, s.tx_item_id, s.count + `+movedOffSQL+` + `+adjustedOffSQL+` AS count, s.rack_id, r.name AS rack_name,
			       NULL::text AS notes, NULL::text AS image_of_proof_url, s.unit_price, s.unit_shipping_cost, s.unit_additional_shipping_cost
			FROM stock_sku_slots s JOIN stock_racks r ON r.id = s.rack_id WHERE s.tx_id = ? AND `+notMadeByMoveSQL+`
			      AND `+notFoundAgainSQL+`
			UNION ALL
			SELECT s.id, 2, s.tx_item_id, s.count + `+movedOffSQL+`, s.rack_id, r.name, s.notes,
			       s.image_of_proof_url, s.unit_price, s.unit_shipping_cost, s.unit_additional_shipping_cost
			FROM stock_sku_broken_slots s JOIN stock_racks r ON r.id = s.rack_id WHERE s.tx_id = ? AND `+notMadeByMoveSQL+`
			      AND s.adjustment_id IS NULL
			UNION ALL
			SELECT l.id, 3, l.tx_item_id, l.count + `+foundSinceSQL+`, NULL, NULL, l.notes,
			       NULL, l.unit_price, l.unit_shipping_cost, l.unit_additional_shipping_cost
			FROM stock_sku_lost_slots l WHERE l.tx_id = ? AND l.adjustment_id IS NULL
		) p
		ORDER BY kind, id`,
		m.SlotKindGood, txID, m.SlotKindGood, m.SlotKindBroken, txID, m.SlotKindBroken, txID,
	).Scan(&rows).Error
	if err != nil {
		return nil, nil, dbError(err)
	}

	out := make([]*stockv1.PlacedLine, 0, len(rows))
	costs := map[uint64]unitCosts{}

	for _, p := range rows {
		out = append(out, &stockv1.PlacedLine{
			ItemId:          p.TxItemID,
			Kind:            stockv1.PlacedKind(p.Kind),
			Count:           p.Count,
			RackId:          p.RackID,
			RackName:        p.RackName,
			Notes:           p.Notes,
			ImageOfProofUrl: p.ImageOfProofURL,
		})
		costs[p.TxItemID] = unitCosts{p.UnitPrice, p.UnitShippingCost, p.UnitAdditionalShippingCost}
	}

	return out, costs, nil
}
