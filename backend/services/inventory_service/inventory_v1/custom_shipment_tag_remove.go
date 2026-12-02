package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// CustomShipmentTagRemove takes a CUSTOM tag off a parcel — CustomShipmentTagAdd's sides, roles and statuses. Anyone who
// may tag takes it off, whoever put it on: a parcel's tags are ONE set for both sides. A SYSTEM tag is PermissionDenied.
// Not on is no change.
func (s *Service) CustomShipmentTagRemove(
	ctx context.Context,
	req *connect.Request[inventoryv1.CustomShipmentTagRemoveRequest],
) (*connect.Response[inventoryv1.CustomShipmentTagRemoveResponse], error) {
	msg := req.Msg

	tags, err := s.setCustomShipmentTag(ctx, msg.GetTeamId(), msg.GetCustomShipmentId(), msg.GetTagId(),
		customShipmentTagHandTeam, false)
	if err != nil {
		return nil, customShipmentTagErr(err)
	}

	return connect.NewResponse(&inventoryv1.CustomShipmentTagRemoveResponse{Tags: tags}), nil
}
