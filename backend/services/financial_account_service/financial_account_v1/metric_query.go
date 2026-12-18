package financial_account_v1

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
	m "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
)

// THE FINANCE SERVICE'S SIDE OF THE GENERATED METRIC READS (financial_accountv1metric): one query per metric and
// request — the team, the filters, the group, and the figures over the daily rows (metric_shared.go). Everything else —
// the request checks, the sort, the page, the zero-fill and the answer — is generated (the-answer-side-is-generated-too,
// the-sort-is-generated-whole).
//
// Every figure is one SQL statement now: the running balance, the provider and change-type groups and the headline,
// which the hand-written reads summed in Go after their queries (the-answer-side-is-generated-too: a figure that needs
// work after the query is done in SQL).

// financeMetricQueries makes the queries. The reader rule (the-build-defaults-are-confirmed, item 4) is finance's own:
// every team reads its own accounts and never another's, the root team's included (every-team-reads-its-own-finance).
type financeMetricQueries struct {
	db  *gorm.DB
	now func() time.Time
}

var _ financial_accountv1metric.FinancialAccountAnalyticServiceQueries = financeMetricQueries{}

// NewAccountChangeMetricQuery reads `metrics/financial_accounts`: the statement — the balance at the key's two edges,
// the nine change types and their net.
func (q financeMetricQueries) NewAccountChangeMetricQuery(
	ctx context.Context,
	teamID uint64,
) (financial_accountv1metric.AccountChangeMetricQueryIface, error) {
	return &changesQuery{financeQuery: newFinanceQuery(q.db.WithContext(ctx), q.now, teamID)}, nil
}

// NewAccountChangeTypeMetricQuery reads `metrics/financial_accounts/types`: one amount — a change type's own under
// CHANGE_TYPE, the key's net change under every other group.
func (q financeMetricQueries) NewAccountChangeTypeMetricQuery(
	ctx context.Context,
	teamID uint64,
) (financial_accountv1metric.AccountChangeTypeMetricQueryIface, error) {
	return &typesQuery{financeQuery: newFinanceQuery(q.db.WithContext(ctx), q.now, teamID)}, nil
}

// financeQuery is what the two metrics share: the team, the filters and the group — one daily-report table, one base.
type financeQuery struct {
	db      *gorm.DB
	now     func() time.Time
	teamID  uint64
	filters metricFilters
	group   analytic_basev1.GroupType
}

func newFinanceQuery(db *gorm.DB, now func() time.Time, teamID uint64) *financeQuery {
	return &financeQuery{db: db, now: now, teamID: teamID}
}

func (q *financeQuery) FilterDateRange(start time.Time, end time.Time) {
	q.filters.start, q.filters.end = start, end
}

func (q *financeQuery) FilterAccount(filter *analytic_basev1.AccountFilter) {
	q.filters.accounts = filter.GetAccountIds()
}

func (q *financeQuery) GroupBySummary() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
}

func (q *financeQuery) GroupByDaily() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_DAILY
}

func (q *financeQuery) GroupByWeekly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_WEEKLY
}

func (q *financeQuery) GroupByMonthly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
}

func (q *financeQuery) GroupByYearly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_YEARLY
}

func (q *financeQuery) GroupByAccount() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT
}

func (q *financeQuery) GroupByProvider() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_PROVIDER
}

func (q *financeQuery) GroupByChangeType() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_CHANGE_TYPE
}

// AsOf is the read's own time: the daily rows are written in the log row's own transaction, so the figures are as of
// the moment they are read (a-money-metric-says-as-of-when).
func (q *financeQuery) AsOf(context.Context) (time.Time, error) {
	return q.now(), nil
}

