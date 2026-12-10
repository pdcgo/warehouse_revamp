# batch-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/batch-detail`, route `/inventories/batches/{batch}`, opened as **wh_owner**.

**Verdict:** 10 screen requests on a warm load (+4 shell); 3-deep waiting chains (BatchDetail → ProductByIds → TeamByIds); no duplicate; usable in 683 ms.

**Measured:** 2026-12-10 · `frontend/src` tree `831c0eccde42` · production build `eae33b0a41107a87` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 14 — shell 4 · screen 10 |
| requests, cold load | 14 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 14 cold |
| waiting chain (measured) | depth 3 (3 over 2 dependency passes) — BatchDetail → ProductByIds → TeamByIds |
| time until usable | 683 ms median (596–902, 5 warm) · cold 1489 ms |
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
| `InventoryService/BatchDetail` | 1 | 1 |  |
| `InventoryService/BatchPlacementList` | 1 | 1 |  |
| `InventoryService/ProductPlaces` | 1 | 2 |  |
| `InventoryService/StockHistory` | 1 | 2 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `ProductService/ProductByIds` | 1 | 2 |  |
| `RackService/RackList` | 1 | 1 |  |
| `SupplierService/SupplierByIds` | 1 | 2 |  |
| `TeamService/TeamByIds` | 1 | 3 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **A 3-deep waiting chain** — BatchDetail → ProductByIds → TeamByIds: each call starts only when the one before answers, so the screen pays 3 round trips before it can draw. *Fix:* the later reads as query hooks keyed on the earlier answers (#120–#122 — they still wait, but can be prefetched or merged into one RPC that answers the names with the rows). *Trade-off:* a merged RPC couples two services' reads.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 10 | 1 | 7 | 585 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 10 | 0 | 3 | 683 | — | — | no change past a threshold |
