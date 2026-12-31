package supplier_v1

import (
	"context"

	"connectrpc.com/connect"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
)

// SupplierChannelUnarchive is *Keluarkan dari Arsip* on a store (a-supplier-and-its-store-can-be-archived): an ARCHIVED,
// not deleted store of a not-deleted supplier of the scoped team (an archived supplier's too) is back in the Toko tab's
// live list and the pickers — `archived = false`. A live store, another team's, a deleted or an unknown one is NotFound.
// The answer is the store after the write.
func (s *Service) SupplierChannelUnarchive(
	ctx context.Context,
	req *connect.Request[supplierv1.SupplierChannelUnarchiveRequest],
) (*connect.Response[supplierv1.SupplierChannelUnarchiveResponse], error) {
	channel, err := s.setChannelArchived(ctx, req.Msg.GetTeamId(), req.Msg.GetChannelId(), false)
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&supplierv1.SupplierChannelUnarchiveResponse{Channel: channelToProto(channel)}), nil
}
