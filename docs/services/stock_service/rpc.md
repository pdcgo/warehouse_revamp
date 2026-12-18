# stock_service — RPC flows

stock_service is Thoni's stock design ([context.md](../../business/stock_thoni/context.md)): racks, restocks from
raised to placed, and moves between racks. The flows below are [restock_flow.md](../../business/stock_thoni/restock_flow.md)
and [rack_flow.md](../../business/stock_thoni/rack_flow.md) as built. Who may call
each RPC is its proto `request_policy`; a handler checks only that the restock belongs to the request's scope.

⚠ **No event is published yet.** The `publish_created`, `publish_cancelled` and `publish_billed` columns exist and stay
`false`; the *kirim kabar* step and its retry job are not built.

## Raising a restock — `RestockCreate`

```mermaid
sequenceDiagram
    autonumber
    participant C as the selling team's CS or admin
    participant S as RestockCreate
    participant T as team_service
    participant P as product_service
    participant SU as supplier_service
    participant F as financial_account_service
    participant DB as stock tables

    C->>S: team_id, warehouse_id, receipt, receipt photo, payment, shipping fee, lines with their stores
    S->>T: TeamByIds - is warehouse_id a warehouse
    S->>P: ProductByIds - who owns each product
    S->>SU: SupplierChannelByIds - which supplier owns each store named
    S->>F: FinancialAccountByIds - is payment_id an active account of the team
    alt a product is not this team's, a store is not its line's supplier's, or the destination is no warehouse
        S-->>C: InvalidArgument
    else the account may not pay a restock
        S-->>C: FailedPrecondition
    else every check passes
        S->>DB: BEGIN, then pg_advisory_xact_lock on resi plus the lower-cased receipt
        S->>DB: is the receipt held by a transaction whose last status is not cancelled
        alt held
            S-->>C: AlreadyExists - rollback releases the lock
        else free
            S->>DB: insert the transaction with its receipt photo, its lines with their stores, an ongoing log by the caller
            S->>DB: one statement per SKU in sku_id order - stock_ongoing plus count
            S->>DB: COMMIT
            S-->>C: tx_id
        end
    end
```

## Marking it arrived — `RestockArrive`

```mermaid
sequenceDiagram
    autonumber
    participant W as warehouse staff
    participant S as RestockArrive
    participant DB as stock tables

    W->>S: warehouse_id, tx_id, optional extra courier fee and slip
    S->>DB: BEGIN, then pg_advisory_xact_lock on the tx id, read it and its last status
    alt not a restock
        S-->>W: NotFound
    else going to another warehouse
        S-->>W: PermissionDenied
    else last status is not ongoing
        S-->>W: FailedPrecondition
    else ongoing
        S->>DB: an arrived log by the caller
        S->>DB: the extra fee and its slip, only when the fee is above 0
        S->>DB: COMMIT - no statement moves
        S-->>W: ok
    end
```

## Putting it away — `RestockPlace`

```mermaid
sequenceDiagram
    autonumber
    participant W as warehouse staff
    participant S as RestockPlace
    participant DB as stock tables

    W->>S: warehouse_id, tx_id, placements - good on a rack, broken on a rack, or lost
    S->>DB: BEGIN, lock the tx id, read it and its last status
    alt another warehouse
        S-->>W: PermissionDenied
    else last status is not arrived
        S-->>W: FailedPrecondition
    else arrived
        S->>DB: the restock's lines
        S->>S: every item_id is a line, and per line good plus broken plus lost equals its count exactly
        S->>DB: every rack exists and is this warehouse's
        alt any check fails
            S-->>W: InvalidArgument - nothing written
        else all hold
            S->>S: unit price = line total / line count, shipping and extra = fee / all units, each floored
            S->>DB: one slot row per placement, in its table, with the frozen unit costs
            S->>DB: an approved log by the caller
            S->>DB: one statement per SKU in sku_id order - ongoing off, ready, broken and lost on
            S->>DB: COMMIT
            S-->>W: ok
        end
    end
```

## Cancelling it — `RestockCancel`

```mermaid
sequenceDiagram
    autonumber
    participant C as the selling team's CS or admin
    participant S as RestockCancel
    participant DB as stock tables

    C->>S: team_id, tx_id
    S->>DB: BEGIN, lock the tx id, read it and its last status
    alt another team's restock
        S-->>C: PermissionDenied
    else last status is not ongoing
        S-->>C: FailedPrecondition - arrived, approved and cancelled are refused
    else ongoing
        S->>DB: a cancelled log by the caller
        S->>DB: one statement per SKU in sku_id order - stock_ongoing minus count
        S->>DB: COMMIT - the receipt is free again
        S-->>C: ok
    end
```

## Moving between racks — `RackMove`

```mermaid
sequenceDiagram
    autonumber
    participant W as any member of the warehouse
    participant S as RackMove
    participant DB as stock tables
    participant P as product_service

    W->>S: warehouse_id, from rack, to rack, per SKU how many good and how many broken
    S->>S: a SKU named twice is summed into one ask
    S->>DB: BEGIN, both racks exist and are this warehouse's
    alt a rack is missing or another warehouse's
        S-->>W: InvalidArgument
    else both are
        S->>DB: lock the SKUs' statements FOR UPDATE in sku_id order
        S->>DB: insert the move
        S->>DB: good units, one statement for all SKUs - oldest slots give, new slots receive, one line per source slot
        S->>DB: broken units, the same
        alt a SKU has fewer units on the rack than asked
            S->>DB: ROLLBACK - nothing moved
            S->>P: SearchAmong - the product's name
            S-->>W: FailedPrecondition - name, and how many are left
        else all moved in full
            S->>DB: COMMIT - no statement changes
            S-->>W: move_id
        end
    end
```

