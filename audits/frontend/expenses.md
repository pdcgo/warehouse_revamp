# expenses — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/expenses`, route `/expenses`, opened as **seller**.

**Verdict:** 7 screen requests on a warm load (+3 shell); 2-deep waiting chains (ExpenseList → FinancialAccountByIds · ExpenseList → UserByIDs); no duplicate; usable in 583 ms.

**Measured:** 2026-12-22 · `frontend/src` tree `784e540a7b4f` · production build `09ac3a514fd9c493` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 56 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 uploaded app (2 versions) · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 10 — shell 3 · screen 7 |
| requests, cold load | 10 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 10 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — ExpenseList → FinancialAccountByIds · ExpenseList → UserByIDs |
| time until usable | 583 ms median (574–600, 5 warm) · cold 1308 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `ExpenseService/ExpenseList` | 1 | 1 |  |
| `FinancialAccountService/FinancialAccountByIds` | 1 | 2 |  |
| `FinancialAccountService/FinancialAccountList` | 1 | 1 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `ShopService/ShopList` | 2 | 1 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (10 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — 25 seeded expenses; usable waits on the table (`expenses-table`) — the page has no root test id. No write measured: recording an expense is a create in a dialog.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 4 | 0 | 2 | 616 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 5 | 0 | 2 | 1123 | — | — | requests 4→5; usable (noisy) 616 ms→1123 ms |
| 2026-12-11 | 5 | 0 | 2 | 568 | — | — | no change past a threshold |
| 2026-12-22 | 7 | 0 | 2 | 583 | — | — | requests 5→7 |
