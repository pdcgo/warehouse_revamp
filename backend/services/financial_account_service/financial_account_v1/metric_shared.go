package financial_account_v1

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
	m "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
)

// THE FINANCE METRICS' SQL (financial-accounts-serve-their-changes-and-their-types) — read from
// `financial_account_daily_reports`, one row per account per day (the-daily-row-is-one-account-one-day). The metric
// reads hand it to the generated code (metric_query.go); the report's export (financial_account_report_export.go) reads
// the same statements, so the file and the screen agree.
//
// A BALANCE IS ONE RUNNING SUM (the-balance-series-is-a-running-sum): each account's balance BEFORE the window is read
// once — its last daily row before the first day, one probe of the (account_id, day) index — and every figure after it
// is that balance plus the window's changes, added in date order. No period re-reads history.
//
// The scope is always the request's team, the root team's included: every team reads its own accounts and never
// another's (every-team-reads-its-own-finance).

// financeMetric is a Finance metric's option, read off its message — the export checks its filters against it.
type financeMetric struct {
	option *analytic_basev1.MetricOption
}

func newFinanceMetric(message proto.Message) *financeMetric {
	return &financeMetric{option: san_metric.OptionOf(message.ProtoReflect().Descriptor())}
}

// The statement: opening, the nine change types, the net, closing — what the export writes.
var metricChanges = newFinanceMetric(&financial_accountv1.AccountChangeMetric{})

func invalidMetric(format string, args ...any) error {
	return connect.NewError(connect.CodeInvalidArgument, fmt.Errorf(format, args...))
}

var errMetricRangeBackwards = connect.NewError(connect.CodeInvalidArgument, errors.New("date_min must not be after date_max"))

// ── the figures of one key ───────────────────────────────────────────────────────────────────────

// figures is one key's window: the nine change types and their net, and the balance at its two edges — OpenBalance at
// the key's first day in the window, CloseBalance = OpenBalance + Change at its last.
type figures = m.MetricColumns

// column reads one change type's figure.
func column(c figures, changeType string) float64 {
	switch changeType {
	case m.ChangeExpense:
		return c.Expense
	case m.ChangeAdsExpense:
		return c.AdsExpense
	case m.ChangeAdjustment:
		return c.Adjustment
	case m.ChangeWithdrawal:
		return c.Withdrawal
	case m.ChangeRestock:
		return c.Restock
	case m.ChangeOpeningBalance:
		return c.OpeningBalance
	case m.ChangeTransfer:
		return c.Transfer
	case m.ChangeTeamPayment:
		return c.TeamPayment
	case m.ChangeCapital:
		return c.Capital
	case m.ChangeMoneyIn:
		return c.MoneyIn
	}

	return 0
}

// add sums two keys' figures — movements and positions alike: positions add up across ACCOUNTS (a provider, the team),
// never across periods (a-position-is-its-own-stat-type).
func add(a, b figures) figures {
	return figures{
		Expense:        a.Expense + b.Expense,
		AdsExpense:     a.AdsExpense + b.AdsExpense,
		Adjustment:     a.Adjustment + b.Adjustment,
		Withdrawal:     a.Withdrawal + b.Withdrawal,
		Restock:        a.Restock + b.Restock,
		OpeningBalance: a.OpeningBalance + b.OpeningBalance,
		Transfer:       a.Transfer + b.Transfer,
		TeamPayment:    a.TeamPayment + b.TeamPayment,
		Capital:        a.Capital + b.Capital,
		MoneyIn:        a.MoneyIn + b.MoneyIn,
		Change:         a.Change + b.Change,
		OpenBalance:    a.OpenBalance + b.OpenBalance,
		CloseBalance:   a.CloseBalance + b.CloseBalance,
	}
}

// ── the request ──────────────────────────────────────────────────────────────────────────────────

// metricFilters is what a request narrows the figures to: the window, and the accounts (finance-filters-by-account).
type metricFilters struct {
	start, end time.Time
	accounts   []uint64
}

