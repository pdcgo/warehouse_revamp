package liability_v1

import (
	"context"
	"fmt"
	"strings"
	"time"

	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1/liabilityv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
)

// THE LIABILITY SERVICE'S SIDE OF THE GENERATED METRIC READS (liabilityv1metric) — Analitik's Hutang & Piutang
// (analytic-gains-a-hutang-and-piutang-category): one query per metric and request — the reader, the window, the group,
// and the figures read from the LEDGER. Everything else — the request checks, the sort, the page, the zero-fill and the
// answer — is generated (the-answer-side-is-generated-too, the-sort-is-generated-whole).
//
// ⚠ EVERY FIGURE IS A PAIR'S POSITION AS LiabilityPositionAsOf READS IT (position_as_of.go): a pair's position at a
// moment E is the `balance_after` of its last leg (by id — the posting order within a pair, moveBalance's row lock)
// posted before E; none is 0. No report table, no backfill: each leg is written in its posting's own transaction.
//
// ⚠ A PAIR COUNTS ON ONE SIDE ONLY, BY ITS NET (the-grain-is-the-team-pair): split PER PAIR at each edge, then summed —
// Hutang Σ max(−balance, 0), Piutang Σ max(balance, 0), exactly the tiles' sumPositions — never netted across pairs.
//
// ⚠ AWAL AND AKHIR ARE POSITIONS (a-position-is-its-own-stat-type) at the key's two edges, which are JAKARTA MIDNIGHTS
// (the-liability-day-is-the-jakarta-day): Awal at 00:00 WIB of the key's first day in the window, Akhir at 00:00 WIB
// after its last; a period cut by the range has its edges at the range. Perubahan = Akhir − Awal.
//
// Every figure is ONE SQL statement per metric (the-answer-side-is-generated-too): no Go sums after the query.

// liabilityMetricQueries makes the queries. THE READER RULE: the root team — a party to no pair — reads EVERY team
// (the 🔄 owner B of analytic-gains-a-hutang-and-piutang-category, terms-are-team-scoped-root-is-global); every other
// team reads its own pairs and never another's.
type liabilityMetricQueries struct {
	db  *gorm.DB
	now func() time.Time
}

var _ liabilityv1metric.LiabilityAnalyticServiceQueries = liabilityMetricQueries{}

// NewPayableMetricQuery reads `metrics/liabilities/payable` — Hutang, what the team owes.
func (q liabilityMetricQueries) NewPayableMetricQuery(
	ctx context.Context,
	teamID uint64,
) (liabilityv1metric.PayableMetricQueryIface, error) {
	return &payableQuery{liabilityQuery: newLiabilityQuery(q.db.WithContext(ctx), q.now, teamID, payablePart)}, nil
}

// NewReceivableMetricQuery reads `metrics/liabilities/receivable` — Piutang, what the other teams owe it.
func (q liabilityMetricQueries) NewReceivableMetricQuery(
	ctx context.Context,
	teamID uint64,
) (liabilityv1metric.ReceivableMetricQueryIface, error) {
	return &receivableQuery{liabilityQuery: newLiabilityQuery(q.db.WithContext(ctx), q.now, teamID, receivablePart)}, nil
}

// liabilityQuery is what the two metrics share: the reader, the window and the group — one ledger, one base. `part` is
// the metric's half of a pair's balance.
type liabilityQuery struct {
	db     *gorm.DB
	now    func() time.Time
	teamID uint64
	// all is the root team: every team's pairs, a COUNTERPARTY row per team.
	all        bool
	part       func(balance string) string
	start, end time.Time
	group      analytic_basev1.GroupType
	// asked is the days a fill asks for under a time group (san_metric.Asker) — the read narrows to them.
	asked []string
}

func newLiabilityQuery(db *gorm.DB, now func() time.Time, teamID uint64, part func(string) string) *liabilityQuery {
	return &liabilityQuery{db: db, now: now, teamID: teamID, all: teamID == san_auth.RootTeamID, part: part}
}

func (q *liabilityQuery) FilterDateRange(start time.Time, end time.Time) {
	q.start, q.end = start, end
}

func (q *liabilityQuery) GroupBySummary() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_SUMMARY
}

func (q *liabilityQuery) GroupByDaily() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_DAILY
}

func (q *liabilityQuery) GroupByWeekly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_WEEKLY
}

func (q *liabilityQuery) GroupByMonthly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
}

func (q *liabilityQuery) GroupByYearly() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_YEARLY
}

func (q *liabilityQuery) GroupByCounterparty() {
	q.group = analytic_basev1.GroupType_GROUP_TYPE_COUNTERPARTY
}

