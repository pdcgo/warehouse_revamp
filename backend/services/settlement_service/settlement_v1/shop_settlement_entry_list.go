package settlement_v1

import (
	"context"
	"strconv"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
)

// ShopSettlementEntryList implements [settlementv1connect.SettlementServiceHandler] — Shop Entries
// (the-shop-entries-page-is-accepted): the rows addressed to a SHOP and no order (an-entry-names-an-order-or-a-shop),
// which fold into the report like an order's and were listed on no screen.
//
// THE WINDOW IS THE LEARNED DAY — `posted_on`, a DATE the session stamps in Jakarta time
// (posted-on-buckets-the-report) — so the filter compares calendar days, never instants, and a shop's entries add up to
// what the report folded for it. The totals are the WHOLE filtered set, the report's own Received (every row but the
// withdrawals) and Withdrawn (−Σ withdrawals) — the-report-headline-is-position-to-date.
//
// Each row carries what the screen draws beside it: the row that reversed it (a row is reversed once,
// a-shop-entry-reverses-inline — the write is SettlementPost), the statement it came from (asked of the importer,
// StatementSources) and the poster's and uploader's names (UserNames). The root team reads every team's rows, as the
// report's reads do (scopeOf).
//
// THE SEARCH (shop-entries-search-the-reference) narrows the rows, the count and the totals alike: `q` matches the note
// or the order ref of the row's statement line — the importer names those rows (SettlementLogIDsByOrderRef), since the
// ref lives on its line, not here.
func (s *Service) ShopSettlementEntryList(
	ctx context.Context,
	req *connect.Request[settlementv1.ShopSettlementEntryListRequest],
) (*connect.Response[settlementv1.ShopSettlementEntryListResponse], error) {
	msg := req.Msg
	filter := msg.GetFilter()

	types := make([]string, 0, len(filter.GetSettlementTypes()))

	for _, kind := range filter.GetSettlementTypes() {
		text, ok := settlementTypeText[kind]
		// The sale and its cancel, and the order's create deductions, need an order — never a shop row (the proto refuses
		// them; a direct caller too).
		if !ok || isEstimateType(text) {
			return nil, connect.NewError(connect.CodeInvalidArgument, errUnknownType)
		}

		types = append(types, text)
	}

	// The search, trimmed — empty is no search (shop-entries-search-the-reference); refIDs is the importer's answer for
	// it, filled once the request is known to be valid.
	q := strings.TrimSpace(filter.GetQ())

	var refIDs []uint64

	// A fresh statement per query: the totals and the page must not share one GORM statement.
	scope := func() *gorm.DB {
		query := s.db.
			WithContext(ctx).
			Model(&settlement_service_models.SettlementLog{}).
			Where("order_id IS NULL")

		if msg.GetTeamId() != san_auth.RootTeamID {
			query = query.Where("team_id = ?", msg.GetTeamId())
		}

		if filter.GetShopId() != 0 {
			query = query.Where("shop_id = ?", filter.GetShopId())
		}

		if len(types) > 0 {
			query = query.Where("settlement_type IN ?", types)
		}

		if raw := filter.GetPostedFrom(); raw != "" {
			query = query.Where("posted_on >= ?", raw)
		}

		if raw := filter.GetPostedTo(); raw != "" {
			query = query.Where("posted_on <= ?", raw)
		}

		// THE SEARCH (shop-entries-search-the-reference): the note — an imported or synced row's note IS its statement
		// description — or a row the importer named by its line's order ref. Absent, the read is unchanged.
		if q != "" {
			like := "%" + escapeLike(q) + "%"

			if len(refIDs) > 0 {
				// A SUBQUERY, not `id = ANY(CAST(? AS bigint[]))`: Postgres hashes an ANY array only when it is a constant —
				// a custom plan — while the subquery is built once per run and hashed (`hashed SubPlan`) whether the cached
				// plan is custom or generic.
				query = query.Where(
					`(note ILIKE ? ESCAPE '\' OR id IN (SELECT unnest(CAST(? AS bigint[]))))`,
					like,
					bigintArray(refIDs),
				)
			} else {
				query = query.Where(`note ILIKE ? ESCAPE '\'`, like)
			}
		}

		return query
	}

	for _, raw := range []string{filter.GetPostedFrom(), filter.GetPostedTo()} {
		if raw == "" {
			continue
		}

		_, err := parseDate(raw)
		if err != nil {
			return nil, err
		}
	}

	// THE ORDER REF LIVES ON THE IMPORTER'S LINE, never on the row, so the importer names the rows it matches — one ask,
	// scoped to the same team and shop, before the two reads below share its answer.
	if q != "" {
		ids, err := s.statements.SettlementLogIDsByOrderRef(ctx, msg.GetTeamId(), filter.GetShopId(), q)
		if err != nil {
			return nil, connect.NewError(connect.CodeUnavailable, err)
		}

		refIDs = ids
	}

	// ONE PASS for the three figures over the whole filtered set — never the page.
	var totals struct {
		Entries   int64
		Received  float64
		Withdrawn float64
	}

	err := scope().
		Select(
			"COUNT(*) AS entries, " +
				"COALESCE(SUM(change) FILTER (WHERE settlement_type <> '" + typeWithdrawal + "'), 0) AS received, " +
				"COALESCE(-SUM(change) FILTER (WHERE settlement_type = '" + typeWithdrawal + "'), 0) AS withdrawn",
		).
		Scan(&totals).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	page := msg.GetPage()
	limit := page.GetLimit()
	offset := (page.GetPage() - 1) * limit

	var rows []settlement_service_models.SettlementLog

	if totals.Entries > 0 {
		// Newest learned first; the id breaks a day's ties, so a page never reshuffles.
		err = scope().
			Order("posted_on DESC").
			Order("id DESC").
			Limit(int(limit)).
			Offset(int(offset)).
			Find(&rows).
			Error
		if err != nil {
			return nil, dbError(err)
		}
	}

	entries, err := s.shopEntries(ctx, msg.GetTeamId(), rows)
	if err != nil {
		return nil, err
	}

	// THE SHOP BALANCE TODAY (shop-entries-show-the-shop-balance): the shops' accounts, summed over the shops in the
	// filter — the picked one, or every shop the scope reads. Never narrowed by the kind, the window or the search: the
	// accounts hold today's balance, whatever rows the page lists. One account per shop, so the read is as small as the
	// team's shop list (`shop_settlements_team_idx`; the primary key for one shop).
	shopBalance, err := s.shopBalanceTotal(ctx, msg.GetTeamId(), filter.GetShopId())
	if err != nil {
		return nil, dbError(err)
	}

	ids := make([]uint64, 0, len(rows))
	for i := range rows {
		ids = append(ids, rows[i].ID)
	}

	return connect.NewResponse(&settlementv1.ShopSettlementEntryListResponse{
		// One slice: a caller that asked for nothing still gets the rows, as OrderSettlementList answers.
		Items: []*settlementv1.ShopSettlementEntryListResponseItem{{
			D: &settlementv1.ShopSettlementEntryListResponseItem_Entry{
				Entry: &settlementv1.ShopSettlementEntryMapItem{MapData: entries},
			},
		}},
		Ids: ids,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page.GetPage(),
			TotalPage:   totalPages(totals.Entries, limit),
			TotalItems:  uint64(totals.Entries),
		},
		TotalReceived:    totals.Received,
		TotalWithdrawn:   totals.Withdrawn,
		TotalShopBalance: shopBalance,
	}), nil
}

