# settlement — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/order-settlement`, route `/settlement`, opened as **seller**.

**Verdict:** 5 screen requests on a warm load (+3 shell); 2-deep waiting chains (OrderSettlementList → OrderRefsByIds); no duplicate; usable in 998 ms.

**Measured:** 2026-12-10 · `frontend/src` tree `831c0eccde42` · production build `eae33b0a41107a87` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 8 — shell 3 · screen 5 |
| requests, cold load | 8 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 7 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OrderSettlementList → OrderRefsByIds |
| time until usable | 998 ms median (932–1028, 5 warm) · cold 1446 ms |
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
| `OrderService/OrderRefsByIds` | 1 | 2 |  |
| `SettlementService/OrderSettlementList` | 1 | 1 |  |
| `ShopService/ShopList` | 2 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — One settlement account opened per seeded order (the order-placed event).

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 3 | 0 | 1 | 666 (noisy) | — | — | first baseline (P4) |
| 2026-12-07 | 4 | 0 | 2 | 460 | — | — | requests 3→4; chain 1→2 |
| 2026-12-10 | 5 | 0 | 2 | 998 | — | — | requests 4→5; usable 460 ms→998 ms |