// read is the metric's query over `fields`: a `key` per id or period (none for the headline) and each field's
// definition (measureSQL) named after it, over one base row per key.
//
//   - ACCOUNT holds every account of the team with a daily row up to the window's END — a quiet one carries its balance
//     in; PROVIDER those accounts summed by their provider NOW (never copied onto the daily row); the headline every
//     one of them summed, so it is the sum of its rows by construction (the-headline-is-the-sum-of-its-rows).
//   - CHANGE_TYPE holds every type that moved in the window over those accounts — a team's transfers net to 0 and
//     still moved.
//   - A time group holds every period of the window, a quiet one included, its balance one running sum
//     (the-balance-series-is-a-running-sum).
//   - A headline or a time group that asks no balance — the types' amount, a search by a movement — reads nothing
//     before its window, and sums only the columns its fields are built from.
func (q *financeQuery) read(fields []string) *gorm.DB {
	measures := measuresSelect(fields)
	balance := readsBalance(fields)
	sums := sumsOf(fields)

	switch q.group {
	case analytic_basev1.GroupType_GROUP_TYPE_SUMMARY:
		if !balance {
			return q.db.Raw(windowBase(q.teamID, q.filters, sums) + "\nSELECT " + measures + " FROM base b")
		}

		return q.db.Raw(accountsSummedBase(q.teamID, q.filters, "") + "\nSELECT " + measures + " FROM base b")
	case analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT:
		return q.db.Raw(accountBase(q.teamID, q.filters) + "\nSELECT b.k AS key, " + measures + " FROM base b")
	case analytic_basev1.GroupType_GROUP_TYPE_PROVIDER:
		return q.db.Raw(accountsSummedBase(q.teamID, q.filters, providerKey("x.provider")) + "\nSELECT b.k AS key, " + measures + " FROM base b")
	case analytic_basev1.GroupType_GROUP_TYPE_CHANGE_TYPE:
		return q.db.Raw(changeTypeBase(q.teamID, q.filters) + "\nSELECT b.k AS key, " + measures + " FROM base b")
	}

	if san_metric.KeyOf(q.group) == san_metric.KeyDay {
		return q.db.Raw(periodBase(q.teamID, q.group, q.filters, sums, balance) + "\nSELECT b.k AS key, " + measures + " FROM base b")
	}

	return san_metric.Refuse(q.db, san_metric.Invalidf("%s is not a group this service reads", q.group))
}

// changesQuery is `metrics/financial_accounts`: its thirteen fields, or the ones Select names — a search ranking by
// change builds the change alone (a-metric-loads-every-field-unless-select-narrows-it).
type changesQuery struct {
	*financeQuery
	fields []financial_accountv1metric.AccountChangeMetricField
}

func (q *changesQuery) Select(fields []financial_accountv1metric.AccountChangeMetricField) {
	q.fields = fields
}

func (q *changesQuery) Query() *gorm.DB {
	fields := q.fields
	if fields == nil {
		fields = financial_accountv1metric.AccountChangeMetricFields
	}

	return q.read(fieldNames(fields))
}

// typesQuery is `metrics/financial_accounts/types`: its one field, the amount.
type typesQuery struct {
	*financeQuery
	fields []financial_accountv1metric.AccountChangeTypeMetricField
}

func (q *typesQuery) Select(fields []financial_accountv1metric.AccountChangeTypeMetricField) {
	q.fields = fields
}

func (q *typesQuery) Query() *gorm.DB {
	fields := q.fields
	if fields == nil {
		fields = financial_accountv1metric.AccountChangeTypeMetricFields
	}

	return q.read(fieldNames(fields))
}

// ── the definition ───────────────────────────────────────────────────────────────────────────────

// measureSQL is THE DEFINITION of every served field, over one key's base row `b`: the nine change-type sums, their
// net `change`, and the balance at the key's two edges, `open_balance` and `close_balance` — POSITIONS
// (a-position-is-its-own-stat-type), summed across accounts, never across periods. The fill selects it to answer and the
// search orders by it to rank, so the order on screen and the numbers beside it are one computation.
//
// ⚠ The change type OPENING_BALANCE is the report column `opening_balance` but the field `account_opening`; the field
// `opening_balance` is the position.
var measureSQL = buildMeasureSQL()

func buildMeasureSQL() map[string]string {
	out := map[string]string{
		string(financial_accountv1metric.AccountChangeMetric_OpeningBalance): "b.open_balance",
		string(financial_accountv1metric.AccountChangeMetric_Change):         "b.change",
		string(financial_accountv1metric.AccountChangeMetric_ClosingBalance): "b.close_balance",
		// A key's net change — for a CHANGE_TYPE key, that type's own sum.
		string(financial_accountv1metric.AccountChangeTypeMetric_Amount): "b.change",
	}

	for _, column := range changeTypes {
		out[typeField(column)] = "b." + column
	}

	return out
}

// typeField is the AccountChangeMetric field of a change type's report column.
func typeField(column string) string {
	if column == m.ChangeOpeningBalance {
		return string(financial_accountv1metric.AccountChangeMetric_AccountOpening)
	}

	return column
}

// balanceFields are the fields whose definition reads a balance — a read asking none of them reads no history.
var balanceFields = []string{
	string(financial_accountv1metric.AccountChangeMetric_OpeningBalance),
	string(financial_accountv1metric.AccountChangeMetric_ClosingBalance),
}

func readsBalance(fields []string) bool {
	for _, name := range fields {
		if slices.Contains(balanceFields, name) {
			return true
		}
	}

	return false
}

// fieldNames is a metric's fields as their proto names — the columns its query names them by.
func fieldNames[F ~string](fields []F) []string {
	names := make([]string, 0, len(fields))

	for _, field := range fields {
		names = append(names, string(field))
	}

	return names
}

