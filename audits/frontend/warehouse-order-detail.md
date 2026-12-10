# warehouse-order-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/warehouse-order-detail`, route `/outbound/warehouse-orders/{warehouse_order}/detail`, opened as **wh_staff**.

**Verdict:** 10 screen requests on a warm load (+2 shell); 2-deep waiting chains (OrderDetail → StockPickLocations · OrderDetail → ProductByIds · OrderDetail → ShopByIds · OrderDetail → TeamByIds · OrderDetail → UserByIDs); no duplicate; usable in 1066 ms; its save fired 4 request(s) after (recorded).

**Measured:** 2026-12-10 · `frontend/src` tree `831c0eccde42` · production build `eae33b0a41107a87` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 12 — shell 2 · screen 10 |
| requests, cold load | 12 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 12 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OrderDetail → StockPickLocations · OrderDetail → ProductByIds · OrderDetail → ShopByIds · OrderDetail → TeamByIds · OrderDetail → UserByIDs |
| time until usable | 1066 ms median (894–1080, 5 warm) · cold 1803 ms |
| counts agree across warm loads | yes |
| requests after one save | 4 — recorded (OrderNoteCreate (a note on the order, as the warehouse)) — OrderDetail · OrderTagList · StockPickLocations · UserByIDs |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `InventoryService/StockPickLocations` | 1 | 2 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `OrderService/OrderDetail` | 1 | 1 |  |
| `OrderService/OrderTagList` | 1 | 1 |  |
| `ProductService/ProductByIds` | 1 | 2 |  |
| `RackService/RackList` | 1 | 1 |  |
| `ShipmentChannelService/ShipmentChannelList` | 1 | 1 |  |
| `ShopService/ShopByIds` | 1 | 2 |  |
| `TeamService/TeamByIds` | 1 | 2 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

After the save (`OrderNoteCreate`), in the order they fired: OrderDetail · OrderTagList · StockPickLocations · UserByIDs.

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — The same seeded order's own page, as the crew reads it (the-warehouse-order-has-its-own-page: its lines and racks, notes, timeline, shipping — no money); usable waits on its root (`warehouse-order-page`). Its save is a note the warehouse writes as itself (#255, a-note-is-a-timeline-row) — the pick page has no write for a placed order.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-08 | 9 | 0 | 3 | 476 | 4 | — | first baseline (P4) |
| 2026-12-10 | 10 | 0 | 2 | 1066 | 4 | — | requests 9→10; usable 476 ms→1066 ms |
