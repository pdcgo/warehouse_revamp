# shop-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #122. Page `frontend/src/pages/shop-detail`, route `/shops/{shop}`, opened as **seller**.

**Verdict:** 6 screen requests on a warm load (+3 shell); 2-deep waiting chains (ShopDetail → FinancialAccountList · ShopDetail → UserList · ShopUserList → UserByIDs); no duplicate; usable in 435 ms; its save fired 1 request(s) after (recorded).

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 9 — shell 3 · screen 6 |
| requests, cold load | 9 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 9 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — ShopDetail → FinancialAccountList · ShopDetail → UserList · ShopUserList → UserByIDs |
| time until usable | 435 ms median (420–530, 5 warm) · cold 1130 ms |
| counts agree across warm loads | yes |
| requests after one save | 1 — recorded (ShopUserSetPrimary) — ShopDetail |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `FinancialAccountService/FinancialAccountList` | 1 | 2 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `ShopService/ShopDetail` | 1 | 1 |  |
| `ShopService/ShopUserList` | 1 | 1 |  |
| `UserService/UserByIDs` | 1 | 2 |  |
| `UserService/UserList` | 1 | 2 |  |

After the save (`ShopUserSetPrimary`), in the order they fired: ShopDetail.

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (9 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — ShopUsersSection's ShopUserList + UserByIDs are a useEffect read (components/ShopUsersSection.tsx) — #122.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 5 | 0 | 3 | 522 (noisy) | 1 | — | first baseline (P1) |
| 2026-12-10 | 6 | 0 | 2 | 844 | 1 | — | requests 5→6; usable (noisy) 522 ms→844 ms |
| 2026-12-11 | 6 | 0 | 2 | 435 | 1 | — | no change past a threshold |