// parseMetricFilters reads the export's filters against the metrics it writes — the checks the generated metric reads
// make. Each case's field number IS its FilterType (a-filter-names-one-id-and-shares-its-types-number). A filter a
// metric does not support, a repeated one, or a missing required one is InvalidArgument.
func parseMetricFilters(items []*analytic_basev1.FilterItem, metrics []*financeMetric) (metricFilters, error) {
	var filters metricFilters

	seen := map[analytic_basev1.FilterType]bool{}

	for _, item := range items {
		reflected := item.ProtoReflect()

		set := reflected.WhichOneof(reflected.Descriptor().Oneofs().ByName("f"))
		if set == nil {
			return filters, invalidMetric("a filter item carries no filter")
		}

		kind := analytic_basev1.FilterType(set.Number())

		for _, metric := range metrics {
			if !slices.Contains(metric.option.GetSupportedFilters(), kind) {
				return filters, invalidMetric("%s does not support %s", metric.option.GetMetricId(), kind)
			}
		}

		if seen[kind] {
			return filters, invalidMetric("%s is sent twice", kind)
		}

		seen[kind] = true

		switch kind {
		case analytic_basev1.FilterType_FILTER_TYPE_DATE_RANGE:
			window := item.GetDateRangeFilter()

			start, err := time.Parse(dateLayout, window.GetDateMin())
			if err != nil {
				return filters, invalidMetric("date_min is not a day: %q", window.GetDateMin())
			}

			end, err := time.Parse(dateLayout, window.GetDateMax())
			if err != nil {
				return filters, invalidMetric("date_max is not a day: %q", window.GetDateMax())
			}

			if start.After(end) {
				return filters, errMetricRangeBackwards
			}

			// A YEAR AT MOST, both days counted (a-metric-reads-at-most-a-year).
			err = san_metric.CheckRange(start, end)
			if err != nil {
				return filters, connect.NewError(connect.CodeInvalidArgument, err)
			}

			filters.start, filters.end = start, end
		case analytic_basev1.FilterType_FILTER_TYPE_ACCOUNT:
			filters.accounts = item.GetAccountFilter().GetAccountIds()
		}
	}

	for _, metric := range metrics {
		for _, required := range metric.option.GetRequiredFilters() {
			if !seen[required] {
				return filters, invalidMetric("%s requires %s", metric.option.GetMetricId(), required)
			}
		}
	}

	return filters, nil
}

// ── the reads ────────────────────────────────────────────────────────────────────────────────────

// accountScope renders the WHERE over `financial_accounts a`: the caller's team, and the Account filter.
func accountScope(teamID uint64, filters metricFilters) string {
	return scopeOn("a", "id", teamID, filters)
}

// reportScope renders the same over `financial_account_daily_reports r` — its own team_id (the account's, written by
// the ledger's post), so a window's movement is one range of the (team_id, day) index, no join.
func reportScope(teamID uint64, filters metricFilters) string {
	return scopeOn("r", "account_id", teamID, filters)
}

// scopeOn writes the team and the accounts on a table's columns. Every value is a parsed id, so it is a literal.
func scopeOn(alias, idColumn string, teamID uint64, filters metricFilters) string {
	scope := fmt.Sprintf("%s.team_id = %d", alias, teamID)

	if len(filters.accounts) > 0 {
		ids := make([]string, 0, len(filters.accounts))
		for _, id := range filters.accounts {
			ids = append(ids, fmt.Sprintf("%d", id))
		}

		scope += fmt.Sprintf(" AND %s.%s IN (%s)", alias, idColumn, strings.Join(ids, ", "))
	}

	return scope
}

// sqlDay is a day as a SQL literal — formatted from a parsed time, so only digits and dashes reach SQL.
func sqlDay(day time.Time) string {
	return "DATE '" + day.Format(dateLayout) + "'"
}

// movementSums renders "COALESCE(SUM(r.expense), 0) AS expense, …, … AS change".
func movementSums(alias string) string {
	parts := make([]string, 0, len(changeTypes)+1)
	for _, c := range append(slices.Clone(changeTypes), "change") {
		parts = append(parts, fmt.Sprintf("COALESCE(SUM(%s.%s), 0) AS %s", alias, c, c))
	}

	return strings.Join(parts, ", ")
}

// accountWindow is one account's window: its provider now and its figures.
type accountWindow struct {
	AccountID uint64
	Provider  string
	// ⚠ The models' exported type, embedded by name: GORM leaves an embedded field of an unexported name at zero.
	m.MetricColumns
}

// accountWindowSQL is every account in scope that HAS A BALANCE by the window's end — a daily row at or before it, a
// quiet account included — in ONE statement: per account, its balance before the window (`open_balance`, the last row
// before the first day, one backward index probe), its window's movement (one index range) and whether each type moved
// at all (`moved_<type>` — a team's transfers net to zero and still moved). Archived accounts included: their past
// happened.
func accountWindowSQL(teamID uint64, filters metricFilters) string {
	moved := make([]string, 0, len(changeTypes))
	for _, c := range changeTypes {
		moved = append(moved, fmt.Sprintf("COALESCE(BOOL_OR(r.%[1]s <> 0), false) AS moved_%[1]s", c))
	}

	carried := make([]string, 0, len(changeTypes)*2+1)
	for _, c := range append(slices.Clone(changeTypes), "change") {
		carried = append(carried, "w."+c)
	}

	for _, c := range changeTypes {
		carried = append(carried, "w.moved_"+c)
	}

	return fmt.Sprintf(`
SELECT a.id AS account_id, a.provider, COALESCE(o.close_balance, 0) AS open_balance, %[1]s
FROM financial_accounts a
LEFT JOIN LATERAL (
    SELECT r.close_balance
    FROM financial_account_daily_reports r
    WHERE r.account_id = a.id AND r.day < %[2]s
    ORDER BY r.day DESC
    LIMIT 1
) o ON TRUE
CROSS JOIN LATERAL (
    SELECT COUNT(*) AS days, %[3]s, %[4]s
    FROM financial_account_daily_reports r
    WHERE r.account_id = a.id AND r.day BETWEEN %[2]s AND %[5]s
) w
WHERE %[6]s AND (o.close_balance IS NOT NULL OR w.days > 0)`,
		strings.Join(carried, ", "), sqlDay(filters.start), movementSums("r"), strings.Join(moved, ", "),
		sqlDay(filters.end), accountScope(teamID, filters))
}

