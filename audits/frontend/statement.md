# statement — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/daily-statement`, route `/statement`, opened as **wh_owner**.

**Verdict:** 3 screen requests on a warm load (+4 shell); no waiting chain; no duplicate; usable in 384 ms.

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 7 — shell 4 · screen 3 |
| requests, cold load | 7 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 2 warm · 7 cold |
| waiting chain (measured) | depth 1 (1 over 2 dependency passes) — ExpenseDaily · LiabilityDaily · NotificationUnreadCount |
| time until usable | 384 ms median (364–422, 5 warm) · cold 938 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `FoundRequestService/FoundRequestList` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `ExpenseService/ExpenseDaily` | 1 | 1 |  |
| `LiabilityService/LiabilityDaily` | 1 | 1 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **2 CORS pre-check(s) on a warm load** (7 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — The page draws no root test id: usable waits on the shell's `main` (no loading marker, nothing in flight) — the app is never edited for the audit.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 2 | 0 | 1 | 466 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 3 | 0 | 1 | 660 | — | — | requests 2→3; usable (noisy) 466 ms→660 ms |
| 2026-12-11 | 3 | 0 | 1 | 384 | — | — | no change past a threshold |
