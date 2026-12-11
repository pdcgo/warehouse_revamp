# restock-accept — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/restock-accept`, route `/inbound/restock/{open_restock_2}/accept`, opened as **wh_owner**.

**Verdict:** 10 screen requests on a warm load (+4 shell); 2-deep waiting chains (RestockRequestDetail → ProductPlaces · RestockRequestDetail → ProductByIds · RestockRequestDetail → RackList · RestockRequestDetail → RestockRequestNoteList · RestockRequestDetail → ShipmentChannelByIds · RestockRequestDetail → ShipmentChannelList · RestockRequestDetail → TeamDetail · RestockRequestDetail → UserByIDs); no duplicate; usable in 1017 ms.

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 14 — shell 4 · screen 10 |
| requests, cold load | 14 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 14 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — RestockRequestDetail → ProductPlaces · RestockRequestDetail → ProductByIds · RestockRequestDetail → RackList · RestockRequestDetail → RestockRequestNoteList · RestockRequestDetail → ShipmentChannelByIds · RestockRequestDetail → ShipmentChannelList · RestockRequestDetail → TeamDetail · RestockRequestDetail → UserByIDs · slow loads: 1 held load(s) re-run |
| time until usable | 1017 ms median (853–1061, 5 warm) · cold 1613 ms |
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
| `InventoryService/ProductPlaces` | 1 | 2 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `ProductService/ProductByIds` | 1 | 2 |  |
| `RackService/RackList` | 1 | 2 |  |
| `RestockRequestService/RestockRequestDetail` | 1 | 1 |  |
| `RestockRequestService/RestockRequestNoteList` | 1 | 2 |  |
| `ShipmentChannelService/ShipmentChannelByIds` | 1 | 2 |  |
| `ShipmentChannelService/ShipmentChannelList` | 1 | 2 |  |
| `TeamService/TeamDetail` | 1 | 2 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (14 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — An open restock's accept form (the second open one — restock-edit's is the first). No write measured: the accept is the restock's one-way step.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 8 | 0 | 2 | 918 (noisy) | — | — | first baseline (P4) |
| 2026-12-08 | 9 | 0 | 2 | 785 | — | — | requests 8→9 |
| 2026-12-10 | 10 | 0 | 2 | 2085 | — | — | requests 9→10; usable 785 ms→2085 ms |
| 2026-12-11 | 10 | 0 | 2 | 1017 | — | — | no change past a threshold |
