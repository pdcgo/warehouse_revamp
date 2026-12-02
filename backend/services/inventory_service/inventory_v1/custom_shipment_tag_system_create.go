package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// CustomShipmentTagSystemCreate makes a SYSTEM custom-shipment tag — Root / the Administrator only (the request's
// policy). The same one-name-one-tag answer as CustomShipmentTagCreate: a name already taken answers that tag, whatever
// its type.
func (s *Service) CustomShipmentTagSystemCreate(
	ctx context.Context,
	req *connect.Request[inventoryv1.CustomShipmentTagSystemCreateRequest],
) (*connect.Response[inventoryv1.CustomShipmentTagSystemCreateResponse], error) {
	tag, created, err := s.createCustomShipmentTag(ctx, req.Msg.GetName(), customShipmentTagSystem)
	if err != nil {
		return nil, customShipmentTagErr(err)
	}

	return connect.NewResponse(&inventoryv1.CustomShipmentTagSystemCreateResponse{Tag: tag, Created: created}), nil
}
