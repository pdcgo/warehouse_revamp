package stock_v1

import (
	"context"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// SkuList — what a warehouse holds: every SKU it has a statement for, named, searched and paged by product_service
// (SearchAmong, by name), each with its four figures from SKU_STATEMENT. A SKU at 0 stays listed.
func (s *Service) SkuList(
	ctx context.Context,
	req *connect.Request[stockv1.SkuListRequest],
) (*connect.Response[stockv1.SkuListResponse], error) {
	msg := req.Msg
	wh := msg.GetWarehouseId()

	// shortcut: every SKU id of the warehouse goes to product_service in one array, and warehouse_id has no index of its
	// own (the unique one leads with sku_id) — fine for thousands of SKUs; index warehouse_id if a building holds far more.
	ids := []uint64{}

	err := s.db.WithContext(ctx).
		Model(&m.SkuStatement{}).
		Where("warehouse_id = ?", wh).
		Pluck("sku_id", &ids).Error
	if err != nil {
		return nil, dbError(err)
	}

	page := max(msg.GetPage().GetPage(), 1)
	limit := max(msg.GetPage().GetLimit(), 1)

	found, total, err := s.products.SearchAmong(ctx, ids, msg.GetQ(), int((page-1)*limit), int(limit))
	if err != nil {
		return nil, err
	}

	pageIDs := make([]uint64, 0, len(found))
	for _, p := range found {
		pageIDs = append(pageIDs, p.ID)
	}

	byID := map[uint64]m.SkuStatement{}

	if len(pageIDs) > 0 {
		var stmts []m.SkuStatement

		err = s.db.WithContext(ctx).
			Where("warehouse_id = ? AND sku_id IN ?", wh, pageIDs).
			Find(&stmts).Error
		if err != nil {
			return nil, dbError(err)
		}

		for _, st := range stmts {
			byID[st.SkuID] = st
		}
	}

	skus := make([]*stockv1.SkuRow, 0, len(found))
	for _, p := range found {
		st := byID[p.ID]
		skus = append(skus, &stockv1.SkuRow{
			SkuId:        p.ID,
			TeamId:       p.TeamID,
			ProductCode:  p.ProductCode,
			Name:         p.Name,
			Archived:     p.Archived,
			StockReady:   st.StockReady,
			StockOngoing: st.StockOngoing,
			StockBroken:  st.StockBroken,
			StockLost:    st.StockLost,
		})
	}

	return connect.NewResponse(&stockv1.SkuListResponse{
		Skus: skus,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page,
			TotalPage:   uint32((uint64(total) + uint64(limit) - 1) / uint64(limit)),
			TotalItems:  uint64(total),
		},
	}), nil
}
