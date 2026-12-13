# returns — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/returns`, route `/inventories/returns`, opened as **wh_owner**.

**Verdict:** 8 screen requests on a warm load (+4 shell); 2-deep waiting chains (OrderList → ShipmentChannelList · OrderList → ShopByIds · OrderList → TeamByIds); no duplicate; usable in 715 ms.

**Measured:** 2026-12-13 · `frontend/src` tree `f4dd26be76bb` + 4 uncommitted file(s) · production build `3a9d784f6f3e66aa` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 56 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 uploaded app (2 versions) · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 12 — shell 4 · screen 8 |
| requests, cold load | 12 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 11 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OrderList → ShipmentChannelList · OrderList → ShopByIds · OrderList → TeamByIds |
| time until usable | 715 ms median (634–837, 5 warm) · cold 1139 ms |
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
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `OrderService/OrderList` | 1 | 1 |  |
| `OrderService/OrderStat` | 1 | 1 |  |
| `ShipmentChannelService/ShipmentChannelList` | 2 | 1 · 2 |  |
| `ShopService/ShopByIds` | 1 | 2 |  |
| `TeamService/TeamByIds` | 1 | 2 |  |
| `TeamService/TeamList` | 1 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (11 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — The seed's one return waiting here (#431: an 8-line parcel claimed back by the seller, this warehouse the selling team's return warehouse) — until #431 no return was seeded and the list was measured empty.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 4 | 0 | 1 | 597 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 5 | 0 | 1 | 835 | — | — | requests 4→5; usable (noisy) 597 ms→835 ms |
| 2026-12-11 | 5 | 0 | 1 | 589 | — | — | no change past a threshold |
| 2026-12-13 | 8 | 0 | 2 | 715 | — | — | requests 5→8; chain 1→2 |
