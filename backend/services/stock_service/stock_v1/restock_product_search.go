package stock_v1

import (
	"context"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RestockProductSearch — the products on a line of the restocks this team may list (RestockList's scope), named and
// searched by product_service. It feeds the list's product filter, so a warehouse finds exactly what was sent to it —
// never another catalogue, which a warehouse role may not browse.
func (s *Service) RestockProductSearch(
	ctx context.Context,
	req *connect.Request[stockv1.RestockProductSearchRequest],
) (*connect.Response[stockv1.RestockProductSearchResponse], error) {
	msg := req.Msg

	// shortcut: every id on the team's restocks goes to product_service in one array — fine for thousands of products;
	// page inside one statement across both services if a warehouse is ever sent hundreds of thousands.
	ids := []uint64{}

	err := s.db.WithContext(ctx).
		Model(&m.TransactionItem{}).
		Joins("JOIN stock_transactions t ON t.id = stock_transaction_items.tx_id").
		Where("t.type = ?", m.TypeRestock).
		Where("(t.team_id = ? OR t.warehouse_id = ?)", msg.GetTeamId(), msg.GetTeamId()).
		Distinct().
		Pluck("stock_transaction_items.sku_id", &ids).Error
	if err != nil {
		return nil, dbError(err)
	}

	page := max(msg.GetPage().GetPage(), 1)
	limit := max(msg.GetPage().GetLimit(), 1)

	found, total, err := s.products.SearchAmong(ctx, ids, msg.GetQ(), int((page-1)*limit), int(limit))
	if err != nil {
		return nil, err
	}

	products := make([]*stockv1.RestockProduct, 0, len(found))
	for _, p := range found {
		products = append(products, &stockv1.RestockProduct{
			Id:          p.ID,
			TeamId:      p.TeamID,
			ProductCode: p.ProductCode,
			Name:        p.Name,
			Archived:    p.Archived,
		})
	}

	return connect.NewResponse(&stockv1.RestockProductSearchResponse{
		Products: products,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page,
			TotalPage:   uint32((uint64(total) + uint64(limit) - 1) / uint64(limit)),
			TotalItems:  uint64(total),
		},
	}), nil
}
