# ShopeeWalletSync, ShopeeWalletSyncState and the file side's sync line — performance audit

**Verdict:** 🟢 the two new reads are index-backed probes; 🟡 the sync itself is the import's per-line shape (two
statements a transaction), as reused.
**Measured:** 2026-12-05 · [`shopee_wallet_sync.go`](../../../../backend/services/settlement_importer_service/settlement_importer_v1/shopee_wallet_sync.go),
[`shopee_wallet_sync_state.go`](../../../../backend/services/settlement_importer_service/settlement_importer_v1/shopee_wallet_sync_state.go),
[`date_line.go`](../../../../backend/services/settlement_importer_service/settlement_importer_v1/date_line.go) · seed: `perfSeed`
(49,906 `uploaded_files`, 51,500 untimed lines) + every Shopee upload of shop 21 timed — 365 uploads × 300 lines =
109,500 — + 4,000 sync calls (2,000 of shop 21) × 3 synced lines = 12,000 · 200 rows on screen (100 synced) · shop,
orders, store and **ledger faked** · warm, rolled back · BEFORE = 00006's two indexes dropped inside the test's
transaction, same process, same seed ·
[`shopee_wallet_sync_perf_test.go`](../../../../backend/services/settlement_importer_service/settlement_importer_v1/shopee_wallet_sync_perf_test.go)
(`-tags perfaudit`)

| call (median of 5) | BEFORE (no 00006 index) | AFTER | queries |
| --- | --- | --- | --- |
| `ShopeeWalletSyncState`, 200 rows | 93.0 ms | **8.0 ms** | 2 |
| — the file line (`MAX` over the shop's FILE uploads, LATERAL) | 31.0 – 36.0 ms | 5.6 – 9.1 ms | 1 |
| — the synced keys (200 keys) | 61.5 ms (Parallel Seq Scan on `uploaded_files`) | 1.1 – 2.4 ms | 1 |
| `ShopeeWalletSync`, 200 rows | 249 ms | 221 ms | 403 (2 per row + 3) |
| `ShopeeSettlementImport`, 1,500 rows — **a writer of `uploaded_file_lines`** | 2.020 s | 2.016 s | 3,004 (+1: the sync line) |
| — the sync line (`MIN` over the shop's sync calls, LATERAL) | 11.0 ms | 6.0 ms | 1 |
| — `INSERT uploaded_file_lines`, mean of 1,500 | 587 µs | 575 µs — within noise | — |

## Plans (AFTER)

- **The file line** — `Bitmap Index Scan on uploaded_files_team_shop_created_idx` (the shop's 2,365 uploads, 365 kept
  by `kind = 'file'`) → per upload `Index Only Scan Backward using uploaded_file_lines_file_at_idx` (1 row, 0.011 ms,
  loops=365). BEFORE: `Index Scan using uploaded_file_lines_file_outcome_idx`, 290 rows a loop.
- **The sync line** — the same shape over the shop's 2,006 sync calls, `Index Only Scan using
  uploaded_file_lines_file_at_idx` (loops=2,006, 0.001 ms each).
- **The synced keys** — `Index Scan using uploaded_file_lines_wallet_key_idx` (100 rows) → `uploaded_files_pkey` per
  line. BEFORE: a Parallel Seq Scan on `uploaded_files` and a probe per sync call.

## Findings

1. **Both 00006 indexes are a pure gain** (a-pure-index-is-added-without-asking): every read 4–60× faster, and the one
   writer that inserts into them — a line, written once, never updated — shows no cost past the noise (575 vs 587 µs a
   line, 2.016 vs 2.020 s a 1,500-row file). `uploaded_file_lines_wallet_key_idx` holds synced lines only
   (`sheet = 'Saldo Saya'`): a file's line never enters it.
2. **The two LATERAL reads grow with the shop's uploads, not its lines** — one probe per upload. A shop syncing one row
   a call for years grows the sync line's loop (2,006 calls ≈ 6 ms). Not built, reported: a per-shop first-synced
   moment kept on a row would make it one lookup — a denormalisation.
3. **The sync writes a line and moves its row per transaction** (the import's `importLine` → `saveFile`, reused): 2
   statements a row, ~1.1 ms each rolled back. Folding the row's update to once per call is a write-path change — not
   built.
