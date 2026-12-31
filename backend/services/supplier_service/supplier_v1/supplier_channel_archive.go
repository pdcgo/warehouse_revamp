package supplier_v1

import (
	"context"

	"connectrpc.com/connect"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
)

// SupplierChannelArchive is *Arsipkan* on a store (a-supplier-and-its-store-can-be-archived): a live store of a
// not-deleted supplier of the scoped team leaves the store pickers, SupplierList's store reads and the Toko tab's live
// list — `archived = true` — and sits in the tab's fold *Toko pemasok di arsip (n)*. Its supplier MAY be archived (an
// archived supplier's Toko tab is unchanged). A past restock line keeps it. One already archived answers as archived
// again; another team's, a deleted or an unknown store is NotFound. The answer is the store after the write.
func (s *Service) SupplierChannelArchive(
	ctx context.Context,
	req *connect.Request[supplierv1.SupplierChannelArchiveRequest],
) (*connect.Response[supplierv1.SupplierChannelArchiveResponse], error) {
	channel, err := s.setChannelArchived(ctx, req.Msg.GetTeamId(), req.Msg.GetChannelId(), true)
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&supplierv1.SupplierChannelArchiveResponse{Channel: channelToProto(channel)}), nil
}
