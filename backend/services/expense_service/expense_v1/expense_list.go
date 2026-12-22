package expense_v1

import (
	"context"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_service_models"
)

// ExpenseList returns a team's costs for a PERIOD, newest first, with per-kind totals (#168).
//
// The team_id clause IS the scope check — one team can never read another's costs by id, which
// matters more here than on most lists: this is the money.
func (s *Service) ExpenseList(
	ctx context.Context,
	req *connect.Request[expensev1.ExpenseListRequest],
) (*connect.Response[expensev1.ExpenseListResponse], error) {
	page := req.Msg.GetPage()

	filtered, err := s.filtered(ctx, req.Msg)
	if err != nil {
		return nil, err
	}

	var total int64

	err = filtered.Count(&total).Error
	if err != nil {
		return nil, costErr(err)
	}

	var rows []expense_service_models.ExpenseRecord

	err = filtered.
		Order(expenseOrderClause(req.Msg.GetSort())).
		Offset(pageOffset(page)).
		Limit(int(page.GetLimit())).
		Find(&rows).
		Error
	if err != nil {
		return nil, costErr(err)
	}

	// Each expense on the page says what it counts for after its adjustments — wherever they sit in the list, on this
	// page or another — so Batalkan knows the whole of what is left.
	expenseIDs := make([]uint64, 0, len(rows))
	for i := range rows {
		if rows[i].AdjustsExpenseID == 0 {
			expenseIDs = append(expenseIDs, rows[i].ID)
		}
	}

	adjusted, err := adjustedSums(s.db.WithContext(ctx), expenseIDs)
	if err != nil {
		return nil, costErr(err)
	}

	items, ids := expenseListItems(rows, adjusted, req.Msg.GetDataRequest())

	// The card strip's figures — none while a phone's statistics are shut or the export walks the pages (skip_totals).
	var totals *expensev1.ExpenseTotals
	if !req.Msg.GetSkipTotals() {
		totals, err = s.stripTotals(ctx, req.Msg)
		if err != nil {
			return nil, err
		}
	}

	return connect.NewResponse(&expensev1.ExpenseListResponse{
		Items:    items,
		Ids:      ids,
		PageInfo: pageInfo(page, total),
		Totals:   totals,
	}), nil
}

// expenseOrderClause maps a ListFilterSort to a safe "column DIR, id DESC" ORDER BY (columns are a
// fixed whitelist). Default is by the date the cost BELONGS TO, newest first — somebody entering last
// month's payroll today expects it to sort with last month, and id breaks the tie for a stable order.
func expenseOrderClause(sort *expensev1.ExpenseListFilterSort) string {
	col := "occurred_at"
	dir := "DESC"

	if sort != nil {
		if sort.GetSortType() == commonv1.CommonSortType_COMMON_SORT_TYPE_ASC {
			dir = "ASC"
		}

		switch s := sort.GetS().(type) {
		case *expensev1.ExpenseListFilterSort_General:
			if s.General == commonv1.GeneralSort_GENERAL_SORT_NAME {
				col = "note"
			}
		case *expensev1.ExpenseListFilterSort_Expense:
			switch s.Expense {
			case expensev1.ExpenseRowSort_EXPENSE_ROW_SORT_OCCURRED_AT:
				col = "occurred_at"
			case expensev1.ExpenseRowSort_EXPENSE_ROW_SORT_AMOUNT:
				col = "amount"
			case expensev1.ExpenseRowSort_EXPENSE_ROW_SORT_CREATED_AT:
				col = "created_at"
			}
		}
	}

	return col + " " + dir + ", id DESC"
}

// expenseRowItem is the EXPENSE (row) slice for one record — an expense with its net, or an adjustment.
func expenseRowItem(c *expense_service_models.ExpenseRecord, adjusted map[uint64]float64) *expensev1.ExpenseRowItem {
	var net float64
	if c.AdjustsExpenseID == 0 {
		net = c.Amount + adjusted[c.ID]
	}

	return &expensev1.ExpenseRowItem{
		Id:               c.ID,
		TeamId:           c.TeamID,
		ShopId:           c.ShopID,
		Kind:             expensev1.ExpenseKind(c.Kind),
		Amount:           c.Amount,
		OccurredAt:       c.OccurredAt.Format(dateLayout),
		Note:             c.Note,
		CreatedBy:        c.CreatedBy,
		CreatedAtUnix:    c.CreatedAt.Unix(),
		AdjustsExpenseId: c.AdjustsExpenseID,
		NetAmount:        net,
		FinanceAccountId: c.FinanceAccountID,
		// The "by Root team" badge beside who recorded it (an-override-shows-a-platform-badge).
		IsOverride: c.IsOverride,
		// Group › Type on the row; UNSPECIFIED (*Tanpa jenis*) on a row from before the types.
		Type: expensev1.ExpenseType(c.Type),
		// The door: ACCOUNT_PAGE for a Setor / Tarik Modal made on the account page (*Dicatat di halaman akun*).
		Origin: expensev1.ExpenseOrigin(c.Origin),
	}
}

