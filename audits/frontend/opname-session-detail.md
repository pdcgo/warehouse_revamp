# opname-session-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/opname-session-detail`, route `/inventories/opname/sessions/{opname_session}`, opened as **wh_owner**.

**Verdict:** 7 screen requests on a warm load (+4 shell); 2-deep waiting chains (OpnameRowList → ProductByIds · OpnameRowList → TeamByIds · OpnameSessionDetail → UserByIDs); no duplicate; usable in 498 ms.

**Measured:** 2026-12-29 · `frontend/src` tree `c8e007f1c9b6` · production build `146ccb8c94bc7ede` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 56 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 uploaded app (2 versions) · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 11 — shell 4 · screen 7 |
| requests, cold load | 11 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 2 warm · 11 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OpnameRowList → ProductByIds · OpnameRowList → TeamByIds · OpnameSessionDetail → UserByIDs |
| time until usable | 498 ms median (430–520, 5 warm) · cold 971 ms |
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
| `ProductService/ProductByIds` | 1 | 2 |  |
| `RackService/RackList` | 1 | 1 |  |
| `TeamService/TeamByIds` | 1 | 2 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **2 CORS pre-check(s) on a warm load** (11 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — The seeded count of rack J (open, nothing counted yet). Since hfrada's b689fc87f (2026-12-26) its rows draw their products' pictures — one ProductByIds once OpnameRowList answers (a-product-line-shows-its-picture; the row carries the product's code and name, never its picture), beside the rows' TeamByIds (#565).

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 5 | 0 | 3 | 547 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 6 | 0 | 2 | 1289 | — | — | requests 5→6; usable (noisy) 547 ms→1289 ms |
| 2026-12-11 | 6 | 0 | 2 | 474 | — | — | no change past a threshold |
| 2026-12-29 | 7 | 0 | 2 | 498 | — | — | requests 6→7 |