// byAccount reads accountWindowSQL, in account order — the export's breakdown, one read of the window per account.
func (s *Service) byAccount(ctx context.Context, teamID uint64, filters metricFilters) ([]accountWindow, error) {
	rows := []accountWindow{}

	err := s.db.WithContext(ctx).Raw(accountWindowSQL(teamID, filters) + "\nORDER BY a.id").Scan(&rows).Error
	if err != nil {
		return nil, dbError(err)
	}

	for i := range rows {
		rows[i].CloseBalance = rows[i].OpenBalance + rows[i].Change
	}

	return rows, nil
}

// period is one row of a time group: its key (the period's first day) and its figures.
type period struct {
	key string
	figures
}

// seriesRow is a period as the Account changes metric reads it — its key and its fields.
type seriesRow struct {
	Key time.Time
	financial_accountv1metric.AccountChangeMetricRow
}

// series is every period of the window, oldest first — a quiet one included, since it still has a balance — read by
// the SAME statement MetricData fills a time group with (periodBase, every field): one statement whatever the span.
// Each period's opening is the running balance at its first day IN the window (a period cut by the range starts at the
// range's first day), its closing that plus its change.
func (s *Service) series(ctx context.Context, teamID uint64, group analytic_basev1.GroupType, filters metricFilters) ([]period, error) {
	query := &financeQuery{db: s.db.WithContext(ctx), now: s.now, teamID: teamID, filters: filters, group: group}

	rows := []seriesRow{}

	err := s.db.
		WithContext(ctx).
		Table("(?) AS g", query.read(fieldNames(financial_accountv1metric.AccountChangeMetricFields))).
		Order("g.key").
		Scan(&rows).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	out := make([]period, 0, len(rows))

	for _, r := range rows {
		out = append(out, period{key: r.Key.Format(dateLayout), figures: figures{
			Expense:        r.Expense,
			AdsExpense:     r.AdsExpense,
			Adjustment:     r.Adjustment,
			Withdrawal:     r.Withdrawal,
			Restock:        r.Restock,
			OpeningBalance: r.AccountOpening,
			Transfer:       r.Transfer,
			TeamPayment:    r.TeamPayment,
			Capital:        r.Capital,
			MoneyIn:        r.MoneyIn,
			Change:         r.Change,
			OpenBalance:    r.OpeningBalance,
			CloseBalance:   r.ClosingBalance,
		}})
	}

	return out, nil
}

// keyed is one id key — an account id or a provider's enum number — and its figures.
type keyed struct {
	id uint64
	figures
}

// idKeys turns the per-account window into the keys an id group asks for, in key order — the export's Per Penyedia
// (the metric reads group in SQL: metric_query.go).
func idKeys(group analytic_basev1.GroupType, rows []accountWindow) ([]keyed, error) {
	if group != analytic_basev1.GroupType_GROUP_TYPE_PROVIDER {
		return nil, invalidMetric("%s is not a group the export reads", group)
	}

	// Read from the account NOW, never copied onto the daily row — an unknown account filled in moves its history.
	byProvider := map[uint64]figures{}

	for _, r := range rows {
		id := uint64(providerEnum[r.Provider])
		byProvider[id] = add(byProvider[id], r.MetricColumns)
	}

	out := make([]keyed, 0, len(byProvider))
	for id, f := range byProvider {
		out = append(out, keyed{id: id, figures: f})
	}

	slices.SortFunc(out, func(a, b keyed) int { return int(a.id) - int(b.id) })

	return out, nil
}

// summaryOf is the headline: every account in scope summed — the window's first-day balance, its movement, its
// last-day balance — equal to the rows by construction (the-headline-is-the-sum-of-its-rows).
func summaryOf(rows []accountWindow) figures {
	total := figures{}
	for _, r := range rows {
		total = add(total, r.MetricColumns)
	}

	return total
}
