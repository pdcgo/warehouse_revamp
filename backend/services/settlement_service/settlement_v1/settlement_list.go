package settlement_v1

import (
	"context"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
)

// OrderSettlementList serves the list screen — one row per order, ranked by loss by default.
//
// ⚠ "Ranked by loss" is the reason the screen exists, so it is the DEFAULT sort rather than an option
// somebody has to find. A residual balance is normal and nothing will ever clear it, so the only
// useful question the list answers is *which orders lost the most*.
func (s *Service) OrderSettlementList(
	ctx context.Context,
	req *connect.Request[settlementv1.OrderSettlementListRequest],
) (*connect.Response[settlementv1.OrderSettlementListResponse], error) {
	msg := req.Msg
	filter := msg.GetFilter()

	query := s.db.WithContext(ctx).
		Model(&settlement_service_models.OrderSettlement{}).
		Where("team_id = ?", msg.GetTeamId())

	if filter.GetShopId() != 0 {
		query = query.Where("shop_id = ?", filter.GetShopId())
	}

	// The period narrows on when the ACCOUNT last moved, which is what a person means by "January's
	// settlements" — not when the order was placed, which settlement does not know.
	//
	// ⚠ `updated_at` is an INSTANT, so its day bounds are Jakarta midnights (the-system-runs-on-jakarta-time) — a
	// day parsed as UTC midnight would move the boundary to 07:00 WIB. The session's zone cannot carry this one: the
	// bound is a Go time, compared as an absolute instant.
	if raw := filter.GetFrom(); raw != "" {
		from, err := parseJakartaDay(raw)
		if err != nil {
			return nil, err
		}

		query = query.Where("updated_at >= ?", from)
	}

	if raw := filter.GetTo(); raw != "" {
		to, err := parseJakartaDay(raw)
		if err != nil {
			return nil, err
		}

		// Inclusive at both ends, so a single-day range is `from == to` and returns that day.
		query = query.Where("updated_at < ?", to.AddDate(0, 0, 1))
	}

	if q := filter.GetQ(); q != "" {
		// The only text this ledger holds about an order is its id — settlement keys on OUR order id
		// and never sees the marketplace's reference, so there is nothing else to match on.
		query = query.Where("CAST(order_id AS TEXT) LIKE ?", "%"+q+"%")
	}

	// The tab row narrows the SAME filtered query, so the count, the page and the sums below all read it
	// (#the-settlement-list-prototype-is-accepted). Semua adds nothing.
	tab := tabClause(filter.GetTab())
	if tab != "" {
		query = query.Where(tab)
	}

	var total int64

	err := query.Count(&total).Error
	if err != nil {
		return nil, dbError(err)
	}

	// ⚠ THE TOTALS ARE THE WHOLE FILTERED SET, NOT THIS PAGE. The summary above the list describes
	// the period; one that changed as you turned pages would be reporting the page, which nobody
	// asked about.
	//
	// ⚠ AND THE SUMS SKIP AN UNRECORDED SALE. An account with `initial_total = 0` holds only payouts,
	// so its balance is positive — summing it would shrink the loss by money that was never a gain.
	// It is counted instead, so the screen can say how many it left out.
	//
	// The deductions' sum rides beside them, over the same accounts, so the summary's *Received* can leave the create
	// deductions out exactly as each row's does (an-order-carries-its-marketplace-deductions).
	var totals struct {
		InitialTotal   float64
		DeductionTotal float64
		LastBalance    float64
		Unrecorded     int64
	}

	err = query.
		Session(&gorm.Session{}).
		Select(
			"COALESCE(SUM(initial_total) FILTER (WHERE " + recordedSale + "), 0) AS initial_total, " +
				"COALESCE(SUM(deduction_total) FILTER (WHERE " + recordedSale + "), 0) AS deduction_total, " +
				"COALESCE(SUM(last_balance) FILTER (WHERE " + recordedSale + "), 0) AS last_balance, " +
				"COUNT(*) FILTER (WHERE NOT " + recordedSale + ") AS unrecorded",
		).
		Scan(&totals).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	page := msg.GetPage()
	limit := page.GetLimit()
	offset := (page.GetPage() - 1) * limit

	var rows []settlement_service_models.OrderSettlement

	err = query.
		Session(&gorm.Session{}).
		Order(sortClause(msg.GetSort())).
		Limit(int(limit)).
		Offset(int(offset)).
		Find(&rows).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	// The guideline's list shape: `ids` carries the ORDER, and the map slices carry the data. The
	// caller asks for the slices it needs, so a picker and a table share one RPC without either
	// paying for the other's columns.
	ids := make([]uint64, 0, len(rows))
	settlements := make(map[uint64]*settlementv1.OrderSettlement, len(rows))

	for i := range rows {
		ids = append(ids, rows[i].OrderID)
		settlements[rows[i].OrderID] = settlementToProto(&rows[i])
	}

	items := []*settlementv1.OrderSettlementListResponseItem{}

	for _, want := range msg.GetDataRequest() {
		if want == settlementv1.OrderSettlementListDataType_ORDER_SETTLEMENT_LIST_DATA_TYPE_SETTLEMENT {
			items = append(items, &settlementv1.OrderSettlementListResponseItem{
				D: &settlementv1.OrderSettlementListResponseItem_Settlement{
					Settlement: &settlementv1.OrderSettlementMapItem{MapData: settlements},
				},
			})
		}
	}

	// A caller that asked for nothing still gets the accounts. The alternative is an empty screen
	// whenever a client forgets the enum, which reads as "this team has never settled anything".
	if len(items) == 0 {
		items = append(items, &settlementv1.OrderSettlementListResponseItem{
			D: &settlementv1.OrderSettlementListResponseItem_Settlement{
				Settlement: &settlementv1.OrderSettlementMapItem{MapData: settlements},
			},
		})
	}

	return connect.NewResponse(&settlementv1.OrderSettlementListResponse{
		Items: items,
		Ids:   ids,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page.GetPage(),
			TotalPage:   totalPages(total, limit),
			TotalItems:  uint64(total),
		},
		TotalInitialTotal:   totals.InitialTotal,
		TotalLastBalance:    totals.LastBalance,
		TotalUnrecorded:     uint64(totals.Unrecorded),
		TotalDeductionTotal: totals.DeductionTotal,
	}), nil
}