// shopBalanceTotal is Σ `shop_settlements.last_balance` over the shops a ShopSettlementEntryList reads: the team's (the
// root team: every team's), narrowed to one shop when one is picked — the same scope the rows are read under.
func (s *Service) shopBalanceTotal(ctx context.Context, teamID, shopID uint64) (float64, error) {
	query := s.db.
		WithContext(ctx).
		Model(&settlement_service_models.ShopSettlement{})

	if teamID != san_auth.RootTeamID {
		query = query.Where("team_id = ?", teamID)
	}

	if shopID != 0 {
		query = query.Where("shop_id = ?", shopID)
	}

	var total float64

	err := query.
		Select("COALESCE(SUM(last_balance), 0)").
		Scan(&total).
		Error

	return total, err
}

// shopEntries dresses a page of rows: who reversed each (one read by `reverses_id`), the statement each came from (one
// ask of the importer) and every name (one ask of the user read).
func (s *Service) shopEntries(
	ctx context.Context,
	teamID uint64,
	rows []settlement_service_models.SettlementLog,
) (map[uint64]*settlementv1.ShopSettlementEntry, error) {
	out := make(map[uint64]*settlementv1.ShopSettlementEntry, len(rows))
	if len(rows) == 0 {
		return out, nil
	}

	ids := make([]uint64, 0, len(rows))
	for i := range rows {
		ids = append(ids, rows[i].ID)
	}

	var reversals []struct {
		ID         uint64
		ReversesID uint64
	}

	err := s.db.
		WithContext(ctx).
		Model(&settlement_service_models.SettlementLog{}).
		Select("id, reverses_id").
		Where("reverses_id IN ?", ids).
		Scan(&reversals).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	reversedBy := make(map[uint64]uint64, len(reversals))
	for _, r := range reversals {
		reversedBy[r.ReversesID] = r.ID
	}

	// Only an imported row has a line to ask about — a file's, or a synced transaction's.
	imported := make([]uint64, 0, len(rows))

	for i := range rows {
		if importedSource(rows[i].SourceType) {
			imported = append(imported, rows[i].ID)
		}
	}

	lines := map[uint64]StatementLine{}

	if len(imported) > 0 {
		lines, err = s.statements.StatementLines(ctx, teamID, imported)
		if err != nil {
			return nil, connect.NewError(connect.CodeUnavailable, err)
		}
	}

	people := map[uint64]bool{}

	for i := range rows {
		people[rows[i].ActorID] = true
	}

	for _, line := range lines {
		people[line.UploadedBy] = true
	}

	delete(people, 0)

	wanted := make([]uint64, 0, len(people))
	for id := range people {
		wanted = append(wanted, id)
	}

	names := map[uint64]string{}

	if len(wanted) > 0 {
		names, err = s.users.UserNames(ctx, wanted)
		if err != nil {
			return nil, connect.NewError(connect.CodeUnavailable, err)
		}
	}

	for i := range rows {
		row := &rows[i]
		entry := &settlementv1.ShopSettlementEntry{
			Entry:        entryToProto(row, names[row.ActorID]),
			ReversedById: reversedBy[row.ID],
		}

		if line, ok := lines[row.ID]; ok {
			entry.Statement = &settlementv1.ShopEntryStatement{
				UploadedFileId:       line.UploadedFileID,
				Platform:             line.Platform,
				PeriodFrom:           line.PeriodFrom,
				PeriodTo:             line.PeriodTo,
				Sheet:                line.Sheet,
				Description:          line.Description,
				OrderRef:             line.OrderRef,
				Reason:               statementReason(line.Reason),
				FoundOrderIds:        line.FoundOrderIDs,
				UploadedByUserId:     line.UploadedBy,
				UploadedByName:       names[line.UploadedBy],
				UploadedByIsOverride: line.UploadedByIsOverride,
			}
		}

		out[row.ID] = entry
	}

	return out, nil
}

// statementReason reads the importer's reason text: a ref that found nothing or several orders, else a line that names
// no order.
func statementReason(text string) settlementv1.ShopEntryStatementReason {
	switch text {
	case "no_order":
		return settlementv1.ShopEntryStatementReason_SHOP_ENTRY_STATEMENT_REASON_NO_ORDER
	case "several_orders":
		return settlementv1.ShopEntryStatementReason_SHOP_ENTRY_STATEMENT_REASON_SEVERAL_ORDERS
	default:
		return settlementv1.ShopEntryStatementReason_SHOP_ENTRY_STATEMENT_REASON_SHOP_LINE
	}
}

// escapeLike makes q literal inside a LIKE pattern: a `%` or `_` someone types is a character, not a wildcard.
func escapeLike(q string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(q)
}

// bigintArray is ids as ONE Postgres array literal, `{1,2,3}` — one bound value however many the importer named,
// where `IN ?` would spend one bind parameter per id.
func bigintArray(ids []uint64) string {
	parts := make([]string, 0, len(ids))
	for _, id := range ids {
		parts = append(parts, strconv.FormatUint(id, 10))
	}

	return "{" + strings.Join(parts, ",") + "}"
}
