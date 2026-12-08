# ShopSettlementEntryList's search (`filter.q`) and the importer's SettlementLogIdsByOrderRef — performance audit

**Verdict:** 🟡 a search for a ref or a word costs ~55–75 ms, nearly all of it the importer's read over its lines
(index-backed since 00007); 🟡 a search for a SHORT part every ref shares (two characters) answers ~100 000 ids, and
carrying them back costs the list 60–110 ms more.
**Measured:** 2026-12-07 (#286, [shop-entries-search-the-reference](../../../../docs/technical/frontend/settlement_report_decision.md#shop-entries-search-the-reference)) ·
[`shop_settlement_entry_list.go`](../../../../backend/services/settlement_service/settlement_v1/shop_settlement_entry_list.go),
[`statement_order_refs.go`](../../../../backend/services/settlement_importer_service/settlement_importer_v1/statement_order_refs.go) ·
warm, rolled back, `-tags perfaudit`.

- **The importer's half** — `perfSeed` (49,906 `uploaded_files`) + a year of the audited team's lines: 3,650 daily files
  × 250 = 912,500 lines (964,000 in all), 102,670 of them posted to a shop for their ref · AFTER / BEFORE / AFTER again
  (00007's index dropped inside the transaction, then re-created), same process, same seed ·
  [`statement_order_refs_perf_test.go`](../../../../backend/services/settlement_importer_service/settlement_importer_v1/statement_order_refs_perf_test.go)
- **The list's half** — `seedLedger` (200,000 log rows a team, 5,000 shop rows, two teams), every shop row given a
  statement's words · the importer's answer fixed per case (20 ids, the team's 5,000 shop rows, 100,000 ids) ·
  [`shop_settlement_entry_list_search_perf_test.go`](../../../../backend/services/settlement_service/settlement_v1/shop_settlement_entry_list_search_perf_test.go)

| call (median of 5) | BEFORE (no 00007 index) | AFTER · AFTER again | queries |
| --- | --- | --- | --- |
| `SettlementLogIdsByOrderRef`, team, a whole ref | 668 ms (Parallel Seq Scan, 964k lines) | **71.5 · 69.0 ms** | 1 |
| — a ref's last 6 characters (365 ids) | 652 ms | 65.4 · 53.5 ms | 1 |
| — `26`, every ref (98,670 ids) | 697 ms | 98.8 · 112 ms | 1 |
| — team + one shop, a whole ref | 1,746 ms | 13.0 · 16.0 ms | 1 |
| — root team, a whole ref | 665 ms | 51.5 · 57.4 ms | 1 |
| — no match | 641 ms | 61.8 · 52.5 ms | 1 |
| `ShopeeWalletSync`, 200 rows, every line into the index — **a writer** | 167 ms | 152 · 176 ms — within noise | 403 |
| `ShopeeSettlementImport`, 1,500 rows, 30% into the index — **a writer** | 1.481 s | 1.665 · 1.573 s — within noise | 3,004 |
| — the control: `UPDATE uploaded_files`, which no new index touches | 614 ms | 646 · 674 ms | 1,502 |

| `ShopSettlementEntryList`, page 1 of 20 (median of 5) | wall | queries |
| --- | --- | --- |
| team, last month, no `q` (the read before #286) | 1.5–2.6 ms | 3 |
| — `q` a word (`rekening bca`, half the shop rows) | 1.7–2.1 ms | 3 |
| — `q` a ref, 20 ids from the importer | 2.1–2.8 ms | 3 |
| — 5,000 ids (every shop row of the team) | 100–103 ms | 3 |
| — 100,000 ids | 31–61 ms | 3 |
| team, all time, no `q` | 4.6–5.8 ms | 3 |
| — `q` a word | 8.1–9.4 ms | 3 |
| — 100,000 ids | 113–123 ms | 3 |
| root team, last month, `q` a word | 3.3 ms | 3 |

## Plans (AFTER)

- **The importer's read** — `Bitmap Index Scan on uploaded_file_lines_shop_ref_idx` (the 110k lines a shop row came
  from) → `Bitmap Heap Scan` with `order_ref ~~* '%…%'` as its filter → `uploaded_files_pkey` per kept line for the
  team. BEFORE: a Parallel Seq Scan over all 964,000 lines; team + shop chose a probe per file and took 1.7–2.9 s.
- **The list** — unchanged: `settlement_logs_shop_rows_idx` (00011) with the search as a filter —
  `(note ~~* '%…%') OR (ANY (id = (hashed SubPlan 1).col1))`. Its plan + execution stays 1–1.5 ms for 5,000 ids
  (EXPLAIN ANALYZE through the same driver, bound parameters).

## Findings

1. **00007 is a pure gain** (a-pure-index-is-added-without-asking): every importer read 7–110× faster, and both writers
   of `uploaded_file_lines` stay within the noise the control statement shows (a line is written once and never
   updated, so a line pays one small index insert, only when it enters the index). Kept.
2. **The ref is a substring filter, not an index lookup.** The index narrows to the lines a shop row came from (~9%),
   then every one is matched with `ILIKE '%q%'` — 50–70 ms for a big team's year, growing with its unmatched lines.
   Not built, for discussion: a `pg_trgm` GIN index on `order_ref` (and on `settlement_logs.note`) would make a part of
   a ref an index search — an extension and a write cost on every line, so it is the owner's call.
3. **A two-character search carries ~100,000 ids back to settlement.** The importer answers it in ~100 ms; the list's
   own plan stays ~1 ms, but on this machine a 40 KB parameter (5,000 ids) round-trips in ~48 ms where 1,000 ids take
   0.6 ms and 100,000 take ~25 ms a query — the Docker port's transport, measured outside the planner. Options, not
   built: a minimum search length (a screen rule — the owner's), or carrying the ref on the posted row (below).
4. **The other way — the ref carried on the posted row.** It would make the search one settlement-side `ILIKE` (the
   path the `q`-a-word rows above measure, 2–9 ms) with no ask, but every `SettlementPost` caller (the import, the
   sync) would send a new field and settlement would store it: a write-path change, which the slice does not build.
   Reported for the owner with these figures.
