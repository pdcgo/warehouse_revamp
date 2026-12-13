# return-accept — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/order-return-accept`, route `/inventories/returns/{return_order}/accept`, opened as **wh_owner**.

**Verdict:** 7 screen requests on a warm load (+4 shell); 2-deep waiting chains (OrderDetail → ProductByIds · OrderDetail → RackList · OrderDetail → ShipmentChannelList · OrderDetail → ShopByIds · OrderDetail → TeamByIds); no duplicate; usable in 864 ms; typing into the line broken: 1 commit(s) · 491 components per keystroke · 0 trailing; typing into the line note: 1 commit(s) · 733 components per keystroke · 0 trailing; typing into the courier note: 1 commit(s) · 245 components per keystroke · 0 trailing.

**Measured:** 2026-12-13 · `frontend/src` tree `f4dd26be76bb` + 4 uncommitted file(s) · production build `3a9d784f6f3e66aa` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 56 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 uploaded app (2 versions) · 1 cold + 5 warm load(s) · typing 2 pass(es) a field · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 11 — shell 4 · screen 7 |
| requests, cold load | 11 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 2 warm · 11 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OrderDetail → ProductByIds · OrderDetail → RackList · OrderDetail → ShipmentChannelList · OrderDetail → ShopByIds · OrderDetail → TeamByIds |
| time until usable | 864 ms median (848–948, 5 warm) · cold 1450 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |
| typing: line broken (`return-accept-broken-{return_item}`, 10 keys) | 1 commit(s) · 491 components per keystroke · 0 trailing |
| typing: line note (`return-accept-note-{return_item}`, 10 keys) | 1 commit(s) · 733 components per keystroke · 0 trailing |
| typing: courier note (`return-accept-charge-note`, 10 keys) | 1 commit(s) · 245 components per keystroke · 0 trailing |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `FoundRequestService/FoundRequestList` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `OrderService/OrderDetail` | 1 | 1 |  |
| `ProductService/ProductByIds` | 1 | 2 |  |
| `RackService/RackList` | 1 | 2 |  |
| `ShipmentChannelService/ShipmentChannelList` | 1 | 2 |  |
| `ShopService/ShopByIds` | 1 | 2 |  |
| `TeamService/TeamByIds` | 1 | 2 |  |

## Typing

What React draws while a person types (P2): each field typed 2 time(s) on a fresh load, its keys pressed one by one with two animation frames after each, then 500 ms of quiet for the trailing commits. Commits and components are per keystroke (the median); a figure like `1·2` is two passes that disagree. The components are named by the audit's build (`esbuild.keepNames`), their renders summed over the keys and the quiet: where each re-render STARTS (a component that rendered while the one above it did not — its state, or a context it reads, changed), then the app's own components (declared in frontend/src) and every component, Chakra's and emotion's internals included, rendered most.

| field | keys | commits/key | components/key | trailing | re-renders start at | the app's, most | every, most |
| --- | --- | --- | --- | --- | --- | --- | --- |
| line broken (`return-accept-broken-{return_item}`) | 10 | 1 | 491 | 0 | OrderReturnAcceptPage ×9 (491 a time) | Button ×144, Outcome ×27, Group ×18, PcsMark ×18, QuantityInput ×18 | Insertion ×1134, (anonymous) ×459, chakra(div) ×279, Text ×225, chakra(p) ×225 |
| line note (`return-accept-note-{return_item}`) | 10 | 1 | 733 | 0 | OrderReturnAcceptPage ×10 (733 a time) | Button ×200, Group ×30, Outcome ×30, QuantityInput ×30, PcsMark ×20 | Insertion ×1760, (anonymous) ×940, chakra(div) ×340, Text ×230, chakra(p) ×230 |
| courier note (`return-accept-charge-note`) | 10 | 1 | 245 | 0 | OrderReturnAcceptPage ×10 (245 a time) | Button ×120, CharCount ×10, ConfirmDialog ×10, CurrencyInput ×10, OrderReturnAcceptPage ×10 | Insertion ×660, (anonymous) ×210, chakra(div) ×150, Text ×140, chakra(p) ×140 |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **2 CORS pre-check(s) on a warm load** (11 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **Each keystroke re-renders the form, not the field** — components per keystroke: the line broken 491 (1 commit(s)), the line note 733 (1 commit(s)), the courier note 245 (1 commit(s)), the widest re-render starting at OrderReturnAcceptPage ×9 (491 a time) (the Typing table names the rest). *Fix:* hold the form in one useReducer and pass each card only its slice, memoised, so a key re-renders the card it is in (no-global-store-every-read-is-a-query-hook — a many-field form is one useReducer). *Trade-off:* the cards take props they compare, and a callback passed down needs a stable identity.
3. **What the code does** — The seed's returned parcel (#431): 8 lines of 6 units, this warehouse the selling team's return warehouse, so every line is typeable; its first line is typed in. Usable waits on the lines' column (`return-accept-lines`) — the page's root test id is drawn by its refused and already-accepted states too. No write measured: the accept is the return's one-way step.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-13 | 7 | 0 | 2 | 864 | — | line broken 1 · line note 1 · courier note 1 | first baseline (P4) |
