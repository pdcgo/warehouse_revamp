# rack-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #120. Page `frontend/src/pages/rack-detail`, route `/inventories/racks/{rack_a}`, opened as **wh_owner**.

**Verdict:** 8 screen requests on a warm load (+4 shell); 3-deep waiting chains (RackStock → ProductByIds → TeamByIds); no duplicate; usable in 718 ms; its save fired 5 request(s) after (ok).

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 12 — shell 4 · screen 8 |
| requests, cold load | 12 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 11 cold |
| waiting chain (measured) | depth 3 (3 over 2 dependency passes) — RackStock → ProductByIds → TeamByIds · slow loads: 1 held load(s) re-run |
| time until usable | 718 ms median (644–741, 5 warm) · cold 1472 ms |
| counts agree across warm loads | yes |
| requests after one save | 5 — ok (RackMove 1 unit A→B) — RackDetail · RackStock · RackHistory · UserByIDs · ProductByIds |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `FoundRequestService/FoundRequestList` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `ProductService/ProductByIds` | 2 | 2 |  |
| `RackService/RackDetail` | 1 | 1 |  |
| `RackService/RackHistory` | 1 | 1 |  |
| `RackService/RackStock` | 1 | 1 |  |
| `TeamService/TeamByIds` | 1 | 3 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

After the save (`RackMove`), in the order they fired: RackDetail · RackStock · RackHistory · UserByIDs · ProductByIds.

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **A 3-deep waiting chain** — RackStock → ProductByIds → TeamByIds: each call starts only when the one before answers, so the screen pays 3 round trips before it can draw. *Fix:* the later reads as query hooks keyed on the earlier answers (#120–#122 — they still wait, but can be prefetched or merged into one RPC that answers the names with the rows). *Trade-off:* a merged RPC couples two services' reads.
2. **1 CORS pre-check(s) on a warm load** (11 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
3. **What the code does** — RackDetail, RackHistory and the shelf's RackStock → ProductByIds → TeamByIds read through query hooks (features/racks/queries.ts, #120); a write refreshes them by invalidating `racks`, each read once.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 7 | 0 | 3 | 949 (noisy) | 9 | — | first baseline (P1) |
| 2026-11-21 | 7 | 0 | 3 | 707 (noisy) | 5 | — | no change past a threshold |
| 2026-12-10 | 8 | 0 | 3 | 1618 | 5 | — | requests 7→8; usable (noisy) 707 ms→1618 ms |
| 2026-12-11 | 8 | 0 | 3 | 718 | 5 | — | no change past a threshold |
