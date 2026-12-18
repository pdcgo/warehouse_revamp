package financial_account_v1

import (
	"context"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// builds reports whether the query's final SELECT — the figures, after the base rows — names `field`.
func builds(t *testing.T, sql string, field string) bool {
	t.Helper()

	at := strings.LastIndex(sql, "\nSELECT ")
	if at < 0 {
		t.Fatalf("no final SELECT in:\n%s", sql)
	}

	return regexp.MustCompile(`\bAS ` + field + `\b`).MatchString(sql[at:])
}

// SELECT NARROWS THE QUERY (a-metric-loads-every-field-unless-select-narrows-it): the generated search ranking the
// accounts by change selects the change — the query builds it and none of the other twelve; never called, it builds
// all thirteen.
func TestMetricQuery_SelectNarrowsTheFields(t *testing.T) {
	queries := financeMetricQueries{db: san_testdb.DB(t), now: time.Now}
	ctx := context.Background()

	day := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	changes := func(fields ...financial_accountv1metric.AccountChangeMetricField) string {
		query, err := queries.NewAccountChangeMetricQuery(ctx, 2)
		if err != nil {
			t.Fatal(err)
		}

		query.FilterDateRange(day, day.AddDate(0, 0, 30))
		query.GroupByAccount()

		if fields != nil {
			query.Select(fields)
		}

		return financial_accountv1metric.AccountChangeMetricRawSql(query)
	}

	narrowed := changes(financial_accountv1metric.AccountChangeMetric_Change)
	for _, field := range financial_accountv1metric.AccountChangeMetricFields {
		want := field == financial_accountv1metric.AccountChangeMetric_Change
		if builds(t, narrowed, string(field)) != want {
			t.Fatalf("ranked by change, %s built = %v, want %v:\n%s", field, !want, want, narrowed)
		}
	}

	whole := changes()
	for _, field := range financial_accountv1metric.AccountChangeMetricFields {
		if !builds(t, whole, string(field)) {
			t.Fatalf("no Select, %s is not built:\n%s", field, whole)
		}
	}
}

// ONLY A BALANCE READS THE HISTORY: a headline's or a time group's read looks before its window only when an asked
// field is a balance (opening_balance, closing_balance — the running sum) — so Change types, asked beside Account
// changes as its own query since one-interface-per-metric, never reads the history a second time; nor does a search of
// the periods by a movement, which sums that movement alone. An id group always reads it: an account quiet in the
// window is a key by its balance.
func TestMetricQuery_OnlyABalanceReadsTheHistory(t *testing.T) {
	queries := financeMetricQueries{db: san_testdb.DB(t), now: time.Now}
	ctx := context.Background()

	day := time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC)
	history := "r.day < DATE '2026-03-01'"

	changes := func(group func(financial_accountv1metric.AccountChangeMetricQueryIface), fields ...financial_accountv1metric.AccountChangeMetricField) string {
		query, err := queries.NewAccountChangeMetricQuery(ctx, 2)
		if err != nil {
			t.Fatal(err)
		}

		query.FilterDateRange(day, day.AddDate(0, 0, 30))
		group(query)

		if fields != nil {
			query.Select(fields)
		}

		return financial_accountv1metric.AccountChangeMetricRawSql(query)
	}

	summary := financial_accountv1metric.AccountChangeMetricQueryIface.GroupBySummary
	daily := financial_accountv1metric.AccountChangeMetricQueryIface.GroupByDaily
	byAccount := financial_accountv1metric.AccountChangeMetricQueryIface.GroupByAccount

	if sql := changes(summary); !strings.Contains(sql, history) {
		t.Fatalf("the headline's balances must read the history before the window:\n%s", sql)
	}

	if sql := changes(daily, financial_accountv1metric.AccountChangeMetric_ClosingBalance); !strings.Contains(sql, history) {
		t.Fatalf("ranking the days by closing balance must read the history before the window:\n%s", sql)
	}

	if sql := changes(daily, financial_accountv1metric.AccountChangeMetric_Expense); strings.Contains(sql, history) {
		t.Fatalf("ranking the days by expense reads no history:\n%s", sql)
	}

	if sql := changes(daily, financial_accountv1metric.AccountChangeMetric_Expense); !strings.Contains(sql, "SUM(r.expense)") ||
		strings.Contains(sql, "SUM(r.restock)") || strings.Contains(sql, "SUM(r.change)") {
		t.Fatalf("ranking the days by expense sums expense alone:\n%s", sql)
	}

	if sql := changes(byAccount, financial_accountv1metric.AccountChangeMetric_Change); !strings.Contains(sql, history) {
		t.Fatalf("the accounts are keyed by their balance up to the window's end — the history is read:\n%s", sql)
	}

	for name, group := range map[string]func(financial_accountv1metric.AccountChangeTypeMetricQueryIface){
		"summary": financial_accountv1metric.AccountChangeTypeMetricQueryIface.GroupBySummary,
		"daily":   financial_accountv1metric.AccountChangeTypeMetricQueryIface.GroupByDaily,
	} {
		types, err := queries.NewAccountChangeTypeMetricQuery(ctx, 2)
		if err != nil {
			t.Fatal(err)
		}

		types.FilterDateRange(day, day.AddDate(0, 0, 30))
		group(types)

		if sql := financial_accountv1metric.AccountChangeTypeMetricRawSql(types); strings.Contains(sql, history) {
			t.Fatalf("change types by %s read no history:\n%s", name, sql)
		}
	}
}
