# return-accept — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #126. Page `frontend/src/pages/order-return-accept`, route `/inventories/returns/{return_order}/accept`, opened as **wh_owner**.

**Verdict:** 9 screen requests on a warm load (+4 shell); 2-deep waiting chains (OrderDetail → ProductPlaces · OrderDetail → StockPickLocations · OrderDetail → ProductByIds · OrderDetail → RackList · OrderDetail → ShipmentChannelList · OrderDetail → ShopByIds · OrderDetail → TeamByIds); no duplicate; usable in 844 ms; typing into the line broken: 1 commit(s) · 661 components per keystroke · 0 trailing; typing into the line note: 1 commit(s) · 129 components per keystroke · 0 trailing; typing into the courier note: 1 commit(s) · 141 components per keystroke · 0 trailing.

**Measured:** 2026-12-27 · `frontend/src` tree `da69792ad5e9` · production build `9139688dc2c013a6` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 56 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 uploaded app (2 versions) · 1 cold + 5 warm load(s) · typing 2 pass(es) a field · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 13 — shell 4 · screen 9 |
| requests, cold load | 13 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 13 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — OrderDetail → ProductPlaces · OrderDetail → StockPickLocations · OrderDetail → ProductByIds · OrderDetail → RackList · OrderDetail → ShipmentChannelList · OrderDetail → ShopByIds · OrderDetail → TeamByIds |
| time until usable | 844 ms median (662–936, 5 warm) · cold 1451 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |
| typing: line broken (`accept-broken-{return_product}`, 10 keys) | 1 commit(s) · 661 components per keystroke · 0 trailing |
| typing: line note (`accept-problem-note-{return_product}`, 10 keys) | 1 commit(s) · 129 components per keystroke · 0 trailing |
| typing: courier note (`accept-courier-note`, 10 keys) | 1 commit(s) · 141 components per keystroke · 0 trailing |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `FoundRequestService/FoundRequestList` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `InventoryService/ProductPlaces` | 1 | 2 |  |
| `InventoryService/StockPickLocations` | 1 | 2 |  |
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
| line broken (`accept-broken-{return_product}`) | 10 | 1 | 661 | 0 | ReceiveBoxView ×9 (661 a time) | Button ×162, SummaryCard ×45, Outcome ×27, QuantityInput ×27, PcsMark ×18 | Insertion ×1566, (anonymous) ×594, chakra(div) ×432, Text ×315, chakra(p) ×315 |
| line note (`accept-problem-note-{return_product}`) | 10 | 1 | 129 | 0 | ProblemNoteInfo ×10 (129 a time) | Button ×40, DialogSheet ×10, InfoFormDialog ×10, PcsMark ×10, ProblemNoteInfo ×10 | Insertion ×300, (anonymous) ×180, chakra(div) ×80, Button ×40, FieldHelperText ×40 |
| courier note (`accept-courier-note`) | 10 | 1 | 141 | 0 | ChargeSection$1 ×10 (141 a time) | Button ×40, CourierChargeFields ×10, CurrencyInput ×10, DialogSheet ×10, InfoFormDialog ×10 | Insertion ×320, (anonymous) ×240, chakra(div) ×60, Button ×40, FieldLabel ×40 |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (13 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **Each keystroke re-renders the form, not the field** — components per keystroke: the line broken 661 (1 commit(s)), the line note 129 (1 commit(s)), the courier note 141 (1 commit(s)), the widest re-render starting at ReceiveBoxView ×9 (661 a time) (the Typing table names the rest). *Fix:* hold the form in one useReducer and pass each card only its slice, memoised, so a key re-renders the card it is in (no-global-store-every-read-is-a-query-hook — a many-field form is one useReducer). *Trade-off:* the cards take props they compare, and a callback passed down needs a stable identity.
3. **What the code does** — The seed's returned parcel (#431): 8 lines of 6 units, this warehouse the selling team's return warehouse, so every line is typeable; its first line is typed in. Since #554 on Terima's own body (terima-retur-is-terimas-own-body): usable waits on the body's lines column (`accept-lines`) — the page's root test id (`return-accept-page`) is drawn by its refused and already-accepted states too; a line's controls are keyed by its product (`{return_product}`, the parcel's first line's), and the line's note and the courier's are typed in the dialogs their Tambah opens. No write measured: the accept is the return's one-way step.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-13 | 7 | 0 | 2 | 864 | — | line broken 1 · line note 1 · courier note 1 | first baseline (P4) |
| 2026-12-27 | 9 | 0 | 2 | 844 | — | line broken 1 · line note 1 · courier note 1 | requests 7→9; typing line broken · components/key 491→661 |
