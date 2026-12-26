# restock-accept — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/restock-accept`, route `/inventories/restock/{open_restock}/accept`, opened as **wh_owner**.

**Verdict:** 10 screen requests on a warm load (+4 shell); 2-deep waiting chains (RestockRequestDetail → ProductPlaces · RestockRequestDetail → ProductByIds · RestockRequestDetail → RackList · RestockRequestDetail → RestockRequestNoteList · RestockRequestDetail → ShipmentChannelByIds · RestockRequestDetail → ShipmentChannelList · RestockRequestDetail → TeamDetail · RestockRequestDetail → UserByIDs); no duplicate; usable in 978 ms; typing into the line count: 1 commit(s) · 951 components per keystroke · 0 trailing; typing into the line note: 1 commit(s) · 129 components per keystroke · 0 trailing.

**Measured:** 2026-12-27 · `frontend/src` tree `da69792ad5e9` · production build `9139688dc2c013a6` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 56 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 uploaded app (2 versions) · 1 cold + 5 warm load(s) · typing 2 pass(es) a field · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 14 — shell 4 · screen 10 |
| requests, cold load | 14 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 14 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — RestockRequestDetail → ProductPlaces · RestockRequestDetail → ProductByIds · RestockRequestDetail → RackList · RestockRequestDetail → RestockRequestNoteList · RestockRequestDetail → ShipmentChannelByIds · RestockRequestDetail → ShipmentChannelList · RestockRequestDetail → TeamDetail · RestockRequestDetail → UserByIDs |
| time until usable | 978 ms median (936–1021, 5 warm) · cold 1618 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |
| typing: line count (`accept-received-{product}`, 10 keys) | 1 commit(s) · 951 components per keystroke · 0 trailing |
| typing: line note (`accept-missing-note-{product}`, 10 keys) | 1 commit(s) · 129 components per keystroke · 0 trailing |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `FoundRequestService/FoundRequestList` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `InventoryService/ProductPlaces` | 1 | 2 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `ProductService/ProductByIds` | 1 | 2 |  |
| `RackService/RackList` | 1 | 2 |  |
| `RestockRequestService/RestockRequestDetail` | 1 | 1 |  |
| `RestockRequestService/RestockRequestNoteList` | 1 | 2 |  |
| `ShipmentChannelService/ShipmentChannelByIds` | 1 | 2 |  |
| `ShipmentChannelService/ShipmentChannelList` | 1 | 2 |  |
| `TeamService/TeamDetail` | 1 | 2 |  |
| `UserService/UserByIDs` | 1 | 2 |  |

## Typing

What React draws while a person types (P2): each field typed 2 time(s) on a fresh load, its keys pressed one by one with two animation frames after each, then 500 ms of quiet for the trailing commits. Commits and components are per keystroke (the median); a figure like `1·2` is two passes that disagree. The components are named by the audit's build (`esbuild.keepNames`), their renders summed over the keys and the quiet: where each re-render STARTS (a component that rendered while the one above it did not — its state, or a context it reads, changed), then the app's own components (declared in frontend/src) and every component, Chakra's and emotion's internals included, rendered most.

| field | keys | commits/key | components/key | trailing | re-renders start at | the app's, most | every, most |
| --- | --- | --- | --- | --- | --- | --- | --- |
| line count (`accept-received-{product}`) | 10 | 1 | 951 | 0 | ReceiveBoxView ×9 (951 a time) | Button ×207, SummaryCard ×45, QuantityInput ×36, Outcome ×27, PcsMark ×18 | Insertion ×2151, (anonymous) ×999, chakra(div) ×531, Text ×297, chakra(p) ×297 |
| line note (`accept-missing-note-{product}`) | 10 | 1 | 129 | 0 | ProblemNoteInfo ×10 (129 a time) | Button ×40, DialogSheet ×10, InfoFormDialog ×10, PcsMark ×10, ProblemNoteInfo ×10 | Insertion ×300, (anonymous) ×180, chakra(div) ×80, Button ×40, FieldHelperText ×40 |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (14 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **Each keystroke re-renders the form, not the field** — components per keystroke: the line count 951 (1 commit(s)), the line note 129 (1 commit(s)), the widest re-render starting at ReceiveBoxView ×9 (951 a time) (the Typing table names the rest). *Fix:* hold the form in one useReducer and pass each card only its slice, memoised, so a key re-renders the card it is in (no-global-store-every-read-is-a-query-hook — a many-field form is one useReducer). *Trade-off:* the cards take props they compare, and a callback passed down needs a stable identity.
3. **What the code does** — An open restock's accept form — the 8-line one restock-edit also opens (#421: typing is measured on a box of several lines; its first line is the seed's first product). No write measured: the accept is the restock's one-way step.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 8 | 0 | 2 | 918 (noisy) | — | — | first baseline (P4) |
| 2026-12-08 | 9 | 0 | 2 | 785 | — | — | requests 8→9 |
| 2026-12-10 | 10 | 0 | 2 | 2085 | — | — | requests 9→10; usable 785 ms→2085 ms |
| 2026-12-11 | 10 | 0 | 2 | 1017 | — | — | no change past a threshold |
| 2026-12-12 | 10 | 0 | 2 | 1483 | — | line count 1 · line note 1 | usable 1017 ms→1483 ms; typing first measured (P2) |
| 2026-12-27 | 10 | 0 | 2 | 978 | — | line count 1 · line note 1 | no change past a threshold |
