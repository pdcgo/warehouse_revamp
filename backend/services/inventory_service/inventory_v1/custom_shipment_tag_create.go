package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// CustomShipmentTagCreate makes a CUSTOM custom-shipment tag — anyone who may tag a parcel, on either side (every role
// but a monitor; a monitor reaches reads only). ONE NAME, ONE TAG: a name already on the custom shipments' list, any case
// and spaces folded, answers that tag — whatever its type — and never makes a twin (createCustomShipmentTag). An order,
// restock or product tag's name is free here (custom-shipments-have-their-own-tag-list).
func (s *Service) CustomShipmentTagCreate(
	ctx context.Context,
	req *connect.Request[inventoryv1.CustomShipmentTagCreateRequest],
) (*connect.Response[inventoryv1.CustomShipmentTagCreateResponse], error) {
	tag, created, err := s.createCustomShipmentTag(ctx, req.Msg.GetName(), customShipmentTagCustom)
	if err != nil {
		return nil, customShipmentTagErr(err)
	}

	return connect.NewResponse(&inventoryv1.CustomShipmentTagCreateResponse{Tag: tag, Created: created}), nil
}