// measuresSelect renders the fields as their definitions, each named after its field: "b.change AS change, …".
func measuresSelect(fields []string) string {
	parts := make([]string, 0, len(fields))

	for _, name := range fields {
		parts = append(parts, measureSQL[name]+" AS "+name)
	}

	return strings.Join(parts, ", ")
}

// init refuses a build in which a served field has no definition — it would be silently wrong on every screen.
func init() {
	served := append(fieldNames(financial_accountv1metric.AccountChangeMetricFields),
		fieldNames(financial_accountv1metric.AccountChangeTypeMetricFields)...)

	for _, name := range served {
		if _, ok := measureSQL[name]; !ok {
			panic(fmt.Sprintf("finance metrics: field %q has no definition in measureSQL", name))
		}
	}
}

// ── the bases ────────────────────────────────────────────────────────────────────────────────────

// accountBase is one row per account — `base`, keyed `k`, the account — over the team's accounts' windows
// (accountWindowSQL, the read the export's breakdown takes too): the nine type sums, the net, and the balance before the
// window and after it.
func accountBase(teamID uint64, filters metricFilters) string {
	columns := make([]string, 0, len(changeTypes)+1)
	for _, c := range append(slices.Clone(changeTypes), "change") {
		columns = append(columns, "x."+c)
	}

	return fmt.Sprintf(`
WITH acct AS (%[1]s
),
base AS (
    SELECT x.account_id AS k, %[2]s, x.open_balance, x.open_balance + x.change AS close_balance
    FROM acct x
)`, accountWindowSQL(teamID, filters), strings.Join(columns, ", "))
}

// accountsSummedBase is the same accounts' rows summed — by `key`, keyed `k` (the PROVIDER group), or, with no key,
// into one row: the headline, the sum of the ACCOUNT rows by construction (the-headline-is-the-sum-of-its-rows).
// Balances add up across accounts, never across periods (a-position-is-its-own-stat-type).
func accountsSummedBase(teamID uint64, filters metricFilters, key string) string {
	keyed, grouped := "", ""
	if key != "" {
		keyed, grouped = key+" AS k, ", "\n    GROUP BY 1"
	}

	return fmt.Sprintf(`
WITH acct AS (%[1]s
),
base AS (
    SELECT %[2]s%[3]s,
        COALESCE(SUM(x.open_balance), 0) AS open_balance, COALESCE(SUM(x.open_balance + x.change), 0) AS close_balance
    FROM acct x%[4]s
)`, accountWindowSQL(teamID, filters), keyed, movementSums("x"), grouped)
}

// providerKey is an account's provider as its enum number — the PROVIDER group's key, read from the account NOW. A
// text the enum does not know reads 0, as the hand-written group read it.
func providerKey(column string) string {
	texts := make([]string, 0, len(providerEnum))
	for text := range providerEnum {
		texts = append(texts, text)
	}

	slices.Sort(texts)

	whens := make([]string, 0, len(texts))
	for _, text := range texts {
		whens = append(whens, fmt.Sprintf("WHEN %s THEN %d", sqlText(text), providerEnum[text]))
	}

	return "CASE " + column + " " + strings.Join(whens, " ") + " ELSE 0 END"
}

// sqlText is a constant of this package as a SQL string literal.
func sqlText(text string) string {
	return "'" + strings.ReplaceAll(text, "'", "''") + "'"
}

// sumsOf is the report columns the fields are built from, in the report's order — a balance is built from the net.
func sumsOf(fields []string) []string {
	out := []string{}

	for _, column := range append(slices.Clone(changeTypes), "change") {
		for _, name := range fields {
			builds := measureSQL[name] == "b."+column
			if column == "change" && slices.Contains(balanceFields, name) {
				builds = true
			}

			if builds {
				out = append(out, column)

				break
			}
		}
	}

	return out
}

// sumsSQL renders the columns as sums of the rows `alias`: "COALESCE(SUM(r.change), 0) AS change, …".
func sumsSQL(alias string, columns []string) string {
	parts := make([]string, 0, len(columns))
	for _, c := range columns {
		parts = append(parts, fmt.Sprintf("COALESCE(SUM(%s.%s), 0) AS %s", alias, c, c))
	}

	return strings.Join(parts, ", ")
}

// windowBase is the headline that asks no balance: `base`, one row — the window's movement of `sums` over the team's
// daily rows, one range of the (team_id, day) index; nothing before the window is read.
func windowBase(teamID uint64, filters metricFilters, sums []string) string {
	return fmt.Sprintf(`
WITH base AS (
    SELECT %[1]s
    FROM financial_account_daily_reports r
    WHERE %[2]s AND r.day BETWEEN %[3]s AND %[4]s
)`, sumsSQL("r", sums), reportScope(teamID, filters), sqlDay(filters.start), sqlDay(filters.end))
}

