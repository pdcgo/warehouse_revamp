package supplier_v1

import (
	"context"

	"connectrpc.com/connect"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
)

// SupplierUnarchive is *Keluarkan dari Arsip* on a supplier (a-supplier-and-its-store-can-be-archived): an ARCHIVED, not
// deleted supplier of the scoped team is back in the lists and the pickers — `archived = false` — with exactly the stores
// that were live when it was archived (no store row moved either way). A live supplier, another team's, a deleted or an
// unknown one is NotFound: there is nothing to bring back (as ProductUnarchive). The answer is the supplier after the
// write.
func (s *Service) SupplierUnarchive(
	ctx context.Context,
	req *connect.Request[supplierv1.SupplierUnarchiveRequest],
) (*connect.Response[supplierv1.SupplierUnarchiveResponse], error) {
	supplier, err := s.setSupplierArchived(ctx, req.Msg.GetTeamId(), req.Msg.GetSupplierId(), false)
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&supplierv1.SupplierUnarchiveResponse{Supplier: supplierToProto(supplier)}), nil
}
