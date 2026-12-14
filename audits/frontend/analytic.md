# analytic — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/analytic`, route `/analytic?g=shop&m=metrics/orders/created&r=7d`, opened as **seller**.

**Verdict:** 11 screen requests on a warm load (+3 shell); 2-deep waiting chains (MetricSearch → MetricData · MetricSearch → ShopByIds · OrderCreatorList → UserByIDs); no duplicate; usable in 1009 ms.

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 14 — shell 3 · screen 11 |
| requests, cold load | 14 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 12 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — MetricSearch → MetricData · MetricSearch → ShopByIds · OrderCreatorList → UserByIDs · slow loads: 2 held load(s) re-run |
| time until usable | 1009 ms median (915–1220, 5 warm) · cold 1715 ms |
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
| `OrderAnalyticService/MetricData` | 2 | 1 · 2 |  |
| `OrderAnalyticService/MetricSearch` | 1 | 1 |  |
| `OrderService/OrderCreatorList` | 1 | 1 |  |
| `ShopService/ShopByIds` | 1 | 2 |  |
| `ShopService/ShopList` | 2 | 1 |  |
| `TeamService/TeamList` | 2 | 1 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (12 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — Opened on a report — orders created, by shop, the last 7 days (the composer keeps its report in the address: `g`, `m`, `r`): the bare /analytic asks nothing until a metric is picked.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 10 | 0 | 3 | 814 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 11 | 0 | 2 | 997 | — | — | requests 10→11 |
| 2026-12-11 | 11 | 0 | 2 | 1009 | — | — | no change past a threshold |
