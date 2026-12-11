# order-drafts — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/order-drafts`, route `/outbound/order-drafts`, opened as **seller**.

**Verdict:** 7 screen requests on a warm load (+3 shell); 2-deep waiting chains (OrderDraftList → ShipmentChannelList · OrderDraftList → UserByIDs); no duplicate; usable in 1278 ms.

**Measured:** 2026-12-11 · `frontend/src` tree `ec9c6fc674b9` · production build `3d07fefc7ef58d9d` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 10 — shell 3 · screen 7 |
| requests, cold load | 10 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 2 warm · 9 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OrderDraftList → ShipmentChannelList · OrderDraftList → UserByIDs · slow loads: 1 held load(s) re-run |
| time until usable | 1278 ms median (944–1321, 5 warm) · cold 2284 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `OrderDraftService/OrderDraftList` | 2 | 1 |  |
| `ShipmentChannelService/ShipmentChannelList` | 1 | 2 |  |
| `ShopService/ShopList` | 2 | 1 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **2 CORS pre-check(s) on a warm load** (9 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — 25 seeded drafts; usable waits on the table (`order-drafts-table`) — the page has no root test id.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 3 | 0 | 1 | 474 (noisy) | — | — | first baseline (P4) |
| 2026-12-08 | 5 | 0 | 2 | 528 | — | — | requests 3→5; chain 1→2 |
| 2026-12-10 | 6 | 0 | 2 | 1343 | — | — | requests 5→6; usable 528 ms→1343 ms |
| 2026-12-11 | 6 | 0 | 2 | 1291 | — | — | no change past a threshold |
| 2026-12-11 | 7 | 0 | 2 | 1278 | — | — | requests 6→7 |
