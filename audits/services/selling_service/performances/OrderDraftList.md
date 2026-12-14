# OrderDraftList — performance audit (the search and the shop filter)

**Verdict:** 🟡 one read stays heavy-ish. The search the owner picked
([the-drafts-list-searches-and-filters-by-shop](../../../../docs/technical/frontend/order_draft_decision.md#the-drafts-list-searches-and-filters-by-shop),
backlog #376) reads three tables with `ILIKE '%term%'`. With no index, every search costs **0.6–0.9 s**. Selling `00064`
adds three GIN trigram indexes. With them, an order number, phone, username, resi, buyer name or rare title word takes
**4–11 ms**. A short term takes **42–64 ms**.

What stays heavy is [finding 1](#1-a-title-word-on-half-the-drafts-reads-every-teams-matching-lines-): a title word that
half the drafts carry takes **115–178 ms**, and that cost grows with every team's drafts.

**Measured:** 2026-12-11 · `selling_service/selling_v1/order_draft_list.go` + `order_draft_search.go` · seed 50 000
`order_drafts` in team 2, ten authors with 5 000 each over five shops, a third ready. Each draft has distinct order numbers,
phones and resi (a third with no resi yet) and distinct-ish usernames. There are 300 buyer names, 50 000
`order_draft_addresses` and 150 000 `order_draft_items` (3 a draft) over 300 titles: six of 30 product kinds say "Kaos",
which puts "kaos" in 47 % of the drafts, and "Lasem" is on one title, 1.4 % of the drafts. The GIN pending lists were
flushed and the tables analysed. Caller: author 7 (5 000 drafts), page 1 of 20, warm, median of 5. Every call is 5
queries: ready count, total, page, item counts and addresses. Probe: `TestPerf_OrderDraftListSearch` in
[order_draft_list_perf_test.go](../../../../backend/services/selling_service/selling_v1/order_draft_list_perf_test.go)
(`-tags perfaudit`). Before = the same process with `00064`'s indexes dropped inside a savepoint.

## Before → after (the built shapes)

| term | matches (ready) | no index | with `00064` | custom / generic plan | shape |
| --- | --- | --- | --- | --- | --- |
| no search (control) | 5 000 (1 667) | 11–33 ms | 11 ms | 17 / 16 ms | — |
| shop only | 1 000 (334) | 8–19 ms | 7 ms | 16 / 12 ms | `shop_id = ?` on the scope |
| ref fragment (6 chars) | 1 | 922 ms | **4.7 ms** | 6.5 / 5.0 ms | ids first |
| phone fragment (6 digits) | 1 | 737 ms | **4.2 ms** | 6.0 / 4.0 ms | ids first |
| username (whole, upper case) | 1 | 702 ms | **4.6 ms** | 8.2 / 5.2 ms | ids first |
| resi (whole) | 1 | 754 ms | **8.5 ms** | 12 / 10 ms | ids first |
| buyer name ("first last") | 13 (4) | 770 ms | **11 ms** | 16 / 13 ms | ids first |
| rare title word ("lasem") | 72 (24) | 655 ms | **8.8 ms** | 16 / 16 ms | ids first |
| rare word + a shop | 16 (5) | 594 ms | **9.8 ms** | 14 / 11 ms | ids first |
| **common title word ("kaos")** | **2 372 (811)** | 698 ms | **115 ms** | **178 / 149 ms** | ids first — 🟡 [finding 1](#1-a-title-word-on-half-the-drafts-reads-every-teams-matching-lines-) |
| 2-character term ("ka") | 4 060 (1 378) | 63 ms | **42 ms** | 61 / 64 ms | the scan (no trigram to look up) |

The figures come from the third run, the cleanest. Earlier runs put the before at 0.47–1.04 s and the after within
±30 %. ✅ No N+1: every case is 5 queries. ✅ The ready count, the total and the page follow the search and the shop,
and every shape gives the same totals.

## How the shape was picked

The probe times the real handler under each shape, swapped through `SetOrderDraftSearchMatch`. All figures are with
`00064`:

| term | ids first | the scan (built) | id sets `IN (…)` | EXISTS without `OFFSET 0` |
| --- | --- | --- | --- | --- |
| ref / phone / username / resi | **3.8–8.8 ms** | 78–86 ms | 22–25 ms | 25–32 ms |
| buyer name | **10 ms** | 87 ms | 34 ms | 42 ms |
| rare title word | **12 ms** | 85 ms | 21 ms | 22 ms |
| common title word | 149 ms | **52 ms** | 112 ms | 81 ms |
| 2-character term | 642 ms | **47 ms** | 407 ms | 286 ms |

- **A term pg_trgm can serve (`trigramsServe`) → ids first.** This is `orderSearchIDsFirst`'s shape. It is 8–20× faster
  than any scan on the terms people type (an order number, a phone, a name, a resi). Its worst case is a word on half the
  drafts: [finding 1](#1-a-title-word-on-half-the-drafts-reads-every-teams-matching-lines-).
- **A term it cannot serve → the scan.** The scan tests the draft's own three columns, then a correlated `EXISTS` on its
  address row and on its lines, each probed through the draft's key. It takes 42–64 ms, where id sets take 407 ms and
  ids first 642 ms: with no trigram to look up, both of those read every team's rows.
- **`OFFSET 0` inside each `EXISTS` is load-bearing.** Without it the planner turns each `EXISTS` into a hashed SubPlan:
  a sequential read of all 50 000 address rows and all 150 000 lines, every team's (2-character term: 286–370 ms instead
  of 42–64 ms). The mutation check cannot see this — it is a speed guard, so this probe is its test.

## EXPLAIN — key lines (the total's `COUNT`, author 7)

- **ref fragment, no index:** `InitPlan 1 → Append` of `Seq Scan on order_drafts d` (80 ms),
  `Seq Scan on order_draft_addresses a_1` (55 ms) and `Seq Scan on order_draft_items i_1` (121 ms) — **256 ms**. The
  ready count and the page pay it again.
- **ref fragment, with `00064`:** the same `InitPlan`, now `BitmapOr` of three `Bitmap Index Scan on
  order_drafts_search_trgm_idx`, `BitmapOr` of two on `order_draft_addresses_customer_trgm_idx`, and one on
  `order_draft_items_name_trgm_idx`. Then `Index Scan using order_drafts_pkey`, `Index Cond: (id = ANY ((InitPlan
  1).col1))` — **0.1 ms**.
- **"kaos", with `00064`:** the `Bitmap Index Scan on order_draft_items_name_trgm_idx` returns **29 574 lines**. A
  `HashAggregate` folds them to **24 103 draft ids** (every author's), and the scope keeps 2 372 of them — **43 ms** a
  statement, three statements a call.
- **"ka", the scan:** `Bitmap Index Scan on order_drafts_team_author_idx` (5 000 rows). Then
  `Filter: … OR EXISTS(SubPlan 1) OR EXISTS(SubPlan 2)`, where SubPlan 1 is `Index Scan using
  order_draft_addresses_draft_unique` and SubPlan 2 is `Index Scan using order_draft_items_draft_idx`, `loops=4959` —
  **25 ms** for the total and **14 ms** for the ready count. The page stops at 20 rows (0.3 ms).

## The writers — with and without `00064`, one process, one seed

Each writer call runs in a savepoint that is rolled back after it, so every pass writes the same rows. Seven calls a
phase after a warm-up, phases in the order WITHOUT → WITH → WITH → WITHOUT. The control read touches no index.

| writer (whole call, median) | no index #1 | index #1 | index #2 | no index #2 | HOT (no index → index) |
| --- | --- | --- | --- | --- | --- |
| OrderDraftPush — a new draft, its address, 3 lines | 4.3 ms | 3.5 ms | 2.8 ms | 3.3 ms | — |
| OrderDraftUpdate — buyer, phone, username, resi, 3 lines (seeded row) | 5.0 ms | 3.6 ms | 3.7 ms | 3.6 ms | 0 / 5 → 0 / 5 (full pages) |
| OrderDraftUpdate — platform total only (seeded row) | 3.2 ms | 2.5 ms | 2.6 ms | 2.4 ms | 0 / 2 → 0 / 2 (full pages) |
| OrderDraftUpdate — buyer, username, resi (fresh row) | 2.6 ms | 2.4 ms | 2.6 ms | 2.2 ms | **2 / 2 → 0 / 2** |
| OrderDraftUpdate — platform total only (fresh row) | 2.6 ms | 2.3 ms | 2.3 ms | 2.2 ms | 2 / 2 → 2 / 2 |
| OrderDraftDelete — one draft | 0.53 ms | 0.53 ms | 0.51 ms | 0.54 ms | — |
| control: OrderDraftDetail (no write) | 1.6 ms | 1.5 ms | 1.3 ms | 1.3 ms | — |

Statement by statement (`EXPLAIN ANALYZE` execution time, median of 7, the same four phases):

| statement | no index #1 | index #1 | index #2 | no index #2 |
| --- | --- | --- | --- | --- |
| INSERT order_drafts (1 row) | 0.098 | 0.088 | 0.096 | 0.075 ms |
| INSERT order_draft_addresses (1 row) | 0.102 | 0.088 | 0.098 | 0.072 ms |
| INSERT order_draft_items (3 rows) | 0.127 | 0.137 | 0.147 | 0.125 ms |
| UPDATE order_drafts username + resi (fresh row) | 0.063 | 0.081 | 0.090 | 0.052 ms |
| UPDATE order_draft_addresses name (fresh row) | 0.096 | 0.103 | 0.101 | 0.073 ms |

**No writer's whole call moves past the noise.** Every writer stays within the control's run-to-run spread, and none
comes near 2×, so the index is kept: a pure index with a measured gain
(`a-pure-index-is-added-without-asking`).

Inside the calls, two rises are steady:

- **An edit of a searched column is no longer a HOT update.** This covers the buyer's name, phone, username or resi, which
  a person corrects in OrderDraftUpdate and a re-push writes. Each such update now writes an entry into every index of its
  table (`order_drafts` has six). The statement goes from 0.05–0.06 ms to 0.08–0.09 ms.
- **Inserts add ≈0.01–0.02 ms each**, into the GIN pending list.

An update of an unsearched column (the price, the courier, the dates) stays HOT. The lines' quantity edits never touch
`external_name`. A delete leaves its GIN entries to vacuum.

Per seven passes, the GIN pending list never filled. A live table's fast-update list is flushed by autovacuum or by the
insert that crosses `gin_pending_list_limit` (4 MB). That insert pays the flush, a cost no rolled-back probe can show.

## Findings

### 1. A title word on half the drafts reads every team's matching lines 🟡

**What.** "kaos" takes 115 ms custom / 149–178 ms in the plan-mode runs, against 4–11 ms for every other term. Ids
first computes the matching draft ids before the scope: the GIN index gives every line whose title holds the word, in
every team. At 50 000 drafts that is 29 574 lines, or 24 103 draft ids, and the scope keeps one author's 2 372. The id set
grows with the whole table, not with the caller's drafts: at ten times the drafts across many teams, the same word
costs about ten times as much. The scan tests only the caller's drafts, and does the same search in 52 ms here.

**Why it is not fixed here.** No term class says in advance that a word is common. "kaos" and "lasem" are both letters,
and the trigram rule serves both, so the shape cannot be picked from the term. Every fix is a query rewrite or a
denormalisation, and that is the owner's call. The options, for discussion:

- **A** — keep it. The terms people type most (an order number, a phone, a name, a resi) take 4–11 ms. A common word
  costs ~0.1–0.2 s at this volume.
- **B** — a two-step read. Count the id set first with a capped probe (`LIMIT n` on the union); past n, switch to the
  scan. That is one extra cheap statement for every search, and a rewrite.
- **C** — put `team_id` on `order_draft_items`, kept by the draft's writers, and index `(team_id)` beside the trigrams,
  so the title arm reads one team's lines. That is a denormalisation, plus a write-path change for every line writer.

### 2. A 1–2-character term tests every draft in scope 🟢

**What.** "ka" takes 42–64 ms over the caller's 5 000 drafts: two index probes a draft, in both plan modes. It grows with
the author's own backlog, not the table. There is no trigram to look up, so no index can serve it — the order search
keeps a scan for the same reason. Nothing to do now.

## Reproduce

```sh
go test -p 1 -timeout 15m -tags perfaudit -run TestPerf_OrderDraftListSearch -v ./backend/services/selling_service/selling_v1/
```

`VACUUM` and `REINDEX` `order_drafts`, `order_draft_addresses` and `order_draft_items` on `warehouse_test` before a run
you quote. Each run's rolled-back seed leaves dead rows and grows the GIN indexes, and a second run on top of them reads
up to 2× the pages.
