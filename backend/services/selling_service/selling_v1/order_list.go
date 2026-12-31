package selling_v1

import (
	"context"
	"strings"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_marketplace"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// orderScopeFilter is the slice of a request's filter that OrderList and OrderStat SHARE — everything
// that changes WHICH ORDERS EXIST for the screen.
//
// It is an interface rather than a struct, and satisfied STRUCTURALLY by both `*OrderListFilter` and
// `*OrderStatFilter`, so there is no adapter to keep in step: drop one of these fields from either
// proto message and this stops compiling. A pair of hand-written converters is exactly where the two
// filters would quietly drift apart, which is the one failure this shared builder exists to prevent.
//
// `status` is deliberately NOT here. It is the list's TAB, and the stat GROUPS BY status — filtering
// the stat to one would leave every other tab's count at zero.
//
// Protobuf getters are nil-safe, so a request with no filter at all satisfies this and reads as
// "no filter" throughout.
type orderScopeFilter interface {
	GetProductId() uint64
	GetSearch() string
	GetShopId() uint64
	GetCreatedFromUnix() int64
	GetCreatedToUnix() int64
	GetCreatedByUserId() uint64
	GetSellerTeamId() uint64
	GetMarketplace() marketplacev1.Marketplace
	GetShipmentChannelId() uint64
	GetWarehouseId() uint64
	GetDateField() sellingv1.OrderDateField
	GetSettlementNotOpened() bool
	GetReprintLabel() bool
	GetTagIds() []uint64
	GetShipmentDeadline() sellingv1.OrderDeadlineWindow
}

// orderClock is the server's "now" for the ship-by deadline's windows (shipmentDeadlineWindow) — read ONCE per request
// and handed to scopedOrders, so a count and its pages (an export's batches too) judge every order against the same
// moment. A var only so a test can pin it (export_test.go, SetOrderClock).
var orderClock = time.Now

// A literal `%`, `_` or `\` typed into the search box must match ITSELF, not act as a wildcard.
// Without this, a lone "%" matches every order in the team — a search that silently returns everything
// reads as "no filter applied" rather than as a bad query.
var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// readsEveryTeam reports whether a read is scoped to the ROOT team, and so crosses every team
// (root-reads-every-teams-orders). The root team is the one scope only ROOT and ADMIN hold, so this is
// no new permission — it is the rule settlement's reports already use (isRootScope). Without it a root
// reader matched neither leg of the scope and got an empty list under its Team column.
//
// READS ONLY. A write scoped to the root team still names the order's own team or warehouse.
func readsEveryTeam(teamID uint64) bool {
	return teamID == san_auth.RootTeamID
}

// orderReaders is WHO READS AN ORDER, as one SQL condition on `orders` with the reader's team as @team — the scope every
// read of an order shares (OrderList, OrderStat, OrderExport, OrderCreatorList, OrderDetail):
//
//   - its SELLING team, that placed it;
//   - its WAREHOUSE, that ships it (#151);
//   - and, NARROWLY, the selling team's CONFIGURED RETURN WAREHOUSE — for the order in `return` or `return_completed`
//     only. The parcel comes back to the configured warehouse, not always the one it shipped from
//     (a-return-may-land-in-another-warehouse), read from team_return_configurations at the moment
//     (the-return-warehouse-is-read-when-the-return-happens), and that warehouse's crew has to find the order to accept
//     it. Before a return is claimed, and for every other order, it reads nothing of that team's.
//
// ⚠ `= ANY(ARRAY(subquery))`, NOT `IN (subquery)`. The array is computed once, as an InitPlan, so `team_id = ANY(…)` is
// an index condition and the three arms stay one BitmapOr over the team and warehouse indexes. `IN (subquery)` is a
// hashed SubPlan the planner can only FILTER with — a sequential scan of every order on every warehouse's list.
const orderReaders = `(team_id = @team OR warehouse_id = @team OR (status IN ('return', 'return_completed') AND ` +
	`team_id = ANY(ARRAY(SELECT c.team_id FROM team_return_configurations c WHERE c.warehouse_id = @team))))`

// scopedOrders builds the set of orders a team may see — the WHOLE set, before any status filter.
//
// It is shared by OrderList and OrderStat rather than written twice, and that is what makes the stat
// TRUE OF THE LIST: a scope or a filter that lived in only one of them would put a header above a
// table describing a different set of orders, which is worse than no header at all.
//
// `now` is the request's one reading of orderClock — what the ship-by deadline's windows are judged against.
func scopedOrders(query *gorm.DB, teamID uint64, filter orderScopeFilter, now time.Time) *gorm.DB {
	// BOTH SIDES (#151): the team that placed the order, or the warehouse shipping it. The latter is
	// the pick queue. And the return warehouse, for a return only — orderReaders. The root team reads every team's orders
	// and skips the clause.
	//
	// The parentheses are written explicitly even though GORM does not need them here — it wraps a
	// chained Where containing an OR before AND-ing the next one, so the generated SQL is already
	// `(team_id = ? OR warehouse_id = ?) AND status = ?`. (Verified against the emitted SQL, not
	// assumed.) They stay because the correctness of the status filter added later should be readable
	// from THIS line rather than resting on an ORM behaviour: precedence is what makes an OR-plus-
	// filter go wrong, and hand-built SQL a refactor away would not be so forgiving.
	if !readsEveryTeam(teamID) {
		query = query.Where(orderReaders, map[string]any{"team": teamID})
	}

	// Only orders carrying THIS product on a line (#159). An EXISTS subquery rather than a JOIN: a join
	// against a one-to-many would return the order once PER MATCHING LINE, so an order listing the same
	// product twice would appear twice and the paginated count would be wrong.
	if productID := filter.GetProductId(); productID != 0 {
		query = query.Where(
			"EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = orders.id AND oi.product_id = ?)",
			productID,
		)
	}

	// The shop the order was placed on. Meaningful to a selling team only — a warehouse holds no shops
	// and leaves this at 0.
	if shopID := filter.GetShopId(); shopID != 0 {
		query = query.Where("shop_id = ?", shopID)
	}

	// Free text over the customer's name, their phone, the marketplace ref, the tracking number, and the order id when
	// the term is all digits — orderSearchMatch.
	term := strings.TrimSpace(filter.GetSearch())
	if term != "" {
		clause, args := orderSearchMatch(term)
		query = query.Where(clause, args)
	}

	// The date window, inclusive on both ends. 0 on a side is an OPEN end, so a one-sided window ("everything since
	// March") is expressible rather than needing a far-future upper bound.
	//
	// WHICH DATE is the filter's choice (the-date-filter-switches-created-or-platform): when we wrote the row, by
	// default, or when the buyer ordered — or the first time the order entered a status (dateEnteredWindow). The column
	// is picked from a closed set here, never interpolated from input.
	from, to := filter.GetCreatedFromUnix(), filter.GetCreatedToUnix()

	if status, ok := dateFieldStatuses[filter.GetDateField()]; ok {
		query = dateEnteredWindow(query, status, from, to)
	} else {
		dateColumn := "created_at"
		if filter.GetDateField() == sellingv1.OrderDateField_ORDER_DATE_FIELD_PLATFORM_CREATED {
			dateColumn = "platform_created_at"
		}

		if from > 0 {
			query = query.Where(dateColumn+" >= ?", time.Unix(from, 0))
		}

		if to > 0 {
			query = query.Where(dateColumn+" <= ?", time.Unix(to, 0))
		}
	}

	// WHO TYPED IT IN. An order whose creator was never recorded (0) matches nobody: the guard is the
	// `> 0`, so a cleared picker is "anybody" and never "the unrecorded ones".
	if createdBy := filter.GetCreatedByUserId(); createdBy > 0 {
		query = query.Where("created_by_user_id = ?", createdBy)
	}

	// The warehouse's three filters (the-filter-gains-seller-marketplace-and-courier).
	if sellerTeam := filter.GetSellerTeamId(); sellerTeam > 0 {
		query = query.Where("team_id = ?", sellerTeam)
	}

	// A shop's marketplace never changes (a-shops-marketplace-and-team-are-fixed), so the order's shop answers it:
	// a subquery on shops, which live in this database.
	if marketplace := filter.GetMarketplace(); marketplace != marketplacev1.Marketplace_MARKETPLACE_UNSPECIFIED {
		query = query.Where("shop_id IN (SELECT id FROM shops WHERE marketplace = ?)", san_marketplace.ToText(marketplace))
	}

	// The courier, by its shipment channel id (shipment-channel-is-an-id-into-shipment-service).
	if courier := filter.GetShipmentChannelId(); courier > 0 {
		query = query.Where("shipment_channel_id = ?", courier)
	}

	// The seller list's warehouse filter — the building the order ships FROM. ANDed with the scope, so a warehouse
	// naming another warehouse here reads nothing rather than reaching orders it does not ship.
	if warehouseID := filter.GetWarehouseId(); warehouseID > 0 {
		query = query.Where("warehouse_id = ?", warehouseID)
	}

	// The orders whose settlement account never opened (a-missing-account-is-found-by-its-opened-at): NULL is "not yet".
	// Served by the partial index orders_settlement_not_opened_idx, which holds only those.
	if filter.GetSettlementNotOpened() {
		query = query.Where("settlement_opened_at IS NULL")
	}

	// PERLU CETAK ULANG (the-reprint-label-prototype-is-accepted): only the orders marked Cetak ulang label — the rule
	// written once as SQL (reprintLabelCondition), the twin of needsReprint.
	if filter.GetReprintLabel() {
		query = query.Where(reprintLabelCondition)
	}

	// BY TAG (the-order-tags-prototype-is-accepted): the orders carrying ANY of the picked order tags. An EXISTS, not a
	// join, for the reason the product filter gives — an order carrying two of the picked would otherwise be listed twice
	// and the count would be wrong. Per order it is a probe of `order_tag_links`' key (order_id, tag_id); a rare tag over
	// a big book is read from its own side by `order_tag_links_tag_idx` (tag_id, order_id) — measured in
	// order_tags_perf_test.go.
	if tagIDs := filter.GetTagIds(); len(tagIDs) > 0 {
		query = query.Where(
			"EXISTS (SELECT 1 FROM order_tag_links otl WHERE otl.order_id = orders.id AND otl.tag_id IN ?)",
			tagIDs,
		)
	}

	// BATAS KIRIM (the-warehouse-list-filters-by-ship-by-deadline) — shipmentDeadlineWindow.
	query = shipmentDeadlineWindow(query, filter.GetShipmentDeadline(), now)

	return query
}

// deadlineRunningStatuses are the statuses whose ship-by clock still RUNS — the parcel is still in the building. Handed
// over (shipping) or past it, or cancelled, an order has no live deadline: the twin of the frontend's `orderDeadline`
// (features/orders/deadline.ts), so the filter finds exactly the orders whose deadline cell shows.
var deadlineRunningStatuses = []string{orderStatusPending, orderStatusProcessed, orderStatusPicked, orderStatusPacked}

// shipmentDeadlineWindow narrows to the orders whose ship-by deadline (`platform_shipment_deadline`) falls in the
// window, among those whose clock still runs (deadlineRunningStatuses):
//
//	OVERDUE   before now                                   Terlewat
//	TODAY     from now to tomorrow 00:00, Asia/Jakarta     Hari ini — now itself is today, not overdue
//	LATER     from tomorrow 00:00, Asia/Jakarta, on        Besok & seterusnya
//
// An order with no deadline (NULL) is under none of them — every comparison with NULL is false. UNSPECIFIED narrows
// nothing. The day is Jakarta's (the-system-runs-on-jakarta-time): `wib`, as the export writes its dates.
func shipmentDeadlineWindow(query *gorm.DB, window sellingv1.OrderDeadlineWindow, now time.Time) *gorm.DB {
	if window == sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_UNSPECIFIED {
		return query
	}

	today := now.In(wib)
	tomorrow := time.Date(today.Year(), today.Month(), today.Day()+1, 0, 0, 0, 0, wib)

	query = query.Where("status IN ?", deadlineRunningStatuses)

	switch window {
	case sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_OVERDUE:
		return query.Where("platform_shipment_deadline < ?", now)
	case sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_TODAY:
		return query.
			Where("platform_shipment_deadline >= ?", now).
			Where("platform_shipment_deadline < ?", tomorrow)
	case sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_LATER:
		return query.Where("platform_shipment_deadline >= ?", tomorrow)
	}

	// A window this build does not know (the request's `defined_only` keeps one out) matches nothing rather than
	// everything: a filter the server cannot read must not read as "no filter".
	return query.Where("FALSE")
}

// dateFieldStatuses is each date the filter can read off the timeline, and the status it is the FIRST entry into
// (the-order-list-filters-by-seven-dates; the warehouse list's Pengemasan and Dibatalkan,
// the-warehouse-lists-date-has-a-type-per-status).
var dateFieldStatuses = map[sellingv1.OrderDateField]string{
	sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_PROCESSED: orderStatusProcessed,
	sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_PICKED:    orderStatusPicked,
	sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_PACKED:    orderStatusPacked,
	sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_SHIPPING:  orderStatusShipping,
	sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_COMPLETED: orderStatusCompleted,
	sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_RETURN:    orderStatusReturn,
	sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_CANCEL:    orderStatusCancel,
}

// dateEnteredWindow narrows to the orders whose FIRST row into `status` falls in the window: a timeline row into it,
// inside the window, with no earlier row into the same status. Driven from the timeline, so a week's window reads that
// week's rows. With no window at all it narrows nothing — every order, including those that never entered the status.
//
// An order bounced back into a status keeps the day it FIRST entered it; a row tied on the second is broken by id.
func dateEnteredWindow(query *gorm.DB, status string, from, to int64) *gorm.DB {
	if from <= 0 && to <= 0 {
		return query
	}

	clause := "orders.id IN (SELECT tl.order_id FROM order_timeline_logs tl WHERE tl.status = ?"
	args := []any{status}

	if from > 0 {
		clause += " AND tl.created_at >= ?"
		args = append(args, time.Unix(from, 0))
	}

	if to > 0 {
		clause += " AND tl.created_at <= ?"
		args = append(args, time.Unix(to, 0))
	}

	clause += " AND NOT EXISTS (SELECT 1 FROM order_timeline_logs e WHERE e.order_id = tl.order_id AND e.status = tl.status" +
		" AND (e.created_at, e.id) < (tl.created_at, tl.id)))"

	return query.Where(clause, args...)
}

// statusFilter narrows to the list's TAB: one `status`, or any of `statuses` — a tab that is more than one status, as the
// warehouse's Returns tab is `return` and `return_completed` together (the-warehouse-list-has-a-returns-tab). Both set
// AND together, like every other filter. OrderList and OrderExport share it, so the file holds exactly the tab's rows.
//
// `status IN (…)` stays on the status index as `status = ?` does; the request caps the list at the twelve statuses.
func statusFilter(query *gorm.DB, filter *sellingv1.OrderListFilter) *gorm.DB {
	status := orderStatusToText(filter.GetStatus())
	if status != "" {
		query = query.Where("status = ?", status)
	}

	statuses := make([]string, 0, len(filter.GetStatuses()))
	for _, s := range filter.GetStatuses() {
		text := orderStatusToText(s)
		if text != "" {
			statuses = append(statuses, text)
		}
	}

	if len(statuses) > 0 {
		query = query.Where("status IN ?", statuses)
	}

	return query
}

// orderListColumns is what a list row selects: the order, plus the facts it carries without its children — the unit
// count over its lines (the-warehouse-row-fills-from-shop-and-user-by-ids), when it entered its current status
// (a-filtered-status-shows-its-own-date) and, when the date filter reads a status, when it FIRST entered that one
// (the-order-list-filters-by-seven-dates). Each is one correlated lookup per row of the PAGE, on an index led by
// order_id: order_items_order_idx and order_timeline_logs_order_idx.
func orderListColumns(filter orderScopeFilter) (string, []any) {
	columns := "orders.*, " +
		"(SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = orders.id) AS item_quantity, " +
		"(SELECT MAX(tl.created_at) FROM order_timeline_logs tl WHERE tl.order_id = orders.id AND tl.status = orders.status) AS status_at, " +
		// Where a return of it goes (only-the-return-warehouse-accepts-a-return) — the team's one configuration row, by its
		// unique team index, so Receive a Return can say a parcel goes elsewhere.
		"COALESCE((SELECT c.warehouse_id FROM team_return_configurations c WHERE c.team_id = orders.team_id), 0) AS return_warehouse_id"

	status, ok := dateFieldStatuses[filter.GetDateField()]
	if !ok {
		return columns, nil
	}

	return columns + ", (SELECT MIN(te.created_at) FROM order_timeline_logs te WHERE te.order_id = orders.id AND te.status = ?) AS date_entered_at",
		[]any{status}
}

// OrderList returns the scoped team's orders, newest first, paginated. Summaries only — the lines
// come from OrderDetail.
func (s *Service) OrderList(
	ctx context.Context,
	req *connect.Request[sellingv1.OrderListRequest],
) (*connect.Response[sellingv1.OrderListResponse], error) {
	page := req.Msg.GetPage()

	teamID := req.Msg.GetTeamId()

	query := scopedOrders(
		s.db.WithContext(ctx).Model(&selling_service_models.Order{}),
		teamID,
		req.Msg.GetFilter(),
		orderClock(),
	)

	// One status, several, or all of them — the ONE filter the stat above this list does not share, because it
	// is the tab. Server-side because the list is PAGINATED: a client-side filter would narrow the
	// loaded page only, and the count would still be the unfiltered total.
	query = statusFilter(query, req.Msg.GetFilter())

	var total int64

	err := query.Count(&total).Error
	if err != nil {
		return nil, dbError(err)
	}

	var orders []selling_service_models.Order

	offset := int((page.GetPage() - 1) * page.GetLimit())

	// THE PAGE FIRST, THEN ITS FACTS. The bare page is chosen in a derived table, and only then are the unit count and
	// the status date (orderListColumns) computed — for the page's rows alone. Selected in one pass, each correlated
	// lookup also ran for every row the OFFSET skipped: 50 000 of them on a last page, about two-thirds of its 252 ms
	// (audits/services/selling_service/performances/OrderList.md). The sort is applied again outside because a derived
	// table promises no order.
	pageRows := query.
		Select("orders.*").
		Order(orderOrderClause(req.Msg.GetSort())).
		Offset(offset).
		Limit(int(page.GetLimit()))

	columns, columnArgs := orderListColumns(req.Msg.GetFilter())

	err = s.db.
		WithContext(ctx).
		Table("(?) AS orders", pageRows).
		Select(columns, columnArgs...).
		Order(orderOrderClause(req.Msg.GetSort())).
		Find(&orders).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	// A money sort ranks the page by the seller's money, so a reader who may not see it on a row is refused
	// (refuseMoneySortOfOthers, a-warehouse-sees-no-seller-money) — as the order metrics refuse a warehouse's.
	err = refuseMoneySortOfOthers(req.Msg.GetSort(), teamID, orders)
	if err != nil {
		return nil, err
	}

	// The page's buyers and addresses — one read for the page (attachAddresses).
	err = attachAddresses(s.db.WithContext(ctx), orders)
	if err != nil {
		return nil, dbError(err)
	}

	items, ids := orderListItems(orders, req.Msg.GetDataRequest(), teamID)

	// The page's tags — one read for the page (orderTagsOf).
	err = withListTags(s.db.WithContext(ctx), items)
	if err != nil {
		return nil, dbError(err)
	}

	return connect.NewResponse(&sellingv1.OrderListResponse{
		Items: items,
		Ids:   ids,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page.GetPage(),
			TotalPage:   totalPages(total, page.GetLimit()),
			TotalItems:  uint64(total),
		},
	}), nil
}
