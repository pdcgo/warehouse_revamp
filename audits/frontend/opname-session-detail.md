# opname-session-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/opname-session-detail`, route `/adjustment/opname/sessions/{opname_session}`, opened as **wh_owner**.

**Verdict:** 6 screen requests on a warm load (+4 shell); 2-deep waiting chains (OpnameRowList → TeamByIds · OpnameSessionDetail → UserByIDs); no duplicate; usable in 474 ms.

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 10 — shell 4 · screen 6 |
| requests, cold load | 10 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 10 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OpnameRowList → TeamByIds · OpnameSessionDetail → UserByIDs |
| time until usable | 474 ms median (420–490, 5 warm) · cold 1097 ms |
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
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `OpnameService/OpnameRowList` | 1 | 1 |  |
| `OpnameService/OpnameSessionDetail` | 1 | 1 |  |
| `RackService/RackList` | 1 | 1 |  |
| `TeamService/TeamByIds` | 1 | 2 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (10 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — The seeded count of rack J (open, nothing counted yet).

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 5 | 0 | 3 | 547 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 6 | 0 | 2 | 1289 | — | — | requests 5→6; usable (noisy) 547 ms→1289 ms |
| 2026-12-11 | 6 | 0 | 2 | 474 | — | — | no change past a threshold |
