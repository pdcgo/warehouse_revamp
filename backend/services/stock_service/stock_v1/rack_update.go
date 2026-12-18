package stock_v1

import (
	"context"
	"errors"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RackUpdate — the warehouse's admin renames a rack or changes its picture (unset keeps it, empty removes it). What the
// rack holds stays with it: slots point at the rack's id, never its name.
func (s *Service) RackUpdate(
	ctx context.Context,
	req *connect.Request[stockv1.RackUpdateRequest],
) (*connect.Response[stockv1.RackUpdateResponse], error) {
	msg := req.Msg

	name := strings.TrimSpace(msg.GetName())
	if name == "" {
		return nil, invalid("the rack name is required")
	}

	changes := map[string]any{"name": name, "updated_at": gorm.Expr("NOW()")}
	if msg.ImageUrl != nil {
		changes["image_url"] = blankToNil(msg.ImageUrl)
	}

	var updated int64

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		res := tx.Model(&m.Rack{}).
			Where("id = ? AND warehouse_id = ?", msg.GetRackId(), msg.GetWarehouseId()).
			Updates(changes)
		updated = res.RowsAffected

		return res.Error
	})
	if err != nil {
		return nil, rackError(err, name)
	}

	if updated == 0 {
		return nil, connect.NewError(connect.CodeNotFound, errors.New("rack not found"))
	}

	return connect.NewResponse(&stockv1.RackUpdateResponse{}), nil
}
