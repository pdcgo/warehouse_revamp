# SettlementDeductionTotal — performance audit

**Verdict:** 🟢 light — one aggregate over the team's rows of `shop_settlement_daily_reports`, one row back: 2 ms over a
month, 24 ms over a year, 71 ms over Laba ditahan's long window (three years of a 200-shop team). It is asked once per
Laba Rugi window beside settlement's `MetricData` SUMMARY, which sums the same rows and costs 44 ms (a month) / 130 ms
(a year) on the same seed — the report's settlement source grows by about 5 % (a month) to 20 % (a year).
**Measured:** 2026-12-21 · `settlement_service/settlement_v1/settlement_deduction_total.go` (#504) · seed: the team 200
shops × 1 095 days (2024-01-01 … 2026-12-30, 219 000 rows, a deduction on every row) and another team 200 shops × 364
days (72 800 rows) · warm, 5 runs ·
[`settlement_deduction_total_perf_test.go`](../../../../backend/services/settlement_service/settlement_v1/settlement_deduction_total_perf_test.go)
(`-tags perfaudit`), measured beside four other cards' work on the machine.

| window | median | queries | plan |
| --- | --- | --- | --- |
| a month (2026-11-01 … 11-30) | 2.2 ms | 1 | Bitmap Index Scan `shop_settlement_daily_reports_day_idx` → 6 000 rows |
| a year (2026) | 24 ms | 1 | Parallel Seq Scan (≈73 000 rows the team's of ≈292 000) |
| Laba ditahan, 2020-01-01 … 2026-11-30 | 71 ms | 1 | Parallel Seq Scan (≈213 000 rows) |
| *for scale:* `MetricData` SUMMARY, both metrics, a month | 44 ms | 4 | — |
| *for scale:* `MetricData` SUMMARY, both metrics, a year | 130 ms | 4 | — |

With two teams in the table the team filter is not selective, so Postgres takes the day index or a sequential scan; with
many teams the scope index `shop_settlement_daily_reports_team_day_idx (team_id, day)` serves it (the metric's own
reads rely on the same one). No index added: nothing to gain at these figures.

## Queries

| # | What | Rows | Time | Verdict |
| --- | --- | --- | --- | --- |
| 1 | `SELECT 0 - COALESCE(SUM(deduction), 0) FROM shop_settlement_daily_reports WHERE team_id = ? AND day >= ? AND day <= ?` | 1 | 2–71 ms | 🟢 |

## In the financial report

The adapter asks it ONCE per window (no span cap), after the window's year-chunked `MetricData` calls, inside the same
settlement source call: a selling team's Laba Rugi makes 2 more statements (the period and the one before), a Neraca 3
more (its Laba ditahan windows and the period's). Against the report's measured 190–260 ms a month and 5–7 s a Neraca
([FinancialReportIncomeStatement.md](../../financial_report_service/performances/FinancialReportIncomeStatement.md),
[FinancialReportBalanceSheet.md](../../financial_report_service/performances/FinancialReportBalanceSheet.md)), within
their noise.

## History

- 2026-12-21 — built (#504) and measured.
