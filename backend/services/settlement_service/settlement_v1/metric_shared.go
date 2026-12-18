package settlement_v1

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
)

// THE SQL BEHIND THE TWO SETTLEMENT METRICS (settlement-serves-its-headline-and-its-breakdown) — the definition of every
// field, the table a request reads, and the position at a key's end. metric_query.go hands it to the generated reads
// (settlementv1metric): the request checks, the sort, the page and the answer are not written here.

// one-settlement-metric-reads-both-tables: the shop table has no person and the person table no shop.
var errShopAndPerson = connect.NewError(connect.CodeInvalidArgument,
	errors.New("a shop and a person cannot be read together — no settlement report holds both"))

// ── the definition ───────────────────────────────────────────────────────────────────────────────

// measureSQL is THE DEFINITION of every served field, over one key's base sums `b` — the 13 type columns and the
// position at the key's end, in the log's sign (settlement-serves-its-headline-and-its-breakdown). The fill selects it
// to answer and the search orders by it to rank, so the order on screen and the numbers beside it are one computation.
//
// ⚠ `received` IS Σ SettlementTypeMetric's fields, read off its generated field list (the proto's order) — so the
// breakdown explains the headline by construction, and a type added to the breakdown joins `received` with no second
// edit.
var measureSQL = buildMeasureSQL()

func buildMeasureSQL() map[string]string {
	types := fieldNames(settlementv1metric.SettlementTypeMetricFields)

	sales := "(-(b.initial_total + b.initial_total_cancel))"
	received := "(b." + strings.Join(types, " + b.") + ")"
	gap := "(" + sales + " - " + received + ")"

	out := map[string]string{
		"sales":    sales,
		"received": received,
		// A withdrawal is NEGATIVE in the log — money leaving the wallet — and served as what went out.
		"withdrawn": "(-b.withdrawal)",
		"gap":       gap,
		// From the key's own sums, never an average of rates. NULL — unset — with no sale to divide by. It ranks only
		// above a minimum of `sales` (a-take-rate-ranks-above-one-million-of-sales): the proto names both
		// (rank_min_sample, rank_sample_field), and the generated sort orders by them.
		"take_rate":        "CASE WHEN " + sales + " > 0 THEN " + gap + "::float8 / " + sales + "::float8 END",
		"position_to_date": "(-b.close_balance)",
	}

	for _, column := range types {
		out[column] = "b." + column
	}

	return out
}

// fieldNames is a metric's fields as their proto names — the columns its query names them by.
func fieldNames[F ~string](fields []F) []string {
	names := make([]string, 0, len(fields))

	for _, field := range fields {
		names = append(names, string(field))
	}

	return names
}

// measuresSelect renders the fields as their definitions, each named after its field: "(…) AS sales, …".
func measuresSelect(fields []string) string {
	parts := make([]string, 0, len(fields))

	for _, name := range fields {
		parts = append(parts, measureSQL[name]+" AS "+name)
	}

	return strings.Join(parts, ", ")
}

// init refuses a build in which a served field has no definition or a by-type field names no report column — each
// would be silently wrong on every screen. (A rate's minimum without a sample is refused at startup for every service,
// by san_metric.ValidateDescriptors.)
func init() {
	served := append(fieldNames(settlementv1metric.SettlementMetricFields),
		fieldNames(settlementv1metric.SettlementTypeMetricFields)...)

	for _, name := range served {
		if _, ok := measureSQL[name]; !ok {
			panic(fmt.Sprintf("settlement metrics: field %q has no definition in measureSQL", name))
		}
	}

	for _, name := range fieldNames(settlementv1metric.SettlementTypeMetricFields) {
		if _, ok := columnOfType(name); !ok {
			panic("settlement metrics: SettlementTypeMetric." + name + " names no report column")
		}
	}
}

// ── the request ──────────────────────────────────────────────────────────────────────────────────

// metricFilters is what a request's filters narrow the figures to. Every one is a dimension, never the scope.
type metricFilters struct {
	start, end time.Time
	teamID     uint64
	shopID     uint64
	userID     uint64
}

// tableOf picks the table a request reads (one-settlement-metric-reads-both-tables): the person table when it groups
// or filters by a person, the shop table otherwise — a team, a period and the headline agree on either, because every
// log row is folded into both. A shop and a person together is refused.
func tableOf(group analytic_basev1.GroupType, filters metricFilters) (reportGrain, error) {
	person := group == analytic_basev1.GroupType_GROUP_TYPE_USER || filters.userID != 0
	shop := group == analytic_basev1.GroupType_GROUP_TYPE_SHOP || filters.shopID != 0

	if person && shop {
		return reportGrain{}, errShopAndPerson
	}

	if person {
		return userDaily, nil
	}

	return shopDaily, nil
}

