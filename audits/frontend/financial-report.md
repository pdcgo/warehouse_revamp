# financial-report — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/financial-report`, route `/financial-report`, opened as **seller**.

**Verdict:** 2 screen requests on a warm load (+3 shell); no waiting chain; no duplicate; usable in 396 ms.

**Measured:** 2026-12-15 · `frontend/src` tree `561500a3253b` + 10 uncommitted file(s) · production build `0fa1aeed2e114e49` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 56 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 uploaded app (2 versions) · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 5 — shell 3 · screen 2 |
| requests, cold load | 5 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 5 cold |
| waiting chain (measured) | depth 1 (1 over 2 dependency passes) — FinancialReportIncomeStatement · NotificationUnreadCount |
| time until usable | 396 ms median (388–412, 5 warm) · cold 919 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `FinancialReportService/FinancialReportIncomeStatement` | 1 | 1 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (5 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — Laporan Keuangan (#451, the-financial-report-is-laba-rugi-and-neraca), audited since #451: the selling team's Laba Rugi of this month beside the last month — ONE read, FinancialReportIncomeStatement, which reads every money service in-process; the Neraca (the heavy read) is asked only on its own tab. No write: Unduh writes its file in the browser.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15 | 2 | 0 | 1 | 396 | — | — | first baseline (P4) |
