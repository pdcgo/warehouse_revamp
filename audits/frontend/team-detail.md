# team-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: (#122's missed reads). Page `frontend/src/pages/team-detail`, route `/teams/{warehouse_team}`, opened as **root**.

**Verdict:** 4 screen requests on a warm load (+2 shell); 2-deep waiting chains (TeamDetail → UserList · TeamDetail → WarehouseInfoDetail); no duplicate; usable in 756 ms.

**Measured:** 2026-12-10 · `frontend/src` tree `831c0eccde42` · production build `eae33b0a41107a87` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 6 — shell 2 · screen 4 |
| requests, cold load | 6 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 6 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — TeamDetail → UserList · TeamDetail → WarehouseInfoDetail |
| time until usable | 756 ms median (696–825, 5 warm) · cold 1353 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `TeamService/TeamDetail` | 1 | 1 |  |
| `UserService/UserList` | 1 | 2 |  |
| `WarehouseInfoService/WarehouseInfoDetail` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — ShopsSection's ShopList and WarehouseInfoSection's WarehouseInfoDetail are useEffect reads the first grep missed (scoping §5) — #122.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 3 | 0 | 2 | 463 (noisy) | — | — | first baseline (P1) |
| 2026-12-10 | 4 | 0 | 2 | 756 | — | — | requests 3→4; usable (noisy) 463 ms→756 ms |
