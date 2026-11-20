package stock_v1

import (
	"context"
	"strings"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RestockList — the restocks of the scoped team, newest first. A team is a selling team or a warehouse, never both,
// so one OR answers both screens: a selling team matches its own (team_id), a warehouse the ones coming to it
// (warehouse_id). The status filter is on the LAST status; a SKU / supplier / store filter matches when ANY line carries it.
func (s *Service) RestockList(
	ctx context.Context,
	req *connect.Request[stockv1.RestockListRequest],
) (*connect.Response[stockv1.RestockListResponse], error) {
	msg := req.Msg
	filter := msg.GetFilter()
	db := s.db.WithContext(ctx)

	query := db.Model(&m.Transaction{}).
		Where("stock_transactions.type = ?", m.TypeRestock).
		Where("(stock_transactions.team_id = ? OR stock_transactions.warehouse_id = ?)", msg.GetTeamId(), msg.GetTeamId())

	q := strings.ToLower(strings.TrimSpace(filter.GetQ()))
	if q != "" {
		like := "%" + q + "%"
		query = query.Where("(lower(stock_transactions.receipt) LIKE ? OR lower(stock_transactions.order_id) LIKE ?)", like, like)
	}

	if len(filter.GetStatuses()) > 0 {
		statuses := make([]string, 0, len(filter.GetStatuses()))
		for _, st := range filter.GetStatuses() {
			statuses = append(statuses, statusFromProto[st])
		}

		query = query.Where(lastStatusOf("stock_transactions.id")+" IN ?", statuses)
	}

	if filter.GetFromTeamId() != 0 {
		query = query.Where("stock_transactions.team_id = ?", filter.GetFromTeamId())
	}

	heads := []struct {
		column string
		id     uint64
	}{
		{"warehouse_id", filter.GetWarehouseId()},
		{"payment_id", filter.GetPaymentId()},
		{"created_by", filter.GetCreatedBy()},
		{"shipping_id", filter.GetShippingId()},
	}
	for _, f := range heads {
		if f.id != 0 {
			query = query.Where("stock_transactions."+f.column+" = ?", f.id)
		}
	}

	lines := []struct {
		column string
		id     uint64
	}{
		{"sku_id", filter.GetSkuId()},
		{"supplier_id", filter.GetSupplierId()},
		{"supplier_channel_id", filter.GetSupplierChannelId()},
	}
	for _, f := range lines {
		if f.id != 0 {
			query = query.Where(
				"EXISTS (SELECT 1 FROM stock_transaction_items i WHERE i.tx_id = stock_transactions.id AND i."+f.column+" = ?)",
				f.id,
			)
		}
	}

	// The window reads the date date_type names: created_at, or when the restock ENTERED that step — its log row. A restock
	// that never reached the step has no such row, so it is outside any window on it.
	from, to := filter.GetFromUnix(), filter.GetToUnix()
	if step, ok := stepOfDateType[filter.GetDateType()]; ok && (from > 0 || to > 0) {
		cond, args := "l.status = ?", []any{step}
		if from > 0 {
			cond, args = cond+" AND l.created_at >= ?", append(args, time.Unix(from, 0))
		}

		if to > 0 {
			cond, args = cond+" AND l.created_at <= ?", append(args, time.Unix(to, 0))
		}

		query = query.Where(
			"EXISTS (SELECT 1 FROM stock_transaction_status_logs l WHERE l.tx_id = stock_transactions.id AND "+cond+")",
			args...,
		)
	} else {
		if from > 0 {
			query = query.Where("stock_transactions.created_at >= ?", time.Unix(from, 0))
		}

		if to > 0 {
			query = query.Where("stock_transactions.created_at <= ?", time.Unix(to, 0))
		}
	}

	var total int64

	err := query.Session(&gorm.Session{}).Count(&total).Error
	if err != nil {
		return nil, dbError(err)
	}

	page := max(msg.GetPage().GetPage(), 1)
	limit := max(msg.GetPage().GetLimit(), 1)

	order := "stock_transactions.created_at DESC, stock_transactions.id DESC"
	if filter.GetSortType() == commonv1.CommonSortType_COMMON_SORT_TYPE_ASC {
		order = "stock_transactions.created_at ASC, stock_transactions.id ASC"
	}

	rows := []restockHead{}

	err = query.
		Select(selectHead).
		Order(order).
		Limit(int(limit)).
		Offset(int((page - 1) * limit)).
		Scan(&rows).Error
	if err != nil {
		return nil, dbError(err)
	}

	items, err := restocksOut(db, rows)
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&stockv1.RestockListResponse{
		Items: items,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page,
			TotalPage:   uint32((uint64(total) + uint64(limit) - 1) / uint64(limit)),
			TotalItems:  uint64(total),
		},
	}), nil
}

// The step a date type reads; CREATED and UNSPECIFIED read created_at instead.
var stepOfDateType = map[stockv1.RestockDateType]string{
	stockv1.RestockDateType_RESTOCK_DATE_TYPE_ARRIVED:   m.StatusArrived,
	stockv1.RestockDateType_RESTOCK_DATE_TYPE_APPROVED:  m.StatusApproved,
	stockv1.RestockDateType_RESTOCK_DATE_TYPE_CANCELLED: m.StatusCancelled,
}
