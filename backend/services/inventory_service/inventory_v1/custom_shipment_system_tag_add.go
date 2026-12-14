package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// CustomShipmentSystemTagAdd puts an admin's SYSTEM tag on a parcel — Root / the Administrator only (the request's
// policy), naming either side of the parcel as team_id, in every status. A custom tag is InvalidArgument (it goes on with
// CustomShipmentTagAdd); an app's own tag is FailedPrecondition (none yet). Already on is no change.
func (s *Service) CustomShipmentSystemTagAdd(
	ctx context.Context,
	req *connect.Request[inventoryv1.CustomShipmentSystemTagAddRequest],
) (*connect.Response[inventoryv1.CustomShipmentSystemTagAddResponse], error) {
	msg := req.Msg

	tags, err := s.setCustomShipmentTag(ctx, msg.GetTeamId(), msg.GetCustomShipmentId(), msg.GetTagId(),
		customShipmentTagHandAdmin, true)
	if err != nil {
		return nil, customShipmentTagErr(err)
	}

	return connect.NewResponse(&inventoryv1.CustomShipmentSystemTagAddResponse{Tags: tags}), nil
}
