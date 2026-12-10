# restock-accept — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/restock-accept`, route `/inbound/restock/{open_restock_2}/accept`, opened as **wh_owner**.

**Verdict:** 10 screen requests on a warm load (+4 shell); 2-deep waiting chains (RestockRequestDetail → ProductPlaces · RestockRequestDetail → ProductByIds · RestockRequestDetail → RackList · RestockRequestDetail → RestockRequestNoteList · RestockRequestDetail → ShipmentChannelByIds · RestockRequestDetail → ShipmentChannelList · RestockRequestDetail → TeamDetail · RestockRequestDetail → UserByIDs); no duplicate; usable in 2085 ms.

**Measured:** 2026-12-10 · `frontend/src` tree `831c0eccde42` · production build `eae33b0a41107a87` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 14 — shell 4 · screen 10 |
| requests, cold load | 14 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 14 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — RestockRequestDetail → ProductPlaces · RestockRequestDetail → ProductByIds · RestockRequestDetail → RackList · RestockRequestDetail → RestockRequestNoteList · RestockRequestDetail → ShipmentChannelByIds · RestockRequestDetail → ShipmentChannelList · RestockRequestDetail → TeamDetail · RestockRequestDetail → UserByIDs · slow loads: 10 held load(s) re-run, 71 impossible link(s) dropped |
| time until usable | 2085 ms median (1850–2451, 5 warm) · cold 2959 ms |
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

1. **What the code does** — An open restock's accept form (the second open one — restock-edit's is the first). No write measured: the accept is the restock's one-way step.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 8 | 0 | 2 | 918 (noisy) | — | — | first baseline (P4) |
| 2026-12-08 | 9 | 0 | 2 | 785 | — | — | requests 8→9 |
| 2026-12-10 | 10 | 0 | 2 | 2085 | — | — | requests 9→10; usable 785 ms→2085 ms |
