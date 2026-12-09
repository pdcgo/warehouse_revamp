# warehouse-order — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/warehouse-order-pick`, route `/outbound/warehouse-orders/{warehouse_order}`, opened as **wh_staff**.

**Verdict:** 3 screen requests on a warm load (+2 shell); 2-deep waiting chains (OrderPickLines → StockPickLocations); no duplicate; usable in 287 ms.

**Measured:** 2026-12-09 · `frontend/src` tree `dc02bb8c04a4` + 14 uncommitted file(s) · production build `26af9e873c44ba9e` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 5 — shell 2 · screen 3 |
| requests, cold load | 5 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 5 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OrderPickLines → StockPickLocations |
| time until usable | 287 ms median (272–338, 5 warm) · cold 803 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `InventoryService/StockPickLocations` | 1 | 2 |  |
| `OrderService/OrderPickLines` | 1 | 1 |  |
| `RackService/RackList` | 1 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — One seeded order's pick page (the-pick-page-takes-any-number-of-orders: one order at its own address, what Scan Label opens); usable waits on its root (`pick-order-page`). No write measured: the seeded order is placed, which the pick page lists left out (no box, Mark Packed off) — its next step is the list row's. The order's own page measures the crew's write: warehouse-order-detail.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 4 | 0 | 3 | 345 (noisy) | 3 | — | first baseline (P4) |
| 2026-12-09 | 3 | 0 | 2 | 287 | — | — | no change past a threshold |
