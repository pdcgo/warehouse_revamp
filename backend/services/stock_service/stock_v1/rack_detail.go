package stock_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RackDetail — one rack and what it holds, good and broken apart; the SKUs are counted as RackList counts them
// (isi-rak-menjumlah-baik-dan-rusak). Another warehouse's rack is NotFound.
func (s *Service) RackDetail(
	ctx context.Context,
	req *connect.Request[stockv1.RackDetailRequest],
) (*connect.Response[stockv1.RackDetailResponse], error) {
	msg := req.Msg
	db := s.db.WithContext(ctx)

	rack, err := rackOfWarehouse(db, msg.GetWarehouseId(), msg.GetRackId())
	if err != nil {
		return nil, err
	}

	var held struct {
		SkuCount, Good, Broken uint64
	}

	err = db.Raw(`
		SELECT COUNT(DISTINCT u.sku_id) AS sku_count, COALESCE(SUM(u.good), 0)::bigint AS good,
		       COALESCE(SUM(u.broken), 0)::bigint AS broken
		FROM (
			SELECT s.sku_id, s.count AS good, 0 AS broken FROM stock_sku_slots s WHERE s.rack_id = ? AND s.count > 0
			UNION ALL
			SELECT s.sku_id, 0, s.count FROM stock_sku_broken_slots s WHERE s.rack_id = ? AND s.count > 0
		) u`, rack.ID, rack.ID,
	).Scan(&held).Error
	if err != nil {
		return nil, dbError(err)
	}

	return connect.NewResponse(&stockv1.RackDetailResponse{
		Rack: &stockv1.Rack{
			Id:          rack.ID,
			WarehouseId: rack.WarehouseID,
			Name:        rack.Name,
			ImageUrl:    rack.ImageURL,
			SkuCount:    held.SkuCount,
			SkuSum:      held.Good + held.Broken,
			CreatedAt:   timestamppb.New(rack.CreatedAt),
		},
		Good:   held.Good,
		Broken: held.Broken,
	}), nil
}

// rackOfWarehouse reads one rack of this warehouse, or NotFound — the same answer for a rack that is another's.
func rackOfWarehouse(db *gorm.DB, warehouseID, rackID uint64) (m.Rack, error) {
	rows := []m.Rack{}

	err := db.Where("id = ? AND warehouse_id = ?", rackID, warehouseID).Limit(1).Find(&rows).Error
	if err != nil {
		return m.Rack{}, dbError(err)
	}

	if len(rows) == 0 {
		return m.Rack{}, connect.NewError(connect.CodeNotFound, errors.New("rack not found"))
	}

	return rows[0], nil
}