// scopeOf renders the WHERE every read of `r` runs under: the caller's team — none from the root team, the one scope
// from which crossing teams is authorised — and each filter. Every value is a parsed id, so it is written as a literal.
func scopeOf(teamID uint64, filters metricFilters) string {
	conditions := []string{"TRUE"}

	if teamID != san_auth.RootTeamID {
		conditions = append(conditions, "r.team_id = "+strconv.FormatUint(teamID, 10))
	}

	if filters.teamID != 0 {
		conditions = append(conditions, "r.team_id = "+strconv.FormatUint(filters.teamID, 10))
	}

	if filters.shopID != 0 {
		conditions = append(conditions, "r.shop_id = "+strconv.FormatUint(filters.shopID, 10))
	}

	if filters.userID != 0 {
		conditions = append(conditions, "r.user_id = "+strconv.FormatUint(filters.userID, 10))
	}

	return strings.Join(conditions, " AND ")
}

// idColumnOf is the report column an id group's rows are keyed by.
func idColumnOf(group analytic_basev1.GroupType) (string, bool) {
	switch group {
	case analytic_basev1.GroupType_GROUP_TYPE_TEAM:
		return "team_id", true
	case analytic_basev1.GroupType_GROUP_TYPE_SHOP:
		return "shop_id", true
	case analytic_basev1.GroupType_GROUP_TYPE_USER:
		return "user_id", true
	default:
		return "", false
	}
}

// ── periods ──────────────────────────────────────────────────────────────────────────────────────

// periodEnd is the last day of the period that starts on `start`. A period starts where san_metric.PeriodStart says —
// a week Monday to Sunday (a-week-is-monday-to-sunday-jakarta); the report's days are already Jakarta days.
func periodEnd(group analytic_basev1.GroupType, start time.Time) time.Time {
	switch group {
	case analytic_basev1.GroupType_GROUP_TYPE_WEEKLY:
		return start.AddDate(0, 0, 6)
	case analytic_basev1.GroupType_GROUP_TYPE_MONTHLY:
		return start.AddDate(0, 1, -1)
	case analytic_basev1.GroupType_GROUP_TYPE_YEARLY:
		return start.AddDate(1, 0, -1)
	default:
		return start
	}
}

// bucket is one period as a row: `at` is its key, its first day, and from/to are the period clipped to the window —
// what its movement is summed over, and the day its position is read at.
type bucket struct {
	at, from, to time.Time
}

// windowBuckets is every period the window touches, oldest first — a quiet one included, since it still has a
// position — each clipped to the window. The search ranks them all; the fill reads the asked ones among them (the
// generated `key IN`), so an asked period the window does not meet has no row and answers zero. A window is a year at
// most (san_metric.DateRange), so this is at most 366 periods.
func windowBuckets(group analytic_basev1.GroupType, filters metricFilters) []bucket {
	out := []bucket{}

	for at := san_metric.PeriodStart(group, filters.start); !at.After(filters.end); at = periodEnd(group, at).AddDate(0, 0, 1) {
		from, to := at, periodEnd(group, at)

		if from.Before(filters.start) {
			from = filters.start
		}

		if to.After(filters.end) {
			to = filters.end
		}

		out = append(out, bucket{at: at, from: from, to: to})
	}

	return out
}

// ── the SQL ──────────────────────────────────────────────────────────────────────────────────────

// sqlDay is a day as a SQL literal. Safe: formatted from a parsed time, so only digits and dashes reach SQL — and a
// literal, not a parameter, so a prepared statement is never planned once for any window (the reason supplier's window
// gives: audits/services/supplier_service/performances/AnalyticGroupSearch.md, finding 2).
func sqlDay(day time.Time) string {
	return "DATE '" + day.Format(dateLayout) + "'"
}

// sqlDays renders days as a date[] literal.
func sqlDays(days []time.Time) string {
	parts := make([]string, 0, len(days))
	for _, day := range days {
		parts = append(parts, day.Format(dateLayout))
	}

	return "CAST('{" + strings.Join(parts, ",") + "}' AS date[])"
}

