package supplier_v1

import (
	"context"

	"connectrpc.com/connect"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
)

// SupplierArchive is *Arsipkan* on a supplier (a-supplier-and-its-store-can-be-archived): a live supplier of the scoped
// team leaves every live list, Discover and every picker — `archived = true`. Its stores are NOT touched: they hide with
// it, each keeping its own flag, so SupplierUnarchive brings back exactly the stores that were live. Its page, its past
// restocks and its figures still read it. One already archived answers as archived again; another team's, a deleted or
// an unknown supplier is NotFound. The answer is the supplier after the write.
func (s *Service) SupplierArchive(
	ctx context.Context,
	req *connect.Request[supplierv1.SupplierArchiveRequest],
) (*connect.Response[supplierv1.SupplierArchiveResponse], error) {
	supplier, err := s.setSupplierArchived(ctx, req.Msg.GetTeamId(), req.Msg.GetSupplierId(), true)
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&supplierv1.SupplierArchiveResponse{Supplier: supplierToProto(supplier)}), nil
}
