# opname-session-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/opname-session-detail`, route `/adjustment/opname/sessions/{opname_session}`, opened as **wh_owner**.

**Verdict:** 6 screen requests on a warm load (+4 shell); 2-deep waiting chains (OpnameRowList → TeamByIds · OpnameSessionDetail → UserByIDs); no duplicate; usable in 1289 ms.

**Measured:** 2026-12-10 · `frontend/src` tree `831c0eccde42` · production build `eae33b0a41107a87` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 10 — shell 4 · screen 6 |
| requests, cold load | 10 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 10 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OpnameRowList → TeamByIds · OpnameSessionDetail → UserByIDs |
| time until usable | 1289 ms median (1076–1738, 5 warm) · cold 1732 ms |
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
| `OpnameService/OpnameRowList` | 1 | 1 |  |
| `OpnameService/OpnameSessionDetail` | 1 | 1 |  |
| `RackService/RackList` | 1 | 1 |  |
| `TeamService/TeamByIds` | 1 | 2 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — The seeded count of rack J (open, nothing counted yet).

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 5 | 0 | 3 | 547 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 6 | 0 | 2 | 1289 | — | — | requests 5→6; usable (noisy) 547 ms→1289 ms |
