# product-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/product-detail`, route `/products/{product}`, opened as **seller**.

**Verdict:** 10 screen requests on a warm load (+3 shell); 2-deep waiting chains (CategoryList → OwnerBatchList · CategoryList → ProductLogList · CategoryList → ProductTagList · CategoryList → TeamList); no duplicate; usable in 614 ms.

**Measured:** 2026-12-08 · `frontend/src` tree `324e9cdee491` + 78 uncommitted file(s) · production build `deef8a0abf9ef40f` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 13 — shell 3 · screen 10 |
| requests, cold load | 13 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 12 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — CategoryList → OwnerBatchList · CategoryList → ProductLogList · CategoryList → ProductTagList · CategoryList → TeamList |
| time until usable | 614 ms median (593–716, 5 warm) · cold 1153 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `CategoryService/CategoryList` | 1 | 1 |  |
| `InventoryService/OwnerBatchList` | 1 | 2 |  |
| `InventoryService/OwnerStockByIds` | 1 | 1 |  |
| `OrderService/OrderProductActivityByIds` | 1 | 1 |  |
| `ProductService/ProductDetail` | 1 | 1 |  |
| `ProductService/ProductLogList` | 1 | 2 |  |
| `ProductService/ProductTagList` | 1 | 2 |  |
| `TeamReturnConfigurationService/ProductDerivedList` | 1 | 1 |  |
| `TeamService/TeamList` | 2 | 1 · 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.


## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 7 | 0 | 2 | 603 (noisy) | — | — | first baseline (P4) |
| 2026-12-08 | 10 | 0 | 2 | 614 | — | — | requests 7→10 |
