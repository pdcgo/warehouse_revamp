# transfers-selling — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/warehouse-transfer-selling`, route `/inbound/transfer`, opened as **seller**.

**Verdict:** 3 screen requests on a warm load (+3 shell); no waiting chain; no duplicate; usable in 780 ms.

**Measured:** 2026-12-10 · `frontend/src` tree `831c0eccde42` · production build `eae33b0a41107a87` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 6 — shell 3 · screen 3 |
| requests, cold load | 6 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 6 cold |
| waiting chain (measured) | depth 1 (1 over 2 dependency passes) — NotificationUnreadCount · TeamList · WarehouseTransferList |
| time until usable | 780 ms median (624–842, 5 warm) · cold 1122 ms |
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
| `TeamService/TeamList` | 1 | 1 |  |
| `WarehouseTransferService/WarehouseTransferList` | 1 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — No transfer seeded (one needs a second warehouse): the empty list's reads. The page draws no root test id: usable waits on the shell's `main` (no loading marker, nothing in flight) — the app is never edited for the audit.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 2 | 0 | 1 | 470 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 3 | 0 | 1 | 780 | — | — | requests 2→3; usable (noisy) 470 ms→780 ms |
