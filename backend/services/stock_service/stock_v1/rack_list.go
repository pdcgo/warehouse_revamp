package stock_v1

import (
	"context"
	"strings"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
)

// rackFiguresSQL is what a rack holds (isi-rak-menjumlah-baik-dan-rusak): good and broken units together, per SKU,
// a SKU whose units sum to zero not counted.
const rackFiguresSQL = `
	LEFT JOIN LATERAL (
		SELECT COUNT(*) AS sku_count, COALESCE(SUM(n), 0) AS sku_sum
		FROM (
			SELECT u.sku_id, SUM(u.count) AS n
			FROM (
				SELECT s.sku_id, s.count FROM stock_sku_slots s WHERE s.rack_id = r.id
				UNION ALL
				SELECT b.sku_id, b.count FROM stock_sku_broken_slots b WHERE b.rack_id = r.id
			) u
			GROUP BY u.sku_id
			HAVING SUM(u.count) > 0
		) per
	) f ON TRUE`

// RackList — a warehouse's racks, searched by name, optionally only the empty ones, sorted by SKU count, units,
// created date or name — every sort ending on id (urutan-rak-diakhiri-id). A name typed exactly comes first whatever
// the sort. Any member of the warehouse may search (rack_flow.md).
func (s *Service) RackList(
	ctx context.Context,
	req *connect.Request[stockv1.RackListRequest],
) (*connect.Response[stockv1.RackListResponse], error) {
	msg := req.Msg
	filter := msg.GetFilter()
	db := s.db.WithContext(ctx)

	where := "r.warehouse_id = ?"
	args := []any{msg.GetWarehouseId()}

	q := strings.ToLower(strings.TrimSpace(filter.GetQ()))
	if q != "" {
		where += " AND lower(r.name) LIKE ?"
		args = append(args, "%"+q+"%")
	}

	if filter.GetEmptyOnly() {
		where += " AND f.sku_sum = 0"
	}

	from := " FROM stock_racks r " + rackFiguresSQL + " WHERE " + where

	var total int64

	err := db.Raw("SELECT COUNT(*)"+from, args...).Scan(&total).Error
	if err != nil {
		return nil, dbError(err)
	}

	page := max(msg.GetPage().GetPage(), 1)
	limit := max(msg.GetPage().GetLimit(), 1)

	order := rackOrder(msg.GetSort())
	orderArgs := []any{}

	if q != "" {
		order = "(lower(r.name) = ?) DESC, " + order
		orderArgs = append(orderArgs, q)
	}

	type rackRow struct {
		ID          uint64
		WarehouseID uint64
		Name        string
		ImageURL    *string `gorm:"column:image_url"`
		CreatedAt   time.Time
		SkuCount    uint64
		SkuSum      uint64
	}

	rows := []rackRow{}

	err = db.Raw(
		"SELECT r.id, r.warehouse_id, r.name, r.image_url, r.created_at, f.sku_count, f.sku_sum"+from+
			" ORDER BY "+order+" LIMIT ? OFFSET ?",
		append(append(args, orderArgs...), limit, (page-1)*limit)...,
	).Scan(&rows).Error
	if err != nil {
		return nil, dbError(err)
	}

	ids := make([]uint64, 0, len(rows))
	general := &commonv1.GeneralMapItem{MapData: map[uint64]*commonv1.GeneralItem{}}
	racks := &stockv1.RackRowMapItem{MapData: map[uint64]*stockv1.Rack{}}

	for _, r := range rows {
		ids = append(ids, r.ID)
		general.MapData[r.ID] = &commonv1.GeneralItem{Id: r.ID, Name: r.Name}
		racks.MapData[r.ID] = &stockv1.Rack{
			Id:          r.ID,
			WarehouseId: r.WarehouseID,
			Name:        r.Name,
			ImageUrl:    r.ImageURL,
			SkuCount:    r.SkuCount,
			SkuSum:      r.SkuSum,
			CreatedAt:   timestamppb.New(r.CreatedAt),
		}
	}

	items := []*stockv1.RackListResponseItem{}
	wantGeneral, wantRack := false, false

	for _, d := range msg.GetDataRequest() {
		wantGeneral = wantGeneral || d == stockv1.RackListDataType_RACK_LIST_DATA_TYPE_GENERAL
		wantRack = wantRack || d == stockv1.RackListDataType_RACK_LIST_DATA_TYPE_RACK
	}

	if wantGeneral {
		items = append(items, &stockv1.RackListResponseItem{D: &stockv1.RackListResponseItem_General{General: general}})
	}

	// Neither asked means the RACK slice, as every columnar list defaults.
	if wantRack || !wantGeneral {
		items = append(items, &stockv1.RackListResponseItem{D: &stockv1.RackListResponseItem_Rack{Rack: racks}})
	}

	return connect.NewResponse(&stockv1.RackListResponse{
		Items: items,
		Ids:   ids,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page,
			TotalPage:   uint32((uint64(total) + uint64(limit) - 1) / uint64(limit)),
			TotalItems:  uint64(total),
		},
	}), nil
}

// rackOrder is the requested sort with id as the last word. A count or a date reads newest/fullest first unless asked
// otherwise; a name reads A→Z.
func rackOrder(sort *stockv1.RackListFilterSort) string {
	direction := func(fallback string) string {
		switch sort.GetSortType() {
		case commonv1.CommonSortType_COMMON_SORT_TYPE_ASC:
			return "ASC"
		case commonv1.CommonSortType_COMMON_SORT_TYPE_DESC:
			return "DESC"
		}

		return fallback
	}

	byName := "lower(r.name) " + direction("ASC") + ", r.id"

	switch s := sort.GetS().(type) {
	case *stockv1.RackListFilterSort_Rack:
		switch s.Rack {
		case stockv1.RackRowSort_RACK_ROW_SORT_SKU_COUNT:
			return "f.sku_count " + direction("DESC") + ", r.id"
		case stockv1.RackRowSort_RACK_ROW_SORT_SKU_SUM:
			return "f.sku_sum " + direction("DESC") + ", r.id"
		case stockv1.RackRowSort_RACK_ROW_SORT_CREATED_AT:
			return "r.created_at " + direction("DESC") + ", r.id"
		case stockv1.RackRowSort_RACK_ROW_SORT_NAME:
			return byName
		}
	case *stockv1.RackListFilterSort_General:
		return byName
	}

	return "lower(r.name), r.id"
}
