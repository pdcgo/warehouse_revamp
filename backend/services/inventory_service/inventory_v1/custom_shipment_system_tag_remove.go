package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// CustomShipmentSystemTagRemove takes an admin's SYSTEM tag off a parcel — CustomShipmentSystemTagAdd's mirror.
func (s *Service) CustomShipmentSystemTagRemove(
	ctx context.Context,
	req *connect.Request[inventoryv1.CustomShipmentSystemTagRemoveRequest],
) (*connect.Response[inventoryv1.CustomShipmentSystemTagRemoveResponse], error) {
	msg := req.Msg

	tags, err := s.setCustomShipmentTag(ctx, msg.GetTeamId(), msg.GetCustomShipmentId(), msg.GetTagId(),
		customShipmentTagHandAdmin, false)
	if err != nil {
		return nil, customShipmentTagErr(err)
	}

	return connect.NewResponse(&inventoryv1.CustomShipmentSystemTagRemoveResponse{Tags: tags}), nil
}
