# warehouse-orders — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/pick-queue`, route `/outbound/warehouse-orders`, opened as **wh_staff**.

**Verdict:** 10 screen requests on a warm load (+2 shell); 2-deep waiting chains (OrderList → ShipmentChannelList · OrderList → ShopByIds · OrderList → UserByIDs); no duplicate; usable in 2455 ms.

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 12 — shell 2 · screen 10 |
| requests, cold load | 12 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 10 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OrderList → ShipmentChannelList · OrderList → ShopByIds · OrderList → UserByIDs · slow loads: 1 held load(s) re-run |
| time until usable | 2455 ms median (1432–3066, 5 warm) · cold 2067 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `OrderService/OrderList` | 1 | 1 |  |
| `OrderService/OrderStat` | 1 | 1 |  |
| `OrderService/OrderTagList` | 1 | 1 |  |
| `ShipmentChannelService/ShipmentChannelList` | 2 | 1 · 2 |  |
| `ShopService/ShopByIds` | 1 | 2 |  |
| `TeamService/TeamList` | 2 | 1 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (10 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — The crew's order queue (25 seeded orders shipping from this warehouse); usable waits on the table (`pick-queue-table`) — the page has no root test id.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 9 | 0 | 2 | 1053 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 10 | 0 | 2 | 2267 | — | — | requests 9→10; usable (noisy) 1053 ms→2267 ms |
| 2026-12-11 | 10 | 0 | 2 | 2455 | — | — | no change past a threshold |
