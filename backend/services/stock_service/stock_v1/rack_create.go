package stock_v1

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RackCreate — the warehouse's admin adds a rack (rack_flow.md). Its name is unique in the warehouse, case-blind
// (nama-rak-unik-per-gudang): the unique index is the last word, a clash answers AlreadyExists.
func (s *Service) RackCreate(
	ctx context.Context,
	req *connect.Request[stockv1.RackCreateRequest],
) (*connect.Response[stockv1.RackCreateResponse], error) {
	msg := req.Msg

	name := strings.TrimSpace(msg.GetName())
	if name == "" {
		return nil, invalid("the rack name is required")
	}

	rack := m.Rack{WarehouseID: msg.GetWarehouseId(), Name: name, ImageURL: blankToNil(msg.ImageUrl)}

	// Its own transaction, so a refused name rolls back alone — inside a caller's transaction it is a savepoint.
	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		return tx.Create(&rack).Error
	})
	if err != nil {
		return nil, rackError(err, name)
	}

	return connect.NewResponse(&stockv1.RackCreateResponse{Id: rack.ID}), nil
}

func rackError(err error, name string) error {
	if errors.Is(err, gorm.ErrDuplicatedKey) {
		return connect.NewError(connect.CodeAlreadyExists, fmt.Errorf("rack %q already exists in this warehouse", name))
	}

	return dbError(err)
}
