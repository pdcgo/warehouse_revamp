# inventory — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/inventory`, route `/inventory?warehouse={warehouse_team}`, opened as **root**.

**Verdict:** 5 screen requests on a warm load (+2 shell); 2-deep waiting chains (WarehouseStockList → TeamByIds); no duplicate; usable in 719 ms.

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 7 — shell 2 · screen 5 |
| requests, cold load | 7 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 2 warm · 7 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — WarehouseStockList → TeamByIds |
| time until usable | 719 ms median (703–886, 5 warm) · cold 1297 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `InventoryService/WarehouseStockList` | 1 | 1 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `ProductService/ProductTagList` | 1 | 1 |  |
| `TeamService/TeamByIds` | 1 | 2 |  |
| `TeamService/TeamList` | 1 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **2 CORS pre-check(s) on a warm load** (7 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — Root's Inventory with the audit's warehouse picked (the `warehouse` the page keeps in its address).

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 3 | 0 | 2 | 483 (noisy) | — | — | first baseline (P4) |
| 2026-12-08 | 4 | 0 | 2 | 387 | — | — | requests 3→4 |
| 2026-12-10 | 5 | 0 | 2 | 999 | — | — | requests 4→5; usable 387 ms→999 ms |
| 2026-12-11 | 5 | 0 | 2 | 719 | — | — | no change past a threshold |
