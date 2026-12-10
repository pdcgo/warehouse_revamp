# settlement-imports — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/settlement-imports`, route `/settlement/imports`, opened as **seller**.

**Verdict:** 7 screen requests on a warm load (+3 shell); no waiting chain; no duplicate; usable in 951 ms.

**Measured:** 2026-12-10 · `frontend/src` tree `831c0eccde42` · production build `eae33b0a41107a87` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 10 — shell 3 · screen 7 |
| requests, cold load | 10 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 6 cold |
| waiting chain (measured) | depth 1 (1 over 2 dependency passes) — NotificationUnreadCount · UploadedFileList · ShopList |
| time until usable | 951 ms median (896–1149, 5 warm) · cold 1566 ms |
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
| `SettlementImporterService/UploadedFileList` | 1 | 1 |  |
| `ShopService/ShopList` | 5 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — No import seeded (an import is a platform's file). Usable waits on the table (`imports-table`) — the page has no root test id.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 6 | 0 | 1 | 520 (noisy) | — | — | first baseline (P4) |
| 2026-12-10 | 7 | 0 | 1 | 951 | — | — | requests 6→7; usable (noisy) 520 ms→951 ms |
