package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// CustomShipmentTagManageList is the admins' manage dialog — CustomShipmentTagList's tags in its order, each with how
// many parcels carry it, every team's (what the delete's confirm says: "it comes off N parcels"). Root / the
// Administrator only: rename and delete are theirs (custom-shipments-have-their-own-tag-list, the ⚠ row *admins' screen*).
func (s *Service) CustomShipmentTagManageList(
	ctx context.Context,
	req *connect.Request[inventoryv1.CustomShipmentTagManageListRequest],
) (*connect.Response[inventoryv1.CustomShipmentTagManageListResponse], error) {
	page := req.Msg.GetPage()

	tags, total, err := customShipmentTagList(s.db.WithContext(ctx), req.Msg.GetQ(), page, true)
	if err != nil {
		return nil, customShipmentTagErr(err)
	}

	return connect.NewResponse(&inventoryv1.CustomShipmentTagManageListResponse{Tags: tags, PageInfo: pageInfo(page, total)}), nil
}
