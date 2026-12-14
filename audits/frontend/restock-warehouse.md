# restock-warehouse — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/restock-warehouse`, route `/inbound/restock`, opened as **wh_owner**.

**Verdict:** 11 screen requests on a warm load (+4 shell); 2-deep waiting chains (RestockRequestList → ShipmentChannelByIds · RestockRequestList → UserByIDs); no duplicate; usable in 1216 ms.

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 15 — shell 4 · screen 11 |
| requests, cold load | 15 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 14 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — RestockRequestList → ShipmentChannelByIds · RestockRequestList → UserByIDs |
| time until usable | 1216 ms median (1098–1336, 5 warm) · cold 2064 ms |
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
| `CustomShipmentService/CustomShipmentList` | 1 | 1 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `RestockRequestService/RestockActorList` | 1 | 1 |  |
| `RestockRequestService/RestockCodPaidStat` | 1 | 1 |  |
| `RestockRequestService/RestockInboundStat` | 1 | 1 |  |
| `RestockRequestService/RestockRequestList` | 1 | 1 |  |
| `RestockRequestService/RestockTagList` | 1 | 1 |  |
| `ShipmentChannelService/ShipmentChannelByIds` | 1 | 2 |  |
| `TeamService/TeamList` | 2 | 1 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (14 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 11 | 1 | 3 | 1113 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 11 | 0 | 2 | 1009 | — | — | no change past a threshold |
| 2026-12-11 | 11 | 0 | 2 | 1216 | — | — | no change past a threshold |
