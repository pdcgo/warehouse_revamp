# ExpenseList — performance audit

**Verdict:** 🔴 heavy — an **all-time note search** (Biaya's list shape, #460) still reads every note of the team three
times a call: 145 ms median (custom plan) / 262 ms (generic) at 548 000 rows, two of its queries over 50 ms. Migration
`00010`'s index took it from 540–580 ms; the rest is a query rewrite, not built.
**Measured:** 2026-12-15 · `expense_service/expense_v1/expense_list.go` · seed 548 000 rows in `expense_records` (ten
teams × 54 800 expenses over 2024-01-01 … 2026-12-31 + 2 192 corrections each; ten note phrases, so one word matches a
tenth of the rows; three paying accounts) · warm, 7 runs, median · `TestPerf_ExpenseListShape`
(`expense_list_types_perf_test.go`, `-tags perfaudit`), `VACUUM expense_records` on `warehouse_test` first.

| case (20 a page) | before 00010 — custom | with 00010 — custom | before — generic | with — generic | queries |
| --- | --- | --- | --- | --- | --- |
| a month, everything (control) | 3.3 / 3.0 ms | 3.4 ms | 116 / 131 ms | 147 ms | 4 |
| a month, one account | 3.5 / 3.1 ms | 3.1 ms | 121 / 131 ms | 129 ms | 4 |
| all time, one account | 109 / 104 ms | 25 ms | 222 / 267 ms | 143 ms | 4 |
| a month, a search | 10.2 / 9.5 ms | 7.8 ms | 187 / 199 ms | 134 ms | 4 |
| a month, a search only corrections hold | 8.3 / 7.9 ms | 6.8 ms | 130 / 148 ms | 96 ms | 4 |
| a month, a search and a group | 9.9 / 11.8 ms | 7.0 ms | 172 / 220 ms | 136 ms | 4 |
| **all time, a search** | **583 / 537 ms** | **145 ms** | 438 / 438 ms | 262 ms | 4 |
| all time, a search nothing matches | 474 / 540 ms | 131 ms | 194 / 172 ms | 154 ms | 3 |

*before* is measured twice, first and last (old, new, new, old on one seed). Query count is flat (no N+1): COUNT, the
page, `adjustedSums`, the totals — 3 when the page is empty.

```mermaid
pie showData
    title All time with a search, with 00010 (custom plan, ms)
    "COUNT" : 54
    "the page" : 40
    "totals" : 56
```

---

## Queries — all time, a search (`listrik`)

| # | What | Before 00010 | With 00010 | Verdict |
| --- | --- | --- | --- | --- |
| 1 | `SELECT count(*) … WHERE team_id = ? AND expenseOfRow IN (SELECT expenseOfRow … note ILIKE ?)` | 144 ms, Parallel **Seq Scan** of every team | 54 ms, Bitmap on `expense_records_team_expense_idx`, Hash Semi Join | 🔴 > 50 ms |
| 2 | the page — same WHERE, `ORDER BY occurred_at DESC, id DESC LIMIT 20` | 245 ms, Nested Loop Semi Join, **1 084 330 rows removed by join filter** | 40 ms, one index lookup per walked row | 🟡 |
| 3 | `adjustedSums` — `adjusts_expense_id IN (20 ids)` | 0.05 ms | 0.08 ms | ok |
| 4 | totals — `SUM(amount) GROUP BY kind, type`, same WHERE without Jenis | 155 ms, Parallel **Seq Scan** | 56 ms, Bitmap + Hash Semi Join | 🔴 > 50 ms |

---

## Findings

### 1. An all-time search re-read the matched set for every row it walked ✅ fixed by 00010

The page planned a nested-loop semi join whose inner side was the materialised match set (5 480 rows): 208 outer rows ×
5 480 = 1.08 M comparisons to fill 20 rows.

```
Limit (actual time=122.216..245.170 rows=20)
  ->  Nested Loop Semi Join  Join Filter: (CASE … END = CASE … END)  Rows Removed by Join Filter: 1084330
        ->  Index Scan using expense_records_team_period_idx  (rows=208)
        ->  … Parallel Seq Scan on expense_records expense_records_1  Rows Removed by Filter: 188147
```

With `expense_records_team_expense_idx (team_id, expenseOfRow)` each walked row is one lookup:

```
Nested Loop Semi Join (actual time=0.094..0.590 rows=20 loops=3)
  ->  Parallel Index Scan using expense_records_team_period_idx
  ->  Index Scan using expense_records_team_expense_idx  Index Cond: (team_id = 2 AND CASE … END = CASE … END)
        Filter: (note ~~* '%listrik%')
```

**→ Applied** (a-pure-index-is-added-without-asking): `00010_expense_records_team_expense_idx.sql`. Its writers, timed in
one process with and without it (`TestPerf_ExpenseListShapeWriters`, 15 runs each, old / new / new / old) — all within
noise: ExpenseCreate 1.04 | 1.45, 1.13 | 1.56 ms · ExpenseAdjust 1.54 | 2.08, 2.12 | 2.22 ms · CapitalFromAccount
1.47 | 1.58, 1.71 | 1.72 ms.

### 2. The search's sub-select runs three times a call over every note of the team 🔴

COUNT, the page and the totals each rebuild `expenseOfRow IN (SELECT … note ILIKE …)` — 57 000 notes read three times
(≈ 35 ms each) for an all-time search. No index removes that for a common word: the match is a tenth of the rows.

**→ Recommend:** compute the matched expense ids ONCE per call (one `Pluck` of `expenseOfRow` with the note filter) and
pass them to the three reads as `expenseOfRow = ANY(CAST(? AS bigint[]))` — one ILIKE pass instead of three, expected
≈ 145 → 60–70 ms. A query rewrite: needs the owner's OK (it is not a pure index). The array can be large on a common
word over years (5 480 ids here) — measure the Docker-loopback parameter cost the skill notes before choosing it. I would
take it only if all-time searches turn out to be used; the page opens on this month (3–10 ms).

### 3. A trigram GIN on `note` is a loss for the common case 🟡 — not added

Measured in the same run: a month with a common word 10 → 41 ms (the planner ANDs the team index with the GIN, which
returns the word's 55 000 rows across every team); an all-time search 583 → 245 ms, where 00010 alone gives 145 ms; it
wins only when the words match almost nothing (all time, no match: 474 → 69 ms). It also needs `CREATE EXTENSION pg_trgm` in
expense_service's migrations.

**→ Recommend:** no trigram index unless searches for rare words over long periods become the norm.

### 4. An account index adds little beside 00010 🟡 — not added

`(team_id, finance_account_id, occurred_at DESC, id DESC)`: all time with an account 25 → 14 ms (custom) and 143 → 138
ms (generic) on top of 00010; alone it does 109 → 13 ms. 00010 already took that read off its parallel seq scan of every
team (it reads the team from the smaller index). A month with an account is 3 ms either way.

**→ Recommend:** leave it out; add it if an all-time account read is measured slow on real data.

### 5. Every month read is ~120–150 ms under the GENERIC plan 🟡 — not this slice's

The control (today's month read, no new filter) is 3.3 ms custom and 116–147 ms under `force_generic_plan`, with or
without the new filters or indexes: the generic plan cannot see the date range's selectivity. pgx prepares each
statement and Postgres may switch to the generic plan after five runs (seen in the auto-mode run as single statements
taking 22 ms whose custom EXPLAIN is 2.7 ms).

**→ Recommend:** a separate audit of the date-range reads under the generic plan (all of expense_service's period
reads share it); not touched here.

---

## Not measured

- concurrency — ExpenseList is a READ; the san_race harness is for write RPCs
- cache-cold behaviour (every figure is warm, 7 runs)
- real note distribution — the seed's ten phrases make one word match 10 % of the rows; real notes are more varied, so
  a real search matches fewer rows (cheaper page, the same three ILIKE passes)

---

## Open questions

- [ ] Finding 2's rewrite (one ILIKE pass per call): A — build it with its old-vs-new proof; B (recommended) — wait until
  all-time searches are seen in use; C — never.

---

## History

| Date | Median (all time, a search) | Queries | Change |
| --- | --- | --- | --- |
| 2026-12-15 | 583 / 537 ms → 145 ms | 4 | first audit (#460); `00010` index applied |
