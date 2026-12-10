# warehouse-edit — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #122. Page `frontend/src/pages/warehouse-edit`, route `/teams/{warehouse_team}/edit`, opened as **root**.

**Verdict:** 3 screen requests on a warm load (+2 shell); no waiting chain; no duplicate; usable in 894 ms; its save fired 3 request(s) after (recorded).

**Measured:** 2026-12-10 · `frontend/src` tree `831c0eccde42` · production build `eae33b0a41107a87` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 5 — shell 2 · screen 3 |
| requests, cold load | 5 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 5 cold |
| waiting chain (measured) | depth 1 (1 over 2 dependency passes) — NotificationUnreadCount · TeamDetail · WarehouseInfoDetail |
| time until usable | 894 ms median (735–936, 5 warm) · cold 1507 ms |
| counts agree across warm loads | yes |
| requests after one save | 3 — recorded (save unchanged (TeamUpdate → WarehouseInfoUpdate) — opens the team) — WarehouseInfoDetail · UserList · TeamDetail |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `TeamService/TeamDetail` | 1 | 1 |  |
| `WarehouseInfoService/WarehouseInfoDetail` | 1 | 1 |  |

After the save (`WarehouseInfoUpdate`), in the order they fired: WarehouseInfoDetail · UserList · TeamDetail. The save navigated to `/teams/2` — that screen's load is counted here.

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — TeamDetail + WarehouseInfoDetail are one useEffect read (pages/warehouse-edit/index.tsx) — #122.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 3 | 1 | 2 | 434 (noisy) | 3 | — | first baseline (P1) |
| 2026-12-10 | 3 | 0 | 1 | 894 | 3 | — | usable (noisy) 434 ms→894 ms |
