# inventory_service — RPC & event flows

**Money is an unrounded `double` on every read** (2026-11-06, part 2 of
[every-ledger-moves-to-double-rounded-when-frozen](../../business/order/context_decision.md#every-ledger-moves-to-double-rounded-when-frozen)).
The ledgers were already `double precision`; the stock reads stopped rounding them to whole-rupiah `int64` — batch
detail / list / receipt, the cost layers, the owner's batches, `StockCost`, the owner-stock reads, the product stock
summary and the rack detail / stock figures carry the stored figure (no `ROUND(…)::bigint` in the SQL), and a screen
rounds only for display (3 decimals, [a-fraction-of-a-rupiah-shows-three-decimals](../../business/order/context_decision.md#a-fraction-of-a-rupiah-shows-three-decimals)).
inventory freezes nothing itself: a loss or a breakage hands its unrounded value to liability (`PostStockLoss` /
`PostStockDamage`) and expense (`STOCK_LOSS`), which store it exact; an order's take returns unrounded line figures and
selling freezes them exact at placement ([the-backend-never-rounds-money](../../business/order/context_decision.md#the-backend-never-rounds-money), 2026-11-06). The one figure inventory stores frozen is
`inventory_lost_daily_reports.lost_amount` — `double precision` since `00038` (was `NUMERIC(20,2)`,
[numeric-money-moves-to-double-too](../../business/order/context_decision.md#numeric-money-moves-to-double-too)),
the exact sum the lost fold writes. `CostLayerList` groups batches whose prices agree to 4 places (a tolerance key) and
reads the layer's exact stored price (`MIN(price_unit)`), never the 4-place key.

## Refusals — one `InventoryServiceError` (#527)

Every refusal a person can meet in any RPC below answers with its Connect code **and** one
[`InventoryServiceError`](../../../proto/warehouse/inventory/v1/inventory_error.proto) as the error's detail
([each-service-declares-its-refusals-as-one-error-oneof](../../technical/architecture/context_decision.md#each-service-declares-its-refusals-as-one-error-oneof);
the how-to: [How does a service refuse a request?](../../faq/contract.md#how-does-a-service-refuse-a-request)) — 168 cases, sent
through one helper per case in [refusals.go](../../../backend/services/inventory_service/inventory_v1/refusals.go). The
English message is the sentence this file quotes, unchanged; the case carries every fact the sentence uses — the ids, a
name beside an id the handler holds, counts, a status as its enum, the value typed. A fact the origin computes rides
beside its sentence as `inventory_mutations.NamedError` (ids, and `Facts`: the counts / status / kind) until the helper
reads it. A sentence a case words several ways carries a `reason` (`return_count_mismatch`, `transfer_count_invalid`,
`account_not_active`), as the take's `order_transaction_refused` does. Faults and PermissionDenied stay bare. A refusal
sent any other way fails [san_refusal's guard test](../../../backend/pkgs/san_refusal/guard_test.go). The cases by
area — each section's refusals below are the area's cases:

| area | RPCs | cases |
| --- | --- | --- |
| the count lock — a stock count holds the units (a-lock-stops-sales-and-cancels-too) | every write that moves units or deletes a rack: takes, transfers, samples, moves, adjusts, returns, cancels, accepts | `stock_on_opname`, `rack_on_opname`, `lines_on_opname`, `opname_active_exists` |
| the order's take and its release (order_transaction.proto) | OrderTransactionCreate, OrderTransactionRelease, StockTakeQuote | `order_transaction_refused`, `order_line_twice`, `order_transaction_not_found` |
| the order's return (OrderTransactionReturn) | OrderTransactionReturn | `return_take_not_found`, `return_count_mismatch`, `return_already_shelved` |
| racks and moves | Rack* (create, update, delete, detail, history, stock, move, sample) | `rack_not_found`, `rack_code_taken`, `rack_holds_stock`, `move_to_itself`, `move_line_twice`, `not_on_the_rack`, `rack_short` |
| stock adjustments | StockAdjust, the count's finalize | `adjust_no_rack`, `adjust_unplaced`, `adjust_found`, `adjust_batch_args`, `batch_not_here`, `never_stocked_here`, `not_enough_stock`, `count_takes_more_than_held` |
| batches and their price | BatchDetail, BatchReceipt, BatchRevalue | `batch_not_found`, `delivery_not_found`, `revalue_reason_missing`, `reason_too_long`, `revalue_price_not_positive`, `revalue_no_units`, `revalue_price_moved`, `revalue_same_price` |
| found requests (a found stock-in) | FoundRequestCreate, FoundRequestApprove, FoundRequestReject, FoundRequestList | `found_not_found`, `found_args`, `found_not_waiting`, `found_own_report`, `found_reason_missing`, `found_product_not_found`, `found_rack_gone`, `found_no_price`, `found_order_no_take`, `found_never_stocked_here`, `found_order_not_found`, `found_order_not_lost`, `found_order_other_team`, `order_found_not_taken`, `order_found_more_than_taken`, `order_take_gone`, `order_found_returned` |
| stock counts (opname) | OpnameSessionCreate and every Opname* RPC | `opname_not_found`, `opname_row_not_found`, `opname_rack_not_here`, `opname_row_exists`, `opname_plan_target`, `opname_reason_missing`, `opname_not_active`, `opname_nothing_to_count`, `opname_row_counted`, `opname_recount_used`, `opname_not_revealed`, `opname_not_counted`, `opname_never_here`, `opname_rows_left`, `opname_own_count` |
| restocks | RestockRequest* (create, update, accept, arrive, cancel, settle, notes, photos) and the restock reads | `restock_not_found`, `supplier_not_found`, `store_not_found`, `restock_supplier_archived`, `restock_store_archived`, `restock_not_ongoing`, `restock_not_acceptable`, `restock_not_accepted`, `restock_no_items`, `restock_not_editable`, `restock_not_arrivable`, `restock_arrived_lines_only`, `restock_line_removed`, `restock_arrived_supplier_locked`, `restock_count_incomplete`, `restock_over_count`, `restock_broken_over_received`, `restock_line_no_place`, `restock_placement_mismatch`, `restock_placement_duplicate`, `restock_product_twice`, `restock_product_not_owned`, `restock_account_required`, `restock_store_without_supplier`, `restock_store_not_the_suppliers`, `restock_expiry_invalid`, `restock_note_empty`, `restock_no_label_photo`, `restock_reference_in_use`, `account_not_active` |
| restock tags | RestockTag*, the restock's tag add / remove | `restock_tag_not_found`, `restock_tag_name_empty`, `restock_tag_not_system`, `restock_tag_name_taken`, `restock_tag_app_owned` |
| received-count corrections (a restock's or a transfer's) | RestockReceivedCountCorrect, WarehouseTransferReceivedCountCorrect | `count_reason_missing`, `count_line_twice`, `count_line_unknown`, `count_no_change`, `count_below_broken`, `count_over_line`, `count_not_accepted`, `count_stale`, `count_over_batch`, `count_over_rack`; a created batch's also `created_batch_correction_claims` |
| warehouse transfers | WarehouseTransfer* (create, update, process, ship, arrive, accept, cancel, mark lost, label photo) | `transfer_not_found`, `transfer_short`, `transfer_wrong_status`, `transfer_to_itself`, `transfer_product_twice`, `transfer_product_not_owned`, `transfer_account_required`, `transfer_count_every_line`, `transfer_count_invalid`, `transfer_no_label_photo` |
| custom shipments (a sample, a reship, a supplier's reshipping) | CustomShipment* (create, cancel, picked, handover, cost set, arrive, receive, mark lost, prices, resi, goods missing) | `custom_shipment_not_found`, `custom_shipment_restock_not_found`, `custom_shipment_key_used`, `custom_shipment_short`, `reship_short`, `custom_shipment_not_received`, `custom_shipment_account_needed`, `custom_shipment_warehouse_pays`, `custom_shipment_sample_shape`, `custom_shipment_reship_shape`, `custom_shipment_line_twice`, `custom_shipment_not_owned`, `custom_shipment_wrong_warehouse`, `custom_shipment_line_unknown`, `custom_shipment_two_suppliers`, `custom_shipment_wrong_status`, `custom_shipment_team_pays_not`, `not_a_requested_parcel_sample`, `custom_shipment_cost_needed`, `custom_shipment_cost_refused`, `missing_line_unknown`, `missing_line_twice`, `missing_rack`, `missing_reship_rack`, `missing_too_many`, `inbound_only`, `inbound_line_unknown`, `inbound_line_twice`, `inbound_count_missing`, `inbound_over_count`, `inbound_broken_over_received`, `inbound_no_rack` |
| custom shipment tags | CustomShipmentTag*, the parcel's tag add / remove | `custom_shipment_tag_not_found`, `custom_shipment_tag_name_empty`, `custom_shipment_tag_not_system`, `custom_shipment_tag_name_taken`, `custom_shipment_tag_app_owned` |
| restock resolutions (a problem restock settled) | RestockResolutionCreate | `resolution_key_used`, `resolution_parcel_not_found`, `resolution_not_a_problem`, `resolution_return_on_lost`, `resolution_parcel_taken`, `resolution_parcel_dead`, `restock_already_settled`, `resolution_shape_invalid`, `reshipping_not_owned`, `reshipping_line_twice`, `reshipping_supplier_invalid` |
| reads | WarehouseStockList, SupplierGoods | `stock_search_too_short`, `supplier_goods_group_unknown` |

**A refusal names its product — and its rack** (#527 phase E —
[a-move-is-all-or-nothing](../../business/inventory/placement_decision.md#a-move-is-all-or-nothing): *the error names the
product*; the decision's ⚠ *my spec* 1: a case whose sentence needs a name carries it beside its id). Fourteen cases are
made where only the product's (or the rack's) id is at hand — a ledger's short line, a take's count, a goods-missing
note — and a product's name is product_service's, so `RefusalNames`
([refusal_names.go](../../../backend/services/inventory_service/inventory_v1/refusal_names.go)) reads it AFTER the
refusal, outside its transaction, through the `ProductReader` seam the take and the transfers already ask, and encodes
the case again with the names in — the code, the message and every other field as they were (a detail is encoded when it
is added, as for the count's starter below).

```mermaid
sequenceDiagram
    participant C as the caller
    participant I as RefusalNames (inventory, inside the shared chain)
    participant H as the handler
    participant P as ProductReader.Facts (product_service, in process)
    participant D as placements (inventory's own table)
    C->>I: any inventory RPC
    I->>H: next
    H-->>I: a refusal whose case names a product or a rack by id
    I->>P: every product id the case names, one call, as the request's team
    P-->>I: their names
    I->>D: every rack id the case names, one by-id read in the request's warehouse
    D-->>I: their codes
    I-->>C: the same refusal, its case re-encoded with product_name and rack_code
```

| | |
| --- | --- |
| the cases | `product_name` on `not_on_the_rack`, `rack_short`, `never_stocked_here`, `not_enough_stock`, `count_takes_more_than_held`, `return_count_mismatch`, `order_found_not_taken`, `order_found_more_than_taken`, `missing_too_many` and each line of `transfer_short`, `custom_shipment_short` and `reship_short`; `rack_code` on `missing_line_twice`, `missing_rack` and `missing_too_many` |
| not named | the `*_not_owned` cases (another team's product is not the caller's to read), `order_transaction_refused` (the order screens name its lines, `takeRefusal.ts`), the cases naming a line id only |
| over HTTP | `RefusalNames`, a unary interceptor mounted beside `CountRefusalNames` in `register.go` for every inventory handler |
| in process | no interceptor — of these cases only `return_count_mismatch` reaches an in-process seam (selling's return accept, `OrderTransactionReturn` through `stock_picker.go`), and it reaches it unnamed |
| when it cannot be read | the reader failing, a product it does not find, rack 0 or a rack of another warehouse — that name stays empty and the screen says *the product* / *the rack*; the refusal is never turned into an Internal |
| cost | none on a call that succeeds; a refusal makes one `Facts` call, and a goods-missing refusal one by-id read of `placements` |
| pinned by | `TestRefusalNames_*` (8, over HTTP through `NewRegister`: a move and a sample, a failing reader, an adjust, a transfer, a sample and a reship, a goods-missing note, a return, a lost order's found) and `TestRefusalNameSlots` (every case's slot). Mutation-checked (the fill skipped, the wrong product's name, a failed read turned into an Internal) |

## Pub/Sub push receiver — `/event/<sub>/push`

`inventory_service` hears other services' events on **Pub/Sub PUSH** routes — plain HTTP, **not** Connect RPCs — mounted
in [register.go](../../../backend/services/inventory_service/register.go) as `/event/<subscription id>/push` and wrapped
by `event_source.NewMuxPushHandler` (which continues the publisher's trace and encodes the ACK/NACK contract). One
handler, [push_handler.go](../../../backend/services/inventory_service/push_handler.go), dispatches on the event
**variant**; a variant it does not handle is ACKed. The old catch-all `/events/inventory` skeleton is gone.

| subscription | topic | handler |
| --- | --- | --- |
| `inventory-tx-cancel` (`InventoryTxCancelSubscription`) | `inventory-tx-cancel` | [`InventoryTxCancel`](#inventorytxcancel--the-compensations-listener) — release the take under the event's key |
| `inventory-order-cancelled` (`InventoryOrderCancelledSubscription`) | `order-cancelled` | [`OrderCancelled`](#ordercancelled--a-cancelled-orders-stock-back) — release a cancelled order's take by its key |
| `inventory-order-moved` (`InventoryOrderMovedSubscription`) | `order-status-changed` | `OrderStatusChanged` ([ongoing_return_listener.go](../../../backend/services/inventory_service/inventory_v1/ongoing_return_listener.go)) — a move into `return` marks a return on the way in `inventory_ongoing_returns`, a move `return → lost` ends it; every other move is ACKed ([Ongoing stock](#ongoing-stock--assets-built-2026-12-22-backlog-517)) — and each folds Return Stock ([its fourteen fields](#return-stocks-fourteen-fields--created-accepted-missing-broken-cancel-built-2026-12-23-backlog-522)) |
| `inventory-order-return-accepted` (`InventoryOrderReturnAcceptedSubscription`) | `order-return-accepted` | `OrderReturnAccepted` (the same file) — the return warehouse's accept ends the return on the way |

Created by `go run ./tools/san pubsub ensure` ([docs/tools/san.md](../../tools/san.md)) with an `event_type` filter and a
**dead-letter policy**: a non-2xx is a NACK and Pub/Sub redelivers it, so a message that never succeeds must be parked,
not looped. (Push-endpoint authentication — OIDC/token — is a deployment concern, not handled in code.)

---

## Restock requests

A **two-sided** flow across two teams. A SELLING team restocks into a WAREHOUSE; the warehouse signs for the box and
counts it in, and *the accept is what receives the stock*. The design is
[restock.md](../../business/inventory/restock.md) and its decisions in
[restock_decision.md](../../business/inventory/restock_decision.md); the contract was **rewritten in place** to it
([the-restock-contract-changes-in-place](../../business/inventory/restock_decision.md#the-restock-contract-changes-in-place)).

> 🔄 **00024 (2026-10-15): the tables caught up with the contract.** Every field is stored, the status words are the
> contract's, a missing problem row is `missing`, the trail is `restock_logs` and the courier's charge is one column
> pair on the restock ([restocks-non-stock-parts-come-before-the-switch-over](../../business/inventory/restock_decision.md#restocks-non-stock-parts-come-before-the-switch-over)).
> 🔄 **Ledger stage 2 (2026-10-16): the accept writes the decided ledgers** through `inventory_mutations.PostRestock`, in
> its own transaction, and the restock records its `transaction_id`
> ([the-decided-ledgers-come-before-the-restock-accept](../../business/inventory/restock_decision.md#the-decided-ledgers-come-before-the-restock-accept)).
> ⚠ It still writes today's stock tables beside them, until stage 3 moves their readers
> ([ledgers.md](../../development_state/inventory/ledgers.md)). Create and update now refuse another team's product
> ([a-restock-carries-only-the-teams-own-products](../../business/inventory/restock_decision.md#a-restock-carries-only-the-teams-own-products)).

| RPC | Who | From → to | What it does |
| --- | --- | --- | --- |
| `RestockRequestCreate` | selling team | → ongoing | the restock and its lines in one transaction, and the first trail row; each product once (refused as InvalidArgument, and by a unique index); each product the team's own, asked of product_service before the transaction (another team's or an unknown one is InvalidArgument); each line's supplier and store asked of supplier_service before the transaction (a store names its supplier and belongs to it; an ARCHIVED supplier or store is FailedPrecondition `restock_supplier_archived` / `restock_store_archived`, nothing written — [a-supplier-and-its-store-can-be-archived](../../business/supplier/context_decision.md#a-supplier-and-its-store-can-be-archived), *work in flight*); the paying account must be one of the team's ACTIVE accounts, never `unknown` (any-active-account-pays), asked of financial_account before the transaction (FailedPrecondition naming it — see [the paying account](#the-paying-account--one-of-the-teams-active-accounts)); a resi or an Order ID another restock of the team holds, not cancelled, is AlreadyExists naming the holder — see [a reference in use](#a-reference-in-use--the-resi-and-the-order-id-held-by-one-restock-built-2026-11-16). Announces *Restock Created* after commit |
| `RestockReceiptHeldByOtherTeam` | selling team | — | whether ANOTHER team's restock, not cancelled, holds this resi — yes or no only; the form's warning, holding nothing — see [another team's resi](#a-resi-another-teams-restock-holds--a-warning-built-2026-12-09) |
| `CreatedBatchOpenLosses` | selling Owner, Root, Administrator | — | per product asked, the team's lost units in that warehouse no found has claimed back — what a created batch's *Terima* claims first; *Buat Batch*'s notice under a line ([the-selling-owner-creates-a-batch](../../business/inventory/batch_decision.md#the-selling-owner-creates-a-batch), point 7). One grouped read on `warehouse_stock_problems_open_idx`, the claim's own partial index; unlocked — the *Terima* re-reads under lock |
| `RestockRequestCreate` `kind: CREATE_BATCH` · `Update` · `Cancel` on a created batch | the selling Owner and up (Root, the Administrator) | → arrived; arrived → cancelled | a CREATED BATCH — no account, no parcel, the lines' typed unit price, at arrived by its creator; no money event and nothing on Analytic's Restock at create, edit or cancel; Arrive, MarkLost and a resolution refuse it — see [a created batch](#a-created-batch--a-restock-of-its-own-kind-backlog-560-phase-a-built-2026-12-29) |
| `RestockRequestList` / `Detail` | either side | — | rows where `team_id = team` **OR** `warehouse_id = team`; a third team reads **NotFound**. Every filter server-side; a lens narrows the two-sided scope, never replaces it. The list's scope and filters are ONE helper, `restockListScope` — see [the list's predicate](#restockrequestlist--one-predicate-the-courier-and-each-date-its-own-column-built-2026-11-16) |
| `RestockRequestUpdate` | selling team | ongoing / arrived | a full replace; every product the team's own, asked before the lock, as create. **Ongoing:** every field, the paying account required — a CHANGED account must be one of the team's active accounts, never `unknown` (asked before the lock, judged under it); an unchanged one is kept even if archived since; a resi or an Order ID another restock of the team holds is AlreadyExists, as create (the restock itself is never its own duplicate). **Arrived:** the lines only — count, total, note; new lines may name their supplier and store, a stored line keeps its own, none removed; any other field that differs is refused. A supplier or store is judged only when a line names it ANEW (a changed supplier, a newly named store): one archived since the restock was raised stays on its line, one named anew is `restock_supplier_archived` / `restock_store_archived` — and a store newly named under a supplier the line kept, archived since, is `restock_supplier_archived` (archiving a supplier hides its stores). Every edit is a trail row, status unchanged, with what it changed under it — each field before and after, see [what an edit changed](#what-an-edit-changed--the-trail-rows-changes-built-2026-11-16). An edit that moves money announces *Restock Updated* |
| `RestockRequestNoteAdd` / `RestockRequestNoteList` | either side | any status, unchanged | a restock's notes — a timeline, added to and never edited (`restock_notes`) — [below](#a-restocks-notes--a-timeline-added-to-and-never-edited-backlog-209-p1--built-2026-12-01-additive). `RestockRequestNoteSet` and `RestockRequestWarehouseNoteSet` are DELETED (backlog #218): their names stay reserved as empty tombstone messages |
| `RestockRequestArrive` | warehouse | ongoing / lost → arrived | Set Arrived: who and when, a trail row (*set arrived*); moves no stock. Locked FOR UPDATE, scoped to `warehouse_id` — the selling team and another warehouse read NotFound. A late lost box keeps its lost-by. Opens the arrived window of Update. Takes the courier's charge, its note and its slip, optional, under Accept's rules, and keeps them on the restock — no money moves; Terima's figure replaces it (built 2026-11-18, see [the charge noted at Tiba](#restockrequestarrive--the-couriers-charge-noted-at-tiba-built-2026-11-18)) |
| `RestockRequestAccept` | warehouse | ongoing / arrived → accepted | counts the box in — below |
| `RestockRequestMarkLost` | selling team | ongoing → lost | gives the parcel up: who and when, a trail row carrying the optional why; moves no money. Ongoing only — a box in the building is not lost. A lost restock is neither accepted nor cancelled; only signing for a late box brings it back |
| `RestockRequestCancel` | selling team | ongoing → cancelled | ongoing only, so a second cancel is refused — the money comes back once; whether it did is written on the trail row and announced in *Restock Cancelled* |
| `RestockRequestLabels` | warehouse | accepted | one label per placement the good units went to |
| `RestockRequestByIds` | warehouse (+ Root, Administrator) | any | Cetak Label's ONE read for every restock on a print (1–50 ids): each restock as the list reads it, and an accepted one's labels — see [several restocks by id](#restockrequestbyids--several-restocks-in-one-read-built-2026-11-16) |
| `RestockInboundStat` | warehouse | — | what is still coming: ongoing **and** arrived |
| `RestockCodPaidStat` | warehouse (+ Root, Administrator) | accepted | the courier's charge the warehouse paid on the restocks it accepted in a window — see [the COD it paid](#restockcodpaidstat--the-cod-the-warehouse-paid-built-2026-11-16) |
| `RestockSellingStat` | selling team (+ Root, Administrator) | any | the selling list's statistics: per status and in all — restocks, pieces ordered, different products, goods, freight, the courier's charge, the value — and per status × paying account, over the list's own predicate with the status cleared and the raising side only — see [the selling list's statistics](#restocksellingstat--the-selling-lists-statistics-built-2026-11-16) |
| `RestockRequestExport` | selling team (+ Root, Administrator) | any | the selling list AS A FILE — a server stream: the list's own predicate and filter (the tab and the courier included), the raising side only, every page in the list's order, the screen's columns, ending in an expiring link to a private `TABLE_EXPORT`; not a read (the monitor is refused) — see [the selling list as a file](#restockrequestexport--the-selling-list-as-a-file-built-2026-11-16) |
| `RestockReceiptPhoto` | warehouse (+ Root, Administrator) | any | a signed link to the seller's label photo — below |
| `RestockDoorPhotos` | either side (+ Root, Administrator) | any | signed links to the photos the warehouse kept at Terima — the courier's slip and each line's broken units — see [the door's photos](#restockdoorphotos--either-side-opens-the-doors-photos-built-2026-11-16) |
| `RestockResolutionCreate` / `RestockRequestSettle` | selling team (`selling:all`) | lost, or accepted with a problem tag, or settled — unchanged | a resolution row (refund / return / reshipping) and *Tandai Selesai* — see [restock resolutions](#restock-resolutions-and-the-inbound-parcel-backlog-101-p1--backend-built-2026-11-20) (backlog #101) |

### Lifecycle

```mermaid
stateDiagram-v2
    [*] --> ongoing: Create — selling team
    ongoing --> ongoing: Update — anything
    ongoing --> arrived: Arrive — warehouse signs for the box
    ongoing --> accepted: Accept — warehouse
    arrived --> arrived: Update — the lines only, a new line may name its supplier
    arrived --> accepted: Accept — warehouse
    ongoing --> lost: MarkLost — selling team
    lost --> arrived: Arrive — a late box
    ongoing --> cancelled: Cancel — selling team
    accepted --> [*]
    cancelled --> [*]
```

Every move takes the restock row `FOR UPDATE` first and checks the status under it, so an accept and a cancel at the
same second queue on one lock and the second sees what the first did
([accept-locks-the-restock](../../business/inventory/restock_decision.md#accept-locks-the-restock)).

### RestockRequestList — one predicate, the courier, and each date its own column (built 2026-11-16)

**One predicate.** The list's scope and every filter are written once, in `restockListScope(db, team, filter)`
(`inventory_v1/restock_list_scope.go`): a query on `restocks` with every condition applied and nothing selected,
ordered or paged. `RestockRequestList` counts and pages it; the list's statistics and its export are to read the same
set through it (as `scopedOrders` serves `OrderList` / `OrderStat` / `OrderExport`), so the screen, its cards and its
file cannot disagree. A caller that must ignore one filter (a census across the status tabs) clears that field on a
copy of the filter — never a second predicate. Proven behaviour-identical by
`TestRestockListScope_ReadsWhatTheInlineListRead`: the inline query as it was, kept verbatim in the test, against the
handler — 4 callers (two selling teams, two warehouses) × 57 filters, paged by 4: the same ids, order and total.

```mermaid
flowchart LR
    F["RestockRequestListFilter"] --> S["restockListScope(db, team, filter)"]
    S --> L["RestockRequestList — COUNT, then the page by id DESC"]
    S --> T["RestockSellingStat — status cleared, team_id = team"]
    S --> E["RestockRequestExport — the tab kept, team_id = team, every page"]
```

| filter | condition, ANDed inside `(team_id = team OR warehouse_id = team)` |
| --- | --- |
| `status` | `status = ?` |
| `product_id` | `EXISTS` a line with the product |
| `warehouse_id` / `requesting_team_id` | `warehouse_id = ?` / `team_id = ?` |
| `created_by_user_id` / `accepted_by_user_id` | the actor columns, `= ?` |
| `shipment_id` (field 11) | `shipment_id = ?` — the courier ([the-restock-list-exports-and-filters-by-courier](../../technical/frontend/restock_decision.md#the-restock-list-exports-and-filters-by-courier)); 0 = any courier, and a restock naming none (0) is read only then — no pick asks for "no courier" |
| `date_field` + `from_unix` / `to_unix` | the chosen date's OWN column, `IS NOT NULL` and inside the bounds (either may be 0 = open): CREATED / UNSPECIFIED `created_at`, ACCEPTED `accepted_at`, CANCELLED `cancelled_at`, **ARRIVED `arrived_at`, LOST `lost_at`** |
| `q` | free text — `#id` alone, else the resi, the Order ID, a line's code or name (and a bare number's id) |

⚠ **Fixed 2026-11-16:** ARRIVED and LOST fell through to `created_at`, so *Tiba · last week* listed what was RAISED
last week and kept rows that had never arrived. Each now reads its own column and a row without it is excluded, as the
proto always said (`TestRestockRequestList_EachDateFieldReadsItsOwnDate`, one row in / one out / one without per field).

**Performance** — `TestPerf_RestockRequestList` (50 000 restocks, 5 selling teams × 10 000, 3 warehouses, seven
couriers): 4 statements in every case. The courier adds a heap filter after the scope's bitmap (`restocks_team_idx` /
`restocks_warehouse_idx`): the COUNT executes in 3.8 ms against 3.5 ms unfiltered; medians 7.5–14.8 ms wall for every
case (taken under a parallel e2e run's CPU load — the unfiltered page measured 8.1 ms in the same run). A pure index probe
(`(team_id, shipment_id)` + `(warehouse_id, shipment_id)`, throwaway) took the courier COUNT 3.1 → 1.2 ms and a deep
page 4.5 → 1.4 ms — **not added**: the read is far under every audit threshold, and the order list's same filter
(≈6 ms over 50 000 orders) carries none. No migration, no audit file.

### RestockRequestList — each accepted row's missing and broken counts (built 2026-11-19, backlog #89)

Both lists draw *kurang N · rusak N* on an accepted row from each line's `problems`, by kind and count
([the-restock-tags-prototype-is-accepted](../../technical/frontend/restock_decision.md#the-restock-tags-prototype-is-accepted),
[a-restock-problem-is-a-system-tag](../../business/inventory/restock_decision.md#a-restock-problem-is-a-system-tag)). The
list preloads the lines only (#154 — no problem rows, no placements), so until this no row ever showed a count while the
stories, whose stub carried the rows whole, passed. `withRestockProblemCounts` (`restock_request_list.go`) fills them
with ONE grouped statement per page, after the page and its tags:

```mermaid
flowchart LR
    P["the page's restocks"] --> A{"any accepted?"}
    A -->|"no"| N["nothing asked"]
    A -->|"yes"| Q["SELECT restock_id, product_id, problem_type, SUM(count) FROM restock_problem_items WHERE restock_id IN (accepted ids) GROUP BY the three"]
    Q --> L["each count onto the line with that restock AND product - type and count only"]
```

| | |
| --- | --- |
| what a row carries | per line and kind, the units — `RestockProblemItem.type` + `count` only: no `price_unit` / `total` (a list row is read by both sides, [a-warehouse-sees-no-seller-money](../../business/order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money)), no `note`, no `photo_file`, no placements — the detail reads them whole |
| which rows | accepted restocks only (the accept is the only write of problem rows). Since backlog #479 a row also carries each line's `missing_by_correction` — see the section below |
| keyed by | restock AND product (a product appears once per restock): one restock's rows never land on another's line of the same product |
| the stub | `.storybook/restockStub.ts` gives a list row the same shape (counts, accepted rows only, no placements) and a `RestockRequestByIds` row no door rows at all, as `restock_request_by_ids.go` builds it |
| pinned by | `TestRestockRequestList_EveryAcceptedRowCarriesItsMissingAndBroken`: an accepted restock 3 missing + 2 broken on one line reads exactly that on both sides; a clean one and an ongoing one read none; another selling team's restock into the same warehouse is never on the seller's list and reads only its own on the warehouse's; no money, note or photo on a row; the list's counts = the detail's. Mutation-checked (no fill; keyed by product alone; a price on a row) |

**Performance** — `TestPerf_RestockRequestListProblemCounts` (50 000 restocks, 4 in 5 accepted, 150 000 lines, 100 000
trail rows, 20 834 problem rows). Old and new on ONE seed in one process (old/new, then new/old, 14 runs each): 5 → 6
statements in every case; median wall selling 20 4.98 → 5.20 ms, selling 200 10.04 → 12.76 ms, page 100 of 20
7.58 → 7.53 ms, the Accepted tab 5.84 → 6.01 ms, a warehouse's 20 5.34 → 6.08 ms, its 200 10.25 → 13.43 ms. A page of 20
is an index scan on `restock_problem_items_one_per_kind` (restock_id, product_id, problem_type), 0.04 ms executed; a page
of 200 the planner reads as a seq scan of the 20 834-row table (1.9 ms) — the key already serves, so **no index added**.
No migration, no audit file.

### RestockRequestList — a corrected line's units under the row's *kurang* (built 2026-12-19, backlog #479)

A row's *N kurang* adds each line's door MISSING count and its `missing_by_correction` (`features/restock/summary.ts`
`missingQuantity` / `shortfall`) — the units a Koreksi Jumlah Terima took out since the accept go under the restock's
existing *Kurang* word, marked (koreksi)
([a-wrong-stock-in-is-a-received-count-correction](../../business/inventory/adjustment_decision.md#a-wrong-stock-in-is-a-received-count-correction);
[restock.md given 86](../../acceptances/inventory/restock.md#correct-from-the-list), *missing items shown on its row*).
Until this only `RestockRequestDetail` filled the field, so a restock corrected 10 → 8 from the list's ⋯ read no
missing on its row while its page read 2. `withRestockCorrectionCounts` (`restock_request_list.go`) fills it with ONE
grouped statement per page, after the door's counts:

```mermaid
flowchart LR
    P["the page's restocks"] --> A{"any accepted?"}
    A -->|"no"| N["nothing asked"]
    A -->|"yes"| Q["SELECT restock_item_id, SUM(units_out) FROM restock_count_corrections WHERE restock_id IN (accepted ids) GROUP BY restock_item_id"]
    Q --> L["each net onto the line with that id - units only"]
```

| | |
| --- | --- |
| what a row carries | per line, the NET units out (`missing_by_correction`; negative when more went back in) — no `missing_by_correction_total` (a list row is read by both sides, [a-warehouse-sees-no-seller-money](../../business/order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money)), no `corrected_from`, no `count_corrections`, no `correction_facts` — the detail's |
| which rows | accepted restocks only (a correction is refused on any other status) |
| keyed by | the line's id (`restock_item_id`): one restock's corrections never land on another's line of the same product |
| the stub | `.storybook/restockStub.ts` gives an accepted list row the same net units, and a `RestockRequestByIds` row none, as `restock_request_by_ids.go` builds it; *Pages/Warehouse/Inventories/Restock/List/Received Count — Corrected from the list* reads the row's *1 missing* turn *3 missing* after Teh 20 → 18 |
| pinned by | `TestRestockRequestList_ACorrectedRowCountsTheUnitsUnderKurang`: given 86's 10 → 8 reads 2 on the line and the row's kurang 2 + the door's 1 on both sides; a second correction nets per line (8 → 9 gives one back, 4 → 5 reads −1); an uncorrected accepted restock of the same products and an ongoing one read 0; no money, corrected_from, history or facts on a row; the list's units = the detail's. Mutation-checked (no fill; one row's units not the net; money on a row; keyed by product) |

**Performance** — `TestPerf_RestockRequestListCorrectionCounts` (perfProblemBook's 50 000 restocks plus 5 336 correction
rows: the first line of one accepted restock in ten per team, every third corrected twice). Without and with the fill on
ONE seed in one process (without/with, then with/without, 7 runs each): 7 → 8 statements; median wall selling 20
5.25 → 5.17 ms, selling 200 10.69 → 11.10 ms, page 100 of 20 7.13 → 7.59 ms, the Accepted tab 5.65 → 6.55 ms, a
warehouse's 20 8.43 → 8.18 ms, its 200 13.53 → 14.13 ms. The statement is a bitmap scan on
`restock_count_corrections_restock_idx` (restock_id, id), 0.04 ms executed on a page of 20 and 0.49 ms on 200 — the
index already serves, so **no index added**. No migration, no audit file.

### RestockReceiptPhoto — the warehouse opens the label photo

The restock's own warehouse opens the selling team's label photo (`receipt_file`) to match the box at its door
([the-restocks-warehouse-opens-its-label-photo](../../business/inventory/restock_decision.md#the-restocks-warehouse-opens-its-label-photo)). Policy: Root, Administrator,
Warehouse Owner / Admin / Staff; `team_id` is the scope; `NO_SIDE_EFFECTS` (the monitor and an agent may call it).

```mermaid
sequenceDiagram
    participant W as warehouse screen
    participant I as inventory RestockReceiptPhoto
    participant D as document_service LabelURL, in-process
    W->>I: team_id = the warehouse, request_id
    I->>I: restocks WHERE id AND warehouse_id = team_id
    alt another warehouse or no such restock
        I-->>W: NotFound
    else receipt_file empty
        I-->>W: FailedPrecondition - this restock has no label photo
    else
        I->>D: owner = the restock's selling team, receipt_file
        D-->>I: signed url and expiry, or NotFound
        I-->>W: url, expires_at_unix - NotFound from D reads as no label photo
    end
```

The owner handed to document_service is inventory's finding (the restock's `team_id`), never the browser's; the seam
signs only an active `order_receipt` (the type the restock form's ReceiptUpload stores) of that owner. No
`document_shares` row is written — GetDownloadUrl under the warehouse stays NotFound. A document_service failure other
than NotFound is the call's error. The seam is inventory's `ReceiptPhotoLinker`, wired by
`cmd/app_development/restock_photo_linker.go`; nil answers Unimplemented. The selling team keeps opening its own
upload with GetDownloadUrl. Root and the Administrator name the warehouse as `team_id`, as `RestockRequestLabels`.
Code `inventory_v1/restock_receipt_photo.go`; audit
[RestockReceiptPhoto.md](../../../audits/services/inventory_service/performances/RestockReceiptPhoto.md) (1 PK lookup).

### RestockDoorPhotos — either side opens the door's photos (built 2026-11-16)

At Terima the receiving warehouse may photograph a line's broken units
([a-broken-product-carries-a-photo](../../technical/frontend/restock_decision.md#a-broken-product-carries-a-photo) —
optional, one per line) and the courier's slip for the charge it paid
([the-courier-slip-has-an-optional-photo](../../technical/frontend/restock_decision.md#the-courier-slip-has-an-optional-photo)
— optional, one per restock). The accept page uploads each the moment it is picked, under the warehouse, the label
photo's way (ReceiptUpload: RequestUpload → PUT → ConfirmUpload, an `order_receipt`, 15 MB); the accept sends only the
document ids — `lines[].broken_photo_file`, `warehouse_additional_cost_file` — and keeps them in its own transaction:

| Kept on | Column (`00052`) | When |
| --- | --- | --- |
| the line's BROKEN problem row | `restock_problem_items.photo_file` | the line has broken units; a line with none writes no broken row, so its photo is kept nowhere. A CHECK refuses a photo on a missing row |
| the restock, beside the charge | `restocks.warehouse_additional_cost_file` | the charge is above 0; with no charge the slip is dropped (Restock Detail reads it as `warehouse_additional_cost_file`, the problem row as `photo_file`) |

Both detail pages read them back
([the-detail-pages-show-the-broken-photo](../../technical/frontend/restock_decision.md#the-detail-pages-show-the-broken-photo),
[the-detail-pages-show-the-slip-and-the-broken-rack](../../technical/frontend/restock_decision.md#the-detail-pages-show-the-slip-and-the-broken-rack))
— so both sides may call it: Root, Administrator, Selling Owner / Admin / CS, Warehouse Owner / Admin / Staff;
`team_id` is the scope; `NO_SIDE_EFFECTS`. A page calls it only when the restock it read names a photo.

```mermaid
sequenceDiagram
    participant P as a detail page
    participant I as inventory RestockDoorPhotos
    participant D as document_service LabelURL, in-process
    P->>I: team_id = either side, request_id
    I->>I: restocks WHERE id AND (team_id = team OR warehouse_id = team)
    alt a third team or no such restock
        I-->>P: NotFound
    else
        I->>I: restock_problem_items WHERE restock_id AND broken AND photo_file set, by product
        loop the slip, then each photographed line
            I->>D: owner = the restock's WAREHOUSE, document id
            D-->>I: signed url and expiry, or NotFound
        end
        I-->>P: courier_slip_url, broken[product_id, url], expires_at_unix - the soonest
    end
```

The owner handed to document_service is inventory's finding — the restock's **warehouse**, who uploaded both — never
the browser's, so a document id another team uploaded opens nothing, whoever stored it. A photo document_service no
longer holds (NotFound) is left out of the answer and logged, as a gone label photo reads as none; any other
document_service failure is the call's error. No `document_shares` row is written. The seam is the label photo's
`ReceiptPhotoLinker` (nil answers Unimplemented). Code `inventory_v1/restock_door_photos.go`; tests
`restock_door_photos_test.go` (stored with the accept, optional, a slip without a charge dropped, the missing row's CHECK,
both sides read, a third team refused, only the warehouse's own upload opens, a gone file left out), a race audit
(`restock_door_photos_race_test.go`, `raceaudit`: of eight accepts racing on one restock, the one that wins keeps its own
photos) and a perf probe (`restock_door_photos_perf_test.go`, `perfaudit`: 2 index reads — `restocks` by primary key, the
problem rows by `(restock_id, product_id, problem_type)` — about 1–2 ms with 20 photographed lines over 20,000 restocks).
The accept's lock order is unchanged: the photos are two more columns on rows it already writes under the restock's
`FOR UPDATE`.

### The accept transaction

Per line the warehouse types **what is in the box** and **how many of those are broken**; good and missing are worked
out ([any-warehouse-member-counts-what-arrived](../../business/inventory/restock_decision.md#any-warehouse-member-counts-what-arrived)).

```mermaid
sequenceDiagram
    participant W as Warehouse member
    participant H as RestockRequestAccept
    participant DB as Postgres - one tx

    W->>H: lines [item, received, broken, notes, placements], courier charge + note
    H->>H: the courier's charge as typed - its note optional
    H->>DB: SELECT restock WHERE id AND warehouse_id FOR UPDATE
    alt not this warehouse's
        H-->>W: NotFound
    else not ongoing or arrived
        H-->>W: FailedPrecondition
    else a line missing, doubled, over its count, broken above received, or misplaced
        H-->>W: InvalidArgument — refused, never interpreted
    else the count is complete
        loop every line
            H->>DB: received_count = what was in the box, broken included
            H->>DB: restock_problem_items by restock and product — broken as typed, missing = count − received, at the landed unit price
        end
        H->>DB: PostRestock - a restock transaction, a batch per line with good units at the decided landed price, rack rows, items
        H->>DB: status accepted, accepted_by, accepted_at, transaction_id, the courier's charge and its note on the restock
        H->>DB: trail row, from ongoing or arrived to accepted, COMMIT
        H-->>W: the restock, accepted
    end
```

| Rule | Decision |
| --- | --- |
| received above the line's count is refused — the selling team adds the extra by an edit first | [accept-refuses-more-than-the-line-says](../../business/inventory/restock_decision.md#accept-refuses-more-than-the-line-says) |
| the short units are a MISSING row, worked out, never typed | [a-short-unit-at-the-door-is-missing](../../business/inventory/restock_decision.md#a-short-unit-at-the-door-is-missing) |
| the good units go onto placements of this warehouse, exactly received − broken; there is no unplaced choice | [there-is-no-unplaced-pile](../../business/inventory/restock_decision.md#there-is-no-unplaced-pile) |
| a problem row's worth is the landed unit price over every unit ordered, filled at accept and stored | [the-problem-price-is-filled-by-the-system](../../business/inventory/restock_decision.md#the-problem-price-is-filled-by-the-system), [all-qty-is-every-unit-ordered](../../business/inventory/restock_decision.md#all-qty-is-every-unit-ordered) |
| one batch per line with good units; the batch's price = line total ÷ line count + (shipping + courier charge) ÷ every unit ordered | [one-batch-per-line](../../business/inventory/restock_decision.md#one-batch-per-line), [unit-price-is-line-price-plus-costs-per-unit](../../business/inventory/restock_decision.md#unit-price-is-line-price-plus-costs-per-unit) |
| one courier's charge, its note optional ([the-couriers-charge-note-is-optional](../../business/balance/context_decision.md#the-couriers-charge-note-is-optional), #146); outside the restock's total, inside the unit price; saved on the restock, and *Restock Accepted* carries it — liability posts the debt from the event | [the-courier-is-paid-once-per-restock](../../business/inventory/restock_decision.md#the-courier-is-paid-once-per-restock), [balance-posts-the-couriers-debt-from-the-event](../../business/inventory/restock_decision.md#balance-posts-the-couriers-debt-from-the-event) |
| a problem row's note is optional — an empty one stays empty | [a-broken-reason-is-optional](../../business/inventory/restock_decision.md#a-broken-reason-is-optional) |
| a line's broken units' photo (a document id) is kept on its broken row; the courier's slip beside the charge, only with a charge above 0 — both optional (built 2026-11-16) | [a-broken-product-carries-a-photo](../../technical/frontend/restock_decision.md#a-broken-product-carries-a-photo), [the-courier-slip-has-an-optional-photo](../../technical/frontend/restock_decision.md#the-courier-slip-has-an-optional-photo) |

✅ *(2026-10-16)* **The courier's debt left the accept**: `PostRestockOutlay` is gone, *Restock Accepted* carries the charge, its note and
the accepting person, and liability posts the debt from `/event/liability-restock-accepted/push`.
✅ *(2026-10-16)* **The unit cost is the decided one**: the line's `total ÷ count`, plus the costs over every unit
ORDERED, and a broken or missing row carries that same landed price
([all-qty-is-every-unit-ordered](../../business/inventory/restock_decision.md#all-qty-is-every-unit-ordered)).

✅ *(2026-10-17)* **The accept writes only the ledgers**: one `restock` transaction (`inventory_mutations.PostRestock`), a
batch per line with good units at the landed price, its rack rows. The old `stock_*` writes are gone, and the line's
placements are read back from the accept's rack rows.

✅ *(2026-10-17)* **The tables carry the owner's names and the money is `double`** (`00030`): `restocks`,
`restock_items`, `restock_problem_items` — the problem rows keyed by restock and product — and every money field on
the wire and in the tables a double, as the ledgers hold it
([money-is-double-in-the-api-too](../../technical/stock/design_decision.md#money-is-double-in-the-api-too)).
`restocks.subtotal` / `total` and a line's `price_unit` are stored, written by every create and edit.

### A created batch — a restock of its own kind (backlog #560 phase A, built 2026-12-29)

[the-selling-owner-creates-a-batch](../../business/inventory/batch_decision.md#the-selling-owner-creates-a-batch): the
selling team's Owner and up create a batch — `restocks.kind = 'create_batch'` (`00076`) — that names no paying account,
has no parcel and moves no money; the warehouse receives it at Terima as any restock (phase B: its Terima, the claim of
an open loss, the `create_batch` ledger kind). Code: `inventory_v1/restock_create_batch.go`.

| act | a created batch |
| --- | --- |
| who | `mayCreateBatch`: `san_auth.GetCallerRole == ROLE_SELLING_OWNER`, or `san_auth.IsOverride` (Root / the Administrator in by the root-team bypass). The policy still admits the selling Admin and CS for a RESTOCK; on a created batch they, a warehouse role and an unscoped call get **PermissionDenied** `create_batch_owner_only` — at create, edit and cancel |
| create | `kind: CREATE_BATCH`; proto rules: `finance_account_id` 0 (a restock's > 0 — `account_follows_the_kind`, InvalidArgument as before), and no resi, label photo, courier, shipping or Order ID; each line's `price_unit` stored as typed and `total = price_unit × count` (`restockKindItemModels`, `restockTotals`); status **arrived**, `arrived_at = created_at`, `arrived_by = created_by`; trail row `''` → arrived, *created*; the note and the warehouse link as a restock's; NO account asked, NO *Restock Created*, NO restock facts or marks |
| edit | `RestockRequestUpdate`'s arrived path (lines only; a parcel field sent is `restock_arrived_lines_only`), each line at its typed unit price (`createdBatchEdit`); NO facts, NO *Restock Updated*. Past arrived: **FailedPrecondition** `created_batch_not_open` |
| cancel | while **arrived** (a restock cancels only while ongoing); trail row *cancelled* with no money word, `money_returned` ignored; NO facts, NO *Restock Cancelled*. Past arrived: `created_batch_not_open` |
| refused | `RestockRequestArrive`, `RestockRequestMarkLost`, `RestockResolutionCreate` and `CustomShipmentCreate`'s `resolution` (a return row): **FailedPrecondition** `restock_is_created_batch`. `RestockRequestSettle` and a plain reship are unchanged |
| reads | `RestockRequest.kind` on every read (one mapper, `restockRequestToProto`); the lists, tabs, labels, export and `RestockInboundStat` take it as a row. `RestockSellingStat` (⚠ the spec's reading): it adds to its pile's count and pieces, never to goods, shipping, charge, value or the per-account rows — a count-only branch over the same materialized scope |

```mermaid
sequenceDiagram
  participant O as selling Owner (or Root)
  participant I as inventory_service
  participant DB as Postgres
  participant F as financial_account
  O->>I: RestockRequestCreate(kind CREATE_BATCH, lines with price_unit)
  Note over I: interceptor — policy, then the proto rules (no account, no parcel)
  I->>I: mayCreateBatch — Owner, or an override, else PermissionDenied
  I->>I: products once, own products, live suppliers and stores — as a restock
  I->>DB: one transaction — restocks row kind create_batch at arrived, lines, trail row to arrived, note, warehouse link
  Note over I,DB: no restock facts, no metric marks
  Note over I,F: no Restock Created — nothing is posted
  I-->>O: RestockRequest kind CREATE_BATCH, status ARRIVED
```

### A created batch's Terima — claim first, then mint (backlog #560 phase B, built 2026-12-29)

[the-selling-owner-creates-a-batch](../../business/inventory/batch_decision.md#the-selling-owner-creates-a-batch) points
1, 2 and 7, and [a-surplus-claims-the-oldest-loss-first](../../business/inventory/opname_decision.md#a-surplus-claims-the-oldest-loss-first):
`RestockRequestAccept` receives a created batch as [the accept transaction](#the-accept-transaction) receives a restock —
the count, broken and missing, every good unit on a rack, the expiry, the status, the trail — except:

| | a created batch's Terima |
| --- | --- |
| the courier | none: a charge above 0 is **InvalidArgument** `created_batch_no_courier`, refused under the restock's lock before anything is written (00076's CHECK would otherwise answer Internal); a note is kept as typed, a slip dropped as with no charge |
| the price | each line lands at its stored `price_unit` exactly — no freight, never `total ÷ count` back (0,1 × 3 ÷ 3 is not 0,1 in floating point); the broken and missing rows carry it too |
| the ledgers | `inventory_mutations.PostCreatedBatch`: ONE `create_batch` transaction. Per line, its good units FIRST claim the owning team's open `lost` rows of the product in this warehouse, oldest first (`created_at, id`), each back into its own batch at its own price — the count's own claim (`openLosses` → `claimOldest` → `addClaims` → `writeClaims`, shared with `PostCountFinalize` and through it `PostFoundApproval`) — and only the units left over mint the line's batch at the typed price, with its supplier, store and expiry. Batch and rack rows say `create_batch` (claims and mint alike), so the daily change rows do too; every good unit, claimed or minted, goes on the racks the accept named; one item per product holds the claimed + minted value |
| the debt | the claimed value is given back to the owning team — `postCountDebts` → `PostStockDamage(…, StockDamageFound)`, keyed by the `create_batch` transaction, in the transaction (a found's own posting) |
| Analytic's Restock | nothing: no `NoteDoor`, no `NoteMetricTransactions`, no `NoteRestockFacts` |
| events | NO *Restock Accepted* — supplier_service would fold it into what was BOUGHT from the supplier, and balance would post a courier's charge it has none of |
| locks | the restock row → the open losses → the claimed batches (id order) → the racks → liability — [lock-order.md](../../../audits/services/inventory_service/concurrency/lock-order.md#a-created-batchs-terima-claims-before-it-mints-2026-12-29) |

```mermaid
sequenceDiagram
  participant W as warehouse staff
  participant I as RestockRequestAccept
  participant M as PostCreatedBatch
  participant DB as Postgres - one tx
  participant L as liability
  W->>I: lines [item, received, broken, racks, expiry], no courier charge
  I->>DB: SELECT restock FOR UPDATE - kind create_batch, arrived
  alt a courier charge above 0
    I-->>W: InvalidArgument created_batch_no_courier, nothing written
  else the count is complete
    I->>DB: received counts, broken and missing rows at the stored price_unit, problem tags
    Note over I,DB: no door rows, no accepted marks, no COD facts
    I->>M: the lines - good units, typed price, supplier, store, expiry, racks
    M->>DB: open lost rows of the team's products here FOR UPDATE, oldest first
    M->>DB: their batches FOR UPDATE, one statement in id order
    M->>DB: ONE create_batch transaction
    M->>DB: claims back into each loss's batch at its price, then the rest minted at the typed price
    M->>DB: rack rows - every good unit on the racks named, create_batch
    M->>DB: claim rows, claimed counts raised, items
    M-->>I: the transaction, the claimed value, the minted value
    I->>L: PostStockDamage StockDamageFound - the claimed value, keyed by the transaction
    I->>DB: status accepted, transaction_id, trail row, COMMIT
    Note over I: no RestockAccepted
    I-->>W: the created batch, accepted
  end
```

### A created batch after its Terima — its correction and the reads (backlog #560 phase B2, built 2026-12-29)

[the-selling-owner-creates-a-batch](../../business/inventory/batch_decision.md#the-selling-owner-creates-a-batch), point 2 —
its own kind everywhere a read is keyed on the ledger kind.

| | a created batch |
| --- | --- |
| Koreksi Jumlah Terima | `RestockReceivedCountCorrect` runs as a restock line's correction, except: batch and rack rows (and so the daily change rows) say `create_batch_correction`; a line with no batch mints at the typed `price_unit` exactly; NO door row (Analytic's Restock never counted it); NO `RestockReceivedCountCorrected` |
| refused | **FailedPrecondition** `created_batch_correction_claims` (product id + name; the sentence names *Sesuaikan Stok*) — a line that claimed any lost unit at its Terima (`inventory_mutations.ClaimedProducts`: `problem_claimed_transactions` of the Terima's transaction), or a RAISE while the owning team has an open `lost` row of that product here (`inventory_mutations.OpenLossProducts`: the claim's own `openLosses` read, unlocked). Read after the restock row's lock, before any batch; nothing written. A lower beside an open loss runs |
| batch origin | `batchOriginOf(create_batch)` = `BATCH_ORIGIN_CREATE_BATCH`, `delivery_id` = the restock (*Buat Batch #N*) — BatchList, BatchDetail, OwnerBatchList (batchQuery finds the restock by its transaction as a restock's). An old batch a claim returned units to keeps its origin |
| history | `kindOf(create_batch)` = `MOVEMENT_KIND_CREATE_BATCH` (new, 13); a `CREATE_BATCH` filter finds those rows alone, `RECEIVE` as a filter reaches them beside a restock's (the put-aways); the correction reads `ADJUST` with its KOREKSI JUMLAH TERIMA label (`countCorrectionTypes`, `correctionTypes`) |
| batch detail | Hilang / Terpakai read `create_batch_correction` as a correction (`count_corrections`) |
| daily moves | `STOCK_CHANGE_TYPE_CREATE_BATCH` / `_CREATE_BATCH_CORRECTION` |
| stock on its way | OwnerStockStat, OwnerStockByIds, DiscoverStockByIds, ProductStockSummary and Analytic's Ongoing Stock (`inventory_metric_ongoing.go`, which reads `restocks` itself) leave a created batch out (`kind = 'restock'`) — it becomes stock at its Terima |
| bought | Analytic's Restock, the owner's last restock, SupplierGoods' restocks and ProductSupplierGoods' deliveries leave it out — by `tx_type = 'restock'`, and ProductSupplierGoods' correction branches by `restocks.kind` |
| counted as any batch | Ready stock, the stock value, the supplier's sold totals and ready units (by the batch) |
| backfill readers | `AcceptedRestocks` (so `RestockAcceptedEventsOn`), `RestockCountCorrectionEventsOn` and `RestockCountCorrectionDays` leave it out |

```mermaid
sequenceDiagram
  participant W as warehouse Owner or Admin
  participant I as RestockReceivedCountCorrect
  participant DB as Postgres
  W->>I: lines - received count from, to, rack
  I->>DB: SELECT restock FOR UPDATE - accepted
  alt kind create_batch
    I->>DB: the Terima's claims by its transaction
    I->>DB: raised lines only - open lost rows of the product here
    alt a line claimed, or a raise meets an open loss
      I-->>W: FailedPrecondition - created_batch_correction_claims, Sesuaikan Stok
    end
  end
  I->>DB: adjustment transaction - rows create_batch_correction, mint at the typed price
  I->>DB: received counts, correction rows, no door row, COMMIT
  Note over I: no RestockReceivedCountCorrected
  I-->>W: the restock
```

---

## Order transactions — an order's take and its release, on the ledgers

`OrderTransactionService` (`order_transaction.proto`) — and since 2026-11-09 an accepted return's way back onto a shelf
([below](#an-order-comes-back--ordertransactionreturn)): the order service calls it while it creates an order, before the
order exists, so inventory knows the take only by the order form's key K
([every-release-goes-by-the-key](../../business/order/context_decision.md#every-release-goes-by-the-key)). ✅ *(2026-10-17)*
**Selling's order calls it** through the composition root's stock picker. ✅ *(2026-11-04, backlog #10 slice 3)* With the
order's own key K, passed through as sent, BEFORE the order row exists; the order stores the answered
`transaction_id`, which is what the pick page reads the take's racks by ([StockPickLocations](#stockpicklocations--the-pick-pages-racks-by-transaction)).

### OrderTransactionCreate

```mermaid
sequenceDiagram
    participant O as order service
    participant H as OrderTransactionCreate
    participant P as product_service
    participant DB as Postgres

    O->>H: team_id (the ORDERING team), K, warehouse, lines
    H->>DB: K in idempotency_order_check?
    alt claimed
        H-->>O: AlreadyExists - KEY_USED, never the earlier take
    end
    H->>P: ProductByIds - owner, private, reserve, markup
    Note over H: a borrowed line on a private product, an owner below its reserve, or an unknown product
    alt any line not allowed
        H-->>O: FailedPrecondition - NOT_ALLOWED, every such line
    end
    H->>DB: BEGIN
    H->>DB: per line, product order - lock the owner's batches by id, count
    alt any line short
        H-->>O: FailedPrecondition - NOT_ENOUGH_STOCK, every short line with wanted and available
    end
    H->>DB: one order transaction of the ordering team
    H->>DB: batches oldest first, every line, then racks holding the fewest first, every line
    H->>DB: one item per product
    H->>DB: claim K with the transaction - a same-second twin meets the unique index
    H->>DB: COMMIT
    H-->>O: transaction_id, per line owner, unit cost, cost with markup, markup, total
```

| Rule | Decision |
| --- | --- |
| K looked up first; a hit is refused, never answered | [a-used-key-is-refused-first](../../business/inventory/order_decision.md#a-used-key-is-refused-first) |
| the product read before any transaction; private and the reserve stop other teams only | [the-take-checks-the-product-first](../../business/inventory/order_decision.md#the-take-checks-the-product-first), [the-reserve-stops-other-teams-at-low-stock](../../business/product/context_decision.md#the-reserve-stops-other-teams-at-low-stock) |
| the reserve compares the owner's total stock, every warehouse, a plain read | [the-reserve-is-read-before-the-take](../../business/inventory/order_decision.md#the-reserve-is-read-before-the-take) |
| one error, one reason, every refused line — `InventoryServiceError`'s `order_transaction_refused` case (#527; it was the `OrderTransactionRefusal` detail) | [a-refusal-names-its-reason-and-every-line](../../business/inventory/order_decision.md#a-refusal-names-its-reason-and-every-line) |
| one transaction per order, of the ordering team; each item names its owner | [an-order-is-one-inventory-transaction](../../business/order/context_decision.md#an-order-is-one-inventory-transaction), [an-item-carries-its-owning-team](../../business/inventory/transaction_decision.md#an-item-carries-its-owning-team) |
| the markup is inventory's, on cost, for another team's product only | [inventory-computes-the-markup](../../business/order/context_decision.md#inventory-computes-the-markup) |
| K claimed in its own table, inside the take's transaction | [the-key-is-claimed-in-its-own-table](../../business/inventory/transaction_decision.md#the-key-is-claimed-in-its-own-table) |
| lines in product order, batches before racks — no deadlock between two orders | [batches-lock-before-shelves-by-id](../../business/inventory/context_decision.md#batches-lock-before-shelves-by-id) · `order_transaction_race_test.go` |

### OrderTransactionRelease

```mermaid
flowchart LR
  R["release K - the order's team"] --> L{"K claimed?"}
  L -->|"no"| C["claim K with none - a late take is refused"]
  L -->|"with none"| N["nothing"]
  L -->|"with a transaction"| T{"the team's?"}
  T -->|"no"| X["NotFound"]
  T -->|"yes"| B["RollbackTake - once, every log row flipped, is_rollback set"]
```

One path for an order cancelled and for a create that failed after its take — `releaseByKey`, which the RPC, the
[InventoryTxCancel listener](#inventorytxcancel--the-compensations-listener) and the
[OrderCancelled listener](#ordercancelled--a-cancelled-orders-stock-back) all run, team-checked
([the-cancel-event-names-the-team](../../business/order/context_decision.md#the-cancel-event-names-the-team)). Only a take
is rolled back ([a-rollback-only-undoes-a-take](../../business/inventory/transaction_decision.md#a-rollback-only-undoes-a-take)); the
rollback reverses the log rows, not the items
([a-rollback-reverses-its-log-rows](../../business/inventory/transaction_decision.md#a-rollback-reverses-its-log-rows)).
✅ *(2026-11-04)* A failed create calls it directly as its compensation, then publishes `InventoryTxCancel` as the
backup. *Order Cancel* no longer calls it (backlog #10 slice 4): it asks [`StockLockCheck`](#stocklockcheck--the-cancels-count-check)
first and inventory releases on [`OrderCancelled`](#ordercancelled--a-cancelled-orders-stock-back).

### A supplier's running sold totals — the last statement of every take and rollback (built 2026-11-28, backlog #116 P1)

[a-supplier-keeps-running-sold-totals](../../business/supplier/context_decision.md#a-supplier-keeps-running-sold-totals): `inventory_supplier_sold_totals`
(inventory `00066`, [database-schema.md](../../database-schema.md#a-suppliers-running-sold-totals-00066)) keeps, per
supplier × store × product × warehouse, the units its orders took, its standing orders counted at the key, once per order
at the store (`orders_store`) and once per order at the supplier (`orders_supplier`) — *dari N transaksi* counts an order
once at each grain — and its newest standing order's take time (*Pesanan terakhir*). No handler writes it:
`inventory_ledgers.StockTransaction` does (`inventory_ledgers/sold_totals.go`), so every writer of `order` batch rows
keeps it by construction, as every writer of batch rows keeps the change report. **Read since #132 (2026-11-28)** by
the sold figures (`SupplierGoods`), the Produk tab's sold half (`SupplierStoreProductGoods`) and the Terjual band
(`SupplierIDsByFigure`) — [§ A supplier's goods](#a-suppliers-goods--suppliergoods); the equality tests below keep the
order-row reads they replaced verbatim and hold production to them.

```mermaid
sequenceDiagram
    participant H as a take or a rollback
    participant L as inventory_ledgers.StockTransaction
    participant DB as Postgres

    H->>L: batches, racks, the log rows - each order row noted per order transaction and key, the key its batch's supplier, store, product and warehouse
    Note over L: a rollback's ReverseBatchLogs also notes the time of the take it flips
    L->>DB: the door report rows, then the change report rows
    L->>DB: ONE upsert of the totals rows, keys sorted - units, orders at the key, the store and the supplier, the last order raised to the take's time
    DB-->>L: each row's last order now
    alt a rolled-back take was a key's last order
        L->>DB: re-read those keys' newest STANDING order - a statement of its own, over rows the upsert already holds
    end
    L->>DB: COMMIT
```

| Writer of `order` batch rows | its rows | the totals |
| --- | --- | --- |
| `OrderTransactionCreate` → `PostOrder` (the take) | negative, every line, ONE warehouse | + units; +1 order on each key, on the first product of each (supplier, store, warehouse) and on the first (store, product) of each (supplier, warehouse); the last order raised (`GREATEST`) to the take's time |
| `releaseByKey` (`OrderTransactionRelease`, the `InventoryTxCancel` and `OrderCancelled` listeners) → `RollbackTake` | every row of the take flipped, once | the same with the sign flipped; where the upsert returns the reversed take's own time as a key's last order, that key's last order is re-read from the ledger exactly |

The other rollbacks and returns change no sold figure and leave the totals alone: `WarehouseTransferCancel` →
`RollbackTake` flips `transfer_out` rows; `CustomShipmentCancel` → `RollbackParcelSample` flips `sample` rows;
`OrderTransactionReturn` and a lost order's `FoundRequestApprove` mint new batches (`return` / `found` rows) — the old
reads never counted those against Terjual. A batch naming no supplier counts nowhere. A transaction whose order rows go
both ways in one stock transaction, or come back without a rollback naming its take, is refused (no writer does either;
a new one must say what it means for the figures first).

| Rule | Proof |
| --- | --- |
| the totals equal the old reads (kept verbatim) at every grain — supplier, store, warehouse, store × warehouse, store × product, the whole key — under every chip, through SupplierGoods, the Produk tab and the Terjual band | `supplier_sold_totals_test.go`: `TestSoldTotals_TheTotalsEqualTheOldQueries` (fixture: two stores, a FIFO draw across them, a borrowed line, a tie, cancels of the newest / an older / a multi-supplier take, a transfer sold from, a return) and `TestSoldTotals_ARandomSequenceEqualsTheOldQueries` (3 seeds × 90 steps of takes, cancels, returns, transfers accepted and cancelled, a clock that ties, crosses days and runs backwards) |
| the migration's backfill equals the writer | `TestSoldTotals_TheBackfillEqualsTheWriter` (the statement read from `00066` itself), and at the end of every random seed |
| a take draws in ONE warehouse (the counters rely on it) | `TestSoldTotals_ATakeDrawsFromItsOwnWarehouseOnly` |
| the totals are the last locks, keys in (supplier, store, product, warehouse) order; the re-read follows the upsert | `TestSoldTotals_TheTotalsAreTheLastLocksInKeyOrder` · [lock-order.md](../../../audits/services/inventory_service/concurrency/lock-order.md#the-suppliers-running-sold-totals-are-the-last-locks-2026-11-28) |
| takes and rollbacks of one key at once count each order once, lose none, never deadlock; a rollback committing while another waits on the key's row is seen by the waiter's re-read | `supplier_sold_totals_race_test.go` (`-tags raceaudit`) |

**Cost** (committed, one process, the writer switched off and on, 3 runs — `TestPerf_SoldTotals_TakeAndRollback_Committed`):
medians, after − before: a 1-line take +0.6 / +0.7 ms in two runs and −0.8 in the third (inside the noise), a 20-line take
+1.0 / +1.1 ms (one run +3.4); a cancel that removes its key's last order (the worst case — the re-read runs on every one)
+1.5 / +1.7 ms at 1 line (one run +3.2), +6.1–6.5 ms at 20 lines (twenty keys re-read). A re-read reads every order row
of its key, so a product with ~100 000 orders pays ≈ 0.25 s on that cancel (the probe's 227–277 ms, as the owner was
told); a cancel of an older order pays only the upsert.
The totals' updates are HOT (8 371 of 8 382); the batches' never were — the totals add no index to them.

### InventoryTxCancel — the compensation's listener

The order service's compensation of a create that failed after its take
([the-compensation-event-is-inventory-tx-cancel](../../business/order/context_decision.md#the-compensation-event-is-inventory-tx-cancel)):
the backup of its direct release ([the-release-is-direct-then-the-event](../../business/order/context_decision.md#the-release-is-direct-then-the-event)),
so it usually finds the take already released. `inventory_v1.Service.InventoryTxCancel`
([inventory_tx_cancel_listener.go](../../../backend/services/inventory_service/inventory_v1/inventory_tx_cancel_listener.go)).

```mermaid
sequenceDiagram
    participant PS as Pub/Sub
    participant H as /event/inventory-tx-cancel/push
    participant L as InventoryTxCancel listener
    participant DB as Postgres

    PS->>H: InventoryTxCancel - K, team, warehouse, actor, reason
    H->>L: the decoded variant
    L->>DB: releaseByKey(team, K, actor) - the RPC's own release
    alt taken by this team
        DB-->>L: rolled back, once
        L-->>PS: 200 ACK
    else already released, or K claimed with none
        DB-->>L: nothing to do
        L-->>PS: 200 ACK
    else K unseen
        DB-->>L: K claimed with none - a late take is refused
        L-->>PS: 200 ACK
    else another team's take
        DB-->>L: not this team's
        L-->>PS: 200 ACK - logged, nothing released
    else a stock count holds the take's rack
        DB-->>L: refused, the count named
        L-->>PS: 5xx NACK - redelivered until the count ends, then the dead-letter
    end
```

| | |
| --- | --- |
| idempotency | by the key — a released take is a no-op, so no `event_id` claim is needed; a redelivery and the direct release both find it released |
| another team | acknowledged and logged, never released ([the-cancel-event-names-the-team](../../business/order/context_decision.md#the-cancel-event-names-the-team)) |
| a count lock | an error, so the broker redelivers until the count ends ([a-cancel-still-meets-the-count-first](../../business/order/context_decision.md#a-cancel-still-meets-the-count-first)); after the retry limit the dead-letter holds it — `san pubsub redrive --topic inventory-tx-cancel` once the count is over |
| the actor | the variant's `actor_id` (who placed the failed order), never the envelope's identity |
| performance | 14 statements to roll back a take of 1 line or 20 (5.3 / 8.8 ms); 4 for an already-released take or an unseen key (≈1 ms) — `TestPerf_InventoryTxCancel` |
| races | `TestRace_TakeVsTxCancel`, `TestRace_TxCancelRedelivery` — [lock-order](../../../audits/services/inventory_service/concurrency/lock-order.md#order-takes-and-their-release-2026-11-04) |

### StockLockCheck — the cancel's count check

An **in-process read** (no RPC, no policy of its own — the cancel already passed its own), wired to selling through
`cmd/app_development/stock_picker.go`: `StockLockCheck(ctx, team, warehouse, K)` → the `*CountedError` of the count
holding a rack the take under K came from, or nil
([a-cancel-still-meets-the-count-first](../../business/order/context_decision.md#a-cancel-still-meets-the-count-first)).
It reads inventory's own tables only and locks nothing.

```mermaid
flowchart LR
  K["K, the order's team and warehouse"] --> T{"a take under K, this team's, this warehouse's, not rolled back?"}
  T -->|"no"| N["nil - nothing to hold back"]
  T -->|"yes"| R["its rack rows - product_placement_logs by transaction_id"]
  R --> C{"an open snapshot over one? - RefuseCounted"}
  C -->|"no"| N
  C -->|"yes"| E["the first in product, rack order - the count, who, when"]
```

| | |
| --- | --- |
| the words | the same `CountedError` the release refuses with (`RefuseCounted`), so the cancel's refusal and a refused release name the same count |
| who started it | named by display name before it is returned — selling puts these words in the seller's toast (`nameCountStarters`, see *Who started the count, by name* under the opname's lock) |
| a courtesy, not the lock | a count planned after it answered still stops the release on `OrderCancelled`, which errors and is redelivered (`TestRace_OrderCancelled_RacingACountStartWaitsForIt`) |
| performance | 3 statements, ≈1 ms at 1 line and 20 — `TestPerf_OrderCancelled`; index lookups on `idempotency_order_check`'s key and `product_placement_logs_transaction_idx` |

### OrderCancelled — a cancelled order's stock back

The order's cancel moves its status and announces `OrderCancelled{K, warehouse}`; inventory releases the take by K
([inventory-returns-stock-on-order-cancelled](../../business/order/context_decision.md#inventory-returns-stock-on-order-cancelled)).
`inventory_v1.Service.OrderCancelled`
([order_cancelled_listener.go](../../../backend/services/inventory_service/inventory_v1/order_cancelled_listener.go)),
on subscription `inventory-order-cancelled` (topic `order-cancelled`, `event_type` filter, dead-letter).

```mermaid
sequenceDiagram
    participant PS as Pub/Sub
    participant H as /event/inventory-order-cancelled/push
    participant L as OrderCancelled listener
    participant DB as Postgres

    PS->>H: OrderCancelled - team, order, K, warehouse, actor
    H->>L: the decoded variant
    alt no key - an order that never took stock
        L-->>PS: 200 ACK - nothing claimed
    else
        L->>DB: releaseByKey(team, K, actor) - the RPC's own release
        alt taken by this team
            DB-->>L: rolled back, once
            L-->>PS: 200 ACK
        else already released - a redelivery, or a late InventoryTxCancel came first
            L-->>PS: 200 ACK
        else another team's take
            L-->>PS: 200 ACK - logged, nothing released
        else a stock count holds the take's rack - the cancel slipped past its check
            L-->>PS: 5xx NACK - redelivered until the count ends, then the dead-letter
        end
    end
```

| | |
| --- | --- |
| idempotency | by the key, as `InventoryTxCancel` — no `event_id` claim |
| the actor | the variant's `actor_id` — who cancelled — on the rollback's ledger rows |
| a count lock | an error; after the retry limit the dead-letter holds it — `san pubsub redrive --topic order-cancelled` once the count is over (other subscribers ack a redrive by their own idempotency) |
| performance | 14 statements to roll back 1 line (≈4.4 ms) or 20 (≈8.2 ms); 4 when already released (≈1 ms) — `TestPerf_OrderCancelled`; end to end with the cancel in `TestPerf_OrderCancel_CountCheckThenEvent` (cmd/app_development: the cancel 8 statements ≈2.5 ms) |
| races | `TestRace_OrderCancelled_AndALateTxCancelRollBackOnce`, `TestRace_OrderCancelled_RacingACountStartWaitsForIt` — [lock-order](../../../audits/services/inventory_service/concurrency/lock-order.md) |

### StockPickLocations — the pick page's racks, by transaction

✅ *(2026-11-04, backlog #10 slices 5–6)* [the-placement-page-reads-racks-by-transaction-id](../../business/inventory/order_decision.md#the-placement-page-reads-racks-by-transaction-id):
the pick page reads the order, then asks for the racks of its take by the order's `transaction_id`. The request's old
`ref` (first `order:<id>`, then the order's key, read through `idempotency_order_check`) is removed and its number and
name reserved.

```mermaid
sequenceDiagram
    participant UI as pick page
    participant S as selling OrderDetail
    participant H as StockPickLocations
    participant DB as Postgres
    UI->>S: OrderDetail(warehouse, order)
    S-->>UI: the order with transaction_id T
    UI->>H: warehouse_id W (scoped), transaction_id T
    H->>DB: product_placement_logs WHERE transaction_id = T AND warehouse_id = W
    Note over DB: JOIN placements, GROUP BY product, rack — SUM(-stock_change) HAVING > 0
    DB-->>H: per product, per rack, the net taken
    H-->>UI: the walk, product then rack label
```

| | |
| --- | --- |
| request | `warehouse_id` (`use_scope`, gt 0) · `transaction_id` OR `transaction_ids` (1–50, unique, each gt 0) — exactly one of the two (message CEL `stock_pick_locations.one_or_many_takes`; neither or both is InvalidArgument). `2` / `ref` reserved |
| answer | each location names its take (`StockPickLocation.transaction_id`, 6) — on the single-take answer too; ordered take → product → rack code |
| policy | unchanged — root, administrator, warehouse owner / admin / staff; `NO_SIDE_EFFECTS` |
| another building | a transaction taken in another warehouse reads as an EMPTY walk — the `warehouse_id` filter, not an error |
| netting | the take and its rollback net per rack; a released take nets to zero and drops out (empty walk) |
| unknown transaction | empty walk, not an error |
| performance | 1 query, ≈0.5 ms at 1 and 20 lines over 50 000 placement log rows — index scan on `product_placement_logs_transaction_idx` (`TestPerf_StockPickLocations`); not heavy, no audit file |

#### Many takes at once — the bulk pick list (built 2026-11-18)

[the-bulk-pick-list-prototype-is-accepted](../../technical/frontend/warehouse_order_list_decision.md#the-bulk-pick-list-prototype-is-accepted):
the page `/warehouse-orders/bulk-pick?ids=…` reads the ticked orders' lines from selling
([OrderPickLines](../selling_service/rpc.md#the-bulk-pick-lists-orders--orderpicklines)), then every take's racks in ONE
call. The single pick page still sends `transaction_id`; both forms are the same one statement
(`l.transaction_id IN ? AND l.warehouse_id = ?`, grouped and ordered by take first).

```mermaid
sequenceDiagram
    participant UI as bulk pick page
    participant S as selling OrderPickLines
    participant H as StockPickLocations
    participant DB as Postgres
    UI->>S: team_id W, order_ids 1 to 50
    S-->>UI: the orders shipping from W, each with its take T and lines
    UI->>H: warehouse_id W (scoped), transaction_ids [T1 .. Tn]
    H->>DB: product_placement_logs WHERE transaction_id IN (T1 .. Tn) AND warehouse_id = W
    Note over DB: JOIN placements, GROUP BY take, product, rack — SUM(-stock_change) HAVING > 0
    DB-->>H: per take, per product, per rack, the net taken
    H-->>UI: every stop named by its take, take then product then rack
```

| | |
| --- | --- |
| the cap | `transaction_ids` 1–50, unique, each gt 0 — the warehouse list's largest page (one tick of its head), the same cap as selling's `OrderPickLines` and `OrderLabels`. It is what keeps the unpaged answer inside the HARD RULE 9 exemption the proto states |
| another building | a take of another warehouse adds nothing (the `warehouse_id` filter); a released take nets to zero and drops out; an unknown id adds nothing — the rest of the walk stands |
| tests | `TestStockPickLocations_ManyTakesNameEachStopByItsTake` (three takes meeting on one rack come back per take, each equal to its single read), `…_ManyTakesReadOnlyThisWarehouse`, `…_OneOrManyTakesAtMostFifty`; the single-take tests unchanged |
| performance | ONE statement whatever the count — 1 take ≈0.56 ms, 50 takes ≈1.3 ms (≈1.1 ms under the generic plan pgx settles on), over 500 000 placement log rows: a bitmap index scan on `product_placement_logs_transaction_idx` (`transaction_id = ANY(…)`), the warehouse a filter on the ≈200 rows found (`TestPerf_StockPickLocationsManyTakes`, asserts one statement). No index added — nothing to gain; not heavy, no audit file |

### StockTakeQuote — what the take WOULD draw

✅ *(2026-10-23)* [an-order-is-costed-at-what-leaves-the-shelf](../../business/order/context_decision.md#an-order-is-costed-at-what-leaves-the-shelf):
every money figure of an order is the cost of the units that leave the shelf, so the order form previews the very
draw the take will make. `InventoryService.StockTakeQuote` (`inventory.proto`) is the take's own path with the lock
and the writes taken out — `inventory_mutations.QuoteOrder` beside `PostOrder`, both drawing through
`inventory_ledgers.DrawOldestFirst`, so the two cannot disagree about which units leave.

```mermaid
sequenceDiagram
    participant F as order form
    participant H as StockTakeQuote
    participant P as product_service
    participant DB as Postgres

    F->>H: team_id (the ORDERING team), warehouse, lines - product and quantity, each product once
    H->>P: ProductByIds - owner, private, reserve
    Note over H: notAllowedLines - the take's own rule. A line it would refuse answers nothing available
    H->>DB: ReadBatches - the owners' batches with units left, by id, NO lock
    Note over H: per line, product order - available = the owner's units, the same count the take refuses on
    Note over H: enough - DrawOldestFirst, the take's selection, changes nothing
    H-->>F: per line - owner, available, enough, total cost, unit cost, batches oldest first
```

| | |
| --- | --- |
| policy | Root, Administrator, Selling Owner, Selling Admin, Selling CS — scoped to the ordering team (what `StockCost`'s was before it admitted the warehouse roles) |
| a short line | reported, not refused: `enough` false, `available` the owner's units, and NO cost — the take would draw nothing |
| a line the take would refuse | a product that exists nowhere, another team's private one, or one below its reserve: `available` 0, no cost |
| cost, not markup | the form applies a borrowed product's own `cross_markup_bps` for its invoice, as the take does |
| the racks | not read — where a unit sits never changes what it cost |
| a preview that moved | another order may take the same units first; the order freezes the draw its take really made |
| `StockCost` | the shelf's AVERAGE, as the rack valuation computes it; no order reads it. Its caller is the warehouse product page, so since 2026-11-03 its policy admits the warehouse Owner, Admin and Staff too — a warehouse caller for its own building only (`filter.warehouse_id` = `team_id`, else PermissionDenied) |

Tests: `stock_take_quote_test.go` — a two-batch product quoted for 1, 2 and 3 units matches the batches and cost a
real take then draws. Performance: [StockTakeQuote.md](../../../audits/services/inventory_service/performances/StockTakeQuote.md)
— one query for own lines at any count, but the reserve rule it shares with the take reads once per borrowed line.

### An order comes back — `OrderTransactionReturn`

✅ *(2026-11-09, backlog #40)* An accepted return's parcel back on the **return warehouse's** shelves
([return_decision.md](../../business/inventory/return_decision.md)). Called in process by selling's
[`OrderReturnAccept`](../selling_service/rpc.md#the-return-warehouse-accepts-a-return--orderreturnaccept) through
`StockPicker.ReturnStock` (`cmd/app_development/stock_picker.go`), **before** the order moves — the accept has already
checked that the caller is the selling team's return warehouse
([only-the-return-warehouse-accepts-a-return](../../business/order/context_decision.md#only-the-return-warehouse-accepts-a-return)).
`inventory_v1.Service.OrderTransactionReturn`
([order_transaction_return.go](../../../backend/services/inventory_service/inventory_v1/order_transaction_return.go)) →
`inventory_mutations.PostReturn`
([post_return.go](../../../backend/services/inventory_service/inventory_mutations/post_return.go)), on the transfer's
own layer helpers (`outboundLayers`, `splitLayers`).

```mermaid
sequenceDiagram
    participant S as selling OrderReturnAccept - the stock picker, in process
    participant H as OrderTransactionReturn
    participant DB as Postgres

    S->>H: team_id = the return warehouse, selling_team_id, take_transaction_id, lines - sound, broken, missing, note, racks
    H->>DB: order_return_checks by the take - a plain read
    alt already returned
        H-->>S: that return and its door rows, posted false - nothing written
    end
    H->>DB: BEGIN
    H->>DB: the take FOR UPDATE - an order take of this selling team, not rolled back
    alt no such take
        H-->>S: NotFound - nothing written
    end
    H->>DB: order_return_checks again, under the lock - a twin that waited answers the first one's return
    H->>DB: the racks named are the return warehouse's
    H->>DB: the take's batch rows - its layers, each at its price when it left the shelf
    Note over H: every product once, sound + broken + missing = what it drew, the racks hold exactly the sound units
    H->>DB: one return transaction of the selling team at the return warehouse
    H->>DB: one batch per sound layer - price, expiry, suppliers kept, a borrowed line at the markup paid, as the mapped own product
    H->>DB: the sound units onto the racks named - refused whole under a count lock
    H->>DB: one item per product, equal to its batches
    H->>DB: order_return_problem_items - broken then missing off the newest layers, with the crew's note
    H->>DB: warehouse_products - the products the units came back as, linked to the return warehouse under the selling team
    H->>DB: order_return_checks INSERT - the take claimed with its return, last
    H->>DB: COMMIT
    H-->>S: transaction_id, posted true, the door rows
```

| | |
| --- | --- |
| request | `team_id` = the RETURN warehouse (`use_scope`) · `selling_team_id` = the ordering team, the transaction's team and every minted batch's owner · `take_transaction_id` = the order's `transaction_id` · `lines` (1–200): per product the take drew `product_id`, `return_product_id`, `markup_rate`, `sound` / `broken` / `missing`, `note`, `placements` (racks of the return warehouse, ≤ 50) · `description` (*"return of order #12"*) |
| policy | Root, Administrator, Warehouse Owner / Admin / Staff — the people holding the parcel. The in-process call runs no interceptor: the accept's own policy and its return-warehouse check are the gate |
| once per take | `order_return_checks` (the take is the primary key, claimed in the return's own transaction, last). A take already returned answers that return with `posted = false` and writes nothing — so an accept whose status move failed after the stock went in is retried to the same transaction |
| the batches | one per layer the take drew with sound units, each keeping its price (the take's batch row's `price_unit_after`), expiry and suppliers, owned by the selling team; the minted total of a whole parcel is the order line's frozen total ([a-return-mints-one-batch-per-batch-the-order-took](../../business/inventory/return_decision.md#a-return-mints-one-batch-per-batch-the-order-took), the transfer's [the-receiver-mints-one-batch-per-source-batch](../../business/inventory/warehouse_transfer_decision.md#the-receiver-mints-one-batch-per-source-batch)) |
| a borrowed line | comes back as the selling team's mapped own product (`return_product_id`, which must differ from `product_id`; an own line must keep it) and each layer at its price × (1 + the markup the team paid) — at 20 %, Rp 10.000 comes back as Rp 12.000 ([a-returned-borrowed-unit-is-relabelled-at-the-accept](../../business/order/context_decision.md#a-returned-borrowed-unit-is-relabelled-at-the-accept), [an-own-line-never-touches-the-map](../../business/order/context_decision.md#an-own-line-never-touches-the-map)). The lender's batches are untouched |
| broken / missing | `order_return_problem_items`, one row per product and kind, off the **newest** layers (broken before missing), priced at what the team paid, with the crew's note — the **selling team's**: no payable, no claim, not in Inventory Lost ([a-short-return-is-missing-at-the-door](../../business/inventory/return_decision.md#a-short-return-is-missing-at-the-door), [a-broken-returned-unit-is-thrown-away-at-the-door](../../business/inventory/return_decision.md#a-broken-returned-unit-is-thrown-away-at-the-door), [a-return-door-row-carries-an-optional-note](../../business/inventory/return_decision.md#a-return-door-row-carries-an-optional-note)) |
| nothing sound | still one `return` transaction, with no batch and no item — the count happened ([a-transaction-is-made-when-the-act-happens](../../business/inventory/transaction_decision.md#a-transaction-is-made-when-the-act-happens)) |
| the racks | refused whole, naming the count, when a stock count holds the product on a rack named ([a-lock-stops-sales-and-cancels-too](../../business/inventory/opname_decision.md#a-lock-stops-sales-and-cancels-too)); the products the sound units came back as are linked to the return warehouse ([a-transfer-links-its-products-to-the-receiver](../../business/inventory/context_decision.md#a-transfer-links-its-products-to-the-receiver)) |
| refusals | a count holding a rack — `FailedPrecondition` with the count's `CountedError`; a rack of another building, or a take that is not this team's standing order take (another team's, a rolled-back one) — `NotFound`; a count that does not fit the take (a product it never drew, one named twice or not at all, the three counts not what it drew, racks not holding exactly the sound units, a borrowed line not relabelled) — `InvalidArgument`; a twin's claim met at commit — `AlreadyExists` |
| performance | 20 statements for 1 line and for 20, 7.7 / 15.3 ms median over the background volume (an earlier run 20 / 18 ms) — flat, no N+1, every read an index scan; over the 5-statement line by the count alone, no fix proposed: [OrderTransactionReturn.md](../../../audits/services/inventory_service/performances/OrderTransactionReturn.md) |
| races | `TestInterleave_OrderTransactionReturn_SecondWaitsOnTheTake`, `TestRace_OrderTransactionReturn_OnceForEightCallers`; over the real stack with the accept, `TestRace_OrderReturnAccept_OneReturnTransaction` (`cmd/app_development`) — [lock-order](../../../audits/services/inventory_service/concurrency/lock-order.md#an-order-comes-back-on-its-return-2026-11-09) |

Tests: `order_transaction_return_test.go` — a batch per batch the take drew (price, expiry, supplier), a borrowed line
back as the own product at the markup, broken and missing as door rows (no payable, no problem row), written once, every
refusal above, a rolled-back take, a rack a count holds.

---

## Warehouse transfers

A selling team moves its OWN stock from one warehouse (A) to another (B) — **three teams on one record**: the team opens
it, A processes and ships it, B signs for it and counts it in. The design is
[warehouse_transfer.md](../../business/inventory/warehouse_transfer.md) and its decisions in
[warehouse_transfer_decision.md](../../business/inventory/warehouse_transfer_decision.md).

> **Built on the decided ledgers** — `inventory_v1/warehouse_transfer_*.go`, one file per RPC, the legs in
> `inventory_mutations/post_transfer.go` (`PostTransferOut`, `PostTransferIn`). It supersedes
> `InventoryService.StockTransfer`, the instant one-product move, which nothing calls and the cut-over retires.
> Money on the wire is `double`, rupiah as the `double` columns hold it — unrounded (since 2026-11-06, part 2 of
> [every-ledger-moves-to-double-rounded-when-frozen](../../business/order/context_decision.md#every-ledger-moves-to-double-rounded-when-frozen)).

| RPC | Who | From → to | What it does |
| --- | --- | --- | --- |
| `WarehouseTransferCreate` | selling team | → created | the transfer, its lines and its `transfer_out` at A in one transaction — below. With a cost, the paying account must be one of the team's ACTIVE accounts, never `unknown` (a-transfers-shipping-is-paid-from-any-active-account, any-active-account-pays) — asked before anything is written (FailedPrecondition naming it, *"… is not one of the team's active accounts"*; [the paying account](#the-paying-account--one-of-the-teams-active-accounts) shows the seam) |
| `WarehouseTransferList` / `Detail` | any side | — | rows where the team owns it, or is A, or is B; a fourth team reads **NotFound**. `direction` splits a warehouse's outgoing from its incoming. Since backlog #480 an accepted list row's lines carry `missing_by_correction` (units only) — [below](#warehousetransferlist--a-corrected-lines-units-under-the-rows-missing-built-2026-12-19-backlog-480) |
| `WarehouseTransferUpdate` | selling team | until accepted | the shipping cost, its account and the note — never the lines. A CHANGED account must be one of the team's active accounts, never `unknown` (asked before the lock, judged under it); an unchanged one is kept even if archived since. Not a status change: no trail row. An edit that moved money bumps `cost_revision` and publishes *Warehouse Transfer Updated* with both sides |
| `WarehouseTransferCancel` | selling team | created → cancelled | rolls the `transfer_out` back (`RollbackTake`) under the transfer's lock; publishes *Warehouse Transfer Cancelled* — the cost back to its account |
| `WarehouseTransferMarkLost` | selling team | shipped → lost | the loss is the team's |
| `WarehouseTransferProcess` | A | created → process | from here on there is no cancel |
| `WarehouseTransferShip` | A | process → shipped | the courier, tracking number and label photo — all optional |
| `WarehouseTransferArrive` | B | shipped / lost → arrived | signs for the box |
| `WarehouseTransferAccept` | B | shipped / arrived → accepted | counts the box in — below |
| `WarehouseTransferLabelPhoto` | any side (+ Root, Administrator) | any | a signed link to A's label photo, for A, B and the owning team — below |

### WarehouseTransferList — a corrected line's units under the row's missing (built 2026-12-19, backlog #480)

A row's missing adds each line's door MISSING count and its `missing_by_correction`
(`features/warehouseTransfer/summary.ts` `missingOf` — the warehouse list's *N missing* badge, the selling list's *N
units broken or missing*): the units a Koreksi Jumlah Terima took out since the accept go under the transfer's existing
*Kurang* word, marked (koreksi)
([a-wrong-stock-in-is-a-received-count-correction](../../business/inventory/adjustment_decision.md#a-wrong-stock-in-is-a-received-count-correction);
[warehouse_transfer.md given 39](../../acceptances/inventory/warehouse_transfer.md#corrected-count-on-the-list), *missing
items shown on its row*). Until this only `WarehouseTransferDetail` filled the field, so a transfer corrected down on its
page read no corrected-out units on its list row. `withTransferCorrectionCounts` (`warehouse_transfer_list.go`) fills it
with ONE grouped statement per page, after the rows are mapped — the restock list's twin
([RestockRequestList](#restockrequestlist--a-corrected-lines-units-under-the-rows-kurang-built-2026-12-19-backlog-479)):

```mermaid
flowchart LR
    P["the page's transfers"] --> A{"any accepted?"}
    A -->|"no"| N["nothing asked"]
    A -->|"yes"| Q["SELECT transfer_item_id, SUM(units_out) FROM warehouse_transfer_count_corrections WHERE transfer_id IN (accepted ids) GROUP BY transfer_item_id"]
    Q --> L["each net onto the line with that id - units only"]
```

| | |
| --- | --- |
| what a row carries | per line, the NET units out (`missing_by_correction`; negative when more went back in) — a correction writes one row per batch it moved, so the SUM is the line's net. No `missing_by_correction_total` (a list row is read by every side, [a-warehouse-sees-no-seller-money](../../business/order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money)), no `corrected_from`, no `count_corrections`, no `correction_facts` — the detail's |
| who reads it | every side — the owning team, A and B — the same units, as the detail serves them |
| which rows | accepted transfers only (a correction is refused on any other status) |
| keyed by | the line's id (`transfer_item_id`): one transfer's corrections never land on another's line of the same product |
| the stub | `.storybook/warehouseTransferStub.ts` gives an accepted list row the same net units; *Pages/Warehouse/Inventories/Transfers/List/Rows › Incoming — a received count corrected down counts on the row's missing* reads 605's row *3 missing* (the door's 1 + Teh 10 → 8) on Gudang Cabang's Masuk tab |
| pinned by | `TestWarehouseTransferList_ACorrectedRowCountsTheUnitsUnderMissing`: 5 → 3 reads 2 on the line and the row's missing 2 + the door's 1, on all three sides; 3 → 1 (two batches, two rows) reads 4; 1 → 2 nets to 3; an uncorrected accepted transfer of the same product and a shipped one read 0; no money, corrected_from, history or facts on a row; the list's units = the detail's. Mutation-checked (no fill; MAX not the net; money on a row; keyed by product) |

**Performance** — `TestPerf_WarehouseTransferListCorrectionCounts` (20 000 transfers — 4 in 5 accepted — of 3 lines
each, 60 000 lines, 2 286 door rows, 2 132 correction rows: the first line of one accepted transfer in ten per team,
every third corrected twice). Without and with the fill on ONE seed in one process (without/with, then with/without, 7
runs each): 5 → 6 statements; median wall selling 20 3.50 → 3.24 ms, selling 200 6.58 → 7.31 ms, page 100 of 20 4.30 →
4.84 ms, the Diterima filter 3.15 → 3.10 ms, a warehouse's 20 3.85 → 4.29 ms, its 200 7.56 → 8.15 ms, its Masuk 20
3.09 → 3.53 ms — the one round trip, within the runs' noise. The statement is a bitmap scan on
`warehouse_transfer_count_corrections_transfer_idx` (transfer_id, id), 0.03 ms executed on a page of 20 and 0.08 ms on
200 — the index already serves, so **no index added**. No migration, no audit file.

### WarehouseTransferLabelPhoto — every side opens the label photo

The photo A attached at ship (`receipt_file`, A's own upload through ReceiptUpload) is opened by **all three sides**: A,
B to match the parcel at its door, and the selling team that owns the transfer and paid for the shipping
([every-side-of-a-transfer-opens-its-label-photo](../../business/inventory/warehouse_transfer_decision.md#every-side-of-a-transfer-opens-its-label-photo)).
Policy: Root, Administrator, Selling Owner / Admin / CS, Warehouse Owner / Admin / Staff — Detail's roles; `team_id` is
the scope; `NO_SIDE_EFFECTS`.

```mermaid
sequenceDiagram
    participant W as any side's transfer detail
    participant I as inventory WarehouseTransferLabelPhoto
    participant D as document_service LabelURL, in-process
    W->>I: team_id = the reading team, transfer_id
    I->>I: warehouse_transfers WHERE id AND team_id, from_warehouse_id or to_warehouse_id = team_id
    alt a fourth team or no such transfer
        I-->>W: NotFound
    else receipt_file empty
        I-->>W: FailedPrecondition - this transfer has no label photo
    else
        I->>D: owner = A, the from_warehouse_id, and receipt_file
        D-->>I: signed url and expiry, or NotFound
        I-->>W: url, expires_at_unix - NotFound from D reads as no label photo
    end
```

The seam is the restock's: inventory's `ReceiptPhotoLinker` (`cmd/app_development/restock_photo_linker.go`), told the
owner by inventory — here A — never by the browser; it signs only an active `order_receipt` of that owner. No
`document_shares` row: GetDownloadUrl as B or the seller stays NotFound. All three screens call this RPC
(`features/warehouseTransfer/TransferLabelPhoto.tsx` `TransferLabelPhoto`), A included. Code
`inventory_v1/warehouse_transfer_label_photo.go`; audit
[WarehouseTransferLabelPhoto.md](../../../audits/services/inventory_service/performances/WarehouseTransferLabelPhoto.md)
(1 PK lookup); e2e `transfers.spec.ts` *every side opens the label photo, a fourth team is refused*.

### Lifecycle

```mermaid
stateDiagram-v2
    [*] --> created: Create — selling team, stock leaves A
    created --> cancelled: Cancel — selling team
    created --> process: Process — A confirms
    process --> shipped: Ship — A hands to the courier
    shipped --> lost: MarkLost — selling team
    shipped --> arrived: Arrive — B signs
    lost --> arrived: Arrive — the box turns up
    shipped --> accepted: Accept — B counts on arrival
    arrived --> accepted: Accept — B
    accepted --> [*]
    cancelled --> [*]
```

Every status change takes the transfer row `FOR UPDATE` first, then batches, then shelves, each in id order, and checks
the status under the lock — a cancel racing A's confirm, or two accepts of one box, cannot both succeed
([a-transfer-is-locked-before-any-status-change](../../business/inventory/warehouse_transfer_decision.md#a-transfer-is-locked-before-any-status-change)).

### The create transaction — the stock leaves A

```mermaid
sequenceDiagram
    participant S as Selling team
    participant H as WarehouseTransferCreate
    participant DB as Postgres - one tx
    participant F as financial_account_service

    S->>H: from, to, lines [product, count], note, shipment_cost + account
    H->>H: from equals to, a product twice, or a cost without an account → InvalidArgument
    H->>H: ask product_service — a product not the team's own → InvalidArgument
    H->>F: with a cost, ask the account in-process — archived or not the team's → FailedPrecondition
    H->>DB: before the transaction - warehouse_products for B under the team, never fails the create
    H->>DB: warehouse_transfers row, created — so the out-leg can name it
    H->>DB: lock A's batches of every line, in product order, and count them
    alt any line short
        H-->>S: FailedPrecondition naming every short line — the whole transaction rolls back
    else enough
        H->>DB: inventory_transactions row — transfer_out at A
        H->>DB: batch_logs oldest first, every line — then product_placement_logs fewest racks first
        H->>DB: items equal to the batch rows, the lines with their totals, the out-leg and total on the transfer
        H->>DB: the first trail row, COMMIT
        H--)F: Warehouse Transfer Created after commit — the account and the cost, 0 included
        H-->>S: the transfer, created, with its pick list read back from the rack rows
    end
```

### The accept transaction — the stock arrives at B

```mermaid
sequenceDiagram
    participant B as Warehouse B member
    participant H as WarehouseTransferAccept
    participant DB as Postgres - one tx
    participant BAL as balance - by event

    B->>H: lines [item, arrived, broken, notes, placements], courier charge + note
    H->>DB: SELECT transfer WHERE id AND to_warehouse_id FOR UPDATE
    alt not this warehouse's
        H-->>B: NotFound
    else not shipped or arrived
        H-->>B: FailedPrecondition
    else a line missing, doubled, over its count, broken above arrived, or not all good units placed
        H-->>B: InvalidArgument
    else the count is complete
        H->>DB: read the out-leg's batch rows — the layers, per product, oldest first
        H->>DB: inventory_transactions row — transfer_in at B, even when nothing arrived good
        loop every line
            H->>DB: one batch at B per source layer with good units, at the layer's price when it left A
            Note over H,DB: good units fill the oldest layers, broken then missing come off the newest
        end
        H->>DB: the good units onto B's racks, items equal to the batch rows
        H->>DB: arrived counts on the lines, problem rows priced from their layers
        H->>DB: the courier charge and its note on the transfer
        H->>DB: status accepted, trail row, COMMIT
        H-->>B: the transfer, accepted
        H--)BAL: Warehouse Transfer Accepted, after commit — the charge, 0 included
        Note over BAL: the selling team owes B the charge, once per transfer — nothing for 0
    end
```

| Rule | Decision |
| --- | --- |
| the stock leaves A at create; too few fails the create | [a-transfer-takes-from-the-sender-at-create](../../business/inventory/warehouse_transfer_decision.md#a-transfer-takes-from-the-sender-at-create) |
| in transit, the units are in neither warehouse's book, only in the transfer | [the-transfer-is-where-goods-in-transit-are](../../business/inventory/warehouse_transfer_decision.md#the-transfer-is-where-goods-in-transit-are) |
| B mints one batch per source batch; the trip never changes a unit's price | [the-receiver-mints-one-batch-per-source-batch](../../business/inventory/warehouse_transfer_decision.md#the-receiver-mints-one-batch-per-source-batch), [a-transfer-never-changes-a-units-price](../../business/inventory/warehouse_transfer_decision.md#a-transfer-never-changes-a-units-price) |
| every price is the system's, from the batch rows | [the-system-fills-a-transfers-prices](../../business/inventory/warehouse_transfer_decision.md#the-system-fills-a-transfers-prices) |
| broken, missing and lost are the selling team's loss | [the-selling-team-bears-broken-missing-and-lost](../../business/inventory/warehouse_transfer_decision.md#the-selling-team-bears-broken-missing-and-lost) |
| B's on-site charge keeps its note optional — no handler refusal (`errTransferChargeNoteNeeded` is gone) and inventory 00065 drops the row CHECK `warehouse_transfers_charge_has_note` (#146) | [the-couriers-charge-note-is-optional](../../business/balance/context_decision.md#the-couriers-charge-note-is-optional) |
| the shipping expense reaches the account by event; B pays the on-site charge and saves it at accept, and balance posts the debt from the accepted event | [the-shipping-expense-reaches-the-account-by-event](../../business/inventory/warehouse_transfer_decision.md#the-shipping-expense-reaches-the-account-by-event), [the-on-site-charge-is-paid-by-b-at-accept](../../business/inventory/warehouse_transfer_decision.md#the-on-site-charge-is-paid-by-b-at-accept), [balance-posts-the-transfers-on-site-debt-from-the-event](../../business/inventory/warehouse_transfer_decision.md#balance-posts-the-transfers-on-site-debt-from-the-event) |
| one line per product, one problem row per product per kind | [a-product-appears-once-per-transfer](../../business/inventory/warehouse_transfer_decision.md#a-product-appears-once-per-transfer) |
| the receiving warehouse can find what is coming | [a-transfer-links-its-products-to-the-receiver](../../business/inventory/context_decision.md#a-transfer-links-its-products-to-the-receiver) |

**Choices the build made, inside the decisions** — none is a new rule; each is where the decisions were silent:

| | |
| --- | --- |
| the price B's batch copies | the source batch's `price_unit_after` on the out-leg's row — its price when it left A, so a revaluation at A after the out-leg never reaches B |
| broken and missing on one newest layer | broken first, then missing |
| a pick list and a put-away | never stored: read back from the legs' `product_placement_logs` (takes are negative, puts positive) |
| the events | four, published after commit and never failing the request: *Created* (every create, cost 0 included), *Updated* (only an edit that moved money, id `…:<cost_revision>`), *Cancelled*, *Accepted* (every accept, charge 0 included). Their money is `double` from day one. ✅ Heard since 2026-11-04: `transfer_shipping_listener.go` (financial account, the shipping cost) and `transfer_courier_charge.go` (liability, `transfer_fee` on *Accepted*) |
| not checked | that A and B are warehouse teams — as a restock's warehouse is not; a transfer to a team with no warehouse roles simply waits, unaccepted |

Proven under concurrency by `warehouse_transfer_race_test.go` (`-tags raceaudit`): eight accepts of one box count it in
once, sixteen creates never send more than A holds and never deadlock with their lines in opposite order, a cancel
racing A's confirm and a lost racing an accept each end in exactly one, and an Interleave shows a second accept waiting
on the first one's lock.

---

## Custom shipments — `CustomShipmentService` (P1 + P2 + P3 + P6 built 2026-11-19, backlog #88)

A parcel the warehouse sends that is **not a marketplace order**: a **sample** of the owning team's units to someone, or a
**restock reship** — a received restock's broken units back to its supplier
([a-custom-shipment-is-a-parcel-that-is-not-an-order](../../business/custom_shipments/context_decision.md#a-custom-shipment-is-a-parcel-that-is-not-an-order)).
The owning selling team creates it, the warehouse it ships from picks, packs and hands it to the courier
([the-selling-team-asks-the-warehouse-ships](../../business/custom_shipments/context_decision.md#the-selling-team-asks-the-warehouse-ships)).
Messages in `proto/warehouse/inventory/v1/custom_shipment.proto`; handlers `inventory_v1/custom_shipment_*.go`, the sample's
take `inventory_mutations/post_parcel_sample.go`; tables `custom_shipments`, `custom_shipment_items`,
`custom_shipment_logs`, `custom_shipment_missing_lines` (database-schema.md *Custom shipments*). All 9 RPCs are built:
P1 Create and Detail, P2 the two lists, P3 the four moves, P6 the goods-missing note.

| RPC | who (proto policy) | status | what |
| --- | --- | --- | --- |
| `CustomShipmentCreate` | Root, Administrator, selling Owner / Admin / CS — the roles that create an order (the build's default) | → requested | below |
| `CustomShipmentDetail` | every selling and warehouse role; a READ | — | the owning team in full; the shipping warehouse with **no seller money**; the root team any; another team NotFound |
| `CustomShipmentList` | every selling and warehouse role; a READ | — | P2, [below](#the-lists-p2): the selling team its own, the shipping warehouse its own with **no seller money**, the root team every one; paged |
| `CustomShipmentReshipOptions` | Root, Administrator, selling Owner / Admin / CS; a READ | — | P2, [below](#the-lists-p2): the team's received restocks with broken units still free; paged |
| `CustomShipmentCostSet` / `Cancel` | Root, Administrator, selling Owner / Admin / CS (the build's default, as a transfer's) | requested / picked, status kept · requested → cancelled | P3, [below](#the-moves--costset-cancel-picked-handover-p3-built-2026-11-19): the owning team only |
| `CustomShipmentPicked` / `Handover` | Root, Administrator, warehouse Owner / Admin / Staff (the build's default, as a transfer's) | requested → picked → handed_over | P3, [below](#the-moves--costset-cancel-picked-handover-p3-built-2026-11-19): the shipping warehouse only |
| `CustomShipmentMissingReport` | the same warehouse roles — the picking roles; a write, never a monitor | requested, status kept | P6, [below](#barang-tidak-ketemu--customshipmentmissingreport-p6-built-2026-11-19): the shipping warehouse only; one trail row, nothing else |
| `CustomShipmentResiSet` / `PricesSet` / `MarkLost` · `Arrive` / `Receive` | the selling roles · the warehouse roles | INBOUND only: on_the_way → arrived → received, or lost | backlog #101 — the supplier's reshipping, [below](#restock-resolutions-and-the-inbound-parcel-backlog-101-p1--backend-built-2026-11-20); an outbound parcel is FailedPrecondition |

- **A sample takes its stock AT CREATE** — the take a transfer's out-leg writes (`postSystemPickedTake`, shared with
  `PostTransferOut`): the team's batches oldest first, the racks holding the fewest first, a rack a count holds never
  taken from; typed `sample`, the recipient's name on the transaction
  ([a-sample-is-a-stock-out-at-batch-value](../../business/inventory/transaction_decision.md#a-sample-is-a-stock-out-at-batch-value),
  [a-sample-keeps-its-recipient](../../business/inventory/transaction_decision.md#a-sample-keeps-its-recipient)). Each
  line carries the batch value the take drew; the parcel's `total` is their sum. The pick page reads the racks through
  `StockPickLocations(warehouse_id, transaction_id)` — nothing stored twice. The in-person sample stays `RackSample`.
- **A reship takes no stock** — broken units never entered a batch or a rack. Per restock line it sends at most the
  line's broken units at Terima less what another reship that is not cancelled already carries, judged **under the
  restock row's lock** (the lock its accept, cancel and Koreksi Jumlah Terima take), so two reships of one restock queue
  and the second sees the first; a refusal names every line over (FailedPrecondition). Only the team's own **accepted**
  restock (another team's NotFound, not received FailedPrecondition), its own lines, its warehouse; **one supplier per
  parcel** — every line naming the same supplier, a line naming none its own group (InvalidArgument). The line's code,
  name and broken note are copied.
- **The courier** ([the-courier-is-paid-by-the-team-or-by-the-warehouse](../../business/custom_shipments/context_decision.md#the-courier-is-paid-by-the-team-or-by-the-warehouse)):
  TEAM names one of its ACTIVE accounts — never `unknown`, as every Paid from — and an optional cost; WAREHOUSE
  names neither (the warehouse types it at the handover, P3). The account is asked of financial_account_service before
  the transaction (FailedPrecondition naming it).
- **The key** `idempotency_key` is unique per team (`custom_shipments_idempotency_key`): a used key is refused as
  AlreadyExists before any take — never answered with that parcel (the order's shape).
- **What the warehouse receives** ([a-warehouse-sees-no-seller-money](../../business/order/order_statistic_metric_decision.md#a-warehouse-sees-no-seller-money),
  [the-custom-shipments-prototype-is-accepted](../../business/custom_shipments/context_decision.md#the-custom-shipments-prototype-is-accepted)):
  `total`, each item's `total`, `finance_account_id` and a TEAM payer's `shipping_cost` are left **unset** (optional
  fields, not 0); a WAREHOUSE payer's `shipping_cost` — the ongkir it pays — is sent. Pinned by
  `TestCustomShipmentDetail_TheWarehouseReceivesNoSellerMoney` (a reflective walk of every field the reader receives).
- **Events**: `CustomShipmentCreated` (event 409, `custom-shipment-created:<id>`) after commit — a TEAM payer's account
  and cost, 0 and 0 for a WAREHOUSE payer. `CostUpdated` / `Cancelled` / `HandedOver` (410–412) are published by the
  moves (P3, [below](#the-moves--costset-cancel-picked-handover-p3-built-2026-11-19)); their listeners (financial_account's
  expense, liability's `CUSTOM_SHIPMENT_FEE`) are P4.
- **Volume** (`custom_shipment_perf_test.go`, perfaudit: the ledger background — 50 000 takes, 10 000 accepted restocks —
  plus 30 000 parcels, 110 000 parcel lines): Create a sample 10.3 ms (1 line) / 20.1 ms (20 lines), 18 queries either
  way; Create a reship 10.0 / 7.4 ms, 11 queries either way; Detail 1.2 ms owner / 1.3 ms warehouse, 3 queries. No N+1.
  The partial index `custom_shipment_items_restock_item_idx` (00057) serves the reship's *units on live reships* sum:
  0.13 ms against a 9.4 ms sequential scan without it (create 10.0 → 14.8 ms at 1 line, 7.4 → 18.0 ms at 20, the scan
  growing with every parcel line ever written). Fast — no audit file.

```mermaid
sequenceDiagram
    participant S as Selling team
    participant H as CustomShipmentCreate
    participant F as financial_account_service
    participant DB as Postgres - one tx
    participant E as Pub/Sub

    S->>H: kind, warehouse or restock, lines, recipient, courier, payer + account + cost, key
    H->>H: payer rules, the kind's shape, a line twice → InvalidArgument
    H->>F: TEAM payer - ask the account in-process, archived or not the team's → FailedPrecondition
    alt a sample
        H->>H: ask product_service - a product not the team's own → InvalidArgument
        H->>DB: custom_shipments row, requested - a used key → AlreadyExists
        H->>DB: lock the team's batches of every line in product order, and count them
        alt any line short
            H-->>S: FailedPrecondition naming every short line - the whole transaction rolls back
        else enough
            H->>DB: inventory_transactions - sample, the recipient's name
            H->>DB: batch_logs oldest first - then product_placement_logs fewest racks first
            H->>DB: items with the taken value, transaction_id and total on the parcel, the first trail row
        end
    else a reship
        H->>DB: SELECT restock WHERE id AND team_id FOR UPDATE - another team's → NotFound
        H->>H: not accepted → FailedPrecondition, another warehouse or line, two suppliers → InvalidArgument
        H->>DB: its broken rows, and the units live reships of its lines carry
        alt a line over its broken units left
            H-->>S: FailedPrecondition naming every line over
        else within
            H->>DB: custom_shipments row, items with the restock line and its broken note, the first trail row
        end
    end
    H--)E: after COMMIT, Custom Shipment Created - the account and the cost
    H-->>S: the parcel as the team reads it
```

### The lists (P2)

`inventory_v1/custom_shipment_list.go`, `custom_shipment_reship_options.go`; tests `custom_shipment_list_test.go`,
`custom_shipment_reship_options_test.go`, perf `custom_shipment_list_perf_test.go` (perfaudit).

- **`CustomShipmentList`** reads the reader's parcels with the WHERE Detail reads — the root team every one, any other
  team `(team_id = X OR warehouse_id = X)` (a team is one side only) — so a listed row always opens. Newest first
  (`id DESC`), `CommonPagination` + `PageInfo`, the count and the page from ONE scope. Each row is
  `customShipmentToProto` without the trail — Detail's mapper and money rule, row by row: the shipping warehouse
  receives no `total`, no line `total`, no `finance_account_id`, no TEAM payer's `shipping_cost` (unset, not 0); a
  WAREHOUSE payer's `shipping_cost` is sent. Pinned by `TestCustomShipmentList_TheWarehouseListReceivesNoSellerMoney`
  (a reflective walk of the whole response) and `…_ARowIsTheDetailWithoutTheTrail` (every reader's row equals its
  Detail minus the logs).
- **The filter** is the accepted list screen's: ONE `status` (its tabs), ONE `kind`, `warehouse_id` (the selling side's
  lens — it narrows, never widens) and `q` over the number (a whole id, with or without its #), the recipient and a
  line's product code or name (an EXISTS, so a parcel counts once). Three statements: count, page, the page's lines.
- **`CustomShipmentReshipOptions`** offers exactly what `CustomShipmentCreate` accepts for a reship: the team's
  **accepted** restocks with at least one BROKEN problem row whose units are not all on a reship that is not cancelled
  (a cancelled reship's units are offered again —
  [a-custom-shipment-is-cancelled-only-while-requested](../../business/custom_shipments/context_decision.md#a-custom-shipment-is-cancelled-only-while-requested) —
  except those a goods-missing note named, gone since P6: `not_found`,
  [below](#barang-tidak-ketemu--customshipmentmissingreport-p6-built-2026-11-19)),
  newest accept first (`accepted_at DESC NULLS LAST, id DESC`), each with only its lines that still have units free:
  `broken`, `already_sent` (the create's own `reshipUnitsSent`), the Terima note, the line's `supplier_id` /
  `supplier_channel_id` (the form resolves names and prefills the recipient through `SupplierByIds` — no
  inventory→supplier seam). It keys on the broken rows, never on the *Barang rusak* tag (what takes the tag off is the
  owner's parked restock-problem context). `q` matches the restock's number or a FREE broken line's code or name.
  Pinned by `TestCustomShipmentReshipOptions_OffersWhatCreateAccepts` (each offered line takes a reship of its free units
  and refuses one more).
- **The options' shape is measured**: the EXISTS carries `OFFSET 0`, keeping it a probe per restock of the team (the
  problem rows' and lines' keys) — flattened, the planner hashed EVERY team's broken rows joined to a scan of every
  team's restock lines, so the cost followed the platform, not the team. The page carries its count
  (`COUNT(*) OVER ()`, a page past the end counts alone), so each restock is probed once.

**Volume** (perfaudit; 70 000 parcels — a busy warehouse shipping 35 000 over three years, its queue 50 requested + ~40
old stragglers; restocks: a team of 10 000 with 1 000 broken among 60 000 platform-wide), median wall:

| read | before | after |
| --- | --- | --- |
| the warehouse's queue (requested tab), page 1 | 7.2 ms (generic plan 11.7) | 1.8 ms (1.4) — `00058` status indexes |
| the picked tab · a selling team's requested tab | 7.1 · 7.9 ms | 1.8 · 1.8 ms — `00058` |
| the all tab · page 500 of a 30 000 book · root | 6–10 ms | unchanged (the count reads the scope) |
| free text of 3+ characters over the busy warehouse (`budi`, `sku-42`, a number) | 144–241 ms | 19–40 ms — `00058` trigram index on the lines |
| free text of 1–2 characters | ~200 ms | ~200–237 ms — no trigram to look up, the old plan ([audit](../../../audits/services/inventory_service/performances/CustomShipmentList.md)) |
| ReshipOptions, the 10 000-restock team, page 1 | 100–150 ms (flattened, count + page) | 27–48 ms (OFFSET 0, one statement) |
| ReshipOptions, a team of 2 000 restocks · a team with none | 63 · 39 ms | 3.4 · 0.5 ms |

Queries: List 3, ReshipOptions 3 (1 when nothing is offered). No N+1.

### The moves — CostSet, Cancel, Picked, Handover (P3 built 2026-11-19)

```
requested ──Picked (warehouse)──▶ picked ──Handover (warehouse)──▶ handed_over
    │                               │
    └──Cancel (selling team)──▶ cancelled        CostSet (selling team, TEAM payer): requested or picked, status kept
```

Every move starts by locking the ONE `custom_shipments` row `FOR UPDATE` **as its side** — the owning selling team
(`team_id`) for CostSet and Cancel, the warehouse it ships from (`warehouse_id`) for Picked and Handover; the other side
and any other team read **NotFound** (`custom_shipment_moves.go` `lockCustomShipment`). Two moves of one parcel queue on
that lock and the second judges what the first committed; a move from a status it does not allow is FailedPrecondition.
Each status move stamps its `*_by_user_id` / `*_at` and writes one `custom_shipment_logs` row (actor + override).

| RPC | who (proto policy — the build's default) | moves | what |
| --- | --- | --- | --- |
| `CustomShipmentCostSet` | selling Owner / Admin / CS + Root / Administrator — the order-create roles, as `WarehouseTransferUpdate` | requested / picked, status kept | *Ubah Ongkir*: TEAM payer only (a WAREHOUSE payer → FailedPrecondition); a CHANGED account must be one of the team's ACTIVE accounts (asked before the tx, judged under the lock; an unchanged one is not re-asked); an edit that moved money bumps `cost_revision`, writes a from = to trail row `Rp 15.000 → Rp 20.000` and publishes `CustomShipmentCostUpdated` (410, `custom-shipment-cost-updated:<id>:<rev>`, old + new account and amount). An edit that changes neither writes and publishes nothing |
| `CustomShipmentCancel` | the same selling roles, as `WarehouseTransferCancel` | requested → cancelled | a SAMPLE's take undone in the same `StockTransaction` by `inventory_mutations.RollbackParcelSample` — units back on the batches and racks they left, `is_rollback` set; a rack a count holds refuses the whole cancel (FailedPrecondition naming the count). A RESHIP moves no stock: its broken units drop out of the live-reships sum. Publishes `CustomShipmentCancelled` (411): a TEAM payer's account + cost to give back, 0 / 0 for a WAREHOUSE payer |
| `CustomShipmentPicked` | warehouse Owner / Admin / Staff + Root / Administrator — the transfer's warehouse-act roles (`WarehouseTransferProcess` / `Ship`) | requested → picked | nothing moves in the ledgers (a sample's units left at create); no event; from here there is no cancel |
| `CustomShipmentHandover` | the same warehouse roles | picked → handed_over | WAREHOUSE payer: `shipping_cost` REQUIRED (unset → InvalidArgument; 0 allowed) and stored; TEAM payer: a cost is refused (InvalidArgument), the team's stands; `resi` optional (trimmed). Publishes `CustomShipmentHandedOver` (412): `warehouse_cost` = the warehouse's cost, 0 for a TEAM payer |

- **The undo's own guard** ([a-rollback-only-undoes-a-take](../../business/inventory/transaction_decision.md#a-rollback-only-undoes-a-take),
  its 🔄 2026-11-19 line): `RollbackParcelSample(tx, shipmentID, actor)` reaches a take only THROUGH the parcel — the
  parcel row locked, it must be a `sample` still `requested` with a take; the take must be a `sample` of the parcel's
  team and warehouse — else `ErrNotARequestedParcelSample`. `RollbackTake`'s guard (order / transfer_out only) is
  untouched, so an in-person sample stays final ([a-handed-over-sample-is-final](../../business/inventory/placement_decision.md#a-handed-over-sample-is-final)).
  Both share the reversal itself (`reverseTake`: batch rows, then rack rows, then `is_rollback`).
- **The warehouse never reads the team's figures**: a cost edit's trail row reaches a reader without money (the shipping
  warehouse) with its description left empty — it reads *that* the cost was edited, not *what to*
  (`customShipmentToProto`; pinned by `TestCustomShipmentCostSet_TheWarehouseNeverReadsTheTeamsFigures`).
- **Events after commit**, never inside it; a failed publish is logged with its `event_id` (the create's rule). Their
  listeners — financial_account's expense legs, liability's `CUSTOM_SHIPMENT_FEE` — are P4.
- **Lock order** — no new order: the cancel is the transfer cancel's (parcel row → the take's row → batches → racks →
  stock reports last); the other three lock only the parcel row
  ([lock-order.md *Custom shipments — the moves*](../../../audits/services/inventory_service/concurrency/lock-order.md#custom-shipments--the-moves-2026-11-19)).
- **Volume** (`custom_shipment_moves_perf_test.go`, perfaudit, the P1 background): CostSet 2.7 ms, Picked 3.1 ms, Handover 3.2 ms, Cancel a reship 2.1 ms — 7
  queries each (the row lock, the write, the trail row, and the parcel read back in 3); Cancel a sample 12.2 ms (1
  line) / 20.3 ms (20 lines), 20 queries either way (the undo's reads and writes are set-based). No N+1. Fast — no
  audit file.

```mermaid
sequenceDiagram
    participant S as Selling team
    participant W as Warehouse
    participant H as the move
    participant DB as Postgres - one tx
    participant E as Pub/Sub

    S->>H: Cancel - team_id, id
    H->>DB: SELECT custom_shipments WHERE id AND team_id FOR UPDATE - another team NotFound
    H->>H: not requested → FailedPrecondition
    alt a sample
        H->>DB: RollbackParcelSample - the parcel row again, its take FOR UPDATE
        H->>DB: batch rows reversed, batches by id - then rack rows reversed, racks by id
        H->>DB: a rack a count holds → FailedPrecondition, everything rolls back
        H->>DB: inventory_transactions is_rollback
    end
    H->>DB: status cancelled, cancelled_by and at, the trail row, the stock reports last
    H--)E: after COMMIT, Custom Shipment Cancelled - a team payer's account and cost back

    W->>H: Picked - team_id = the warehouse, id
    H->>DB: SELECT custom_shipments WHERE id AND warehouse_id FOR UPDATE
    H->>DB: requested → picked, picked_by and at, the trail row

    S->>H: CostSet - account, cost
    H->>H: ask the account before the tx, team payer and requested or picked under the lock
    H->>DB: cost_revision + 1, the account and cost, a from = to trail row
    H--)E: after COMMIT, Custom Shipment Cost Updated - old and new sides

    W->>H: Handover - cost when the warehouse pays, resi
    H->>DB: picked → handed_over, the cost and resi, the trail row
    H--)E: after COMMIT, Custom Shipment Handed Over - the warehouse's cost
```

### *Barang Tidak Ketemu* — CustomShipmentMissingReport (P6 built 2026-11-19)

`inventory_v1/custom_shipment_missing_report.go`; tests `custom_shipment_missing_report_test.go`, race
`custom_shipment_missing_race_test.go` (raceaudit), perf `custom_shipment_missing_perf_test.go` (perfaudit); migration
`00059`. The shipping warehouse notes goods it cannot find on a parcel still Diminta
([missing-goods-leave-a-note-on-the-custom-shipment](../../business/custom_shipments/context_decision.md#missing-goods-leave-a-note-on-the-custom-shipment),
the dialog as drawn — [the-goods-missing-prototype-is-accepted](../../business/custom_shipments/context_decision.md#the-goods-missing-prototype-is-accepted)).

- **One trail row, nothing else**: a `custom_shipment_logs` row of kind `goods_missing` (from = to = requested, the
  warehouse's optional note ≤ 200 as its description) and its `custom_shipment_missing_lines`. The parcel's row is not
  written, no ledger, no event, no money — the status stays and the owning team decides (cancel, or wait). It may be
  recorded again while requested; each note is its own row.
- **Who**: the warehouse it ships from (`lockCustomShipment` as the shipper — the owning team and any other team read
  **NotFound**); only while `requested` (FailedPrecondition after the pick, the handover or a cancel).
- **The lines** (InvalidArgument, one sentence each): a line of this parcel, a line and rack once; a SAMPLE line names a
  rack its take drew this line's product from, at most what it drew there (`takeRackUnits` — `StockPickLocations`' own
  reading of the take's rack rows, extracted and shared), rack 0 only for a line the take recorded no rack for; a RESHIP
  line names no rack (broken units were never on one), at most the line's units.
- **What the readers see**: every trail row carries `kind` (STATUS / COST_EDIT / GOODS_MISSING; a cost edit and a note
  are both from = to) and a note's row its `missing` lines (code, name and the rack's code read at read time). The
  parcel's `goods_missing` is the **open** note — the latest while requested, absent once picked or cancelled — on
  Detail AND on every List row, for the team and the warehouse alike
  ([the-goods-missing-badge-is-on-both-lists](../../business/custom_shipments/context_decision.md#the-goods-missing-badge-is-on-both-lists)).
  No money in it: the warehouse's note reaches it unblanked, as the team reads it (a cost edit's row stays blanked).
- **Named reship units are gone** ([missing-reship-units-are-not-offered-again](../../business/custom_shipments/context_decision.md#missing-reship-units-are-not-offered-again)):
  once a noted reship is cancelled, the units its notes named — per line, the most any ONE note named — count against
  the restock line like a live reship's. The create's *units on live reships* (`reshipUnitsSent`) and the choices'
  `reshipLineFree` share `reshipItemLive` / `reshipItemGone` / `reshipItemHeld`, so the cap and the offer read one
  sum, under the restock row's lock; `ReshipLine.not_found` carries the gone units beside `already_sent`, and a refusal
  names them.
- **Lock order — no new order**: the note locks only the parcel row, Picked's and Cancel's lock, so a note racing the
  pick or the cancel queues and is judged on what committed (pinned ×12 each: no note after a pick or a cancel; a cancel
  after a note keeps the named units gone; a reship created after the cancel never reaches them).
- **Volume** (perfaudit, P2's 70 000 parcels with ~870 notes — every second requested parcel noted, one in four twice,
  one in fifty of the history), median wall, custom / generic plan:

| read | P2 | P6 |
| --- | --- | --- |
| the warehouse's queue (requested tab), page 1 | 1.8 ms (1.4), 3 queries | 4.1 ms (3.1), 5 queries — the open notes, one more for their lines |
| a selling team's requested tab | 1.8 ms | 3.9 ms (3.0), 5 queries |
| a page with no requested parcel (picked tab, handed over p50) | 1.8 ms · — | 2.1 · 7.9 ms, 3 queries — no note read |
| Detail of a noted parcel (2 notes), warehouse | 1.3 ms, 3 queries | 1.9 ms, 4 queries |
| MissingReport, one line | — | 6.2 ms, 9 queries |
| ReshipOptions, the 10 000-restock team with 333 noted lines, page 1 | 27–48 ms | 91 ms custom (≈25 ms of it JIT) / 33 ms generic, 3 queries |
| ReshipOptions' count, same run, P2 query vs P6 query (old/new/new/old) | 47.6 · 29.7 ms | 55.0 · 36.9 ms — inside the noise |

  The open notes read the trail's key (`custom_shipment_logs_shipment_idx`); a partial index on
  `kind = 'goods_missing'` measured 543 µs → 552 µs for a queue page — no gain, not added. No N+1; no rewrite.

```mermaid
sequenceDiagram
    participant W as Warehouse - pick page
    participant H as CustomShipmentMissingReport
    participant DB as Postgres - one tx
    participant S as Selling team

    W->>H: team_id = the warehouse, id, lines - item, rack, quantity, note
    H->>DB: SELECT custom_shipments WHERE id AND warehouse_id FOR UPDATE - anyone else NotFound
    H->>H: not requested → FailedPrecondition
    H->>DB: the parcel's lines - a sample's take racks too
    H->>H: a line twice, a rack the take did not draw, too many → InvalidArgument
    H->>DB: one custom_shipment_logs row - kind goods_missing, requested to requested
    H->>DB: its custom_shipment_missing_lines
    H-->>W: the parcel as the warehouse reads it - goods_missing set, no money
    S->>DB: List and Detail - goods_missing on the row, the note on the trail
    S->>S: Batalkan, or wait - a cancelled reship's named units never offered again
```

## Custom shipment tags (built 2026-12-01, backlog #192 — the backend; the screens are #193)

A custom shipment (*Kirim Paket*) carries **tags** from a list of its own, and the custom-shipment list filters by them
([custom-shipments-have-their-own-tag-list](../../business/custom_shipments/context_decision.md#custom-shipments-have-their-own-tag-list)
and its ⚠ rows, on the rules of
[orders-have-their-own-tag-list](../../business/order/context_decision.md#orders-have-their-own-tag-list) and
[custom-tags-are-shared-system-tags-are-the-admins-and-the-apps](../../business/inventory/restock_decision.md#custom-tags-are-shared-system-tags-are-the-admins-and-the-apps)).
It is the order tags' backend (selling rpc.md *Order tags*) on another domain: one list for every team
(`custom_shipment_tags`, database-schema.md *Custom shipment tags*), apart from the restocks' list above (`tags`, the
RestockTag* RPCs — untouched), the orders' and the products'. The messages are in
`proto/warehouse/inventory/v1/custom_shipment_tag.proto`, the RPCs on `CustomShipmentService`; the handlers are
`inventory_v1/custom_shipment_tag_*.go` and `custom_shipment_system_tag_*.go` on `custom_shipment_tags.go`.

| RPC | who (proto policy) | what |
| --- | --- | --- |
| `CustomShipmentTagList` | Root, Administrator, the selling Owner / Admin / CS, the warehouse Owner / Admin / Staff — CustomShipmentList's roles; a READ, so the admin team's monitor and an agent reach it | the list, the system's first then by name, `q` narrowing (any case, spaces folded, a typed % is text), paged (a picker asks one large page) |
| `CustomShipmentTagManageList` | Root, Administrator (a READ) | the same, each tag's `custom_shipment_count` (every team's) — what the delete's confirm says |
| `CustomShipmentTagCreate` | the List roles (a write: never a monitor) | a **custom** tag; a name that exists, any case, answers THAT tag with `created` false — never a twin |
| `CustomShipmentTagSystemCreate` | Root, Administrator | a **system** tag, same answer for a name that exists |
| `CustomShipmentTagRename` | Root, Administrator | a name another tag carries → AlreadyExists; an app's tag → FailedPrecondition |
| `CustomShipmentTagDelete` | Root, Administrator | takes it off every parcel and says how many (`custom_shipment_count`); an app's tag → FailedPrecondition |
| `CustomShipmentTagAdd` / `Remove` | the List roles (not a monitor) | a **custom** tag on / off a parcel the caller's team is a side of — another team's is NotFound; a system tag → PermissionDenied |
| `CustomShipmentSystemTagAdd` / `Remove` | Root, Administrator | an admin's **system** tag on / off, naming a side as `team_id`; a custom tag → InvalidArgument; an app's tag → FailedPrecondition |

- **The two sides** are the columns Detail's scope reads (`customShipmentForWire`): the owning selling team
  (`team_id`) and the parcel's warehouse (`warehouse_id` — the one it ships from or, for a supplier's reshipping, the one
  it comes to), so an INBOUND parcel is tagged by the warehouse receiving it. The root team is neither side of any parcel
  (NotFound): Root and the Administrator name a side, which the root-team bypass lets them — no server-side lookup.
  `TestCustomShipmentTags_ThroughTheInterceptor` mounts the register behind the real validator and access interceptor:
  each of the six team roles on its side tags the outbound parcel (and the inbound one), the monitor reads the list and is
  refused every write, another team's member is NotFound, the team roles are refused the admins' acts.
- **Every status**: a tag goes on and comes off a requested, picked, handed-over or cancelled parcel and an on-the-way,
  arrived, received or lost inbound one alike. A put-on already on, or a take-off not on, is no change; both answer the
  parcel's tags after. Who put a tag on is kept on its row (`added_by_user_id`, `added_by_is_override`); no trail row, no
  event.
- **Why the admin acts are their own messages**: inside a team scope `GetCallerRole` answers the scope's role, so a
  handler cannot tell Root from a team's owner; the platform roles are the proto's `request_policy` on separate
  requests, and the interceptor refuses everyone else before the handler runs.
- **No app tags yet** (the ⚠ row *app tags*): `app_task` is kept as the restocks' and products' lists keep it and is
  `''` on every tag; one with a task would be locked for everyone (`TestCustomShipmentTag_AnAppsTagIsLockedForEveryone`
  writes one straight in to pin it).

```mermaid
sequenceDiagram
    participant U as a side's user
    participant H as CustomShipmentTagAdd
    participant DB as custom_shipments / custom_shipment_tags / custom_shipment_tag_links
    participant D as CustomShipmentTagDelete (admin)
    U->>H: team, parcel, tag
    H->>DB: the parcel has the team as team_id or warehouse_id? (else NotFound)
    H->>DB: SELECT tag … FOR KEY SHARE (gone → NotFound)
    H->>H: custom? (system → PermissionDenied)
    H->>DB: INSERT custom_shipment_tag_links … ON CONFLICT DO NOTHING
    H-->>U: the parcel's tags
    D->>DB: SELECT tag … FOR UPDATE — waits for a put-on in flight
    D->>DB: DELETE its links (the count), DELETE the tag
```

**Reads carry tags.** `CustomShipment.tags` (38), the system's first then by name, on the list's rows
(`withCustomShipmentTags`, ONE statement per page on the link's key) and on every single-parcel answer —
`customShipmentForWire`, so Detail and the writes that answer a parcel carry them too. No money in a tag: both sides read
them whole; the warehouse's rows still carry no seller money under the filter (pinned on the response's data).

**The list filter.** `CustomShipmentListFilter.tag_ids` (6, at most 50): none = any tag or none; several = a parcel
carrying **ANY** of them, as `EXISTS (SELECT 1 FROM custom_shipment_tag_links cstl WHERE cstl.custom_shipment_id =
custom_shipments.id AND cstl.tag_id IN ?)` inside `customShipmentListScope` — so the count and the page read one set and
every status tab narrows with the rows (`TestCustomShipmentTagFilter_TheRowsAndTheTabCountsAgree`: the root team, both
sellers, both warehouses and a warehouse's incoming list × five picks, over every page). With no pick the list's count
and page SQL are **byte-identical** to before (200 statements captured before and after the change — five readers ×
every filter × two pages — one sha256).

**Volume** (`custom_shipment_tags_perf_test.go`, perfaudit: 60 000 parcels, 51 900 links; the busy seller 900, the busy
warehouse 950, a small seller 107): every list case 13–30 ms median wall on a shared host; the unfiltered page adds one
statement (the page's tags, ~1 ms wall, 0.04 ms in the database). A rare tag's count is driven from the tag by the pure
index `custom_shipment_tag_links_tag_idx` (5.9 → 0.78 ms, the warehouse 4.7 → 0.57 ms); a common tag's count reads the
reader's own scope (25–31 ms for 30 000–35 000 parcels, as the unfiltered count). For the small seller with a common tag
(a third of every team's parcels) the planner hash-joins that tag's 20 000 links (count 6.7 ms, page 11.7 ms); an
`OFFSET 0` fence inside the EXISTS (`TestPerf_CustomShipmentList_TagFilterFence`, measure-only) brings that case to
3.3 / 2.9 ms but costs the big readers 4–40× (a rare tag's count 1.1 → 43 ms), so the filter is built unfenced, as the
order list's.

**Races** (`custom_shipment_tags_race_test.go`, raceaudit): eight creates of one new name in two spellings from both
sides → one tag, one `created`; eight put-ons of one tag on one parcel from both sides → one row, every call answered; a
put-on against a delete, both orders (10 / 10) → never a row left on a deleted tag; two renames onto one name → one
lands, the other AlreadyExists.

## Restock resolutions and the inbound parcel (backlog #101 P1 — backend built 2026-11-20)

[a-restock-problem-is-settled-by-resolution-rows](../../business/inventory/restock_decision.md#a-restock-problem-is-settled-by-resolution-rows),
[a-suppliers-reshipping-comes-in-as-a-custom-shipment](../../business/custom_shipments/context_decision.md#a-suppliers-reshipping-comes-in-as-a-custom-shipment)
(each with its 🔄 lines); the API shaped on the accepted prototype's
([the-restock-resolutions-prototype-is-accepted](../../technical/frontend/restock_decision.md#the-restock-resolutions-prototype-is-accepted)).
Proto `restock_resolution.proto` (messages) + `restock_request.proto` (2 RPCs, `RestockRequest` 53–57, filter
`settled`) + `custom_shipment.proto` (5 RPCs, kind `SUPPLIER_RESHIPPING`, statuses 5–8, `direction`); events 413
`RestockRefunded`, 414 `CustomShipmentReceived`. Migration `00060_restock_resolutions.sql`. Code: `restock_resolutions.go`
(shared), `restock_resolution_create.go`, `restock_request_settle.go`, `custom_shipment_inbound.go` (the parcel's
create + state machine), `custom_shipment_{resi_set,prices_set,mark_lost,arrive,receive}.go`.

| RPC | Who (request policy) | Moves | Notes |
| --- | --- | --- | --- |
| `RestockRequestService.RestockResolutionCreate` | Root, Administrator, selling Owner / Admin / CS (`selling:all`) — the restock's OWN team (another reads NotFound); a write, never a monitor | — | one row on a restock that is **LOST**, or **ACCEPTED** carrying *Barang kurang* / *Barang rusak*, or already settled (it stays settled); anything else FailedPrecondition. **REFUND**: `refund_amount` > 0 and `finance_account_id` one of the team's ACTIVE accounts (asked before the tx, as a transfer's shipping); after commit `RestockRefunded`. **RETURN**: `custom_shipment_id` = an existing, not-cancelled RESTOCK_RESHIP of this restock not yet a row; never on LOST. **RESHIPPING**: `reshipping` = the inbound parcel, created in the same tx. Each type carries its own fields only (InvalidArgument). `idempotency_key` unique per restock: a reuse is AlreadyExists |
| `RestockRequestService.RestockRequestSettle` | the same | — | *Tandai Selesai*: `settled_at` / `settled_by_user_id` / `settled_by_is_override` set and the problem tags off, one tx; once (a second FailedPrecondition); only on what takes resolutions. No row required |
| `CustomShipmentService.CustomShipmentCreate` + `resolution` | unchanged | — | a RESTOCK_RESHIP with `resolution` set is ALSO the restock's RETURN row — the row and its link written in the create's tx (the restock row already locked); a SAMPLE with it InvalidArgument; the same eligibility (not on LOST) |
| `CustomShipmentResiSet` | the selling roles; the owning team | on_the_way, kept | the resi until Tiba; a trail row `resi_edit` (`JNE-1 → JNE-2`, read whole by both sides) |
| `CustomShipmentPricesSet` | the selling roles; the owning team | on_the_way / arrived, kept | the seller's price per line until Terima; the parcel's total re-summed; a trail row `price_edit` (`WG-1 Rp 9.000 → Rp 9.500`) BLANK for the warehouse. Moves no money |
| `CustomShipmentMarkLost` | the selling roles; the owning team | on_the_way → lost | a reason; nothing moves |
| `CustomShipmentArrive` | Root, Administrator, warehouse Owner / Admin / Staff; the warehouse it comes to | on_the_way / lost → arrived | Tiba: the courier's charge at the door NOTED (`shipping_cost`, `charge_note` — its note optional, #146); no event, no money |
| `CustomShipmentReceive` | the warehouse roles; the warehouse it comes to | on_the_way / arrived → received | Terima — below |

**Terima** (`custom_shipment_receive.go`, one `StockTransaction`): per line `received` (broken included, ≤ the line),
`broken` (≤ received), `rack_id` (required when good units remain; a rack of THIS warehouse — another's NotFound); every
line once. The GOOD units are a stock-in through `inventory_mutations.PostRestock` at the **seller's typed price** (a batch
per line, the parcel's supplier on it), its `inventory_transactions.id` written to `restock_custom_shipments`; an
all-broken / empty count writes none. The charge is FINAL here (replaces Tiba's). Short or broken units **reopen** the
restock: the settled mark lifted, and on an ACCEPTED restock *Barang kurang* (short) / *Barang rusak* (broken) back on
(`putAppTags`); a LOST restock's reopen is the mark alone (it carries no problem tag, so it is listed under Hilang again).
After commit `CustomShipmentReceived` (414, `custom-shipment-received:<id>`): `door_charge` → liability posts a
`custom_shipment_fee` keyed by the parcel (the selling team owes the warehouse), 0 posts nothing.

**Reads.** `RestockRequestDetail` carries `resolutions[]` (oldest first, each with its parcel and stock-in) and
`resolution_count`; a REFUND's amount and account are UNSET / 0 for the receiving warehouse
(a-warehouse-sees-no-seller-money). Every restock row carries `settled_at_unix` / `settled_by_user_id` /
`settled_by_is_override`; `RestockRequestList` rows their `resolution_count` (one grouped statement per page,
`withResolutionCounts`). `RestockRequestListFilter.settled` (UNSPECIFIED as before · SETTLED · UNSETTLED) narrows the
list's one predicate (`restockListScope`) — the seller's Hilang tab is `status = LOST, settled = UNSETTLED`, so a settled
lost restock leaves it and stays under Semua; the problem filter needs nothing (settling takes the tags off). The parcel
reads carry `direction`, the inbound steps' actors and times, `charge_note`, `lost_reason`, `resolution_id`, and (inbound)
`transaction_id` = the Terima's stock-in; an inbound line its `price_unit` (UNSET for the warehouse), `received`,
`broken`, `rack_id`. `CustomShipmentListFilter.direction`: unasked, the selling team and root read both ways and a
WAREHOUSE reads OUTBOUND only (its queue as before); INBOUND is the warehouse's incoming list.

**Money.** A REFUND is never typed in financial_account (restock-is-never-typed-by-hand): `RestockRefunded` (413,
`restock-refunded:<resolution id>` — one per row, so a redelivery or republish posts once) → the restock listener posts a
`restock` row INTO the named account, `Restock #<id> refund` — the cancel's path. The reshipping's price moves no money.

**Lock order** (audits/services/inventory_service/concurrency/lock-order.md): the RESTOCK row first for every resolution
write, the settle and an inbound Terima, then the parcel row, then the ledgers — a settle and a reopening Terima are judged
one after the other.

**Performance** (perfaudit). `TestPerf_RestockRequestListResolutionCounts` — the problem book's 50 000 restocks with
29 166 resolution rows: the list goes 6 → 7 statements; the counts' read is an index-only scan on
`restock_resolutions_restock_key` for a page of 20 (0.05–0.09 ms executed) and a bitmap scan on it for 200 (0.16–0.21 ms);
median walls 8.5–20 ms, the same as `TestPerf_RestockRequestListProblemCounts` in the same session (no resolution read
to speak of). `TestPerf_CustomShipmentList` (70 000 parcels) with the direction predicate and the links' read: the
warehouse queue 4.0 ms / 2.7 ms generic (P6: 4.1 / 3.1), its *all* page still the count's seq scan it was (12–14 ms, the
OR predicate unchanged in shape). No index added, no audit file.

```mermaid
sequenceDiagram
    participant S as Selling team
    participant I as Inventory
    participant FA as financial_account
    participant W as Warehouse
    participant L as liability

    S->>I: RestockResolutionCreate REFUND - amount, account
    I->>I: lock restock, eligible, insert row
    I-->>FA: RestockRefunded 413 - restock row INTO the account
    S->>I: RestockResolutionCreate RESHIPPING - lines, courier
    I->>I: lock restock, row, inbound parcel on_the_way, link
    S->>I: RestockRequestSettle - mark set, problem tags off
    W->>I: CustomShipmentArrive - door charge noted
    W->>I: CustomShipmentReceive - good on a rack, broken, short
    I->>I: lock restock, lock parcel, stock-in at seller price, link tx, reopen if short or broken
    I-->>L: CustomShipmentReceived 414 - custom_shipment_fee, team owes warehouse
```

**The Riwayat's rows (backlog #101 P2, built 2026-11-20 — the owner's 🔄 A on
[a-restock-problem-is-settled-by-resolution-rows](../../business/inventory/restock_decision.md#a-restock-problem-is-settled-by-resolution-rows)).**
Each resolution, each *Tandai Selesai* and each reopen writes ONE `restock_logs` row in its own transaction — never
rewritten, so settled → reopened → settled reads three. The row keeps the restock's status (from = to, as an edit's) and
is told apart by its stored word (`resolution recorded` / `settled` / `reopened`), read onto the wire as
`RestockLog.kind` (`RestockLogKind` RESOLUTION / SETTLED / REOPENED; UNSPECIFIED on every other row, and never read off a
row that changed the status). What it names rides `restock_log_changes` (migration `00061` widened its field CHECK and
its line CHECK): a RESOLUTION row one `RESOLUTION` change (`after` = the `restock_resolutions.id` — the row's money stays
in `resolutions`, so a warehouse reader is answered none); a REOPENED row `PARCEL` (the inbound parcel) and, per product,
`PARCEL_SHORT` / `PARCEL_BROKEN` (the units). Writers: RestockResolutionCreate and CustomShipmentCreate's `resolution`
(after the row), RestockRequestSettle (at the mark's instant), CustomShipmentReceive (only when the count LIFTS the mark;
its actor the counting member). The step overrides the lists read (`restockStepOverrides`) skip them — they keep the
status. `inventory_v1/restock_settlement_log.go`; tests `restock_settlement_log_test.go`.

## Stock lives on the decided ledgers — and what that changes about reads

Every reader reads the ledgers ([database-schema.md § The decided ledgers](../../database-schema.md#the-decided-ledgers-00025-00026)),
and nothing reads the dropped `stock_*` tables. One idea explains most of the surprises:

> **A rack row counts units of ONE product on ONE rack; a batch counts units of ONE delivery. Neither knows the other.**

- **Where** a product sits is `product_placements` (one row per product per rack, its count after every change in
  `product_placement_logs`). `StockList`, `WarehouseStockList`'s on hand, `ProductPlaces`, `PlacementList`, `RackList`'s
  stock slice, `RackStock` and `RackHistory` read these.
- **What it is worth** is `batches` (price, units, value — `stock_valuation` is the truth). `StockAvailability`,
  `StockCost`, the batch and cost-layer reads and every owner read use these; the owner is `batches.team_id`.
- **No row carries both**, so a product's history without a batch reads the rack rows and with one reads the batch's
  rows — each naming the rack its transaction moved the product on ([below](#a-batchs-history-names-the-rack-each-row-moved-on-backlog-47));
  a batch's "racks" are where it was put away when it was minted
  ([a-batch-shows-the-racks-it-was-put-on](../../business/inventory/batch_decision.md#a-batch-shows-the-racks-it-was-put-on)).
- **There is no unplaced pile** ([there-is-no-unplaced-pile](../../business/inventory/restock_decision.md#there-is-no-unplaced-pile)):
  every unit is on a rack, and a request naming "unplaced" is refused.
- **"Last counted"** is the later of the newest `adjustment` rack row (a recount writes one even when it finds the rack
  exact) and the last FINISHED stock count that held a row there — a count writes nothing on a rack it found exact.

### A batch's history names the rack each row moved on (backlog #47)

`StockHistory` narrowed to a batch (`filter.batch_id` — the batch page's Riwayat) read `0` as every row's `rack_id`, so the
screen's Rak said *Unplaced* on every row. Built 2026-11-13: `ledger_history.go` `batchRackJoin` reads each batch row's
rack from the rack rows (`product_placement_logs`) of the SAME transaction, for the batch's product, in the same
warehouse, on the same side (units in ↔ units in).

| case | what the row reads |
| --- | --- |
| one rack (a recount, a sample, a correction, a take off one shelf) | that rack |
| several racks, and their rows add up to this batch row (a put-away over two racks, a one-batch take off two) | **one row per rack**, as `RackHistory` and the product's history show it — the rack's units, the batch's count after that part, the value shared by units; a part past the first is keyed `(part − 1) << 48 \| batch_logs.id` (unique on the page, never another row's id) |
| several racks drawn by several batches in one transaction (a take over two batches, a transfer's layers) | the row whole, on the transaction's **first** rack row — which rack fed which batch is not recorded (the accepted prototype draws a take on its first shelf) |
| no rack row — a price correction, a row under no transaction | `0`; the screen says *Unplaced* only then |
| a move | writes no batch row ([a-move-writes-two-rack-rows-and-no-batch-row](../../business/inventory/placement_decision.md#a-move-writes-two-rack-rows-and-no-batch-row)), so it is never in a batch's history |

The count pages over the parts too. The batch page names each rack from the warehouse's rack list (`useRackCodes`), so a
rack the product has left since still reads by its code. Tests: `stock_history_batch_racks_test.go`, the received-count
correction's history row (`TestRestockReceivedCountCorrect_TheBatchHistoryShowsTheCorrection`), story
`Pages/Inventory/Batches/BatchDetail › History names each rack`.

**Performance** — still 2 statements; one indexed lateral per batch row (`product_placement_logs_transaction_idx`) for
the count and the page. `TestPerf_StockHistory_ABatchsRacks` (`-tags perfaudit`): one batch with 3 000 takes (2 000 off two
racks) → 5 001 rows, 305 000 rack rows: page 1 **1.9 → 13.9 ms** median (the count 14 ms, the page 3 ms), page 100
**12 → 58 ms** (two ≈ 30 ms statements — the page walks every row before it, as `refExpr` already did). Under every audit
threshold; no index helps (the lookup is already an index probe) — History row in
[OwnerStockHistory.md](../../../audits/services/inventory_service/performances/OwnerStockHistory.md).

### A product's history names each row's batch and every kind (backlog #142, #143)

`StockHistory` WITHOUT a batch — the warehouse product page's Stock History, its Placement History (kind `MOVE`; kinds
`RECEIVE` + `MOVE` since #158 — [below](#several-kinds-in-one-read--stockhistoryfilterkinds-backlog-158)) and its
last stock-take (kind `ADJUST`, one row) — read `0` as every row's batch, since a rack row (`product_placement_logs`)
carries none; it folded an order's units coming back into `RETURN` and a broken or found unit into `ADJUST`, and it never
listed a price correction, which writes a batch row and no rack row
([revaluation-and-opname-are-transaction-types](../../business/inventory/transaction_decision.md#revaluation-and-opname-are-transaction-types)).
Found by the acceptance check of [transaction.md](../../acceptances/inventory/transaction.md) *open stock history*
(givens 1–4). Built 2026-11-27: `stock_history.go` `productHistory`; `ledger_history.go` `rackBatchJoin`,
`placementBatchSelect`, `priceCorrectionSelect`, `moveBatchExpr`, `kindOf`, `kindsWhere`.

The rack rows stay the backbone — the units, the rack's count after, who, the rack and the order are what they were —
and each now names THE BATCH ITS UNITS CAME FROM, read from the batch rows (`batch_logs`) its transaction wrote for the
same product in the same warehouse, of the same change type, on the same side (units in ↔ units in — a cancel's rows are
its take's reversed under the same transaction, so only the side tells them apart). The mirror of #47's `batchRackJoin`,
set-based: ONE pass over the product's batch rows in the warehouse, grouped per transaction, change type, side and
batch, hash-joined to the rack rows (a lookup per rack row ran for every row of the product before the page was cut).

| case | the row's batch (`StockMovement.batch_id`) |
| --- | --- |
| the transaction's batch rows on that side are ONE batch (a take off one batch, a put-away over two racks, a sample, a damaged unit) | that batch |
| several batches that add up to this rack row (the transaction's only rack row of the product on that side — a take crossing from one batch into the next) | **one row per batch**, each with its batch's units and the rack's count after that part; a part past the first is keyed `((part − 1) << 48) \| id`, as #47 keys a batch row's parts |
| several batches that do not add up (several racks drawn by several batches — which rack fed which batch is not recorded) | `0` — the screen says `—` |
| a MOVE — it writes no batch row ([a-move-writes-two-rack-rows-and-no-batch-row](../../business/inventory/placement_decision.md#a-move-writes-two-rack-rows-and-no-batch-row)) and a rack never knows its batches | the warehouse's ONLY batch of the product up to the move (its owner's batches here minted at or before it) — every unit on any rack was that batch's; `0` (`—`) once it held two. One probe on `batches_last_price_idx` per move on the page |
| a row under no transaction, or one that moved no unit (a rack an exact recount found right, #211) | `0` (`—`) |
| a PRICE CORRECTION (#143, given 4) | joined in by `UNION ALL` — only when no kind, or `REVALUATION`, is asked: its batch, rack `0`, the batch's units left as the count after, `price_unit_before` / `price_unit_after` / `value_change` (`priceExprs`); keyed `(1 << 47) \| batch_logs.id`. The page draws *Price corrected · from → to*, why and who (`priceChangeOf`, `features/inventory/queries.ts` — no read added) |

The page is ordered newest first by time (its rows come from two logs whose ids do not compare): within one instant a
price correction above the rack rows, the rack rows by id, a row split over batches by its parts. The count covers the
parts and the price rows. Still two statements (the count, the page); the reference, override stamp, a sample's recipient
and a move's batch are read for the page's rows only. A batch's history (`filter.batch_id`, #47) and a rack's
(`RackHistory`) read as before — they gain only the kinds below.

**The kinds** — `inventory.v1.MovementKind`, additive (`kindOf` names a row, `kindsWhere` filters):

| value | a row of | warehouse screens (`kindLabel`) | product pages (`transactionLabel`) |
| --- | --- | --- | --- |
| `RECEIVE` 1 | `restock` | Received · Diterima | Restock · Restok |
| `ADJUST` 2 | `adjustment`, `lost`, `restock_correction`, `transfer_correction` — the filter also reaches `broken` and `found` | Counted · Dihitung | Adjustment · Penyesuaian |
| `TRANSFER_OUT` 3 / `TRANSFER_IN` 4 | `transfer_out` / `transfer_in` | Transferred out / in · Ditransfer keluar / masuk | Transfer out / in · Transfer keluar / masuk |
| `PICK` 5 | an `order` row taking units (change < 0) | Picked · Diambil | Order · Pesanan |
| `MOVE` 6 | `move` (rack rows only) | Moved · Dipindahkan | Shelf move · Pindah rak (a move writes no batch row, so the owner's ledger never holds one) |
| `RETURN` 7 | `return` (a buyer's return put back) — the filter also reaches an order's units coming back | Returned · Dikembalikan | Return · Retur |
| `SAMPLE` 8 | `sample` | Sample · Sampel | Sample · Sampel |
| `REVALUATION` 9 | `revaluation` (a price correction; batch rows only) | Price corrected · Harga dikoreksi | Price corrected · Harga dikoreksi |
| `CANCEL` 10 *(#143)* | an `order` row giving units back (change > 0 — the order cancelled or its take rolled back) | Cancelled · Dibatalkan | Return · Retur |
| `BROKEN` 11 *(#143)* | `broken` (units found damaged — Stock Adjust *damaged*, a damage report, a count) | Broken · Rusak | Adjustment · Penyesuaian |
| `FOUND` 12 *(#143)* | `found` (units found — a found report approved, a count's find) | Found · Ditemukan | Adjustment · Penyesuaian |

The kinds #143 split out find their own rows as filters; the kinds they were split from keep the reach they had —
`ADJUST` still finds a broken and a found row (the warehouse product page's *last stock-take* reads it), `RETURN` still
finds a cancel — so no existing filter answers differently. **`OwnerStockHistory` and `DiscoverStockHistory` keep
their old kinds**: the selling product page and Discover's Riwayat Stok answer a cancel as `RETURN` and a broken or a
found unit as `ADJUST`, exactly as before (`productPageKindOf`, `owner_stock_history.go` — folded in their handlers,
not in the warehouse's read): their decisions name no word for the new kinds
([the-product-history-names-the-transaction](../../technical/frontend/products_decision.md#the-product-history-names-the-transaction),
[stock-history-is-everyones](../../technical/frontend/products_decision.md#stock-history-is-everyones),
[the-discover-history-names-no-batch](../../technical/frontend/products_decision.md#the-discover-history-names-no-batch)).

Tests: `stock_history_product_batches_test.go` (`TestStockHistory_AProductsRowsNameTheirBatch`,
`TestStockHistory_AProductsRowSplitsOverItsBatches`, `TestStockHistory_AProductsKindsAreEachTheirOwn`),
`stock_history_batch_test.go`, `product_pages_old_kinds_test.go` (`TestOwnerStockHistory_KeepsItsKinds`,
`TestDiscoverStockHistory_KeepsItsKinds`); stories `Pages/Inventory/Products/WarehouseProduct › Stock History · batch and
kind`, `Features/Inventory/MovementTable › Each Kind By Its Own Word` and `› The Product Pages Keep Their Words`.

**Performance** — the batch naming walks every rack row of the product before the page is cut, and
`product_placement_logs` had no index on the product: inventory `00064` adds `product_placement_logs_product_idx ON
product_placement_logs (product_id, transaction_id, warehouse_id)`, a pure index
([a-pure-index-is-added-without-asking](../../technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)).
Figures, the index trial (A / C rejected, E chosen) and what is left:
[StockHistory.md](../../../audits/services/inventory_service/performances/StockHistory.md).

### Several kinds in one read — `StockHistoryFilter.kinds` (backlog #158)

The warehouse product page's **Placement History** read `StockHistory` with kind `MOVE` alone, so a restock's receipt
onto a rack never showed there, while [transaction.md](../../acceptances/inventory/transaction.md) given 6 (*open
placement history*) reads the tab as *"the put-aways and the moves between racks"* — then 1: *"a row: received onto rack
A, +10, with who and when"*. The rack page's *Hanya penempatan* lens already reads both (`RackHistoryFilter.kinds`,
`PLACEMENT_KINDS = [RECEIVE, MOVE]`). Built 2026-11-28: `StockHistoryFilter.kinds` (6, `repeated MovementKind`, at
most 8) beside the one `kind` (2):

| asked | answers |
| --- | --- |
| neither | every kind, as before (the Stock History tab) |
| `kind` alone | that kind alone, as before (the last stock-take asks `ADJUST`) |
| `kinds`, or `kind` and `kinds` | the rows of ANY kind named (`askedKinds`: the two together, `UNSPECIFIED` dropped, a kind named twice once) — Placement History asks `kinds` `RECEIVE` + `MOVE` in ONE request |
| `REVALUATION` among them | the price corrections too (they answer no other kind) |

Both reads take it — without a batch (`productHistory`) and narrowed to one (`batchHistory`; a move writes no batch row,
so `RECEIVE` + `MOVE` there is the batch's receipts). Same readers and fields as before (no policy change).
**Performance:** with several kinds the rack rows' filter is an OR, from which the planner does not derive the batch
side's narrowing as it does from one kind's equality — it kept every batch row of the product and nested-looped them
against the rack rows (78 ms on the perf seed). The kinds asked are therefore also put on the batch rows
`rackBatchJoin` reads (`rackBatchJoinOfKinds`, `ledger_history.go` — the same rows: a batch row joins only a rack row
of its own change type and side, and every kind is decided by those two; with no kind asked the SQL is byte-identical).
`TestPerf_StockHistory_PlacementKinds` (`-tags perfaudit`, `perfProductHistory`'s seed, old → new → new → old in one
process): `MOVE` alone 13.4 / 12.3 ms (HEAD 12.7 / 11.4), `RECEIVE` + `MOVE` **13.8 / 12.6 ms** (78 / 76 ms before the
batch-side kinds), 2 statements each; the unfiltered page and the last stock-take unchanged
([StockHistory.md](../../../audits/services/inventory_service/performances/StockHistory.md) History).
Tests: `stock_history_kinds_test.go` (`TestStockHistory_PlacementKindsAreTheReceiptAndTheMoves`,
`TestStockHistory_ABatchsHistoryTakesSeveralKinds`); story `Pages/Inventory/Products/WarehouseProduct › Placement
History · put-aways and moves`.

### A stock-take counts a RACK (#139) — provisionally, as an `adjustment`

`StockAdjust`'s recount survives the cut-over as a provisional `adjustment` transaction — its found is a found request
now, § Found stock waiting for approval (the one-rack
`StockOpname` is retired; damaged and lost are a shelf report on the register — § Broken, lost, and found)
([old-shelf-corrections-move-onto-the-ledgers-provisionally](../../technical/stock/design_decision.md#old-shelf-corrections-move-onto-the-ledgers-provisionally));
every choice the port made is open in [adjustment_clarify.md](../../business/inventory/adjustment_clarify.md). The
request must say which rack it counted — a required `oneof`, re-checked by the handler — and "unplaced" is refused.

```mermaid
sequenceDiagram
    participant W as Warehouse manager
    participant H as StockAdjust - recount
    participant DB as Postgres - one tx
    W->>H: product, rack A-01-3, counted 37
    alt no rack named, or unplaced
        H-->>W: InvalidArgument
    else a rack of this warehouse
        H->>DB: lock the owner's batches of the product, then the rack row
        alt counted below the rack
            H->>DB: adjustment tx - the shortfall off the rack, and off the batches oldest first
        else counted above
            H->>DB: adjustment tx - a batch minted at the owner's newest price here, onto the rack
        else exact
            H->>DB: adjustment tx - a 0 rack row, so the rack reads as counted
        end
        H->>DB: the warehouse's total after, read back, COMMIT
        H-->>W: Movement - the rack's change and count after, plus the warehouse total
    end
```

Correcting one rack leaves the product's other racks **exactly as they were**. Damaged, lost and found name a batch
and take from or return to it; a damaged or lost unit is owed to its owner inside the transaction and written off to
expense after it (§ Broken, lost, and found).

### Reading a rack, and why it needs another service (#138)

`RackStock` answers the question a person standing at a shelf actually has: **what is on THIS rack, and
how much of each**. It is the mirror of `StockList` — that one sums a product *across* its racks
("how much of X does this warehouse hold"), this one reads a single rack.

Two things it refuses to conflate:

- **Another warehouse's rack is NotFound, never an empty shelf.** If "not yours" looked like "nothing
  on it", a probe could map another warehouse's rack ids by which came back empty.
- **A line counted to zero is not on the rack.** A level can fall to 0 without being deleted (a
  stock-take zeroing a shelf), and listing it would show a product that is not there.

**It returns product ids only — never names.** That is not laziness, it is the service boundary: a
warehouse holds **other teams' goods** (a selling team's restock puts its product on this shelf), so
the ids belong to catalogues `inventory_service` does not own, and inventing a name for them would be
guessing. The caller resolves them through `product_service`'s **`ProductByIds`** — added for exactly
this, and the reason the §4 question ("whose product is in whose warehouse") had to be settled before
this screen could exist. Two things that decision is honest about: it is **new exposure for warehouse
roles**, and *"only what it holds"* is **not enforced** and cannot be by `product_service`, which
does not know what any warehouse holds.

### A warehouse reads a shelf in units (2026-11-12)

🔄 **Reversed 2026-11-20 (backlog #109)** — the owner's acceptance gives `warehouse:all` a rack's *each product with its
units and value* ([inventory/placement.md](../../acceptances/inventory/placement.md) given 11, the 🔄 2026-11-20 line of
[a-warehouse-sees-ready-value-but-a-shelf-only-units](../../business/analytic/rpc_provide_decision.md#a-warehouse-sees-ready-value-but-a-shelf-only-units)).
`shelfInUnits` is deleted: `RackDetail` and `RackStock` give EVERY reader the money — the summary's `total_value` and
`unknown_cost_products`, each line's `unit_cost`, `cost_known` and `value`, all set (a 0 included) — a warehouse role as
Root, the Administrator and the monitor. The fields stay `optional` (the wire is unchanged); the rack page draws them
where sent, so a warehouse sees *Harga/pcs · Nilai*, the tile's value and a phone block's price line again. Performance:
a warehouse's read runs `unitCosts` again — 4 statements for `RackDetail`, one more per `RackStock` page — exactly the
other readers' unchanged cost. The rack LIST stays counts (given 8). Tests `TestRackDetail_EveryReaderIsGivenTheShelfsValue`,
`TestRackDetail_AnEmptyShelfIsAZeroForEveryReader`, `TestRackStock_EveryReaderIsGivenEachLinesPriceAndValue`; stories
`RackDetail / Shelf` *A warehouse reads the value* (+ phone). The text below is the 2026-11-12 state, kept as the record.

[a-warehouse-sees-ready-value-but-a-shelf-only-units](../../business/analytic/rpc_provide_decision.md#a-warehouse-sees-ready-value-but-a-shelf-only-units):
at the **placement level** — a rack and what sits on it — a caller acting with a warehouse role is given **units only**,
no unit price and no value. Who that is is the Analytic stock metrics' warehouse reader: `shelfInUnits(ctx)`
(`rack_mapper.go`) = `isWarehouseRole(san_auth.GetCallerRole(ctx))`. Root or the Administrator from outside the
warehouse and the admin team's monitor hold no role there (`ROLE_UNSPECIFIED`) and keep every figure; a Root who is a
member of the warehouse reads as that member.

| read | a warehouse gets | everybody else | performance |
| --- | --- | --- | --- |
| `RackDetail` | `RackSummary.total_value` and `unknown_cost_products` **unset** (`optional` since this change — absent, never 0) | both set, a 0 included (an empty shelf is Rp 0 to Root) | the warehouse's read skips `unitCosts` (the batches aggregate): 3 statements instead of 4; the others' read unchanged — nil cost |
| `RackStock` | each `RackStockLine`'s `unit_cost`, `cost_known`, `value` **unset** (`optional`) | all three set, `cost_known` false and `value` 0 for an unknown cost | the warehouse's read skips `unitCosts`: one statement fewer per page; the others' unchanged — nil cost |
| unchanged — units already | `RackList` (STOCK slice: stock and product counts), `RackHistory` (rack rows carry no price), `PlacementList`, `BatchPlacementList`, `ProductPlaces`, `StockPickLocations`, `OpnameRackList` / `OpnameRackCount` | | |

No read at this level sorts by value, so there is no sort to refuse. The rack page draws the money only where the read
sent it (the tile's value line, *Harga/pcs* and *Nilai*, a phone block's *Rp … × 12 … Rp …*). Tests:
`rack_detail_test.go`, `rack_stock_test.go`; stories `RackDetail / Shelf`; e2e `the_warehouse_reads_a_shelf_in_units.spec.ts`.

### Moving stock inside a warehouse (#136)

A move is `RackMove` (below) — `StockMove`, `StockReceive`, `StockTransfer`, `StockPick` and `StockReturn` are gone:
goods come in by a restock, move between racks by `RackMove`, leave for an order by `OrderTransactionCreate`, and go to
another warehouse by a warehouse transfer. **A rack that still holds stock cannot be deleted** (#138) —
`FailedPrecondition`, empty it first; the check sums its `product_placements` rows, because `RackDelete` is a soft delete
and the FK never fires. **Nor can a rack a stock count holds** ([a-rack-a-count-holds-cannot-be-deleted](../../business/inventory/opname_decision.md#a-rack-a-count-holds-cannot-be-deleted)): the rack row is
locked `FOR UPDATE` first, then `RefuseRackCounted` reads, in a statement of its own, an open snapshot row on it or an
active `all` count. A count's plan locks its rack rows `FOR SHARE OF pp, p`, so the two queue: the delete is refused, or
the count re-checks `deleted_at` and leaves the rack out (`TestRace_RackDelete_RacingACountPlan`,
`TestInterleave_RackDelete_ThePlanLeavesTheDeletedRackOut`).

### `RackMove` and `RackSample` — on the decided ledgers

The placement decisions ([placement_decision.md](../../business/inventory/placement_decision.md)) give a rack two writes
of its own, both opened from Rack detail: **Move Goods** — staff reorganizing space, from one rack to one or more — and
**Record Sample** — goods handed to a person at the warehouse
([a-sample-is-handed-over-at-the-warehouse](../../business/inventory/transaction_decision.md#a-sample-is-handed-over-at-the-warehouse)).

> ✅ *(2026-10-16)* **Built on the decided ledgers** (`inventory_mutations.PostMove`, `PostSample`; tests in
> `rack_move_test.go`, `rack_sample_test.go`, races in `rack_move_race_test.go`). The rack screens read the ledgers, and
> `RackMove` replaced `StockMove`, whose one product, one batch and *unplaced* end all went.

| RPC | Who | What it writes |
| --- | --- | --- |
| `RackMove` | any warehouse member ([any-warehouse-member-may-move-goods](../../business/inventory/placement_decision.md#any-warehouse-member-may-move-goods)) | per owning team, one `move` transaction: per product, minus on the source rack and plus on each destination, nothing in the batch ledger ([a-move-writes-two-rack-rows-and-no-batch-row](../../business/inventory/placement_decision.md#a-move-writes-two-rack-rows-and-no-batch-row)) |
| `RackSample` | any warehouse member | per owning team, one `sample` transaction: minus on the request's rack ([a-sample-names-the-rack-it-was-taken-from](../../business/inventory/placement_decision.md#a-sample-names-the-rack-it-was-taken-from)), oldest batch first. Final: never rolled back ([a-handed-over-sample-is-final](../../business/inventory/placement_decision.md#a-handed-over-sample-is-final)) |

```mermaid
sequenceDiagram
  participant S as staff
  participant R as RackMove
  participant DB as Postgres
  S->>R: from A-01-1 — Kopi 4 to A-01-2, Gula 5 to A-01-2
  R->>DB: BEGIN
  R->>DB: lock the source and destination shelf rows, in id order
  R->>R: every line checked first — not counting, at most stock_count, no rack twice
  alt any line does not fit
    R->>DB: ROLLBACK
    R-->>S: FailedPrecondition — names the product, nothing moved
  else every line fits
    R->>DB: tx 7001 move, team 11 — Kopi -4 on A-01-1, +4 on A-01-2
    R->>DB: tx 7002 move, team 13 — Gula -5 on A-01-1, +5 on A-01-2
    R->>DB: COMMIT
    R-->>S: transactions 7001 and 7002
  end
```

The rules, as the stub played them and the handlers now keep:

| | |
| --- | --- |
| one rack to one or more | every destination in the team's warehouse, never the source; a product may be split, never twice to one rack ([a-move-is-one-rack-to-one-or-more-racks](../../business/inventory/placement_decision.md#a-move-is-one-rack-to-one-or-more-racks)) |
| all or nothing | one database transaction for every team's transaction; any line that does not fit refuses the whole write, naming the product ([a-move-is-all-or-nothing](../../business/inventory/placement_decision.md#a-move-is-all-or-nothing)) |
| one transaction per owning team | the response lists them in team id order ([a-move-writes-one-transaction-per-owning-team](../../business/inventory/placement_decision.md#a-move-writes-one-transaction-per-owning-team)) |
| the ceiling | a line takes at most the rack's stock count, so sold units waiting for the picker stay ([a-move-leaves-sold-units-on-their-rack](../../business/inventory/placement_decision.md#a-move-leaves-sold-units-on-their-rack)) |
| a product being counted | refused, naming the count (a-lock-stops-sales-and-cancels-too); `RackStockLine.counting` tells the dialog to lock it at 0 — read from the open snapshot rows |
| `RackList` STOCK slice | real today: each rack's stock count and product count for the Racks page, one grouped `SUM`/`COUNT` over the page's racks, only when asked — a picker never pays for it |
| `RackStat` | the Racks list's card strip over EVERY rack the list matches, never the page (built 2026-11-16, [the-rack-list-leads-with-its-figures](../../technical/frontend/racks_decision.md#the-rack-list-leads-with-its-figures)): `rack_count`, `filled_count` (stock count above 0), `empty_count`, `stock_count` (pieces). RackList's own scope (`rackListScope` — the search narrows them too) and RackList's roles; ONE statement, the warehouse's shelf rows summed per rack and left-joined to the matched racks. Perf: 10 000 racks, 40 000 shelf rows in one warehouse — 1 query, 19–38 ms (a seq scan of `product_placements`, the planner's pick when one warehouse is ~44% of the table); a 1 000-rack warehouse 2 ms on `product_placements_take_idx`. A covering index was measured and not added: no gain on the dense case |
| `RackSample.recipient` | required, who received it, kept on the transaction ([a-sample-keeps-its-recipient](../../business/inventory/transaction_decision.md#a-sample-keeps-its-recipient)). No member of the owning team is asked to agree, and the sample posts nothing to balance ([a-sample-is-a-stock-out-at-batch-value](../../business/inventory/transaction_decision.md#a-sample-is-a-stock-out-at-batch-value)) |
| who received it, read back (2026-11-20, backlog #108) | `StockMovement.recipient` (18) on a SAMPLE row of `RackHistory` and `StockHistory` (with or without a batch) — the row's `inventory_transactions.recipient`, by the transaction's primary key (`recipientExpr`, `ledger_history.go`), asked only by a sample row (`CASE WHEN l.change_type = 'sample'`); empty on every other row; the staff's note stays in `reason`. Same readers as the history (no policy change). The rack page's history draws *given to Pak Budi* / *diberikan kepada Pak Budi* on the row's own line (`MovementTable`, testid `<ledger>-row-<id>-recipient`). Perf `TestPerf_RackHistory_ASamplesRecipient` (`-tags perfaudit`; one rack with 5 000 rows, every fifth a sample, over the ledgers' background): still 3 statements; median wall page 1 6.1 → 7.0 ms, page 100 (offset 4 950) 19.1 → 23.6 ms — the skipped rows are projected too, so each sample before the page costs one PK probe, as `is_override` does — the samples-only page 10.0 → 12.1 ms; under every audit threshold, no audit file. `OwnerStockHistory` (`OwnerMovement`) carries it since #111 — next row. Test `TestRackHistory_ASampleRowNamesWhoReceivedIt` |
| who received it, on the owner's own history (2026-11-21, backlog #111) | `OwnerMovement.recipient` (18 — `OwnerStockHistory` answers its own message, not `StockMovement`, so the field was added proto-first) on a SAMPLE row only, from #108's one lookup: `recipientExpr(change_type, transaction_id)` now takes the two column expressions, and `OwnerStockHistory` reads it as `recipientExpr("p.change_type", "p.movement_id")` in the same outer select as `is_override` — on the PAGE's rows only, outside the running-balance window and past the OFFSET, so a deep page pays nothing for the samples it skips. Same readers as before (selling roles of the owning team; the discover read of another team's product, `DiscoverMovement`, carries no recipient). The product page's Riwayat Stok (and the discover detail on the team's own product, `HistorySection`) draws *given to Pak Budi* / *diberikan kepada Pak Budi* through `MovementTable` (testid `pd-history-row-<id>-recipient`). Perf `TestPerf_OwnerStockHistory_ASamplesRecipient` (`-tags perfaudit`; one owner batch with 5 000 rows, every fifth a sample, over the ledgers' background): still 2 statements; median wall page 1 25.6 → 27.2 ms, page 100 (offset 4 950) 24.2 → 25.6 ms, under `force_generic_plan` 23.1 → 25.6 / 25.5 → 25.4 ms — within the run-to-run spread, no audit file. Test `TestOwnerStockHistory_ASampleRowNamesWhoReceivedIt` |

---

## Accepting a delivery (#154, #155, #157)

Accepting is **counting** — what is in the box and how many are broken, per line — and **saying where the good units
went**, with the courier's charge at the door beside it. That is a form with sections, so the warehouse's Accept surface
is a **page**, not a dialog.

```mermaid
sequenceDiagram
    autonumber
    participant W as Warehouse member
    participant UI as Accept page
    participant I as inventory_service

    UI->>I: RestockRequestDetail — the lines, their notes
    UI->>I: ProductPlaces — where these products already live
    Note over W,UI: type received and broken, split the good units across placements, type the courier's charge and its note — HPP updates live
    UI->>I: RestockRequestAccept
    I-->>UI: the accepted restock
```

### The rules the screen mirrors

| Rule | Why |
| --- | --- |
| A blank count is **not** zero | 0 means "looked, none of it was in the box". Blank means nobody counted. |
| Received above the line's count **blocks** Accept | the selling team adds the extra by an edit first (accept-refuses-more-than-the-line-says) |
| Missing is **worked out**, never typed | ordered − received (a-short-unit-at-the-door-is-missing) |
| Placements must **sum** to received − broken | counting 8 good and placing 7 is an error in one of the two |
| The courier's charge sits **outside** the total; its note is optional | the-courier-is-paid-once-per-restock, the-couriers-charge-stays-out-of-total, the-couriers-charge-note-is-optional |

The guard is a single expression mirroring the handler's rules — a second one beside it is how a screen's idea of
"ready to send" drifts from the handler's idea of "acceptable". The HPP preview mirrors the accept's arithmetic, the
courier's charge included, so the figure on screen is the one the batch freezes.

---

## The warehouse link names its owner team — `warehouse_products.owner_team_id` (built 2026-11-15)

[the-warehouse-link-names-its-owner-team](../../business/inventory/context_decision.md#the-warehouse-link-names-its-owner-team):
the link *a warehouse handles this product* carries the team that OWNS the product, its selling team. Inventory 00047
added the column, filled and `NOT NULL` (above 0); `UNIQUE (warehouse_id, product_id)` is unchanged. Nothing reads it yet
(`ProductHasHistory` still asks only whether a link exists).

| writer | where | owner written |
| --- | --- | --- |
| `RestockRequestCreate` | inside its transaction, last | the restock's team — its lines are that team's own products ([a-restock-carries-only-the-teams-own-products](../../business/inventory/restock_decision.md#a-restock-carries-only-the-teams-own-products)) |
| `RestockRequestUpdate` | inside its transaction, last (a product the edit adds, a warehouse the edit moves to) | the restock's team |
| `WarehouseTransferCreate` | BEFORE its transaction, the receiver's link — logged, never fails the create ([a-transfer-links-its-products-to-the-receiver](../../business/inventory/context_decision.md#a-transfer-links-its-products-to-the-receiver)) | the transfer's team — its products are checked as the team's own first |
| `OrderTransactionReturn` | inside its transaction, before the take's claim | the selling team every returned batch is minted for — the product a line comes back as is that team's own |

**A product has one owner — an upsert never overwrites it.** Every writer goes through `linkWarehouseProductIDs`
(`inventory_v1/warehouse_product.go`): the same `INSERT … ON CONFLICT DO NOTHING` as before, now carrying the owner. When
the insert met links already stored (fewer rows inserted than sent), ONE plain read of those links on the unique key
finds any stored under ANOTHER team; each is logged as a warning naming the warehouse, the product and both teams
(`stored_owner_team_id`, `writer_owner_team_id`), the stored row is kept as it is, and the write that hit it goes on — the
link only says the warehouse handles the product. A different owner is a broken fact elsewhere, never a reason to refuse
a restock.

**The fill** (00047, [revamp-has-no-real-orders-yet](../../business/order/context_decision.md#revamp-has-no-real-orders-yet)):
the owner is the PRODUCT's, so each link is filled from inventory's own rows naming its product in any warehouse — a
batch's `team_id`, a restock line's restock team, a transfer line's transfer team, a stock line's `product_team_id` —
which must name exactly one team. A link they name two teams for, or none, refuses the migration whole (the message
lists them; nothing changes, the version is not recorded). Dev on 2026-11-15: 13 links, all filled (12 by a restock to
that warehouse, 3 also by a batch there; 1 only by the product's restock to another warehouse — an edit moved it), 0
with two owners, 0 with none; all 13 equal product_service's owner.

| | |
| --- | --- |
| performance | unchanged for a new link (the insert's row count skips the read). A re-link — the common restock — adds one read on `warehouse_products_unique`: 0.13–0.35 ms wall, 0.064 ms execution for 20 products over 100 000 links (scratch probe, 2026-11-15) |
| locks | unchanged: the same upsert at the same step, plus an unlocked read; a second owner waits on the first's uncommitted link, then keeps it and reports (`TestInterleave_WarehouseProductLink_ASecondOwnerWaitsThenKeepsTheFirst`, raceaudit) — [lock-order](../../../audits/services/inventory_service/concurrency/lock-order.md#the-warehouse-link-names-its-owner-2026-11-15) |
| tests | `warehouse_product_test.go` (each restock write's owner, another owner reported and kept — the row's `ctid` unchanged, one warning), `warehouse_transfer_create_test.go` and `order_transaction_return_test.go` (the owner on B's and the return warehouse's links; a borrowed line links the own product, under its owner), `warehouse_products_owner_migration_test.go` (00047's Down, a fixture, its Up: every source fills, NOT NULL / above 0 / the key hold; two owners and none refuse) |

---

## The paying account — one of the team's active accounts

Built 2026-11-05 — [a-restock-names-its-paying-account](../../business/inventory/restock_decision.md#a-restock-names-its-paying-account),
on the seam expense's *Paid from* uses. inventory_service owns an interface, `PayingAccounts`
([paying_accounts.go](../../../backend/services/inventory_service/inventory_v1/paying_accounts.go)); the composition
root's [restock_accounts.go](../../../backend/cmd/app_development/restock_accounts.go) answers it in-process from
`FinancialAccountByIds` (team-scoped — another team's account is absent; the lookup `teamAccount` is shared with
[expense_accounts.go](../../../backend/cmd/app_development/expense_accounts.go)).

```mermaid
sequenceDiagram
  participant UI as restock form
  participant I as inventory_service
  participant FA as financial_account, in-process
  participant DB as restocks
  UI->>I: RestockRequestCreate or Update(team, finance_account_id, lines)
  I->>FA: FinancialAccountByIds(team, the account) - BEFORE any transaction or lock
  alt Create, or an ongoing Update that CHANGES the account
    alt absent, archived, or unknown
      I-->>UI: FailedPrecondition, naming the account
    else one of the team's active accounts
      I->>DB: write the restock
    end
  else an Update keeping the account it holds
    I->>DB: write the restock - the account is preserved, even if archived since
  end
```

| | |
| --- | --- |
| refused | FailedPrecondition: *"Mandiri Lama is archived — it is not one of the team's active accounts"*, *"Lainnya Melati has no bank named yet — it is …"* for an `unknown` account (`PayingAccount.Unknown`, the account's type), or *"account #N …"* for another team's or an unknown id (never confirms an id) — the same words as expense's. Since 2026-12-04 ([any-active-account-pays](../../business/financial_account/context_decision.md#any-active-account-pays), #247) the operational mark is not asked: one check, `checkActive`, for a restock, a transfer's shipping, a courier and a resolution's refund |
| 0 | asks nothing: Create's contract refuses 0 (`uint64.gt = 0`), an ongoing Update refuses it in the handler, and an arrived restock raised before paying accounts keeps its 0 |
| no seam wired | `NewService(…, nil)` counts every account as one of the team's active ones — unit tests only; the composition root always wires the real one |
| concurrency | the call happens before the transaction (Create) and before `FOR UPDATE` (Update); proved by `restock_request_account_race_test.go` ([audit](../../../audits/services/inventory_service/concurrency/RestockRequestUpdate.md#the-paying-account-2026-11-05)) |
| cost | three indexed reads outside the transaction, ≈0.5 ms ([Create](../../../audits/services/inventory_service/performances/RestockRequestCreate.md), [Update](../../../audits/services/inventory_service/performances/RestockRequestUpdate.md)) |

**Warehouse transfers too** (2026-11-05,
[a-transfer-names-its-paying-account](../../business/inventory/warehouse_transfer_decision.md#a-transfer-names-its-paying-account)):
`WarehouseTransferCreate` and `WarehouseTransferUpdate` ask the same seam, with the same words and the same rules, for
the account that pays the shipping — the transfer's owning (paying) team's. No second adapter: `restockPayingAccounts`
is team-scoped and answers both. Differences:

| | transfer |
| --- | --- |
| 0 | a transfer with no cost names no account (the handler drops it), so nothing is asked |
| create | asked after the product check and BEFORE the receiver's product link, so a refused create writes nothing |
| update | judged under the transfer's `FOR UPDATE` only when the account CHANGES (a cost going from 0 to above 0 always does); dropping the cost to 0 is never refused |
| mapping | `errAccountNotActive` (paying_accounts.go) → FailedPrecondition in `transferErr`, as in `restockErr` |
| concurrency | `warehouse_transfer_account_race_test.go` ([audit](../../../audits/services/inventory_service/concurrency/WarehouseTransferUpdate.md)) |
| cost | the same three reads ([Create](../../../audits/services/inventory_service/performances/WarehouseTransferCreate.md#the-paying-account-2026-11-05), [Update](../../../audits/services/inventory_service/performances/WarehouseTransferUpdate.md)) |

## A reference in use — the resi and the Order ID held by one restock (built 2026-11-16)

The server half of [a-reference-in-use-stops-the-restock-form](../../technical/frontend/restock_decision.md#a-reference-in-use-stops-the-restock-form):
the form already finds a holder through `RestockRequestList`'s search; the server now refuses one too, so two saves of one
value at the same second cannot both pass, nor can a write that never came through the form. The rule lives in the
DATABASE — inventory `00048`'s two partial unique expression indexes, `(team_id, lower(btrim(receipt)))` and
`(team_id, lower(btrim(invoice_ref_id)))`, each `WHERE status <> 'cancelled' AND btrim(column) <> ''` — so no
check-then-write in the handler can be outrun. What the violation does not say (GORM's `TranslateError` turns it into
`gorm.ErrDuplicatedKey`, constraint name gone) is asked AFTER the rollback: one probe of each index for the holder
([restock_reference_in_use.go](../../../backend/services/inventory_service/inventory_v1/restock_reference_in_use.go)).

```mermaid
sequenceDiagram
  participant A as save A (form, tab 1)
  participant B as save B (form, tab 2)
  participant I as inventory_service
  participant DB as restocks + 00048 indexes
  A->>I: RestockRequestCreate(resi JNT99)
  B->>I: RestockRequestCreate(resi jnt99 )
  I->>DB: A - INSERT, in its transaction
  I->>DB: B - INSERT, waits on A's uncommitted key
  I->>DB: A - COMMIT
  DB-->>I: B - unique violation, B's transaction rolls back
  I->>DB: B - which restock holds the resi, the Order ID? (an index probe each, no lock)
  I-->>B: AlreadyExists + restock_reference_in_use(resi, restock A, ongoing)
  I-->>A: the restock
```

| | |
| --- | --- |
| the rule | each reference on its own, against the team's other restocks, any status but cancelled, letter case and the spaces around it aside (`lower(btrim(...))`); an empty one holds nothing |
| create | the INSERT is refused; nothing written, nothing announced |
| ongoing edit | the UPDATE is refused; the restock unchanged. Saving its own references back (re-cased, spaced) passes — a unique index never compares a row with itself |
| arrived edit | never asked: its references cannot change (editArrived), so its row never collides |
| refused | AlreadyExists, *"… the resi is already on restock #502 (arrived); the Order ID is already on restock #498 (ongoing)"*, with `InventoryServiceError`'s `restock_reference_in_use` case (#527; it was the `RestockReferenceInUse` detail) — one `RestockReferenceHeld` (reference, holder id, holder status) per reference held. The form maps it onto the field's own danger (`refusalsOf` / `withRefusal`, features/restock/queries.ts) |
| no holder found | a violation no reference explains (not 00048's, or its holder cancelled in between) stays the error it was — Internal |
| another team | a resi on ANOTHER team's restock is never refused: the form warns and saves (the decision's 🔄 2026-12-09) — [RestockReceiptHeldByOtherTeam](#a-resi-another-teams-restock-holds--a-warning-built-2026-12-09). Was *not built*, the form's `receiptCheck` pending mark, gone with it |
| concurrency | `restock_reference_in_use_race_test.go` (`-tags raceaudit`): two creates of one Order ID (typed differently), two of one resi, an edit and a create of one resi — 20 rounds each, exactly one wins every round, the loser names the winner; two edits trading their resis — both refused, each naming the other, neither changed. Dropping the indexes turns it red. Two edits trading references can DEADLOCK on the index (each holds its row and waits on the other's old value): Postgres aborts one, and its 40P01 is read as the same refusal (`isReferenceClash`) — in either serial order the other still holds the value |
| cost | the happy path adds one btree entry per non-empty reference; the refusal adds two index probes (`Index Scan using restocks_receipt_in_use_idx`, no `ORDER BY` — with one the planner walked the primary key backwards) |

## A resi another team's restock holds — a warning (built 2026-12-09)

[a-reference-in-use-stops-the-restock-form](../../technical/frontend/restock_decision.md#a-reference-in-use-stops-the-restock-form),
its 🔄 2026-12-09 (owner B, *warn but allow*): the per-team rule above is unchanged — a resi another restock of THIS team
holds is refused by 00048. A resi on ANOTHER team's restock is a warning on the form, and the save goes through. A selling
team cannot list another team's restocks, so `RestockReceiptHeldByOtherTeam` answers the one question the form needs
([restock_receipt_held_by_other_team.go](../../../backend/services/inventory_service/inventory_v1/restock_receipt_held_by_other_team.go)).

```mermaid
sequenceDiagram
  participant UI as the restock form (create, ongoing edit)
  participant I as inventory_service
  participant DB as restocks + 00070 index
  UI->>I: RestockReceiptHeldByOtherTeam(team, resi) once typing pauses
  I->>DB: EXISTS - another team's restock, not cancelled, same resi
  DB-->>I: yes or no
  I-->>UI: held
  UI->>UI: held - a warning under the field, Simpan unchanged
```

| | |
| --- | --- |
| who | the roles that raise a restock (RestockRequestCreate's: Root, Administrator, Selling Owner / Admin / CS), scoped to the ASKING team (`team_id`). A read — `NO_SIDE_EFFECTS` — so an agent's credential and the monitoring admin team pass it too |
| the rule | any restock whose `team_id` is not the asking team's, any status but cancelled, `lower(btrim(receipt))` equal — 00048's match word for word: letter case and the spaces around it aside; an empty (or spaces-only) resi is held by nobody and asks nothing. The resi only — the Order ID stays per team |
| the answer | `held` and nothing else: no team, no restock id, no status, no count — the response has one bool field, and its bytes are exactly `held: true` whichever team and status hold it (`TestRestockReceiptHeldByOtherTeam_TheAnswerIsYesOrNoOnly`) |
| holds nothing | no write asks it, Create and Update never refuse on it, and the form never counts it as missing |
| the index | inventory `00070`: `restocks_receipt_any_team_idx ON restocks (lower(btrim(receipt))) WHERE status <> 'cancelled' AND btrim(receipt) <> ''` — not unique (two teams may hold one resi). 00048's index leads with `team_id`, so *every team but one* walked it whole (Postgres 17 has no skip scan) |
| cost | 200 000 restocks of 40 teams, one process, one seed (`restock_receipt_held_by_other_team_perf_test.go`, `-tags perfaudit`): **with 00070** one Index Scan of it, 0.025–0.033 ms execution, ~0.5 ms wall; **without** a Seq Scan (or a full walk of 00048's index), 9–150 ms. Re-run 2026-12-10 on a busier machine: with 0.05–0.07 ms execution, without a Seq Scan of 144–235 ms; the writers again within noise (a raise 4.9–6.3 / 5.4–6.2 ms wall, Set Arrived 3.7–4.3 / 3.9–4.2 ms, the cancel control 3.7–4.5 / 4.2–4.5 ms). The writers it adds to, with / without (savepoint-rolled passes, WITHOUT · WITH · WITH · WITHOUT, two runs): a raise 2.8–4.4 / 2.8–3.9 ms, Set Arrived 2.2–3.1 / 2.1–3.2 ms, a cancel (the control — its new row is in neither partial index) 2.2–2.8 / 2.2–2.9 ms — within noise. It indexes only columns 00048 already does (`receipt`, `status` in the predicate), so no HOT update stops being HOT. The refused raise's per-team probe keeps 00048's index (Bitmap Index Scan, 0.04–0.07 ms) with or without it |
| tests | `restock_receipt_held_by_other_team_test.go` — another team's live restock in each status but cancelled, a cancelled one, this team's own (no) beside another's (yes), the match (case, spaces, a near value, an Order ID equal to the resi, empty), what the answer carries, the policy |

## What an edit changed — the trail row's changes (built 2026-11-16)

[edits-are-in-the-same-trail](../../business/inventory/restock_decision.md#edits-are-in-the-same-trail): an edit is a
`restock_logs` row whose status does not move, and it says what did — *Kaos 10 → 12, extra stock*. Until now the row
said only *edited*. `RestockRequestUpdate` now works out, under its `FOR UPDATE` and BEFORE it applies anything, every
field the edit moves (`restockEditChanges`,
[restock_log_changes.go](../../../backend/services/inventory_service/inventory_v1/restock_log_changes.go)) and writes them
as `restock_log_changes` rows (inventory `00049`) beside the edit's log row, in the same transaction. `RestockRequestDetail`
serves them as `RestockLog.changes` (8) — one more preload over the trail's ids.

```mermaid
sequenceDiagram
  participant UI as the edit form
  participant I as inventory_service
  participant DB as restocks, restock_items, restock_logs, restock_log_changes
  UI->>I: RestockRequestUpdate — Kaos 12, note extra stock
  I->>DB: the restock FOR UPDATE, its lines
  I->>I: restockEditChanges — the stored restock against the request
  I->>DB: the edit (editOngoing or editArrived), the totals
  I->>DB: restock_logs — arrived to arrived, edited
  I->>DB: restock_log_changes — line_count Kaos 10 to 12, line_note to extra stock
  I-->>UI: the restock
  UI->>I: RestockRequestDetail
  I->>DB: the trail, then its changes by log id
  I-->>UI: RestockLog.changes under the edit's row
```

| | |
| --- | --- |
| a change | `field` (`RestockLogChangeField`), the line's `product_id` and `product_name` (0 and empty for the restock's own field), `before` and `after` as text — a count or an amount in decimal, an id in decimal, words verbatim; empty is none |
| what counts | every stored field the edit moves, once: the restock's warehouse, resi, label photo, courier, Order ID, paying account, shipping and note (ongoing only), then each line in the order sent — count, total, note, supplier, store — then the lines removed (ongoing only). Amounts compare with `san_money.Equal` |
| not a change | what follows from the others — a line's unit price, the restock's subtotal and total — and a line's name and code (the product's snapshot, not typed by the edit) |
| a line added | `line_added` (after = its count), then its total (always — 0 is a sample's), and its note, supplier and store when given, each with no before ([a-line-added-after-arrival-names-its-supplier](../../business/inventory/restock_decision.md#a-line-added-after-arrival-names-its-supplier)) |
| an edit that changes nothing | still a trail row (every edit is), with no changes |
| a refused edit | nothing: the changes are written in the edit's transaction |
| an old edit | written before `00049`: no changes stored, none invented — it reads as before, the bare *edited* (which the screen does not show) with who and when. `description` stays *edited* for new edits too, so both read alike through it |
| who reads it | both sides, like the rest of Detail. The selling page draws every change; the warehouse's page draws the box's side only — no price, total, supplier, store, account, Order ID or shipping ([the-warehouse-reads-the-box-not-the-purchase](../../technical/frontend/restock_decision.md#the-warehouse-reads-the-box-not-the-purchase)); ids are named at read time (`features/restock/RestockEditChanges.tsx`) |
| concurrency | no new lock: the diff is read under the restock's existing `FOR UPDATE`, the INSERT is in the same transaction after the log row (lock order unchanged) |
| cost | the write adds one batched INSERT (none when nothing changed); Detail adds one statement, `restock_log_id IN (trail ids) ORDER BY id` — at 300 000 change rows an `Index Scan using restock_log_changes_log_idx`, 0.06 ms. Fast; no audit file |
| tests | `restock_request_update_trail_test.go` — an ongoing edit's every field, an arrived edit with an added line naming its supplier and store, an edit that changes nothing, a refused edit, an old row without changes (both sides read it), every stored field word read back and the table's line/product CHECK |

## The selling note — its own writer, kept in any status (built 2026-11-16)

> ⛔ **Removed 2026-12-02 (backlog #218)** — history: `RestockRequestNoteSet`, `RestockRequest.note*`, the edit's note
> and `restocks.note` / `note_by_*` / `note_at` are gone; a restock's notes are its timeline
> ([below](#a-restocks-notes--a-timeline-added-to-and-never-edited-backlog-209-p1--built-2026-12-01-additive)). The
> trail's old *note* change rows still read.

[the-notes-are-one-per-writer](../../technical/frontend/restock_decision.md#the-notes-are-one-per-writer) and
[the-note-is-edited-in-any-status](../../technical/frontend/restock_decision.md#the-note-is-edited-in-any-status):
`restocks.note` is the selling team's ([three-notes-one-writer-each](../../business/inventory/restock_decision.md#three-notes-one-writer-each)),
and until now the pages showed the restock's last raise or edit as its writer, and threw away a note edited after the
box arrived (the head of the restock is closed to the edit form then, and an accepted, lost or cancelled one takes no
update at all). Now the note keeps its OWN writer and time (inventory `00050`: `note_by_user_id`, `note_by_is_override`,
`note_at`, served as `RestockRequest.note_by_user_id` / `note_at_unix` / `note_by_is_override`, 44–46), and
`RestockRequestNoteSet` writes the note alone in any status
([restock_request_note_set.go](../../../backend/services/inventory_service/inventory_v1/restock_request_note_set.go)).

```mermaid
sequenceDiagram
  participant UI as the Catatan section or dialog
  participant I as inventory_service
  participant DB as restocks, restock_logs, restock_log_changes
  UI->>I: RestockRequestNoteSet — the whole note as it should read
  I->>DB: the restock FOR UPDATE, scoped to the raising team
  alt the note differs from the stored one
    I->>DB: UPDATE note, note_by_user_id, note_by_is_override, note_at
    I->>DB: restock_logs — status to the same status, edited
    I->>DB: restock_log_changes — note, before and after
  else the same note
    I->>I: nothing written, the writer kept
  end
  I->>DB: its lines, for the answer
  I-->>UI: the restock
```

| | |
| --- | --- |
| who | the selling team's roles, the edit's (Root, Administrator, Selling Owner / Admin / CS), scoped to the RAISING team; the receiving warehouse, a third team and an unknown id read NotFound. A write: not `NO_SIDE_EFFECTS`, so neither an agent nor the monitoring admin team reaches it |
| when | every status — ongoing, arrived, accepted, lost, cancelled (owner: *"catatan bisa diedit kapanpun"*). The screen's Ubah (the list's Catatan dialog and the restock page) sends it in EVERY status — on its way too since 2026-11-18 (#71): it sent the restock back whole through `RestockRequestUpdate` there, so a dialog opened before a colleague's line edit wrote the old lines back over it. The edit form still saves through `RestockRequestUpdate` |
| what moves | the note, its writer and time, `updated_at`; never a line, a status, the money or the references — so no *Restock Updated* event |
| the trail | a changed note is an edit's row (status unchanged, *edited*, the actor and override stamped) with ONE `restock_log_changes` row, `note`, before and after — what [an edit's changes](#what-an-edit-changed--the-trail-rows-changes-built-2026-11-16) are made of; the same note again writes no row |
| the writer | stamped by the RAISE (empty note or not), by an ongoing `RestockRequestUpdate` only when it changes the note, and by a note set that changes it; an edit of a line, the resi or the money leaves it. An arrived `RestockRequestUpdate` still refuses a note change (the lines only) — past the restock's way the note is the note set's |
| an old note | written before `00050`: `0` / `0` / `false` on the wire, nothing invented — the screen falls back to the restock's last raise or edit and says it is that (`restock-detail-note-selling-by-fallback`); the next change of the note names its writer |
| concurrency | the restock's existing `FOR UPDATE` (the lock Update, Arrive, Accept, MarkLost and Cancel take), then the restock UPDATE, the log row, its change — the order every edit already writes in. Proved by `restock_request_note_set_race_test.go`: eight writers at once × 5 rounds, the note changes chain (each before is the previous after) and the stored writer is the last change's; a note set racing the edit form, both orders hit, writer and trail agree. Mutation-checked: without the lock the chain breaks in the first round |
| cost | 50 000 restocks: a changed note 6 statements (savepoint, the row by `restocks_pkey`, the UPDATE, two INSERTs, the lines by `restock_items_restock_idx`), median 3.1 ms; the same note 3, 1.1 ms (`restock_request_note_set_perf_test.go`). Fast; no audit file |
| tests | `restock_request_note_set_test.go` — the writer stamped only when the note changes (raise, line edit, note edit), a late note kept in each of the five statuses with its trail row and no money event, clearing it, the same note writing nothing, only the raising team, the policy, the override stamp, an old row with no writer; on its way, a line edit made while the note was open is kept and the row is exactly the edit form's note-only row (`OnItsWayALineEditMadeWhileTheNoteWasOpenIsKept`, `OnItsWayItsRowIsTheEditFormsNoteRow` — the first red when the save is the old whole-restock update) |

## The warehouse's note — its own writer, written by the receiving warehouse (built 2026-11-16)

> ⛔ **Removed 2026-12-02 (backlog #218)** — history: `RestockRequestWarehouseNoteSet`, `RestockRequest.warehouse_note*`
> and the four `restocks.warehouse_note*` columns are gone; the warehouse ADDS to the restock's timeline
> ([below](#a-restocks-notes--a-timeline-added-to-and-never-edited-backlog-209-p1--built-2026-12-01-additive)). The
> trail's old *warehouse_note* change rows still read.

[the-warehouse-writes-its-own-note](../../technical/frontend/restock_decision.md#the-warehouse-writes-its-own-note) and
[the-notes-are-one-per-writer](../../technical/frontend/restock_decision.md#the-notes-are-one-per-writer): a restock's
notes have one writer each ([three-notes-one-writer-each](../../business/inventory/restock_decision.md#three-notes-one-writer-each)),
and the warehouse's restock page offered an Ubah on ITS note that nothing stored. Now the receiving warehouse's note is
kept on the restock with its own writer and time (inventory `00053`: `warehouse_note`, `warehouse_note_by_user_id`,
`warehouse_note_by_is_override`, `warehouse_note_at`, served as `RestockRequest.warehouse_note` /
`warehouse_note_by_user_id` / `warehouse_note_at_unix` / `warehouse_note_by_is_override`, 48–51) and written by
`RestockRequestWarehouseNoteSet`
([restock_request_warehouse_note_set.go](../../../backend/services/inventory_service/inventory_v1/restock_request_warehouse_note_set.go)),
the selling note's shape from the other side.

```mermaid
sequenceDiagram
  participant UI as the warehouse's Catatan section
  participant I as inventory_service
  participant DB as restocks, restock_logs, restock_log_changes
  UI->>I: RestockRequestWarehouseNoteSet — the whole note as it should read
  I->>DB: the restock FOR UPDATE, scoped to the receiving warehouse
  alt the note differs from the stored one
    I->>DB: UPDATE warehouse_note, its writer, override and time
    I->>DB: restock_logs — status to the same status, edited
    I->>DB: restock_log_changes — warehouse_note, before and after
  else the same note
    I->>I: nothing written, the writer kept
  end
  I->>DB: its lines, for the answer
  I-->>UI: the restock
```

| | |
| --- | --- |
| why its own RPC | the ACL lives on the request message: the two notes have disjoint writers (the selling team's roles vs the warehouse's) and different scopes (`team_id` = the raising team vs the receiving warehouse), so one message with a *which note* field could not declare both. Same shape as `RestockRequestNoteSet` otherwise |
| who | the warehouse's roles — any member, as signing for the box (Root, Administrator, Warehouse Owner / Admin / Staff) — scoped to the RECEIVING warehouse; the selling team that raised it, another warehouse and an unknown id read NotFound. A write: not `NO_SIDE_EFFECTS`, so neither an agent nor the monitoring admin team reaches it |
| when | every status — ongoing, arrived, accepted, lost, cancelled. **From when the warehouse may write it is not decided** (the owner: *"harusnya mulai dari tiba, tapi aku tidak punya hak untuk memutuskannya"*); the warehouse's page offers its Ubah in every status, so no status is refused — no rule was picked |
| what moves | the warehouse note, its writer and time, `updated_at`; never the selling note, a line, a status, the money or the references — so no event |
| the trail | a changed note is an edit's row (status unchanged, *edited*, the actor and override stamped) with ONE `restock_log_changes` row, `warehouse_note` (00053 widens the field CHECK), before and after; the screens draw it as *Catatan gudang “…”* on both pages; the selling head's stand-in for an old note never reads a row whose only change is the warehouse note |
| the writer | stamped only by this RPC when it changes the note; nothing at the raise (the raise is the selling team's) and no selling write (`RestockRequestUpdate`, `RestockRequestNoteSet`) touches it |
| read by | both sides: `RestockRequestDetail` and `RestockRequestList` carry it on the selling team's and the warehouse's rows — the selling page and the list's Catatan dialog read it with who and when, the warehouse's page writes it |
| concurrency | the restock's `FOR UPDATE` — the lock every restock write takes. Proved by `restock_request_warehouse_note_set_race_test.go`: eight warehouse writers × 5 rounds chain (each before is the previous after) and the stored writer is the last change's; the warehouse note racing the selling note set AND the edit form × 12 rounds, both orders hit — neither note replaces the other. Mutation-checked: without the lock the chain breaks in the first round |
| cost | 50 000 restocks: a changed note 6 statements (the row by `restocks_pkey`, the UPDATE, two INSERTs, the lines by `restock_items_restock_idx`), median 3.7 ms; the same note 3, 1.6 ms (`restock_request_warehouse_note_set_perf_test.go`). Fast; no audit file |
| tests | `restock_request_warehouse_note_set_test.go` — none at the raise, kept in each of the five statuses with its writer, its trail row, the selling note untouched and no event; both sides read it (Detail, List); a rewrite and a clear; the same note writing nothing (`ctid`); only the receiving warehouse; the selling edit keeps it; the policy; the override stamp. Mutation-checked (scope, the unchanged guard, the writer, the trail row and its change, the mapper, the override) |

## A restock's notes — a timeline, added to and never edited (backlog #209 P1 — built 2026-12-01, additive)

[a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited):
a restock's notes leave the `restocks` row for `restock_notes` (inventory `00068`) — any number per restock, each added
ONCE by one of its two teams and never edited or removed, read newest first. Two RPCs
([restock_request_note_add.go](../../../backend/services/inventory_service/inventory_v1/restock_request_note_add.go),
[restock_request_note_list.go](../../../backend/services/inventory_service/inventory_v1/restock_request_note_list.go)).
P1 was ADDITIVE (every write of the old notes also added a row here, so the timeline was complete from `00068` on);
#210 moved the screens onto the timeline; **since #218 (2026-12-02) the timeline is a restock's ONLY notes** — the two
old note sets, `RestockRequest.note*` / `warehouse_note*`, the edit's note, the dual write and the 8 `restocks` columns
(`00069`) are gone. The raise's note is the first note.

```mermaid
sequenceDiagram
  participant UI as a restock page or the list's Catatan
  participant I as inventory_service
  participant DB as restocks, restock_notes
  UI->>I: RestockRequestNoteAdd — team_id, request_id, note
  I->>I: trim the note, an empty or blank one is INVALID_ARGUMENT
  I->>DB: the restock by id AND (team_id OR warehouse_id) = the scoped team, else NotFound
  I->>DB: INSERT restock_notes — side from which team matched, the writer, the override mark
  I-->>UI: the note as stored
  UI->>I: RestockRequestNoteList — team_id, request_id, page
  I->>DB: the restock, the same two-sided scope
  I->>DB: count and page of restock_notes by restock_id, id DESC
  I-->>UI: the notes newest first, page_info
```

| | |
| --- | --- |
| `RestockRequestNoteAdd` who | the two one-note writes' roles it replaced: Root, Administrator, Selling Owner / Admin / CS (`RestockRequestUpdate`'s), Warehouse Owner / Admin / Staff, scoped by `team_id`. The SIDE is which of the restock's two teams `team_id` is — `restocks.team_id` → *selling*, `restocks.warehouse_id` → *warehouse*; any other team (and an unknown id) reads NotFound. Root / the Administrator from outside write on the side of the team they act in, `is_override` stamped. A write: not `NO_SIDE_EFFECTS`, so neither an agent nor the monitoring admin team reaches it |
| when | every status, cancelled and lost included. From which status the warehouse may write stays parked (not the owner's call) — nothing refuses one |
| the note | trimmed by the server; empty or white space only → `INVALID_ARGUMENT`; at most 1000 characters (`max_len`, and the column's CHECK counts characters, not bytes) |
| what moves | one `restock_notes` row. Nothing of the restock — no `restock_logs` row (the timeline is its own history), no money event |
| `RestockRequestNoteList` who | exactly `RestockRequestDetail`'s policy and two-sided scope — whoever reads the restock reads its notes, both sides' notes for both teams; marked `NO_SIDE_EFFECTS`, so the admin team's monitor and an agent read it |
| the page | `warehouse.common.v1.CommonPagination page` (required, RestockRequestList's cursor) → `warehouse.common.v1.PageInfo page_info`; `id DESC` — the last added on top (HARD RULE 9) |
| the raise | `RestockRequestCreate`'s `note` (kept on the request) is the timeline's FIRST note: trimmed, a non-empty one is added in the raise's transaction as *selling*, by the raiser, at the raise's instant, `is_override` when Root raises from outside; blank adds none. Through `addRestockNote`, the timeline's one insert. Until #218 it was a dual write beside `restocks.note`; that column and the edit's note change (and its row) are gone — an edit carries no note (`RestockRequestUpdateRequest.note` reserved) and adds none |
| notes written before | `00068` copied them in: each non-empty `note` → a *selling* row, each non-empty `warehouse_note` → a *warehouse* row, with the stored writer, override mark and `COALESCE(note_at, restocks.created_at)`; a note from before `00050` keeps writer 0 and the restock's raise time — nothing invented. Inserted oldest first, so id order is time order |
| concurrency | an add takes no lock of its own — its INSERT's foreign key takes KEY SHARE on the restock, which only queues behind a write's FOR UPDATE. Proved by `restock_request_note_add_race_test.go`: 16 adds from both sides beside two edits of the restock (each FOR UPDATE) × 5 rounds — every call lands, 17 rows (the raise's note + 16), ids unique, each add on its own side, the edits add none. Mutation-checked: an add that locks the restock FOR UPDATE NOWAIT fails the race |
| cost | 2 000 restocks × 20 notes (notes spread over the table): `RestockRequestNoteList` 3 statements (the restock by `restocks_pkey`, the count and the page on `restock_notes_restock_idx`), page 1 of 20 median 14.1 ms with the index vs 25.6 ms without it (each statement ~0.2 ms vs a 4–6 ms scan of all 40 000 notes); `RestockRequestNoteAdd` 2 statements, 4.1 ms with the index vs 3.0 ms without — inside the run's 2–28 ms noise. The raise and the edit since #218, on the ledger background (`restock_request_writes_perf_test.go`): a raise with a note 8 statements (one more than without — its timeline insert), without 7; an ongoing edit of a line 13, of the resi 12 — no edit touches `restock_notes`. Fast; no audit file |
| tests | `restock_request_note_add_test.go` (side from the team, NotFound for another team on Add and List, empty / blank refused and trimmed, every status from both sides, no trail row and the restock row untouched, the override, newest first and paging, 1000 two-byte characters fit), `restock_notes_access_test.go` (the declared policies and the two deleted RPCs' tombstones; every role × the raising team / the receiving warehouse / an unrelated team through the real interceptor — the monitor refused Add and allowed List, Root / Administrator stamped; 1001 characters, empty and blank refused), `restock_notes_dual_write_test.go` (the raise's note is the first, trimmed, blank adds none; Root's raise stamped; an edit adds none and writes no note change; `00068`'s copy and `00069`'s Down fill, each run from the migration file in the test's transaction), `restock_notes_acceptance_test.go` (given 22, `selling:all` through the interceptor). Mutation-checked, one per behaviour |

✅ **2026-12-01 — the screens (backlog #210).** Every screen reads `RestockRequestNoteList` and adds through `RestockRequestNoteAdd` ([RestockNoteTimeline.tsx](../../../frontend/src/features/restock/RestockNoteTimeline.tsx)): the list's Catatan popup and both restock pages add, Terima reads. No screen calls `RestockRequestNoteSet` or `RestockRequestWarehouseNoteSet` any more, and the edit form sends the stored `note` back unchanged. The old RPCs, fields, columns and the dual write stay until backlog #218.

✅ **2026-12-02 — the old notes removed (backlog #218).** `RestockRequestNoteSet` and `RestockRequestWarehouseNoteSet` are
deleted (their four messages stay as empty `reserved` tombstones, so the names cannot come back); `RestockRequest` loses
`note`, `note_by_user_id`, `note_at_unix`, `note_by_is_override` and the four `warehouse_note*` fields (18, 44–46, 48–51
reserved, numbers and names), and `RestockRequestUpdateRequest.note` (11) goes — an edit carries no note, writes no
*note* change and adds no timeline row. The raise's note goes straight onto the timeline (trimmed, blank adds none). The
dual write is gone with the columns: inventory `00069_restocks_drop_old_notes` drops the 8 `restocks` note columns
(nothing copied — `00068` and the dual write already put every note on the timeline); its Down re-adds them as
`00006` / `00050` / `00053` defined them and fills each side from its LATEST timeline note (highest id). The trail's old
*note* / *warehouse_note* change rows stay readable (the field CHECK keeps the words).

## RestockInboundStat — the receiving warehouse's headline (owner, 2026-07-30)

The mirror of `OwnerStockStat` below, and it exists **because it is not the same question**. The buyer
asks *what have I committed that has not landed*; the warehouse asks *what work is still at my door*.

```mermaid
flowchart LR
    subgraph "the same rows, read from two ends"
      RR["restocks (ongoing or arrived)"]
      RI[restock_items]
      RI --> RR
    end
    RR -->|"team_id = team"| O["OwnerStockStat — money committed"]
    RR -->|"warehouse_id = team"| I["RestockInboundStat — work waiting"]
```

Four figures over **ongoing and arrived restocks coming to this warehouse**, narrowed by the same
`requesting_team_id` lens the list uses — a headline that ignored the filter under it would contradict
the table it sits above.

| Figure | What it is | Why not the obvious thing |
| --- | --- | --- |
| `restock_count` | `COUNT(*)` over the pending REQUESTS | Over requests, not the item join — a two-line delivery is **one** delivery. 3 deliveries of 400 pieces and 30 of 400 are the same stock and completely different amounts of door-opening. |
| `product_count` | **DISTINCT** `product_id` across the queue | Counting LINES reports 4 for one product on four deliveries. It is one thing to find a shelf for, and put-away is the job this number sizes. |
| `unit_count` | Σ ordered `count` | The **asked** quantity — nobody has counted these yet, which is exactly why they are in the queue. |
| `amount` | Σ line `total`, a double | **Goods only.** Shipping is what the buying team paid to get them moving and the courier's charge is the warehouse's own outlay (noted at Tiba, final at Terima), so either would answer a question about somebody else's spending. |
| `oldest_pending_unix` | `MIN(created_at)` over the REQUESTS | Over requests, not their lines — a line-less request still waits at the door, and a MIN over the item join would skip it. A count of 7 hides the box that has sat since Monday. |

**Still coming is the whole meaning of it** — on its way, or at the door not yet counted. An accepted restock has
become stock; a lost or cancelled one never arrives. Either leaking in produces a queue that never drains.

`MIN`/`MAX` over no rows is **NULL, not 0** — the scan target is nullable, and an empty queue reports
`0` (the RPC's "never"), which the UI renders as an em dash rather than "0 days".

Its policy carries **warehouse roles only** — this is deliberately not one RPC serving both sides.
`OwnerStockStat`'s policy has no warehouse roles at all, so the receiving crew would have got
PermissionDenied from it; letting one RPC answer both is how two different numbers silently converge.

## RestockCodPaidStat — the COD the warehouse paid (built 2026-11-16)

The warehouse list's *Ongkir COD dibayar* card
([the-warehouse-sees-the-cod-it-paid](../../technical/frontend/restock_decision.md#the-warehouse-sees-the-cod-it-paid)):
the warehouse's OWN money — what it handed the courier at the door — never the restock's value nor the selling team's
freight.

| | |
| --- | --- |
| which money | `warehouse_additional_cost`, final at the accept — Tiba may note it first, and Terima's figure replaces it ([the-warehouse-cost-is-the-couriers-charge-at-the-door](../../business/inventory/restock_decision.md#the-warehouse-cost-is-the-couriers-charge-at-the-door), [the-courier-charge-is-noted-at-tiba-and-final-at-terima](../../business/inventory/restock_decision.md#the-courier-charge-is-noted-at-tiba-and-final-at-terima)) |
| which restocks | `warehouse_id = team`, `status = accepted`, `accepted_at` in `[from_unix, to_unix]` — both ends in, as the list's accepted-date filter — and a charge above 0 |
| the answer | `restock_count` (the restocks that carried a charge) and `amount` (their sum, a double) |
| the window | required, forward (`to_unix >= from_unix`, proto CEL). The screen asks for this Jakarta month: 00:00 WIB on the 1st through 23:59:59 WIB today. Not narrowed by the list's FROM lens — that restates the queue's question |
| who | `RestockInboundStat`'s roles — the warehouse's three, Root and the Administrator; a read (agent, monitor) |
| perf | ONE aggregate. 100 000 restocks, 50 000 into one warehouse over four years: a month 16.8–37.8 ms → 0.56–1.05 ms on `00051` `restocks_warehouse_accepted_at_idx (warehouse_id, accepted_at) WHERE accepted_at IS NOT NULL`, a year ~5 ms, four years unchanged (`restock_cod_paid_stat_perf_test.go`) |

## RestockSellingStat — the selling list's statistics (built 2026-11-16)

The cards under the selling team's restock tabs and Rincian's value per paying account
([the-restock-statistics-count-transactions-under-the-tabs](../../technical/frontend/restock_decision.md#the-restock-statistics-count-transactions-under-the-tabs)),
read only while the statistics are open, then following every filter the list follows
([the-statistics-are-shut-and-read-when-opened](../../technical/frontend/order_list_decision.md#the-statistics-are-shut-and-read-when-opened)).

```mermaid
flowchart LR
    F["the list's filter"] --> C["a copy, status cleared"]
    C --> S["restockListScope(db, team, copy)"]
    S --> N["AND team_id = team - the raising side only"]
    N --> R["WITH r AS MATERIALIZED - read once"]
    R --> P["per status x paying account - count, goods, freight, courier's charge, value"]
    R --> L["their lines - per status and the grouping set's total - pieces ordered, different products"]
```

| | |
| --- | --- |
| which restocks | the LIST'S predicate (`restockListScope`) on a COPY of the filter with its status cleared — the census answers every status at once and the tab picks the pile — ANDed with `team_id = team`: never the list's other side, the restocks coming to the team as a warehouse ([the-warehouse-sees-the-cod-it-paid](../../technical/frontend/restock_decision.md#the-warehouse-sees-the-cod-it-paid)) |
| a pile | `restock_count`; `unit_count` = Σ the lines' ORDERED `count`, on every status, an accepted one included ([jumlah-barang-counts-the-pieces-ordered](../../technical/frontend/restock_decision.md#jumlah-barang-counts-the-pieces-ordered)); `product_count` = different products; `goods_value` Σ `subtotal`; `shipment_cost`; `courier_charge` Σ `warehouse_additional_cost`, OUTSIDE `value` ([the-couriers-charge-stays-out-of-total](../../business/inventory/restock_decision.md#the-couriers-charge-stays-out-of-total)) — since 2026-11-18 an arrived restock's charge noted at Tiba too ([the charge noted at Tiba](#restockrequestarrive--the-couriers-charge-noted-at-tiba-built-2026-11-18)); `value` Σ `total` = goods + freight |
| the total | every status; its `product_count` is the grouping set's `()` row over every status's lines together — never the largest pile's, never their sum |
| `by_status` | one entry per status that HAS restocks under the filter; an empty status is absent (OrderStat's convention) |
| `by_account` | per status × `finance_account_id` ([a-restock-names-its-paying-account](../../business/inventory/restock_decision.md#a-restock-names-its-paying-account)): count and value. Account 0 — a restock raised before naming one was required — is a row of its own, so a status's rows add up to its pile (*not asked — the build's default*). The screen names each by id (`FinancialAccountByIds`), an archived account included |
| who | `ROLE_ROOT`, `ROLE_ADMINISTRATOR`, `ROLE_SELLING_OWNER`, `ROLE_SELLING_ADMIN`, `ROLE_SELLING_CS` — the list's selling readers; no warehouse role. A read (`NO_SIDE_EFFECTS`: agent, monitor). Scope `team_id` |
| pinned by | `restock_selling_stat_test.go`: every filter narrows the census exactly as the list (each status's count = its tab's `RestockRequestList` total, the total = Semua Status's, every figure and account row = the list's rows summed — 44 filters × two selling teams); each status by hand (ordered pieces, the total's products, account 0 through the real raise); the list's other side left out; the policy; and, mounted behind the access interceptor, a warehouse Owner and another team's Owner refused. Mutation-checked |
| perf | ONE statement. `TestPerf_RestockSellingStat` — 50 000 restocks (5 selling teams × 10 000, every status), 200 000 lines, one team: all time ≈55 ms; courier 12, warehouse 36, created 30 days 4, accepted 30 days 1.6, arrived a year 10, created by 11, product 30, everything 5; a free-text search 77–83 ms (the predicate the list's own COUNT pays). Two statements in one snapshot measured 13–179 ms on the same seed (the predicate paid twice). A covering index `restock_items (restock_id) INCLUDE (product_id, count)`, probed on a committed, VACUUMed copy: all time ≈52 → ≈44 ms — **not added**: the time is grouping a team's 40 000 lines, not finding them. No migration, no audit file |

## RestockRequestExport — the selling list as a file (built 2026-11-16)

Ekspor on the selling restock list
([the-restock-list-exports-and-filters-by-courier](../../technical/frontend/restock_decision.md#the-restock-list-exports-and-filters-by-courier)),
on the order list's rule
([one-export-is-the-list-as-a-file](../../technical/frontend/warehouse_order_list_decision.md#one-export-is-the-list-as-a-file))
and every report's
([a-report-export-is-the-whole-view-as-a-file](../../technical/frontend/context_decision.md#a-report-export-is-the-whole-view-as-a-file)):
the list's rows as filtered, every page, the screen's columns, `.xlsx`, a server stream of progress ending in a link.

```mermaid
sequenceDiagram
    participant P as the selling list - Ekspor
    participant I as inventory RestockRequestExport
    participant N as ExportStore - names
    participant D as document_service
    P->>I: team, the list's filter - tab, courier, warehouse, people, dates, q
    I->>I: COUNT restockListScope AND team_id = team
    I-->>P: exporting restocks, 0 of N
    loop every 200 restocks, newest first, id below the last
        I->>I: the page, its lines, the trail's Root flags
        I->>N: suppliers, stores, warehouses, couriers, people - by id, at most 200 a call
        I-->>P: rows written, done of N
    end
    I->>D: RequestUpload, PUT, ConfirmUpload - a private TABLE_EXPORT, as the caller
    D-->>I: an expiring link
    I-->>P: the file is ready - restok-yyyy-mm-dd-hhmmss.xlsx and its link
```

| | |
| --- | --- |
| which restocks | THE LIST'S PREDICATE (`restockListScope`, `restock_list_scope.go`) with the request's filter as sent — the status tab, the courier and every other filter included — ANDed with `team_id = team`, as `RestockSellingStat` reads it: a selling team is never a restock's warehouse, so for one this narrows nothing the list shows; for any other team it keeps the warehouse side's restocks, and their money, out ([the-warehouse-sees-the-cod-it-paid](../../technical/frontend/restock_decision.md#the-warehouse-sees-the-cod-it-paid)) |
| the walk | the list's order, `id DESC`, KEYSET `id < last` in steps of `san_export.Batch` (200) — a restock raised mid-export is never repeated or skipped (OrderExport's walk). Per step: the page, its lines (one query, as the list preloads them), the trail's by-line flags (`restockStepOverrides`, the list's own one lookup), and five by-id name reads, each chunked to 200 ids |
| the columns | sheet *Restok*: Order ID · Resi (text, trimmed — a leading 0 kept) · Pemasok (EVERY line's supplier and store, each pair once in line order: `Supplier · Toko`, `Supplier · tanpa toko`, `Supplier #id` / `Toko #id` unresolved; *Belum terhubung ke supplier* when no line names one — the cell shows the first and *+N pemasok lain*) · Gudang (`Gudang #id` unresolved) · Produk (`N produk · M pcs (codes)`, the pieces ORDERED) · Total (Σ lines + shipping in the screen's order, `committedValue` — exact, a number) · Kurir (the channel's NAME, as its badge; empty for none) · Status (the badge's word) · Dibuat / Diterima (`yyyy-mm-dd hh:mm` WIB, as the cell prints the moment; Diterima empty until accepted) · Dibuat oleh / Diterima oleh (the name, `#id` unresolved, `(oleh tim Root)` when Root acted from outside — an-override-shows-a-platform-badge; empty when not recorded) |
| the names | `inventory_v1.ExportStore` — the 10th `NewService` dependency — adapted in `cmd/app_development/restock_exports.go`: the file through the supplier exports' `storeTableExport` (a private `TABLE_EXPORT` document, as the caller, an expiring link carrying its name); teams and people by OrderExport's forwarding clients (`newOrderExports`); couriers by `ShipmentChannelByIds` (name, a deleted channel included); suppliers and stores by `SupplierByIds` / `SupplierChannelByIds` under the exporting team (the reads the screen names its rows with). Nil store → `Unimplemented` |
| who | `ROLE_ROOT`, `ROLE_ADMINISTRATOR`, `ROLE_SELLING_OWNER`, `ROLE_SELLING_ADMIN`, `ROLE_SELLING_CS` — whoever reads the selling list (OrderExport's rule); no warehouse role. NOT marked a read: it stores a file, so the admin team's monitor and an agent's credential are refused ([monitoring-keeps-what-only-reads](../../technical/frontend/context_decision.md#monitoring-keeps-what-only-reads)); the screen hides Ekspor while monitoring. Scope `team_id` |
| pinned by | `restock_request_export_test.go`: the file's rows = `RestockRequestList` paged (25 a page) under 20 filters — each tab, two couriers, a warehouse, who raised, who accepted, a product, three date fields' windows, three searches, several at once, nothing — cell for cell, 459 restocks over three steps; the columns cell by cell (leading 0, trimmed resi, joined suppliers, unresolved names, exact money, WIB moments, Root's acts); the raising side only; at most 200 ids a lookup; no store = Unimplemented; the policy (roles, a server stream, not a read); and, mounted behind the access interceptor with monitoring on, a warehouse Owner, another team's Owner and the admin team's monitor refused while the monitor still reads the list. Mutation-checked (filter or status ignored, `team_id` dropped, keyset `<=`, one step only, flags dropped, names unchunked, the stored total, the RPC marked a read) |
| perf | `TestPerf_RestockRequestExport` (perfaudit) on the statistics' 50 000 restocks / 200 000 lines, names in-process: one team's whole history, 10 000 restocks = 50 steps, 152 statements, 623 KB — median ≈1.9 s on a quiet host, ≈5.3 s with an e2e run beside it; per step the page ≈16 ms, its 800 lines ≈12 ms, the flags ≈1.7 ms. Accepted tab (5 000) ≈3.2 s, a courier (1 429) 0.2–2.7 s, 30 days ≈55 ms, a code search ≈0.2–0.5 s, every filter ≈25 ms. The real adapter adds five Connect reads per step. No index added, no audit file |

## RestockRequestByIds — several restocks in one read (built 2026-11-16)

Cetak Label read every restock on its print with two calls each — `RestockRequestDetail`, then `RestockRequestLabels` for
an accepted one — 100 calls for 50 restocks
([the-labels-mark-their-one-by-one-read](../../technical/frontend/restock_decision.md#the-labels-mark-their-one-by-one-read)).
Now it is ONE call, the guideline's ByIds shape: the ids (1–50 — a print holds at most fifty,
[at-most-fifty-restocks-a-print](../../technical/frontend/restock_decision.md#at-most-fifty-restocks-a-print)), the slices
asked, an answer keyed by restock id.

```mermaid
flowchart LR
    IDS["ids, 1 to 50"] --> R["RESTOCK_REQUEST — Detail's scope: team_id = team OR warehouse_id = team"]
    IDS --> L["LABELS — Labels' scope: warehouse_id = team AND accepted"]
    R --> A["the restock as the list reads it — its lines, no trail"]
    L --> B["restockLabelSets — the one builder RestockRequestLabels reads too"]
```

| | |
| --- | --- |
| scope | each slice keeps the scope of the one-restock read it stands for; an id outside it, or unknown, is ABSENT — the id itself never confirms it exists |
| a restock not accepted | carries no LABELS item; one restock that cannot print never fails the read for the others |
| who | `RestockRequestLabels`' roles — the warehouse side; a read (agent, monitor) |
| statements | fixed, whatever the count: the restocks and their lines (2), the by-line overrides (1), the accepted rows (1), the labels and the excluded units (2) |
| perf | 50 accepted restocks over the ledger background and 50 000 more restocks: 6 queries, ~23 ms, all index scans; the page's old 100 calls on the same seed: 700 queries, ~366 ms (`restock_request_by_ids_perf_test.go`) |

## OwnerStockByIds / OwnerStockStat — the catalogue owner's stock (the selling team's product list)

Every other read in this service answers **for a warehouse**: the caller is the building, and
`team_id` is that building's team. These two answer **for the selling team that owns the goods** —
*how much of my product is on a shelf, anywhere, and what is it worth* — which no RPC could answer
before.

### Ownership is written on the batch

A batch carries its owner, written at mint and never changed
([a-batch-carries-its-owner](../../business/inventory/warehouse_transfer_decision.md#a-batch-carries-its-owner)): the
restock's selling team, or the source batch's at a transfer. Every owner read filters `batches.team_id`, so a caller
passing another team's product id matches none of its batches and gets nothing back — no climb through restocks, and
no trust placed in the client.

```mermaid
flowchart LR
    R["restock accept - team 12's restock"] -->|"team_id = 12"| B7["batch 7 at Gudang A"]
    B7 -->|"transfer accept copies it"| B31["batch 31 at Gudang B - team 12"]
    B7 --> Q["OwnerStockByIds as team 12 - both batches"]
    B31 --> Q
```

### The page's three reads

The product list is one screen over three services, and each answers for the **whole page** rather
than per row — a per-row fetch is an N+1 that only reveals itself once a real catalogue is loaded.

```mermaid
sequenceDiagram
    participant UI as Products (selling team)
    participant P as product_service
    participant I as inventory_service
    participant S as selling_service

    UI->>P: ProductList (team, ACTIVE or ARCHIVED, q, page)
    P-->>UI: the page's products + ids

    par one round trip, two services
        UI->>I: OwnerStockByIds (team, ids, warehouse lens)
        I-->>UI: ready, ongoing, in transit, HPP spread, oldest batch, last restock
    and
        UI->>S: OrderProductActivityByIds (team, ids)
        S-->>UI: last order, units sold in 30d
    end
```

The stat row above the tabs is the same three questions asked of the whole catalogue —
`ProductList` for the count, `OwnerStockStat`, `OrderActivityStat` — and deliberately **not** a total
of the visible page: a headline that moved every time somebody typed in the search box would be
describing the search rather than the business.

### The rules these reads keep

| Rule | Why |
| --- | --- |
| Unknown-cost batches add **units, not money** | A batch whose HPP was never recorded is not free (#74). It counts in `ready_qty` and contributes nothing to `ready_value`; `cost_known` says whether the spread means anything at all. |
| The cost **spread**, not an average | The same product genuinely arrives at different prices. The average is exactly what hides that. |
| Oldest batch = oldest with **ready units** | A delivery that has sold out is not old stock; it is gone. Dating the column from it would flag healthy products as stale. |
| Ongoing is an **estimate** and never summed into ready | Its cost settles on what actually lands (#74). |
| In transit is **never** summed into ready | The units of a transfer between its two legs are in neither warehouse's book ([the-transfer-is-where-goods-in-transit-are](../../business/inventory/warehouse_transfer_decision.md#the-transfer-is-where-goods-in-transit-are)). |
| A **cancelled** order is not a sale | On the selling side, both `last_order_unix` and the 30-day units exclude cancelled orders — otherwise a dead product reads as alive on the strength of a mistake somebody corrected. |
| A product with nothing behind it is **absent**, not zeroed | The caller knows which ids it asked about. "Nothing to say" travels lighter, and the UI renders it as *unknown* rather than a confident `0` beside a full shelf. |

### The warehouse lens

`filter.warehouse_id = 0` means every warehouse holding this team's goods. Set it and **every figure
restates as that one building's** — which is the honest reading, because stock is held per warehouse
and a total can never tell you whether *one* of them can fill an order. The UI says so out loud by
appending the warehouse's name to each stock column header.

### In transit

Built 2026-11-15 — the backend, then the screens the same day: the product list's *Dalam transfer* column (while the strip's figure is above zero), the phone fact, the stat tile and the product page ([the-in-transit-column-shows-while-any-is-in-transit](../../technical/frontend/products_decision.md#the-in-transit-column-shows-while-any-is-in-transit)).
`OwnerStockItem.in_transit_qty` / `in_transit_value` (10–11) and `OwnerStockPreview.in_transit_qty` /
`in_transit_value` (6–7): the units of the team's warehouse transfers **between the two legs**, and what the out-leg took
for them ([the-transfer-is-where-goods-in-transit-are](../../business/inventory/warehouse_transfer_decision.md#the-transfer-is-where-goods-in-transit-are)).

| | |
| --- | --- |
| counts | a transfer with its out-leg written, in `created`, `process`, `shipped`, `arrived` or **`lost`** — no ledger moves at a loss, so a lost box stays in transit until it turns up and is accepted ([cancel-before-processed-lost-only-in-transit](../../business/inventory/warehouse_transfer_decision.md#cancel-before-processed-lost-only-in-transit)) |
| does not count | `cancel` (the out-leg rolled back) and `accepted` (booked at B — whatever arrived good, broken or missing). Read by **status**: a cancel keeps `outbound_transaction_id` on the row, so "an outbound and no inbound" in SQL would count every cancelled transfer |
| value | the lines' `total` — what the out-leg took ([the-system-fills-a-transfers-prices](../../business/inventory/warehouse_transfer_decision.md#the-system-fills-a-transfers-prices)), exact |
| the lens | under the **receiving** warehouse only — B sees what is on the road to it, A (whose book already shows the units gone) sees none; the Transfer metric's rule ([the-inventory-metrics-prototype-is-accepted](../../business/analytic/rpc_provide_decision.md#the-inventory-metrics-prototype-is-accepted)) |
| equals | the Neraca's in transit for today (`WarehouseTransferInTransitAsOf`), and its rule per product and per receiving warehouse (`TestOwnerStockInTransit_AgreesWithTheNeracasInTransit`) |
| a product only on the road | is a row (nothing ready, N in transit), not absent |
| the query | one per call: the page's lines by `(transfer_id, product_id)` inside `transfer_id = ANY(ARRAY(<the team's open transfers>))` — an InitPlan over inventory `00045`'s partial index `warehouse_transfers_in_transit_idx (team_id, to_warehouse_id) WHERE <the predicate above>`; the stat joins the same transfers to their lines |

**Performance** — `TestPerf_OwnerStockInTransit` (`-tags perfaudit`): the ledger background (one team's 50 000 batches,
10 000 restocks) plus 50 000 transfers (five teams × 10 000, 200 open each) and ~100 000 lines; the page asks for products
that ALL have something on the road. The in-transit statement, median, custom plan (generic plan the same):

| case | a plain join | the fenced read, no index | with `00045` |
| --- | --- | --- | --- |
| `OwnerStockByIds` 20 ids | 11.2 ms (generic 36.9) — hashed, it **scanned every transfer line** | 3.9 ms | **1.2 ms** |
| `OwnerStockByIds` 200 ids | 12.2 ms (generic 26.3) | 4.8 ms | **1.8 ms** |
| `OwnerStockByIds` 200, lens | — | 2.5 ms | **1.0 ms** |
| `OwnerStockStat` | — | 4.6 ms (a parallel **seq scan** of `warehouse_transfers`) | **1.7 ms** (EXPLAIN 0.8 ms) |
| `OwnerStockStat`, lens | — | 4.0 ms | **1.2 ms** |

Four statements per call at 1, 2 and 200 ids (`TestOwnerStockByIds_InTransitIsOneStatementPerPage`), no N+1. The index
is a pure one (`a-pure-index-is-added-without-asking`): no result changes. Not heavy, no audit file. Whole calls: ByIds
4–19 ms and Stat 14–30 ms there, most of it the **pre-existing** last-restock read (`MAX(created_at)` over the team's
restock batches: a hash join of the team's 50 000 batches with their transactions, ≈23 ms for the stat, 10–13 ms for a
page) — under every audit threshold at that size, unchanged by this pass, linear in the team's batch count.

## BatchList — the warehouse's batch list: *expiring soon* is units left (2026-11-15)

`BatchList` (`inventory_v1/batch_list.go`) is the warehouse's Batch list and a product's Batches tab. Its *Kedaluwarsa
≤ 30 hari* filter (`BATCH_EXPIRY_FILTER_EXPIRING_SOON`) and the strip's `expiring_soon_count` count only batches **with
units left** — `stock_count > 0 AND expired_at IS NOT NULL AND expired_at < soonCutoff(now)`
([expiry-is-a-report](../../business/inventory/context_decision.md#expiry-is-a-report): *"batches with units left whose
`expired_at` falls within a window"*). Until then an emptied batch expiring soon was listed and counted. The list itself
still shows depleted rows under every other filter (by design — `pages/batches/index.tsx`).

The predicate is written as the partial index's own (`batches_expiry_idx (warehouse_id, expired_at) WHERE stock_count >
0 AND expired_at IS NOT NULL`, inventory `00025`), so the soon filter's three statements read through it. The strip's
count rides the ready value's aggregate over the filtered rows — still 3 statements, none added.

**Performance** — `TestPerf_BatchList_ExpiringSoon` (`batch_list_expiry_perf_test.go`, `-tags perfaudit`): one warehouse
with 60 000 batches over four years, every one with an expiry (−2 … +2 years) and nine in ten emptied, beside the ledger
background's 50 000; each soon-filter statement timed against the same statement with the old predicate, old/new
interleaved on one seed (median of 5):

| statement (soon filter on) | before | after | plan after |
| --- | --- | --- | --- |
| the count | 33.4 ms | 12.1 ms | Bitmap Index Scan on `batches_expiry_idx` (was a seq scan of `batches`) |
| the page (limit 50) | 168.9 ms | 26.5 ms | the same — 3 120 rows matched, not 31 204 |
| the strip (ready value + expiring count) | 37.9 ms | 13.6 ms | the same |
| the strip, no filter (every batch of the warehouse) | 52.0 ms | 54.2 ms | unchanged seq scan — the extra `stock_count > 0` is per-row arithmetic, nil |

The handler under the soon filter: ≈ 54 ms median wall (3 statements). Test:
`TestBatchList_ExpiringSoonCountsOnlyBatchesWithUnitsLeft` (an emptied batch expiring in 10 days is neither listed under
the filter nor counted; one with units is; the unfiltered list still shows both) — mutation-checked on each half.

## RestockRequestArrive — the courier's charge noted at Tiba (built 2026-11-18)

The warehouse may note the courier's charge as it signs for the box — the amount, its note and the photo of the slip —
and the restock keeps it in the columns Terima writes (`warehouse_additional_cost`, `_note`, `_file`). Terima opens with
it and its figure is final: it **replaces** Tiba's, never adds to it. The money moves only at Terima
([the-courier-charge-is-noted-at-tiba-and-final-at-terima](../../business/inventory/restock_decision.md#the-courier-charge-is-noted-at-tiba-and-final-at-terima),
[the-cod-can-be-noted-when-the-box-arrives](../../technical/frontend/restock_decision.md#the-cod-can-be-noted-when-the-box-arrives)).

```mermaid
sequenceDiagram
    participant W as warehouse (sign dialog)
    participant H as RestockRequestArrive
    participant DB as restocks
    participant A as RestockRequestAccept
    participant BAL as liability
    W->>H: team, restock, charge + note + slip (all optional)
    H->>H: the charge as typed, its note optional - a slip only with a charge
    H->>DB: SELECT … FOR UPDATE (the restock row, as before)
    H->>DB: status arrived, arrived_by/at, the charge, its note, the slip (only with a charge)
    Note over H,BAL: no event, no money — a sign publishes nothing
    W->>A: Terima, opened with Tiba's charge, note and slip — edited or not
    A->>DB: the same row FOR UPDATE, then Terima's charge, note and slip — REPLACING Tiba's
    A--)BAL: Restock Accepted after commit, carrying Terima's figure — the selling team's debt, once
```

| | |
| --- | --- |
| the request | `RestockRequestArriveRequest.warehouse_additional_cost` (3, `double`, ≥ 0, finite), `_note` (4, ≤ 200), `_file` (5, ≤ 500) — Accept's three fields, Accept's rules |
| validation | as Terima's: the note is optional ([the-couriers-charge-note-is-optional](../../business/balance/context_decision.md#the-couriers-charge-note-is-optional) — `errRestockCostNoteMissing` is gone, #146), so an amount alone is kept; a slip without a charge is dropped; a negative or non-finite charge is the contract's to refuse |
| stored | on the restock row the sign already updates, in the same `UPDATE` as the status — no migration (the columns are 00024's and 00052's) |
| the slip | uploaded by the dialog the moment it is picked, under the restock's warehouse — Terima's way (`useReceiptUpload`, an order receipt); both detail pages read it back through `RestockDoorPhotos` as they read Terima's |
| shown | the selling page's Ongkir COD section and the warehouse page's Kiriman fact show a charge noted at Tiba as they show Terima's, its line saying it is noted — final at Terima, owed from then |
| Terima | opens with the charge, its note and its slip (the slip as a kept photo, its link from `RestockDoorPhotos`); what it sends is stored as is — Tiba's untouched, changed, or removed (0 / no slip) |
| money | none at Tiba: Arrive publishes no event, and liability posts the courier's debt only from *Restock Accepted* ([balance-posts-the-couriers-debt-from-the-event](../../business/inventory/restock_decision.md#balance-posts-the-couriers-debt-from-the-event)), which carries Terima's figure. A box signed for can no longer be lost or cancelled (both ongoing-only), so a noted charge reaches money only through Terima |
| figures | `RestockCodPaidStat` counts accepted restocks only, so a charge only noted at Tiba is not in *Ongkir COD dibayar* until Terima. `RestockSellingStat`'s `courier_charge` sums the column on every status, so an arrived restock's noted charge shows under its status (Tiba) — the restock's own figure, as its page shows it *(Not asked — the build's default)* |
| concurrency | the restock row's existing `FOR UPDATE` — no new lock, the charge is three more columns in the sign's own `UPDATE`. A sign racing Terima: sign first → Terima replaces its charge; Terima first → the sign is refused (FailedPrecondition, a counted box has nothing to sign). `TestRace_RestockArriveCharge_TerimasFigureWinsWhenItCommitsLast` (16 rounds, both orders hit): Terima's figure, note and slip kept every round, *Restock Accepted* once with it. Mutation-checked: without the sign's lock, Tiba's charge overwrote Terima's and the status fell back to arrived in round 1 |
| tests | `restock_request_arrive_charge_test.go` — kept and read back by both sides (slip signed for both); Terima's validation; no money (no event, no liability call; lost and cancel refused after the sign); Terima's figure replaces Tiba's (stored, one event, the landed price); Tiba's sent untouched posts once, Terima's none drops it; a late lost box takes the charge; a charge on a counted box refused. Each mutation-checked |

## Restock tags (built 2026-11-18, backlog #87)

A restock carries **tags**; both restock lists show and filter by them, and both sides of a restock tag it
([a-restock-tag-is-system-or-custom](../../business/inventory/restock_decision.md#a-restock-tag-is-system-or-custom),
[custom-tags-are-shared-system-tags-are-the-admins-and-the-apps](../../business/inventory/restock_decision.md#custom-tags-are-shared-system-tags-are-the-admins-and-the-apps),
[a-restock-problem-is-a-system-tag](../../business/inventory/restock_decision.md#a-restock-problem-is-a-system-tag),
[the-restock-tags-prototype-is-accepted](../../technical/frontend/restock_decision.md#the-restock-tags-prototype-is-accepted)).
One app-wide list (`tags`, database-schema.md *Restock tags*), a name one tag whatever its case. The messages are in
`proto/warehouse/inventory/v1/restock_tag.proto`, the RPCs on `RestockRequestService`; the handlers are
`inventory_v1/restock_tag_*.go`, `restock_request_tag_*.go`, `restock_request_system_tag_*.go` on `restock_tags.go`.

| RPC | who (proto policy) | what |
| --- | --- | --- |
| `RestockTagList` | every team role; a READ, so the admin team's monitor reaches it | the app-wide list, the system's first then by name, `q` narrowing, paged (a picker asks one large page) |
| `RestockTagManageList` | Root, Administrator | the same, each tag's `restock_count` (every team's) — *Kelola tag* |
| `RestockTagCreate` | Root, Administrator, every selling / warehouse role | a **custom** tag; a name that exists, any case, answers THAT tag with `created` false — never a twin |
| `RestockTagSystemCreate` | Root, Administrator | a **system** tag, same answer for a name that exists |
| `RestockTagRename` | Root, Administrator | a name another tag carries → AlreadyExists; an app tag → FailedPrecondition |
| `RestockTagDelete` | Root, Administrator | takes it off every restock and says how many (`restock_count`); an app tag → FailedPrecondition |
| `RestockRequestTagAdd` / `Remove` | Root, Administrator, every selling / warehouse role (not a monitor) | a **custom** tag on / off a restock the caller's team is a side of (the seller's own, the warehouse's incoming) — another team's is NotFound; a system tag → PermissionDenied |
| `RestockRequestSystemTagAdd` / `Remove` | Root, Administrator | an admin's **system** tag on / off; a custom tag → InvalidArgument; an app tag → FailedPrecondition |

- **Why the admin acts are their own messages**: inside a team scope `GetCallerRole` answers the scope's role, so a
  handler cannot tell Root from a team's owner; the platform roles are the proto's `request_policy` on separate
  requests, and the interceptor refuses everyone else before the handler runs.
- **Every status** (the owner's 🔄 under the accept, as
  [the-note-is-edited-in-any-status](../../technical/frontend/restock_decision.md#the-note-is-edited-in-any-status)): a
  tag goes on and comes off an ongoing, arrived, accepted (Diterima), lost or cancelled restock alike
  (`TestRestockRequestTagAdd_InEveryStatus`). A put-on already on, or a take-off not on, is no change; both answer the
  restock's tags after. Who put a tag on is kept on its row (`added_by_user_id`, `added_by_is_override`); no trail row.
- **The app's tags are locked** for everyone, admins included: *Barang kurang* / *Barang rusak* (`app_task`) are never put
  on, taken off, renamed or deleted by hand. When one comes off waits on the problem's solution (not decided).

```mermaid
sequenceDiagram
    participant U as a side's user
    participant H as RestockRequestTagAdd
    participant DB as restocks / tags / restock_tags
    participant D as RestockTagDelete (admin)
    U->>H: team, restock, tag
    H->>DB: the restock has the team as a side? (else NotFound)
    H->>DB: SELECT tag … FOR KEY SHARE (gone → NotFound)
    H->>H: custom? (system → PermissionDenied)
    H->>DB: INSERT restock_tags … ON CONFLICT DO NOTHING
    H-->>U: the restock's tags
    D->>DB: SELECT tag … FOR UPDATE — waits for a put-on in flight
    D->>DB: COUNT, DELETE tag (cascade takes it off every restock)
```

**Terima puts the problem tags on.** `RestockRequestAccept` writes, in its own transaction after the problem rows,
*Barang kurang* when it recorded missing units and *Barang rusak* when broken ones (`putAppTags`, one statement, the app
as the hand) — a refused accept leaves the restock untagged (`restock_request_accept_tags_test.go`). Migration `00055`
tagged the restocks already accepted with problem rows the same way.

**The list filter.** `RestockRequestListFilter.tag_ids` (12): none = any tag; several = a restock carrying **ANY** of
them, as `EXISTS (SELECT 1 FROM restock_tags rt WHERE rt.restock_id = restocks.id AND rt.tag_id IN ?)` inside
`restockListScope` — so `RestockRequestList`, `RestockSellingStat` and `RestockRequestExport` narrow alike (the #72 matrix
test `TestRestockSellingStat_EveryFilterNarrowsAsTheList` carries it: every filter × both teams, the cards equal the tab
totals), and a restock with two picked tags is one row. **Reads carry tags**: `RestockRequest.tags` (52) on the list's
rows and the detail (`withRestockTags`, one statement per page); the export's file has a *Tag* column after Status
(names joined, the system's first).

**Volume** (`restock_tags_perf_test.go`, perfaudit: 50 000 restocks, 23 400 `restock_tags`): every list case 3.7–27 ms
median (the problem list 14 ms on page 1, 27 ms on page 50; the selling statistics 10 ms). The pure index
`restock_tags_tag_idx (tag_id, restock_id)` (in `00055`, a-pure-index-is-added-without-asking) takes a rare tag's list
from 7.7 to 3.7 ms, the admins' per-tag count from 7.6 to 4.1 ms and the delete's take-off from 1.69 to 0.11 ms; the
problem list is driven by the team's own scope either way.

**Races** (`restock_tags_race_test.go`, raceaudit): eight creates of one new name in five spellings → one tag, one
`created`; a put-on against a delete, both orders → never a row left on a deleted tag (the put-on lands and is taken
off, or is NotFound); two renames onto one name → one lands, the other AlreadyExists.

## RestockRequestAccept — the expiry read off the box (2026-11-15)

Each accept line carries an optional `expires_on` — a Jakarta day, `YYYY-MM-DD`, empty = none
([the-warehouse-types-the-expiry-at-the-accept](../../business/inventory/context_decision.md#the-warehouse-types-the-expiry-at-the-accept)):
the receiving warehouse reads it off the box, the soonest printed date when the box mixes several. The handler turns it
into that day's Jakarta midnight (`expiryDay`, `restock_request_accept.go`) and `PostRestock` passes it on the line's
`Mint.ExpiredAt` (`inventory_mutations/post_restock.go`) — so it lands in `batches.expired_at` of the batch that line
mints, in the same insert. A line with no good unit (nothing received, or all broken) mints no batch, so its date is
stored nowhere; the screen does not send it either. A past day is accepted (the box says what it says —
[the-expiry-prototypes-are-accepted](../../technical/frontend/batches_decision.md#the-expiry-prototypes-are-accepted));
a day of the right shape that is not on the calendar (`2026-02-30`) is `InvalidArgument` (`errRestockExpiryInvalid`),
nothing written. A transfer, a return and a received-count correction already copy the source batch's expiry — unchanged,
now pinned from an accept-typed date (`TestRestockRequestAccept_TheExpiryTravelsWithATransfer`).

**Performance** — nil cost: the date rides the existing `MintBatches` insert; no statement added (audit
[RestockRequestAccept.md](../../../audits/services/inventory_service/performances/RestockRequestAccept.md) History row).
Tests `restock_request_accept_expiry_test.go` (a dated line with broken units, an undated line, a line where nothing
arrived and one all broken — both dated, neither stored; no date at all; a past date, then listed under *Kedaluwarsa ≤ 30
hari*; a day not on the calendar refused; carried by a transfer) — mutation-checked.

**OwnerBatchList** already returns each batch's expiry (`StockBatch.expires_on_unix`, the shared `batchRowToProto`) —
confirmed by the same test reading the accept's date back through it; the product page's Batch section now draws it.

## BatchList — each row names its product's racks (2026-11-15)

`StockBatch.rack_codes` (BatchList only): the racks the batch's **product** sits on in that warehouse now — the
`product_placements` rows with units on them, by code in the pick walk's order
([the-expiry-report-is-the-batch-list](../../business/inventory/context_decision.md#the-expiry-report-is-the-batch-list):
*"each row naming the racks its product sits on"*). A rack counts per product, never per batch, so two batches of one
product name the same racks. A batch with nothing left names none (the screen's —); a rack the product left (its row at
0) is not named — ProductPlaces' rule. `withProductRacks` (`batch_list.go`) reads them for the whole page in **one
statement** after the page (`product_placements ⋈ placements`, `product_id IN (page's products with units left)`), none
when no row has units left — 4 statements per call instead of 3, whatever the page size
(`TestBatchList_TheRacksAreOneStatementPerPage`, pages of 1 and 30).

**Performance** — `TestPerf_BatchList_Racks` (`batch_list_racks_perf_test.go`, `-tags perfaudit`): one warehouse with
60 000 batches of 3 000 products (nine in ten emptied, every one with an expiry), 600 racks, each product on 3 racks with
units and 3 it left (18 000 rack rows), beside the ledger background's 50 000 batches and 10 000 rack rows:

| call | racks statement (execution) | plan | whole call, median wall |
| --- | --- | --- | --- |
| unfiltered, page 50 (5 rows with units) | 0.07 ms | index scan on `product_placements_one_per_product`, nested loop to `placements_pkey` | 122–215 ms |
| unfiltered, page 200 (20 with units) | 0.23 ms | bitmap scan on the same index | 226–305 ms |
| *Kedaluwarsa ≤ 30 hari*, page 50 (50 with units) | 3.1 ms | the same scan, a hash join over all 10 600 placements | 68–84 ms |
| *Kedaluwarsa ≤ 30 hari*, page 200 | 3.3 ms | the same | 34–39 ms |

The whole call is the pre-existing count / page / strip statements (unchanged by this pass, noisy host); the racks read
adds 0.1–3.3 ms. Not heavy, no audit file. Tests `batch_list_racks_test.go` (two racks by code, another warehouse's rack
not named, an emptied batch names none while its sibling names both, a product on no rack names none) — mutation-checked.

## BatchList — the team filter (2026-11-16)

`BatchListFilter.owner_team_id` — whose goods ([the-batch-list-filters-by-team](../../technical/frontend/batches_decision.md#the-batch-list-filters-by-team),
owner: *"oke, kasih tim"*): only the batches that selling team owns, read off `batches.team_id`, the owner written at mint
([a-batch-carries-its-owner](../../business/inventory/warehouse_transfer_decision.md#a-batch-carries-its-owner)) —
inventory's own column, so it is one more predicate in `base()` and narrows the page, the count and the strip (ready
value, expiring soon) in the same three statements. 0 = every team's, as before. It shows a warehouse nothing new: every
row already names its owner. The Batch list sends `?team=` as it (`useWarehouseBatches`), and the TeamSelect's ⚠
`teamFilter` is gone.

**Performance** — `TestPerf_BatchList_OwnerTeam` (`batch_list_team_perf_test.go`, `-tags perfaudit`): one warehouse with
60 000 batches (nine in ten emptied) owned by 43 teams — half one team's, a tenth another's, 60 a third's — beside the
ledger background's 50 000; median of 5, page 50:

| call | median wall | statements | plan of the count / strip |
| --- | --- | --- | --- |
| unfiltered | 112 ms | 4 | seq scan of the warehouse's batches (unchanged) |
| team holding half (30 000) | 98 ms | 4 | parallel seq scan, the team as a filter |
| team holding a tenth (12 000) | 56 ms | 3 | bitmap scan on `batches_last_price_idx` (`warehouse_id, team_id`, …) |
| team holding 60 | 9.8 ms | 3 | the same |
| a tenth, page 40 | 98 ms | 3 | the page: `batches_pkey` backward, the team as a filter |
| 60 + *Kedaluwarsa ≤ 30 hari* | 7.3 ms | 3 | `batches_expiry_idx` |

A filtered call is never slower than the unfiltered list; the cost is the pre-existing count and strip over the filtered
set. A candidate `(warehouse_id, team_id, id)` index, built in the same probe, measured mixed (a tenth 56 → 44 ms, its
page 40 98 → 62 ms, but half 98 → 110 ms and the unfiltered call noisier) — no clear gain, so **no index added**
(`a-pure-index-is-added-without-asking` needs one). Tests `batch_list_team_test.go`
(`TestBatchList_FiltersByOwnerTeam`, `_OwnerTeamPages`, `_OwnerTeamWithTheOtherFilters`) — mutation-checked.

## BatchList / BatchDetail — a return's batch names its order (2026-11-16)

`StockBatch.return_order_id` (BatchList and BatchDetail only) — for a batch a RETURN minted, the order whose return it is,
so the batch screens read *Retur · order #<id>* and open that order's warehouse page, `/warehouse-orders/:id`, where the
return was accepted ([a-returns-batch-opens-its-order](../../technical/frontend/batches_decision.md#a-returns-batch-opens-its-order)).
Inventory knows the batch's `return` transaction (`batches.transaction_id`, `tx_type = 'return'`) and nothing of orders;
selling_service holds the link (`orders.return_transaction_id`, written by `OrderReturnAccept` in the move to
`return_completed`). So the read asks selling, once per page:

```mermaid
sequenceDiagram
    participant UI as Batch list / a batch's page
    participant INV as inventory_v1 BatchList / BatchDetail
    participant ROOT as composition root (return_orders.go)
    participant SELL as selling_v1.OrderIDsByReturnTransactions
    UI->>INV: BatchList(team = the warehouse, page)
    INV->>INV: the page's batches (unchanged statements)
    INV->>INV: collect the page's distinct return transactions
    alt the page holds a return's batch
        INV->>ROOT: SellingOrders.OrderIDsByReturnTransactions(ids) — ONE call
        ROOT->>SELL: plain function over selling's own table
        SELL-->>INV: transaction to order id (orders_return_transaction_idx)
    end
    INV-->>UI: each return batch carries return_order_id, every other batch 0
```

| | |
| --- | --- |
| the seam | inventory's `SellingOrders` (`inventory_v1/return_orders.go`; named `ReturnOrders` until 2026-11-18, when it also took the lost order a found names — [below](#a-found-naming-a-lost-order)), the 9th `NewService` dep (nil = names none); the composition root's `NewInventoryReturnOrders(db)` (`cmd/app_development/return_orders.go`) calls selling's PLAIN function `selling_v1.OrderIDsByReturnTransactions` — the `productHistory` shape: a `*selling_v1.Service` dep would close a Wire cycle, selling already takes stock through inventory (`stock_picker.go`) |
| one call per page | the page's return transactions, deduplicated; no call when the page holds no return's batch; never one per row |
| what leaves selling | order ids only — no money, no status. The batch read is already scoped to the warehouse holding the batches, which is the warehouse that accepted those returns |
| a label, not the read | the order side failing logs a warning and the batches read as before (`return_order_id` 0, *Retur* with no link) |
| 0 | every other origin; a return no order names yet (its stock went in, the order's move has not landed); `OwnerBatchList` |
| the index | selling 00050 `orders_return_transaction_idx` — `orders (return_transaction_id) WHERE return_transaction_id IS NOT NULL` (00049 had left the column unindexed: nothing read orders by it) |

**Performance** — `TestPerf_ReturnOrders` (`cmd/app_development/return_orders_perf_test.go`, `-tags perfaudit`): one
warehouse with 60 000 batches, one in ten a return's and the newest 200 all returns' (the worst page); 200 000 orders,
6 180 naming a return; median of 15:

| call | without the order read | with it | statements |
| --- | --- | --- | --- |
| BatchList page 1 of 50 (all returns) | 52.9 ms | 53.8 ms | 4 → 5 |
| BatchList page 1 of 200 (all returns) | 53.5 ms | 54.1 ms | 4 → 5 |
| BatchList page 2 of 200 (20 returns) | 55.4 ms | 55.0 ms | 4 → 5 |
| BatchDetail of a return's batch | 0.91 ms | 1.12 ms | +1 |

The order read alone for the worst page's 200 transactions: **0.62 ms** with the index (index scan, 139 buffers) against
**43 ms** without it (parallel seq scan of every order, 4 256 buffers) — the worst BatchList page 54 → 103 ms unindexed.
So the index is added (`a-pure-index-is-added-without-asking`). Tests: `inventory_v1/batch_list_return_order_test.go`
(every return batch names its own return's order, a restock's keeps its restock and no order, a transfer's and a count's
none; one call per page and none for a page with no return; BatchDetail; the order side down), `selling_v1/
order_ids_by_return_test.go`, and `cmd/app_development/return_orders_test.go` — the batch named through the REAL
`OrderReturnAccept` and the real adapter. Mutation-checked.

## OwnerCostLayerList / OwnerBatchList / OwnerStockHistory — the owner's product DETAIL (#232)

`OwnerStockByIds` above answers per-product aggregates. These three answer **what those aggregates are
made of**, behind the selling team's product detail: its Price, Batch and Stock history tabs, which
until now had never shown a row.

They are not new questions — `CostLayerList`, `BatchList` and `StockHistory` have answered them for a
warehouse all along. But every one of those is scoped to the **warehouse team** and admits **warehouse
roles only**, so a selling team has no building to name and no role to ask with. The three owner reads
are the same questions asked by the team that owns the goods:

| | scope | warehouse | who may call |
| --- | --- | --- | --- |
| `CostLayerList` / `BatchList` / `StockHistory` | the warehouse team | **is** the scope | warehouse roles |
| `OwnerCostLayerList` / `OwnerBatchList` / `OwnerStockHistory` | the **selling** team | a **lens** (0 = all) | selling roles |

The warehouse becoming a *lens* rather than the scope is the substantive change. An owner's purchases
are not a fact about a building — 200 units in Surabaya and 300 in Jakarta are one purchase history —
so `warehouse_id` narrows the answer instead of defining it, and the Batch rows carry the building
they landed in as a column.

### The ledger the owner reads is the batch ledger

`OwnerStockHistory` reads the **batch rows** of the owner's batches (`batch_logs` joined to `batches.team_id`), not the
rack rows. A rack row answers for a SHELF — its count is a rack's running total, and a rack-to-rack move is among its
commonest rows — and none of that is a fact about what an owner holds. A move writes no batch row
([a-move-writes-two-rack-rows-and-no-batch-row](../../business/inventory/placement_decision.md#a-move-writes-two-rack-rows-and-no-batch-row)),
so it never appears here; every take, mint, adjustment and rollback does, each naming its batch.

**Its kinds stay the product page's** (#143): the warehouse's `StockHistory` now names a cancel `CANCEL` and a broken or
a found unit `BROKEN` / `FOUND`; this read answers them `RETURN` and `ADJUST`, as it always did (`productPageKindOf` —
[below the warehouse's kinds](#a-products-history-names-each-rows-batch-and-every-kind-backlog-142-143)). Its kind
filter is the shared `kindsWhere`: `RETURN` and `ADJUST` reach those rows as before. Pinned by
`TestOwnerStockHistory_KeepsItsKinds`.

### Why the balance is computed and not stored

`OwnerMovement.balance` is the owner's on-hand of that product **in that building** after the event —
a running `SUM(change_count) OVER (PARTITION BY warehouse_id ORDER BY id)` over their own batch rows.

- **Derived, not stored.** Stored, it would be a number maintained by two writers on different shelves
  of the same product with nothing serialising them: two concurrent receives would each read the same
  "previous" balance and write the same "after". Derived, it cannot drift from the rows it is made of.
- **The window runs BEFORE the filters.** Kind and date narrow the result *outside* the subquery.
  Summing after them would produce "the total of the adjustments I asked to see" — a number about the
  filter rather than about the stock.
- **`PARTITION BY warehouse_id`, always.** With the lens set it is a single partition and costs
  nothing. With the lens open it is what keeps each row's balance a statement about ONE building,
  rather than a total that adds together stock in cities which can never fill each other's orders.

---

## Koreksi Harga — `BatchRevalue` (built 2026-11-12)

The owning team corrects ONE batch's unit price, with a reason
([the-owning-team-revalues-with-a-reason](../../business/inventory/context_decision.md#the-owning-team-revalues-with-a-reason),
accepted as [the-correct-price-prototype-is-accepted](../../business/inventory/context_decision.md#the-correct-price-prototype-is-accepted),
floor [a-corrected-price-is-above-zero](../../business/inventory/context_decision.md#a-corrected-price-is-above-zero)) —
a typo or a markdown, never a late cost
([a-late-cost-is-an-expense-not-a-revaluation](../../business/inventory/context_decision.md#a-late-cost-is-an-expense-not-a-revaluation)).
It reprices the units LEFT: no unit moves, no rack row is written, units already gone keep the price they left at; its
own `revaluation` transaction, never rolled back
([revaluation-and-opname-are-transaction-types](../../business/inventory/transaction_decision.md#revaluation-and-opname-are-transaction-types)).
The flow is [batch.md](../../business/inventory/batch.md)'s *Change Price Flow Example*.

| | |
| --- | --- |
| who | the scoped team's selling Owner or Admin, plus Root and the System Administrator (policy); `is_override` from `san_auth.IsOverride` |
| whose | the batch's `team_id` must be the scoped team — another team's batch, or none, is NotFound (one answer) |
| refused before the transaction | a reason empty or only spaces (trimmed), over 200 — InvalidArgument; a new price ≤ Rp 0 (also the proto's `gt: 0`) — InvalidArgument |
| refused under the batch's lock | no units left; `expected_price_unit` ≠ the price now (the form is stale — the text names the price now); the same price — FailedPrecondition, nothing written |
| writes | `inventory_transactions` (`revaluation`, the owner's, the batch's warehouse, the reason) → `batch_logs` (0 units, `change_valuation` = Δ × units left, `price_unit_after` = the new price) → `batch_price_logs` (new price, Δ) → `UPDATE batches` (price, value, `updated_at`) → one `inventory_transaction_items` row (quantity 0, total = \|value change\| — the batch row carries the sign) |
| code | `inventory_v1/batch_revalue.go` → `inventory_mutations.PostRevaluation` → `inventory_ledgers.LockBatch` + `Revalue` (its own ledger function: `BatchWrites.Flush` never changes a price) |
| no event | no money and no unit moved; nothing listens |

```mermaid
sequenceDiagram
  participant UI as Product page - Koreksi Harga
  participant H as BatchRevalue
  participant M as PostRevaluation
  participant DB as Postgres
  UI->>H: team_id, batch_id, expected_price_unit, new_price_unit, reason
  H->>H: trim the reason, refuse empty or over 200, refuse a price at or below 0
  H->>M: one DB transaction
  M->>DB: SELECT batches WHERE id FOR UPDATE - the only lock
  M->>M: refuse another team's batch, no units left, a stale form, the same price
  M->>DB: INSERT inventory_transactions - revaluation, is_override
  M->>DB: INSERT batch_logs - 0 units, delta x units left, price_unit_after
  M->>DB: INSERT batch_price_logs - new price, delta
  M->>DB: UPDATE batches - price_unit, stock_valuation
  M->>DB: INSERT inventory_transaction_items - quantity 0, total abs of the change
  H-->>UI: price before and after, value change, units
```

**Concurrency** — it locks exactly ONE batch row and nothing before it, so it joins no cycle: a take (order, sample,
transfer-out, problem) or a count's finalize locks the product's batches in id order and simply queues behind or ahead
of it; it touches no rack, so an open count's rack lock neither blocks it nor is broken by it. Two corrections of one
batch: the second waits on the row, re-reads it, and is refused by `expected_price_unit`. Proved in
`batch_revalue_race_test.go` — see [lock-order.md](../../../audits/services/inventory_service/concurrency/lock-order.md#koreksi-harga-2026-11-12).

**Performance** — 6 statements whatever the batch's history (7 in the probe, with the test transaction's SAVEPOINT),
2.64 ms median against the background volume (`TestPerf_BatchRevalue`, 50 000 batches): over the 5-statement line by the
decided flow itself — [BatchRevalue.md](../../../audits/services/inventory_service/performances/BatchRevalue.md).

### What the reads say about a correction

| read | change | performance |
| --- | --- | --- |
| `StockHistory` (a batch's — `filter.batch_id`) · `OwnerStockHistory` | a correction reads as `MOVEMENT_KIND_REVALUATION` (out of ADJUST; the kind filter takes it); every batch row carries `price_unit_before` / `price_unit_after` / `value_change` (14–16) — before = after − value ÷ units on a correction, = after elsewhere (`priceExprs`, no join: `batch_price_logs` has no transaction id). A rack's history never shows a correction (no rack row) | per-row arithmetic, nil. The probe on a batch with 3 000 takes found each row's two by-transaction lookups (`refExpr`) SCANNING `idempotency_order_check` and `restocks` — pre-existing — fixed by inventory `00041`'s two pure indexes: the owner's history 12.5 s → ~19 ms, a batch's 203 → ~2 ms ([OwnerStockHistory.md](../../../audits/services/inventory_service/performances/OwnerStockHistory.md)) |
| `BatchDetail` | each figure from its own rows, never re-priced at today's price: `batch.line_cost` (Tiba) = arrived × the ACCEPTED price (`init_stock_valuation ÷ init_stock_count`, every batch read), `broken_value` / `lost_value` = the door's `restock_problem_items.total`, `used_value` = accepted value + Σ corrections − value left; `price_corrected` / `price_corrected_from` = the newest correction's price before it (*dikoreksi dari Rp …*) | the returns query became ONE pass over the batch's rows with FILTERs (returns, Σ corrections, the newest's price before), the transaction looked up only for a row that added units (a join over every row hashed all of `inventory_transactions` — caught on the probe, 10 ms and growing); the door's sum only for a restocked batch: 2 queries, 3.4 ms median on the 3 000-take batch (`TestPerf_BatchDetail_ALongCorrectedBatch`) — no audit file |

## Koreksi Jumlah Terima — `RestockReceivedCountCorrect` / `WarehouseTransferReceivedCountCorrect` (backend built 2026-11-13)

The receiving warehouse corrects an ACCEPTED restock's or incoming transfer's received count, line by line, with a
reason; it posts at once, no approval
([the-warehouse-corrects-a-wrong-stock-in-alone](../../business/inventory/adjustment_decision.md#the-warehouse-corrects-a-wrong-stock-in-alone),
accepted as [the-received-count-prototype-is-accepted](../../business/inventory/adjustment_decision.md#the-received-count-prototype-is-accepted)).
Never a rollback: an `adjustment` for the units still there
([a-rollback-only-undoes-a-take](../../business/inventory/transaction_decision.md#a-rollback-only-undoes-a-take)), at the
batch's price ([a-stock-in-correction-keeps-the-batch-price](../../business/inventory/adjustment_decision.md#a-stock-in-correction-keeps-the-batch-price)),
named *Jumlah terima dikoreksi*
([a-wrong-stock-in-is-a-received-count-correction](../../business/inventory/adjustment_decision.md#a-wrong-stock-in-is-a-received-count-correction)),
counted on its own day ([a-received-count-correction-counts-on-its-own-day](../../business/inventory/adjustment_decision.md#a-received-count-correction-counts-on-its-own-day)).
The proto: [received_count.proto](../../../proto/warehouse/inventory/v1/received_count.proto) (the shared line, history
row and form facts) and the two requests in `restock_request.proto` / `warehouse_transfer.proto`.

| | |
| --- | --- |
| who | policy `ROLE_ROOT`, `ROLE_ADMINISTRATOR`, `ROLE_WAREHOUSE_OWNER`, `ROLE_WAREHOUSE_ADMIN`; `team_id` scoped = the restock's `warehouse_id` / the transfer's `to_warehouse_id` (`lockTransfer` as B) — another warehouse, the selling team or the sending warehouse is NotFound; `is_override` from `san_auth.IsOverride` on the transaction, its rows and the correction rows |
| request | `team_id`, `request_id` / `transfer_id`, `reason` (1–200, trimmed), `lines[]` (1–500) of `ReceivedCountLine{item_id, expected_received_count, received_count, placement_id}` — only the lines that change; `placement_id` is the rack the units come off (out) or go onto (in) |
| refused before any lock (InvalidArgument) | an empty / space-only reason, over 200; a line twice |
| refused under the parent row's lock | not a line of it (InvalidArgument); a rack not this warehouse's (NotFound); not ACCEPTED (FailedPrecondition); `expected_received_count` ≠ the count now — *someone corrected it first; reload* (FailedPrecondition); no change, below the broken units, above ordered / sent — *a unit over the line is found stock: Adjust › Found* (InvalidArgument) |
| refused under the batch and rack locks (FailedPrecondition) | more out than the batch still holds (a restock line with no batch holds 0); more out than the named rack holds ([a-shelf-never-goes-below-zero](../../business/inventory/placement_decision.md#a-shelf-never-goes-below-zero)); a product a running count holds on that rack ([a-lock-stops-sales-and-cancels-too](../../business/inventory/opname_decision.md#a-lock-stops-sales-and-cancels-too)) |
| the batch | restock: the line's ONE batch (the accept's mint; when the line had no good unit, the first units in MINT it at the line's landed price, the next corrections find it). Transfer: the line's layers as if the count had been typed right at the accept — the good units fill the oldest layers, so units OUT leave the newest good layers' batches first and units IN fill the next layers' (a layer with no batch at B is minted at its own price, supplier and expiry, the owner's); one correction row per batch moved |
| writes, ONE `StockTransaction` | `inventory_transactions` (`adjustment`, the owning team, B / the restock's warehouse, the reason) → `batch_logs` + `product_placement_logs` (`restock_correction` / `transfer_correction`, at the batch's price) → `batches` / `product_placements` → `inventory_transaction_items` → the line's `received_count` / `arrived_count` → `restock_count_corrections` / `warehouse_transfer_count_corrections` → (restock) the door row, missing **signed** → the day's change rows |
| no Team Balance | nothing posts: a unit missing at the door is the selling team's own loss |
| event | restock only, after the commit: `RestockReceivedCountCorrected` (oneof 408, topic `restock-received-count-corrected`, id `restock-count-corrected:<transaction>`) — the restock, its two teams, supplier, `corrected_on` (the Jakarta day), the actor and per line the SIGNED `accepted_count` / `missing_count` with the line's `ordered_count` / `total_price`; supplier_service folds it (`supplier-count-corrected`). A transfer publishes nothing (no supplier figure, no balance reads a transfer door) |
| answer | the restock / transfer as Detail reads it for the caller |
| code | `inventory_v1/restock_received_count_correct.go`, `warehouse_transfer_received_count_correct.go`, `received_count_shared.go` (the refusals), `restock_count_corrected_event.go`, `restock_count_corrections_read.go`, `warehouse_transfer_count_corrections_read.go` → `inventory_mutations/post_received_count.go` (`PostCountCorrection`, `TransferLayers`, `TransferCorrectionPieces`, `TransferMaxOut`) → `inventory_ledgers` `LockBatchesWith`, `TakeFromLocked`, `AddAtPrice`, `EnsureAndLockRacks`, `NoteDoorCorrection` |

```mermaid
sequenceDiagram
  participant UI as Restock or transfer page - Koreksi Jumlah Terima
  participant H as ReceivedCountCorrect
  participant M as PostCountCorrection
  participant DB as Postgres
  participant PS as Pub/Sub
  UI->>H: team_id, id, reason, lines - item, expected, real, rack
  H->>H: trim the reason, refuse empty or over 200, a line twice
  H->>DB: SELECT the restock or transfer FOR UPDATE - the first lock
  H->>H: refuse not accepted, a stale line, no change, below broken, above ordered or sent
  H->>H: pick the batch or the layers' batches per line
  M->>DB: SELECT batches FOR UPDATE in id order, then the rack rows, then the count locks
  M->>M: refuse more out than the batch or the rack holds, a counted rack
  M->>DB: INSERT adjustment, batch_logs and rack logs at the batch price, UPDATE batches and racks, items
  H->>DB: UPDATE the line's count, INSERT the correction rows
  H->>DB: last - the door row missing signed, the day's change rows
  H-->>PS: restock only - RestockReceivedCountCorrected
  H-->>UI: the detail as the caller reads it
```

### What the reads say about a correction

| read | field | the warehouse | the owning team |
| --- | --- | --- | --- |
| `RestockRequestDetail` · `WarehouseTransferDetail` (and the correct's answer) — each item | `corrected_from` (*dikoreksi dari*, the accept's count — unset when never corrected) · `missing_by_correction` (net units out, *Kurang (koreksi)*; negative when more came in) · `missing_by_correction_total` | units; total **unset** | the value it bears |
| the same — each item, `correction_facts` | `batch_id` (the batch a correction takes from first), `batch_holds` (the most units out: the batch's units; a transfer: its newest good layers' batches in turn), `shelves[]` (`placement_id`, `units` of the product at this warehouse) | the RECEIVING warehouse, an accepted stock-in only | unset |
| the same — the parent, `count_corrections[]` | `ReceivedCountCorrection`: id, item, product, from → to, `units_out`, batch, rack, reason, actor, `is_override`, `at_unix`, transaction; `price_unit` / `total` | money unset | money set |
| `RestockRequestList` — each item of an accepted row (backlog #479) | `missing_by_correction` only — the row's *N kurang* adds it to the door's missing ([the list's section](#restockrequestlist--a-corrected-lines-units-under-the-rows-kurang-built-2026-12-19-backlog-479)) | units | units — no money on a list row |
| `WarehouseTransferList` — each item of an accepted row (backlog #480) | `missing_by_correction` only — the row's missing adds it to the door's ([the list's section](#warehousetransferlist--a-corrected-lines-units-under-the-rows-missing-built-2026-12-19-backlog-480)) | units | units — no money on a list row |
| `StockHistory` · `RackHistory` · `OwnerStockHistory` | a correction's rows are `MOVEMENT_KIND_ADJUST` (the ADJUST filter takes them) with `received_count_correction` (17): `from_count`, `to_count`, `reason`, `restock_id` or `transfer_id` | ✓ | ✓ |
| `BatchDetail` | units a correction took out count as **Hilang** (`lost`, `lost_value` at the batch's price), never Terpakai; units it put in come off Hilang; Tiba (`arrived`) stays what the line said | ✓ | ✓ |
| the trail | no `restock_logs` / `warehouse_transfer_logs` row — a correction must not read as the selling team's edit | | |

**What moves on which day** — the CORRECTION's Jakarta day, signed; the accept's day never re-folded: Restock
`accepted_count` / `accepted_value` (the `restock_correction` change rows) and `missing_count` (the door row);
Transfer `received_count` / `received_value` (`transfer_correction`; in transit unchanged — it is read from the transfer's
status) — since #524 Warehouse Transfer's report: in accepted and out accepted ±, missing ∓
([below](#warehouse-transfers-sixteen-fields--created-accepted-missing-broken-built-2026-12-23-backlog-524)); Ready stock through the same change rows; the supplier's restock figures via the event.

**Concurrency** — parent row → batches (id order) → rack rows → count locks → writes → report rows: no cycle; two
corrections from one form, one lands and the other is refused as stale; a count and a correction queue on the shelf rows
— [lock-order.md](../../../audits/services/inventory_service/concurrency/lock-order.md#koreksi-jumlah-terima-2026-11-13),
`received_count_correct_race_test.go`.

**Performance** — fixed in size, whatever the lines: 31 statements (restock) / 33 (transfer), one line ≈ 11 ms, twenty
≈ 19 ms against 50 000 batches; the in-leg's batch read got `batches_transaction_idx` (00044 — a seq scan, 4.2 → 0.38 ms) —
[RestockReceivedCountCorrect.md](../../../audits/services/inventory_service/performances/RestockReceivedCountCorrect.md),
[WarehouseTransferReceivedCountCorrect.md](../../../audits/services/inventory_service/performances/WarehouseTransferReceivedCountCorrect.md).
The reads it adds: Detail +1 statement (the corrections), and for the receiving warehouse's form facts on an accepted
stock-in +4 (restock) / +6 (transfer: the broken rows and the layers), each by an index; `BatchDetail` two sub-selects on
the corrections' batch indexes; the history label one statement per page, only when a correction row is on it — nil-cost,
no file.

---

## A stock opname — counting a whole shelf (`StockOpname`) — RETIRED

⛔ **Retired 2026-11-02** with the stock count below
([the-count-prototype-is-accepted](../../business/inventory/opname_decision.md#the-count-prototype-is-accepted)):
`InventoryService.StockOpname`, its one-rack page (`/inventories/opname`, which now redirects to the counts) and its e2e
spec are gone. It corrected one rack as provisional `adjustment` transactions; a count now nets a product over every rack
it sits on, and writes `problem`, `found` and `move`. `StockAdjust`'s recount still corrects one product on one rack
through the same `PostRecount`.

## Stock count sessions — `OpnameService`

A stock count of ONE warehouse, as a session: plan it, snapshot and lock the shelf book, count blind, write each difference
as a draft with its reason, and finalize into the stock-problem register. The design is
[opname.md](../../business/inventory/opname.md) and its decisions in
[opname_decision.md](../../business/inventory/opname_decision.md); the schema is
[database-schema.md § The stock count](../../database-schema.md#the-stock-count-00035).

> ✅ **Built 2026-11-02** — `inventory_v1/opname_*.go`, one file per RPC with its test; the settlement and its post are
> `inventory_mutations/post_count.go`; the lock is `inventory_ledgers/count_lock.go`. Races in `opname_race_test.go`
> (`-tags raceaudit`), the audit in `opname_perf_test.go` (`-tags perfaudit`), the flow end to end in
> `frontend/e2e/inventory/opname_warehouse_wants_to_run_a_count.spec.ts`.

| RPC | Who | What it does |
| --- | --- | --- |
| `OpnameSessionList` / `Detail` | any warehouse member — a read | the sessions, newest first, with progress; a counter's (staff) read of an active one carries no difference count |
| `OpnameSessionCreate` | Owner, Admin (+ Root) | the plan's `product_placements` rows — **rows at 0 included**, a rack plan widened to its products' other racks — read `FOR SHARE` and snapshotted, which locks them; refused while another session is active, naming it |
| `OpnameSessionCancel` | Owner, Admin | active → cancel under the session's lock; every row released, nothing posted, the counts kept |
| `OpnameRowList` | Owner, Admin — **never staff** — a read | every row WITH the book figure, by rack code then name, paged: the watch page |
| `OpnameRowSendBack` | Owner, Admin | a counted row back to created; its count, counter and drafts cleared; still locked |
| `OpnameRackList` | any member — a read | the racks to visit, paged; an `all` session lists every live rack, empty ones too |
| `OpnameRackCount` | any member — a read | one rack's rows, **blind** until each is counted, whoever asks |
| `OpnameRowCount` | any member | the blind count, then one recount that replaces it, a third refused; writes the system's `lost` (short) or `surplus` (over) draft |
| `OpnameRowMarkCounted` | any member | the broken count and every draft's reason; lost = shortage − broken, at least 0; refused while a draft has no reason |
| `OpnameRowAddFound` | any member | a product found on a rack: its row there and on each of its other racks join, at the book the shelf rows show now; refused when its team never had a batch of it here |
| `OpnameFinalizePreview` | Owner, Admin — a read | the finalize's own settlement over a plain read, per product and batch; why this person may not finalize |
| `OpnameSessionFinalize` | Owner, Admin, Root — never a counter | posts it: up to three transactions per owning team, the register, the debt; releases every row |

**The lock** is every open snapshot row, and nothing moves a counted product on its rack — on the shelf or in the book
([a-lock-stops-sales-and-cancels-too](../../business/inventory/opname_decision.md#a-lock-stops-sales-and-cancels-too)). `inventory_ledgers.RefuseCounted` reads it after the shelf rows are locked, in a
statement of its own, in every writer that moves units: the restock and transfer accept's put-away
(`PutOnPlacements`), `RackMove`, `RackSample`, `StockAdjust` (recount, damaged, lost), a found's report and approval
(`FoundRequestCreate`, `FoundRequestApprove`), and the ROLLBACK of a take
(`ReversePlacementLogs` — `OrderTransactionRelease`, `WarehouseTransferCancel`). Each refusal is FailedPrecondition naming
the count, who started it and when. A TAKE (an order's, and a transfer's out-leg, which shares it) runs only over the
racks no count holds (`LockedRacks.Free`); every line they cannot fill is named at once — `OrderTransactionCreate`
answers `ORDER_TRANSACTION_REFUSAL_REASON_BEING_COUNTED` with each line's free units and `counting_session_id`. No pick
waits any more (`StockPickLocation` field 5 is reserved). `RackStockLine.counting` locks the product in the Move and
Sample dialogs. `RackDelete` is refused while an open row names the rack or an `all` count runs
([a-rack-a-count-holds-cannot-be-deleted](../../business/inventory/opname_decision.md#a-rack-a-count-holds-cannot-be-deleted)).

**Who started the count, by name** (built 2026-11-19, backlog #90 —
[an-abandoned-count-waits-for-the-admin](../../business/inventory/opname_decision.md#an-abandoned-count-waits-for-the-admin)):
a refusal says *count #12, started by Ani at 2026-11-13 17:00 WIB*, not *user #25*. The lock rows know only the
starter's id and the person is user_service's, so the name is read AFTER the refusal, outside its transaction, through
the one by-id user read inventory already names people with — the export store's `UserNames` (UserByIDs as the caller,
`cmd/app_development/restock_exports.go`) — and filled into the refusal in place (`CountLock.StartedByName`,
`RackCountedError.StartedByName`; `inventory_v1/count_lock_names.go`). No new dependency, no wiring change.

```mermaid
sequenceDiagram
    participant C as the caller
    participant I as CountRefusalNames (inventory, inside the shared chain)
    participant H as the handler
    participant U as UserByIDs (user_service, as the caller)
    C->>I: a write RPC
    I->>H: next
    H-->>I: FailedPrecondition - CountedError, CountedLinesError or RackCountedError
    I->>U: the starters' ids, one read
    U-->>I: their names
    I-->>C: the same refusal, now naming the person
```

| | |
| --- | --- |
| over HTTP | `CountRefusalNames`, a unary interceptor mounted for every inventory handler in `register.go`, inside the shared chain (so the read runs as the caller) — every refusal `countedRefusal` maps |
| in process | the seams a person's refusal comes back through name it themselves before it is put into words: `OrderTransactionCreate` (the order's take), `StockLockCheck` (the cancel's check, the seller's toast), `OrderTransactionReturn` (the return accept); a second count while one is active (`opnameActiveRefusal`) asks `countStarter` |
| when it cannot be read | no store wired, the read failing, no such user, no caller (an event's redelivery) — the refusal names the user id, as before |
| the when | unchanged: the date and time in WIB (`2006-01-02 15:04 MST`) |
| cost | none until a refusal; then one user read for every starter it names |
| pinned by | `TestCountRefusal_NamesWhoStartedTheCount` (the cancel's check, a rack delete and a move over HTTP through `NewRegister`, the order's take, the return accept, a second count) and `TestCountRefusal_WithNoNameNamesTheUserID`. Mutation-checked (the name ignored, the interceptor unmounted, each in-process call removed) |

### A row's life

```mermaid
stateDiagram-v2
    [*] --> created: SessionCreate — snapshot and lock
    created --> revealed: RowCount — the blind count
    revealed --> revealed: RowCount — the one recount
    revealed --> counted: RowMarkCounted — every draft has its reason
    counted --> created: RowSendBack — admin, drafts deleted
    counted --> [*]: SessionFinalize — released
    created --> [*]: SessionCancel — released
```

`revealed` is not a stored status: the row is still `created`, with `recounted_stock_count` set. Every row write takes the
session `FOR SHARE` and then the row `FOR UPDATE`; finalize and cancel take the session `FOR UPDATE` — so a row write and
a finalize never pass each other, and two phones on one row queue (the second count is the recount).

### What finalize posts

```mermaid
flowchart LR
  P["each product, over all its racks"] --> B["broken - the drafts', summed - posted as written"]
  P --> R["the rest - sellable, minus book, plus broken"]
  R -->|"short n"| L["lost n - per batch, oldest first, after broken"]
  R -->|"over n"| C["claims the oldest open loss, then mints at the newest price here"]
  R -->|"0"| M["a move - racks corrected only"]
  B --> PT["problem transaction"]
  L --> PT
  C --> FT["found transaction"]
  M --> MT["move transaction"]
```

```mermaid
sequenceDiagram
    participant A as Budi — warehouse Admin
    participant F as OpnameSessionFinalize
    participant M as PostCountFinalize
    participant DB as Postgres — one tx
    participant L as liability_service
    participant E as expense_service
    A->>F: finalize count 15
    F->>DB: lock the session FOR UPDATE
    F->>DB: read its rows and drafts
    alt not active, a row not counted, or Budi counted one
        F-->>A: FailedPrecondition — nothing written
    else
        F->>M: every product with its rows
        M->>DB: lock the open losses it may claim, oldest first
        M->>DB: lock the batches it takes from and claims into, one statement in id order
        M->>M: settle each product — broken, the rest, the racks
        M->>DB: per team — problem, found, move transactions
        M->>DB: lock every rack row of the session, check every change
        M->>DB: batch rows, mints, rack rows — increases first
        M->>DB: register rows per batch, claims, items
        F->>L: the warehouse owes each team — broken, lost — and a claim gives back, in the tx
        F->>DB: list the transactions, release every row, the session finish
        F-->>A: the session and its transactions
        F->>E: one stock-loss expense for the count, after commit
    end
```

**A worked example** (`TestOpnameSessionFinalize_ATearAndAnExtraClaimsThenMints`). Melati's Kaos Hitam: batch 1, 8 at
Rp 10.000; batch 2, 2 at Rp 12.000; a shelf report lost one of batch 2 earlier — an open loss. The count finds Rak A book 5,
counted 5 with one torn; Rak B book 4, counted 5.

| | |
| --- | --- |
| the arithmetic | book 9 · sellable 10 · broken 1 · the rest 10 − (9 − 1) = **+2** |
| `problem` | broken 1 off batch 1 (oldest) at Rp 10.000 — a register row, claimable 0, on Rak A (one rack's draft) |
| `found` | +1 claims the old loss back into batch 2 at its Rp 12.000, the claim row written · +1 minted as a new batch at the team's newest price here, Rp 12.000 |
| racks | Rak A −1 broken, +1 found → 5 · Rak B +1 found → 5 — each at its sellable count, no move |
| money | the warehouse owes Melati Rp 10.000 (broken) · Melati pays back Rp 12.000 (the claim) · the mint moves none · stock-loss expense Rp 10.000 |

How a team's rack corrections split across its three transactions — the ledgers' open point 15 — is decided in the build:
the broken come off the racks their drafts name; lost comes off the racks still short once their broken is off, found goes
onto the racks still over, each in rack id order; what is left nets to 0 and is the `move`. So each transaction moves the
same units on both ledgers (both-ledgers-count-the-same-units).

## Found stock waiting for approval — `FoundRequestService`

A unit found on a rack outside a count waits for the warehouse Owner or Admin and posts nothing until approved
([an-adjust-found-waits-for-the-owner-or-admin](../../business/inventory/opname_decision.md#an-adjust-found-waits-for-the-owner-or-admin),
accepted with its screens in [the-found-stock-prototype-is-accepted](../../business/inventory/opname_decision.md#the-found-stock-prototype-is-accepted)).
**Built 2026-11-03**: [found_request.proto](../../../proto/warehouse/inventory/v1/found_request.proto),
`inventory_v1/found_request_{create,list,approve,reject}.go`, the table `found_requests` (`00036`,
[schema](../../database-schema.md#found-stock-waiting-for-approval-00036)). State:
[opname.md](../../development_state/inventory/opname.md#found-stock-waits-for-approval--built).

| RPC | Who | What it does |
| --- | --- | --- |
| `FoundRequestCreate` | Owner, Admin, **Staff** (+ Root, Administrator) — the one door ([staff-may-report-a-found](../../business/inventory/opname_decision.md#staff-may-report-a-found)) | writes a WAITING request on the rack — product, owner team, units, note, reporter — and posts NOTHING. Refused: a rack another warehouse's or deleted (NotFound); a count holding the product on the rack (FailedPrecondition naming the count); a product its team never had a batch of here, emptied ones included (FailedPrecondition "… was never stocked here … — bring it in by restock", [a-found-never-stocked-here-is-refused-at-the-report](../../business/inventory/opname_decision.md#a-found-never-stocked-here-is-refused-at-the-report)) |
| `StockAdjust` FOUND | — | **refused** (InvalidArgument naming `FoundRequestCreate`); its policy is unchanged. The provisional found into a named batch (`PostBatchFound`) is retired |
| `FoundRequestList` | Owner, Admin, Staff (+ Root, Administrator), the monitor — a read (`NO_SIDE_EFFECTS`) | the warehouse's requests, newest first, one status or all, paged (RULE 9). **Staff get only their own**, filtered here. A waiting request says what approving NOW would post (the count's own settlement over one plain read) and why THIS caller may not (`block`: `OWN_REPORT`, `BEING_COUNTED` + `counting_session_id`, `NOT_WAITING`); an approved one what it posted; a settled one the count (`settled_by_counting_session_id`) |
| `FoundRequestApprove` | Owner, Admin (+ Root, stamped as an override) — **never the reporter**, checked against the person | one `found` transaction, below. Not waiting → FailedPrecondition; the reporter → FailedPrecondition; a count holding the rack → FailedPrecondition naming it; no price (the report's refusal makes this a backstop only) → FailedPrecondition, nothing written |
| `FoundRequestReject` | Owner, Admin (+ Root, Administrator) any; **the reporter their own — staff included** ([the-reporter-may-withdraw-their-found](../../business/inventory/opname_decision.md#the-reporter-may-withdraw-their-found)) | WAITING → REJECTED with a required reason (InvalidArgument without); nothing posts. Staff rejecting another's → PermissionDenied. A withdrawal is a rejection whose decider is the reporter — the screen says *Withdrawn by …* |
| `OpnameSessionFinalize` | — | **settles** every WAITING request on a (product, rack) the session holds a row for: status `settled`, the session, the finalizer and the time; nothing more posts — the count posted the units it found ([a-count-settles-the-found-it-counted](../../business/inventory/opname_decision.md#a-count-settles-the-found-it-counted)). A cancelled count settles nothing |

**The approval is the count's own found, not a second implementation.** `inventory_mutations.PostFoundApproval` runs
`PostCountFinalize` over ONE product with ONE row — the rack counted at the units over a book of 0 — so the claim of the
oldest open losses back into their batches at their price, the register's `claimed_stock_count` (never above what is
claimable, under the register's lock), the mint of the rest at the team's newest batch price here, both ledgers and the
money are exactly a count's surplus of the same units (proved: `TestFoundRequestApprove_PostsWhatACountsFoundPosts`).
`CountFinalize.Guard` is the one hook it adds: `inventory_ledgers.RefuseCounted` under the rack row's lock, in a statement
of its own. Each claim gives the owner's reimbursement back through `LiabilityPoster.PostStockDamage` (`found`, keyed by
the found transaction), inside the transaction.

```mermaid
sequenceDiagram
    participant A as Dewi — warehouse Owner
    participant F as FoundRequestApprove
    participant DB as Postgres — one tx
    participant L as liability_service
    A->>F: approve found request 301
    F->>DB: 1. the request row FOR UPDATE, then re-read
    alt not waiting, or Dewi reported it, or a count holds the rack
        F-->>A: FailedPrecondition — nothing written
    else
        F->>DB: 2. the open losses of the product FOR UPDATE, oldest first
        F->>DB: 3. the batches it claims into FOR UPDATE, by id
        F->>DB: 4. the rack row FOR UPDATE — then the count lock re-read (Guard)
        F->>DB: the found transaction — claims with their units, then a minted batch
        F->>DB: batch rows, the rack row, the register's claimed counts
        F->>L: each claim gives the reimbursement back, in the tx
        F->>DB: the request approved — who, when, the transaction, the minted batch
        F-->>A: the request and its transaction
    end
```

**Lock order** — the request row, then the count's own order (register → batches → racks). A finalize takes the session,
then the WAITING requests it settles (`FOR UPDATE`, by id), then the same register → batches → racks; an order's take and
a count's plan never touch `found_requests`. So nothing waits in a circle, and an approval and a finalize over the same
request serialise on its row: whichever is second finds it decided. Proved in `found_request_race_test.go` (below).

| Race | Outcome | Test |
| --- | --- | --- |
| eight approvals of one request | one posts, seven FailedPrecondition | `TestRace_FoundRequestApprove_PostsOnce` |
| an approval and the reporter's withdrawal | exactly one decides, ten rounds | `TestRace_FoundRequestApprove_RacingAWithdraw` |
| an approval and eight order takes of the product | no deadlock, both ledgers equal | `TestRace_FoundRequestApprove_RacingTakes` |
| an approval and a count's plan, then its finalize | the units post ONCE: approved first, the count finds the rack exact; planned first, the approval is refused and the finalize settles it | `TestRace_FoundRequestApprove_RacingACountPlanAndFinalize` |
| the settle against an approval in flight | the settle waits on the row and re-checks `waiting` | `TestInterleave_FoundRequest_TheSettleWaitsForAnApproval` |

> ⚠ **Two identical reports are two requests** — `FoundRequestCreate` has no idempotency key, on purpose (none was
> decided). A double click writes two WAITING rows; the approver sees both and rejects one
> ([concurrency audit](../../../audits/services/inventory_service/concurrency/FoundRequest.md)).

### A found naming a LOST order

Built 2026-11-18 ([a-found-lost-parcel-is-a-found-stock-in](../../business/order/context_decision.md#a-found-lost-parcel-is-a-found-stock-in)).
A parcel of an order gone `lost` that turns up at the warehouse it shipped from is the same one door with
`FoundRequestCreateRequest.order_id` set; the request carries it back as `FoundRequest.order_id` (0 = none).

| | |
| --- | --- |
| the order | read from selling_service through the composition root's order seam (`inventory_v1.SellingOrders.FoundOrder` → `selling_v1.FoundOrderOf`, plain functions over the shared database — selling already depends on inventory, so no `*selling_v1.Service` here), **before** the transaction. Unknown, or not shipped from this warehouse → NotFound (*"no order #… shipped from this warehouse"*); not `lost` → FailedPrecondition naming its status (a live order's parcel comes back as its return); another team's than the product's owner → FailedPrecondition; no take → FailedPrecondition |
| the product and units | inside the transaction, `inventory_mutations.CheckOrderFound`: the product must be one the order's take drew from the owner's batches (else FailedPrecondition *"…never drew this product…"*), and the units at most what the take drew of it **less every WAITING or APPROVED found already naming the order** (FailedPrecondition *"more units than the lost order took … N more at most"*). A take whose parcel already came back as a return → FailedPrecondition |
| what is written | the request with `order_id` and `order_take_transaction_id` (`00054`), and — in the SAME transaction — a note on the order's timeline from the warehouse, by the reporter, naming the request (`SellingOrders.NoteFound` → `selling_v1.RecordFoundNote`: status unset, no status move). **The order stays `lost`** ([lost-is-final](../../business/order/context_decision.md#lost-is-final)); the note tells customer service the money is theirs to settle ([a-lost-parcel-is-settled-by-hand](../../business/order/context_decision.md#a-lost-parcel-is-settled-by-hand)) |
| the approval | `inventory_mutations.PostOrderFoundApproval`, not a count's found: **no loss is claimed, no liability is posted**. It locks the take's transaction row, skips the units earlier approved founds of the order already brought back, and mints ONE batch per take layer, oldest first, at that layer's `price_unit_after` (expiry and supplier carried) — *"the cost the order took them at"*, as a return mints ([a-return-mints-one-batch-per-batch-the-order-took](../../business/inventory/return_decision.md#a-return-mints-one-batch-per-batch-the-order-took)). The lines read `FOUND_REQUEST_POST_TYPE_ORDER_MINT` and count in `minted_amount`; a waiting one previews them the same way. One `found` transaction, the units on the request's rack under the owner |
| who sees money | the warehouse sees the batch prices it holds — inventory's own; no seller money (order totals, settlement) crosses |
| unchanged | a found naming no order posts exactly as before (`TestFoundRequestOrder_WithoutAnOrderUnchanged`) |

Lock order: request row → the take's `inventory_transactions` row → the rack row (`RefuseCounted` under it) — two
approvals of one order's founds queue on the take and the second counts the first's units
(`TestInterleave_FoundRequestOrder_TheSecondApprovalWaitsOnTheTake`, `TestRace_FoundRequestOrder_NeverBringsBackMoreThanTaken`,
[lock-order](../../../audits/services/inventory_service/concurrency/lock-order.md)). Two reports racing past the take
both land (the report takes no lock); the approval caps them. Proved through the real wiring in
`backend/cmd/app_development/lost_order_found_test.go`.

## Lost stock on the Analytic composer — `InventoryAnalyticService`

Built 2026-11-05 ([inventory-lost-counts-the-warehouses-custody-losses](../../business/analytic/rpc_provide_decision.md#inventory-lost-counts-the-warehouses-custody-losses),
[inventory-lost-is-gross](../../business/analytic/rpc_provide_decision.md#inventory-lost-is-gross),
[a-warehouse-sees-its-lost-amount](../../business/analytic/rpc_provide_decision.md#a-warehouse-sees-its-lost-amount)) —
[inventory_analytic.proto](../../../proto/warehouse/inventory/v1/inventory_analytic.proto), `inventory_v1/lost_metric_*.go`. Since #468 the request checks, the sort and the answer are generated (`inventoryv1metric`, [san_analytic](../../technical/packages/san_analytic/context_decision.md#the-metrics-move-pilot-first-one-service-per-slice)); inventory writes the query (`inventory_metric_query.go`).

| | |
| --- | --- |
| metric | `metrics/inventory/lost` — `lost_count` (units), `lost_amount` (at the batch price) |
| groups / filters | summary, daily–yearly, product, supplier, team (the owning seller), warehouse / date range (required), team, warehouse, product, supplier — no shop |
| reader | `warehouse_id = team_id OR team_id = team_id` of the request: the warehouse that held the stock and the seller owning it, both fields; root every team's; any other team nothing |
| source | `inventory_lost_daily_reports`, written by `inventory_mutations.foldLost` inside the count's finalize and the Stock Adjust "lost" — the same transaction as the `warehouse_stock_problems` row. `as_of_unix` = the read's time |

```mermaid
sequenceDiagram
  participant w as Count finalize or Stock Adjust lost
  participant db as inventory DB
  participant ui as Analytic
  w->>db: one tx - the problem rows, ledgers, items
  w->>db: same tx, last - upsert the day's lost row per warehouse, team, product, supplier
  ui->>db: MetricSearch or MetricData - warehouse_id or team_id is the reader, a window of days
```

Supplier 0 (a batch naming none) counts everywhere but is left out of the Supplier group's keys (an id key is > 0).
Perf on 219 000 rows: 1–6 ms for a warehouse or a seller, 30–40 ms for root over every team.

---

## Restock, Transfer, Returned stock and Ready stock on the Analytic composer — `InventoryAnalyticService`

Built 2026-11-12, the backend ([the-four-inventory-metrics-filter-like-lost-stock](../../business/analytic/rpc_provide_decision.md#the-four-inventory-metrics-filter-like-lost-stock),
[the-inventory-metrics-prototype-is-accepted](../../business/analytic/rpc_provide_decision.md#the-inventory-metrics-prototype-is-accepted),
[a-transfer-counts-each-side-on-its-own-day](../../business/analytic/rpc_provide_decision.md#a-transfer-counts-each-side-on-its-own-day),
[a-warehouse-sees-ready-value-but-a-shelf-only-units](../../business/analytic/rpc_provide_decision.md#a-warehouse-sees-ready-value-but-a-shelf-only-units),
[ready-stock-is-folded-in-the-stock-changes-own-step](../../business/analytic/rpc_provide_decision.md#ready-stock-is-folded-in-the-stock-changes-own-step)) —
[inventory_analytic.proto](../../../proto/warehouse/inventory/v1/inventory_analytic.proto),
`inventory_v1/inventory_metric_{shared,restock,return,transfer,ready}.go`, served by Lost stock's two RPCs
(`lost_metric_search.go` / `lost_metric_data.go`; MetricData answers every asked metric, in the asked order). Since
#468 both are the generated `inventoryv1metric.InventoryAnalyticServiceMetrics`; inventory writes each metric's query (`inventory_metric_query.go`) — one statement per asked metric, Transfer's movements and in transit included. The screens are not wired yet.

| metric (`metric_id`, oneof prefix) | fields — `field_stat_type` | its day | warehouse · seller · supplier |
| --- | --- | --- | --- |
| **Restock** `metrics/inventory/restock`, `restock_` | the owner's fourteen, in his order (since #520, 2026-12-23 — [below](#restocks-fourteen-fields--created-accepted-missing-broken-cancel-built-2026-12-23-backlog-520)): `ordered_count` QTY (*created*) · `ordered_value` CURRENCY (*opt.*) · `created_transaction_count` QTY · `accepted_count` QTY · `accepted_value` CURRENCY (*opt.*) · `cod_amount` CURRENCY · `accepted_transaction_count` QTY · `missing_count` QTY · `missing_value` CURRENCY (*opt.*) · `broken_count` QTY · `broken_value` CURRENCY (*opt.*) · `cancel_count` QTY · `cancel_value` CURRENCY (*opt.*) · `cancel_transaction_count` QTY | created: the create day, each edit's difference on its day, never lowered by a cancel; cancel: the cancel day; accepted, missing, broken and the COD: the accept's Jakarta day (a received-count correction on its own); a lost restock in no field | the warehouse the restock goes to · the restocking team · the line's supplier |
| **Warehouse Transfer** `metrics/inventory/transfer`, `transfer_` | the owner's sixteen, in his order (since #524, 2026-12-23 — [below](#warehouse-transfers-sixteen-fields--created-accepted-missing-broken-built-2026-12-23-backlog-524)): `sent_count` QTY (*out created*) · `sent_value` CURRENCY (*opt.*) · `sent_transaction_count` QTY · `in_created_count` QTY · `in_created_value` CURRENCY (*opt.*) · `in_created_transaction_count` QTY · `out_accepted_count` QTY · `out_accepted_value` CURRENCY (*opt.*) · `out_accepted_transaction_count` QTY · `received_count` QTY (*in accepted*) · `received_value` CURRENCY (*opt.*) · `received_transaction_count` QTY · `missing_count` QTY · `missing_value` CURRENCY (*opt.*) · `broken_count` QTY · `broken_value` CURRENCY (*opt.*) | created: the create day (a cancel takes it back on the cancel day); accepted, missing, broken: the accept day (a received-count correction on its own); a lost transfer in no field | out under the SENDER, in, missing and broken under the RECEIVER · the transfer's team · — (no supplier) |
| **Returned stock** `metrics/inventory/return`, `return_` | `back_count` QTY · `back_value` CURRENCY (*opt.*) · `broken_count` QTY · `missing_count` QTY | the return accept's Jakarta day | the return warehouse · the ordering team (a borrowed line under its own mapped product) · the layer's batch's |
| **Ready stock** `metrics/inventory/ready`, `ready_` | `on_hand_count` **QTY_POSITION** · `on_hand_value` POSITION · `change_count` QTY · `change_amount` CURRENCY (since #517, 2026-12-22 — [ready-stock-moves-to-assets-with-its-change](../../business/analytic/rpc_provide_decision.md#ready-stock-moves-to-assets-with-its-change)) | on hand: the end of each Jakarta day; the change: the period's end minus its start — its days' change rows | where it sits · the batch's owner · the batch's |
| **Ongoing stock** `metrics/inventory/ongoing`, `ongoing_` (#517 — [below](#ongoing-stock--assets-built-2026-12-22-backlog-517)) | `ongoing_transaction_count` **QTY_POSITION** · `ongoing_count` **QTY_POSITION** · `ongoing_amount` POSITION (*opt.*) | the end of each Jakarta day — what is on the way | where it HEADS (a restock's warehouse, a transfer's receiving one, a return's return warehouse) · the seller owning it (a return: the ordering team) · a restock line's, or the batch's |

| | |
| --- | --- |
| groups / filters | Lost stock's: summary, daily–yearly, product, supplier, team (the owning seller), warehouse / date range (required, ≤ 366 days), team, warehouse, product, supplier — no shop, no user |
| answers | MetricData's oneof `<prefix>_by_id` (map uint64 → the metric), `<prefix>_by_day` (map of a period's FIRST Jakarta day `YYYY-MM-DD`), `<prefix>_summary` — every asked key, all zero when nothing. `as_of_unix` = the read's time (every report is written in its change's own transaction) |
| reader | Lost stock's: `warehouse_id = T OR team_id = T` of the request's `team_id` — the warehouse where it happened and the seller owning the goods; root every team's; any other team nothing. Roles: root, administrator, selling owner / admin / CS, warehouse owner / admin / staff |
| a warehouse caller | a WAREHOUSE role (`isWarehouseRole` of the caller's role) gets Restock's (ordered, lost and accepted), Transfer's, Returned stock's and Ongoing stock's value fields **unset** (optional — absent, not 0) and cannot sort by one (InvalidArgument); Restock's courier COD it reads ([the-warehouse-sees-the-cod-it-paid](../../technical/frontend/restock_decision.md#the-warehouse-sees-the-cod-it-paid)), and Ready stock's value and change amount, and sorts by them ([a-warehouse-sees-ready-value-but-a-shelf-only-units](../../business/analytic/rpc_provide_decision.md#a-warehouse-sees-ready-value-but-a-shelf-only-units)) |
| movements | the window's sum (headline = the sum of its rows). Ready's change (#517) = the position at a period's END minus at its START = Σ the change rows of its days, every type (a revaluation's: value, no unit) — from its first day cut by the window's start through its position's own edge (cut by the window's end and by today); the headline and an id row: the window's start through the window's edge. Read in the position's statement: the headline / an id row read the change rows from the window's start in the one scan (a `CASE` on `day > edge` splits position from change); a time group's `ch` starts at the earliest period's start |
| **positions** (Ready's on hand) | read at an EDGE, never summed over time: the headline and an id row at the window's last day; a time row at its period's last day — both cut by the window's end and by today; keys add up. Ready is read **backwards from today**: Σ batches now (key) − Σ changes after the edge (key) — a window ending today reads the batches alone. In transit left Transfer with #524: the Neraca reads it from [`WarehouseTransferInTransitAsOf`](#warehouse-transfers-sixteen-fields--created-accepted-missing-broken-built-2026-12-23-backlog-524) (⚠ a box set lost stays in transit until it turns up and is accepted) |
| search | MetricSearch ranks every key of the scope with any figure past dust (whichever field is sorted), in SQL — the generated search over the metric's query since #468 — the key DESC breaking ties, `has_next` past the page; key 0 (a batch naming no supplier) counts everywhere but is never a Supplier row. A position's time search ranks every period of the window up to today. Since #517 a Ready key whose only figure is its change (emptied in the window: nothing on hand, a change below 0) ranks too |
| source | `inventory_stock_daily_changes` (00042: day × warehouse × owner × product × supplier × `change_type`, the signed units and value of every `batch_logs` row) — Restock = `restock` + `restock_correction`, Ready = all (Transfer read `transfer_out` / `transfer_in` + `transfer_correction` until #524 — now its own report, `inventory_transfer_reports`; Returned stock read `return` until #522); `inventory_door_daily_reports` (00042: a restock's or a return's broken / missing — a restock's only since #547, `00075`; 00056: a restock's ordered, lost and COD). Both folded by `inventory_ledgers.StockTransaction` ([database-schema.md](../../database-schema.md#the-four-inventory-metrics-reports-00042)) |

```mermaid
sequenceDiagram
  participant w as Any stock writer - take, release, restock or return accept, transfer, adjust, count, found, sample, revalue
  participant db as inventory DB
  participant ui as Analytic
  w->>db: one tx - batches, batch_logs, racks, items - each log row noted on the tx report
  w->>db: same tx, last - upsert the door rows, then the day's change rows, keys sorted
  ui->>db: MetricSearch or MetricData - the reader's rows, a window of days
  ui->>db: Ready - today's batches minus the changes after the edge, plus the period's own change rows
```

**Every stock writer folds** — `OrderTransactionCreate`, `releaseByKey` (the release RPC and the two cancel listeners),
`RestockRequestAccept`, `WarehouseTransferCreate` / `Accept` / `Cancel`, `OrderTransactionReturn`, `StockAdjust`,
`OpnameSessionFinalize`, `FoundRequestApprove`, `RackSample`, `RackMove`, `BatchRevalue`, `RestockReceivedCountCorrect`,
`WarehouseTransferReceivedCountCorrect` run in `StockTransaction`; the ledger's three `batch_logs` writers (`MintBatches`, `BatchWrites.Flush`, `Revalue`) note each row and refuse to write
outside one (`ErrNoStockReport`), so Σ report = Σ `batch_logs` per key and day by construction. The transaction's clock
stamps its log rows, its report day, and a transfer's `accepted_at` / `cancelled_at` (`TxNow`), so a status and its stock
land on one Jakarta day. The migration replayed `batch_logs` into the change table (Ready reads backwards, so a past day
needs every change after it); the door rows count from the build. Lock order:
[lock-order.md](../../../audits/services/inventory_service/concurrency/lock-order.md#the-stock-reports-are-every-stock-transactions-last-locks-2026-11-12).

Perf (busy year, 1.46 M change rows): a seller's or a warehouse's read of any of the four 1–22 ms, 1 statement (Transfer
2); root's year headline ≈ 0.3 s and Ready by month over a year ≈ 0.6 s — page I/O, open with the owner
([MetricData.md](../../../audits/services/inventory_service/performances/MetricData.md)). The order take: 12 → 13
statements, committed median +0.5 ms at one line, +0.9 ms at twenty
([OrderTransactionCreate.md](../../../audits/services/inventory_service/performances/OrderTransactionCreate.md#after-the-ready-fold-2026-11-12)).

#### Ongoing stock — Assets (built 2026-12-22, backlog #517)

Analitik's **Assets ▸ Ongoing Stock**
([analytic-gains-an-assets-category](../../business/analytic/rpc_provide_decision.md#analytic-gains-an-assets-category))
— `inventory_v1/inventory_metric_ongoing.go`, the sixth metric of the same two RPCs and the same query
(`stockQuery`: reader, filters, groups, edges, key 0, dust, a warehouse's unset amount). It reads no report: ONE
statement over a UNION ALL of five **stretches**, each a transaction's line on the way from a start to an end (none =
still on the way):

| kind | on the way | units · value | warehouse · seller · product · supplier |
| --- | --- | --- | --- |
| restock (`restocks` × `restock_items`) | create → the FIRST of accepted / cancelled / lost (arrived still counts); ⚠ a lost box signed for as arrived (`arrived_at > lost_at`) again from the sign → accept | the line's count · its total (the product page's *Dikirim* — no shipping) | its warehouse · its team · the line's · the line's (none → 0) |
| transfer (`warehouse_transfers` × the out-leg's take rows × `batches`) | the out-leg → the FIRST of accepted / cancelled / lost (the Neraca's in transit, `WarehouseTransferInTransitAsOf`, keeps a lost box — this does not); a lost box signed for again from the sign → accept | the out-leg's −units · −value | the RECEIVING warehouse · the transfer's team (it owns every unit sent) · the batch's · the batch's |
| return (`inventory_ongoing_returns` 00071 × the take's `batch_logs` × `batches`) | the order's `return` mark → its end (the accept, or the parcel marked lost); a row whose mark has not arrived counts nowhere | the take's rows NETTED per batch (a rolled-back take adds nothing), negated — the batch price the order took (⚠ no markup: inventory records none at the take) | the row's return warehouse · the ordering team · the batch's · the batch's |

`ongoing_transaction_count` = the distinct (kind, id) on the way — once in each row it touches, so by product, supplier
or warehouse the rows' counts need not add up to the headline. ⚠ An edited ongoing restock reads, on past days too, as
it stands now. The headline and an id row read the source between the edge and itself (its bounds ARE the rule); a time
group reads a **running sum** — each stretch +1 on its start day and −1 on its end day, a window sum up to each edge —
equal to the headline's rule at every edge (`TestOngoingMetric_ATimeGroupEqualsEachDaysHeadline`). Perf: a seller's or a
warehouse's year by day 20–23 ms, root's ≈ 0.35 s, 1 statement each
([MetricData.md](../../../audits/services/inventory_service/performances/MetricData.md#ongoing-stock--517-2026-12-22)).

```mermaid
sequenceDiagram
  participant sel as selling_service
  participant inv as inventory listeners
  participant db as inventory DB
  participant ui as Analytic
  sel->>inv: OrderStatusChanged into return, OrderReturnAccepted - events
  inv->>db: inventory_ongoing_returns - marked_at, ended_at
  ui->>db: MetricSearch or MetricData, metrics/inventory/ongoing
  db-->>ui: restocks, transfers and returns on the way at each edge - one statement
```

---


### Restock before the accept — ordered, lost on the way and the courier's COD (built 2026-11-19, backlog #85)

🔄 *2026-12-23 (#520):* a cancel no longer takes created (`ordered_*`) back — it has cancel fields of its own — and mark
lost / sign from lost note nothing: lost is out of the metric. The fourteen fields:
[below](#restocks-fourteen-fields--created-accepted-missing-broken-cancel-built-2026-12-23-backlog-520).

[the-restock-before-the-accept-prototype-is-accepted](../../business/analytic/rpc_provide_decision.md#the-restock-before-the-accept-prototype-is-accepted),
[a-cancelled-restock-takes-its-ordered-back-on-its-day](../../business/analytic/rpc_provide_decision.md#a-cancelled-restock-takes-its-ordered-back-on-its-day),
[a-lost-box-that-turns-up-takes-its-lost-back-on-its-day](../../business/analytic/rpc_provide_decision.md#a-lost-box-that-turns-up-takes-its-lost-back-on-its-day) —
`inventory_v1/restock_metric_fold.go`, `inventory_ledgers.NoteRestockFacts`, migration `00056`. Every restock write now
runs in `StockTransaction` and adds its facts to the restock's door rows, keyed like the accept's (the restock's
warehouse and team, the line's product and supplier), on the transaction's Jakarta day — its `TxNow` also stamps the
write's own time (`created_at`, the edit's trail row, `cancelled_at`, `lost_at`, `arrived_at`), so a step and its figure
share one day:

| write | adds to Restock |
| --- | --- |
| `RestockRequestCreate` | + ordered, every line |
| `RestockRequestUpdate` (ongoing or arrived) | − ordered as stored, + ordered as written — read under the restock's row lock; they net per key: an unchanged line adds nothing, changed shipping moves every line's share, a warehouse change leaves the old warehouse and reaches the new one that day |
| `RestockRequestCancel` | − ordered, every line |
| `RestockRequestMarkLost` | + lost on the way, every line as ordered |
| `RestockRequestArrive` from **lost** | − lost on the way (an ordinary sign adds nothing) |
| `RestockRequestAccept` | + courier COD, Terima's final figure, beside the door's broken / missing |

A line's value is its share of the restock's total — `total + shipment_cost × count / Σ count`, the landed price's spread
over the units ORDERED; the COD spreads the same way — so a product's or a supplier's row adds up to the headline
(`TestRestockBeforeAccept_TheHeadlineIsTheSumOfItsRows`). The accepted four read as before. Counted from the build — no
history replayed (as `00042`'s door rows and Lost stock); a restock raised before it shows only its later steps.

```mermaid
sequenceDiagram
  participant s as Selling team or warehouse
  participant inv as inventory_service
  participant db as inventory DB
  s->>inv: create, edit, cancel, mark lost, sign, accept
  inv->>db: StockTransaction - lock the restock row FOR UPDATE, write it as before
  inv->>inv: note the facts - ordered, an edit's old minus new plus, lost, the COD
  inv->>db: same tx, last - upsert the restock's door rows, keys sorted, a key netting to nothing skipped
  s->>inv: MetricData or MetricSearch, Restock
  inv->>db: the accept's change rows UNION the door rows - one statement
```

Pinned by `restock_metric_before_accept_test.go` (the accepted prototype's seven worked restocks R1–R7 through the real
writes, every October day as the owner accepted it; the cancel's and the turned-up box's take-backs; the warehouse
change; a warehouse's DATA carrying no value in any group and refusing a value sort, the COD read; another seller and
warehouse nothing; the headline the sum of its rows in five groups) and `restock_metric_race_test.go` (an edit racing the
accept, two edits at once — the report's ordered always the lines as they stand). Lock order:
[lock-order.md](../../../audits/services/inventory_service/concurrency/lock-order.md#restock-before-the-accept-on-the-door-report-2026-11-19).
Performance: every Restock read still ONE statement, before → after within noise; the door report's growth measured —
nothing added ([MetricData.md](../../../audits/services/inventory_service/performances/MetricData.md#restock-before-the-accept--85-2026-11-19)).

### Restock's fourteen fields — created, accepted, missing, broken, cancel (built 2026-12-23, backlog #520)

[the-restock-metric-is-the-owners-fourteen-fields](../../business/analytic/rpc_provide_decision.md#the-restock-metric-is-the-owners-fourteen-fields) —
migration `00072`, `inventory_v1/restock_metric_fold.go`, `inventory_ledgers/metric_transactions.go`,
`inventory_v1/inventory_metric_restock.go`. Restock is the owner's fourteen fields in his order; created is GROSS (a
cancel lands in its own fields on its own day — his A) and a restock lost on the way is in no field (his B). Each write
adds, in its own stock transaction, on its Jakarta day:

| write | door rows (counts and amounts) | transaction marks |
| --- | --- | --- |
| `RestockRequestCreate` | + created, every line | created +1, every line's key |
| `RestockRequestUpdate` (ongoing or arrived) | − created as stored, + as written (netting per key) | a warehouse change only: every key the created transaction sits under −1, the same product and supplier under the new warehouse +1 |
| `RestockRequestCancel` | + cancel, every line (created untouched) | cancelled +1, every line's key |
| `RestockRequestMarkLost`, `RestockRequestArrive` | nothing — lost is in no field | nothing |
| `RestockRequestAccept` | + broken / missing and their amounts, + the courier's COD | accepted +1, every line's key |
| `RestockReceivedCountCorrect` | + missing and its amount, signed, on the correction's day | nothing |

**An amount is the units' share of the restock's total** — goods plus shipping, spread over the units ORDERED, as the
landed price spreads it: `units × (line total ÷ line count) + shipping × units ÷ Σ count` (created and cancel the whole
line, missing and broken their units). Accepted keeps the batch's landed value; the COD spreads like the shipping.

**A transaction is a MARK, not a door figure**: a restock's lines land in a door row per product and supplier, so
summing them would count one restock once per line. `inventory_metric_transactions` keeps ±1 per write and key; the read
groups the marks per restock AND per row of the asked group and counts the SIGN of each sum — a restock counts once in
each row it touches, −1 where a warehouse change took it out, 0 where it moved in and out again. By day, team or
warehouse the rows add up to the headline; by product or supplier a restock of two lines counts in both rows. A line an
edit adds carries no mark (the restock was created once).

```mermaid
sequenceDiagram
  participant s as Selling team or warehouse
  participant inv as inventory_service
  participant db as inventory DB
  s->>inv: create, edit, cancel, accept, correct the count
  inv->>db: StockTransaction - the restock row FOR UPDATE first, the write as before
  inv->>db: same tx - upsert the door rows (counts, amounts, the COD), keys sorted
  inv->>db: same tx - upsert the transaction marks, keys sorted (create, cancel, accept, a warehouse change)
  s->>inv: MetricData or MetricSearch, Restock
  inv->>db: ONE statement - the accept's change rows UNION the door rows UNION the marks grouped per restock and row
```

A warehouse reads the counts, the three transactions and the COD it paid — never an amount (`ordered_value`,
`accepted_value`, `missing_value`, `broken_value`, `cancel_value` unset, a sort by one refused). The re-fold: `00072`'s Up
rebuilds every `restock` door row and mark from the restocks as they stand (undeployed dev data), proven equal to what
the writes fold by `restock_metric_refold_migration_test.go`. Pinned by `inventory_metric_acceptance_test.go` (givens
9–20 of [inventory_metric.md](../../acceptances/analytic/inventory_metric.md)), `restock_metric_before_accept_test.go`
(the October book's every day and window, the warehouse change, a transaction once per row) and
`restock_received_count_correct_test.go` (the correction's missing amount). Lock order:
[lock-order.md](../../../audits/services/inventory_service/concurrency/lock-order.md#restocks-fourteen-fields--the-transaction-marks-2026-12-23).
Performance: [MetricData.md](../../../audits/services/inventory_service/performances/MetricData.md#restocks-fourteen-fields--520-2026-12-23).

### Return Stock's fourteen fields — created, accepted, missing, broken, cancel (built 2026-12-23, backlog #522)

[return-stock-is-the-owners-fourteen-fields](../../business/analytic/rpc_provide_decision.md#return-stock-is-the-owners-fourteen-fields) —
migration `00073`, `inventory_v1/return_metric_fold.go`, `inventory_v1/ongoing_return_listener.go`,
`inventory_v1/inventory_metric_return.go`. Return Stock (`metrics/inventory/return`) is the owner's fourteen fields in
his order, grouped by team · shop · user (the order's creator) · product · warehouse and time — no supplier (his B; a
supplier group or filter is refused InvalidArgument). The proto keeps `back_count` / `back_value` for *accepted*, so a
saved sort by them still opens. It reads ONE report, `inventory_return_reports`, a row per return (its take), Jakarta
day, warehouse and product:

| fact | its day | its warehouse | its product | written by |
| --- | --- | --- | --- | --- |
| created + its transaction | the mark into `return` | the return warehouse the mark named | the product taken | the mark's listener |
| accepted, missing, broken + the accepted transaction | the accept's stock transaction | the accepting warehouse | the product it comes back as (a borrowed line's own) | `OrderTransactionReturn`, in its stock transaction |
| accepted COD | the accept's rows' day | the accepting warehouse | spread over the accept's products by their units | `OrderReturnAccepted`'s listener |
| cancel + its transaction | `return → lost` | the return warehouse | the product taken | the lost move's listener |

**An amount is the units at the batch price the order took**: created and cancel are the take's own `batch_logs` netted
per batch (as Ongoing Stock reads them — ⚠ a borrowed line at the lender's price, no markup: inventory records none at
the take); accepted is what the accept minted back (a borrowed line's markup paid), missing and broken the door's rows.
**A transaction** is the DISTINCT returns with the mark in the row asked — once in each row it touches.

The shop, the creator, the lost move and the courier's ask are selling's, so they come from selling's events into the
order's own row, `inventory_ongoing_returns` (the same two subscriptions Ongoing Stock reads,
[Ongoing stock](#ongoing-stock--assets-built-2026-12-22-backlog-517)): `OrderStatusChanged` into `return` now names
the shop and the creator (fields 9–10), `return → lost` stamps `lost_at`, `OrderReturnAccepted` stores `courier_charge`.
Each listener writes the row in ONE statement that refuses a redelivery, and — in the same transaction, when the
statement changed the row and the mark is known — folds what the row now makes known:

```mermaid
sequenceDiagram
  participant sel as selling_service
  participant bus as Pub/Sub
  participant inv as inventory_service
  participant db as inventory DB
  sel->>inv: OrderReturnAccept - StockPicker.ReturnStock, OrderTransactionReturn
  inv->>db: stock tx - the take FOR UPDATE, mint, door rows
  inv->>db: same tx - the accept's rows, accepted, missing, broken, named by the order's row if marked
  sel->>bus: OrderStatusChanged into return, OrderReturnAccepted, return to lost
  bus->>inv: push, any order, any number of times
  inv->>db: tx - the order's row, ONE statement, RETURNING the row it changed
  alt the statement changed the row and the mark is known
    inv->>db: same tx - the take FOR UPDATE
    inv->>db: same tx - the mark's created rows, or the cancel, or the COD over the accept's rows
    inv->>db: same tx - the mark names the take's earlier rows with the shop and creator
  else a redelivery, or the mark has not arrived
    inv-->>bus: ACK - nothing folded, the mark folds it later
  end
  sel->>inv: MetricData or MetricSearch, Return Stock
  inv->>db: ONE statement over inventory_return_reports
```

Every writer of a return's rows holds the TAKE's row lock (the accept already did), so the accept and the mark meeting
at once serialise: whichever commits second sees the first's rows — the mark names the accept's, the accept reads the
mark's shop and creator. A warehouse reads the counts, the three transactions and the COD it paid — never an amount
(`created_value`, `back_value`, `missing_value`, `broken_value`, `cancel_value` unset, a sort by one refused). The
re-fold: `00073`'s Up rebuilds the report from what inventory holds, proven equal to what the writes fold by
`return_metric_refold_migration_test.go`. Pinned by `return_stock_acceptance_test.go` (givens 26, 28–31 of
[inventory_metric.md](../../acceptances/analytic/inventory_metric.md), each fact on its day, events in any order and
redelivered, a transaction once per row, the two warehouses, the shop and user filters),
`inventory_metric_acceptance_test.go` (given 4), `cmd/app_development/return_stock_acceptance_test.go` (givens 24, 25,
27 through selling's RPCs and the pushed events) and `return_metric_race_test.go`. Lock order:
[lock-order.md](../../../audits/services/inventory_service/concurrency/lock-order.md#return-stock--the-takes-lock-2026-12-23).
Performance: [MetricData.md](../../../audits/services/inventory_service/performances/MetricData.md#return-stocks-fourteen-fields--522-2026-12-23).

### Warehouse Transfer's sixteen fields — created, accepted, missing, broken (built 2026-12-23, backlog #524)

[warehouse-transfer-is-the-owners-sixteen-fields](../../business/analytic/rpc_provide_decision.md#warehouse-transfer-is-the-owners-sixteen-fields) —
migration `00074`, `inventory_v1/transfer_metric_fold.go`, `inventory_v1/inventory_metric_transfer.go`,
`inventory_v1/transfer_in_transit_as_of.go`. Warehouse Transfer (`metrics/inventory/transfer`) is the owner's sixteen
fields in his order, grouped by team · product · warehouse and time — no supplier (a supplier group or filter is refused
InvalidArgument), no in transit (Assets ▸ Ongoing Stock; the proto reserves 5 and 6). The proto keeps `sent_*` for *out
created* and `received_*` for *in accepted*, so a saved sort by them still opens. It reads ONE report,
`inventory_transfer_reports`, a row per transfer, Jakarta day, warehouse and product:

| fact | its day | its warehouse | written by |
| --- | --- | --- | --- |
| out created + its transaction | the create | the sender | `WarehouseTransferCreate`, in its stock transaction — the out-leg's take rows |
| in created + its transaction | the create | the receiver | the same statement |
| created taken back, transactions −1 | the cancel | both | `WarehouseTransferCancel` — the out-leg's reversal rows (the owner's A: no cancel fields) |
| out accepted / in accepted + their transactions | the accept | the sender / the receiver | `WarehouseTransferAccept` — the good units the in-leg minted |
| missing, broken | the accept | the receiver | the same statement — the door's `warehouse_transfer_problem_items` |
| accepted ± and missing ∓, no transaction | the correction | both / the receiver | `WarehouseTransferReceivedCountCorrect` — its adjustment's rows ([a-received-count-correction-counts-on-its-own-day](../../business/inventory/adjustment_decision.md#a-received-count-correction-counts-on-its-own-day)) |

**An amount is the units at the price they left with** — the out-leg's batch rows, which the in-leg's batches, the
door's rows and a correction's pieces all copy. **A transaction** is the sign of a transfer's marks in the row asked —
once in each row it touches (by day, team or warehouse the rows add up to the headline; by product a transfer of two
lines counts in both). Mark lost moves no field; a lost box that turns up is accepted like any other. Grouped by team,
product or time, out created equals in created. A warehouse reads the counts and the four transactions, never an amount
(the six `*_value` unset, a sort by one refused).

```mermaid
sequenceDiagram
  participant ui as Analitik or the transfer screens
  participant inv as inventory_service
  participant db as inventory DB
  ui->>inv: WarehouseTransferCreate, Cancel, Accept or ReceivedCountCorrect
  inv->>db: stock tx - the transfer row FOR UPDATE, then batches, racks, legs, door rows
  inv->>db: same tx - ONE upsert into inventory_transfer_reports, read off what this tx wrote
  inv->>db: same tx, last - the stock change rows
  ui->>inv: MetricData or MetricSearch, Warehouse Transfer
  inv->>db: ONE statement over inventory_transfer_reports
```

**The Neraca's in transit** — `InventoryAnalyticService.WarehouseTransferInTransitAsOf{team_id, day}` →
`in_transit_count` / `in_transit_value`: the team's own goods whose out-leg left on or before the day and whose transfer
was neither accepted nor cancelled by its end (⚠ a box set lost stays on the road, as the metric's in transit read it), a
day still to come read as today, a day not on the calendar refused (`metric_refused`, `DATE_MAX_NOT_A_DAY`). Read live
from `warehouse_transfers` × the out-leg's take rows, the reads Transfer's in transit made before — so the Persediaan line
reads the same figure
([financial_report_service rpc.md](../financial_report_service/rpc.md#neraca--at-the-end-of-the-periods-last-day-d)).
Roles: MetricData's.

The re-fold: `00074`'s Up rebuilds the report from what inventory holds, proven equal to what the writes fold by
`transfer_metric_refold_migration_test.go`. Pinned by `transfer_metric_data_test.go` (each field on its day, each side
under its warehouse, the readers, the Neraca's in transit at every day's end and a lost box),
`inventory_metric_acceptance_test.go` (givens 3, 35–41 of
[inventory_metric.md](../../acceptances/analytic/inventory_metric.md)), the received-count correction's tests and
`transfer_metric_race_test.go`. Lock order:
[lock-order.md](../../../audits/services/inventory_service/concurrency/lock-order.md#warehouse-transfer--the-transfers-lock-2026-12-23).
Performance: [MetricData.md](../../../audits/services/inventory_service/performances/MetricData.md#warehouse-transfers-sixteen-fields--524-2026-12-23).

**The Neraca's created batches** (#560 — [the-selling-owner-creates-a-batch](../../business/inventory/batch_decision.md#the-selling-owner-creates-a-batch),
point 3) — `InventoryAnalyticService.CreatedBatchValueAsOf{team_id, day}` → `created_count` / `created_value`: every
batch a `create_batch` transaction of the team MINTED, received by the end of the day, at its value at *Terima* — the
mint's own `batch_logs` row (`change_count` / `change_valuation`, equal to the batch's `init_stock_*`), never today's
value (a Koreksi Harga, a sale or a loss moves the batch, not this) — PLUS every Koreksi Jumlah Terima of a created
batch (its `create_batch_correction` batch rows, signed, found through `restock_count_corrections` of the team's
created batches behind an `OFFSET 0` fence, then `batch_logs_transaction_idx`): a correction fixes the Terima's own
count, so Modal moves with Persediaan (⚠ the parent's reading of *value at its Terima*, #560). Keyed on the batch's own transaction
(`batches.transaction_id`), never on the `create_batch` change type alone: the Terima's claims write that type onto the
OLD batches of the losses they settle, and those units' value returns through Piutang antar tim. A created batch at
*Tiba* or cancelled has no transaction — nothing. The day is the mint row's, the stock clock Ready stock is written on,
so Modal and Persediaan take a Terima on the same day. A day still to come reads today; a day not on the calendar is
refused (`metric_refused`, `DATE_MAX_NOT_A_DAY`). Roles and scope: WarehouseTransferInTransitAsOf's — a warehouse reads
its own team, which owns none (0). The financial report's Modal reads it
([financial_report_service rpc.md](../financial_report_service/rpc.md#neraca--at-the-end-of-the-periods-last-day-d)).
Pinned by `created_batch_value_as_of_test.go` (each day's end, waiting / cancelled / restocks 0, revalued and lost after,
a claim, every reader through the real interceptor) and `backend/cmd/app_development/financial_report_created_batch_acceptance_test.go`
(the Neraca's Selisih 0 before and after Terima, with a claim). Performance: `created_batch_value_as_of_perf_test.go`
— 1.1–1.6 ms server, one statement, the same plan generic or custom (FAST, no audit file).

## The warehouse's product picker — `WarehouseProductSearch`

A warehouse picks a product from **what it holds or has held**
([a-warehouse-picks-only-what-it-has-held](../../business/inventory/opname_decision.md#a-warehouse-picks-only-what-it-has-held)):
every product with a batch in this warehouse — any team's, emptied ones included — searched by name or product code on the
server. It backs Report Found (the rack page), a count's product plan (New Count) and a count's found (Add a Product Found
Here) — `ProductSelect scope="warehouse"`. `ProductDiscover` is **not** widened: its policy stays the selling roles' and
Root/Administrator's, and a warehouse never browses every team's catalogue. **Built 2026-11-04**:
[inventory.proto](../../../proto/warehouse/inventory/v1/inventory.proto), `inventory_v1/warehouse_product_search.go`,
product_service's `product_v1/product_search_among.go`, the composition root's reader
(`backend/cmd/app_development/product_reader.go`). State:
[opname.md](../../development_state/inventory/opname.md#the-warehouse-picks-only-what-it-has-held--built).

| | |
| --- | --- |
| who | Root, Administrator, warehouse Owner, Admin, Staff; the admin team's monitor and an agent (`NO_SIDE_EFFECTS`) — no selling role |
| scope | `warehouse_id` (`use_scope`) |
| term | `filter.q` ≤ 100 — anywhere in the name or the product code, case-insensitive, after trimming; no minimum since 2026-11-16 ([a-product-picker-needs-no-two-letters](../../technical/frontend/context_decision.md#a-product-picker-needs-no-two-letters)): EMPTY lists the first page of the whole held set (the picker opened with nothing typed), one letter is a search |
| set | products with a row in `batches` for this warehouse, at 0 or not; an ARCHIVED one too, flagged `archived` and labelled by the picker ([an-archived-product-held-here-can-be-picked](../../business/inventory/opname_decision.md#an-archived-product-held-here-can-be-picked)); a LOCKED one is in |
| order | by name, then product code, then id — paged (`CommonPagination`, limit ≤ 200; the picker asks for 10) |
| each | `id`, `team_id` (the owner), `product_code`, `name` — the picker names the owner through `TeamByIds`, so two teams' same-named products are told apart |

**Two halves, each over its own rows** (HARD RULE 3). Inventory reads which products have been here; product_service
searches its names and codes among them. The held ids go from inventory to product_service **in-process**, through the
`ProductReader` inventory already holds (`Search`, beside `Facts`), to a plain method — `product_v1.SearchAmong` — not an
RPC: as an RPC it would take its id list from a caller, which is the very browse ProductDiscover keeps from warehouse roles.
No id list ever travels from the browser, and no product name is mirrored into inventory. product_service sends the
window and the count of every match back from ONE statement (`COUNT(*) OVER ()`), so the list goes to Postgres once.

```mermaid
sequenceDiagram
    participant S as Ani — warehouse Staff
    participant I as WarehouseProductSearch — inventory
    participant DB as Postgres
    participant P as SearchAmong — product_service
    participant T as TeamByIds — team_service
    S->>I: q = kaos tem, warehouse 11, page 1 of 10
    I->>I: policy — warehouse roles, scope warehouse 11
    I->>DB: DISTINCT product_id FROM batches WHERE warehouse_id = 11
    alt nothing ever held here
        I-->>S: no products, total 0 — product_service not asked
    else
        I->>P: Search — the held ids, the term, the window
        P->>DB: products WHERE id = ANY(held) AND name or code ILIKE, COUNT(*) OVER (), ORDER BY name LIMIT 10
        P-->>I: the page and the total
        I-->>S: id, owner team, code, name — by name
        S->>T: the owners' names, best-effort
    end
```

The owner team on a batch is the product's owner, written at mint (a-batch-carries-its-owner), so "held here" and "its
team had a batch here" are one set: what the picker offers is exactly what `FoundRequestCreate` and `OpnameRowAddFound`
accept, and their never-stocked refusals stay as the backstop. Measured: 2 statements, ≈ 19 ms at 10 000 products held
([performance audit](../../../audits/services/inventory_service/performances/WarehouseProductSearch.md)).

**No two-letter minimum (2026-11-16)** — the proto's `min_len: 2` and the handler's check are gone; product_service's
`SearchAmong` already listed the whole id set with no term (the Stock screen's path), so the picker opened with nothing
typed is that list's first page, and a one-letter term is the same `ILIKE` as any other. Measured (same probe, page 10):
empty 29 ms / one letter 33 ms at 10 000 held, against 23.5 ms for `kaos`; at 5 000 held all ≈ 60–65 ms, ≈ 49 ms of it the
loopback stall the audit names. Still 2 statements.

## The Stock screen — `WarehouseStockList`

✅ *(2026-12-29, backlog #563)* **The list reads the warehouse's LINKS** — every product in `warehouse_products` for this warehouse, any team's, at 0 too, one only asked for (never received) included — no longer its batches ([a-warehouses-product-list-is-its-links](../../business/inventory/context_decision.md#a-warehouses-product-list-is-its-links)). Where the text below says *held* for the list's set, read *linked*: the summary cards' nothing-narrows path sums over the links too, and the picker (`WarehouseProductSearch`) stays on the batches. Inventory 00077 linked every (warehouse, product) a batch named, so every product listed before stays listed. Details: [the list reads the links](#the-list-reads-the-links--563).

A warehouse's **Products** (`/products`, [a-warehouses-products-is-what-it-holds](../../business/inventory/context_decision.md#a-warehouses-products-is-what-it-holds) —
a row opens the warehouse product page) and root and the admin team's **Inventory** (`/inventory`, a warehouse picked)
list **what the warehouse has held** — one list, `features/inventory/WarehouseStockList.tsx`; the old Inventories ▸ Stock
address (`/inventories/stock`) forwards to them
([superseded-the-stock-screen-lists-what-the-warehouse-has-held](../../business/inventory/context_decision.md#superseded-the-stock-screen-lists-what-the-warehouse-has-held)):
every product with a batch in this warehouse — any team's, archived ones flagged, at 0 or not — each with its owner team
and its units on hand here, searched by name or product code on the server, paged. A product emptied to 0 stays listed, so
it can still be found and adjusted. It replaced `ProductList` scoped to the warehouse (the warehouse TEAM's own catalogue —
always empty for a real warehouse) joined client-side to a fixed page of `StockList`; on a warehouse's Products it replaced
`WarehouseProductList` (what the warehouse was ASKED to hold) resolved through `ProductByIds` — an RPC no screen called
afterwards, DELETED 2026-11-11 ([warehouse-product-list-is-deleted](../../business/inventory/context_decision.md#warehouse-product-list-is-deleted)):
the rpc is gone, its request and response are empty tombstones in `inventory.proto` whose field numbers and names are
`reserved`, and the `warehouse_products` arrangement a restock or a transfer writes stays — `ProductHistory` still reads it. **Built 2026-11-04**:
[inventory.proto](../../../proto/warehouse/inventory/v1/inventory.proto), `inventory_v1/warehouse_stock_list.go`. State:
[opname.md](../../development_state/inventory/opname.md#the-stock-screen-lists-what-the-warehouse-has-held--built).

| | |
| --- | --- |
| who | Root, Administrator, warehouse Owner, Admin, Staff; the admin team's monitor and an agent (`NO_SIDE_EFFECTS`) — no selling role. The same policy as `StockList` |
| scope | `warehouse_id` (`use_scope`) |
| term | `filter.q` ≤ 100 — EMPTY lists everything held; otherwise at least 2 characters after trimming (else InvalidArgument), anywhere in the name or the product code, case-insensitive |
| set | 🔄 *(#563)* the warehouse's links: `product_id FROM warehouse_products WHERE warehouse_id = ?` (`linkedProductIDs`) — any `stock_count`, a product never received included. Until #563 it was `WarehouseProductSearch`'s set, products with a row in `batches`; the picker keeps that one (`heldProductIDs`) |
| order | by name, then product code, then id — paged (`CommonPagination`, limit ≤ 200; the screen asks 10/20/50) |
| slices | `PRODUCT` (`WarehouseProductSearchItem`: id, owner `team_id`, `product_code`, `name`, `archived`, tags, picture) and `STOCK` (`StockLevel`: `on_hand`) by default; `GENERAL`, `FIGURES`, `TOTALS`, `REPRINT_WAITING` on request (below) |
| on hand | `StockList`'s formula, one helper (`warehouseOnHand`): `SUM(product_placements.stock_count)` over the warehouse's racks, for the page's products only; a held product with no rack row reads 0 |

**Three steps, each over its own rows** (HARD RULE 3) — the picker's two, then the shelves. product_service's
`SearchAmong` gained a list mode: with no term it returns the whole given set in the same order, still never a product
outside it, the page and its total from one statement (`COUNT(*) OVER ()`). The picker keeps its own minimum of 2.

```mermaid
sequenceDiagram
    participant A as Budi — warehouse Admin
    participant I as WarehouseStockList — inventory
    participant DB as Postgres
    participant P as SearchAmong — product_service
    participant T as TeamByIds — team_service
    A->>I: warehouse 11, no term, page 1 of 20
    I->>I: policy — warehouse roles, scope warehouse 11
    I->>DB: DISTINCT product_id FROM batches WHERE warehouse_id = 11
    alt nothing ever held here
        I-->>A: no products, total 0 — product_service not asked
    else
        I->>P: Search — the held ids, no term, the window
        P->>DB: products WHERE id = ANY(held), COUNT(*) OVER (), ORDER BY name, code, id LIMIT 20
        P-->>I: the page and the total
        I->>DB: SUM(stock_count) FROM product_placements WHERE warehouse_id = 11 AND product_id IN (the page) GROUP BY product
        I-->>A: id, owner team, code, name, archived, on hand — by name
        A->>T: the owners' names, best-effort
    end
```

Measured: 3 statements flat at a page of 20 and 50, ≈ 20 ms at 10 000 products held
([performance audit](../../../audits/services/inventory_service/performances/WarehouseStockList.md)).

### the list reads the links · #563

Built 2026-12-29 ([a-warehouses-product-list-is-its-links](../../business/inventory/context_decision.md#a-warehouses-product-list-is-its-links)).

| | before | after |
| --- | --- | --- |
| the list's set | `DISTINCT product_id FROM batches WHERE warehouse_id = ?` | `product_id FROM warehouse_products WHERE warehouse_id = ?` (`linkedProductIDs`) |
| the cards, nothing narrows | the warehouse's shelves and batches, whole | the same sums, `product_id IN (SELECT product_id FROM warehouse_products WHERE warehouse_id = ?)` |
| the cards, narrowed | over the ids product_service hands back | unchanged — those ids are already among the links |
| the picker (`WarehouseProductSearch`) | the batches (`heldProductIDs`) | unchanged — [a-warehouse-picks-only-what-it-has-held](../../business/inventory/opname_decision.md#a-warehouse-picks-only-what-it-has-held) |
| a product only asked for | not listed | listed at 0 units, Rp 0, never counted; its page opens with empty sections |
| the restock cancelled | — | still listed at 0 — nothing unlinks by itself |

```mermaid
flowchart LR
    RC[restock create or edit] --> WP[(warehouse_products)]
    TC[transfer create, into B] --> WP
    RA[return accept] --> WP
    M[inventory 00077, every batch's pair] --> WP
    WP --> L[WarehouseStockList, the list and its cards]
    B[(batches)] --> S[WarehouseProductSearch, the picker]
```

**Inventory 00077** (`00077_warehouse_products_from_batches.sql`) inserts one link per `(warehouse_id, product_id)` a batch names, its owner the oldest such batch's `team_id`, `ON CONFLICT DO NOTHING` — a stored link and its owner stay as they are; its Down keeps the links. Measured at volume (`warehouse_stock_list_perf_test.go`, `warehouse_stock_list_figures_perf_test.go`, every batch's pair linked as 00077 does): the set's read at 10 000 links 9.0 → 4.0 ms (at 5 000: 10.0 → 2.4 ms); the cards' nothing-narrows statement at 20 000 links over 100 000 batches 26 → 43 ms; the screen's whole request, no filter, 8 statements, ≈ 77 ms median (101–141 ms in the #446 audit). The picker's read is untouched.

**Product tags (built 2026-11-27, backlog #147).** Each row carries the product's **tags** (`WarehouseProductSearchItem.tags`
— products-have-their-own-tag-list, its 🔄 *who sees*: every warehouse holding the product), and
`WarehouseStockListFilter.tag_ids` (up to 50, ANY of) narrows the list to held products carrying one
(the-team-code-and-product-tags-prototype-is-accepted). Both ride the same one search: `ProductReader.Search` gains
`TagIDs` and `WithTags`, and product_service's `SearchAmong` narrows and names them among the held ids in its one
statement, so `total_items` counts the narrowed list and no extra round trip is added. Asked only when the request asks
the product slice; the picker (`WarehouseProductSearch`) asks neither and stays as it was. The warehouse product page
reads one product's tags through product_service's `ProductTagsByIds`, whose held check comes back here in-process
(`StockNarrower.HeldAmong` → `inventory_v1.HeldAmong`, one read of `batches`). Measured through the real wiring
(`cmd/app_development/product_tags_seam_perf_test.go`): at 10 000 held the search executes in 8.4 ms with no tag,
2.8 ms rare, 5.1 ms common; the wall is this host's loopback carrying the held ids, as before.

**The selling shape — picture, owner filter, figures, totals (built 2026-12-14, backlog #446 phase B).** The warehouse's
product list takes the selling side's shape
([the-warehouse-product-pages-take-the-selling-shape](../../technical/frontend/products_decision.md#the-warehouse-product-pages-take-the-selling-shape)):
summary cards over the whole narrowed list, an owner-team filter, a *Stock value* and a *Last counted* column, the
product's picture in its cell. All of it rides this one read — no new RPC.

| | |
| --- | --- |
| the picture | `WarehouseProductSearchItem.default_image_url` / `default_image_thumbnail_url` — the product's cover, copied by the composition root's reader from the row `SearchAmong` already reads (`products.*`): no extra statement. The PRODUCT slice of this list only — the picker (`WarehouseProductSearch`) leaves both empty |
| the owner filter | `WarehouseStockListFilter.owner_team_id` (0 = every team's) → `ProductSearch.OwnerTeamID` → `products.team_id = ?` inside `SearchAmong`'s one statement, AND with the term and the tags; `total_items` counts the narrowed list |
| FIGURES (`= 5`) | `WarehouseHeldFiguresMapItem figures = 4` — per page row `WarehouseHeldFigures { product_id, stock_value, last_counted_unix }`, the product page's rules, ONE definition each (`warehouse_held_figures.go`, `ProductStockSummary` now reads the same helpers): **stock value** = `SUM(batches.stock_valuation)` of the product here (`ready_value` — every batch carries its price, so nothing is unknown; 0 at 0 units); **last counted** = the newer of a recount (`product_placement_logs`, `change_type = 'adjustment'`) and a FINISHED count holding a row of it (`opname_sessions.finalized_at` through `opname_session_snapshots`), this warehouse only, 0 = never. Two statements for the page, the ids as one array parameter, grouped by product |
| TOTALS (`= 6`) | `WarehouseStockListTotals totals = 5` — `products` (= `page_info.total_items`), `at_zero` (products with 0 units here now), `units` (`warehouseOnHand` summed — the STOCK slice's figure), `value` (the batches' `stock_valuation` summed — the FIGURES rule) over the WHOLE narrowed list, never the page. Absent unless asked |
| default | an empty `data_request` is still PRODUCT + STOCK — no figures, no totals |

**How the narrowed set reaches inventory.** With nothing narrowing (no term, no tag, owner 0) the list IS every product
held here, so the totals sum the warehouse directly — no id list. With a term, tags or an owner, product_service hands
back every match's id (`ProductSearch.AllIDs` → `SearchAmongIDs`), narrowed by the SAME scope as the page's statement
(`searchAmongScope` — the held ids, the term, the tags, the owner, written once), and inventory sums over those, bound
once as an array and joined as a set. The totals statement is two one-row aggregates side by side (on hand, value) — never
a join of two per-product aggregates, which a misjudged id list turns into a nested loop.

```mermaid
sequenceDiagram
    participant A as Budi — warehouse Admin
    participant I as WarehouseStockList — inventory
    participant DB as Postgres
    participant P as SearchAmong — product_service
    A->>I: warehouse 11, owner Melati, PRODUCT STOCK FIGURES TOTALS, page 1 of 20
    I->>DB: DISTINCT product_id FROM batches WHERE warehouse_id = 11
    I->>P: Search — the held ids, owner Melati, the window, every id too
    P->>DB: products WHERE id = ANY(held) AND team_id = Melati, COUNT(*) OVER (), LIMIT 20
    P->>DB: products.id WHERE the same narrowing — every match
    P-->>I: the page, the total, every match's id
    I->>DB: on hand of the page — product_placements, grouped by product
    I->>DB: stock value of the page — SUM(stock_valuation) FROM batches, grouped by product
    I->>DB: last counted of the page — the adjustment rows UNION ALL the finished counts, MAX per product
    alt nothing narrows
        I->>DB: totals — the warehouse's on hand and value, no id list
    else a term, tags or an owner
        I->>DB: totals — WITH narrowed AS (every match) the same sums over them
    end
    I-->>A: the rows with picture, value and last count, the totals over the whole list
```

Measured at one warehouse holding 20 000 products × 5 batches (`cmd/app_development/warehouse_stock_list_figures_perf_test.go`,
`-tags perfaudit`): the screen's request is 8 statements with no filter, 9 with one (today's: 5) — ≈ 77–141 ms median
on a noisy host against today's ≈ 39–91 ms; the picture adds no statement. The new statements: totals ≈ 30 ms whole / ≈ 16 ms narrowed, the page's
stock value ≈ 12 ms (a scan of the warehouse's batches — ≈ 1 ms with a `batches (warehouse_id, product_id)` index, not
added), last counted ≈ 1.5 ms, every match's id ≈ 10 ms
([performance audit](../../../audits/services/inventory_service/performances/WarehouseStockList.md)).

## Cetak Ulang Kode — `ProductReprintList` / `ProductReprintRecord` (built 2026-11-27, backlog #151)

A team code change recomposes the team's product codes and tags each product some warehouse holds on a shelf with
`need_reprint_code`, with a `product_reprint_waits` row per such warehouse (#149,
[a-team-code-change-recomposes-its-product-codes](../../business/product/context_decision.md#a-team-code-change-recomposes-its-product-codes)).
This is the warehouse's side: its **reprint** of those labels, opened from its Products list (*Cetak ulang kode (N)*), and
the **recorded print** that clears its wait — the tag coming off once every warehouse holding stock has printed
([products-have-their-own-tag-list](../../business/product/context_decision.md#products-have-their-own-tag-list), its
🔄 *what clears*; [the-team-code-and-product-tags-prototype-is-accepted](../../business/product/context_decision.md#the-team-code-and-product-tags-prototype-is-accepted),
row *the reprint*), as the order label's *Cetak ulang label* clears on its recorded print
([a-changed-label-asks-the-warehouse-to-reprint](../../business/inventory/order_decision.md#a-changed-label-asks-the-warehouse-to-reprint)).
[inventory.proto](../../../proto/warehouse/inventory/v1/inventory.proto), `inventory_v1/product_reprint_list.go`,
`inventory_v1/product_reprint_record.go`; product_service's half `product_v1/product_reprint.go`, reached in-process
through `ProductReader` (`ReprintWaits`, `ReprintWaitingCount`, `RecordReprint`, `ReprintArrivals` —
`backend/cmd/app_development/product_reader.go`); the page `frontend/src/pages/product-reprint-labels/`.

| | `ProductReprintList` | `ProductReprintRecord` |
| --- | --- | --- |
| who | Root, Administrator, warehouse Owner, Admin, Staff; the admin team's monitor and an agent (`NO_SIDE_EFFECTS`) | the same minus the monitor and the agent |
| scope | `warehouse_id` (`use_scope`) | `warehouse_id` (`use_scope`) — only its own waits are ever cleared |
| in | `page` (`CommonPagination`, by product) | `items` 1–500: `product_id` + the `product_code` its labels carried |
| out | per product: id, LIVE `product_code`, `name`, `former_code` (the newest `code_changed` line's old code, `""` if none), `labels` — one per `product_placements` row of THIS warehouse with stock (`placement_id`, `placement_code`, `quantity`), by spot code; by live code then id; `total_items` = products waiting | `cleared_ids`, `code_changed_ids` (printed with a code no longer live — NOT cleared), `untagged_ids` (`need_reprint_code` came off) |
| never | a price, a cost, another warehouse's shelf | — |

**The record, in ONE transaction** (the caller's: product_service's `RecordReprint` runs on inventory's tx through the
seam, as the liability poster does): the owning teams' **product-code locks** (`pg_advisory_xact_lock` on
`productCodeLockKey`, the team code change's own key, taken in key order in one statement), then the live codes under
them; this warehouse's wait deleted for each product whose printed code is still live; then `need_reprint_code` taken off
(the app's) every such product no warehouse waits for any more — `NOT EXISTS` over the waits, read after the delete. A
second record of the same print changes nothing and is not refused. A product listed with no label (nothing on a shelf
here now) is cleared by printing it like any other.

**What adds a wait** besides the team code change: a transfer accepted while its product is still tagged —
`WarehouseTransferAccept` calls `ReprintArrivals` in its own transaction for the lines it shelved (a line placing 0 units
adds none), under the same locks: the receiving warehouse now holds old stickers too, so the tag stays until it prints. A
product no warehouse waits for (untagged) gets no wait.

**The entry's (N)** rides on the list's own read: `WarehouseStockList` with `WAREHOUSE_STOCK_LIST_DATA_TYPE_REPRINT_WAITING`
in `data_request` answers `reprint_waiting` (one count over this warehouse's waits, whatever the term or the tag filter);
asked only by the warehouse's own Products, never by root's Inventory. **Cetak Label of a restock prints the LIVE code**:
`RestockRequestLabels` reads each product's code now through the reader (`ProductReader.Facts`, one read for the restock's products), not the
code copied onto the restock line.

```mermaid
sequenceDiagram
    participant S as Sari — warehouse Staff
    participant I as inventory
    participant P as product_service in-process
    participant DB as Postgres
    S->>I: ProductReprintList warehouse 11, page 1
    I->>P: ReprintWaits 11, the window
    P->>DB: waits JOIN products, the former code, COUNT OVER, by live code
    I->>DB: product_placements of the page WHERE warehouse_id = 11 AND stock_count above 0
    I-->>S: products, live and former codes, one label per spot
    S->>S: the print dialog
    S->>I: ProductReprintRecord warehouse 11, each product with its printed code
    I->>P: RecordReprint on the tx
    P->>DB: the teams' product-code locks, the live codes
    P->>DB: DELETE this warehouse's waits WHERE the printed code is live
    P->>DB: DELETE need_reprint_code WHERE no warehouse waits
    I-->>S: cleared, code changed, untagged
```

Measured: the list 2 statements at any page, ≈ 10 ms at 5 000 waiting × 2 spots; the record 7 statements flat, ≈ 14 ms
for 500 products; the arrival 4 statements ([ProductReprintList](../../../audits/services/inventory_service/performances/ProductReprintList.md),
[ProductReprintRecord](../../../audits/services/inventory_service/performances/ProductReprintRecord.md)).

## A supplier's goods — `SupplierGoods`

The supplier pages' **Terjual** (with the last order) and **Siap** (with the last restock) for a supplier on the supplier
list and Discover, for each store on the Toko tab, and per warehouse under **Gudang terkait** with its orders and restocks
([sales-are-all-time-with-their-last-dates](../../technical/frontend/suppliers_decision.md#sales-are-all-time-with-their-last-dates),
[the-detail-tabs-show-sold-and-ready](../../technical/frontend/suppliers_decision.md#the-detail-tabs-show-sold-and-ready),
[the-summary-is-sold-and-ready-with-their-counts](../../technical/frontend/suppliers_decision.md#the-summary-is-sold-and-ready-with-their-counts)).
A supplier's goods are the batches minted with its id ([a-batch-keeps-its-supplier](../../business/inventory/context_decision.md#a-batch-keeps-its-supplier)),
from EVERY team ([every-selling-team-sees-every-teams-figures](../../business/supplier/context_decision.md#every-selling-team-sees-every-teams-figures)).
**Built 2026-11-07**: `inventory_v1/supplier_goods.go`, index `00039` `batches_supplier_idx`, screens through
`features/suppliers/goods.ts`. inventory owns every row it reads, so no other service is called; the screen names the
warehouses with `TeamByIds`.

| | |
| --- | --- |
| who | Root, Administrator, selling Owner, Admin, CS; the admin team's monitor and an agent (`NO_SIDE_EFFECTS`). No warehouse role — a warehouse has no supplier pages |
| scope | `team_id` (`use_scope`) authorizes only — it never narrows the figures |
| ask | `supplier_ids` 1–100, `group` SUPPLIER · STORE (`supplier_channel_id`) · WAREHOUSE; `warehouse_id` (0 = every warehouse) narrows every aggregate to that warehouse's batches — a supplier page's Gudang terkait chip over its Toko tab ([a-supplier-page-is-scoped-by-its-warehouses](../../technical/frontend/suppliers_decision.md#a-supplier-page-is-scoped-by-its-warehouses), 2026-11-14): the big supplier's stores 79 → 15 ms under a chip ([supplier rpc.md § The Gudang terkait chip](../supplier_service/rpc.md#the-gudang-terkait-chip--the-toko-and-produk-tabs-under-a-warehouse)) |
| sold · orders · last order | since #132 (2026-11-28) the supplier's running sold totals ([§ above](#a-suppliers-running-sold-totals--the-last-statement-of-every-take-and-rollback-built-2026-11-28-backlog-116-p1), [a-supplier-keeps-running-sold-totals](../../business/supplier/context_decision.md#a-supplier-keeps-running-sold-totals)) summed per group key by the primary key: units, the orders at the group's grain — `orders_supplier` for SUPPLIER and WAREHOUSE (an order counted once per supplier and warehouse, a take drawing in one), `orders_store` for STORE — and the newest standing order; under a chip that warehouse's rows. The same figures as the batches' `order` rows of `batch_logs` netted per transaction (a cancel's rollback writes flipped rows of the same type, so a cancelled order nets 0 — not sold, not an order, not the last order), which it read until then and the equality tests keep verbatim |
| ready | `SUM(stock_count)` of the batches |
| restocks · last restock | the distinct `restock` transactions that minted them, the newest batch's `created_at`; a transfer-in batch carries the supplier and is not a restock |
| absent | a supplier, store or warehouse none of whose goods ever arrived — the screen draws a dash |

```mermaid
sequenceDiagram
    participant S as Supplier list — a selling team
    participant I as SupplierGoods — inventory
    participant DB as Postgres
    S->>I: team 12, the page's supplier ids, group SUPPLIER
    I->>I: policy — selling roles, scope team 12 (authorizes only)
    I->>DB: SUM(stock_count) FROM batches WHERE supplier_id IN ids GROUP BY supplier
    I->>DB: COUNT(DISTINCT transaction_id), MAX(created_at) — the restock batches
    I->>DB: SUM of the running sold totals rows of those suppliers (primary key) — units, the grain's order counter, the newest order
    I-->>S: sold, orders, last order, ready, restocks, last restock — per supplier
```

Measured ([performance audit](../../../audits/services/inventory_service/performances/SupplierGoods.md), 🟡): a list page
of 50 in 41 ms, one ordinary supplier by warehouse in 2 ms; a supplier with 100 000 sold rows ≈ 5 s cold — the audit
recommended folding the sold figures on the take's write path, which the owner chose (#116, #132). Since #132, on the
#116 probe's volume (1.13 M `order` rows; old and new on one seed, 3 processes): the big supplier by store 251–475 →
46–53 ms, a list page with it 400–549 → 63–218 ms, a supplier with 110 000 orders 452–523 → 1.6–1.8 ms — the rest of a
big supplier's read is Siap's cold heap reads (`TestPerf_SoldTotals_Reads`).

### The same goods for supplier_service — three in-process seams, not RPCs

supplier_service asks inventory about a supplier's goods through its `GoodsReader` (and `WarehouseGoods`), answered by the
composition root (`cmd/app_development/supplier_goods_reader.go`) from these plain methods and functions — no caller token,
no policy, nothing over Connect:

| method | for | reads |
| --- | --- | --- |
| `OrderTakeSuppliers(transaction_id)` (`supplier_order_take.go`) | Penjualan's sales fold, on OrderPlaced ([penjualan-is-the-selling-value-on-the-order-day](../../technical/frontend/suppliers_decision.md#penjualan-is-the-selling-value-on-the-order-day)) | the take's own `order` rows (`change_count < 0`, `batch_logs_transaction_idx`) joined to `batches` — units per product, supplier and the batch's team; GROSS, a release's rollback never subtracted; a batch from nobody left out |
| `SupplierIDsByFigure(figure, lo, hi)` (`supplier_ids_by_figure.go`) | SupplierList's range pills ([the-range-pills-are-a-fixed-set](../../technical/frontend/suppliers_decision.md#the-range-pills-are-a-fixed-set)) | the suppliers whose Terjual or Siap (`SUM(stock_count)` of batches holding stock) lies in `[lo, hi)`, `hi` 0 open — every team's goods, only suppliers WITH goods. Terjual since 2026-11-28 (#132) from the running sold totals ([a-supplier-keeps-running-sold-totals](../../business/supplier/context_decision.md#a-supplier-keeps-running-sold-totals)): `SUM(sold_units)` of `inventory_supplier_sold_totals` per `supplier_id`, one pass over a table of supplier × store × product × warehouse rows. From 2026-11-15 until then it read the daily stock fold ([the-terjual-band-reads-the-daily-sold-fold](../../business/supplier/context_decision.md#the-terjual-band-reads-the-daily-sold-fold)): `-SUM(change_count)` of `inventory_stock_daily_changes`' `order` rows per `supplier_id`; before that the `batch_logs` ⋈ `batches` read. The ids stay those of both (equality tests keep the fold query and the ledger query verbatim: `supplier_sold_totals_test.go`, `supplier_ids_by_figure_fold_test.go`, `cmd/app_development/supplier_terjual_band_test.go`). Under SupplierList's Gudang filter the band still tests the WHOLE figure ([the-warehouse-filter-narrows-only-the-rows](../../technical/frontend/suppliers_decision.md#the-warehouse-filter-narrows-only-the-rows)) |
| `SupplierStoreProductGoods(ctx, db, supplier, warehouse, pairs)` (`supplier_store_product_goods.go`, built 2026-11-14) | the Produk tab's Terjual and Siap ([the-detail-tabs-show-sold-and-ready](../../technical/frontend/suppliers_decision.md#the-detail-tabs-show-sold-and-ready)) | SupplierGoods' figures keyed by (store, product) for ONE page's pairs, one statement — under a Gudang terkait chip (`warehouse` > 0) only that warehouse's batches. Siap from the page's batches; since #132 the sold half (Terjual, its orders — the per-key `orders` — and the last order) from the pairs' running sold totals rows, one primary-key range per pair, never their order rows (200 pairs of the big supplier 42–48 → 6.1–6.9 ms) |
| `SupplierStoresAtWarehouse(ctx, db, supplier, warehouse)` · `SupplierStoreProductsAtWarehouse(…)` (`supplier_stores_at_warehouse.go`, plain functions, built 2026-11-14) | a supplier page's Gudang terkait chip over its Toko and Produk tabs ([a-supplier-page-is-scoped-by-its-warehouses](../../technical/frontend/suppliers_decision.md#a-supplier-page-is-scoped-by-its-warehouses)) | the supplier's stores (> 0), and its (store, product) pairs (store 0 = a line naming the supplier alone), with a batch in the warehouse passing the SAME test as `SupplierIDsAtWarehouse` (the shared `receivedHere` predicate) — so chips, filter and tabs never disagree; a bitmap scan of `batches_supplier_idx`, ≈ 1–2.5 ms for the big supplier's 1 500 batches at one warehouse |
| `SupplierIDsAtWarehouse(ctx, db, warehouse)` (`supplier_ids_at_warehouse.go`, a plain function over `*gorm.DB`, built 2026-11-14) | SupplierList's Gudang filter ([the-warehouse-filters-before-the-team](../../technical/frontend/suppliers_decision.md#the-warehouse-filters-before-the-team)) | the suppliers, in id order, with a batch in the warehouse that holds units, was minted by a `restock` (scalar primary-key lookup per batch), or has an `order` row — exactly the `SupplierGoods` WAREHOUSE rows, i.e. Gudang terkait; the batch's own (line) supplier, every team's goods, supplier 0 left out. Measured at 100 000 batches: 32 ms for a 30 000-batch warehouse, 19 ms for 10 000, 9 ms for an empty one ([supplier rpc.md § The Gudang filter](../supplier_service/rpc.md#the-gudang-filter--supplierlists-warehouse_id)) |

Measured (`supplier_ids_by_figure_perf_test.go`, SupplierGoods' background — 200 000 batches, 1 000 000 `order` rows,
3 001 suppliers, folded as 00042's backfill does): Terjual's set ≈ 0.27–0.30 s from the fold (one pass over its `order`
rows, no join) 🟡 — it was 0.48–0.50 s from the ledger on the same seed (0.6–0.9 s on 2026-11-07); Siap's ≈ 50 ms. Since
#132 from the running sold totals: **7.6–8.9 ms** against the fold's 256–366 ms on the #116 probe's seed (1.13 M `order`
rows, 37 002 totals rows; `TestPerf_SoldTotals_Reads`, 3 processes) —
[SupplierIDsByFigure.md](../../../audits/services/inventory_service/performances/SupplierIDsByFigure.md).

## Discover's card figures — `DiscoverStockByIds` (built 2026-11-14)

Every Discover card's **ready** and **on its way** stock ([a-discover-card-shows-its-stock](../../technical/frontend/products_decision.md#a-discover-card-shows-its-stock)),
the **cross price** range ([discover-shows-the-cross-price](../../technical/frontend/products_decision.md#discover-shows-the-cross-price))
and the ready stock of EVERY warehouse its lock badge reads
([a-discover-card-says-locked-as-the-title-does](../../technical/frontend/products_decision.md#a-discover-card-says-locked-as-the-title-does)),
for products of ANY team — one call for the page's ids. `inventory_v1/discover_stock_by_ids.go`; the screen asks it inside
`useDiscoverProducts` (`features/products/queries.ts`) beside the grid's `ProductDiscover`, so a card never draws its
figures a beat after its name. The caller's own cost (Harga modal) still comes from `OwnerStockByIds`.

| | |
| --- | --- |
| who | Root, Administrator, selling Owner, Admin, CS (ProductDiscover's policy); the admin team's monitor and an agent (`NO_SIDE_EFFECTS`). No warehouse role |
| scope | `team_id` (`use_scope`) authorizes only — the figures are every team's |
| ask | `product_ids` 1–200 (unique), `warehouse_id` — 0 = every warehouse ([discovers-warehouse-keeps-ready-stock-there](../../technical/frontend/products_decision.md#discovers-warehouse-keeps-ready-stock-there): the page sends its Gudang pick since 2026-11-14, so the cards read the warehouse the grid was narrowed to; the discover DETAIL asks once with 0 and once per warehouse — `useDiscoverStockByWarehouse` — for another team's on-its-way and cross price) |
| ready · cross | the OWNER's batches still holding units (`stock_count > 0`) in the lens — an emptied batch is neither stock nor priced; owner and markup from product_service (`ProductReader.Facts`, one ProductByIds) |
| total ready | the same batches in EVERY warehouse, whatever `warehouse_id` says — the lock badge's figure, so a card and the product page never disagree |
| on its way | the owner's restock lines not accepted yet (`ongoing`, `arrived`), to the lens's warehouse — OwnerStockByIds' rule |
| cross price | each batch's unit cost × (1 + `cross_markup_bps` ÷ 10 000) — the take's own formula ([inventory-computes-the-markup](../../business/order/context_decision.md#inventory-computes-the-markup)), exact; MIN–MAX of those |
| **never the cost** | the response has no cost field — the cost spread is read only to price it, here; another team's unit cost is not readable across teams. Pinned by `TestDiscoverStockByIds_NeverSendsAnotherTeamsCost` (no double field but the cross pair, and no value equal to a cost paid) |
| answer | one row per id asked, in the order asked, zeros (`cross_known` false) for a product with nothing — or one that exists nowhere |

```mermaid
sequenceDiagram
    participant S as Discover page — a selling team
    participant I as DiscoverStockByIds — inventory
    participant P as product_service (in-process)
    participant DB as Postgres
    S->>I: team 12, the page's product ids, warehouse 0
    I->>I: policy — selling roles, scope team 12 (authorizes only)
    I->>P: Facts — owner and markup per id (one ProductByIds)
    I->>DB: owners' live batches, grouped once — ready in the lens, ready everywhere, cost MIN and MAX
    I->>DB: owners' restock lines not accepted — units on their way
    I->>I: cost into cross price — cost plus cost times markup
    I-->>S: per id — ready, on its way, total ready, cross range — never a cost
```

**Performance** (`cmd/app_development/discover_cards_perf_test.go`, `-tags perfaudit`, real wiring; 30 000 products over
20 teams, 100 000 batches (≈ 60 000 live) over 5 warehouses, 20 000 restock lines (2 000 on their way); warm, median of 5):
20 stocked cards 4.4 ms (facts 0.6 · shelves 0.8 · on its way 2.9), 50 cards 4.5 ms, 20 cards in one warehouse 3.7 ms —
the shelves read is an index scan of `batches_owner_product_idx` per (owner, product) pair (0.1 ms executed). The on-its-way
read seq-scans `restock_items` (no product index; 3.1 ms executed at 20 000 lines), so it grows with every restock line
ever written — fine at this volume; a pure `restock_items (product_id)` index is the fix if it ever measures slow. Not
heavy; no audit file (audits/README.md).

### Discover's shelf filters — `ShelvedProducts` / `ProductsReadyAbove` (plain functions, built 2026-11-14)

Not RPCs: the two reads product_service's `ProductDiscover` asks through the composition root's seam
(`cmd/app_development/product_stock_narrower.go` → `product_v1.StockNarrower`) for Discover's **Gudang**, **Stok siap** and
**Harga cross** ([product rpc.md](../product_service/rpc.md#discovers-gudang-stok-siap-harga-cross-and-kategori--narrowed-through-the-seams-built-2026-11-14)).
`inventory_v1/discover_shelf_narrowing.go`, over this service's own `batches` (HARD RULE 3).

| function | answers |
| --- | --- |
| `ShelvedProducts(ShelfAsk)` | every (owner, product) with READY units (`stock_count > 0`) in `WarehouseID` (0 = every warehouse), ONE grouped read, cut in the HAVING: ready units `>= ReadyMin` / `<= ReadyMax` (both included, nil = no edge), cost spread `MIN(price_unit) <= CostAtMost` / `MAX(price_unit) >= CostAtLeast`. Returns owner, id and the cost spread — DiscoverStockByIds' own figures (`discoverShelves`), so a card never contradicts the filter that kept it. The spread crosses the in-process seam only: product_service prices it with the markup and never sends it |
| `ProductsReadyAbove(ceiling)` | every (owner, product) whose ready units over EVERY warehouse are above `ceiling` — the opposite set a Stok siap range from 0 drops (a range from 0 keeps products with no batch at all, which no read of the batches can list) |

## Another team's stock history — `DiscoverStockHistory` (built 2026-11-16)

The discover detail's **Riwayat Stok** on ANOTHER team's product — every team may read a product's stock history
([stock-history-is-everyones](../../technical/frontend/products_decision.md#stock-history-is-everyones)). The sibling of
`OwnerStockHistory` as `DiscoverStockByIds` is `OwnerStockByIds`'s: the same rows of the OWNER's batch ledger, the same
running balance, but only the units. `inventory_v1/discover_stock_history.go`; the screen asks it through
`DiscoverHistorySection` (`features/products/HistorySection.tsx`, `useDiscoverStockHistory`). The team's own product
keeps reading `OwnerStockHistory` on the same tab.

| | |
| --- | --- |
| who | Root, Administrator, selling Owner, Admin, CS (DiscoverStockByIds' policy); the admin team's monitor and an agent (`NO_SIDE_EFFECTS`). No warehouse role. Pinned by `TestDiscoverStockHistory_PolicyIsDiscovers` |
| scope | `team_id` (`use_scope`) authorizes only — the rows are the product's owner's whoever asks; the owner comes from product_service (`ProductReader.Facts`) |
| ask | `filter.product_id` (any team's), `filter.warehouse_id` (0 = every warehouse), `page` (required — paged like the owner's ledger, HARD RULE 9) |
| rows | `batch_logs ⋈ batches` of the owner's batches of that product, newest first; `balance` is the window `SUM(change) OVER (PARTITION BY warehouse ORDER BY id)` over the UNFILTERED ledger — the number `OwnerStockHistory` gives the same row |
| **only the units** | `DiscoverMovement` = id, product, warehouse, kind, delta, balance, time — no price before/after, value change, batch, reason, reference (order key / restock receipt), person or override flag: the discover detail never shows another team's cost ([the-supplier-tab-names-the-store](../../technical/frontend/products_decision.md#the-supplier-tab-names-the-store)) and its columns are Waktu · Transaksi · Gudang · Perubahan · Sesudahnya ([the-discover-history-names-no-batch](../../technical/frontend/products_decision.md#the-discover-history-names-no-batch)). Pinned on the contract by `TestDiscoverStockHistory_CarriesNoMoneyNorAnythingElseOfTheOwners` |
| no price correction | a `revaluation` row moved no unit and is only money, so it is left out — outside the window, so no balance changes. *(The build's default from the verdict's "what came in, what went out, and what was left".)* |
| kinds | the product pages' — a cancel `RETURN`, a broken or a found unit `ADJUST` (`productPageKindOf`), never the warehouse's `CANCEL` / `BROKEN` / `FOUND` (#143, [the warehouse's kinds](#a-products-history-names-each-rows-batch-and-every-kind-backlog-142-143)). Pinned by `TestDiscoverStockHistory_KeepsItsKinds` |
| unknown product | an empty page, as DiscoverStockByIds answers zeros |

```mermaid
sequenceDiagram
    participant S as Discover detail — a selling team
    participant I as DiscoverStockHistory — inventory
    participant P as product_service (in-process)
    participant DB as Postgres
    S->>I: team 12, product of team 13, warehouse lens, page
    I->>I: policy — selling roles, scope team 12 (authorizes only)
    I->>P: Facts — the product's owner (one ProductByIds)
    I->>DB: owner's batch_logs of the product, running balance per warehouse over the whole ledger
    I->>DB: count and page, price corrections left out, newest first
    I-->>S: id, warehouse, kind, change, balance, time — never a price, value, batch, reason or person
```

**Performance** (`inventory_v1/discover_stock_history_perf_test.go`, `-tags perfaudit`; the ledger background — 50 000
batches over 2 500 products in 20 warehouses — plus one product with 3 000 order takes and 20 price corrections; median of
5, one seed, beside `OwnerStockHistory`): page 1 15.5 ms (owner's 19.7), page 100 18.8 ms (22.7), the lens 16.6 ms (23.5);
under `force_generic_plan` 17.0 / 18.0 / 18.5 ms (24.6 / 27.7 / 27.1) — never slower than the owner's read it mirrors (it
drops the per-row `refExpr` lookups). It inherits the owner's read's one open finding — the product's batches found by a
seq scan of `batches` (≈ 4.5 ms at 50 000), [OwnerStockHistory.md](../../../audits/services/inventory_service/performances/OwnerStockHistory.md)
Finding 2. No index added; no new audit file.

## Who supplies a product — `ProductSupplierGoods` (built 2026-11-21)

**Pemasok**, the Per Gudang tab of the product's own page AND of its discover detail
([the-suppliers-are-a-tab-of-their-own](../../technical/frontend/products_decision.md#the-suppliers-are-a-tab-of-their-own),
[the-supplier-tab-names-the-store](../../technical/frontend/products_decision.md#the-supplier-tab-names-the-store),
[the-discover-detail-has-the-warehouse-zone](../../technical/frontend/products_decision.md#the-discover-detail-has-the-warehouse-zone)):
one row per supplier and the store it was bought at — Kiriman, Unit, Kiriman terakhir and, to the OWNING team only, Modal
terakhir. `inventory_v1/product_supplier_goods.go`; the screen is `features/products/SuppliersSection` (`useProductSupplierGoods`),
names joined in the browser from supplier_service's `SupplierByIds` / `SupplierChannelByIds` and team_service's `TeamByIds`.

| | |
| --- | --- |
| who | Root, Administrator, selling Owner, Admin, CS (`DiscoverStockHistory`'s policy); the admin team's monitor and an agent (`NO_SIDE_EFFECTS`). No warehouse role — a warehouse has no product page. Pinned by `TestProductSupplierGoods_TheSellingSideReads` |
| scope | `team_id` (`use_scope`) authorizes only — the rows are the product's owner's whoever asks ([another-team-sees-everything-of-a-supplier](../../business/supplier/context_decision.md#another-team-sees-everything-of-a-supplier)); the owner comes from product_service (`ProductReader.Facts`) |
| ask | `filter.product_id` (any team's), `filter.warehouse_id` — the page's picker ([the-warehouse-picker-splits-the-page](../../technical/frontend/products_decision.md#the-warehouse-picker-splits-the-page)), 0 = every warehouse — and `page` (required: a product's (supplier, store) pairs grow, HARD RULE 9; the tab hides its pager while page 1 holds them) |
| a delivery | a batch of the owner's a RESTOCK minted (`inventory_transactions.tx_type = 'restock'`), naming a supplier. A transfer-in or a return copies the supplier onto the batch it mints and is NOT a delivery (`TestSupplierGoods_ATransferIsNotARestock`'s rule); a cancelled restock never minted a batch ([a-restock-is-cancelled-only-while-ongoing](../../business/inventory/restock_decision.md#a-restock-is-cancelled-only-while-ongoing)). A line that arrived with no good unit and was corrected up later has its batch minted by the correction's `adjustment` transaction — still its restock's one delivery, dated at the accept |
| Kiriman | the distinct restock transactions among them |
| Unit | their good units — each batch's `init_stock_count` ([each-figure-is-read-at-the-accept](../../business/supplier/context_decision.md#each-figure-is-read-at-the-accept)) — plus every received-count correction since (`restock_count_corrections.units_out`, signed; [a-received-count-correction-counts-on-its-own-day](../../business/inventory/adjustment_decision.md#a-received-count-correction-counts-on-its-own-day)): accepted 20, corrected to 18, reads 18 |
| Kiriman terakhir | the newest delivery's accept |
| Modal terakhir | ⚠ the scoping's reading: the newest delivery's **batch unit cost as the batch holds it now** (`price_unit`, the page's own *Modal* — Harga Modal's layers — after any Koreksi Harga), never the supplier's line price. Proto3 `optional`: SET only when `team_id` is the product's owner; another team's answer has no such field at all — proven on the JSON and the binary wire by `TestProductSupplierGoods_AnotherTeamGetsNoCost` |
| store 0 | lines that named the supplier and no store ([a-line-with-no-store-links-under-the-supplier](../../business/supplier/context_decision.md#a-line-with-no-store-links-under-the-supplier)) — the Toko pemasok cell reads —; a line naming no supplier is no row |
| order | the newest delivery first, then supplier and store ids; each row keyed by its 1-based position (a pair has no id of its own) |
| unknown product | an empty page |

```mermaid
sequenceDiagram
    participant S as Product page or discover detail
    participant I as ProductSupplierGoods — inventory
    participant P as product_service (in-process)
    participant DB as Postgres
    participant N as supplier_service and team_service
    S->>I: team, product, warehouse lens, page
    I->>I: policy — selling roles, scope the team (authorizes only)
    I->>P: Facts — the product's owner
    I->>DB: ONE statement — the owner's batches of the product once, restock-minted ones grouped per supplier and store, corrections added, newest first, the page and its total
    I-->>S: supplier, store, deliveries, units, last delivery — and the last cost only when the team is the owner
    S->>N: SupplierByIds, SupplierChannelByIds, TeamByIds — the names, deleted ones badged
```

**Performance** (`inventory_v1/product_supplier_goods_perf_test.go`, `-tags perfaudit`; the ledger background plus 250 000
restocked batches of other products — 303 600 batches — and ONE product bought 3 000 times from 40 suppliers × 3 stores in
20 warehouses, 600 transfer-ins of it and 100 corrections; median of 5, one seed, custom and generic plan): the lens
1.3–2.2 ms (`batches_last_price_idx`); every warehouse 9.7–10.9 ms with `00062` (`batches_owner_product_all_idx ON batches
(team_id, product_id)`, a pure index — [a-pure-index-is-added-without-asking](../../technical/architecture/context_decision.md#a-pure-index-is-added-without-asking)),
12.7–15.1 ms without it on the same seed, where the batch read was a parallel seq scan of 38 ms or a non-leading scan of
`batches_last_price_idx` of 1.6 ms, by plan → 0.08 ms. The rest of the 10 ms is the 3 600 batches' transaction-type
probes and the aggregate — an ordinary product reads in about a millisecond. The order take is unchanged by the index
(`TestPerf_OrderTakeLatency_Committed`: 1 line 8.2 → 7.9 ms median, 20 lines 15.4 → 14.5). It also closes
[OwnerStockHistory.md](../../../audits/services/inventory_service/performances/OwnerStockHistory.md) Finding 2 for the two
history reads. No new audit file (fast).

## Keluar Masuk Harian — `ProductDailyMoves` (built 2026-11-21)

**Keluar Masuk Harian**, the Per Gudang tab of the product's own page AND of its discover detail
([the-warehouse-zone-is-tabs](../../technical/frontend/products_decision.md#the-warehouse-zone-is-tabs) — *"the last
fourteen days: date, in, out, on hand"*,
[the-discover-detail-has-the-warehouse-zone](../../technical/frontend/products_decision.md#the-discover-detail-has-the-warehouse-zone)):
the last fourteen Jakarta days, today first — each day's Masuk, Keluar, Sisa and each change type's net units.
`inventory_v1/product_daily_moves.go`; the screen is `features/products/DailySection` (`useProductDailyMoves`), shared by
both pages.

| | |
| --- | --- |
| who | `DiscoverStockHistory`'s and `ProductSupplierGoods`' policy — Root, Administrator, selling Owner, Admin, CS; the admin team's monitor and an agent (`NO_SIDE_EFFECTS`). No warehouse role. Pinned by `TestProductDailyMoves_TheSellingSideReads` |
| scope | `team_id` (`use_scope`) authorizes only — the days are the product's OWNER's whoever asks ([stock-history-is-everyones](../../technical/frontend/products_decision.md#stock-history-is-everyones)); the owner comes from product_service (`ProductReader.Facts`). **Units only, for every caller**: the answer has no value or price field at all (`TestProductDailyMoves_AnotherTeamReadsTheSameUnitsAndNoValue`) |
| ask | `filter.product_id` (any team's), `filter.warehouse_id` — the page's picker ([the-warehouse-picker-splits-the-page](../../technical/frontend/products_decision.md#the-warehouse-picker-splits-the-page)), 0 = every warehouse; no page (always fourteen rows) |
| the source | the daily fold `inventory_stock_daily_changes` (per Jakarta day, warehouse, owner, product, supplier, change type — written in each stock change's own transaction), NEVER the ledger: a hot product's thousands of order rows are not read |
| kinds | each change type's NET units on the day (`StockChangeType`: order, restock, return, transfer in/out, sample, broken, lost, found, adjustment, restock and transfer corrections). A take and its cancel on one day net in one row; a cancel on a later day lands on ITS day, positive (`TestProductDailyMoves_ACancelOnALaterDayLandsOnItsDay`). A price correction moves no unit and is never a kind |
| Masuk / Keluar | ⚠ awaiting the owner (#114 Q2) — which movements are Masuk and which Keluar. Built as **option A**: every kind's net goes to Masuk when positive and to Keluar when negative, so *Sisa kemarin + Masuk − Keluar = Sisa* on every day. The mapping is ONE func (`dailySide`); option B (sales and purchases only — the balance then not adding up) is the one line `var dailyCounted = []string{"restock", "order"}`. Pictures A/B/C: Storybook `Pages/Products/ProductDetail/DailyQ2` |
| Sisa | on hand at the end of the day, READ BACKWARDS FROM TODAY as Ready stock reads its position (`inventory_metric_ready.go`): Σ the product's batches now (`stock_count`) − Σ its changes after that day. Today's Sisa is the page's Siap; a day is a Jakarta day (`TestProductDailyMoves_SisaIsTodaysStockAndTheDayIsJakartas`: 23:30 WIB stays on its day) |
| one snapshot | ONE statement — today's batches and the fold rows from the first day on, `UNION ALL` — so a stock change landing between two reads cannot leave Sisa off by its units |
| unknown product | fourteen empty days |

✅ *(2026-11-21)* **Q2 settled — option A, as built**: owner *"A"* ([masuk-and-keluar-are-every-movement-by-its-direction](../../technical/frontend/products_decision.md#masuk-and-keluar-are-every-movement-by-its-direction)). The ⚠ above no longer holds.

```mermaid
sequenceDiagram
    participant S as Product page or discover detail
    participant I as ProductDailyMoves — inventory
    participant P as product_service (in-process)
    participant DB as Postgres
    S->>I: team, product, warehouse lens
    I->>I: policy — selling roles, scope the team (authorizes only)
    I->>P: Facts — the product's owner
    I->>DB: ONE statement — the owner's batches of the product now, and its fold rows from 13 days ago, net per day and change type
    I->>I: Masuk and Keluar per day (dailySide — Q2 held, option A), Sisa walked back from today's stock
    I-->>S: fourteen days, today first — day, Masuk, Keluar, Sisa, kinds — units only
```

**Performance** (`inventory_v1/product_daily_moves_perf_test.go`, `-tags perfaudit`; the inventory metrics' busy year —
1 467 200 fold rows, 20 warehouses × 30 sellers × 10 000 products — plus ONE hot product of seller 100 with every change
type in all 20 warehouses on each of the last 30 days (7 200 fold rows) and 1 000 batches; median of 5, custom and generic
plan): the hot product over every warehouse 4.7 / 5.0 ms, in one warehouse 3.0 / 3.2 ms, an ordinary product 2.0–2.2 ms —
within the scoping's ≤ 5 ms bar (`MetricData.md`'s precedent). The batches come from `batches_owner_product_idx` /
`batches_take_idx`; the fold from a bitmap scan of `inventory_stock_daily_changes_team_day_idx` (the seller's 14 days, the
product filtered in the heap). No index added — a third fold index would sit on every stock change's write path. No new
audit file (fast).

## Broken, lost, and found — the warehouse reimburses the owner (business_level §Warehouse 5)

A `DAMAGED` / `LOST` adjust already wrote the units off the shelf and their frozen cost to expense.
That answered *"what did our losses cost us"* and left the other question unanswered: the goods
belonged to a **selling team**, and until now they were simply gone.

> ✅ *(2026-11-02)* **A damaged or lost report is the register's second door**
> ([an-adjustment-writes-the-same-problem-row](../../business/inventory/opname_decision.md#an-adjustment-writes-the-same-problem-row)):
> `inventory_mutations.PostShelfProblem` writes a `problem` transaction of the batch's owner — its batch and rack rows
> say `broken` or `lost` — and one `warehouse_stock_problems` row for the named batch, at its price, on the reported
> rack; lost is claimable, broken never. No session lists it. *(2026-11-03)* `FOUND` is no longer an adjust: it is a
> found request that waits for a second person and, approved, claims the oldest open loss — § Found stock waiting for
> approval. The money below is as it was.

```mermaid
sequenceDiagram
    participant W as Warehouse staff
    participant I as StockAdjust
    participant S as liability_service
    participant E as expense_service

    W->>I: StockAdjust{DAMAGED, batch, qty}
    Note over I: one transaction
    I->>I: a problem of the batch's owner - units off the batch, then off the rack, and its register row
    I->>I: the value the batch gave up, and its owner - batches.team_id
    I->>S: PostStockDamage — the WAREHOUSE owes the OWNER
    Note over I: commit
    I->>E: PostStockLoss — the warehouse's own P&L, best-effort

    opt the goods turn up
        W->>I: FoundRequestCreate, then another person's FoundRequestApprove
        I->>S: PostStockDamage found — the claim gives it back
        Note over S: the reimbursement is given back —<br/>both entries stay in the history
    end
```

### ⚠ The direction is the whole point

Every other posting from this service has the **selling team owing the warehouse**. This one is
reversed: the warehouse holds the goods, the selling team owns them (§Warehouse 4), so losing them is
a **debt**, not a discount. Getting it backwards would bill the team whose stock was destroyed.

### Two records of one event, and both are wanted

| | answers |
| --- | --- |
| `EXPENSE_KIND_STOCK_WRITE_OFF` | *what did our losses cost us* — the warehouse's own P&L |
| `LIABILITY_SOURCE_TYPE_STOCK_DAMAGE` | *who do we now have to pay* |

Neither replaces the other. Dropping either loses a real question's answer.

### The debt commits with the stock; the expense does not

The liability posting joins the adjust's **transaction**; the expense posting stays best-effort
after it. Same distinction `LiabilityPoster` already draws: an expense is a *derived* record and a
dropped one is a gap a report can find, while an obligation that fails to commit leaves the owning
team's goods gone with nothing recorded — the situation the ledger exists to prevent.

### What is NOT charged here

| | |
| --- | --- |
| **`FOUND`** | not an adjust any more — an approved found request's claims post `found` against the found transaction, never by deleting the entry that charged it (§ Found stock waiting for approval) |
| **`RECOUNT`** | books nothing, as before the cut-over — the open contradiction with `StockOpname` is [adjustment Q2](../../business/inventory/adjustment_clarify.md#question) |
| **the warehouse's own goods** | a team cannot owe itself |
| **damage at RECEIVING, and on returned orders** | **§Warehouse 6** — neither enters the warehouse's custody, and neither travels this RPC |

### Idempotency

`source_id` is the **adjustment transaction**. Every adjust writes exactly one, so a retried adjust is refused by the
ledger's unique index, and a damage and its later find can never collide.

### A count's shortfall reimburses too (owner, 2026-08-20)

A count is the warehouse checking its own custody, and §Warehouse 7 makes that its job. What a finalize finds broken or
lost is stock lost in the warehouse exactly as one filed as a `LOST` adjust is — so it posts the same `STOCK_DAMAGE`
obligation, keyed on the team's `problem` transaction (broken and lost are two entries of it, by their source types),
and a claim gives back the money of the loss it claims, keyed on the team's `found` transaction. (It was the one-rack
`StockOpname`'s rule until that was retired; § Stock count sessions.)

Before this, the same physical loss reimbursed the owner or did not **depending on which RPC noticed
it**, which is the worst kind of inconsistency: invisible, and only in the accounts.

| | |
| --- | --- |
| **one debt per owner** | keyed on that owner's `problem` transaction — one per owning team per count — so `source_id` means the same thing it means for an adjust and a re-run is refused by the ledger rather than charging twice |
| **a surplus claims first** | the count's surplus claims the oldest open loss back, and that claim reverses the loss's money (`found`); what is left is minted at the team's newest price here and moves no money |
| **the warehouse's own goods** | a team cannot owe itself |

The obligation joins the count's **transaction**; the expense stays best-effort after it — the same
split the single-adjust path draws, and for the same reason.

**`StockAdjust` with reason `RECOUNT` now does both** ([a-recount-shortfall-is-written-off-and-owed](../../business/inventory/adjustment_decision.md#a-recount-shortfall-is-written-off-and-owed),
2026-11-02): a shortfall's units leave the owner's batches oldest first, the warehouse owes the owner their value as
*lost* inside the transaction — keyed on the owner's adjustment transaction, none for the warehouse's own goods — and
one stock-loss expense follows the commit, under the recount's note. A surplus or an exact count moves no money. The
same loss now costs the same whichever screen records it.

**And it writes the count's register rows** (backlog #226): the shortfall writes one `lost` `warehouse_stock_problems`
row per batch it took — that batch's price, `problem_stock_count` = `claimable_stock_count` = the units taken, the
counted rack, the recount's note, the recount's own `adjustment` transaction — through the same builder a count's
finalize uses (`inventory_mutations.takenProblems`,
[a-shortage-writes-a-row-per-batch](../../business/inventory/opname_decision.md#a-shortage-writes-a-row-per-batch)), and
folds them into Lost stock in the transaction (`foldLost`). A later found claims them back as it claims a count's; the
debt and the expense are posted once, as above — nothing reads the rows to post money again. An exact count or a
surplus writes none.

## RestockRequestAccept — announces the accept

After the accept COMMITS, `RestockRequestAccept` publishes `RestockAccepted` — the restock, its two teams, its
supplier, the accept's Jakarta day and instant, and per line the ordered count, the total, the good units, the broken,
the missing and the line's supplier
([restock-accepted-carries-every-line](../../business/inventory/restock_decision.md#restock-accepted-carries-every-line)).
supplier_service folds it into a supplier's figures ([its doc](../supplier_service/rpc.md#the-figures--a-fold-of-restock-accepted)).
A received-count correction publishes `RestockReceivedCountCorrected` the same way, its lines signed, on its own day
([Koreksi Jumlah Terima](#koreksi-jumlah-terima--restockreceivedcountcorrect--warehousetransferreceivedcountcorrect-backend-built-2026-11-13)).
The restock's money events — *Restock Created*, *Updated* and *Cancelled* — are below.

## The restock's money events — for the account that paid

The selling team's account paid for the goods and the shipping when it raised the restock; three events tell whoever
posts that payment what happened to it
([a-created-restock-tells-the-financial-account](../../business/inventory/restock_decision.md#a-created-restock-tells-the-financial-account),
[an-edit-sends-the-difference](../../business/inventory/restock_decision.md#an-edit-sends-the-difference),
[an-edit-may-move-the-payment-to-another-account](../../business/inventory/restock_decision.md#an-edit-may-move-the-payment-to-another-account)).
Inventory announces and does not know who listens. ⚠ **No listener is built yet** — financial_account_service's
subscription is its own to add; until then the topics fill and nothing posts.

```mermaid
sequenceDiagram
  participant T as selling team
  participant INV as inventory_service
  participant PS as Pub/Sub
  T->>INV: RestockRequestCreate — account 7, goods 250.000, shipping 20.000
  INV->>INV: one transaction, COMMIT
  INV->>PS: RestockCreated — account 7, amount 270.000, restock-created N
  T->>INV: RestockRequestUpdate — 12 instead of 10
  INV->>INV: one transaction, COMMIT
  INV->>PS: RestockUpdated — account 7 to 7, 270.000 to 290.000, restock-updated N and the edit's trail row
  T->>INV: RestockRequestCancel — money returned
  INV->>INV: one transaction, COMMIT
  INV->>PS: RestockCancelled — account 7, 290.000, money returned, restock-cancelled N
  Note over INV,PS: a failed publish is logged with its event_id, never fails the request
```

| | |
| --- | --- |
| the amount | goods plus shipping — never the courier's charge, which the warehouse paid ([the-couriers-charge-stays-out-of-total](../../business/inventory/restock_decision.md#the-couriers-charge-stays-out-of-total)) |
| an edit | announced only when the amount or the paying account changed; a note or a tracking number moves no money |
| event ids | derived — `restock-created:N`, `restock-cancelled:N`, and `restock-updated:N:<trail row>` per edit — so a republish dedups |
| after, never inside | an event for a write that rolled back would move money that never moved |
| topics | read from the proto by `san pubsub ensure` — nothing to add |

```mermaid
sequenceDiagram
  participant W as warehouse member
  participant INV as inventory_service
  participant PS as Pub/Sub — restock-accepted
  W->>INV: RestockRequestAccept — the count, the placements, the courier's charge
  INV->>INV: one transaction — stock, batches, problem rows, the trail, the courier's debt
  INV-->>INV: COMMIT
  INV->>PS: RestockAccepted — event_id restock-accepted N
  Note over INV,PS: a failed publish is logged with its event_id, never fails the accept
  INV-->>W: the restock, accepted
```

| | |
| --- | --- |
| after, never inside | an event for an accept that rolled back would fold goods that never arrived |
| a failed publish | logged; the supplier's figures are short that restock until a replay or an adjustment — never wrong the other way (no-outbox-the-publish-is-trusted) |
| `RestockAcceptedEvent` | the pure builder, exported — `san supplier backfill-figures` and `san supplier backfill-links` build the very same event for a restock accepted before it existed |
| each line's supplier and store | `supplier_id` / `supplier_channel_id` per line; the restock-level `supplier_id` is the one EVERY line names, 0 otherwise (`commonLineSupplier`). Since 2026-11-14 supplier_service folds each line under its own supplier and links its product to its store — the restock-level id must stay 0 whenever a line names none (supplier_service reads a 0 line beside a non-zero restock id as an event from before lines carried theirs) |
| `RestockCountCorrectionDays` | plain function over `*gorm.DB` — the Jakarta days each restock's received count was corrected on; `san supplier backfill-links` re-folds those days for a restock mixing suppliers |

## The override stamp on the reads — the "by Root team" badge (built 2026-11-11)

[an-override-shows-a-platform-badge](../../business/user/context_decision.md#an-override-shows-a-platform-badge), accepted as
[the-override-badge-is-accepted-as-by-root-team](../../business/user/context_decision.md#the-override-badge-is-accepted-as-by-root-team):
every read a screen names a person from now carries the record's own `is_override` (stamped at the write by
`san_auth.IsOverride`, [an-override-is-stamped-in-every-service](../../business/user/context_decision.md#an-override-is-stamped-in-every-service)),
and the screen draws the shared `ActorName` / `RootTeamBadge` beside the person. Never sent by a caller; a row from
before the column reads false.

| read | field | read from | performance |
| --- | --- | --- | --- |
| `StockHistory`, `RackHistory` (and `StockAdjust`) | `StockMovement.is_override` (13) | `inventory_transactions.is_override` of the log row's `transaction_id` — a correlated primary-key probe in the select list, beside `refExpr`'s two | one PK probe per row the query walks: 300k placement logs / 100k transactions, a 50-row page 0.039 → 0.110 ms at offset 0, 0.84 → 6.05 ms at offset 5 000 (the probe runs for the skipped rows too, as `refExpr` already does) — under every audit threshold |
| `OwnerStockHistory` | `OwnerMovement.is_override` (13) | the same probe by `movement_id`, applied OUTSIDE the running-balance window on the page only (`SELECT p.*, … FROM (… LIMIT ? OFFSET ?) p`) | ≤ one PK probe per returned row |
| `RestockRequestDetail` (and the restock writes) | `RestockLog.is_override` (7) | `restock_logs.is_override`, the preloaded trail row | nil |
| `WarehouseTransferDetail` (and the transfer writes) | `WarehouseTransferLog.is_override` (7) | `warehouse_transfer_logs.is_override`, the preloaded trail row | nil |
| `RestockRequestList` | `RestockRequest.created_by_is_override` (40) — the lists' created-by cell; `arrived_by_is_override` (41) — the warehouse list's *Arrived* by-line; `accepted_by_is_override` (42) — the selling list's *Accepted* by-line (2026-11-12) | each step's own trail row's `restock_logs.is_override` (the restock row carries no flag): created = the trail's FIRST row (the create's); arrived = the row that moved it to arrived, or — counted straight from ongoing, when the accept also stamps `arrived_by` — the accept's; accepted = the row that moved it to accepted; an edit (status kept, `from = to`) is no step. ONE batched lookup per page: `SELECT restock_id, (array_agg(is_override ORDER BY created_at, id))[1], COALESCE(bool_or(…) FILTER (WHERE to_status = 'arrived' AND from_status <> to_status), bool_or(…) FILTER (… 'accepted' …), false), … WHERE restock_id IN (page ids) GROUP BY restock_id` | 3 → 4 statements whatever the page; GroupAggregate over an index scan on `restock_logs_restock_idx`. `TestPerf_RestockRequestList` (50 000 restocks, 200 000 trail rows, a Root step on 1 in 50 / 70 / 90): the per-step lookup executes in 0.08 ms for 20 rows, 0.52 ms for 200 (the created-only `DISTINCT ON` it replaced, EXPLAINed over the same pages as the control: 0.04 / 0.31 ms); the RPC's median wall 3.3 ms (20), 5.6 ms (200), 4.9 ms (page 100 of 20), 3.8 ms (a warehouse's page) — under every audit threshold, no audit file |
| `WarehouseTransferList` | `WarehouseTransfer.created_by_is_override` (33) — the list's created-by cell (2026-11-12) | the trail's FIRST row's `warehouse_transfer_logs.is_override` (the create's): ONE batched lookup per page, `DISTINCT ON (transfer_id) … ORDER BY transfer_id, id` | one statement more whatever the page (5 in the probe, whose transfers have no legs to read racks for); index scan on `warehouse_transfer_logs_transfer_idx`. `TestPerf_WarehouseTransferList` (20 000 transfers, 100 000 trail rows): 0.06 ms for 20 rows, 0.35 ms for 200; the RPC's median wall 3.1 ms (20), 5.0 ms (200), 3.6 ms (page 100 of 20), 4.0 ms (a warehouse's page) — no audit file |

A row with no actor (a take's release rows under the take's transaction) still reads its transaction's flag, but the screen draws no name and so no badge for actor 0.
