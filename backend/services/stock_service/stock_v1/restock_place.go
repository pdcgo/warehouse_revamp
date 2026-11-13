package stock_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RestockPlace — the warehouse puts an `arrived` restock away (restock_flow.md, *Penempatan Rak* and *Tandai Di
// terima Gudang*): every unit of every line goes onto a rack as good or broken, or is written off as lost on the way.
//
//   - each line's good + broken + lost must equal the line's count EXACTLY — a short or long count is refused, so a
//     request sent around the screen cannot place more or fewer than were bought;
//   - an item_id not on this restock, or a rack missing or of another warehouse, refuses the whole request;
//   - every slot freezes its unit costs, each rounded DOWN: price = line total ÷ line count, shipping = the restock's
//     shipping fee ÷ all its units, and the courier's extra charge the same way;
//   - the statements move the line's units off stock_ongoing onto ready / broken / lost; the restock is `approved`.
func (s *Service) RestockPlace(
	ctx context.Context,
	req *connect.Request[stockv1.RestockPlaceRequest],
) (*connect.Response[stockv1.RestockPlaceResponse], error) {
	msg := req.Msg

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		trx, status, err := lockedRestock(tx, msg.GetTxId())
		if err != nil {
			return err
		}

		if trx.WarehouseID != msg.GetWarehouseId() {
			return connect.NewError(connect.CodePermissionDenied, errors.New("this restock is going to another warehouse"))
		}

		if status != m.StatusArrived {
			return illegal(status, "placed")
		}

		lines := []m.TransactionItem{}

		err = tx.Where("tx_id = ?", trx.ID).Find(&lines).Error
		if err != nil {
			return dbError(err)
		}

		byID := make(map[uint64]m.TransactionItem, len(lines))
		units := uint64(0)

		for _, l := range lines {
			byID[l.ID] = l
			units += l.Count
		}

		placed := map[uint64]uint64{}
		racks := map[uint64]bool{}

		for _, p := range msg.GetPlacements() {
			itemID, count, rackID := placementOf(p)

			line, ok := byID[itemID]
			if !ok {
				return invalid("item %d is not on this restock", itemID)
			}

			if count > line.Count-placed[itemID] {
				return invalid("item %d is placed more than its %d units", itemID, line.Count)
			}

			placed[itemID] += count

			if rackID != 0 {
				racks[rackID] = true
			}
		}

		for _, l := range lines {
			if placed[l.ID] != l.Count {
				return invalid("item %d has %d units, %d are placed", l.ID, l.Count, placed[l.ID])
			}
		}

		err = racksOfWarehouse(tx, trx.WarehouseID, racks)
		if err != nil {
			return err
		}

		shipping := trx.ShippingFee / units
		additional := trx.AdditionalShippingFee / units
		deltas := map[uint64]statementDelta{}

		for _, l := range lines {
			d := deltas[l.SkuID]
			d.ongoing -= int64(l.Count)
			deltas[l.SkuID] = d
		}

		for _, p := range msg.GetPlacements() {
			itemID, count, _ := placementOf(p)
			line := byID[itemID]
			price := line.Total / line.Count
			d := deltas[line.SkuID]

			switch v := p.GetPlacement().(type) {
			case *stockv1.Placement_Slot:
				d.ready += int64(count)
				err = tx.Create(&m.SkuSlot{
					Count: count, SkuID: line.SkuID, SupplierID: line.SupplierID, TxID: trx.ID, TxItemID: line.ID,
					WarehouseID: trx.WarehouseID, RackID: v.Slot.GetRackId(), TeamID: line.TeamID,
					UnitPrice: price, UnitShippingCost: shipping, UnitAdditionalShippingCost: additional,
				}).Error
			case *stockv1.Placement_Broken:
				d.broken += int64(count)
				err = tx.Create(&m.SkuBrokenSlot{
					Count: count, SkuID: line.SkuID, SupplierID: line.SupplierID, TxID: trx.ID, TxItemID: line.ID,
					WarehouseID: trx.WarehouseID, RackID: v.Broken.GetRackId(), TeamID: line.TeamID,
					UnitPrice: price, UnitShippingCost: shipping, UnitAdditionalShippingCost: additional,
					Notes: blankToNil(v.Broken.Notes), ImageOfProofURL: blankToNil(v.Broken.ImageOfProofUrl),
				}).Error
			case *stockv1.Placement_Lost:
				d.lost += int64(count)
				err = tx.Create(&m.SkuLostSlot{
					Count: count, SkuID: line.SkuID, SupplierID: line.SupplierID, TxID: trx.ID, TxItemID: line.ID,
					WarehouseID: trx.WarehouseID, TeamID: line.TeamID,
					UnitPrice: price, UnitShippingCost: shipping, UnitAdditionalShippingCost: additional,
					Notes: blankToNil(v.Lost.Notes),
				}).Error
			}

			if err != nil {
				return dbError(err)
			}

			deltas[line.SkuID] = d
		}

		err = logStatus(tx, trx.ID, m.StatusApproved, actorFrom(ctx))
		if err != nil {
			return err
		}

		return bumpStatements(tx, trx.WarehouseID, deltas)
	})
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&stockv1.RestockPlaceResponse{}), nil
}

// placementOf reads the three shapes alike: the line, how many, and the rack (0 for lost).
func placementOf(p *stockv1.Placement) (itemID, count, rackID uint64) {
	switch v := p.GetPlacement().(type) {
	case *stockv1.Placement_Slot:
		return v.Slot.GetItemId(), v.Slot.GetCount(), v.Slot.GetRackId()
	case *stockv1.Placement_Broken:
		return v.Broken.GetItemId(), v.Broken.GetCount(), v.Broken.GetRackId()
	case *stockv1.Placement_Lost:
		return v.Lost.GetItemId(), v.Lost.GetCount(), 0
	}

	return 0, 0, 0
}

// racksOfWarehouse refuses when any rack is missing or belongs to another warehouse.
func racksOfWarehouse(tx *gorm.DB, warehouseID uint64, racks map[uint64]bool) error {
	if len(racks) == 0 {
		return nil
	}

	ids := make([]uint64, 0, len(racks))
	for id := range racks {
		ids = append(ids, id)
	}

	var found int64

	err := tx.Model(&m.Rack{}).Where("id IN ? AND warehouse_id = ?", ids, warehouseID).Count(&found).Error
	if err != nil {
		return dbError(err)
	}

	if found != int64(len(ids)) {
		return invalid("a rack is missing or belongs to another warehouse")
	}

	return nil
}