// expenseListItems builds the response slices for the requested data types (defaulting to the EXPENSE
// row slice) plus the sorted id list, from rows already in display order.
func expenseListItems(
	rows []expense_service_models.ExpenseRecord,
	adjusted map[uint64]float64,
	types []expensev1.ExpenseListDataType,
) ([]*expensev1.ExpenseListResponseItem, []uint64) {
	if len(types) == 0 {
		types = []expensev1.ExpenseListDataType{expensev1.ExpenseListDataType_EXPENSE_LIST_DATA_TYPE_EXPENSE}
	}

	ids := make([]uint64, 0, len(rows))
	for i := range rows {
		ids = append(ids, rows[i].ID)
	}

	items := make([]*expensev1.ExpenseListResponseItem, 0, len(types))
	for _, t := range types {
		switch t {
		case expensev1.ExpenseListDataType_EXPENSE_LIST_DATA_TYPE_GENERAL:
			m := make(map[uint64]*commonv1.GeneralItem, len(rows))
			for i := range rows {
				m[rows[i].ID] = &commonv1.GeneralItem{Id: rows[i].ID, Name: rows[i].Note}
			}
			items = append(items, &expensev1.ExpenseListResponseItem{
				D: &expensev1.ExpenseListResponseItem_General{General: &commonv1.GeneralMapItem{MapData: m}},
			})
		case expensev1.ExpenseListDataType_EXPENSE_LIST_DATA_TYPE_EXPENSE:
			m := make(map[uint64]*expensev1.ExpenseRowItem, len(rows))
			for i := range rows {
				m[rows[i].ID] = expenseRowItem(&rows[i], adjusted)
			}
			items = append(items, &expensev1.ExpenseListResponseItem{
				D: &expensev1.ExpenseListResponseItem_Expense{Expense: &expensev1.ExpenseRowMapItem{MapData: m}},
			})
		}
	}

	return items, ids
}

// filtered builds the WHERE the LIST reads — every filter, the group and the type (Jenis) included.
//
// One place, because the LIST and the TOTALS must agree about what the period contains. Two copies of
// a date range is how a total starts describing a different set of rows than the table under it.
func (s *Service) filtered(ctx context.Context, msg *expensev1.ExpenseListRequest) (*gorm.DB, error) {
	return s.filteredBy(ctx, msg, true)
}

// filteredBy is `filtered` with Jenis (the group and the type) applied or left out. The TOTALS leave it out: Biaya's card
// strip counts the period and every filter BUT Jenis, so every group keeps its figure while one is chosen
// (the-expenses-list-takes-the-list-shape, its accepted README point 5) — the chosen one's own figure is its by_kind /
// by_type entry. Every other filter is the same code for both reads.
func (s *Service) filteredBy(ctx context.Context, msg *expensev1.ExpenseListRequest, jenis bool) (*gorm.DB, error) {
	query, err := s.teamPeriod(ctx, msg)
	if err != nil {
		return nil, err
	}

	filter := msg.GetFilter()

	if jenis {
		if kind := filter.GetKind(); kind != expensev1.ExpenseKind_EXPENSE_KIND_UNSPECIFIED {
			query = query.Where("kind = ?", int32(kind))
		}

		// ONE TYPE of a group (expense-types-sit-under-groups) — an adjustment carries its expense's, so the correction
		// stays with the mistake here too.
		if t := filter.GetType(); t != expensev1.ExpenseType_EXPENSE_TYPE_UNSPECIFIED {
			query = query.Where("type = ?", int32(t))
		}
	}

	if shop := filter.GetShopId(); shop != 0 {
		query = query.Where("shop_id = ?", shop)
	}

	// THE ACCOUNT THAT PAID (Dibayar dari) — an adjustment carries its expense's account
	// (a-correction-follows-the-expenses-account), so the correction is found with the mistake; an expense made before
	// Paid from holds 0 and is found only with no account picked.
	if account := filter.GetFinanceAccountId(); account != 0 {
		query = query.Where("finance_account_id = ?", account)
	}

	// WORDS IN THE NOTE — an expense and its corrections MATCH TOGETHER: the words found in the expense's note or in any
	// correction's note bring the expense and every correction of it (each row's expense is its own id, or the id it
	// adjusts), so a figure never counts half an expense. ILIKE: case-insensitive; the term's own wildcards neutralised.
	if words := strings.TrimSpace(filter.GetSearch()); words != "" {
		matched, err := s.teamPeriod(ctx, msg)
		if err != nil {
			return nil, err
		}

		matched = matched.
			Select(expenseOfRow).
			Where(`note ILIKE ? ESCAPE '\'`, "%"+escapeLike(words)+"%")

		query = query.Where(expenseOfRow+" IN (?)", matched)
	}

	return query, nil
}

