# restock-selling — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/restock-selling`, route `/inbound/restock`, opened as **seller**.

**Verdict:** 10 screen requests on a warm load (+3 shell); 2-deep waiting chains (RestockActorList → UserByIDs · RestockRequestList → ShipmentChannelByIds · RestockRequestList → SupplierByIds); no duplicate; usable in 966 ms.

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 13 — shell 3 · screen 10 |
| requests, cold load | 13 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 13 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — RestockActorList → UserByIDs · RestockRequestList → ShipmentChannelByIds · RestockRequestList → SupplierByIds · slow loads: 2 held load(s) re-run, 3 impossible link(s) dropped |
| time until usable | 966 ms median (944–1159, 5 warm) · cold 1588 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `RestockRequestService/RestockActorList` | 2 | 1 |  |
| `RestockRequestService/RestockRequestList` | 1 | 1 |  |
| `RestockRequestService/RestockTagList` | 1 | 1 |  |
| `ShipmentChannelService/ShipmentChannelByIds` | 1 | 2 |  |
| `ShipmentChannelService/ShipmentChannelList` | 1 | 1 |  |
| `SupplierService/SupplierByIds` | 1 | 2 |  |
| `TeamService/TeamList` | 1 | 1 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (13 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 11 | 2 | 2 | 1167 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 10 | 0 | 2 | 1408 | — | — | no change past a threshold |
| 2026-12-11 | 10 | 0 | 2 | 966 | — | — | no change past a threshold |
