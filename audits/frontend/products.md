# products — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/products`, route `/products`, opened as **seller**.

**Verdict:** 9 screen requests on a warm load (+3 shell); 2-deep waiting chains (ProductList → OwnerStockByIds · ProductList → OrderProductActivityByIds); no duplicate; usable in 790 ms.

**Measured:** 2026-12-08 · `frontend/src` tree `324e9cdee491` + 78 uncommitted file(s) · production build `deef8a0abf9ef40f` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 12 — shell 3 · screen 9 |
| requests, cold load | 12 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 11 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — ProductList → OwnerStockByIds · ProductList → OrderProductActivityByIds |
| time until usable | 790 ms median (713–829, 5 warm) · cold 1387 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `InventoryService/OwnerStockByIds` | 1 | 2 |  |
| `InventoryService/OwnerStockStat` | 1 | 1 |  |
| `OrderService/OrderActivityStat` | 1 | 1 |  |
| `OrderService/OrderProductActivityByIds` | 1 | 2 |  |
| `ProductService/ProductList` | 2 | 1 |  |
| `ProductService/ProductTagList` | 1 | 1 |  |
| `TeamService/TeamList` | 2 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — The selling team's own catalogue (60 products, three pages); usable waits on its table (`products-table`).

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 8 | 0 | 2 | 1096 (noisy) | — | — | first baseline (P4) |
| 2026-12-08 | 9 | 0 | 2 | 790 | — | — | requests 8→9 |