// expenseOfRow is the expense a row belongs to — its own id, or the expense an adjustment corrects. Indexed per team by
// expense 00010 (expense_records_team_expense_idx): keep the two expressions identical, or the planner stops using it.
const expenseOfRow = "(CASE WHEN adjusts_expense_id > 0 THEN adjusts_expense_id ELSE id END)"

// escapeLike neutralises LIKE wildcards so a search for "%" does not match every note.
func escapeLike(q string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(q)
}

// teamPeriod is the team and the period — the scope every read here starts from.
func (s *Service) teamPeriod(ctx context.Context, msg *expensev1.ExpenseListRequest) (*gorm.DB, error) {
	query := s.db.
		WithContext(ctx).
		Model(&expense_service_models.ExpenseRecord{}).
		// EVERY row — the expenses AND the adjustments that correct them. An adjustment carries its expense's day,
		// kind and shop, so a period, a kind or a shop takes the correction wherever it takes the mistake, and the
		// month's list shows the two together (an-adjustment-counts-on-the-day-it-fixes).
		Where("team_id = ?", msg.GetTeamId())

	filter := msg.GetFilter()

	// THE PERIOD, inclusive at both ends. Server-side, because the list is paginated: a client-side
	// date filter narrows the loaded page only and leaves the totals beside it unfiltered.
	if raw := filter.GetFrom(); raw != "" {
		from, err := parseDate(raw)
		if err != nil {
			return nil, costErr(err)
		}

		query = query.Where("occurred_at >= ?", from)
	}

	if raw := filter.GetTo(); raw != "" {
		to, err := parseDate(raw)
		if err != nil {
			return nil, costErr(err)
		}

		// `occurred_at` is a DATE, so an inclusive upper bound needs no end-of-day arithmetic — the
		// comparison is date to date.
		query = query.Where("occurred_at <= ?", to)
	}

	return query, nil
}

type kindTotalRow struct {
	Kind  int32
	Type  int32
	Total float64
}

// totals sums the WHOLE filtered period, never the page — every filter, Jenis included (ExpenseDaily's footer, which
// must equal its buckets).
//
// A page total is a different number wearing the same label: it changes when somebody picks a
// different page size, and it is wrong in a way the reader cannot see. Same split RevenueTotals uses
// (#78), and the same test to prove it — ask for a page smaller than the data.
func (s *Service) totals(ctx context.Context, msg *expensev1.ExpenseListRequest) (*expensev1.ExpenseTotals, error) {
	return s.totalsBy(ctx, msg, true)
}

// stripTotals is ExpenseList's `totals` — Biaya's card strip: every filter BUT Jenis (filteredBy), so every group keeps
// its figure while one is chosen (the-expenses-list-takes-the-list-shape, its accepted README point 5).
func (s *Service) stripTotals(ctx context.Context, msg *expensev1.ExpenseListRequest) (*expensev1.ExpenseTotals, error) {
	return s.totalsBy(ctx, msg, false)
}

func (s *Service) totalsBy(ctx context.Context, msg *expensev1.ExpenseListRequest, jenis bool) (*expensev1.ExpenseTotals, error) {
	query, err := s.filteredBy(ctx, msg, jenis)
	if err != nil {
		return nil, err
	}

	var rows []kindTotalRow

	err = query.
		// Every row counts: an adjustment's signed amount IS the correction, so the sum is the corrected figure, and the
		// list above shows each row it is made of. One sum per (group, type) — the few cells the card is made of.
		Select("kind, type, COALESCE(SUM(amount), 0) AS total").
		Group("kind, type").
		Scan(&rows).
		Error
	if err != nil {
		return nil, costErr(err)
	}

	return foldTotals(rows), nil
}

// foldTotals turns the (group, type) sums into the month card (the-expense-types-prototype-is-accepted): each figure
// signed by its type's direction (signOf — money in minus), each flow apart (flowOf), and the month total the checklist's
// spending − money_in + capital (givens 17–22) — which is every group's net summed.
func foldTotals(rows []kindTotalRow) *expensev1.ExpenseTotals {
	out := expensev1.ExpenseTotals{
		ByKind:        make(map[int32]float64, len(rows)),
		ByType:        map[int32]float64{},
		ByKindUntyped: map[int32]float64{},
	}

	for _, r := range rows {
		t := expensev1.ExpenseType(r.Type)
		signed := r.Total * signOf(t)

		out.ByKind[r.Kind] += signed
		out.Total += signed

		if t == expensev1.ExpenseType_EXPENSE_TYPE_UNSPECIFIED {
			out.ByKindUntyped[r.Kind] += signed
		} else {
			out.ByType[r.Type] += signed
		}

		switch flowOf(t) {
		case flowMoneyIn:
			out.MoneyIn += r.Total
		case flowCapitalOut:
			out.Capital += r.Total
		case flowCapitalIn:
			out.Capital -= r.Total
		default:
			out.Spending += r.Total
		}
	}

	// A kind with nothing in the period is ABSENT rather than 0. Absent and zero read identically on a
	// summary card, and building the empty ones would mean this handler knowing the enum's members —
	// which would then need editing every time a kind is added.
	return &out
}
