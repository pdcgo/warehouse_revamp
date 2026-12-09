# warehouse-products — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/products`, route `/inventories/products`, opened as **wh_owner**.

**Verdict:** 3 screen requests on a warm load (+4 shell); 2-deep waiting chains (WarehouseStockList → TeamByIds); no duplicate; usable in 397 ms.

**Measured:** 2026-12-08 · `frontend/src` tree `324e9cdee491` + 78 uncommitted file(s) · production build `deef8a0abf9ef40f` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 7 — shell 4 · screen 3 |
| requests, cold load | 7 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 7 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — WarehouseStockList → TeamByIds |
| time until usable | 397 ms median (383–401, 5 warm) · cold 907 ms |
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
| `InventoryService/WarehouseStockList` | 1 | 1 |  |
| `ProductService/ProductTagList` | 1 | 1 |  |
| `TeamService/TeamByIds` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — A warehouse's Products is what it holds (a-warehouses-products-is-what-it-holds) — the same page as the selling team's, its warehouse branch, under its Inventaris's path.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 2 | 0 | 2 | 480 (noisy) | — | — | first baseline (P4) |
| 2026-12-08 | 3 | 0 | 2 | 397 | — | — | requests 2→3 |
