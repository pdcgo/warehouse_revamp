# app-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/apps`, route `/apps/{mcp_app}`, opened as **seller**.

**Verdict:** 4 screen requests on a warm load (+3 shell); 2-deep waiting chains (AppGet → AgentConnectionList); no duplicate; usable in 977 ms.

**Measured:** 2026-12-12 · `frontend/src` tree `21c397bbf9d7` · production build `54eaf7fb8aaa150d` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 7 — shell 3 · screen 4 |
| requests, cold load | 7 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 2 warm · 7 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — AppGet → AgentConnectionList |
| time until usable | 977 ms median (786–1132, 5 warm) · cold 1403 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `AgentService/AgentConnectionList` | 1 | 2 |  |
| `AppService/AppGet` | 1 | 1 |  |
| `AppService/AppVersionList` | 1 | 1 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **2 CORS pre-check(s) on a warm load** (7 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **What the code does** — The built-in Agen AI (MCP) app's own page (the-mcp-is-a-built-in-app — ConnectorAppScreen: Hubungkan Agen, Agen saya, Cara pakai), audited since #387; its id is the seed's, read back by its key `mcp`. Opened at its own address, so the page learns it is a connector from AppGet's answer. The owner has no agent connected (an agent connects through the OAuth hand-off the audit skips): Agen saya is empty. Usable waits on the connector's page drawn — `data-state="shown"` holding its `data-kind="connector"` grid — never its loading or not-found state. No write measured: Salin copies in the browser; a member's one write is revoking an agent it does not have.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-12 | 4 | 0 | 2 | 977 | — | — | first baseline (P4) |