// idBase is one row per id with a position at or before the window's end — `base`, keyed `k`, the id — carrying the
// window's movement and that position:
//
//   - a key exists once it holds ANY row up to the window's end, so a key quiet in the window still carries its
//     position in;
//   - the position is THE RUNNING SUM: Σ change over every row of the key up to the window's end — close(D) by its
//     definition (the-carry-materialises-the-day-boundary-position), summed over the key's positions at once;
//   - a row with no id recorded is left out — no key and no fill: an asked 0 matches nothing (`<> 0` below). Only a
//     metric whose doc names key 0 as its own row serves one (the-headline-is-the-sum-of-its-rows, owner 2026-11-30 —
//     every other metric keeps its answers as before).
//
// ONE PASS, one hash aggregate: the movement is the same sums FILTERed to the window, so nothing is materialised or
// sorted per position (audits/services/settlement_service/performances/MetricData.md, finding 2). The fill's asked
// keys (the generated `g.key IN (…)`) reach the scan: `k` is the grouped column, so Postgres moves the condition below
// the GROUP BY.
func idBase(grain reportGrain, column, scope string, filters metricFilters) string {
	return fmt.Sprintf(`
WITH base AS (
    SELECT r.%[2]s AS k, %[5]s, COALESCE(SUM(r.change), 0) AS close_balance
    FROM %[1]s r
    WHERE %[3]s AND r.%[2]s <> 0 AND r.day <= %[4]s
    GROUP BY r.%[2]s
)`,
		grain.table, column, scope, sqlDay(filters.end),
		movementSumsWhere("r", "r.day >= "+sqlDay(filters.start)))
}

// timeBase is one row per bucket — `base`, keyed `k`, its first day — carrying the movement over the clipped bucket
// and the position at its last day. A bucket with no row is still a row, its position carried from the last day
// before it.
//
// THE POSITION IS ONE RUNNING SUM (the-carry-materialises-the-day-boundary-position: close(D) = Σ change up to D), the
// shape financial_account's balance series took (the-balance-series-is-a-running-sum):
//
//   - `carried` — Σ change over every row before the buckets' first day, read ONCE;
//   - `days` — the buckets' span summed per day, read ONCE;
//   - `running` — carried + Σ change OVER (ORDER BY day), so a bucket's position is the running value at its last
//     day with a row. MATERIALIZED: inlined, the window was re-run once per bucket.
//
// No bucket re-reads history (audits/services/settlement_service/performances/MetricData.md, finding 1): every
// per-bucket join is over `days`, a row per day of the span.
//
// `position` false — no asked field reads the position (the breakdown by type, or a search by a movement): `carried` is
// 0 and nothing before the buckets is read, so asking the breakdown beside the headline (two queries since
// one-interface-per-metric) never reads the history twice. Every movement is the same; `close_balance` is then the
// span's own running sum, and no field reads it.
func timeBase(grain reportGrain, scope string, buckets []bucket, position bool) string {
	ats := make([]time.Time, 0, len(buckets))
	froms := make([]time.Time, 0, len(buckets))
	tos := make([]time.Time, 0, len(buckets))

	lo, hi := buckets[0].from, buckets[0].to

	for _, b := range buckets {
		ats = append(ats, b.at)
		froms = append(froms, b.from)
		tos = append(tos, b.to)

		if b.from.Before(lo) {
			lo = b.from
		}

		if b.to.After(hi) {
			hi = b.to
		}
	}

	carried := fmt.Sprintf(`SELECT COALESCE(SUM(r.change), 0) AS close_balance
    FROM %s r
    WHERE %s AND r.day < %s`, grain.table, scope, sqlDay(lo))
	if !position {
		carried = `SELECT 0 AS close_balance`
	}

	return fmt.Sprintf(`
WITH buckets AS (
    SELECT * FROM unnest(%[3]s, %[4]s, %[5]s) AS t(at, bucket_from, bucket_to)
),
carried AS (
    %[11]s
),
days AS (
    SELECT r.day, %[8]s
    FROM %[1]s r
    WHERE %[2]s AND r.day BETWEEN %[6]s AND %[7]s
    GROUP BY r.day
),
running AS MATERIALIZED (
    SELECT d.day, (SELECT close_balance FROM carried) + SUM(d.change) OVER (ORDER BY d.day) AS close_balance
    FROM days d
),
base AS (
    SELECT t.at AS k, %[9]s, COALESCE(c.close_balance, (SELECT close_balance FROM carried)) AS close_balance
    FROM buckets t
    LEFT JOIN LATERAL (
        SELECT %[10]s
        FROM days d
        WHERE d.day BETWEEN t.bucket_from AND t.bucket_to
    ) m ON TRUE
    LEFT JOIN LATERAL (
        SELECT x.close_balance
        FROM running x
        WHERE x.day <= t.bucket_to
        ORDER BY x.day DESC
        LIMIT 1
    ) c ON TRUE
)`,
		grain.table, scope, sqlDays(ats), sqlDays(froms), sqlDays(tos), sqlDay(lo), sqlDay(hi),
		movementSums("r"), movementsFrom("m"), movementSums("d"), carried)
}

// readsPosition reports whether any of the fields reads the position at a key's end — its definition reads
// `b.close_balance` (position_to_date) — and so whether a time group's read needs the history before its window.
func readsPosition(fields []string) bool {
	for _, name := range fields {
		if strings.Contains(measureSQL[name], "b.close_balance") {
			return true
		}
	}

	return false
}