- **The statements are locked though none changes**: every step that writes a SKU's slots goes through that row, so two moves
  of one SKU queue and the second reads what the first left. An order's take will lock the same rows.
- **A new slot copies everything but the rack and the count** — `created_at` too, so the FIFO order and the unit costs stand.

## Broken, lost, found — `StockAdjust`

```mermaid
sequenceDiagram
    autonumber
    participant W as the warehouse's admin
    participant S as StockAdjust
    participant DB as stock tables
    participant P as product_service

    W->>S: warehouse_id, one type, one rack, per SKU how many - and for broken goods the rack they are kept on
    S->>DB: BEGIN, every rack named exists and is this warehouse's
    alt a rack is missing or another warehouse's
        S-->>W: InvalidArgument
    else they are
        S->>DB: lock the SKUs' statements FOR UPDATE in sku_id order
        S->>DB: insert the adjustment
        alt broken or lost
            S->>DB: one statement for all SKUs - the rack's oldest good slots give, new broken or lost slots receive
        else found
            S->>DB: one statement for all SKUs - the oldest losses here close, the rest is priced by the newest good slot
        end
        alt a SKU has fewer good units than asked, or a found unit has no price
            S->>DB: ROLLBACK - nothing recorded
            S->>P: SearchAmong - the product's name
            S-->>W: FailedPrecondition - name and why, in Indonesian
        else all taken in
            S->>DB: the statements, in one statement - ready, broken, lost
            S->>DB: COMMIT
            S-->>W: adjustment_id
        end
    end
```

- **A found unit goes back to its place in the queue**: the new slot copies the loss's costs, and the `created_at` of the good
  slot it was lost from — or of the loss itself, when it never reached a rack.
- **Found lowers `stock_lost` only by what closed a loss.** Units no loss covers raise `stock_ready` alone.
- **There is no undo**: a record is never edited or deleted; a wrong one is corrected by the opposite record.

## Reading

- **`RestockList`** — the scope matches the restock's `team_id` OR `warehouse_id` (a team is one or the other), newest
  first (or oldest first, `sort_type` ASC), filtered by receipt or order number (a contains-match, served by a trigram
  index), by LAST status, by the selling team, the
  destination, the paying account, the raiser, the courier and a date window — on `created_at`, or (`date_type`) on when the restock ENTERED arrived, approved or cancelled, an `EXISTS` on its log — and by a SKU, supplier or store that
  ANY line carries (an `EXISTS` on the lines). A page is three reads (the rows with their last status, every line of the
  page, the date of each step), never one per restock.
- **`RestockProductSearch`** — the products on a line of the restocks the team may list (`sku_id`, distinct), handed to
  product_service's `SearchAmong` (a plain method, in-process — the id list never comes from a browser), which searches their
  names and codes and pages them by name: the product filter's options, so a warehouse finds what was sent to it.
- **`SkuList`** — what a warehouse holds (`SkuService`): the `sku_id`s of its `stock_sku_statements`, handed to
  product_service's `SearchAmong` (name or code, paged by name), then the four figures of the page's statements — ready,
  ongoing, broken, lost. A SKU at 0 stays. The "Produk (Thoni)" list.
- **`RestockCreatorList`** — the distinct `created_by` on the restocks the team may list, the latest raiser first: the
  "dibuat oleh" filter's people (a-who-filter-lists-the-people-on-its-rows). Ids only; the screen resolves names.
- **`RestockDetail`** — the same row, its lines (with the unit costs frozen by the placement, once approved), every step,
  and every placement with its rack's name — as it was PUT: no later rack move or adjustment changes it or lists a unit twice. A team with no part in the restock reads NotFound.
- **`RackStockList`** — one rack's contents, or the racks holding one SKU (one of the two is required): the slots' remaining
  units, good and broken apart, named by product_service and ordered by product, then rack. The Pindah Rak dialog's read.
  `q` searches a name or code there; `oldest_at` is the day the oldest of the units was put away.
- **`RackDetail`** — one rack and its figures, good and broken apart. Another warehouse's rack is NotFound, here and in the two below.
- **`RackArrivalList`** — the restocks whose units of one SKU still lie on the rack, the first put away on top, with what is
  left of each. A unit keeps its restock through a move, a break and a find, so the date is the put-away, not the move. No
  supplier and no price: they are the selling team's purchase.
- **`RackHistoryList`** — what changed the rack's units, newest first, one row per SKU per event, signed:

  ```mermaid
  flowchart LR
    P["slots and broken slots of the rack<br/>less those a move or an adjustment made<br/>plus what left them since"] --> U["all events"]
    M["stock_slot_moves from or to the rack"] --> U
    A["stock_adjustments on the rack"] --> U
    B["broken slots brought by an adjustment<br/>on another rack"] --> U
    U --> O["newest first, one page, named by product_service"]
  ```

  The rows add up to what the rack holds (a test pins it). ⚠ An order's take will lower a slot's `count` too: it must be
  added back to the put-away AND become an event of its own. Goods lost on the way in reached no rack and are on no history.
- **`RackList`** — a warehouse's racks with what each holds, good and broken together, SKUs summing to zero not counted;
  sorted by SKU count, units, created date or name, each ending on id, and a name typed exactly first.
