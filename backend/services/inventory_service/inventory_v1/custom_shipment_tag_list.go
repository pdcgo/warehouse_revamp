package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// CustomShipmentTagList is THE CUSTOM SHIPMENTS' TAG LIST (custom-shipments-have-their-own-tag-list) — every team's
// custom-shipment tags, the system's first, then by name — for the custom-shipment lists' Tag filter and the parcel page's
// add box. The orders', restocks' and products' tags are other lists and never appear here. The scope says who asks; the
// list is the same for every team. A read: the admin team's monitor reads it too.
func (s *Service) CustomShipmentTagList(
	ctx context.Context,
	req *connect.Request[inventoryv1.CustomShipmentTagListRequest],
) (*connect.Response[inventoryv1.CustomShipmentTagListResponse], error) {
	page := req.Msg.GetPage()

	tags, total, err := customShipmentTagList(s.db.WithContext(ctx), req.Msg.GetQ(), page, false)
	if err != nil {
		return nil, customShipmentTagErr(err)
	}

	return connect.NewResponse(&inventoryv1.CustomShipmentTagListResponse{Tags: tags, PageInfo: pageInfo(page, total)}), nil
}