// Asked narrows a time group's fill to the periods it asks (san_metric.Asker): a position is its edge, so a period's
// figures are the same whatever else the read holds — a page of 20 days of a year reads 20 days of legs, not 366.
func (q *liabilityQuery) Asked(keys san_metric.Keys) {
	q.asked = keys.Days
}

// AsOf is the read's own time: every leg is written in its posting's own transaction, so the figures are as of the
// moment they are read (a-money-metric-says-as-of-when).
func (q *liabilityQuery) AsOf(context.Context) (time.Time, error) {
	return q.now(), nil
}

// read is the metric's query over `fields`: a `key` per counterparty or period (none for the headline) and each
// field's definition (measureSQL) named after it, over one base row per key.
func (q *liabilityQuery) read(fields []string) *gorm.DB {
	measures := measuresSelect(fields)

	switch q.group {
	case analytic_basev1.GroupType_GROUP_TYPE_SUMMARY:
		return q.db.Raw(q.edgesBase(false) + "\nSELECT " + measures + " FROM base b")
	case analytic_basev1.GroupType_GROUP_TYPE_COUNTERPARTY:
		return q.db.Raw(q.edgesBase(true) + "\nSELECT b.k AS key, " + measures + " FROM base b")
	}

	if san_metric.KeyOf(q.group) == san_metric.KeyDay {
		return q.db.Raw(q.periodBase() + "\nSELECT b.k AS key, " + measures + " FROM base b")
	}

	return san_metric.Refuse(q.db, san_metric.Invalidf("%s is not a group this service reads", q.group))
}

// payableQuery is `metrics/liabilities/payable`: its three fields, or the ones Select names.
type payableQuery struct {
	*liabilityQuery
	fields []liabilityv1metric.PayableMetricField
}

func (q *payableQuery) Select(fields []liabilityv1metric.PayableMetricField) {
	q.fields = fields
}

func (q *payableQuery) Query() *gorm.DB {
	fields := q.fields
	if fields == nil {
		fields = liabilityv1metric.PayableMetricFields
	}

	return q.read(fieldNames(fields))
}

// receivableQuery is `metrics/liabilities/receivable`: its three fields, or the ones Select names.
type receivableQuery struct {
	*liabilityQuery
	fields []liabilityv1metric.ReceivableMetricField
}

func (q *receivableQuery) Select(fields []liabilityv1metric.ReceivableMetricField) {
	q.fields = fields
}

func (q *receivableQuery) Query() *gorm.DB {
	fields := q.fields
	if fields == nil {
		fields = liabilityv1metric.ReceivableMetricFields
	}

	return q.read(fieldNames(fields))
}

// ── the definition ───────────────────────────────────────────────────────────────────────────────

// payablePart is Hutang's half of a pair's balance — what the team owes on it: a NEGATIVE balance as a magnitude, a
// positive one nothing. `0 - x`, never `-x`: a square pair must read 0, never −0.
func payablePart(balance string) string {
	return "GREATEST(0 - (" + balance + "), 0)"
}

// receivablePart is Piutang's half — what the other team owes on it: a POSITIVE balance, a negative one nothing.
func receivablePart(balance string) string {
	return "GREATEST(" + balance + ", 0)"
}

// measureSQL is THE DEFINITION of every served field, over one key's base row `b`: the side's position at the key's
// first edge (`opening`), at its last (`closing`), and their difference (`change`). The fill selects it to answer and
// the search orders by it to rank, so the order on screen and the numbers beside it are one computation.
var measureSQL = map[string]string{
	string(liabilityv1metric.PayableMetric_PayableOpening):       "b.opening",
	string(liabilityv1metric.PayableMetric_PayableClosing):       "b.closing",
	string(liabilityv1metric.PayableMetric_PayableChange):        "b.change",
	string(liabilityv1metric.ReceivableMetric_ReceivableOpening): "b.opening",
	string(liabilityv1metric.ReceivableMetric_ReceivableClosing): "b.closing",
	string(liabilityv1metric.ReceivableMetric_ReceivableChange):  "b.change",
}

// fieldNames is a metric's fields as their proto names — the columns its query names them by.
func fieldNames[F ~string](fields []F) []string {
	names := make([]string, 0, len(fields))

	for _, field := range fields {
		names = append(names, string(field))
	}

	return names
}

// measuresSelect renders the fields as their definitions, each named after its field: "b.change AS payable_change, …".
func measuresSelect(fields []string) string {
	parts := make([]string, 0, len(fields))

	for _, name := range fields {
		parts = append(parts, measureSQL[name]+" AS "+name)
	}

	return strings.Join(parts, ", ")
}

