# warehouse-order — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/warehouse-order-pick`, route `/warehouse-orders/{warehouse_order}`, opened as **wh_staff**.

**Verdict:** 6 screen requests on a warm load (+2 shell); 2-deep waiting chains (OrderPickLines → StockPickLocations · OrderPickLines → ProductByIds · OrderPickLines → ProductCodesByIds); no duplicate; usable in 344 ms.

**Measured:** 2026-12-31 · `frontend/src` tree `2a6da7379671` · production build `2e0d1ed39da73671` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 56 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 uploaded app (2 versions) · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 8 — shell 2 · screen 6 |
| requests, cold load | 8 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 2 warm · 8 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OrderPickLines → StockPickLocations · OrderPickLines → ProductByIds · OrderPickLines → ProductCodesByIds |
| time until usable | 344 ms median (335–368, 5 warm) · cold 1027 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `InventoryService/StockPickLocations` | 1 | 2 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `OrderService/OrderPickLines` | 1 | 1 |  |
| `ProductService/ProductByIds` | 1 | 2 |  |
| `ProductService/ProductCodesByIds` | 1 | 2 |  |
| `RackService/RackList` | 1 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **2 CORS pre-check(s) on a warm load** (8 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — One seeded order's pick page (the-pick-page-takes-any-number-of-orders: one order at its own address, what Scan Label opens); usable waits on its root (`pick-order-page`). The seeded order is placed (Perlu konfirmasi), which the pick takes too since hfrada's 61b116a70 (2026-12-30, picked-stands-between-confirmed-and-packed): its products draw as cards, so once OrderPickLines answers the page asks their pictures — one ProductByIds (a-product-line-shows-its-picture) — and their scan codes — one ProductCodesByIds (the-scan-matches-the-sku, backlog #152) — beside StockPickLocations (#577). No write measured: Sudah Diambil waits on every product counted by scan or Penuhi; the order's own page measures the crew's write: warehouse-order-detail.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 4 | 0 | 3 | 345 (noisy) | 3 | — | first baseline (P4) |
| 2026-12-09 | 3 | 0 | 2 | 287 | — | — | no change past a threshold |
| 2026-12-10 | 4 | 0 | 2 | 871 | — | — | requests 3→4; usable 287 ms→871 ms |
| 2026-12-11 | 4 | 0 | 2 | 564 | — | — | no change past a threshold |
| 2026-12-31 | 6 | 0 | 2 | 344 | — | — | requests 4→6 |