// sortClause maps the proto's sort selection to SQL (#the-settlement-list-sorts-by-its-headings).
//
// The direction applies to the NAMED measure, and an unspecified one is DESC — the largest first. So
// the default, LOSS DESC, is the biggest loss first, which in the sign convention is `last_balance ASC`:
// a loss is a negative balance, and the worst order is the smallest number.
//
// Under a money measure an UNRECORDED sale (`initial_total = 0`) sorts last whichever way — its figures
// are not real, so it may not lead the ranking in either direction. `order_id` breaks every tie, so
// rows of equal value keep one order across pages.
//
// ⚠ "unrecorded" is a TOLERANCE test on a double (recordedSale), never `= 0`: every posted change is stored exact
// (the-backend-never-rounds-money), so a sale and a part-cancel of fractions can net to float dust. The list's sums
// skip the same accounts by the same test.
func sortClause(sort *settlementv1.OrderSettlementListFilterSort) string {
	desc := sort.GetSortType() != commonv1.CommonSortType_COMMON_SORT_TYPE_ASC

	direction := "ASC"
	if desc {
		direction = "DESC"
	}

	const unrecordedLast = "(NOT " + recordedSale + ") ASC, "
	tiebreak := ", order_id " + direction

	switch sort.GetSort() {
	case settlementv1.OrderSettlementSort_ORDER_SETTLEMENT_SORT_ORDER_ID:
		// An order id is real whether or not the sale was recorded, so nothing is pushed down here.
		return "order_id " + direction
	case settlementv1.OrderSettlementSort_ORDER_SETTLEMENT_SORT_INITIAL_TOTAL:
		return unrecordedLast + "initial_total " + direction + tiebreak
	case settlementv1.OrderSettlementSort_ORDER_SETTLEMENT_SORT_RECEIVED:
		// What reached us — every row but the estimate: the sale's rows AND the create deductions
		// (an-order-carries-its-marketplace-deductions), each kept beside the balance so this stays a one-row read.
		return unrecordedLast + "(last_balance + initial_total + deduction_total) " + direction + tiebreak
	default:
		// Loss — `−last_balance`, so its direction is the balance's reversed. Unspecified lands here.
		balance := "ASC"
		if !desc {
			balance = "DESC"
		}

		return unrecordedLast + "last_balance " + balance + tiebreak
	}
}