// init refuses a build in which a served field has no definition — it would be silently wrong on every screen.
func init() {
	served := append(fieldNames(liabilityv1metric.PayableMetricFields),
		fieldNames(liabilityv1metric.ReceivableMetricFields)...)

	for _, name := range served {
		_, ok := measureSQL[name]
		if !ok {
			panic(fmt.Sprintf("liability metrics: field %q has no definition in measureSQL", name))
		}
	}
}

// ── the reads ────────────────────────────────────────────────────────────────────────────────────

// scope is the reader's rows of a table carrying `team_id`: the root team's every row, another team's own. The
// team_id clause IS the scope check — one team can never read another's pairs (given 9).
func (q *liabilityQuery) scope(alias string) string {
	if q.all {
		return "TRUE"
	}

	return fmt.Sprintf("%s.team_id = %d", alias, q.teamID)
}

// positionAt is a pair's position at the moment `edge`, as LiabilityPositionAsOf reads it: the `balance_after` of its
// last leg posted before it — one backward probe of the pair index (team_id, counterparty_id, id DESC). NULL when the
// pair had no leg yet.
func positionAt(pair, edge string) string {
	return fmt.Sprintf(`(
        SELECT l.balance_after
        FROM liability_logs l
        WHERE l.team_id = %[1]s.team_id AND l.counterparty_id = %[1]s.counterparty_id AND l.created_at < %[2]s
        ORDER BY l.id DESC
        LIMIT 1
    )`, pair, edge)
}

// edgesBase is the COUNTERPARTY rows — `base`, keyed `k` — or, unkeyed, the headline: each pair's position at the
// window's two edges, two probes per pair, split per pair and summed. The closing probe is a LATERAL join, so it is
// both the key filter (no leg before the end, no row) and the figure in one run; the CTE stays inlined, so a fill's
// asked keys reach the pairs (a page of 20 probes 20 keys' pairs) and a search by Akhir never runs the opening probe. A pair with no leg before the window's END is no
// key; a quiet or square one is (as finance shows a quiet account). The key is the pair's OTHER team; for the root
// team, the team itself — its row its own pairs summed. The headline is every pair of the scope, so it is the sum of the
// rows by construction.
func (q *liabilityQuery) edgesBase(keyed bool) string {
	key, grouped := "", ""

	if keyed {
		key, grouped = "e.counterparty_id AS k, ", "\n    GROUP BY 1"
		if q.all {
			key = "e.team_id AS k, "
		}
	}

	return fmt.Sprintf(`
WITH edges AS (
    SELECT pair.team_id, pair.counterparty_id,
        COALESCE(%[1]s, 0) AS opened,
        closing.balance_after AS closed
    FROM liability_balances pair
    CROSS JOIN LATERAL %[2]s AS closing
    WHERE %[3]s
),
sides AS (
    SELECT %[4]sCOALESCE(SUM(%[5]s), 0) AS opening, COALESCE(SUM(%[6]s), 0) AS closing
    FROM edges e%[7]s
),
base AS (
    SELECT s.*, s.closing - s.opening AS change
    FROM sides s
)`,
		positionAt("pair", sqlEdge(q.start)), positionAt("pair", sqlEdge(q.end.AddDate(0, 0, 1))), q.scope("pair"),
		key, q.part("e.opened"), q.part("e.closed"), grouped)
}

