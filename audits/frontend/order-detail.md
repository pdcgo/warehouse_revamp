# order-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/order-detail`, route `/outbound/orders/{order}`, opened as **seller**.

**Verdict:** 10 screen requests on a warm load (+3 shell); 2-deep waiting chains (OrderDetail → ProductByIds · OrderDetail → OrderSettlementDetail · OrderDetail → ShipmentChannelList · OrderDetail → ShipmentTrackingGet · OrderDetail → ShopList · OrderDetail → UserByIDs); no duplicate; usable in 1119 ms; its save fired 3 request(s) after (recorded).

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 13 — shell 3 · screen 10 |
| requests, cold load | 13 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 13 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OrderDetail → ProductByIds · OrderDetail → OrderSettlementDetail · OrderDetail → ShipmentChannelList · OrderDetail → ShipmentTrackingGet · OrderDetail → ShopList · OrderDetail → UserByIDs |
| time until usable | 1119 ms median (990–1166, 5 warm) · cold 1701 ms |
| counts agree across warm loads | yes |
| requests after one save | 3 — recorded (OrderNoteCreate (a note on the order)) — OrderDetail · OrderTagList · UserByIDs |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `OrderService/OrderDetail` | 1 | 1 |  |
| `OrderService/OrderTagList` | 1 | 1 |  |
| `ProductService/ProductByIds` | 1 | 2 |  |
| `SettlementService/OrderSettlementDetail` | 1 | 2 |  |
| `ShipmentChannelService/ShipmentChannelList` | 1 | 2 |  |
| `ShipmentTrackingService/ShipmentTrackingGet` | 1 | 2 |  |
| `ShopService/ShopList` | 1 | 2 |  |
| `TeamService/TeamList` | 1 | 1 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

After the save (`OrderNoteCreate`), in the order they fired: OrderDetail · OrderTagList · UserByIDs.

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (13 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 8 | 0 | 2 | 764 (noisy) | 3 | — | first baseline (P4) |
| 2026-12-08 | 9 | 0 | 2 | 467 | 3 | — | requests 8→9 |
| 2026-12-10 | 10 | 0 | 2 | 1479 | 3 | — | requests 9→10; usable 467 ms→1479 ms |
| 2026-12-11 | 10 | 0 | 2 | 1119 | 3 | — | no change past a threshold |
