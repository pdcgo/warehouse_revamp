# order-create — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #121 #122 #123. Page `frontend/src/pages/order-create`, route `/outbound/orders/new`, opened as **seller**.

**Verdict:** 10 screen requests on a warm load (+3 shell); 2-deep waiting chains (TeamList → WarehouseReceivingStatus); no duplicate; usable in 847 ms; its save fired 9 request(s) after (recorded); typing into the buyer name: 1 commit(s) · 479 components per keystroke · 0 trailing; typing into the address: 2 commit(s) · 866 components per keystroke · 0 trailing; typing into the quantity: 1 commit(s) · 415 components per keystroke · 2 trailing.

**Measured:** 2026-12-11 · `frontend/src` tree `9e2bce4488b2` · production build `b0c8e8ab798a370c` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · typing 2 pass(es) a field · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 13 — shell 3 · screen 10 |
| requests, cold load | 13 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 1 warm · 10 cold |
| waiting chain (measured) | depth 2 (2 over 2 dependency passes) — TeamList → WarehouseReceivingStatus · slow loads: 5 held load(s) re-run, 16 impossible link(s) dropped |
| time until usable | 847 ms median (831–880, 5 warm) · cold 1412 ms |
| counts agree across warm loads | yes |
| requests after one save | 9 — recorded (OrderCreate (customer, warehouse, shop, courier, a product, today, a price, the ref, a receipt) — opens the order) — LiabilityPositionList · OrderDetail · OrderTagList · ShipmentChannelList · OrderSettlementDetail · UserByIDs · ShopList · ProductByIds · ShipmentTrackingGet |
| open ProductPicker (the warehouse picked first) | 4 request(s) — OwnerStockByIds ×1 · ProductList ×1 · StockAvailability ×1 · TeamByIds ×1 |
| typing: buyer name (`order-create-customer-name`, 10 keys) | 1 commit(s) · 479 components per keystroke · 0 trailing |
| typing: address (`address-line`, 10 keys) | 2 commit(s) · 866 components per keystroke · 0 trailing |
| typing: quantity (`order-line-qty-0`, 10 keys) | 1 commit(s) · 415 components per keystroke · 2 trailing |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `RegionService/RegionList` | 1 | 1 |  |
| `ShipmentChannelService/ShipmentChannelList` | 1 | 1 |  |
| `ShopService/ShopList` | 2 | 1 |  |
| `TeamService/TeamDetail` | 1 | 1 |  |
| `TeamService/TeamList` | 3 | 1 |  |
| `WarehouseInfoService/WarehouseReceivingStatus` | 1 | 2 |  |

After the save (`OrderCreate`), in the order they fired: LiabilityPositionList · OrderDetail · OrderTagList · ShipmentChannelList · OrderSettlementDetail · UserByIDs · ShopList · ProductByIds · ShipmentTrackingGet. The save navigated to `/outbound/orders/26` — that screen's load is counted here.

## Typing

What React draws while a person types (P2): each field typed 2 time(s) on a fresh load, its keys pressed one by one with two animation frames after each, then 500 ms of quiet for the trailing commits. Commits and components are per keystroke (the median); a figure like `1·2` is two passes that disagree. The components are named by the audit's build (`esbuild.keepNames`), their renders summed over the keys and the quiet: where each re-render STARTS (a component that rendered while the one above it did not — its state, or a context it reads, changed), then the app's own components (declared in frontend/src) and every component, Chakra's and emotion's internals included, rendered most.

| field | keys | commits/key | components/key | trailing | re-renders start at | the app's, most | every, most |
| --- | --- | --- | --- | --- | --- | --- | --- |
| buyer name (`order-create-customer-name`) | 10 | 1 | 479 | 0 | FormBodyOutlet ×10 (474 a time), OrderCreateForm ×10 (5 a time) | LevelSelect ×40, AddressPicker ×10, CardTitle ×10, FormBodyOutlet ×10, KecamatanField ×10 | (anonymous) ×1020, Insertion ×970, chakra(div) ×220, FieldLabel ×180, FieldRoot ×180 |
| address (`address-line`) | 10 | 2 | 866 | 0 | FormBodyOutlet ×10 (474 a time), FieldRoot ×190 (3 a time), ComboboxItem ×140 (3 a time), RadioGroupItem ×20 (13 a time), ComboboxContent ×80 (3 a time) | LevelSelect ×40, AddressPicker ×10, CardTitle ×10, FormBodyOutlet ×10, KecamatanField ×10 | (anonymous) ×2780, Insertion ×1060, FieldRoot ×370, FieldLabel ×360, chakra(div) ×240 |
| quantity (`order-line-qty-0`) | 10 | 1 | 415 | 2 | FormBodyOutlet ×12 (381 a time), OrderCreateForm ×12 (23 a time) | Button ×48, CardTitle ×34, Line ×22, AllProductPicker ×12, FormBodyOutlet ×12 | Insertion ×1373, chakra(div) ×495, (anonymous) ×324, chakra(p) ×247, Text ×213 |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **1 CORS pre-check(s) on a warm load** (10 cold) — the API keeps a pre-check 7200 s (backend/cmd/app_development/service_api.go, backlog #127), so a warm load should ask none: one asked here is a request shape or header the cold load did not pre-check. *Fix:* read the load's `preflights` in the run folder's results.json.
2. **2 commit(s) after the typing stops** in the quantity — a read keyed by the field (a quote, a picker search) or a debounced one answering once the person paused, its answer drawn. Expected where the field searches or prices; anywhere else it is a re-render nothing asked for.
3. **Each keystroke re-renders the form, not the field** — components per keystroke: the buyer name 479 (1 commit(s)), the address 866 (2 commit(s)), the quantity 415 (1 commit(s)), the widest re-render starting at FormBodyOutlet ×10 (474 a time) (the Typing table names the rest). *Fix:* hold the form in one useReducer and pass each card only its slice, memoised, so a key re-renders the card it is in (no-global-store-every-read-is-a-query-hook — a many-field form is one useReducer). *Trade-off:* the cards take props they compare, and a callback passed down needs a stable identity.
4. **What the code does** — The form's state is one useReducer (pages/order-create/formState.ts, #123); its cards are memoised (components/memoCards.ts, #135), so a keystroke re-renders the card typed in, not the whole page. Its save (P2) is the whole OrderCreate a person types — the warehouse, a shop, a courier, one product, today, a price, the ref, a receipt file — and opens the order it made, so the requests after it are the order page's load. The product picker opens only once a warehouse is picked: its probe picks one first, uncounted.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 9 | 0 | 1 | 1210 (noisy) | — | — | first baseline (P1) |
| 2026-11-21 | 9 | 0 | 2 | 678 | 8 | buyer name 1 · address 2 · quantity 1 | chain 1→2; typing first measured (P2); its save first measured (P2) |
| 2026-12-10 | 10 | 0 | 2 | 1410 | 9 | buyer name 1 · address 2 · quantity 1 | requests 9→10; usable 678 ms→1410 ms |
| 2026-12-11 | 10 | 0 | 2 | 847 | 9 | buyer name 1 · address 2 · quantity 1 | no change past a threshold |