// periodBase is one row per period of the window — `base`, keyed `k`, its first day — carrying the side's position at
// its two edges. A quiet period is still a row, its position carried.
//
// ONE RUNNING SUM (the-balance-series-is-a-running-sum), streamed — never pairs × periods, and no per-pair ordering:
//   - `carried`: the side's total at the read's first edge — each pair's position there, one backward probe per pair
//     (positionAt, LiabilityPositionAsOf's read), split per pair and summed, read ONCE;
//   - `days`, `moved`: each leg of the read (one range of the (team_id, created_at) index for a team) summed by its
//     JAKARTA day — a hash of a few hundred days, never a sort of the legs — and the days put in their periods
//     (`periods`, san_metric.PeriodStart — a week runs Monday to Sunday); each leg carries the step it made to ITS
//     PAIR's side: part(balance after it) − part(balance before it), the balance before being `balance_after − amount`
//     (moveBalance adds the amount to the pair's balance under its row lock, and the leg keeps both). Within a pair the
//     steps of a period telescope to part(the pair's position at the period's end) − part(at its start) — Akhir − Awal
//     split per pair, so a pair turning over leaves one side and enters the other — and the periods' sums are added up;
//   - `running`: carried on top, in period order.
//
// A fill that asked days (Asked) reads only the stretch from the first asked period to the last: each period's figures
// are its own edges', so they do not depend on what else is read.
func (q *liabilityQuery) periodBase() string {
	from, to := q.start, q.end

	if len(q.asked) > 0 {
		first, last := q.askedStretch()
		if !first.After(to) && !last.Before(from) {
			from, to = later(from, first), earlier(to, last)
		}
	}

	var days, ats []time.Time

	for day := from; !day.After(to); day = day.AddDate(0, 0, 1) {
		days = append(days, day)
		ats = append(ats, san_metric.PeriodStart(q.group, day))
	}

	opened, closedEdge := sqlEdge(from), sqlEdge(to.AddDate(0, 0, 1))

	return fmt.Sprintf(`
WITH periods AS (
    SELECT * FROM unnest(%[1]s, %[2]s) AS p(day, at)
),
carried AS (
    SELECT COALESCE(SUM(%[3]s), 0) AS position
    FROM liability_balances pair
    WHERE %[4]s
),
days AS (
    SELECT (l.created_at AT TIME ZONE 'Asia/Jakarta')::date AS day, SUM(%[5]s - %[6]s) AS change
    FROM liability_logs l
    WHERE %[7]s AND l.created_at >= %[8]s AND l.created_at < %[9]s
    GROUP BY 1
),
moved AS (
    SELECT p.at, SUM(d.change) AS change
    FROM days d
    JOIN periods p ON p.day = d.day
    GROUP BY p.at
),
running AS (
    SELECT t.at AS k, COALESCE(m.change, 0) AS change,
        (SELECT position FROM carried) + SUM(COALESCE(m.change, 0)) OVER (ORDER BY t.at) AS closing
    FROM (SELECT DISTINCT at FROM periods) t
    LEFT JOIN moved m ON m.at = t.at
),
base AS (
    SELECT x.k, x.closing - x.change AS opening, x.closing, x.change
    FROM running x
)`,
		sqlDays(days), sqlDays(ats), q.part("COALESCE("+positionAt("pair", opened)+", 0)"), q.scope("pair"),
		q.part("l.balance_after"), q.part("l.balance_after - l.amount"),
		q.scope("l"), opened, closedEdge)
}

// askedStretch is the first day of the earliest asked period and the last day of the latest.
func (q *liabilityQuery) askedStretch() (time.Time, time.Time) {
	var first, last time.Time

	for i, raw := range q.asked {
		day, err := time.Parse(dateLayout, raw)
		if err != nil {
			// ReadKeys checked every asked day before the fill: none reaches here unparsed.
			continue
		}

		end := periodEnd(q.group, day)

		if i == 0 || day.Before(first) {
			first = day
		}

		if i == 0 || end.After(last) {
			last = end
		}
	}

	return first, last
}

// periodEnd is the last day of the period that starts on `day`.
func periodEnd(group analytic_basev1.GroupType, day time.Time) time.Time {
	switch group {
	case analytic_basev1.GroupType_GROUP_TYPE_WEEKLY:
		return day.AddDate(0, 0, 6)
	case analytic_basev1.GroupType_GROUP_TYPE_MONTHLY:
		return day.AddDate(0, 1, -1)
	case analytic_basev1.GroupType_GROUP_TYPE_YEARLY:
		return day.AddDate(1, 0, -1)
	default:
		return day
	}
}

func later(a, b time.Time) time.Time {
	if b.After(a) {
		return b
	}

	return a
}

func earlier(a, b time.Time) time.Time {
	if b.Before(a) {
		return b
	}

	return a
}

// sqlEdge is the JAKARTA MIDNIGHT that opens `day` (the-liability-day-is-the-jakarta-day) as a timestamptz literal —
// formatted from a parsed day, so only digits and dashes reach SQL. The legs' `created_at < edge` is half-open: a leg at
// 23:30 WIB is its day's, one at 00:00 WIB the next day's.
func sqlEdge(day time.Time) string {
	return "TIMESTAMPTZ '" + day.Format(dateLayout) + " 00:00:00+07'"
}

// sqlDays renders days as a date[] literal — formatted from parsed times, so only digits and dashes reach SQL.
func sqlDays(days []time.Time) string {
	parts := make([]string, 0, len(days))
	for _, day := range days {
		parts = append(parts, day.Format(dateLayout))
	}

	return "CAST('{" + strings.Join(parts, ",") + "}' AS date[])"
}
