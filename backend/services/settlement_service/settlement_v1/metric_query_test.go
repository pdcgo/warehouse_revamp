package settlement_v1

import (
	"context"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// builds reports whether the query's final SELECT — the figures, after the base sums — names `field`.
func builds(t *testing.T, sql string, field string) bool {
	t.Helper()

	at := strings.LastIndex(sql, "SELECT b.k AS key")
	if at < 0 {
		t.Fatalf("no final SELECT in:\n%s", sql)
	}

	return regexp.MustCompile(`\bAS ` + field + `\b`).MatchString(sql[at:])
}

// SELECT NARROWS THE QUERY (a-metric-loads-every-field-unless-select-narrows-it): the generated search ranking by take
// rate selects the rate and its sample, sales — the query builds those two and none of the other four; never called,
// it builds all six. The breakdown narrows the same way.
func TestMetricQuery_SelectNarrowsTheFields(t *testing.T) {
	db := san_testdb.DB(t)
	queries := settlementMetricQueries{db: db}
	ctx := context.Background()

	day := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	headline := func(fields ...settlementv1metric.SettlementMetricField) string {
		query, err := queries.NewSettlementMetricQuery(ctx, 2)
		if err != nil {
			t.Fatal(err)
		}

		query.FilterDateRange(day, day.AddDate(0, 0, 30))
		query.GroupByShop()

		if fields != nil {
			query.Select(fields)
		}

		return settlementv1metric.SettlementMetricRawSql(query)
	}

	narrowed := headline(settlementv1metric.SettlementMetric_TakeRate, settlementv1metric.SettlementMetric_Sales)
	for _, field := range settlementv1metric.SettlementMetricFields {
		want := field == settlementv1metric.SettlementMetric_TakeRate || field == settlementv1metric.SettlementMetric_Sales
		if builds(t, narrowed, string(field)) != want {
			t.Fatalf("ranked by take rate, %s built = %v, want %v:\n%s", field, !want, want, narrowed)
		}
	}

	whole := headline()
	for _, field := range settlementv1metric.SettlementMetricFields {
		if !builds(t, whole, string(field)) {
			t.Fatalf("no Select, %s is not built:\n%s", field, whole)
		}
	}

	types, err := queries.NewSettlementTypeMetricQuery(ctx, 2)
	if err != nil {
		t.Fatal(err)
	}

	types.FilterDateRange(day, day.AddDate(0, 0, 30))
	types.GroupByDaily()
	types.Select([]settlementv1metric.SettlementTypeMetricField{settlementv1metric.SettlementTypeMetric_Fund})

	sql := settlementv1metric.SettlementTypeMetricRawSql(types)
	if !builds(t, sql, "fund") || builds(t, sql, "other") {
		t.Fatalf("the breakdown ranked by fund builds fund alone:\n%s", sql)
	}
}

// ONLY THE POSITION READS THE HISTORY: a headline's or a time group's read sums the rows before its window only when an
// asked field is the position (position_to_date, the running sum) — so the breakdown by type, asked beside the
// headline as its own query since one-interface-per-metric, never reads the history a second time (Laporan Keuangan
// asks both over a month: audits/services/financial_report_service/performances/FinancialReportIncomeStatement.md).
func TestMetricQuery_OnlyThePositionReadsTheHistory(t *testing.T) {
	db := san_testdb.DB(t)
	queries := settlementMetricQueries{db: db}
	ctx := context.Background()

	day := time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC)
	history := "r.day < DATE '2026-03-01'"

	headline := func(daily bool, fields ...settlementv1metric.SettlementMetricField) string {
		query, err := queries.NewSettlementMetricQuery(ctx, 2)
		if err != nil {
			t.Fatal(err)
		}

		query.FilterDateRange(day, day.AddDate(0, 0, 30))

		if daily {
			query.GroupByDaily()
		} else {
			query.GroupBySummary()
		}

		if fields != nil {
			query.Select(fields)
		}

		return settlementv1metric.SettlementMetricRawSql(query)
	}

	if sql := headline(false); !strings.Contains(sql, history) {
		t.Fatalf("the headline's position must read the history before the window:\n%s", sql)
	}

	if sql := headline(true, settlementv1metric.SettlementMetric_PositionToDate); !strings.Contains(sql, history) {
		t.Fatalf("ranking the days by position must read the history before the window:\n%s", sql)
	}

	if sql := headline(true, settlementv1metric.SettlementMetric_Sales); strings.Contains(sql, history) {
		t.Fatalf("ranking the days by sales reads no history:\n%s", sql)
	}

	types, err := queries.NewSettlementTypeMetricQuery(ctx, 2)
	if err != nil {
		t.Fatal(err)
	}

	types.FilterDateRange(day, day.AddDate(0, 0, 30))
	types.GroupBySummary()

	if sql := settlementv1metric.SettlementTypeMetricRawSql(types); strings.Contains(sql, history) {
		t.Fatalf("the breakdown by type reads no history:\n%s", sql)
	}
}
