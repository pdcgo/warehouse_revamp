package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// CustomShipmentTagAdd puts a CUSTOM tag on a parcel — either side of it (its owning selling team, the warehouse it ships
// from or, for a supplier's reshipping, comes to), every role but a monitor, in EVERY status, outbound and inbound alike
// (custom-shipments-have-their-own-tag-list, the ⚠ row *who sees and tags*). Another team's parcel is NotFound; a SYSTEM
// tag is PermissionDenied — an admin puts one on with CustomShipmentSystemTagAdd. Already on is no change. Nothing else
// of the parcel moves: no trail row, no event.
func (s *Service) CustomShipmentTagAdd(
	ctx context.Context,
	req *connect.Request[inventoryv1.CustomShipmentTagAddRequest],
) (*connect.Response[inventoryv1.CustomShipmentTagAddResponse], error) {
	msg := req.Msg

	tags, err := s.setCustomShipmentTag(ctx, msg.GetTeamId(), msg.GetCustomShipmentId(), msg.GetTagId(),
		customShipmentTagHandTeam, true)
	if err != nil {
		return nil, customShipmentTagErr(err)
	}

	return connect.NewResponse(&inventoryv1.CustomShipmentTagAddResponse{Tags: tags}), nil
}
