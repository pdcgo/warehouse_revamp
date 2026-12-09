# restock-warehouse-detail — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/restock-warehouse-detail`, route `/inbound/restock/{accepted_restock}`, opened as **wh_owner**.

**Verdict:** 7 screen requests on a warm load (+4 shell); 2-deep waiting chains (RestockRequestDetail → ProductByIds · RestockRequestDetail → RackList · RestockRequestDetail → RestockRequestNoteList · RestockRequestDetail → TeamDetail · RestockRequestDetail → UserByIDs); no duplicate; usable in 598 ms.

**Measured:** 2026-12-08 · `frontend/src` tree `324e9cdee491` + 78 uncommitted file(s) · production build `deef8a0abf9ef40f` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 11 — shell 4 · screen 7 |
| requests, cold load | 11 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 11 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — RestockRequestDetail → ProductByIds · RestockRequestDetail → RackList · RestockRequestDetail → RestockRequestNoteList · RestockRequestDetail → TeamDetail · RestockRequestDetail → UserByIDs |
| time until usable | 598 ms median (574–614, 5 warm) · cold 1318 ms |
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
| `ProductService/ProductByIds` | 1 | 2 |  |
| `RackService/RackList` | 1 | 2 |  |
| `RestockRequestService/RestockRequestDetail` | 1 | 1 |  |
| `RestockRequestService/RestockRequestNoteList` | 1 | 2 |  |
| `RestockRequestService/RestockTagList` | 1 | 1 |  |
| `TeamService/TeamDetail` | 1 | 2 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.


## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 6 | 0 | 2 | 668 (noisy) | — | — | first baseline (P4) |
| 2026-12-08 | 7 | 0 | 2 | 598 | — | — | requests 6→7 |
