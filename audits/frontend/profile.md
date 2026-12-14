# profile — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #122. Page `frontend/src/pages/profile`, route `/profile`, opened as **seller**.

**Verdict:** 2 screen requests on a warm load (+3 shell); no waiting chain; no duplicate; usable in 462 ms; its save fired 0 request(s) after (recorded).

**Measured:** 2026-12-11 · `frontend/src` tree `cbde0a1a9270` + 22 uncommitted file(s) · production build `2c24462fb7c2cc41` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 5 — shell 3 · screen 2 |
| requests, cold load | 5 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 2 warm · 5 cold |
| waiting chain (measured) | depth 1 (1 over 2 dependency passes) — NotificationUnreadCount · ProfileDetail |
| time until usable | 462 ms median (401–498, 5 warm) · cold 926 ms |
| counts agree across warm loads | yes |
| requests after one save | 0 — recorded (UpdateProfile (unchanged)) |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `UserService/ProfileDetail` | 1 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **2 CORS pre-check(s) on a warm load** (5 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — ProfileDetail is a useEffect read (pages/profile/index.tsx) — #122. The save answers the new row, so no read is expected after it.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 2 | 0 | 2 | 351 (noisy) | 0 | — | first baseline (P1) |
| 2026-12-10 | 3 | 0 | 2 | 764 | 0 | — | requests 2→3; usable (noisy) 351 ms→764 ms |
| 2026-12-11 | 3 | 0 | 2 | 477 | 0 | — | no change past a threshold |
| 2026-12-11 | 2 | 0 | 1 | 462 | 0 | — | no change past a threshold |