// recordedSale is the SQL test for an account whose sale was recorded: `initial_total` is not zero within the tolerance
// (san_money.ZeroBelow).
const recordedSale = "abs(initial_total) >= " + san_money.ZeroBelow

// paidOut is the SQL test for an account with a PAYOUT: a live `fund` row of the order — not itself a reversal
// (`reverses_id IS NULL`) and not reversed by a later row (a-correction-is-a-new-row: a reversal is a new row pointing
// BACK at the one it undoes, and a row is reversed once). A payout reversed in full is no payout
// (#the-settlement-list-prototype-is-accepted), so its order is back in *Belum cair*. Any other entry — an ads fee, a
// marketplace adjustment — is not a payout. The same reading as the ledger's live sale (`hasLiveInitialTotal`).
//
// ⚠ `fund.team_id = order_settlements.team_id` changes no answer — an order's rows are its account's team's (a post on
// another team's account is errWrongTeam, a shop move stays in the team) — but it is what keeps the read to ONE team:
// the planner turns the EXISTS into a hash semi/anti join, and without the equality its hash side is EVERY team's
// payout rows. With it the team's constant reaches the log scan (measured at 100 000 orders a team, two teams: the
// Belum cair count 240 → 102 ms; settlement_list_tab_perf_test.go). An `OFFSET 0` fence (a per-order probe) was
// ~100× slower.
//
// `postedBy` BOUNDS IT TO A PAST DAY (#450, OrderSettlementAwaitingAsOf): "" reads every row — the tab, now — and a SQL
// date expression reads only the rows POSTED on or before it, the payout and its reversal alike
// (posted-on-buckets-the-report): a payout posted after the day was not one yet, and a reversal posted after it had not
// yet taken it back. One rule, so the tab and its past cannot read a payout two ways.
func paidOutBy(postedBy string) string {
	fundBound, undoBound := "", ""
	if postedBy != "" {
		fundBound = " AND fund.posted_on <= " + postedBy
		undoBound = " AND undo.posted_on <= " + postedBy
	}

	return "EXISTS (SELECT 1 FROM settlement_logs fund" +
		" WHERE fund.order_id = order_settlements.order_id" +
		" AND fund.team_id = order_settlements.team_id" +
		" AND fund.settlement_type = '" + typeFund + "'" +
		" AND fund.reverses_id IS NULL" + fundBound +
		" AND NOT EXISTS (SELECT 1 FROM settlement_logs undo WHERE undo.reverses_id = fund.id" + undoBound + "))"
}

// paidOut is the payout rule over the log as it stands — the tab row's.
var paidOut = paidOutBy("")

// awaitingClause is *Belum cair* — a recorded sale with no payout — over the rows posted by `postedBy` ("" = every
// row, see paidOutBy): the tab row's own (tabClause) and the tab at a past day's end (OrderSettlementAwaitingAsOf),
// over any relation named `order_settlements` that carries `order_id`, `team_id` and `initial_total`.
func awaitingClause(postedBy string) string {
	return "(" + recordedSale + ") AND NOT " + paidOutBy(postedBy)
}

// tabClause is the ONE SQL rule for the list's tab row (#the-settlement-list-prototype-is-accepted) — "" for Semua.
// Besides Semua an order sits in at most one tab, checked in this order: no recorded sale → *Tanpa harga jual*; a
// recorded sale with no payout → *Belum cair*; else the balance's sign → *minus* / *plus*. A balance that is zero
// within the tolerance (san_money.ZeroBelow, as recordedSale) is in Semua only. The stories' copy of the rule is
// `pages/order-settlement/settlementTab.ts`.
func tabClause(tab settlementv1.OrderSettlementListTab) string {
	switch tab {
	case settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_UNRECORDED:
		return "NOT (" + recordedSale + ")"
	case settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_AWAITING:
		return awaitingClause("")
	case settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_MINUS:
		return "(" + recordedSale + ") AND " + paidOut + " AND last_balance <= -" + san_money.ZeroBelow
	case settlementv1.OrderSettlementListTab_ORDER_SETTLEMENT_LIST_TAB_PLUS:
		return "(" + recordedSale + ") AND " + paidOut + " AND last_balance >= " + san_money.ZeroBelow
	default:
		return ""
	}
}
