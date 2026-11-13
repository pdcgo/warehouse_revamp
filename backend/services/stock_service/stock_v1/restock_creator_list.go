package stock_v1

import (
	"context"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RestockCreatorList — who raised the restocks this team may list (RestockList's scope), the latest raiser first. It
// feeds the list's "dibuat oleh" filter, so the filter offers exactly the people on its rows, former members included.
func (s *Service) RestockCreatorList(
	ctx context.Context,
	req *connect.Request[stockv1.RestockCreatorListRequest],
) (*connect.Response[stockv1.RestockCreatorListResponse], error) {
	msg := req.Msg
	db := s.db.WithContext(ctx)

	query := db.Model(&m.Transaction{}).
		Where("type = ?", m.TypeRestock).
		Where("(team_id = ? OR warehouse_id = ?)", msg.GetTeamId(), msg.GetTeamId())

	var total int64

	err := query.Session(&gorm.Session{}).Distinct("created_by").Count(&total).Error
	if err != nil {
		return nil, dbError(err)
	}

	page := max(msg.GetPage().GetPage(), 1)
	limit := max(msg.GetPage().GetLimit(), 1)

	ids := []uint64{}

	err = query.
		Select("created_by").
		Group("created_by").
		Order("max(created_at) DESC, created_by DESC").
		Limit(int(limit)).
		Offset(int((page-1)*limit)).
		Pluck("created_by", &ids).Error
	if err != nil {
		return nil, dbError(err)
	}

	return connect.NewResponse(&stockv1.RestockCreatorListResponse{
		UserIds: ids,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page,
			TotalPage:   uint32((uint64(total) + uint64(limit) - 1) / uint64(limit)),
			TotalItems:  uint64(total),
		},
	}), nil
}
