# found-stock — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/found-requests`, route `/adjustment/found-stock`, opened as **wh_owner**.

**Verdict:** 5 screen requests on a warm load (+4 shell); 2-deep waiting chains (FoundRequestList → ProductByIds · FoundRequestList → TeamByIds · FoundRequestList → UserByIDs); no duplicate; usable in 566 ms.

**Measured:** 2026-12-10 · `frontend/src` tree `831c0eccde42` · production build `eae33b0a41107a87` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 9 — shell 4 · screen 5 |
| requests, cold load | 9 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 9 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — FoundRequestList → ProductByIds · FoundRequestList → TeamByIds · FoundRequestList → UserByIDs |
| time until usable | 566 ms median (527–588, 5 warm) · cold 1408 ms |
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
| `FoundRequestService/FoundRequestList` | 1 | 1 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `ProductService/ProductByIds` | 1 | 2 |  |
| `TeamService/TeamByIds` | 1 | 2 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — Three seeded found reports waiting for the owner. No write measured: deciding opens the report first.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 4 | 0 | 3 | 545 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 5 | 0 | 2 | 566 | — | — | requests 4→5 |
