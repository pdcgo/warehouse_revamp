# app-detail-upload — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/apps`, route `/apps/{upload_app}`, opened as **seller**.

**Verdict:** 3 screen requests on a warm load (+3 shell); no waiting chain; no duplicate; usable in 763 ms.

**Measured:** 2026-12-12 · `frontend/src` tree `d47676a30950` · production build `2036a48b9078d005` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 uploaded app (2 versions) · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 6 — shell 3 · screen 3 |
| requests, cold load | 6 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 2 warm · 6 cold |
| waiting chain (measured) | depth 1 (1 over 2 dependency passes) — AppGet · AppVersionList · NotificationUnreadCount |
| time until usable | 763 ms median (692–1134, 5 warm) · cold 1439 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `AppService/AppGet` | 1 | 1 |  |
| `AppService/AppVersionList` | 1 | 1 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **2 CORS pre-check(s) on a warm load** (6 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — An uploaded app's own page — the download page (apps-get-a-detail-page-an-icon-and-a-markdown-guide: Versi Terbaru with Unduh, Cara pakai, Riwayat Versi), audited since #392. The seed publishes the app as Root (AppCreate, shown to the warehouse and selling teams, a guide, no icon) with two versions, each file uploaded as the root team's APP_FILE; its id is AppCreate's answer. Usable waits on the download page drawn — `data-state="shown"` holding Unduh (`app-detail-download`, from AppGet's newest version) and the history's rows (`apps-history-list`, AppVersionList) — never its loading or not-found state, nor the connector's page. No write measured: Unduh asks its link on the click, and a member only downloads.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-12 | 3 | 0 | 1 | 763 | — | — | first baseline (P4) |
