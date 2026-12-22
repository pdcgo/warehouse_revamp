# Development state — inventory / warehouse_transfer

✅ **2026-12-22: the selling team's transfer list, page and form reworked** in the shape of its restock screens — screens
only, no backend ([the selling team's transfer screens](../../technical/frontend/warehouse_transfer_decision.md#the-selling-transfer-list-reads-as-the-restock-list)).
The list: the route one icon and two names, the acts naming their transfer and its status move, a phone card held for its
acts, Statistik counted from the page (`sellingStat`, `interim`). The page: *Ongkir* for *Biaya*, its account without a
card, problem cards with their icons, the goods' value and its loss. The form: the restock form's shape, no shipping in its
summary, the picker a table of the sending warehouse's stock. ⚠ Open with the owner: whether the selling page keeps the
indigo pick racks until shipped, as the warehouse's page does.

✅ **2026-12-19 (later): the warehouse's transfer page on a phone, and its note** — screens only, no backend
([the-transfers-note-is-its-own-section](../../technical/frontend/warehouse_transfer_decision.md#the-transfers-note-is-its-own-section)).
Its acts are at the foot of the screen (`transfer-detail-foot`), Terima's and Cetak's on their pages too; what the three
warehouse pages share, and the test ids that moved, are in
[custom_shipment_warehouse.md](custom_shipment_warehouse.md). The selling team's transfer page is not reworked.

✅ **2026-12-19: Terima Transfer is the restock's accept page** — screens only, no backend
([terima-transfer-is-the-restocks-accept-page](../../technical/frontend/warehouse_transfer_decision.md#terima-transfer-is-the-restocks-accept-page)).
New `features/receiving/`: `ReceiveBoxView` (the body both accept pages mount), `source.ts` (what a transfer has none of),
and the restock page's own parts moved there (`draft.ts`, `LineCard`, `PlacementPanel`, `PlacementSelect`, `ProblemNoteInfo`,
`ChargeSection`, `ConfirmSummary`, `ExpiryField`, `infoAction`, `memoCards`, `memoFields`) with a new `InfoField`. Both pages
are thin over it; the transfer's `count.ts` and `CountLineCard` are deleted. What a story does on the box is
`features/receiving/storyReceiving.ts`, re-exported by both pages' kits. On a phone a line card's parts are sections, the
put-away quantity fills its row, and `QuantityInput fill` has its − and + at the ends; the labels page parts its labels by
lines. The transfer screens' stories are folders by part, as the list's.

⚠ **Wanted from the backend:** a photo on `WarehouseTransferAccept` — the broken units' per line and the courier's slip, as
`RestockRequestAccept` has (the page's one mark, `photos`, `dropped`).

⚠ **For the tester — the accept page's test ids are the restock's now**, by PRODUCT id, not line id:
`accept-line-<pid>`, `accept-received-<pid>`, `accept-broken-<pid>`, `accept-placement-<pid>-<n>`,
`accept-placement-qty-<pid>-<n>`, `accept-courier-add` → `accept-courier-charge` → `accept-courier-save`,
`accept-transfer-count`; the page is `accept-page`. `accept-line-<itemId>-arrived` / `-broken` / `-placement-<n>-qty`,
`accept-charge-amount` and `accept-summary-*` are gone. Not adjusted: `e2e/inventory/transfer_warehouse_wants_to_accept.spec.ts`,
`transfer_wants_to_move_stock.spec.ts`, and the transfer part of
`restock_warehouse_wants_to_charge_the_courier_without_a_note.spec.ts`.

✅ **2026-12-18 (later): Pindai Paket, bulk acts and Cetak for transfers** — screens only, no backend
([warehouse_transfer_decision.md](../../technical/frontend/warehouse_transfer_decision.md), from
`scanned-boxes-sort-themselves-by-status` on). `pages/warehouse-transfer-warehouse/components/`: `ScanTab` (the third tab;
`ScannedTransfer[]` is held by the page), `ManualAddDialog`, `ScannedActDialogs` (Kirim, Tandai Tiba, Terima);
`ShipScanDialog` is deleted. New page `pages/warehouse-transfer-labels` (`/inventories/transfer/labels?ids=`): the restock
label page's body moved to `features/labels/` (`LabelsView`, `LabelSourcesCard`, `AddLabelSourceSelect`,
`LabelSettingsPanel`, `useLabelSources`, `labelSet`) and both pages are thin over it. A phone's card is held to be selected;
its sheet of acts is gone. Shared: `FilterChips` counts, `ScanHint` `small` / `busy` / `action`, `ConfirmDialog`
`initialFocusEl`, the phone's toast ×, and every tab's hover in `theme.ts`.

⚠ **The long way, marked on screen:** `lookupTransfers` (one list call per label), `useScannedTransfers` (a detail per
transfer), `useShipWarehouseTransfers` / `useArriveWarehouseTransfers` (a call per box) and the labels (a detail per
transfer). Wanted from the backend: a lookup, a detail, a ship and an arrive that take several.

⚠ **For the tester — given 37 and 38 of [warehouse_transfer.md](../../acceptances/inventory/warehouse_transfer.md) were proved on
the scan to ship this removes** (#478, landed while this was being finished). 37's check (`transfer_warehouse_wants_to_ship.spec.ts`,
`transfer-ship-scan` / `ship-scan-*`) presses a button that is gone: the same end is now Pindai Paket → tick → *Kirim*, its
fields `ship-scan-number-<id>` and `ship-scan-courier`. 38's three thens (a scan fills the next box, one label twice taken once, a transfer's own number puts
it up) were pinned by the deleted `List/Scan to ship` stories and describe a dialog that no longer works that way. The rows are
untouched: what they should say now is the owners' to decide.

⚠ **Asked, not answered:** whether bulk Kirim must have a resi per box; whether Keluar's boxes also ship; a transfer paper with
its number as a barcode; whether a tap always opens the transfer, as a restock's card does.

✅ **2026-12-18: the warehouse picks and ships several transfers** — screens only, no backend
([warehouse_transfer_decision.md](../../technical/frontend/warehouse_transfer_decision.md)). New page
`pages/warehouse-transfer-pick` (`/inventories/transfer/pick?ids=`), the orders' pick page with a transfer's data: the body
of `pages/warehouse-order-pick` moved to `features/picking/PickListView` with its cards, and both pages are thin over it.
*Ambil* is a created transfer's only act (the Process dialog is gone); `process` reads *Selesai Diproses*. Keluar has boxes
and the bulk card, and a scan to ship (replaced, see above). A desktop row's ⋯ no longer repeats its button.

⚠ **The long way, marked on screen:** `useTransferPicks`, `useProcessWarehouseTransfers` and `useShipWarehouseTransfers` call
one RPC per transfer; the summary cards count through the list. Wanted from the backend: a detail / a process / a ship that
take several ids, and a per-status summary. ⚠ **Not decided by this lane:** a status between *Dibuat* and *Selesai Diproses*.

⚠ **e2e not adjusted:** `e2e/inventory/transfer_wants_to_move_stock.spec.ts` and `transfer_warehouse_wants_to_process.spec.ts`
still press `transfer-action-process-<id>` and confirm a dialog; the act is now `transfer-action-pick-<id>` → fill on the
pick page (`pick-line-fill-<productId>`) → `pick-order-check-<id>` → `pick-order-set-packed`.

✅ **2026-11-14: the transfer lists read as blocks on a phone** — uncommitted
([the-transfer-lists-read-as-blocks-on-a-phone](../../business/inventory/warehouse_transfer_decision.md#the-transfer-lists-read-as-blocks-on-a-phone)).
Both lists (`pages/warehouse-transfer-selling`, `-warehouse`) read `useIsMobile()` — the prototype gate
`features/warehouseTransfer/phonePrototype.tsx` is deleted. Below `md`: the page title (the selling list's New Transfer as
its ＋), the eight tabs on one sliding row that never shrink, one block per transfer (`components/SellingTransferBlock`,
`components/WarehouseTransferBlock` — the warehouse block's next act is the desktop row's own `WarehouseTransferActions`,
so it runs the same dialog and write; its parcel line shows a tracking number with no courier too). Both shells: the
empty-list hint where the rows would be (nothing matches — on All too — says so with *Clear Filters*; an empty tab names
its status; nothing yet says where transfers come from) and the growing pager (per-page on a desktop, centred without it
on a phone). The warehouse DESKTOP owner cell names who opened it, small under the team (TeamItem `xs` + *by <name>* +
the Root badge), as the restock inbound row does. No backend: the list already carried `created_by_user_id` and
`created_by_is_override` (2026-11-12). An override by-line wraps instead of clamping, so the badge stays whole with long
names at 320 px. Stories: each page's `index.stories.tsx` (Default, Mobile at 390) + `stories/{Rows,Filters,Phone}.stories.tsx`
(kit in `stories/kit.tsx`; phone checks shared in `features/warehouseTransfer/storyPhone.ts`) — 52 tests, no
`layout: "padded"`; e2e `transfers.spec.ts` *on a phone the lists read as blocks, and A processes one from its block*.

🔨 **2026-11-13: Koreksi Jumlah Terima — the screens** — uncommitted. *Correct Received Count* on warehouse B's
transfer page (B's Owner / Admin, Root; accepted only; in the ⋯ menu on a phone) opens the same form
(`useCorrectTransferReceivedCount`); the lines read *corrected from N* and *N (correction)*, the selling team's history
row its money, B's batch history the correction — see [restock.md](restock.md). Stories in
`features/receivedCount/ReceivedCount.stories.tsx`, e2e `the_received_count_is_corrected.spec.ts`.

🔨 **2026-11-13: Koreksi Jumlah Terima — the backend** — uncommitted.
`WarehouseTransferService.WarehouseTransferReceivedCountCorrect` (`inventory_v1/warehouse_transfer_received_count_correct.go`)
— warehouse B's Owner / Admin (Root, the Administrator stamped), the restock's rules with what was SENT as the ceiling;
the units move in the line's layers' batches at B as if typed right at the accept (out: the newest good layers first; in:
the next layers, a layer with no batch at B minted at its price), one `warehouse_transfer_count_corrections` row per
batch moved (00043), `transfer_correction` rows, the line's `arrived_count`, and the Transfer metric's received on the
correction's day, signed. No event, no Team Balance. The detail carries the same correction fields as the restock's.
Tests `warehouse_transfer_received_count_correct_test.go` (7) and the race / perf files —
[rpc.md](../../services/inventory_service/rpc.md#koreksi-jumlah-terima--restockreceivedcountcorrect--warehousetransferreceivedcountcorrect-backend-built-2026-11-13).

✅ **2026-11-05: the shipping's account is server-checked** — uncommitted. `WarehouseTransferCreate` and
`WarehouseTransferUpdate` refuse an account that is not one of the paying team's ACTIVE accounts — operational or not
([a-transfers-shipping-is-paid-from-any-active-account](../../business/inventory/warehouse_transfer_decision.md#a-transfers-shipping-is-paid-from-any-active-account),
owner "B": unlike a restock or an expense, the operational mark is not asked). The same `PayingAccounts` seam as the
restock (`restockPayingAccounts` is team-scoped and fits), judged by `accountAnswer.checkActive()` → `errAccountNotActive`
(FailedPrecondition naming it, *"… is not one of the team's active accounts"*; another team's or an unknown id reads
`account #N`), asked before anything is written / before the lock, and on edit judged only when the account CHANGES (an
unchanged one is kept even if archived since; dropping the cost to 0 is never refused). The pickers (form and Edit Cost)
list every active account. Tests: `TestWarehouseTransferCreate_RefusesAnAccountThatIsNotActive`,
`TestWarehouseTransferUpdate_RefusesAChangedAccountThatIsNotActive` (both accept one not marked operational); race
`warehouse_transfer_account_race_test.go` ([audit](../../../audits/services/inventory_service/concurrency/WarehouseTransferUpdate.md));
perf `cmd/app_development/transfer_accounts_perf_test.go` (Create +3 reads; [Update](../../../audits/services/inventory_service/performances/WarehouseTransferUpdate.md)
11 statements, 3.5 ms). The Storybook stub refuses the same way (`activeAccountRefusal`); stories
`TransferForm › A Refused Paying Account Is Said` and `SellingTransferActions › A Refused Paying Account Is Said` archive
the picked account mid-flight.

✅ **2026-11-05: the first e2e** — `frontend/e2e/inventory/transfer_wants_to_move_stock.spec.ts` (6 serial tests, sorts after `orders.spec` and
`statement.spec`), uncommitted. Root's team 1 opens a transfer A → B on the form (`/inventories/transfer/new`) with a
Rp 20.000 shipping cost paid from an operational account; A processes and ships it from the detail page's actions; B
counts it in on the accept page (rack + a Rp 15.000 courier's charge with its note). Asserts: A's rack 10 → 6 at ship and
B's rack 4 after accept; the paying account's balance Rp 20.000 → Rp 0 (polled — the real publish → emulator push →
`transfer_shipping_listener`); `/liability` as team 1 shows Rp 15.000 on B's row (polled — `transfer_fee`), and no row for A.
The account opens at the shipping cost so it ends at 0 (root's team total unchanged for financial_accounts.spec).

🔨 **2026-11-04: both listeners are built** — uncommitted.
✅ *Accepted* → liability: the courier's charge at B's door posts as **`transfer_fee`** (`LIABILITY_SOURCE_TYPE_TRANSFER_FEE = 10`),
keyed by the transfer, the selling team owing B, nothing for 0 ([a-transfer-charge-is-a-transfer-fee](../../business/balance/context_decision.md#a-transfer-charge-is-a-transfer-fee));
subscription `liability-warehouse-transfer-accepted`, flow in [liability rpc.md](../../services/liability_service/rpc.md#the-courier-at-a-transfers-door--chargetransfercourier).
The accept screen's `courierDebt` mark can go (the frontend pass's).
✅ *Created / Updated / Cancelled* → financial account: the shipping cost posts out of the paying account as **`expense`**
([a-transfers-shipping-posts-as-an-expense](../../business/financial_account/context_decision.md#a-transfers-shipping-posts-as-an-expense)),
*"Warehouse transfer #N shipping"* — the difference by cost revision, a move between accounts, the refund on cancel; no
expense record. Subscriptions `financial-account-warehouse-transfer-{created,updated,cancelled}`, flow in
[financial_account rpc.md](../../services/financial_account_service/rpc.md#the-transfer-shipping-listener). The screens'
`costEvent` marks were already gone (the pages' `pending.ts` files are deleted); no copy says the cost is unposted.

🔨 **2026-10-16: the backend is BUILT on the decided ledgers, uncommitted on purpose** — the owner reviews everything at
the end (*"we commit until i say"*). It is stage 4d of [the ledger build](ledgers.md). All 32 decisions are in
[warehouse_transfer_decision.md](../../business/inventory/warehouse_transfer_decision.md); the clarify has no open
question. The screens now reach a real server; Storybook still runs them on its stub.

✅ **2026-10-17: the cut-over is in** (ledgers stage 3) — every stock screen reads the ledgers, so a transfer shows on
them. ⚠ The four transfer events have no listener yet: the cost and the courier's debt are stored and announced, and
posted nowhere (the screens' pending marks say so). ✅ *(2026-11-04)* Both listeners are built — see the top of this file.

## Lifecycle as decided

```mermaid
stateDiagram-v2
  [*] --> created: selling team, stock leaves A
  created --> cancelled: selling team
  created --> process: A confirms
  process --> shipped: A ships
  shipped --> lost: selling team
  shipped --> arrived: B signs
  lost --> arrived: the box turns up
  shipped --> accepted: B counts on arrival
  arrived --> accepted: B counts
```

## What exists

| | |
| --- | --- |
| contract | `proto/warehouse/inventory/v1/warehouse_transfer.proto` — unchanged by the build. Money is still `int64` on the wire: the handlers round the `double` columns |
| events | 🆕 `events/v1`: `WarehouseTransferCreated` (404), `…Updated` (405), `…Cancelled` (406), `…Accepted` (407) — money `double` from day one. Topics come from the proto, so `san pubsub ensure` makes them; subscriptions: `financial-account-warehouse-transfer-{created,updated,cancelled}` (the shipping, as `expense`) and `liability-warehouse-transfer-accepted` (the courier's charge, `transfer_fee`) |
| schema | `00027_warehouse_transfers.sql` — `warehouse_transfers`, `_items`, `_problem_items`, `_logs` ([database-schema.md](../../database-schema.md) § Warehouse transfers). No pick or put-away table: they are the legs' rack rows |
| models | `warehouse_transfer.go` (+ `TransferStatus`), `warehouse_transfer_item.go`, `warehouse_transfer_problem_item.go` (+ `TransferProblemType`), `warehouse_transfer_log.go` |
| mutations | `inventory_mutations/post_transfer.go` — `PostTransferOut` (shares `refuseShortLines` + `takeLines` with `PostOrder`), `PostTransferIn` (layers from the out-leg's batch rows, `splitLayers`) |
| handlers | `inventory_v1/warehouse_transfer_*.go`, one per RPC; `_mapper.go` (errors, `lockTransfer`, `moveTransfer`, `transition`, wire shape, `loadLegRacks`), `_events.go`. `WarehouseTransferPrototype` and its test are **deleted**; `service.go` asserts the handler interface |
| product facts | `ProductFact` gained `SKU`, `Name` (the line's snapshot); the composition root's reader fills them |
| frontend: features | `features/warehouseTransfer/`: `queries.ts` (list, detail, 8 mutations — Create/Cancel/Accept also invalidate stock), `adapt.ts`, `statusTabs.ts`, `summary.ts` (units, broken/missing, direction, `parseTransferId`), `SellingTransferActions` (Edit Cost · Cancel · Mark Lost + dialogs), `WarehouseTransferActions` (Process · Ship · Sign · Accept by side + dialogs), `TransferTimeline`, `TransferItemsCell` — each with a story; both detail pages' parts since 2026-12-22: `TransferTitleRow`, `TransferLinesPanel`, `TransferDeliveryFacts` (with `TransferLabelPhoto`), `TransferShippingFacts` (Ongkir), `TransferIdentityCard` and `TransferProblemBadges` — pinned by the two pages' stories (`TransferDetailCards` is gone); `sellingStat.ts` (the selling list's statistics from its page); `storyTransfer.ts` (stories only) |
| frontend: components | `badges/WarehouseTransferStatusBadge` (+ story) |
| frontend: pages | `warehouse-transfer-selling`, `-form`, `-selling-detail`, `-warehouse` (Outgoing/Incoming segment), `-warehouse-detail` (A's pick list), `-accept` (thin over `features/receiving/ReceiveBoxView`, + `components/TransferSummary`) — each with `pending.ts` and `index.stories.tsx`; the two lists draw a block per transfer on a phone (`components/*TransferBlock.tsx`) and split their stories by part (`stories/`) |
| routing | `/inventories/transfer` (+ `/new`, `/:transferId`, `/:transferId/accept`) — list and detail pick the selling or warehouse page by team type, like restock; nav entry *Transfers* in `inventoriesFor` for both team types |
| Storybook | `.storybook/warehouseTransferFixtures.ts` (601–609) · `.storybook/warehouseTransferStub.ts` plays the rules · registered in `stubTransport.ts` |
| docs | `docs/services/inventory_service/rpc.md` § Warehouse transfers — built, the create and accept flows as written, the build's choices |
| tests | 17 unit tests, one file per RPC + `warehouse_transfer_fixture_test.go` · 5 concurrency tests (`warehouse_transfer_race_test.go`, `-tags raceaudit`): eight accepts count a box in once, sixteen creates never oversell or deadlock, cancel vs process and lost vs accept each end in one, an Interleave shows the second accept waiting. **No UNSAFE finding**, so no audit file |

## Choices the build made where the decisions are silent

| | choice | why |
| --- | --- | --- |
| price of B's batch | the out-leg row's `price_unit_after` | the layer's price when it left A; a later revaluation at A never reaches B |
| broken and missing on one layer | broken first, then missing, both off the newest | the decision orders newest-first, not the two kinds |
| nothing arrived good | the in-leg is still written, with no rows | [a-transaction-is-made-when-the-act-happens](../../business/inventory/transaction_decision.md#a-transaction-is-made-when-the-act-happens), as a restock |
| the transfer row before the out-leg | inserted first, so the ledger transaction's description names it (`warehouse transfer #41`) | a refused take rolls it back with everything else |
| an edit's event id | `cost_revision`, bumped by each edit that moves money | an edit is not a status change, so there is no trail row to key it on |
| Created / Accepted with 0 | published anyway | one shape for every transfer; a listener posts nothing for 0 |
| the product link | before the transaction, a failure only logged | the decision's *"not critical ops"*. ⚠ The restock still links **inside** its transaction, against the same rule — left for the cut-over |
| warehouse teams | not checked that A and B are warehouses | nor is a restock's warehouse; a transfer to a non-warehouse waits, unaccepted |

## Pending marks: what each screen admits

| page | marks |
| --- | --- |
| selling list | `sellingStat` — `interim`: Statistik counts the page shown, until a read counts the whole filter (2026-12-22) |
| form, selling detail | ✅ none — `costEvent` removed; the listener posts the cost (2026-11-04) |
| warehouse list, warehouse detail | ✅ none — the label photo opens for A, B and the owning seller through `WarehouseTransferLabelPhoto` ([every-side-of-a-transfer-opens-its-label-photo](../../business/inventory/warehouse_transfer_decision.md#every-side-of-a-transfer-opens-its-label-photo), 2026-11-05) |
| accept | `photos` — `dropped`: a photo is shown and not sent (2026-12-19). Before, `courierDebt` — `missing`: the charge is saved and announced, balance does not post it yet — its source type is [balance Q13](../../business/balance/context_clarify.md#question) (copy updated) |

## What is left

1. **The listeners**: ✅ balance posting *Accepted* as `transfer_fee` (2026-11-04) · ✅ restock's three money events
   (2026-11-04) · ✅ `financial_account_service` posting the transfer's *Created / Updated / Cancelled* as `expense`
   (2026-11-04).
2. ✅ **The cut-over** (ledgers stage 3): the stock screens read the ledgers, so a transfer shows in a product's and a
   rack's history (`transfer_in` / `transfer_out`); the contract's money is `double` with the frontend;
   `InventoryService.StockTransfer` is gone from the contract.
3. **The in-transit figure** on the team's stock screen (`the-transfer-is-where-goods-in-transit-are`): Σ of its
   transfers' lines in `created`…`lost`. ✅ **Backend built 2026-11-15** — `OwnerStockItem.in_transit_qty/value` and
   `OwnerStockPreview.in_transit_qty/value` (`OwnerStockByIds` one statement per page, `OwnerStockStat`), lost included,
   cancel/accepted not, under the RECEIVING warehouse with the lens, equal to the Transfer metric's in transit; inventory
   `00045` partial index `warehouse_transfers_in_transit_idx` (tests `owner_stock_test.go` `TestOwnerStockInTransit_*`,
   probe `TestPerf_OwnerStockInTransit`, [rpc.md](../../services/inventory_service/rpc.md#in-transit)). ✅ **Screens
   built 2026-11-15** ([in-transit-is-its-own-figure-beside-siap-and-dikirim](../../technical/frontend/products_decision.md#in-transit-is-its-own-figure-beside-siap-and-dikirim),
   [the-in-transit-column-shows-while-any-is-in-transit](../../technical/frontend/products_decision.md#the-in-transit-column-shows-while-any-is-in-transit)):
   the product list's *Dalam transfer* column (only while the strip's figure for the team + lens is above zero), the
   phone block's fact, the stat tile and the product page's highlight + Per Gudang Overview row (always, 0 pcs
   included) — see [product/context.md](../product/context.md#2026-11-15--goods-in-transit-on-the-product-screens);
   e2e `the_goods_in_transit.spec.ts`.
4. ✅ **The count lock** *(built 2026-11-03)*: a rack being counted refuses B's put-away (`PutOnPlacements` → `RefuseCounted`)
   ([a-lock-stops-sales-and-cancels-too](../../business/inventory/opname_decision.md#a-lock-stops-sales-and-cancels-too)).
5. ✅ `audit-rpc-performance` on create and accept — fixed 2026-10-17, 19 and 23 statements whatever the lines (stage 5).

## Elsewhere

- ✅ The list pages read as blocks on a phone since 2026-11-14 (see the top of this file).
- The stub picks every line from A's FIRST rack (it knows no rack counts) and prices new lines from a fixed table; the
  fixtures show the real split (601's Beras over two racks).
- `pickTeamIn` in the form story exists because `TeamSelect` remounts when its list lands: a story with two TeamSelects
  must read the input after the remount and pick from the listbox it controls.