// changeTypeBase is one row per change type that MOVED in the window — `base`, keyed `k`, the type's enum number,
// carrying its sum over the accounts' windows as `change`. A type that moved nothing is no key; one whose window nets
// to 0 (a team's transfers) is. Over accountWindowSQL, as the hand-written read summed it.
func changeTypeBase(teamID uint64, filters metricFilters) string {
	values := make([]string, 0, len(changeTypes))
	for _, c := range changeTypes {
		values = append(values, fmt.Sprintf("(%d, x.%[2]s, x.moved_%[2]s)", changeTypeEnum[c], c))
	}

	return fmt.Sprintf(`
WITH acct AS (%[1]s
),
base AS (
    SELECT t.k, COALESCE(SUM(t.change), 0) AS change
    FROM acct x
    CROSS JOIN LATERAL (VALUES %[2]s) AS t(k, change, moved)
    GROUP BY t.k
    HAVING BOOL_OR(t.moved)
)`, accountWindowSQL(teamID, filters), strings.Join(values, ", "))
}

// periodBase is one row per period of the window — `base`, keyed `k`, its first day — carrying its movement of `sums`
// and, with `balance`, its balance at both edges. A period with no row is still a row, its balance carried.
//
// THE BALANCE IS ONE RUNNING SUM (the-balance-series-is-a-running-sum): `carried` is the team's balance before the
// window — each account's last daily row before the first day, one backward index probe per account, read ONCE;
// `days` is the window's rows summed per day, one range of the (team_id, day) index, and `movement` those days summed
// per period, each day put in its period by `periods` (san_metric.PeriodStart, so a week runs Monday to Sunday); a
// period's closing balance is carried + the periods' net up to it, its opening that minus its own net. A period cut by
// the range has its edges at the range: its movement is only the window's days.
//
// `balance` false — no asked field reads a balance (the types' amount, a search by a movement): nothing before the
// window is read, so the types asked beside the changes (two queries since one-interface-per-metric) never read the
// history twice.
func periodBase(teamID uint64, group analytic_basev1.GroupType, filters metricFilters, sums []string, balance bool) string {
	var days, ats []time.Time

	for day := filters.start; !day.After(filters.end); day = day.AddDate(0, 0, 1) {
		days = append(days, day)
		ats = append(ats, san_metric.PeriodStart(group, day))
	}

	columns := make([]string, 0, len(sums))
	for _, c := range sums {
		columns = append(columns, fmt.Sprintf("COALESCE(m.%[1]s, 0) AS %[1]s", c))
	}

	sql := fmt.Sprintf(`
WITH periods AS (
    SELECT * FROM unnest(%[1]s, %[2]s) AS p(day, at)
),
days AS (
    SELECT r.day, %[3]s
    FROM financial_account_daily_reports r
    WHERE %[4]s AND r.day BETWEEN %[5]s AND %[6]s
    GROUP BY r.day
),
movement AS (
    SELECT p.at, %[7]s
    FROM days d
    JOIN periods p ON p.day = d.day
    GROUP BY p.at
),`,
		sqlDays(days), sqlDays(ats), sumsSQL("r", sums), reportScope(teamID, filters), sqlDay(filters.start),
		sqlDay(filters.end), sumsSQL("d", sums))

	if !balance {
		return sql + fmt.Sprintf(`
base AS (
    SELECT t.at AS k, %[1]s
    FROM (SELECT DISTINCT at FROM periods) t
    LEFT JOIN movement m ON m.at = t.at
)`, strings.Join(columns, ", "))
	}

	return sql + fmt.Sprintf(`
carried AS (
    SELECT COALESCE(SUM(o.close_balance), 0) AS close_balance
    FROM financial_accounts a
    CROSS JOIN LATERAL (
        SELECT r.close_balance
        FROM financial_account_daily_reports r
        WHERE r.account_id = a.id AND r.day < %[1]s
        ORDER BY r.day DESC
        LIMIT 1
    ) o
    WHERE %[2]s
),
running AS (
    SELECT t.at AS k, %[3]s,
        (SELECT close_balance FROM carried) + SUM(COALESCE(m.change, 0)) OVER (ORDER BY t.at) AS close_balance
    FROM (SELECT DISTINCT at FROM periods) t
    LEFT JOIN movement m ON m.at = t.at
),
base AS (
    SELECT x.*, x.close_balance - x.change AS open_balance
    FROM running x
)`, sqlDay(filters.start), accountScope(teamID, filters), strings.Join(columns, ", "))
}

// sqlDays renders days as a date[] literal — formatted from parsed times, so only digits and dashes reach SQL.
func sqlDays(days []time.Time) string {
	parts := make([]string, 0, len(days))
	for _, day := range days {
		parts = append(parts, day.Format(dateLayout))
	}

	return "CAST('{" + strings.Join(parts, ",") + "}' AS date[])"
}
