# warehouse-product — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/warehouse-product`, route `/inventories/products/{product}`, opened as **wh_owner**.

**Verdict:** 18 screen requests on a warm load (+4 shell); 2-deep waiting chains (StockHistory → UserByIDs · ProductByIds → TeamByIds); no duplicate; usable in 826 ms.

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 22 — shell 4 · screen 18 |
| requests, cold load | 22 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 22 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — StockHistory → UserByIDs · ProductByIds → TeamByIds |
| time until usable | 826 ms median (732–882, 5 warm) · cold 1207 ms |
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
| `InventoryService/BatchList` | 1 | 1 |  |
| `InventoryService/CostLayerList` | 1 | 1 |  |
| `InventoryService/PlacementList` | 1 | 1 |  |
| `InventoryService/ProductPlaces` | 1 | 1 |  |
| `InventoryService/ProductStockSummary` | 1 | 1 |  |
| `InventoryService/StockCost` | 1 | 1 |  |
| `InventoryService/StockHistory` | 3 | 1 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `OrderService/OrderList` | 1 | 1 |  |
| `ProductService/ProductByIds` | 1 | 1 |  |
| `ProductService/ProductTagsByIds` | 1 | 1 |  |
| `RackService/RackList` | 1 | 1 |  |
| `RestockRequestService/RestockRequestList` | 2 | 1 |  |
| `TeamService/TeamByIds` | 1 | 2 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (22 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 17 | 1 | 6 | 479 (noisy) | — | — | first baseline (P4) |
| 2026-12-11 | 18 | 0 | 2 | 826 | — | — | requests 17→18; usable (noisy) 479 ms→826 ms |
