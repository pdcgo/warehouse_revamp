# Decisions — `inventory/restock.md`

What the owner settled, recorded before it is acted on. **Append-only** — a decision that is later reversed is renamed
and its references grepped (RULE 12), never quietly edited away. The open set is [restock_clarify.md](./restock_clarify.md).

| decision | says | from |
| --- | --- | --- |
| [a-line-names-the-channel-it-was-bought-from](#a-line-names-the-channel-it-was-bought-from) | each restock line names the supplier channel it was bought from, optionally — not one supplier per restock | your §Table Should We Have edit, 2026-10-06 — answers *restock-has-no-supplier*, against my *one `supplier_id` per restock* |
| [accept-is-one-transaction-then-an-event](#accept-is-one-transaction-then-an-event) | accept writes the problem rows, the batch with its price and the placements in ONE transaction; after commit it publishes *Restock Accepted*, heard by `supplier_service` | your §Restock Accepted Flow, 2026-10-06 — settles the shelf half of *two-drawings-of-receiving* |
| [any-warehouse-member-counts-what-arrived](#any-warehouse-member-counts-what-arrived) | any member of the warehouse team counts and accepts; per line they type what arrived and how many of those are broken — the short units are the difference | chat, 2026-10-07 — answers Q6a, as recommended |
| [a-product-appears-once-per-restock](#a-product-appears-once-per-restock) | one restock lists each product once, the store chosen per product | chat, 2026-10-07 — answers Q12, as recommended |
| [a-created-restock-tells-the-financial-account](#a-created-restock-tells-the-financial-account) | create writes the restock and its lines in one transaction; after commit, *Restock Created* goes to `financial_account_service` | your §Restock Created Flow, 2026-10-09 |
| [an-accepted-restock-cannot-be-cancelled](#an-accepted-restock-cannot-be-cancelled) | cancel locks the restock and is refused once it is accepted; after commit, *Restock Cancel* goes to `financial_account_service` — 🔄 narrowed by [a-restock-is-cancelled-only-while-ongoing](#a-restock-is-cancelled-only-while-ongoing) | your §Restock Created Flow, 2026-10-09 — answers Q5d in part, wider than my *from `ongoing` only* |
| [the-warehouse-signs-and-accepts-the-team-does-the-rest](#the-warehouse-signs-and-accepts-the-team-does-the-rest) | the warehouse sets `arrived` when it signs for the box, and `accepted`; the selling team creates, edits, cancels and sets `lost` | chat, 2026-10-09 — answers Q5a and who moves each status, as recommended |
| [a-restock-is-cancelled-only-while-ongoing](#a-restock-is-cancelled-only-while-ongoing) | a cancel is allowed from `ongoing` only; a second cancel is an error | chat, 2026-10-09 — answers Q5d, as recommended |
| [accept-locks-the-restock](#accept-locks-the-restock) | accept finds and locks the restock, and accepts only from `ongoing` or `arrived` | chat, 2026-10-09 — answers Q13, as recommended |
| [the-couriers-debt-is-written-in-the-accept](#the-couriers-debt-is-written-in-the-accept) | what the selling team owes for the courier's ask is written inside the accept's transaction, not sent on the event | chat, 2026-10-09 — answers Q10b, as recommended — 🔄 **reversed** by [balance-posts-the-couriers-debt-from-the-event](#balance-posts-the-couriers-debt-from-the-event) |
| [restock-accepted-carries-every-line](#restock-accepted-carries-every-line) | *Restock Accepted* carries the restock, both teams, the accept time and every line with its counts and price | chat, 2026-10-09 — answers Q10c, as recommended |
| [a-restock-names-its-paying-account](#a-restock-names-its-paying-account) | `restocks.paid_from_account_id`; *Created* and *Cancel* carry the account and the amount; a cancel says whether the money came back | chat, 2026-10-09 — answers Q10d, as recommended |
| [lost-is-set-only-before-the-box-arrives](#lost-is-set-only-before-the-box-arrives) | `lost` only from `ongoing`; a unit missing from an arrived box is a problem row | chat, 2026-10-09 — answers Q5b, as recommended |
| [a-late-lost-box-is-signed-for-as-arrived](#a-late-lost-box-is-signed-for-as-arrived) | a lost parcel that turns up is signed for, `lost → arrived`, and accepted as usual | chat, 2026-10-09 — answers Q5c, as recommended |
| [a-restock-is-edited-only-while-ongoing](#a-restock-is-edited-only-while-ongoing) | the selling team edits a restock only while it is `ongoing` | chat, 2026-10-09 — answers Q5e, as recommended — 🔄 widened for the lines by [the-lines-stay-editable-until-accepted](#the-lines-stay-editable-until-accepted) |
| [a-deleted-supplier-still-shows-with-a-badge](#a-deleted-supplier-still-shows-with-a-badge) | a line still shows a deleted supplier or store, read from the kept rows, with a *deleted* badge | chat, 2026-10-09 — answers Q1, plus the badge, as recommended |
| [a-line-connects-to-any-teams-supplier-from-a-popup](#a-line-connects-to-any-teams-supplier-from-a-popup) | each line has a *Connect Supplier Channel* button; its popup searches every team's suppliers | chat, 2026-10-09 — answers Q2, as recommended |
| [a-line-may-name-a-supplier-without-a-channel](#a-line-may-name-a-supplier-without-a-channel) | `restock_items.supplier_id` beside `supplier_channel_id`, both optional | chat, 2026-10-09 — answers Q3, as recommended |
| [a-restock-is-one-parcel](#a-restock-is-one-parcel) | one restock is what the courier hands over together — any number of products and variations | chat, 2026-10-09 — answers Q4, as recommended |
| [a-restock-carries-its-tracking-number](#a-restock-carries-its-tracking-number) | `restocks.tracking_number` and `courier`, editable while `ongoing` | chat, 2026-10-09 — answers Q7, as recommended |
| [a-line-is-typed-as-its-total](#a-line-is-typed-as-its-total) | a line is typed as count and total; `price_unit` is derived for display | chat, 2026-10-09 — answers Q8, as recommended |
| [every-status-change-is-logged](#every-status-change-is-logged) | `restock_logs` — one row per status change: from, to, who, when, why | chat, 2026-10-09 — answers Q9, as recommended — 🔄 extended to edits by [edits-are-in-the-same-trail](#edits-are-in-the-same-trail) |
| [one-batch-per-line](#one-batch-per-line) | accept mints one batch per line with good units, at the landed price | chat, 2026-10-09 — answers Q11a, as recommended |
| [an-edit-sends-the-difference](#an-edit-sends-the-difference) | an edit that changes the amount sends *Restock Updated* with the account and the difference | chat, 2026-10-09 — answers Q14, as recommended |
| [an-edit-may-move-the-payment-to-another-account](#an-edit-may-move-the-payment-to-another-account) | while `ongoing`, an edit may change the paying account; *Restock Updated* moves the whole amount back and out | chat, 2026-10-09 — answers Q15, as recommended |
| [the-receipt-is-the-tracking-number](#the-receipt-is-the-tracking-number) | `restocks.receipt` is the courier's tracking number; `receipt_file` a photo of the label | chat, 2026-10-09 — answers Q16 |
| [the-problem-price-is-filled-by-the-system](#the-problem-price-is-filled-by-the-system) | a problem row's price is filled from the line by the system; the warehouse cannot edit it | chat, 2026-10-09 — answers Q6b, as recommended — 🔄 the price it fills is now the landed unit price, by [all-qty-is-every-unit-ordered](#all-qty-is-every-unit-ordered) |
| [a-loss-is-named-by-where-it-happened](#a-loss-is-named-by-where-it-happened) | `lost` and `broken` keep their names; the table says where it happened and who bears it | chat, 2026-10-09 — answers Q6c, against my `missing` — 🔄 **reversed** by [a-short-unit-at-the-door-is-missing](#a-short-unit-at-the-door-is-missing) |
| [a-short-unit-at-the-door-is-missing](#a-short-unit-at-the-door-is-missing) | a unit short in the box is `missing`; `lost` keeps the parcel and the rack | chat, 2026-10-09 — answers Q6c, as first recommended; reverses the decision above |
| [extra-units-are-added-by-the-selling-teams-edit](#extra-units-are-added-by-the-selling-teams-edit) | more in the box than ordered: the selling team edits the line's count and writes a `note`; the warehouse accepts that | chat, 2026-10-09 — answers Q6d, instead of my accept-at-the-door |
| [a-restock-keeps-its-invoice-reference](#a-restock-keeps-its-invoice-reference) | `restocks.invoice_ref_id`, a string — the store's invoice or order number | your restock.md, 2026-10-09 |
| [a-restock-has-one-invoice](#a-restock-has-one-invoice) | one invoice per restock, listing any number of products — `invoice_ref_id` stays on `restocks` | chat, 2026-10-09 — answers Q18, against my one-per-line |
| [the-lines-stay-editable-until-accepted](#the-lines-stay-editable-until-accepted) | while `arrived`, the selling team may still edit the lines — count, total, note — until accepted | chat, 2026-10-09 — answers Q17a, as recommended — 🔄 narrowed for added lines by [a-line-added-after-arrival-names-its-supplier](#a-line-added-after-arrival-names-its-supplier) |
| [accept-refuses-more-than-the-line-says](#accept-refuses-more-than-the-line-says) | if staff count more than a line says, accept is refused until the selling team edits | chat, 2026-10-09 — answers Q17b, as recommended |
| [the-warehouse-cost-is-the-couriers-charge-at-the-door](#the-warehouse-cost-is-the-couriers-charge-at-the-door) | `warehouse_additional_cost` is the courier's charge at handover; the warehouse pays it, the selling team compensates | chat, 2026-10-09 — as I had read it |
| [the-couriers-charge-stays-out-of-total](#the-couriers-charge-stays-out-of-total) | `total` = `subtotal` + `shipment_cost`; the courier's charge is its own debt | chat, 2026-10-09 — answers Q19b, as recommended |
| [the-courier-is-paid-once-per-restock](#the-courier-is-paid-once-per-restock) | one courier's charge per restock, with a required note — for now | chat, 2026-10-09 — answers Q19a, against my cost lines |
| [lines-can-be-added-not-removed-while-arrived](#lines-can-be-added-not-removed-while-arrived) | while `arrived` the selling team may add a line, never remove one | chat, 2026-10-09 — answers Q20a, as recommended |
| [a-broken-reason-is-optional](#a-broken-reason-is-optional) | the broken count is required; its reason is optional | chat, 2026-10-09 — answers Q20b, as recommended |
| [edits-are-in-the-same-trail](#edits-are-in-the-same-trail) | an edit is a `restock_logs` row too, status unchanged, the change in its description | chat, 2026-10-09 — answers Q20d, as recommended |
| [there-is-no-unplaced-pile](#there-is-no-unplaced-pile) | every unit in stock is on a placement; a staging area is an ordinary placement | chat, 2026-10-09 — answers Q20e, as recommended |
| [three-notes-one-writer-each](#three-notes-one-writer-each) | `restocks.note` and `restock_items.note` by the selling team; `restock_problem_items.note` by the warehouse | chat, 2026-10-09 — answers Q20c, as recommended |
| [the-restock-contract-changes-in-place](#the-restock-contract-changes-in-place) | the v1 restock proto is rewritten in place; backend handlers that no longer fit return Unimplemented until the backend step | chat, 2026-10-09 — against my v2 |
| [a-line-added-after-arrival-names-its-supplier](#a-line-added-after-arrival-names-its-supplier) | while `arrived`, a NEW line may name its supplier and store; a stored line's stay closed | chat, 2026-10-09 — answers Q21, as recommended |
| [balance-posts-the-couriers-debt-from-the-event](#balance-posts-the-couriers-debt-from-the-event) | the accept saves the courier's charge on the restock; *Restock Accepted* carries it; balance posts the debt | your §Restock Accepted Flow, confirmed in chat 2026-10-14 — **reverses** [the-couriers-debt-is-written-in-the-accept](#the-couriers-debt-is-written-in-the-accept) |
| [unit-price-is-line-price-plus-costs-per-unit](#unit-price-is-line-price-plus-costs-per-unit) | a batch's unit price = its line's unit price + (shipping + the courier's charge) ÷ every unit of the restock — by quantity, never by value | your §Calculating Price Unit When Restock Accepted, 2026-10-14 — answers stock Q3, narrows Q22 |
| [all-qty-is-every-unit-ordered](#all-qty-is-every-unit-ordered) | *all qty* counts every unit ordered; a broken or missing unit at the door carries the same landed unit price as a good one | chat, 2026-10-14 — answers Q22, B |
| [the-decided-ledgers-come-before-the-restock-accept](#the-decided-ledgers-come-before-the-restock-accept) | the accept writes the decided ledgers, built after every stock reader and writer has moved off today's tables — as the transfer | chat, 2026-10-14 — **against** my build-on-today's-tables recommendation — 🔄 no switch-over is staged: [no-switch-over-the-ledgers-replace-todays-tables](../../technical/stock/design_decision.md#no-switch-over-the-ledgers-replace-todays-tables) |
| [a-box-nobody-raised-comes-in-by-the-teams-restock](#a-box-nobody-raised-comes-in-by-the-teams-restock) | a box with no restock is not signed for; staff tell the team named on it, the team creates the restock, the warehouse accepts it | chat, 2026-10-14 — answers Q23, b, as opname's rule |
| [the-restock-prototype-is-accepted](#the-restock-prototype-is-accepted) | design_accept: the seven restock screens and the restock contract are the design to build; a contract change from here is a new pass | chat, 2026-10-15 |
| [restocks-non-stock-parts-come-before-the-switch-over](#restocks-non-stock-parts-come-before-the-switch-over) | everything in restock that writes no stock is built now, on today's backend; only the accept waits for the ledgers | chat, 2026-10-15 — as recommended |
| [a-restock-carries-only-the-teams-own-products](#a-restock-carries-only-the-teams-own-products) | a selling team restocks only the products it owns; create and update refuse another team's product, so every unit in stock has one owner | chat, 2026-10-16 — option a, as recommended |
| [the-restocks-warehouse-opens-its-label-photo](#the-restocks-warehouse-opens-its-label-photo) | the restock's own warehouse opens its label photo through a checked signed link, no share | owner, as recommended, 2026-11-04 |
| [the-courier-charge-is-noted-at-tiba-and-final-at-terima](#the-courier-charge-is-noted-at-tiba-and-final-at-terima) | the courier's charge can be set at Tiba and edited at Terima; Terima's figure is final and the money moves only there | owner, as recommended, 2026-11-18 |
| [a-restock-tag-is-system-or-custom](#a-restock-tag-is-system-or-custom) | a restock carries tags and the list filters by them; a tag is `system` (owned by the system) or `custom` (created freely by a user) | owner, in his own words, 2026-11-18 |
| [custom-tags-are-shared-system-tags-are-the-admins-and-the-apps](#custom-tags-are-shared-system-tags-are-the-admins-and-the-apps) | a tag's name is unique app-wide; a custom tag is usable by every team; only admins and the app's own processes make or put on a system tag; only admins rename or delete a tag (🔄 A, as recommended) | owner, against my recommendation, 2026-11-18 |
| [a-restock-problem-is-a-system-tag](#a-restock-problem-is-a-system-tag) | a restock's problem (missing / broken units at Terima) is a system tag the app puts on — not a new status; the restock stays Diterima; two tags, Barang kurang and Barang rusak (🔄 A, as recommended) | owner, in his own words, 2026-11-18 |
| [a-restock-problem-is-settled-by-resolution-rows](#a-restock-problem-is-settled-by-resolution-rows) | a problem restock is settled by resolution rows on it — type refund / return / reshipping, a note, its time; several per restock; return = goods back to the supplier, reshipping = the supplier sends again; a refund names its amount and account; no units — the seller marks the restock settled, then its problem tags come off; a Hilang restock takes refund / reshipping too; a settled restock still takes rows; a late shortfall reopens it (🔄 A, A, B, A, A, A) | owner, in his own words, 2026-11-20 |
| [the-supplier-popup-points-to-create-supplier-when-none-exists](#the-supplier-popup-points-to-create-supplier-when-none-exists) | the restock form's supplier popup links to Create Supplier only when no supplier exists in any team; a supplier stays optional | owner, against my recommendation (B), 2026-11-27 |
| [the-account-box-points-to-the-accounts-page](#the-account-box-points-to-the-accounts-page) | with no operational account, the restock form links the owner and admin to Financial Accounts, saying whether an account is missing or none is marked operational; CS is told to ask them | owner, as recommended, 2026-11-27 |
| [the-accept-page-points-to-the-racks-page](#the-accept-page-points-to-the-racks-page) | an accept in a warehouse with no rack links every warehouse role to Racks; staff are still refused the create there | owner, against my recommendation (C), 2026-11-27 |
| [a-helper-link-opens-a-new-tab](#a-helper-link-opens-a-new-tab) | the restock form's and the accept page's helper links open a new tab; on return the picker reads again, nothing typed is lost | owner, as recommended, 2026-11-27 |
| [the-supplier-popup-has-my-supplier-and-other-supplier-tabs](#the-supplier-popup-has-my-supplier-and-other-supplier-tabs) | the restock form's supplier popup lists the suppliers in two tabs — My Supplier (the team's own) and Other Supplier (every other team's) | owner, his own instruction, 2026-12-01 |
| [a-root-restock-picks-the-selling-team](#a-root-restock-picks-the-selling-team) | From the root team, the restock form picks the selling team (Tim penjual), preset from a picked team's product page | owner, as recommended, 2026-12-01 |
| [the-my-supplier-tab-links-to-create-supplier-when-empty](#the-my-supplier-tab-links-to-create-supplier-when-empty) | the supplier popup's My Supplier tab, when the team keeps no supplier, links to Create Supplier — even when other teams keep some | owner, his own instruction, 2026-12-01 |
| [a-restocks-notes-are-a-timeline-added-to-never-edited](#a-restocks-notes-are-a-timeline-added-to-never-edited) | A restock's notes are their own table `restock_notes`: many per restock, added never edited, read as a timeline with the last added on top | owner, his own instruction, 2026-12-01 |

## a-line-names-the-channel-it-was-bought-from

> Owner, in [restock.md](./restock.md) §Table Should We Have *(2026-10-06)*: `restock_items` and
> `restock_problem_items` gain *"`supplier_channel_id`, its optionals"*; [batch.md](./batch.md) gives
> `batches` the same. It answers the clarify's contradiction *restock-has-no-supplier*, **against my recommendation** of
> one `restocks.supplier_id`, *"because one parcel has one sender"*.

**The verdict.** Where goods were bought is a fact of the **line**, not of the restock: each line may name the store —
a supplier's channel — it came from, and one restock may mix stores. The batch minted from the line carries the
channel on.

```mermaid
flowchart LR
  R["a restock"] --> L1["line - product A"]
  R --> L2["line - product B"]
  L1 -->|"supplier_channel_id, optional"| C1["Toko Melati on Shopee"]
  L2 -->|"supplier_channel_id, optional"| C2["another store"]
  C1 --> S1["its supplier"]
  L1 -->|"accept mints"| B1["a batch - same supplier_channel_id"]
```

**The spec.**

| | |
| --- | --- |
| `restock_items.supplier_channel_id` | optional · an opaque id into `supplier_service` ([the-supplier-gets-its-own-service](../supplier/context_decision.md#the-supplier-gets-its-own-service)) |
| `restock_problem_items.supplier_channel_id` | as written — ⚠ [Q6b](./restock_clarify.md#question) recommends the problem row point at its line instead |
| `batches.supplier_channel_id` | copied from the line at accept |
| the supplier | reached through the channel — `channel → supplier_id` |

**What it does NOT settle:** a supplier with no channel — a physical vendor
([Q3](./restock_clarify.md#question)); what a line shows once the channel is hard-deleted ([Q1](./restock_clarify.md#question));
and whether one restock may span parcels that arrive separately ([Q4](./restock_clarify.md#question)).

## accept-is-one-transaction-then-an-event

> Owner, in [restock.md](./restock.md) §Restock Accepted Flow *(2026-10-06)*: *"Accept RPC called"* → *"Open Database
> Transaction"* — *"If Any Step Fails, Rollback Transaction and Return Error"* — holding `restock_problem_items`,
> *"calculate price_unit and post in batch_ledger"* and *"post in placement ledger"*; then *"Send Restock Accepted
> Event"* *"if success"*, received by `supplier_service`'s *"Inventory Webhook"* *"by push subscribe"*. It settles the
> shelf half of the clarify's *two-drawings-of-receiving*.

**The verdict.** Accepting a restock is **all or nothing**: the problems found, the batch the good units become — its
unit price computed then — and the shelves they go to are written together, or not at all. Only once that has
committed does the rest of the system hear of it, through one event.

```mermaid
flowchart LR
  A["Accept RPC"] --> T["one transaction - problem rows, batch with its price_unit, placement ledger"]
  T -->|"any step fails"| X["rollback, return the error"]
  T -->|"commit"| E["Restock Accepted event"]
  E -->|"push subscription"| S["supplier_service - processes it"]
```

**The spec.**

| | |
| --- | --- |
| inside the transaction | `restock_problem_items` · `batches` + `batch_logs` (+ `batch_price_logs`, per [batch.md](./batch.md)) · `product_placements` + `product_placement_logs` |
| the price | computed at accept — consistent with [staff-accepts-the-restock](../user/context_decision.md#staff-accepts-the-restock) (*"the quantity, the losses, the unit price"*); the formula is still product Q2, Q6 |
| the event | published after commit, no outbox — [no-outbox-the-publish-is-trusted](../../technical/event_architecture/context_decision.md#no-outbox-the-publish-is-trusted) |
| who hears it | `supplier_service`, by push. What it does is [Q10a](./restock_clarify.md#question) |

**What it does NOT settle:** the courier's ask — neither its cost lines nor what the selling team owes for them is in
the transaction ([Q10b](./restock_clarify.md#question)); how many batches, and whether the log rows name the restock
([Q11](./restock_clarify.md#question)); the status change and its trail ([Q9](./restock_clarify.md#question)).

## any-warehouse-member-counts-what-arrived

> Owner, in chat *(2026-10-07)*: *"for 3, all warehouse staff can"*. The question was *"what does Staff type at the door?"*,
> and the owner confirmed it as **who + the recommendation**. It answers [Q6a](./restock_clarify.md#question), as recommended,
> and widens [staff-accepts-the-restock](../user/context_decision.md#staff-accepts-the-restock) from Staff to the whole team.

**The verdict.** Whoever in the warehouse team opens the box counts what is in it and accepts it, in one act. Per line
they type two numbers: **how many arrived**, and **how many of those are broken**. Nobody counts what is not there; the
short units are the difference.

```mermaid
flowchart LR
  BOX["the box"] --> M["any warehouse team member"]
  M --> R["per line - received_count"]
  M --> K["per line - broken, out of received"]
  R --> S["short = count - received_count"]
  R --> G["good = received_count - broken"]
  K --> G
  G --> B["the batch"]
```

**The spec.**

| | |
| --- | --- |
| who | the warehouse team's Owner, Admin and Staff, plus Root and the Administrator. The build's `RestockRequestFulfillRequest` already allows all five |
| `restock_items.received_count` | 🆕 typed at accept, `>= 0` |
| broken | typed per line, `0 <= broken <= received_count`, written as a `restock_problem_items` row |
| short | derived, `count - received_count`, written as a problem row when above 0. Its type name is [Q6c](./restock_clarify.md#question) |
| good units | `received_count - broken`. They become stock ([restock.md](./restock.md): *"accept the rest of good stock"*) |

**What it does NOT settle:** more arriving than was ordered ([Q6d](./restock_clarify.md#question)), whether the short row
is named `lost` or `missing` ([Q6c](./restock_clarify.md#question)), and the problem row's price being copied rather than typed
([Q6b](./restock_clarify.md#question)).

## a-product-appears-once-per-restock

> Owner, in chat *(2026-10-07)*, in the same answer: the recommendation for #3 included it. It answers
> [Q12](./restock_clarify.md#question), as recommended. supplier.md §Supplier Rule 2 had said *"its choose per product in restock"*.

**The verdict.** A restock lists each product **once**, and the store it was bought from is chosen per product. The
same shirt bought from two stores is two restocks, or one restock under one store.

```mermaid
flowchart LR
  R["a restock"] --> A["Kaos Polos Hitam - 15, from Melati"]
  R --> B["Celana Chino - 8, from Toko Sinar"]
  R -.->|"refused"| C["Kaos Polos Hitam again - from Toko Sinar"]
```

**The spec.**

| | |
| --- | --- |
| `restock_items` | unique (`restock_id`, `product_id`) |
| `restock_problem_items` | its `product_id` finds its line, so no `restock_item_id` is needed and [Critique 6](./restock_clarify.md#critique)'s case cannot happen |
| the batch | one line is one product, one store and one price, which matches one batch per line ([Q11a](./restock_clarify.md#question)) |

**What it costs:** a forwarder's box holding one product from two stores is entered as two restocks, or under one store.

## a-created-restock-tells-the-financial-account

> Owner, in [restock.md](./restock.md) §Restock Created Flow *(2026-10-09)*: *"Create RPC called"* → *"Open Database
> Transaction"* — *"New Restock Record"*, then *"Create Restock Items Records"* — then *"Send Restock Created Event"* *"if
> success"*, received by `financial_account_service`'s webhook *"by push subscribe"*. It is how inventory carries out
> [a-restock-must-name-the-account-that-paid](../financial_account/context_decision.md#a-restock-must-name-the-account-that-paid):
> *"inventory publishes the payment, and this service posts it."*

**The verdict.** Raising a restock is **all or nothing** — the restock and its lines together — and only once that has
committed does the money side hear of it. No inventory transaction is made: nothing has moved yet
([a-transaction-is-made-when-the-act-happens](./transaction_decision.md#a-transaction-is-made-when-the-act-happens)).

```mermaid
flowchart LR
  C["Create RPC"] --> T["one transaction - the restock, then its lines"]
  T -->|"any step fails"| X["rollback, return the error"]
  T -->|"commit"| E["Restock Created event"]
  E -->|"push subscription"| F["financial_account_service - posts the payment"]
```

**The spec.**

| | |
| --- | --- |
| inside the transaction | `restocks` (status `ongoing`), then `restock_items` |
| the event | *Restock Created*, after commit, no outbox ([no-outbox-the-publish-is-trusted](../../technical/event_architecture/context_decision.md#no-outbox-the-publish-is-trusted)) |
| who hears it | `financial_account_service`, by push |

**What it does NOT settle** — [restock_clarify Q10d](./restock_clarify.md#question): which account paid (`restocks` has no
column for it) and what the event carries.

## an-accepted-restock-cannot-be-cancelled

> Owner, in [restock.md](./restock.md) §Restock Created Flow *(2026-10-09)*: *"Cancel RPC called"* → *"find and lock
> restock"* → *"check is accepted"* — *[yes] return error*, *[no] updating status* — then *"Send Restock Cancel Event"* to
> `financial_account_service`. It answers [restock_clarify Q5d](./restock_clarify.md#question) in part — **wider than my
> recommendation**, which allowed a cancel from `ongoing` only.

**The verdict.** A restock can be cancelled up to the moment the warehouse accepts it, and never after — accepted goods are
stock, and stock is undone by a rollback ([an-undo-rolls-the-transaction-back-once](./transaction_decision.md#an-undo-rolls-the-transaction-back-once)),
not by a cancel. The check runs under a lock on the restock row, so two cancels cannot both pass it.

```mermaid
flowchart LR
  C["Cancel RPC"] --> L["find and lock the restock"]
  L --> Q{"accepted?"}
  Q -->|"yes"| E["error"]
  Q -->|"no"| S["status to cancel"]
  S -->|"commit"| V["Restock Cancel event - financial_account_service"]
```

**The spec.**

| | |
| --- | --- |
| allowed | any status but `accepted`, as drawn |
| refused | `accepted` — an error |
| the event | *Restock Cancel*, after commit, to `financial_account_service` |

**What it does NOT settle** — [restock_clarify Q5d, Q13](./restock_clarify.md#question): a cancel after `arrived` (the box
is in the building), after `lost`, or a second time · *did the money come back?* · and accept, which does not take the same
lock.

🔄 *(2026-10-09)* **Narrowed.** *"Any status but `accepted`"* is overtaken: a cancel is from `ongoing` only
([a-restock-is-cancelled-only-while-ongoing](#a-restock-is-cancelled-only-while-ongoing)), and accept takes the same lock
([accept-locks-the-restock](#accept-locks-the-restock)).

🔄 *(2026-10-16)* **Amended by [a-rollback-only-undoes-a-take](./transaction_decision.md#a-rollback-only-undoes-a-take)**: an accepted
restock is never rolled back either — *"stock is undone by a rollback"* no longer holds for a stock-in. A wrong accepted
restock is corrected with an `adjustment` for the units still on the shelf.

## the-warehouse-signs-and-accepts-the-team-does-the-rest

> Owner, in chat *(2026-10-09)*: *"q5 warehouse can accept, sellting team at rest"* — then, asked about `arrived`:
> **the warehouse sets it**. It answers [restock_clarify Q5a](./restock_clarify.md#question) and *who moves each status*, as
> recommended.

**The verdict.** The two statuses that happen **at the warehouse door** belong to the warehouse: signing for the box
(`arrived`) and counting it in (`accepted`). Everything the selling team knows first — raising it, changing it, calling
it off, giving it up as lost — belongs to the selling team.

```mermaid
stateDiagram-v2
  [*] --> ongoing: selling team creates
  ongoing --> ongoing: selling team edits
  ongoing --> cancel: selling team
  ongoing --> lost: selling team
  ongoing --> arrived: warehouse signs for the box
  ongoing --> accepted: warehouse accepts
  arrived --> accepted: warehouse accepts
  accepted --> [*]
  cancel --> [*]
```

**The spec.**

| status | set by |
| --- | --- |
| `ongoing` · edits · `cancel` · `lost` | the selling team |
| `arrived` | the warehouse team, when it signs for the box — any member, as [any-warehouse-member-counts-what-arrived](#any-warehouse-member-counts-what-arrived) |
| `accepted` | the warehouse team |

**What it does NOT settle** — [restock_clarify Q5](./restock_clarify.md#question): `lost` after `arrived` (5b) · a `lost`
parcel that turns up (5c) · editing after `ongoing` (5e).

## a-restock-is-cancelled-only-while-ongoing

> Owner, in chat *(2026-10-09)*, asked from which statuses the selling team may cancel: **`ongoing` only**. It answers
> [restock_clarify Q5d](./restock_clarify.md#question), as recommended, and narrows
> [an-accepted-restock-cannot-be-cancelled](#an-accepted-restock-cannot-be-cancelled), whose *"any status but `accepted`"*
> it overtakes.

**The verdict.** A restock can be called off only while it is still on its way. Once the box has arrived it is in the
building, and cancelling would leave goods there with no record. Once it is `lost`, the money was spent on goods that
vanished, and a cancel would refund it. A cancel that finds the restock already cancelled is an error — so *Restock
Cancel* is sent once, and the money comes back once.

```mermaid
flowchart LR
  C["Cancel RPC"] --> L["find and lock"]
  L --> Q{"status"}
  Q -->|"ongoing"| S["cancel - Restock Cancel event"]
  Q -->|"arrived, accepted, lost or cancel"| E["error"]
```

**The spec.**

| | |
| --- | --- |
| allowed from | `ongoing` |
| refused from | `arrived` · `accepted` · `lost` · `cancel` |

## accept-locks-the-restock

> Owner, in chat *(2026-10-09)*: *"q13 lock restock"* — then, asked from which statuses: **`ongoing` or `arrived`**. It
> answers [restock_clarify Q13](./restock_clarify.md#question), as recommended.

**The verdict.** Accept takes the **same lock** as cancel, on the restock row, and checks the status under it. A cancel and
an accept at the same second then queue on the one row: whichever comes second sees what the first did. A box that turns
up before anyone marked it `arrived` can still be accepted.

```mermaid
sequenceDiagram
  participant S as selling team - cancel
  participant R as restock row
  participant W as warehouse - accept
  S->>R: lock, status ongoing, cancel
  W->>R: lock - waits
  S->>R: commit
  R-->>W: status cancel - accept refused
```

**The spec.**

| | |
| --- | --- |
| first step of accept | find and lock the restock |
| accepted from | `ongoing` · `arrived` |
| refused from | `cancel` · `lost` · `accepted` |
| proven by | the concurrency audit (`audit-sql`) on the built accept and cancel RPCs |

## the-couriers-debt-is-written-in-the-accept

> Owner, in chat *(2026-10-09)*: *"q10 follow your recomendation"*. It answers
> [restock_clarify Q10b](./restock_clarify.md#question) — *what the selling team owes for the courier's ask* — as
> recommended.

**The verdict.** What costs money stays in the transaction; what is cosmetic rides the event. When the warehouse pays a
courier's ask at the door, what the selling team now owes the warehouse is written **inside the accept's database
transaction**, beside the batch whose price already includes it
([the-couriers-ask-is-in-the-unit-price](../product/context_decision.md#the-couriers-ask-is-in-the-unit-price)). An event
can be lost, rarely ([no-outbox-the-publish-is-trusted](../../technical/event_architecture/context_decision.md#no-outbox-the-publish-is-trusted));
a lost debt would leave the warehouse out of pocket with no record.

```mermaid
flowchart LR
  A["accept - one transaction"] --> B["the batch, its price including the courier's ask"]
  A --> D["the debt - the selling team owes the warehouse the ask"]
  A -->|"after commit"| E["Restock Accepted - no debt on it"]
```

**The spec.**

| | |
| --- | --- |
| where | inside the accept's database transaction |
| not | on *Restock Accepted* |

**What it does NOT settle:** which service's table holds the debt. If it is balance's, a write from inside the accept is a
cross-service write that the accept's one database transaction cannot span — to be asked where balance can answer it.

🔄 *(2026-10-14)* **Reversed** — the debt is balance's, posted from the event:
[balance-posts-the-couriers-debt-from-the-event](#balance-posts-the-couriers-debt-from-the-event). Kept as the record of
what the in-transaction write bought, and what giving it up costs.

## restock-accepted-carries-every-line

> Owner, in chat *(2026-10-09)*: *"q10 follow your recomendation"*. It answers
> [restock_clarify Q10c](./restock_clarify.md#question) — *what Restock Accepted carries* — as recommended.

**The verdict.** *Restock Accepted* carries everything its listeners need to work alone: supplier's product-to-channel
link and its daily report read every field below, and should never have to call back.

```mermaid
flowchart LR
  E["Restock Accepted"] --> S["supplier_service - the link and the daily report"]
```

**The spec.**

| | |
| --- | --- |
| the restock | its id |
| both teams | the selling team and the warehouse team |
| when | the accept time |
| every line | product · channel · the accepted count · its price · the broken count · the short count |

## a-restock-names-its-paying-account

> Owner, in chat *(2026-10-09)*: *"q10 follow your recomendation"*. It answers
> [restock_clarify Q10d](./restock_clarify.md#question) — *what Restock Created and Restock Cancel carry* — as
> recommended, carrying out [a-restock-must-name-the-account-that-paid](../financial_account/context_decision.md#a-restock-must-name-the-account-that-paid).

**The verdict.** A restock says, from the moment it is raised, **which of the team's accounts paid for it**, and its two
money events say so too. A cancel says whether the money came back, so the financial account refunds only what was
actually refunded.

```mermaid
flowchart LR
  C["Restock Created - the account, goods plus shipping"] --> F["financial_account_service - the account, minus the amount"]
  X["Restock Cancel - the account, the amount, money returned"] --> Q{"money returned?"}
  Q -->|"yes"| R["a refund into that account"]
  Q -->|"no"| N["nothing posts"]
```

**The spec.**

| | |
| --- | --- |
| `restocks.paid_from_account_id` | 🆕 required at create — one of the team's operational accounts. 🔄 *(2026-10-09)* named **`finance_account_id`** in your [restock.md](./restock.md) — that name stands |
| *Restock Created* carries | the account · the amount, goods plus shipping |
| *Restock Cancel* carries | the account · the amount · **money returned**, yes or no |
| the Cancel RPC | asks *did the money come back?* |

🔄 *(2026-12-04)* **Amended by [any-active-account-pays](../financial_account/context_decision.md#any-active-account-pays)**: the paying account is one of the team's **active** accounts — the operational mark is dropped.

🔄 *(2026-12-28)* **Amended by [the-selling-owner-creates-a-batch](./batch_decision.md#the-selling-owner-creates-a-batch)**: a batch the selling team's Owner creates is a restock that names no paying account and posts no money. ⛔ Not built.

✅ **Built 2026-12-29 — backlog #560** ([the-selling-owner-creates-a-batch](./batch_decision.md#the-selling-owner-creates-a-batch)): a restock of kind `create_batch` names no paying account (00076's CHECK) and posts no money; every other restock still requires its active account.

## lost-is-set-only-before-the-box-arrives

> Owner, in chat *(2026-10-09)*: *"q5b,c,e follow your recomendation"*. It answers [restock_clarify Q5b](./restock_clarify.md#question)
> as recommended.

**The verdict.** `lost` means the parcel never came. Once the warehouse has signed for it, the box is in the building, and
a unit missing from it is a problem row at accept, not a lost restock.

```mermaid
flowchart LR
  O["ongoing"] -->|"selling team - it never came"| L["lost"]
  A["arrived"] -.->|"refused"| L
```

| | |
| --- | --- |
| `lost` from | `ongoing` only |
| a unit missing from an arrived box | a problem row at accept ([any-warehouse-member-counts-what-arrived](#any-warehouse-member-counts-what-arrived)) |

## a-late-lost-box-is-signed-for-as-arrived

> Owner, in chat *(2026-10-09)*: *"q5b,c,e follow your recomendation"*. It answers [restock_clarify Q5c](./restock_clarify.md#question)
> as recommended — needed because [accept-locks-the-restock](#accept-locks-the-restock) refuses an accept from `lost`.

**The verdict.** A parcel given up as lost that turns up after all is the **same restock**: the warehouse signs for it
(`lost → arrived`) and accepts it as usual. The restock stays the record of what is in that box.

```mermaid
flowchart LR
  L["lost"] -->|"warehouse signs for the late box"| A["arrived"]
  A -->|"warehouse accepts"| C["accepted"]
```

| | |
| --- | --- |
| `arrived` from | `ongoing` · `lost` |
| set by | the warehouse, when it signs ([the-warehouse-signs-and-accepts-the-team-does-the-rest](#the-warehouse-signs-and-accepts-the-team-does-the-rest)) |

## a-restock-is-edited-only-while-ongoing

> Owner, in chat *(2026-10-09)*: *"q5b,c,e follow your recomendation"*. It answers [restock_clarify Q5e](./restock_clarify.md#question)
> as recommended.

**The verdict.** The selling team may change a restock — its lines, its costs, its tracking number — only while it is on
its way. Once the warehouse has the box, the restock is a record of what arrived.

```mermaid
flowchart LR
  O["ongoing"] -->|"selling team edits"| O
  A["arrived, accepted, lost or cancel"] -.->|"refused"| E["edit"]
```

| | |
| --- | --- |
| editable | while `ongoing` |
| by | the selling team |

**What it does NOT settle:** that an edit changing the amount must reach the financial account — *"an edit posts the
difference"* ([a-restock-must-name-the-account-that-paid](../financial_account/context_decision.md#a-restock-must-name-the-account-that-paid))
— and no event carries it ([restock_clarify Q14](./restock_clarify.md#question)).


🔄 *(2026-10-09)* **Widened for the lines:** while `arrived`, a line's count, total and note stay editable until accepted —
[the-lines-stay-editable-until-accepted](#the-lines-stay-editable-until-accepted).
## a-deleted-supplier-still-shows-with-a-badge

> Owner, in chat *(2026-10-09)*: *"for q1, still show but any badge that deleted"*. It answers
> [restock_clarify Q1](./restock_clarify.md#question) — *what a line shows once its supplier or channel is deleted* — as
> recommended, plus a badge.

**The verdict.** A restock line keeps showing its supplier and store after either is deleted, read from the kept rows —
both deletes are soft ([a-store-delete-is-soft-too](../supplier/context_decision.md#a-store-delete-is-soft-too)) — with a
**deleted** badge beside the name. No names are copied onto the line.

```mermaid
flowchart LR
  L["restock line"] --> S["supplier_service - the kept row"]
  S --> N["Toko Melati on Shopee - badge: deleted"]
```

| | |
| --- | --- |
| the name | read from the supplier's and the store's kept rows |
| when deleted | the same name, with a *deleted* badge |
| a rename | reaches past lines — accepted |

## a-line-connects-to-any-teams-supplier-from-a-popup

> Owner, in chat *(2026-10-09)*: *"for 2, in restock page, each item that will restocked have button connect supplier
> channel. and show popup and can search all supplier"*. It answers [restock_clarify Q2](./restock_clarify.md#question) —
> *how does team B's line find team A's supplier?* — as recommended in reach.

**The verdict.** Each line on the restock page has a **Connect Supplier Channel** button. It opens a popup that searches
**every** supplier — any team's, not only the restocking team's — and the line is connected to what is picked.

```mermaid
flowchart LR
  L["a restock line"] -->|"Connect Supplier Channel"| P["popup - search all suppliers"]
  P --> S["a supplier"]
  S -->|"one of its stores, if it has any"| C["the line - supplier_id, supplier_channel_id"]
```

| | |
| --- | --- |
| where | one button per line, on the restock page |
| searches | all suppliers, of every team |
| picks | a supplier, then one of its stores — or the supplier alone ([a-line-may-name-a-supplier-without-a-channel](#a-line-may-name-a-supplier-without-a-channel)) |
| when | while the restock is `ongoing` ([a-restock-is-edited-only-while-ongoing](#a-restock-is-edited-only-while-ongoing)) |

🔄 2026-12-01 — the popup's list is split into **My Supplier** and **Other Supplier** tabs, which together still reach every team ([the-supplier-popup-has-my-supplier-and-other-supplier-tabs](#the-supplier-popup-has-my-supplier-and-other-supplier-tabs)).

## a-line-may-name-a-supplier-without-a-channel

> Owner, in chat *(2026-10-09)*: *"for 3, follow your recomendation"*. It answers [restock_clarify Q3](./restock_clarify.md#question)
> as recommended.

**The verdict.** A market-stall purchase is not anonymous: a line may name a supplier that sells from no online store.
Both names are optional, and a store, when given, must belong to the supplier given.

```mermaid
flowchart LR
  L1["line - Toko Melati on Shopee"] --> C["supplier_channel_id and supplier_id"]
  L2["line - Pak Budi, a stall"] --> S["supplier_id only"]
  L3["line - not known"] --> N["neither"]
```

| | |
| --- | --- |
| `restock_items.supplier_id` | 🆕 optional |
| `restock_items.supplier_channel_id` | optional, as before — when set, a store of that `supplier_id` |

**What it does NOT settle:** that a batch minted from a stall line has nowhere to keep the supplier — `batches` carries
`supplier_channel_id` only ([context_clarify Q14h](./context_clarify.md#question)).

## a-restock-is-one-parcel

> Owner, in chat *(2026-10-09)*: *"for 4, what mean one parcel ?, yes it one parcel with contain multiple product
> variation"*. It answers [restock_clarify Q4](./restock_clarify.md#question), as recommended.

**The verdict.** A restock is **what the courier hands over together** — one courier, one tracking number, one arrival —
and it may hold many products and variations. Goods that ship separately are separate restocks. Every status is then true
of the whole restock: it arrived, or it did not.

```mermaid
flowchart LR
  P["one parcel - one courier, one resi"] --> A["Kaos Polos Hitam M x 10"]
  P --> B["Kaos Polos Hitam L x 8"]
  P --> C["Celana Chino 32 x 5"]
```

| | |
| --- | --- |
| one restock | one parcel |
| its lines | any number of products and variations, each once ([a-product-appears-once-per-restock](#a-product-appears-once-per-restock)) |
| two parcels | two restocks |

## a-restock-carries-its-tracking-number

> Owner, in chat *(2026-10-09)*: *"for 7, 8, 9, and 11a, follow your recomendation"*. It answers
> [restock_clarify Q7](./restock_clarify.md#question) as recommended.

**The verdict.** The warehouse finds the restock a box belongs to by the **tracking number** on its label, not by
searching open restocks for the products inside. A marketplace issues the number a day after the purchase, so it can be
added while the restock is on its way.

```mermaid
flowchart LR
  B["a box at the door - resi JNE0123"] --> R["the restock with tracking number JNE0123"]
```

| | |
| --- | --- |
| `restocks.tracking_number` | 🆕 editable while `ongoing` |
| `restocks.courier` | 🆕 editable while `ongoing` |

## a-line-is-typed-as-its-total

> Owner, in chat *(2026-10-09)*: *"for 7, 8, 9, and 11a, follow your recomendation"*. It answers
> [restock_clarify Q8](./restock_clarify.md#question) as recommended.

**The verdict.** A line is typed as the invoice prints it — *3 pcs, Rp 10.000* — and its unit price is worked out for
display. A rounded unit price can never make the line disagree with what was paid. It matches the batch rule that the
value is the truth and the unit price follows from it ([context Q14c](./context_clarify.md#question)).

```mermaid
flowchart LR
  T["typed - 3 pcs, total Rp 10.000"] --> U["shown - Rp 3.333,33 each"]
  T --> B["the batch's value starts from the total"]
```

| | |
| --- | --- |
| typed | `count` and `total` |
| derived | `price_unit`, for display |

## every-status-change-is-logged

> Owner, in chat *(2026-10-09)*: *"for 7, 8, 9, and 11a, follow your recomendation"*. It answers
> [restock_clarify Q9](./restock_clarify.md#question) as recommended.

**The verdict.** A restock keeps a trail: every status change says from what, to what, by whom and when. The restock lists
filter by the person who moved a restock, and a supplier's lead time needs *when it arrived*.

```mermaid
flowchart LR
  A["ongoing to arrived - Ani - 09 Oct 10:14"] --> B["arrived to accepted - Budi - 09 Oct 11:02"]
```

| `restock_logs` | |
| --- | --- |
| `restock_id` · `from_status` · `to_status` · `actor_id` · `description` · `created_at` | one row per status change |

## one-batch-per-line

> Owner, in chat *(2026-10-09)*: *"for 7, 8, 9, and 11a, follow your recomendation"*. It answers
> [restock_clarify Q11a](./restock_clarify.md#question) as recommended.

**The verdict.** Accept mints **one batch for each line that has good units**. A line is one product, one store and one
price — which is exactly what a batch is. Its unit price is the landed price.

```mermaid
flowchart LR
  L1["line - Kaos M, 10 arrived, 1 broken"] --> B1["batch - 9 units"]
  L2["line - Kaos L, 8 arrived, all broken"] --> N["no batch"]
```

| | |
| --- | --- |
| a batch | per line with good units (received − broken > 0) |
| its count | the good units |
| its price | the landed price — the formula is product's |

## an-edit-sends-the-difference

> Owner, in chat *(2026-10-09)*: *"for q14, i follow your recomendation"*. It answers
> [restock_clarify Q14](./restock_clarify.md#question) — *what tells the financial account about an edit?* — as recommended,
> carrying out *"an edit posts the difference, never the whole again"* from
> [a-restock-must-name-the-account-that-paid](../financial_account/context_decision.md#a-restock-must-name-the-account-that-paid).

**The verdict.** When an edit changes what the restock cost, inventory sends **Restock Updated** with the paying account and
the **difference** — so the account moves by exactly what changed, never by the whole again. An edit that changes nothing
paid — a tracking number, a store — sends nothing.

```mermaid
flowchart LR
  E["edit - Kaos 10 pcs to 12 pcs, total Rp 100.000 to Rp 120.000"] --> D{"the amount changed?"}
  D -->|"yes, by Rp 20.000"| U["Restock Updated - the account, minus Rp 20.000"]
  D -->|"no - a tracking number, a store"| N["nothing sent"]
```

**The spec.**

| | |
| --- | --- |
| sent when | an edit changes the amount — goods plus shipping |
| carries | the paying account · the difference, new minus old |
| not sent | for an edit that changes nothing paid |
| when | after the edit commits, like *Created* and *Cancel* |

**What it does NOT settle:** an edit that changes the **paying account** itself
([restock_clarify Q15](./restock_clarify.md#question)).

## an-edit-may-move-the-payment-to-another-account

> Owner, in chat *(2026-10-09)*: *"q15 follow your recomendation"*. It answers [restock_clarify Q15](./restock_clarify.md#question)
> — *may an edit change the paying account?* — as recommended.

**The verdict.** A restock raised as paid from one account but really paid from another can be corrected while it is still
`ongoing`. The amount did not change, so a difference would be zero; instead *Restock Updated* moves the **whole amount**:
back into the old account, out of the new one.

```mermaid
flowchart LR
  E["edit - BCA to Cash, Rp 120.000"] --> U["Restock Updated"]
  U --> O["BCA - plus Rp 120.000"]
  U --> N["Cash - minus Rp 120.000"]
```

**The spec.**

| | |
| --- | --- |
| allowed | while `ongoing` ([a-restock-is-edited-only-while-ongoing](#a-restock-is-edited-only-while-ongoing)) |
| *Restock Updated* carries | the old account and the whole amount back · the new account and the whole amount out |
| with an amount change too | the new account is charged the new amount; the old gets back the old amount |

## the-receipt-is-the-tracking-number

> Owner, in chat *(2026-10-09)*: *"for q16 its tracking number"*. It answers [restock_clarify Q16](./restock_clarify.md#question)
> — *are `receipt` and `receipt_file` the courier's resi or the supplier's invoice?*

**The verdict.** `restocks.receipt` **is** the tracking number — the resi on the box's label — and `receipt_file` is a
photo of it. It is the column [a-restock-carries-its-tracking-number](#a-restock-carries-its-tracking-number) asked for, under
your name.

```mermaid
flowchart LR
  B["a box at the door - resi JNE0123"] --> R["restocks.receipt - JNE0123"]
  P["a photo of the label"] --> F["restocks.receipt_file"]
```

**The spec.**

| | |
| --- | --- |
| `restocks.receipt` | the tracking number — editable while `ongoing` |
| `restocks.receipt_file` | a photo of the label |
| the courier | 🔄 *(2026-10-09)* **`restocks.shipment_id`** in your [restock.md](./restock.md) — a shipment channel, as `ShipmentChannelList` serves them |

## the-problem-price-is-filled-by-the-system

> Owner, in chat *(2026-10-09)*: *"for 6b, system fill automatically and cannot edit by warehouse"*. It answers
> [restock_clarify Q6b](./restock_clarify.md#question) as recommended, and makes it firm: the warehouse cannot change it.

**The verdict.** The warehouse staff at the door type **how many** are broken; the system fills in **what they were
worth**, from the line the selling team typed. The staff never see a price field to get wrong — they do not know what the
selling team paid, and they are not asked.

```mermaid
flowchart LR
  L["the line - 10 pcs, Rp 100.000"] --> P["problem row - 2 broken"]
  S["staff type - 2 broken"] --> P
  P --> V["system fills - Rp 20.000, read-only"]
```

**The spec.**

| | |
| --- | --- |
| typed by the warehouse | the count |
| filled by the system | `price_unit` and `total` — the line's share, `line total × count ÷ line count` |
| editable by the warehouse | no |

🔄 *(2026-10-14)* **The price it fills changed**: the line's landed unit price, freight and the courier's charge included, not
the goods share ([all-qty-is-every-unit-ordered](#all-qty-is-every-unit-ordered)). Still filled by the system, still
read-only.

## a-loss-is-named-by-where-it-happened

> Owner, in chat *(2026-10-09)*: *"do you misleading about missing / broken ? lost / broken when accepting restock its
> different things lost / broken when stock already stay on rack/placement"*. It answers
> [restock_clarify Q6c](./restock_clarify.md#question) — **against my recommendation** to rename the short unit `missing`.

**The verdict.** `lost` and `broken` keep their names in both places. **The table says where it happened, and so who
bears it**: a row in `restock_problem_items` happened at the door, and the selling team bears it; a row in `batch_logs`
happened on a rack, and the warehouse bears it. My rename fixed only `lost` and left `broken` — which has exactly the same
two meanings — so it was never the real distinction.

```mermaid
flowchart LR
  subgraph door["restock_problem_items - at the door"]
    D1["lost - not in the box"]
    D2["broken - broken in the box"]
  end
  subgraph rack["batch_logs - on a rack"]
    R1["lost - gone from the rack"]
    R2["broken - broken on the rack"]
  end
  door --> S["the selling team bears it"]
  rack --> W["the warehouse bears it"]
```

**The spec.**

| a row in | means | borne by |
| --- | --- | --- |
| `restock_problem_items`, `lost` or `broken` | short or broken at receiving | the selling team ([selling-team-bears-the-receiving-loss](./context_clarify.md#selling-team-bears-the-receiving-loss)) |
| `batch_logs`, `lost` or `broken` | gone or broken in custody | the warehouse ([in-custody-shortfall-is-the-warehouses](./context_clarify.md#in-custody-shortfall-is-the-warehouses)) |

The one rule that keeps it so: **a receiving problem row never posts to the warehouse's payable** — whatever reads a loss
reads it from its table, never from the word alone.

🔄 *(2026-10-09)* **Reversed** the same day: the short unit is `missing` after all —
[a-short-unit-at-the-door-is-missing](#a-short-unit-at-the-door-is-missing). Kept as the record of why `broken` was left alone.

## a-short-unit-at-the-door-is-missing

> Owner, in chat *(2026-10-09)*: *"for 6c, i follow your recomendation "missing""*. It answers
> [restock_clarify Q6c](./restock_clarify.md#question) as first recommended, and **reverses**
> [a-loss-is-named-by-where-it-happened](#a-loss-is-named-by-where-it-happened), recorded the same day.

**The verdict.** A unit that should have been in the box and was not is **`missing`**. `lost` keeps two meanings it can
hold safely — a parcel that never came (a restock status) and a unit gone from a rack (the warehouse's). `broken` keeps its
name in both places; the table still says whether it happened at the door or on a rack.

```mermaid
flowchart LR
  M["10 ordered, 8 in the box - 2 missing"] --> S["the selling team bears it"]
  B["broken in the box - broken"] --> S
  L["gone from a rack - lost"] --> W["the warehouse bears it"]
```

**The spec.**

| | |
| --- | --- |
| `restock_problem_items.problem_type` | `broken` · **`missing`** |
| `missing` | worked out at accept: `count − received`, when above 0 ([any-warehouse-member-counts-what-arrived](#any-warehouse-member-counts-what-arrived)) |
| `lost` | stays: `restocks.status` (a parcel that never came) and `batch_logs` (gone from a rack) |
| the guard | a receiving problem row never posts to the warehouse's payable |

✅ *(2026-10-09)* [restock.md](./restock.md)'s `problem_type` list now says `broken` · `missing`.

## extra-units-are-added-by-the-selling-teams-edit

> Owner, in chat *(2026-10-09)*: *"for 6d, selling edited again the quantity, and warehouse accepting that. im add field
> `note` in restock_items. so it can be use for note "extra stock" that write manually by team selling"*. It answers
> [restock_clarify Q6d](./restock_clarify.md#question) — *12 arrive in a box of 10* — **instead of** my *accept all 12 at the
> door*.

**The verdict.** More in the box than was ordered is the **selling team's** to record, not the warehouse's to decide: the
selling team edits the line's quantity — 10 to 12 — and writes why in the line's new `note` (*"extra stock"*). The
warehouse then accepts what the line now says. The extra units arrive with an owner's word behind them, not a guess at the
door.

```mermaid
sequenceDiagram
  participant W as warehouse
  participant S as selling team
  participant R as restock line
  W->>W: opens the box - 12, the line says 10
  W->>S: tells the selling team
  S->>R: count 10 to 12, note extra stock
  W->>R: accepts 12
```

**The spec.**

| | |
| --- | --- |
| who adds the extra | the selling team — an edit of the line's `count` |
| `restock_items.note` | 🆕 free text written by the selling team, e.g. *extra stock* |
| the warehouse | accepts the edited line |
| the money | an edit that changes the amount sends the difference ([an-edit-sends-the-difference](#an-edit-sends-the-difference)); free extras change nothing paid |

**What it does NOT settle** — [restock_clarify Q17](./restock_clarify.md#question): the box has usually been signed for by
then, and [a-restock-is-edited-only-while-ongoing](#a-restock-is-edited-only-while-ongoing) refuses an edit once it is
`arrived` · and what accept does when more is typed than the line says.

## a-restock-keeps-its-invoice-reference

> Owner, in [restock.md](./restock.md) §Table Should We Have In Restock *(2026-10-09)*: *"`invoice_ref_id`, its string"* on
> `restocks`, announced in chat beside the tracking-number answer.

**The verdict.** Beside the tracking number that finds the box, a restock keeps the **reference of what was paid** — the
store's invoice or order number — so the selling team can show what the money bought.

```mermaid
flowchart LR
  R["a restock"] --> T["receipt - the resi, finds the box"]
  R --> I["invoice_ref_id - the store's invoice, proves the payment"]
```

**The spec.**

| | |
| --- | --- |
| `restocks.invoice_ref_id` | 🆕 a string — the store's invoice or order number |

**What it does NOT settle:** a parcel whose lines come from **two stores** has two invoices, and the column holds one
([restock_clarify Q18](./restock_clarify.md#question)).

## a-restock-has-one-invoice

> Owner, in chat *(2026-10-09)*: *"for q18, its one invoice, but one invoice can contain different product"*. It answers
> [restock_clarify Q18](./restock_clarify.md#question) — *a parcel from two stores has two invoices* — **against my
> recommendation** of one invoice per line.

**The verdict.** A restock is paid by **one invoice**, and that invoice may list many products. `invoice_ref_id` stays on
`restocks`. A marketplace order is one store's, so in practice a restock's lines share a store — the case my question was
about, a forwarder repacking two stores' orders into one box, is not how these teams buy.

```mermaid
flowchart LR
  I["INV-001 - Toko Melati"] --> R["one restock"]
  R --> A["Kaos Hitam M x 10"]
  R --> B["Kaos Hitam L x 8"]
  R --> C["Celana Chino 32 x 5"]
```

**The spec.**

| | |
| --- | --- |
| `restocks.invoice_ref_id` | one per restock — the store's invoice or order number |
| the invoice | may list any number of products and variations |

**If two stores' goods ever share a box:** they are two restocks, each with its own invoice — see
[a-restock-is-one-parcel](#a-restock-is-one-parcel), which that case would strain.

## the-lines-stay-editable-until-accepted

> Owner, in chat *(2026-10-09)*: *"17a → Recommend: while arrived, the selling team can still change the lines (count,
> total, note) until the warehouse accepts … i follow your recomendation"*. It answers
> [restock_clarify Q17a](./restock_clarify.md#question) as recommended, and widens
> [a-restock-is-edited-only-while-ongoing](#a-restock-is-edited-only-while-ongoing) for the lines.

**The verdict.** Extra units are found when the box is opened — after it has been signed for. So the **lines** stay
editable until the warehouse accepts: the selling team can turn 10 into 12 and say why. What describes the parcel and its
payment — the account, the store, the tracking number — still closes when the box arrives.

```mermaid
stateDiagram-v2
  ongoing --> ongoing: selling team edits anything
  ongoing --> arrived: warehouse signs for the box
  arrived --> arrived: selling team edits the lines - count, total, note
  arrived --> accepted: warehouse accepts
  ongoing --> accepted: warehouse accepts
```

**The spec.**

| editable by the selling team | while `ongoing` | while `arrived` | once `accepted` |
| --- | --- | --- | --- |
| a line's count, total, note | ✅ | ✅ | — |
| the paying account, a line's store, the tracking number | ✅ | — | — |

> 🔄 *(2026-10-09)* **Narrowed** by [a-line-added-after-arrival-names-its-supplier](#a-line-added-after-arrival-names-its-supplier):
> *a line's store* closes for the lines that existed when the box arrived. A line ADDED while `arrived` may name its
> supplier and store.

An edit while `arrived` that changes the amount still sends the difference
([an-edit-sends-the-difference](#an-edit-sends-the-difference)).

## accept-refuses-more-than-the-line-says

> Owner, in chat *(2026-10-09)*: *"17b → Recommend: if staff type more than the line says, accept is refused with "ask the
> selling team to add them". i follow your recomendation"*. It answers [restock_clarify Q17b](./restock_clarify.md#question)
> as recommended.

**The verdict.** The warehouse counts; it does not decide what the selling team owns. If staff count more than a line
says, accept stops and asks for the selling team's edit — so every extra unit enters stock with the owner's word behind it
([extra-units-are-added-by-the-selling-teams-edit](#extra-units-are-added-by-the-selling-teams-edit)).

```mermaid
flowchart LR
  C["staff count - 12 received, the line says 10"] --> R["accept refused"]
  R --> M["ask the selling team to add them"]
  M --> E["selling team edits the line to 12"]
  E --> A["accept goes through"]
```

**The spec.**

| | |
| --- | --- |
| refused when | any line's received count is above its count |
| the message | *"more arrived than ordered — ask the selling team to add them"* |
| received below the count | allowed — the difference is a `missing` row ([a-short-unit-at-the-door-is-missing](#a-short-unit-at-the-door-is-missing)) |

## the-warehouse-cost-is-the-couriers-charge-at-the-door

> Owner, in chat *(2026-10-09)*: *"its actually incidental courrier charge when accepting parcel. but onsite its pay by
> warehouse. so warehouse charge compensation to selling."* It answers what `warehouse_additional_cost` is — the question
> in [the-tables-miss-two-decided-fields](./restock_clarify.md#the-tables-miss-two-decided-fields) — as I had read it.

**The verdict.** `warehouse_additional_cost` is the **courier's incidental charge** when the parcel is handed over. The
warehouse pays it on the spot from its own money, and the **selling team compensates the warehouse** — the goods are
theirs, so the cost of getting them in the door is theirs too. It is not a fee the warehouse earns.

```mermaid
flowchart LR
  K["the courier asks Rp 5.000 at the door"] --> W["the warehouse pays it, on the spot"]
  W --> D["the selling team owes the warehouse Rp 5.000"]
  K --> P["it is part of the goods' landed price"]
```

**The spec.**

| | |
| --- | --- |
| what it is | the courier's incidental charge at handover |
| entered | by the warehouse, at accept |
| paid by | the warehouse, on site |
| borne by | the selling team — it compensates the warehouse (🔄 [balance-posts-the-couriers-debt-from-the-event](#balance-posts-the-couriers-debt-from-the-event)) |
| in the price | yes — [the-couriers-ask-is-in-the-unit-price](../product/context_decision.md#the-couriers-ask-is-in-the-unit-price) |
| one money, five names | `warehouse_additional_cost` here · `cod_fee` in balance ([cod-fee-is-the-couriers-incidental-ask](../balance/context_decision.md#cod-fee-is-the-couriers-incidental-ask)) · `AdditionalWarehouseFee` in product · `incidental_fee` in balance's ledger · `warehouse_ops_fee` in the technical stock design |

**What it does NOT settle** — [restock_clarify Q19](./restock_clarify.md#question): one number or a line per charge, and
whether it sits inside `total`.

🔄 *(2026-11-18)* Widened by the owner: the charge is noted at Tiba or at Terima, final at Terima — [the-courier-charge-is-noted-at-tiba-and-final-at-terima](#the-courier-charge-is-noted-at-tiba-and-final-at-terima). *Entered at accept* above is history; what the charge is stands.

🔄 *(2026-11-18)* Widened by the owner: the charge is noted at Tiba or at Terima, final at Terima — [the-courier-charge-is-noted-at-tiba-and-final-at-terima](#the-courier-charge-is-noted-at-tiba-and-final-at-terima). *Entered at accept* above is history; what the charge is stands.

## the-couriers-charge-stays-out-of-total

> Owner, in chat *(2026-10-09)*: *"no, its outside total"* — to *is the courier's charge inside `total`?* It answers
> [restock_clarify Q19b](./restock_clarify.md#question) as recommended.

**The verdict.** A restock's `total` is what the selling team paid when it raised it — the goods and the agreed shipping —
and it matches the account that paid. The courier's charge at the door was paid by the **warehouse**, later, and is owed
back as its own debt; adding it in would make `total` disagree with the account it came from.

```mermaid
flowchart LR
  S["the selling team's account - at create"] --> T["total Rp 120.000 - goods Rp 100.000 + shipping Rp 20.000"]
  W["the warehouse's cash - at the door"] --> C["the courier's charge Rp 5.000"]
  C --> D["the selling team owes the warehouse Rp 5.000"]
  C -.->|"never added into"| T
```

**The spec.**

| | |
| --- | --- |
| `total` | `subtotal` + `shipment_cost` |
| `warehouse_additional_cost` | outside `total` — its own debt, 🔄 posted by balance from *Restock Accepted* ([balance-posts-the-couriers-debt-from-the-event](#balance-posts-the-couriers-debt-from-the-event)) |
| the landed price | still includes it ([the-couriers-ask-is-in-the-unit-price](../product/context_decision.md#the-couriers-ask-is-in-the-unit-price)) — outside `total`, inside the unit price |

## the-courier-is-paid-once-per-restock

> Owner, in chat *(2026-10-09)*: *"for now, warehouse just can ask once"*. It answers
> [restock_clarify Q19a](./restock_clarify.md#question) — *one number or a line per charge?* — **against my recommendation**
> of cost lines, **for now**.

**The verdict.** A restock carries **one** courier's charge — one amount, entered by the warehouse at accept. If the courier
asks for two things, the warehouse enters them as one sum. *For now*: if several charges per parcel become common, this
becomes a list of lines, and the one amount becomes their sum.

```mermaid
flowchart LR
  K["the courier asks at the door"] --> A["warehouse_additional_cost - one amount"]
  K --> N["its note - what it was for"]
  A --> D["the selling team owes the warehouse"]
```

**The spec.**

| | |
| --- | --- |
| `restocks.warehouse_additional_cost` | one amount per restock, entered at accept |
| its note | **required** when the amount is above 0 — every incidental cost says what it was for ([an-incidental-line-must-say-what-it-was-for](../balance/context_decision.md#an-incidental-line-must-say-what-it-was-for), already decided) |
| *for now* | one charge; a list of lines if several become common |

⚠ [restock.md](./restock.md)'s `restocks` has no column for the note yet.

🔄 *(2026-11-27, owner)* The courier's charge note is optional now: [the-couriers-charge-note-is-optional](../balance/context_decision.md#the-couriers-charge-note-is-optional).

## lines-can-be-added-not-removed-while-arrived

> Owner, in chat *(2026-10-09)*: *"for a,b,d,e follow your recomendation"*. It answers
> [restock_clarify Q20a](./restock_clarify.md#question) as recommended — a question raised by the frontend gap analysis.

**The verdict.** While the box is `arrived`, the selling team may **add** a line — a product that came in the box but was
never ordered, with a note — but never **remove** one. A line that was ordered and is not in the box is `missing`; removing
it would erase the shortfall the supplier owes for.

```mermaid
flowchart LR
  A["arrived - the box is open"] --> X["a product came that was not ordered"]
  X -->|"selling team adds a line, with a note"| L["a new line"]
  A --> Y["a product was ordered and is not there"]
  Y -->|"never removed"| M["the accept writes it missing"]
```

| while `arrived` | |
| --- | --- |
| add a line | ✅ with a note |
| remove a line | ❌ — it becomes `missing` at accept |
| change a line | count, total, note ([the-lines-stay-editable-until-accepted](#the-lines-stay-editable-until-accepted)) |

## a-broken-reason-is-optional

> Owner, in chat *(2026-10-09)*: *"for a,b,d,e follow your recomendation"*. It answers
> [restock_clarify Q20b](./restock_clarify.md#question) as recommended.

**The verdict.** Staff at the door type **how many** are broken; why is optional. A reason helps the selling team claim
against the supplier, but an accept is never held up for one.

```mermaid
flowchart LR
  B["2 broken"] --> OK["accept goes through"]
  N["a reason - box crushed"] -.->|"optional"| B
```

| | |
| --- | --- |
| broken count | required, typed |
| its reason | optional — where it is written is [Q20c](./restock_clarify.md#question) |

## edits-are-in-the-same-trail

> Owner, in chat *(2026-10-09)*: *"for a,b,d,e follow your recomendation"*. It answers
> [restock_clarify Q20d](./restock_clarify.md#question) as recommended, and extends
> [every-status-change-is-logged](#every-status-change-is-logged).

**The verdict.** A restock has **one** history. An edit is a row in `restock_logs` too: the status does not change, and the
description says what did — so *10 → 12, extra stock* sits in the same timeline as *arrived* and *accepted*.

```mermaid
flowchart LR
  C["ongoing to ongoing - created"] --> E["arrived to arrived - Kaos 10 to 12, extra stock"]
  E --> A["arrived to accepted"]
```

| `restock_logs` row | `from_status` | `to_status` | `description` |
| --- | --- | --- | --- |
| a status change | the old status | the new status | why, if given |
| an edit | the current status | the same | what changed |

✅ **Built 2026-11-16.** An edit's trail row keeps the status and now says what changed: every field the edit moved, before
and after, as `restock_log_changes` rows (inventory `00049`) under it, written in the edit's transaction — *Kopi 10 → 12,
“extra stock”* — and served as `RestockLog.changes` by `RestockRequestDetail`; both restock detail pages draw them under
the edit's row (the warehouse's without the purchase's figures). The row's `description` stays the bare *edited*; an edit
written before has no changes stored and reads as it did. Spec: [rpc.md](../../services/inventory_service/rpc.md#what-an-edit-changed--the-trail-rows-changes-built-2026-11-16).

## there-is-no-unplaced-pile

> Owner, in chat *(2026-10-09)*: *"for a,b,d,e follow your recomendation"*. It answers
> [restock_clarify Q20e](./restock_clarify.md#question) as recommended — the current build keeps goods on a rack-less
> *unplaced* pile.

**The verdict.** Every unit in stock is on a placement. Accept always says where the good units go; a warehouse that wants
a staging spot creates a placement for it — *Area Terima* — like any other rack.

```mermaid
flowchart LR
  A["accept"] --> P["a placement - Rak 1, or Area Terima"]
  A -.->|"never"| U["no placement"]
```

| | |
| --- | --- |
| a shelf row without a placement | does not exist |
| a staging area | an ordinary placement |

## three-notes-one-writer-each

> Owner, in chat *(2026-10-09)*: *"for c restock note is note restock related, and in item, its used broken, missing.
> warehouse can wrote on that too"* — then, shown three notes with one writer each: **yes**. It answers
> [restock_clarify Q20c](./restock_clarify.md#question) as recommended.

**The verdict.** A restock carries three notes, and **each has one writer**, so neither team's words can replace the
other's. The selling team writes about the restock and about its lines; the warehouse writes about what was broken or
missing at the door — which is also where [a-broken-reason-is-optional](#a-broken-reason-is-optional)'s reason lives.

```mermaid
flowchart LR
  S["the selling team"] --> R["restocks.note - urgent, for the 10.10 sale"]
  S --> I["restock_items.note - extra stock"]
  W["the warehouse"] --> P["restock_problem_items.note - box crushed"]
```

**The spec.**

| field | written by | about |
| --- | --- | --- |
| `restocks.note` | 🆕 the selling team | the restock as a whole |
| `restock_items.note` | the selling team | one line — e.g. *extra stock* |
| `restock_problem_items.note` | 🆕 the warehouse, at accept | one broken or missing row — optional |

✅ **Built 2026-11-16** — beside the three, the receiving warehouse's own note on the restock as a whole
([the-warehouse-writes-its-own-note](../../technical/frontend/restock_decision.md#the-warehouse-writes-its-own-note)) keeps
one writer too: `restocks.warehouse_note` (inventory `00053`) with its writer and time, written only through
`RestockRequestWarehouseNoteSet` (scoped to the receiving warehouse) and read by both teams. Neither team's write reaches
the other's note — the selling team's edit and note set leave it, and the warehouse's write leaves `restocks.note`.

🔄 **2026-12-01** — the restock's own notes are no longer one per writer: a restock has many notes in `restock_notes`, each added once by its team and never edited, read as one timeline ([a-restocks-notes-are-a-timeline-added-to-never-edited](#a-restocks-notes-are-a-timeline-added-to-never-edited)). The line notes and the broken/missing notes are unchanged.

## the-restock-contract-changes-in-place

> Owner, in chat *(2026-10-09)*: *"1. B"* — asked how the API contract should change for the prototype, between **A** a new
> `warehouse.inventory.v2` restock contract, **B** editing v1 in place, and **C** only adding to v1. **Against my
> recommendation** of A.

**The verdict.** The restock messages in `proto/warehouse/inventory/v1/` are rewritten **in place** to the decided design —
no second version alongside. The prototype is built on them; the backend handlers that no longer fit are stubbed to answer
`Unimplemented` until the backend step rewrites them, so the build stays green while the running app's restock pages wait
for it.

```mermaid
flowchart LR
  P["v1 restock proto - rewritten"] --> G["buf generate - Go and TS"]
  G --> F["the restock pages - prototype in Storybook, stub transport"]
  G --> B["inventory_service restock handlers - Unimplemented until the backend step"]
```

**The spec.**

| | |
| --- | --- |
| where | `proto/warehouse/inventory/v1/restock_request.proto`, and the restock events in `proto/warehouse/events/v1/event.proto` |
| the backend meanwhile | compiles; a handler whose messages changed returns `Unimplemented` |
| the running app | its restock pages fail against the real API until the backend step — the prototype is reviewed in Storybook |
| the branch | `backup/inventory` |

## a-line-added-after-arrival-names-its-supplier

> Owner, in chat *(2026-10-09)*: *"for restock, q21, i follow your recomendation"*. It answers
> [restock_clarify Q21](./restock_clarify.md#question) as recommended — a question raised by the form prototype. It narrows
> [the-lines-stay-editable-until-accepted](#the-lines-stay-editable-until-accepted) for added lines.

**The verdict.** While the box is `arrived`, a line the selling team **adds** may name its supplier and store, through the
same *Connect Supplier Channel* popup ([a-line-connects-to-any-teams-supplier-from-a-popup](#a-line-connects-to-any-teams-supplier-from-a-popup)).
A line that was **stored** before the box arrived keeps its supplier and store closed. The closing rule exists so a line
already raised cannot be re-attributed once the box is in the building; a line that did not exist until now has nothing to
re-attribute — and without this, a product that turned up unordered would be anonymous for good in the supplier report
and in its batch.

```mermaid
flowchart LR
  A["arrived - the box is open"] --> S["a line stored before arrival"]
  A --> N["a line added now - with a note"]
  S -->|"count, total, note"| E1["editable"]
  S -->|"supplier, store"| C["closed"]
  N -->|"count, total, note, supplier, store"| E2["editable until accepted"]
```

**The spec.**

| editable by the selling team while `arrived` | a stored line | a line added while `arrived` |
| --- | --- | --- |
| count, total, note | ✅ | ✅ |
| supplier, store | — | ✅ until accepted |
| remove the line | — | — ([lines-can-be-added-not-removed-while-arrived](#lines-can-be-added-not-removed-while-arrived)) |

| | |
| --- | --- |
| how the server tells them apart | a line in the update with no stored `restock_items` row for its product is new; a stored line whose supplier or store differs from what is stored is refused while `arrived` |
| the edit's trail row | names the added line and, if given, its supplier ([edits-are-in-the-same-trail](#edits-are-in-the-same-trail)) |
| the event | *Restock Accepted* carries each line's supplier and store as usual, so the added line reaches the supplier report |

✅ **Built 2026-11-16** — the edit's trail row: a line added says its name and count, its total, and — when given — its
note, supplier and store ([edits-are-in-the-same-trail](#edits-are-in-the-same-trail)); the selling team's page names the
supplier and store, the warehouse's leaves them out ([the-warehouse-reads-the-box-not-the-purchase](../../technical/frontend/restock_decision.md#the-warehouse-reads-the-box-not-the-purchase)).

## balance-posts-the-couriers-debt-from-the-event

> Owner, in [restock.md](./restock.md) §Restock Accepted Flow *(2026-10-09, 17:28)* — **Balance Service** drawn hearing
> *Restock Accepted* — and confirmed in chat *(2026-10-14)*: *"for 1 yes"*, to *should the courier's debt go through balance
> via the event, as in your diagram?* It **reverses** [the-couriers-debt-is-written-in-the-accept](#the-couriers-debt-is-written-in-the-accept),
> recorded about an hour before the drawing, and answers what that decision left open, *which service's table holds the
> debt*: **balance's**.

**The verdict.** The accept saves the courier's charge and its note **on the restock**, inside its own transaction. After
commit, *Restock Accepted* carries the charge, and balance posts what the selling team owes the warehouse. Inventory never
writes balance's tables, and balance never joins inventory's transaction. Each service keeps its own data (HARD RULE 3).

```mermaid
flowchart LR
  A["accept - one transaction"] --> R["restocks - the charge and its note"]
  A --> B["the batches - their price includes the charge"]
  A -->|"after commit"| E["Restock Accepted - carries the charge"]
  E --> BAL["balance - the selling team owes the warehouse"]
  E --> SUP["supplier - the figures"]
```

**The trade-off, said plainly.** Today's accept posts the debt **in the same commit**: it hands its transaction to
`liability_service` through a port (`PostRestockOutlay` in `restock_request_accept.go`), which works only because both
services share one Postgres. The reversed rule bought that atomicity, and this decision gives it up for independence. A
lost event ([no-outbox-the-publish-is-trusted](../../technical/event_architecture/context_decision.md#no-outbox-the-publish-is-trusted))
now leaves a debt **unposted, but not unrecorded**: the charge is on the accepted restock, so it can be found and posted
again.

**The spec.**

| | |
| --- | --- |
| `restocks.warehouse_additional_cost` and its note | saved by the accept, in its transaction — the record of the charge |
| *Restock Accepted* | 🆕 carries the charge and its note, 0 = none |
| balance (`liability_service` in the build) | on the event, posts the debt — selling team owes the warehouse, an `incidental_fee` ([the-ledger-speaks-the-business-words](../balance/context_decision.md#the-ledger-speaks-the-business-words)) with the note ([an-incidental-line-must-say-what-it-was-for](../balance/context_decision.md#an-incidental-line-must-say-what-it-was-for)); nothing for 0 |
| a redelivered event | posts nothing new — one posting per restock, keyed by the event's id |
| the accept | no longer calls into balance |

**What it does NOT settle** — the warehouse transfer's on-site charge, which was decided *"the same as a restock"*
([the-on-site-charge-is-paid-by-b-at-accept](./warehouse_transfer_decision.md#the-on-site-charge-is-paid-by-b-at-accept)).
Whether it follows is asked in [warehouse_transfer_clarify Q10](./warehouse_transfer_clarify.md#question).
🔄 *(2026-10-15)* **It follows** — [balance-posts-the-transfers-on-site-debt-from-the-event](./warehouse_transfer_decision.md#balance-posts-the-transfers-on-site-debt-from-the-event).

## unit-price-is-line-price-plus-costs-per-unit

> Owner, in [restock.md](./restock.md) §Calculating Price Unit When Restock Accepted *(2026-10-14)*: *Item A: 10 × 10.000
> (100.000)* · *Shipment Cost 2000* · *Warehouse Additional Cost 10.000* → *"(Shipment Cost + Warehouse Additional Cost) /
> all qty count"* = *Additional Unit Price (1.200)* → *Unit Price 11.200* → *"use it in batch unit_price"*.

**The verdict.** A batch's unit price is its **line's own unit price** plus **one unit's share of the restock's costs**:
the freight and the courier's charge, divided by the count of every unit in the restock. Costs are spread **by quantity,
never by value**, and **across the whole restock, not per line**. A cheap unit and a dear one carry the same share.

```mermaid
flowchart LR
  L["line - 10 x 10.000"] --> P["line price_unit 10.000"]
  S["shipping 2.000"] --> C["costs 12.000"]
  K["courier's charge 10.000"] --> C
  C -->|"divided by all qty - 10"| U["1.200 per unit"]
  P --> B["batch unit_price 11.200"]
  U --> B
```

**The spec.**

| | |
| --- | --- |
| the formula | `unit_price = line.price_unit + (shipment_cost + warehouse_additional_cost) ÷ all qty` |
| the goods half | the line's `price_unit`, which is `total ÷ count` ([a-line-is-typed-as-its-total](#a-line-is-typed-as-its-total)): the ORDERED count, after any edit |
| the cost half | the whole restock's costs, one equal share per unit, so a two-line restock of 10 + 5 units gives each of the 15 the same share |
| the courier's charge | inside it, as decided ([the-couriers-ask-is-in-the-unit-price](../product/context_decision.md#the-couriers-ask-is-in-the-unit-price)) |
| it answers | [technical stock Q3](../../technical/stock/design_clarify.md#question): `ProductQtyCount` is the whole restock, by quantity |

**What it does NOT settle** — whether *all qty* counts the units broken or missing at the door. The example has none, so it
cannot show it. That, and what a problem row is then worth, is [restock_clarify Q22](./restock_clarify.md#question), now
narrowed to two answers.

## all-qty-is-every-unit-ordered

> Owner, in chat *(2026-10-14)*: *"b"*, to [restock_clarify Q22](./restock_clarify.md#question): *by "all qty count", did you
> mean every unit ordered (B), or every unit that arrived good (C)?* **Against my last recommendation**, which leaned C.

**The verdict.** The cost share in
[unit-price-is-line-price-plus-costs-per-unit](#unit-price-is-line-price-plus-costs-per-unit) is divided by **every unit
ordered**, so every unit carries the same landed unit price, good or not. A unit broken or missing at the door is then a
problem row at that **landed** price, freight included, and the selling team's loss at the door is one figure. Every rupiah
paid lands on a batch or on a problem row, even when nothing arrives good.

```mermaid
flowchart LR
  P["Rp 112.000 paid - 10 ordered"] --> U["landed unit price 11.200"]
  U --> B["batch - 7 good at 11.200 = 78.400"]
  U --> D["problem rows - 1 broken + 2 missing at 11.200 = 33.600 - the selling team's"]
```

**The spec.**

| | |
| --- | --- |
| *all qty* | the sum of every line's `count` at accept, after any edit, including a line added while `arrived` |
| a batch's unit price | `line.price_unit + (shipment_cost + warehouse_additional_cost) ÷ all qty` |
| a problem row's price | the same landed unit price as its line's batch ([the-problem-price-is-filled-by-the-system](#the-problem-price-is-filled-by-the-system), formula changed) |
| nothing arrives good | no batch. The problem rows carry the whole amount paid |
| a supplier refund of the goods | lands on the problem rows. The freight that carried them stays the selling team's |
| a good unit later broken or lost on a rack | the warehouse's, paid at that batch's unit price through liability ([the-warehouse-payable-is-broken-and-lost](../balance/context_decision.md#the-warehouse-payable-is-broken-and-lost)) — a separate event from the door |

| worked: Item A × 10 at 10.000, shipping 2.000, courier's charge 10.000; 7 good, 1 broken, 2 missing | |
| --- | --- |
| batch | 7 × 11.200 = 78.400 |
| problem rows | 3 × 11.200 = 33.600 |
| sum | **112.000**, the amount paid |

**It answers** [product Q2](../product/context_clarify.md#question): `AllProductQtyRestock` is the ordered quantity.
**It changes the build:** `features/restock/counting.ts` and the accept handler take the goods half from the line's
`price_unit` and divide the costs by every ordered unit. Both divide by good units today.

## the-decided-ledgers-come-before-the-restock-accept

> Owner, in chat *(2026-10-14)*: *"a"*, to *how to unblock the accept: (a) switch everything over first, then build
> restock on the new ledgers, or (b) build the accept on today's stock tables and move it in the switch-over?* **Against
> my recommendation** of b. It matches the transfer's
> [the-decided-ledgers-come-before-the-transfer](./warehouse_transfer_decision.md#the-decided-ledgers-come-before-the-transfer).

**The verdict.** Restock's accept is not rebuilt on today's stock tables (`stock_levels`, `stock_movements`,
`stock_batches`, `stock_shelf_batches`). It writes the DECIDED model: one `restock` row in `inventory_transactions`, one
batch per line with good units in the batch ledger, and the good units on their racks in the placement ledger
([accept-is-one-transaction-then-an-event](#accept-is-one-transaction-then-an-event)). That model is built, and every stock
reader and writer moved onto it, **before** the accept is. Stock never lives in two places.

```mermaid
flowchart LR
  Q["the ledgers' open questions answered"] --> L["the ledgers built"]
  L --> M["every stock reader and writer moved off today's tables"]
  M --> A["the restock accept"]
  M --> T["the transfer's two legs"]
```

**The spec.**

| | |
| --- | --- |
| the accept | `PostRestock`: a `restock` transaction, one batch per line with good units at the landed price ([all-qty-is-every-unit-ordered](#all-qty-is-every-unit-ordered)), the placement rows, the problem rows |
| order of work | the ledgers' open questions → the ledgers → the switch-over → the accept |
| meanwhile | today's accept handler stays as it is, and the running app's restock pages stay broken against the real API ([the-restock-contract-changes-in-place](#the-restock-contract-changes-in-place)) |
| the ledger questions that touch the accept | [context 14a, 14h](./context_clarify.md#question) · [ledger template Q3, Q4](../../technical/ledger/mutation_and_ledger_clarify.md#question) · [technical stock Q5, Q6](../../technical/stock/design_clarify.md#question) |

**What it does NOT settle** — whether the parts of restock that write no stock (its own tables, Create, Update, Cancel,
Arrive, MarkLost, the trail, the events) are built before the switch-over or with the accept.

🔄 *(2026-10-15)* **No switch-over is staged.** Nothing is in production, so the ledgers replace today's stock tables
outright and no data is carried ([no-switch-over-the-ledgers-replace-todays-tables](../../technical/stock/design_decision.md#no-switch-over-the-ledgers-replace-todays-tables)).
The order of work is now: the ledgers' open rules → the ledgers → the accept. Each other reader and writer moves onto the
ledgers when its own feature is built on them.

## a-box-nobody-raised-comes-in-by-the-teams-restock

> Owner, in chat *(2026-10-14)*: *"do it all"*, to *Q23: b?*, after I moved Q23's recommendation to the rule the owner had
> already given opname ([a-unit-never-stocked-here-comes-in-by-restock](./opname_decision.md#a-unit-never-stocked-here-comes-in-by-restock)).
> It answers [restock_clarify Q23](./restock_clarify.md#question), carried over from context Q3.

**The verdict.** Goods come in one way: the selling team's restock. A box that arrives with no restock in the system is
not signed for and not counted. Staff tell the team named on the label, outside the system; the team creates the restock;
the warehouse signs for the box and accepts it as usual. The same rule as a unit found on a rack that its team never had
here, so *who creates a restock* stays the selling team, everywhere.

```mermaid
flowchart LR
  B["a box at the door - no restock found"] --> T["staff tell the team on the label"]
  T --> R["the team creates the restock"]
  R --> S["warehouse signs - arrived"]
  S --> A["warehouse accepts - batch, racks"]
```

**The spec.**

| | |
| --- | --- |
| the box, until the team acts | not signed for, not stock, no record. It waits physically |
| the restock | created by the selling team, as always ([the-warehouse-signs-and-accepts-the-team-does-the-rest](#the-warehouse-signs-and-accepts-the-team-does-the-rest)), naming its paying account |
| then | signed for and accepted as any restock — its problems at the door are the team's |
| withdrawn | my *the warehouse signs it as an `arrived` restock*, which bent who creates a restock and when the account is named |

## the-restock-prototype-is-accepted

> Owner, in chat *(2026-10-15)*: *"for 1 i accept it"*, to the first row of *what holds the full build*: *design_accept on
> the 7 restock screens in Storybook*. It is the lifecycle's design_accept
> ([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)).

**The verdict.** The prototype is the design: the seven restock pages and `RestockRequestService` as they stand on branch
`backup/inventory` on 2026-10-15, including the decided price
([all-qty-is-every-unit-ordered](#all-qty-is-every-unit-ordered)) that the screens took that day. The contract is accepted
WITH the screens ([contract-accepted-with-the-screens](../../development_lifecycle_decision.md#contract-accepted-with-the-screens)),
so a change to it from here on is a new pass, not an amendment.

```mermaid
flowchart LR
  P["prototype - seven screens and the contract"] -->|"design_accept, 2026-10-15"| B["backend analysis"]
  B --> N["the parts that write no stock"]
  B --> L["the ledgers and the switch-over"]
  L --> A["the accept"]
```

**The spec.**

| | |
| --- | --- |
| accepted | `frontend/src/pages/restock-*` (accept, labels, request-form, selling, selling-detail, warehouse, warehouse-detail), `features/restock/`, and `proto/warehouse/inventory/v1/restock_request.proto` |
| already known, accepted as planned | the rack lock: the accept's rack picker refuses a rack whose product is being counted ([a-lock-stops-sales-and-cancels-too](./opname_decision.md#a-lock-stops-sales-and-cancels-too)) — one contract field, planned in the state report |
| the pending marks | each one is removed by the backend step that stores its field |
| a contract change after this | a new pass through the screens, not a quiet edit |
| next | backend analysis; the accept is ordered by [the-decided-ledgers-come-before-the-restock-accept](#the-decided-ledgers-come-before-the-restock-accept) |

## restocks-non-stock-parts-come-before-the-switch-over

> Owner, in chat *(2026-10-15)*: *"for 1,2 yes"*, the second to *build the non-stock parts now, or wait and build restock all
> at once?* As recommended. It settles what
> [the-decided-ledgers-come-before-the-restock-accept](#the-decided-ledgers-come-before-the-restock-accept) left open.

**The verdict.** Everything in restock that writes no stock is built now. Only the accept waits for the ledgers and the
switch-over. The selling team can raise, edit, cancel and give up on restocks, and the warehouse can sign for boxes, in
the running app before the accept exists on the ledgers.

```mermaid
flowchart LR
  N["now - tables, Create, Update, Cancel, Arrive, MarkLost, the trail, the events"] --> R["restock usable up to arrived"]
  S["after the switch-over - the accept on the ledgers"] --> F["restock complete"]
  R --> F
```

**The spec.**

| | |
| --- | --- |
| built now | restock's own migrations (every decided field, `restock_logs`), Create, Update, Cancel, Arrive, MarkLost, Detail, List, the duplicate-product guard, *Restock Created / Updated / Cancelled* to the financial account, `SupplierChannelByIds` |
| the accept meanwhile | today's handler keeps writing today's stock tables, adapted only enough to read and write restock's new columns |
| after the switch-over | the accept on the ledgers, at the decided price, and balance's subscriber for the courier's debt |

🔄 *(2026-10-15)* *"After the switch-over"* now reads *once the ledgers exist*: no switch-over is staged
([no-switch-over-the-ledgers-replace-todays-tables](../../technical/stock/design_decision.md#no-switch-over-the-ledgers-replace-todays-tables)).

## a-restock-carries-only-the-teams-own-products

> Owner, in chat (2026-10-16): *"a"* — to *"may a selling team restock a product that another team owns?"*, raised while
> building the accept on the ledgers, with option **a**: no, a restock carries only the team's own products.

**The verdict.** A restock is the owning team bringing **its own** goods into a warehouse. Create and update refuse a line
on a product the team does not own, so every unit in stock has exactly one owner: the batch's team
([a-batch-carries-its-owner](./warehouse_transfer_decision.md#a-batch-carries-its-owner)) and the rack row's team
([one-shelf-row-per-product-per-placement](./context_decision.md#one-shelf-row-per-product-per-placement)) are the same
team, the product's. A team that sells another team's product borrows it at order time, with the markup.

```mermaid
flowchart LR
  M["Melati creates a restock"] --> Q{"each product owned by Melati?"}
  Q -->|"yes"| OK["created"]
  Q -->|"Sinar's, or unknown"| X["refused - a restock carries only the team's own products"]
  OK --> A["accept - batch and rack row both Melati's"]
```

**The spec.**

| | |
| --- | --- |
| checked by | create and update, before any transaction, asking product_service (`ProductByIds`) through inventory's `ProductOwners` port |
| a product of another team, or one that exists nowhere | refused, `InvalidArgument`, naming the product |
| the ledgers | `batches.team_id` = `product_placements.team_id` = the product's owner, always |
| selling another team's product | an order's borrowed line, at the markup — never a restock |
| what it retires | the old opname test *"a shortfall splits across owners"*: two owners of one product on one shelf cannot happen |

---

## the-restocks-warehouse-opens-its-label-photo

> In chat *(owner, 2026-11-04)* — *"B"*, as recommended, to: may the warehouse open a restock's label photo?

**The verdict.** The warehouse a restock is going to may open its label photo (`receipt_file`), to match the box at its door. The server checks the restock is the caller warehouse's and hands back a signed link minted from document_service's own table — the shape of [a-warehouse-prints-the-labels-of-orders-it-ships](../../technical/frontend/warehouse_order_list_decision.md#a-warehouse-prints-the-labels-of-orders-it-ships)'s `OrderLabels`. No file is shared; any other warehouse still cannot open it. The selling team keeps opening it as the file's owner.

| | |
| --- | --- |
| who | the restock's own warehouse — its Owner, Admin and Staff |
| how | an inventory read checks `warehouse_id = caller`, then an in-process document seam signs the link |
| not chosen | a `document_shares` row at upload (C); seller-only (A) |

⛔ Not built — the warehouse's restock detail reads *"Attached — only the selling team can open it"* today.

✅ **Built 2026-11-04.** `RestockRequestService.RestockReceiptPhoto` (`inventory_v1/restock_receipt_photo.go`) checks `warehouse_id = team_id`, then `NewRestockPhotoLinker` → `document_v1.LabelURL` signs the link (the photo is an `order_receipt` upload, owner = the restock's selling team). Tests `restock_receipt_photo_test.go`, `restock_photo_linker_test.go`; story `TheWarehouseOpensTheLabelPhoto`; e2e *Restock detail: the warehouse's staff opens the seller's label photo*.

---

## the-courier-charge-is-noted-at-tiba-and-final-at-terima

> Owner (Heri), in chat (2026-11-18): *"arrived can set that, and can edited too in accept stock"* — option A, as recommended — to: should the courier's charge typed at Tandai Tiba be kept? A: kept — saved and shown on both restock pages, Terima opens with it filled in, Terima stays final (its figure replaces the Tiba one) and the money moves only at Terima; B: the charge at Terima only, the field removed from the Tiba dialog; C: as it is, typed at Tiba and thrown away. Asked as confirm-or-reverse of [the-warehouse-cost-is-the-couriers-charge-at-the-door](#the-warehouse-cost-is-the-couriers-charge-at-the-door) (*entered at accept*) against [the-cod-can-be-noted-when-the-box-arrives](../../technical/frontend/restock_decision.md#the-cod-can-be-noted-when-the-box-arrives) (*"ongkir cod bisa keduanya"*, 2026-11-04).

**The verdict.** The courier's charge at the door — its amount and its note — can be **set when the box is signed for (Tiba)** and **edited at Terima**. What Tiba sets is kept on the restock and shown; Terima opens with it and its figure is final, replacing Tiba's, never adding to it ([the-courier-is-paid-once-per-restock](#the-courier-is-paid-once-per-restock)). The money — the selling team owing the warehouse — still moves only at Terima: a box signed for and then lost or cancelled moves none. [the-warehouse-cost-is-the-couriers-charge-at-the-door](#the-warehouse-cost-is-the-couriers-charge-at-the-door) is widened from *entered at accept* to *noted at Tiba or at Terima, final at Terima*; what the charge IS is unchanged. ⛔ Not built — backlog #76.

✅ **Built 2026-11-18** (backlog #76). `RestockRequestArrive` takes the charge, its note and the photo of its slip — optional, under Terima's rules (a note once above 0, the slip only with a charge) — and keeps them on the restock in the columns Terima writes, under the sign's own lock. Both restock pages show a noted charge as they show Terima's, its line saying it is noted — final at Terima, owed from then *(Not asked — the build's default)*. Terima opens with the charge, its note and its slip, still open to change, and what it sends REPLACES Tiba's — untouched, changed or removed. No money at Tiba: the sign publishes nothing, the debt is posted only from *Restock Accepted* with Terima's figure, and a box signed for can no longer be lost or cancelled (both ongoing-only). Pinned by Go `restock_request_arrive_charge_test.go` (kept and read back by both sides, Terima's validation, no money, Terima's figure replaces Tiba's, posted once or dropped, a late lost box, refused on a counted box) and `TestRace_RestockArriveCharge_TerimasFigureWinsWhenItCommitsLast`; spec in [rpc.md](../../services/inventory_service/rpc.md#restockrequestarrive--the-couriers-charge-noted-at-tiba-built-2026-11-18).

---

## a-restock-tag-is-system-or-custom

> Owner (Heri), in chat (2026-11-18): *"can we add that feature ? so restock have tag and can filter in list"*, then — asked whose tags they are and who sees them (A the selling team's own; B shared with the warehouse; C a set per side) — he answered with their kinds instead: *"tag have type, 1. `system` 2. `custom`, `system` is special tag that owned by system. and custom is freely created by user."*

**The verdict.** A restock can carry **tags**, and the restock list **filters by tag**. A tag has a **type**:

- **`system`** — a special tag **owned by the system**: the system defines it; users do not create or edit it.
- **`custom`** — created **freely by a user**.

*(Not decided yet: which system tags exist and when each is put on; whose custom tags they are and who sees them. Asked next.)* ⛔ Not built — backlog row *Restock tags*.

🔄 *(2026-11-18, minutes later)* The open points are answered in [custom-tags-are-shared-system-tags-are-the-admins-and-the-apps](#custom-tags-are-shared-system-tags-are-the-admins-and-the-apps).

✅ Built 2026-11-18 — tables `tags` (type `system` / `custom`) and `restock_tags` (inventory migration 00055, database-schema.md); a restock's reads carry its `tags`, and the list's filter `tag_ids` (any of) sits in `restockListScope`, so the rows, the selling statistics and the export narrow alike (inventory rpc.md *Restock tags*; `restock_request_tag_filter_test.go`, the stat matrix test).

---

## custom-tags-are-shared-system-tags-are-the-admins-and-the-apps

> Owner (Heri), in chat (2026-11-18): *"tag is globally unique and can use all accross team. except `system`, its only for admin related and app/scheduler/task in sytem"* — to: whose custom tags are they and who sees them? A (recommended) each team makes its own, each sees and filters only its own, as [three-notes-one-writer-each](#three-notes-one-writer-each); B only the selling team has custom tags; C shared — both sides see the same tags on a restock and both can add them. His answer is closest to C, against my recommendation.

**The verdict.** Follows [a-restock-tag-is-system-or-custom](#a-restock-tag-is-system-or-custom).

- A tag's name is **unique across the whole app** — one tag list, not one per team.
- A **custom** tag, once made by any user, can be **used by every team**; a restock's tags are the restock's, seen and filtered on the seller's and the warehouse's lists alike.
- A **system** tag is only for **admins** (the app's Root / Administrator) and the **app's own processes** — scheduler, tasks: only they make one or put it on or take it off; a team's user sees it, filters by it, and cannot change it.

*(Not asked — the build's defaults, shown in the prototype for the accept: no system tag is made up front — an admin makes one, and each app task names its own when that task is built; a team's user who may edit the restock may tag it.)* ⛔ Not built — backlog #87.

🔄 *(2026-11-18)* **Settled in chat — who renames or deletes a tag.** Owner: *"A"*, as recommended — to: who may rename or delete a custom tag, since one shared list means deleting it strips it from every team's restocks? A: any user who may edit a restock puts a tag on it or takes it off; only **admins** rename or delete a tag in the shared list — the same people who manage system tags; B: whoever made a custom tag may rename or delete it, for every team; C: never renamed or deleted, only taken off restocks. So a team's user **makes** a custom tag and **puts it on / takes it off** a restock it may edit; **renaming and deleting** a tag in the list is the admins' alone.

🔄 *(2026-11-18)* The build's default *no system tag is made up front* no longer holds: the **problem tag** is a system tag the app makes and puts on at Terima — [a-restock-problem-is-a-system-tag](#a-restock-problem-is-a-system-tag).

✅ Built 2026-11-18 — one app-wide `tags` table, the name unique on `lower(name)` after trim and space-fold: making a name that exists, in any case, answers that tag — never a twin (race-tested). `RestockTagCreate` (a custom tag) for every team role that may tag; `RestockTagSystemCreate`, `RestockRequestSystemTagAdd` / `Remove`, `RestockTagRename` and `RestockTagDelete` (it comes off every restock) for Root / the Administrator only; `RestockRequestTagAdd` / `Remove` from either side of the restock, every role but a monitor, in every status; another team's restock is NotFound. Tests `restock_tag_create_test.go`, `restock_tag_admin_test.go`, `restock_request_tag_add_test.go`, `restock_tags_race_test.go`.

🔄 *(2026-11-20)* **Per domain.** Owner: *"no tag have specific domain, order have own, and restock have own"* — [orders-have-their-own-tag-list](../order/context_decision.md#orders-have-their-own-tag-list). *App-wide* above means **the restock domain's one list** for every team: unique within restock tags; orders keep a list of their own.

---

## a-restock-problem-is-a-system-tag

> Owner (Heri), in chat (2026-11-18): *"tagging system is connected about problem on restock, problem is tag system, not a new status"* — after the agent showed a restock's five statuses (none for a problem; missing / broken units are problem items written at Terima, the restock still Diterima) and he parked the problem rows (*"problem in restock still lack of context, i will write in bussiness/custom_shipping"*), then asked for tags ([a-restock-tag-is-system-or-custom](#a-restock-tag-is-system-or-custom), [custom-tags-are-shared-system-tags-are-the-admins-and-the-apps](#custom-tags-are-shared-system-tags-are-the-admins-and-the-apps)).

**The verdict.** A restock's **problem is a `system` tag, not a new status**: when Terima records missing or broken units (the problem items), the **app** puts the problem tag on; the restock stays **Diterima**. A team's user sees it and filters by it, and cannot put it on or take it off. The restock list filtered by it is the problem list of his checklist (*list problem restock — restock listed with missing and broken count*, [inventory/restock.md](../../acceptances/inventory/restock.md)).

*(Not decided yet: one tag per problem kind or one problem tag — asked next; when it comes off — with the problem's solution, whose context the owner is writing in `docs/business/custom_shipments`; whether a lost restock — already its own status, Hilang — carries a tag too.)* ⛔ Not built — backlog #87.

🔄 *(2026-11-18)* **Settled in chat — one tag per kind.** Owner: *"A"*, as recommended — to: one problem tag, or one per kind? A: two system tags, **Barang kurang** (missing) and **Barang rusak** (broken), matching the two problem types Terima records — a restock with both kinds carries both; B: one system tag *Bermasalah* for any problem, the row showing the missing and broken counts. So Terima puts **Barang kurang** on when it records missing units and **Barang rusak** when it records broken ones.

✅ Built 2026-11-18 — migration 00055 seeds *Barang kurang* (`app_task` `restock.problem.missing`) and *Barang rusak* (`restock.problem.broken`), locked for everyone, admins included (never put on, taken off, renamed or deleted by hand — FailedPrecondition); `RestockRequestAccept` puts them on in its own transaction when it records missing / broken units, and the migration's data step tags the restocks already accepted with problem rows the same way (0 rows on the test database). When they come off stays undecided. Test `restock_request_accept_tags_test.go`.

✅ Built 2026-11-19 — the problem list's counts (backlog #89): every accepted row on both restock lists carries its missing and broken units (`RestockRequestList`, one grouped statement per page), so the list filtered by *Barang kurang* + *Barang rusak* reads *kurang N · rusak N* on each row. Test `restock_request_list_problems_test.go`.

✅ Built (phase 1, backend) 2026-11-20 — the problem tags come off at *Tandai Selesai* (`RestockRequestSettle`, backlog #101) and go back on when an inbound reshipping's Terima finds short (*Barang kurang*) or broken (*Barang rusak*) units on a received restock ([a-restock-problem-is-settled-by-resolution-rows](#a-restock-problem-is-settled-by-resolution-rows)); still never by hand. Tests `restock_request_settle_test.go`, `custom_shipment_receive_test.go`.

---

## a-restock-problem-is-settled-by-resolution-rows

> Owner (Heri), in his doc [restock.md](./restock.md) §*Table Should We Have In Restock* (2026-11-20, edited 12:57), item 4: *"Table `restock_resolutions` — Field that must have: `id` as primary key, `restock_id`, `resolution_type`, `note`, `created_at`. Field `resolution_type` is contain: `refund`, `return`, `reshipping`"* — written while the agent asked how a restock problem is settled (A a *Catat solusi* per unit: refund / sent again / written off; B one solution for the whole restock; C a note only). His edit answers it in his own words.

**The verdict.** A problem restock is settled by **resolution rows** on the restock (`restock_resolutions`): each row has a **type** — `refund`, `return` or `reshipping` — a **note** and its time; a restock can have **several**, so one restock may be settled partly one way and partly another. It applies to the restocks with problems ([a-restock-problem-is-a-system-tag](#a-restock-problem-is-a-system-tag)).

*(Not decided yet, asked one at a time: what `return` and `reshipping` each mean; whether a `refund` carries its amount and the account it goes into — the checklist has *operational account balance increases by refund*; whether a row names its units, so *2 missing left* can be known; when the problem tag comes off; whether a lost restock takes resolutions too.)* ⛔ Not built.

🔄 *(2026-11-20)* **Settled in chat — what `return` and `reshipping` mean.** Owner: *"A"*, as recommended — A: **`return`** = the team sends the goods back to the supplier (the usual *retur*; the custom-shipment parcel already built — the custom-shipments draft's *"Reshipping Restock back to supplier"* is a `return`); **`reshipping`** = the supplier sends the goods again, arriving as a new restock linked to this one; B: the reverse, as the custom-shipments draft words it; C: his own words. So: `refund` — money comes back; `return` — goods go back to the supplier ([a-custom-shipment-is-a-parcel-that-is-not-an-order](../custom_shipments/context_decision.md#a-custom-shipment-is-a-parcel-that-is-not-an-order)'s reship parcel); `reshipping` — the supplier sends them again, as a new restock that names this one.

🔄 *(2026-11-20)* **Settled in his doc — a refund carries its amount.** Owner, in chat: *"i added refund_amount in table `restock_resolutions`"* (restock.md, edited 13:01) — to: does a `refund` carry its amount and the account it goes into? (A yes, posted to the account the way a cancelled restock's money comes back; B a note only.) So a resolution row carries **`refund_amount`**, and the refund **raises the account's balance and shows in its history** (the checklist's rows), posted from inventory's event as every restock money row is ([restock-is-never-typed-by-hand](../financial_account/context_decision.md#restock-is-never-typed-by-hand)). ⚠ My reading — the table names no account: the refund goes back into **the restock's own paying account** ([a-restock-names-its-paying-account](#a-restock-names-its-paying-account)), as a cancel's money does; the owner may correct it.

🔄 *(2026-11-20)* **Settled in chat — the refund names its account.** Owner: *"and "does a refund carry its amount and the account it goes into?" yes, A"* — so a `refund` row carries **its amount and the account it goes into** (the agent's ⚠ reading above — *always the restock's own paying account* — is corrected: the account is the row's own). *(Not asked — the build's default: the picker opens on the restock's paying account; any of the team's accounts may be chosen.)*

🔄 *(2026-11-20)* **How a `return` and a `reshipping` travel.** Both ride a custom shipment — a `return` out to the supplier, a `reshipping` in from it (owner *"B"*, against my recommendation of a new linked restock) — joined to the restock and its resolution row by `restock_custom_shipments`: [a-suppliers-reshipping-comes-in-as-a-custom-shipment](../custom_shipments/context_decision.md#a-suppliers-reshipping-comes-in-as-a-custom-shipment).

🔄 *(2026-11-20)* **Settled in chat — a resolution names no units.** Owner: *"B, and restock can create multiple resolution"* — **against my recommendation** (A: each row names the product and count it settles, so *"2 missing left"* is known and the tag comes off when nothing is left); B: no units — a resolution is for the whole restock, and **the seller marks the restock settled** when it is done. So a resolution row names **no product and no count**; a restock takes **as many resolution rows as it needs**; it stays a problem restock until the **selling team marks it settled**, and then its problem tags (*Barang kurang* / *Barang rusak*) come off. Who records them: the selling team's roles — the checklist's `selling:all` ([inventory/restock.md](../../acceptances/inventory/restock.md) §resolve). ⚠ The checklist's row 37 then *"restock stays listed with 2 missing left"* reads a count the app will not keep — the restock stays listed until it is marked settled; the row's wording is the owner's to change.

🔄 *(2026-11-20)* **Settled in chat — a lost restock takes resolutions too.** Owner: *"A"*, as recommended — A: a **Hilang** restock takes the same resolution rows — `refund` (amount and account) and `reshipping` (an inbound parcel) — but no `return`, since nothing arrived to send back; it is listed under the Hilang tab until the seller marks it settled (the checklist's rows 35 and 38: the platform's refund, part refunded and the rest resent); B: no, a lost restock stays Hilang and its refund is handled outside the app. So **problem restocks (Diterima with problem tags) and lost restocks (Hilang) both take resolutions**, `return` only on a received one.

🔄 *(2026-11-20)* **Settled in chat — a settled restock still takes resolutions.** Owner: *"A"*, as recommended — to: after *Tandai Selesai*, can a resolution still be recorded (e.g. the supplier's refund arrives a week later)? A: yes — *Catat Resolusi* stays open on a settled restock, so a late refund still reaches its account; the restock stays *Selesai* and its tags stay off; B: no, settling closes the section (the prototype's draw). So **a settled restock keeps taking resolution rows**; recording one leaves it settled.

🔄 *(2026-11-20)* **Settled in chat — a late shortfall reopens a settled restock.** Owner: *"A"*, as recommended — to: a reshipping that arrives short or broken AFTER the restock was marked settled — does the restock become a problem again? A: yes — the matching tag goes back on (*Barang kurang* for short, *Barang rusak* for broken), the restock returns to the problem list until the seller marks it settled again; B: it stays settled, the parcel's row shows the count (the prototype's draw). So **an inbound parcel's Terima that writes short or broken units reopens its restock**: the tag of each kind found goes back on and *Selesai* is lifted until the seller settles it again.

✅ Built (phase 1, backend) 2026-11-20 — backlog #101: migration `00060` (`restock_resolutions` with the owner's columns + `finance_account_id`, who and the form's key; the settled mark on `restocks`; `restock_custom_shipments`); `RestockResolutionCreate` (refund / return / reshipping, on a received restock carrying a problem tag, a lost one — no return — or a settled one, which stays settled) and `RestockRequestSettle` (the mark, the problem tags off), the selling team's (`selling:all`); a REFUND posts INTO its account through `RestockRefunded` (event 413) on the cancel's path; a short or broken inbound Terima reopens the restock (the mark lifted, the tags back on a received one). Detail carries the rows and the mark, the list the count, the mark and a `settled` filter (the Hilang tab = lost + unsettled). The screens are phase 2. Docs: [rpc.md](../../services/inventory_service/rpc.md#restock-resolutions-and-the-inbound-parcel-backlog-101-p1--backend-built-2026-11-20). Tests `restock_resolution_create_test.go`, `restock_request_settle_test.go`, `custom_shipment_receive_test.go`, race `restock_resolution_race_test.go`, end to end `backend/cmd/app_development/restock_resolutions_test.go`.

🔄 *(2026-11-20)* **The restock's history keeps every settle and reopen** — owner *"A"* ([the-restock-resolutions-prototype-is-accepted](../../technical/frontend/restock_decision.md#the-restock-resolutions-prototype-is-accepted) 🔄): each resolution, each *Tandai Selesai* and each reopen by a short or broken reshipping is written into the restock's history as it happens, so a restock settled, reopened and settled again shows all three.

🔄 *(2026-12-21)* **The ⚠ on the checklist's row is closed.** Owner *"A"*, as recommended (backlog #502 — keep the decisions, reword the rows that go against them): the then *"restock stays listed with 2 missing left"* (row 37 above, given 82 of [inventory/restock.md](../../acceptances/inventory/restock.md#resolve) today) now reads *⛔ replaced by this rule: restock stays on the problem list with its 5 missing until the seller marks it settled*, ⬜ until the tester's spec checks the new words; the given keeps its *2 not settled yet*. The section's 📝 note no longer says a restock leaves the problem list once every unit is covered.

---

## the-supplier-popup-points-to-create-supplier-when-none-exists

> Owner (Heri), in `default`'s desktop chat (2026-11-27): *"B"*, **against my recommendation** — to: a supplier is optional on a restock and the popup lists every team's suppliers ([a-line-connects-to-any-teams-supplier-from-a-popup](#a-line-connects-to-any-teams-supplier-from-a-popup)), so when does the helper show? A (recommended): when the team has none of its own — a line in the supplier box, *Buat supplier* for the owner and admin, *ask your owner or admin* for CS; B: only when the popup is empty — no supplier anywhere; C: make a supplier required on every restock. Asked after his three new acceptance scenarios (`default` desktop chat): *"login in selling · dont have supplier · open restock create page → there helper to navigate to create supplier first"*; *"dont have finance account · open restock create page → there helper to navigate to finance account and mark to operational first"*; *"warehouse dont have any placement · staff accept restock and open accept page → there helper to navigate to create placement first"*. None exists today: the supplier popup says only *Belum ada supplier.*, the account box *Belum ada akun operasional — minta admin menandainya* with no link, the placement picker is just empty.

**The verdict.** The restock form's supplier popup shows a **helper to Create Supplier only when it has nothing to list** — no supplier in any team. A team without a supplier of its own, while other teams' are there, sees no helper: it picks one of theirs or leaves the line without one. A supplier stays optional.

*(Not asked — whether CS, who cannot create a supplier ([supplier manage](../../acceptances/supplier/manage.md)), gets the link too or a line naming who can. The acceptance row (restock.md given 15) is written for `selling:all`, the link for CS too, as he chose for the racks link ([the-accept-page-points-to-the-racks-page](#the-accept-page-points-to-the-racks-page)) — shown to him, not answered.)* ⛔ Not built — backlog #144.

✅ Built 2026-11-27 (#144) — screens only: with NOTHING to list (no supplier in any team, no search typed) every supplier popup of the restock form — the card's *Pilih Supplier* and each product's — says *Belum ada supplier.* and links to the suppliers page (*Buat Supplier* ↗, a new tab) for every selling role, CS included; a team with only other teams' suppliers sees them listed and no helper. Back on the form the popup reads its list again ([a-helper-link-opens-a-new-tab](#a-helper-link-opens-a-new-tab)). `components/pickers/SupplierChannelPicker.tsx` (`createSupplierHref`), `pages/restock-form/components/SupplierBox.tsx`; stories `pages/restock-form/stories/Helpers.stories.tsx` (*Supplier · …*). ⚠ Not built: the acceptance then *restock created without a supplier* (given 15) — the form still requires a supplier on every product ([the-checks-run-products-warehouse-account-resi](../../technical/frontend/restock_decision.md#the-checks-run-products-warehouse-account-resi)); reported for the owner's word, not changed by this slice.

✅ Built 2026-11-27 (#144, the rest) — *a supplier stays optional*: the restock form no longer requires a supplier on a product line (given 15's *restock created without a supplier*); the older form check is marked 🔄 at [the-checks-run-products-warehouse-account-resi](../../technical/frontend/restock_decision.md#the-checks-run-products-warehouse-account-resi).

🔄 2026-12-01 — narrowed by the owner's later word [the-my-supplier-tab-links-to-create-supplier-when-empty](#the-my-supplier-tab-links-to-create-supplier-when-empty): in the tabbed popup the helper shows on *My Supplier* whenever the team keeps none (nothing typed), even while other teams keep suppliers — no longer only when no team has one.

---

## the-account-box-points-to-the-accounts-page

> Owner (Heri), in `default`'s desktop chat (2026-11-27): *"A"*, **as recommended** — to: the paying account is required ([a-restock-names-its-paying-account](#a-restock-names-its-paying-account)) and only the owner and admin create an account or mark one operational, so what does the helper do? A: the owner and admin get a link to Financial Accounts — with no account it says *create one and mark it operational*, with accounts but none operational *mark one operational*; CS keeps the text, reworded *ask your owner or admin*; each case its own given; B: a link for every role. Asked after his three new acceptance scenarios (`default` desktop chat): *"login in selling · dont have supplier · open restock create page → there helper to navigate to create supplier first"*; *"dont have finance account · open restock create page → there helper to navigate to finance account and mark to operational first"*; *"warehouse dont have any placement · staff accept restock and open accept page → there helper to navigate to create placement first"*. None exists today: the supplier popup says only *Belum ada supplier.*, the account box *Belum ada akun operasional — minta admin menandainya* with no link, the placement picker is just empty.

**The verdict.** With no operational account the restock form's account box **helps the owner and admin to Financial Accounts**, and says which of the two is missing: *no account yet — create one and mark it operational*, or *no account marked operational — mark one*. **CS gets no link**: the box says to ask the owner or admin. ⛔ Not built — backlog #144.

✅ Built 2026-11-27 (#144) — with nothing for *Dibayar dari* to pick, the box says *Belum ada akun operasional* and under it: the owner and admin (`canMoveAccountMoney`) *Belum ada akun — buat satu dan tandai sebagai operasional.* or *Belum ada akun yang ditandai operasional — tandai satu.* with *Buka Akun Keuangan* ↗ (a new tab); CS *Minta owner atau admin Anda menyiapkan akun operasional.*, no link. Which of the two is missing is a second read of every account, asked only for the owner and admin and only while nothing can be picked; back on the form both read again. `pages/restock-form/components/AccountHelp.tsx`, `components/pickers/FinancialAccountSelect.tsx` (`emptyText`, `rereadOnReturn`); stories *Account · …* in `pages/restock-form/stories/Helpers.stories.tsx`.

🔄 *(2026-12-04)* **Amended by [any-active-account-pays](../financial_account/context_decision.md#any-active-account-pays)**: with the mark dropped only one case is left — *no account yet, create one* (owner and admin), CS told to ask them; the *no account marked operational — mark one* case goes.

✅ **Built 2026-12-04 (#247)** — the 🔄 above: one case left. With nothing for *Dibayar dari* to pick, the box says *Belum ada akun* and under it the owner and admin *Belum ada akun — buat satu.* with *Buka Akun Keuangan* ↗, CS *Minta owner atau admin Anda menyiapkan akun.*, no link; *Belum ada akun yang ditandai operasional — tandai satu.* and its second read are gone — the picker's own read of every active account is the whole answer (`data-case="unmarked"` removed). `pages/restock-form/components/AccountHelp.tsx`; stories *Account · …* in `pages/restock-form/stories/Helpers.stories.tsx` (*none marked → every account offered* replaces the two *mark one*).

---

## the-accept-page-points-to-the-racks-page

> Owner (Heri), in `default`'s desktop chat (2026-11-27): *"C"*, **against my recommendation** — to: good units must go on a placement (there-is-no-unplaced-pile), and staff cannot create a rack ([placement](../../acceptances/inventory/placement.md) given 7, *cannot create rack*, ✅), so what does staff see on an accept with no rack in the warehouse? A (recommended): staff sees *No rack yet — ask your owner or admin to create one*, the owner and admin a link to Racks; B: staff may create racks too; C: a link for everyone — staff is refused on the Racks page. Asked after his three new acceptance scenarios (`default` desktop chat): *"login in selling · dont have supplier · open restock create page → there helper to navigate to create supplier first"*; *"dont have finance account · open restock create page → there helper to navigate to finance account and mark to operational first"*; *"warehouse dont have any placement · staff accept restock and open accept page → there helper to navigate to create placement first"*. None exists today: the supplier popup says only *Belum ada supplier.*, the account box *Belum ada akun operasional — minta admin menandainya* with no link, the placement picker is just empty.

**The verdict.** On the accept page, a warehouse with **no rack** shows a **helper link to the Racks page for every warehouse role** — owner, admin and staff alike. Staff who follow it reach Racks and are refused the create there, as today; who may create a rack does not change. The accept cannot finish until a rack exists. ⛔ Not built — backlog #144.

✅ Built 2026-11-27 (#144) — in a warehouse with no rack, every placement picker of the accept page says *Gudang ini belum punya rak.* and links to Racks (*Buka Rak* ↗, a new tab) for owner, admin and staff alike; Terima stays off, its ready line naming the placement. Back on the page the racks are read again, the counts kept. `pages/restock-accept/components/PlacementSelect.tsx`, `features/racks/queries.ts` (`useRacks` `rereadOnReturn`); stories `pages/restock-accept/stories/NoRack.stories.tsx`.

✅ Built 2026-12-01 (#195) — staff's refusal on Racks is now the screen's too: staff are offered no New Rack, no Edit and no Delete (`canSetUpRacks`, `lib/roles.ts`), and a warehouse with no rack tells them only that there is none; the owner and admin keep all three. RackCreate, RackUpdate and RackDelete already refused staff (`inventory_v1/placement_acceptance_test.go`). Stories `pages/racks/stories/Roles.stories.tsx` (acceptance placement 9, 10).

---

## a-helper-link-opens-a-new-tab

> Owner (Heri), in `default`'s desktop chat (2026-11-27): *"A"*, **as recommended** — to: following a helper takes the person off the page; do they lose what they typed (the restock lines, the counts on the accept)? A: the link opens a new tab, and on return the picker reads again, so the new supplier, account or rack can be picked with everything typed still there — each given gets a then for that; B: the same tab, and the page keeps a draft it restores on return; C: the same tab, and what was typed is lost.

**The verdict.** The three helpers — [the-supplier-popup-points-to-create-supplier-when-none-exists](#the-supplier-popup-points-to-create-supplier-when-none-exists), [the-account-box-points-to-the-accounts-page](#the-account-box-points-to-the-accounts-page), [the-accept-page-points-to-the-racks-page](#the-accept-page-points-to-the-racks-page) — **open their page in a new tab**. The restock form and the accept page stay as they were, and when the person comes back the picker **reads its list again**, so what was just created can be picked, with the lines and counts typed so far untouched. ⛔ Not built — backlog #144.

✅ Built 2026-11-27 (#144) — the three helpers are one `components/feedback/HelperLink.tsx` (`target="_blank" rel="noopener noreferrer"`, *opens in a new tab* in its name); back on the tab the picker's own query reads again — only while its list is still empty (`api/rereadOnReturn.ts`, TanStack's `visibilitychange`; the app's `refetchOnWindowFocus: false` stands everywhere else): the supplier list, the operational accounts (and every account, for the owner and admin's line), the racks. The typed lines and the counts are untouched (stories *… back from the new tab …*).

---

## the-supplier-popup-has-my-supplier-and-other-supplier-tabs

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-01), right after asking whether the restock form has a
> *Connect Supplier Channel* popup: *"can we add tab my supplier and other supplier"* — his own instruction, no options
> offered. The details below are ⚠ *my spec* (no decision covered them); he may correct any of them.

**The verdict.** The restock form's supplier popup ([a-line-connects-to-any-teams-supplier-from-a-popup](#a-line-connects-to-any-teams-supplier-from-a-popup))
splits its supplier list into two tabs: **My Supplier** — the restocking team's own suppliers — and **Other Supplier**
— every other team's. Together they still reach every team; the store column, the *no store* choice and Connect do not
change.

| | |
| --- | --- |
| the tabs | ⚠ my spec: *My Supplier* · *Other Supplier* (id: *Supplier Saya* · *Supplier Lain* — the popup's own word *Supplier*), above the search, each with the number of suppliers the current search finds in it |
| My Supplier | the team's own live suppliers — `SupplierList` scope `OWN`, as the My Supplier page reads |
| Other Supplier | every OTHER team's live suppliers — a new `SupplierList` scope `OTHER_TEAMS` (every team minus the caller's); Discover keeps `EVERY_TEAM` |
| opens on | ⚠ my spec: the tab holding the line's current supplier; with none picked, *My Supplier* — unless the team has no supplier of its own, then *Other Supplier* (so [restock acceptance](../../acceptances/inventory/restock.md) given 30 still holds: other teams' suppliers listed, no helper) |
| the search | ⚠ my spec: one box above the tabs; the typed term stays when the tab changes; a tab change starts that tab at page 1; the placeholder names the tab (*your team's* / *other teams'* suppliers) |
| the pick | ⚠ my spec: a supplier picked in one tab stays picked when the tab changes — the store column keeps showing it |
| a row | unchanged — name, the team that keeps it, its store count — except the *Your team* badge goes: the tab says it |
| nothing to list | ⚠ my spec: *My Supplier* empty, no search: *Your team has no supplier yet.*; the Create Supplier helper shows only when NO team has one ([the-supplier-popup-points-to-create-supplier-when-none-exists](#the-supplier-popup-points-to-create-supplier-when-none-exists) unchanged); *Other Supplier* empty: *No other team has a supplier yet.*; a search with no match keeps *No supplier matches this search.* |

⛔ Not built — backlog #191.

✅ Built 2026-12-01 (#191) — every supplier popup of the restock form (the card's *Pilih Supplier* / *Ganti* and each product's) has **My Supplier** · **Other Supplier** tabs above its one search (id *Supplier Saya* · *Supplier Lain*), each with the number the current search finds in it — both tabs' first page is read while the popup is open. Other Supplier reads the new `SupplierList` scope `OTHER_TEAMS` (every team's live suppliers but the caller's; `owner_team_id` still narrows), My Supplier reads `OWN`. It opens on the tab holding the line's supplier, else My Supplier, else — the team keeping none — Other Supplier (a spinner while My Supplier's count is read), and keeps working that out from each read until the person acts (a tab, a search, a page, a pick), so a supplier made through the helper's new tab moves it onto My Supplier. The term stays across tabs, a tab change starts at page 1, the placeholder names the tab (*your team's* / *other teams'*), a pick stays picked across tabs; the *Your team* badge is gone. Empty: *Your team has no supplier yet.* / *No other team has a supplier yet.*; the Create Supplier helper only with both tabs empty and no search — and only then do the lists read again on return. `proto/warehouse/supplier/v1/supplier.proto`, `supplier_service/supplier_v1/supplier_list.go` (`TestSupplierList_OtherTeams*`), `features/suppliers/discover.ts` (`scope`), `components/pickers/SupplierChannelPicker.tsx`; stories `components/pickers/SupplierChannelPickerTabs.stories.tsx`, `pages/restock-form/stories/Supplier.stories.tsx` (*Popup · opens on My Supplier*, *Edit · another team's supplier → Other Supplier*) and `Helpers.stories.tsx` (*Supplier · …*). ⚠ The table's *the tabs* row puts the tabs above the search and its *the search* row one box above the tabs — built as tabs above the search (the phone layout: tabs full width, the search under them).

🔄 2026-12-01 (my spec, corrected the same day — the owner may still change it): **the tabs sit above the search** — the *the search* row's *one box above the tabs* was my slip. And with **no supplier in any team** the popup opens on **My Supplier**, not Other Supplier: the Create Supplier helper makes one of the team's own, so it belongs on that tab (*Your team has no supplier yet.* + *Create Supplier*); Other Supplier still opens first when the team has none of its own while other teams do (given 30). Pinned by *Nothing anywhere · the Create Supplier link*, *Nothing anywhere · no place given, no link* (`SupplierChannelPicker.stories.tsx`) and *Supplier · none anywhere → Create Supplier* (`Helpers.stories.tsx`).

🔄 2026-12-01 — *nothing to list*: the Create Supplier helper now shows on an empty *My Supplier* tab whether or not other teams keep suppliers ([the-my-supplier-tab-links-to-create-supplier-when-empty](#the-my-supplier-tab-links-to-create-supplier-when-empty)).

---

## a-root-restock-picks-the-selling-team

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-01): *"A"*, **as recommended** — asked, after backlog #179 put the root team's *Produk* live, what *Restok* on a picked team's product page should do (today it opens the restock form under the root team, which has no team picker): A the restock form gets a *Tim penjual* picker like the root team's *Pesanan Baru*, already set to the picked team; B hide *Restok* in the root team's scope (it changes the accepted picture 07 of [the-root-team-products-prototype-is-accepted](../product/context_decision.md#the-root-team-products-prototype-is-accepted)); C leave it as built.

**The verdict.** From the **root team**, the restock form picks the selling team it restocks for, as the root team's order form does ([the-root-team-order-pickers-are-accepted](../order/context_decision.md#the-root-team-order-pickers-are-accepted)):

| | |
| --- | --- |
| the form | `/inventories/restock/new` on the root team: a *Tim penjual* picker (selling teams only, searched like *All teams*); until a team is picked, a prompt and no form; once picked, that team's own restock form — its warehouses, suppliers, products — the pick in the address (`?team=<id>`) |
| from a product page | *Restok* on a product page in the root team's *Produk* scope ([the-root-team-picks-a-selling-team-to-manage-its-products](../product/context_decision.md#the-root-team-picks-a-selling-team-to-manage-its-products)) opens the form already set to the picked team, the product on its first line, as inside that team |
| what Root records | the restock is the picked team's; Root's create is an override, stamped and badged *by Root team* ([an-override-is-stamped-in-every-service](../user/context_decision.md#an-override-is-stamped-in-every-service)) |
| who | Root and the System Administrator on the root team, as #179; the admin team unchanged |
| not changed | inside a selling team the form is as today; the root team gets no restock menu item or list — the form is reached from *Produk* (⚠ my reading) |

⛔ Not built — backlog #199.

✅ **Built 2026-12-01** (backlog #199) — from the root team, Root and the System Administrator get the *Tim penjual* picker on `/inventories/restock/new` (`TeamSelect`, selling teams only): until a team is picked, a prompt and no form; once picked, that team's own restock form — its products, suppliers, accounts, the warehouses — every request sent under the picked team's id, the pick in the address (`?team=12`, #179's key, read and written through `features/team/rootTeamReach.ts`). The form takes the pick as a `teamId` prop, as the root team's order form does — not a second team context: every part of the form already takes its team as a prop. *Restok* on a product page in the root team's *Produk* scope carries the pick through `useScopedPath` (`/inventories/restock/new?product=74&warehouse=11&qty=3&team=12`), so the form opens on that team with the product on its first line, and Back and Buat Restok return to that page (`pages/restock-form/index.tsx`, `pages/product-detail/index.tsx`). ⚠ my build details: reached with nothing to return to, Back and Buat Restok land on the picked team's *Produk* (`/products?team=12`) — the root team has no restock list; another team picked on a form opened from a product page starts it again with the pick alone in the address (the last team's product is not this one's — [a-restock-carries-only-the-teams-own-products](#a-restock-carries-only-the-teams-own-products)); the account box's *Buka Akun Keuangan* link opens the picked team's accounts (`/financial-accounts?team=12`, the root team's money scope); the supplier popup's *Create Supplier* helper (shown only when no team keeps a supplier) still opens the root team's own supplier page — no root-team supplier scope exists; the edit route and every other team are unchanged. No server change: a Go test through the real access interceptor lets every RPC the form and its pickers call in for Root and the Administrator with the picked team as scope and the override mark, refuses another selling team's Owner, and the real inventory service stamps Root's create — the trail's first row and the note — as the override, the team's own Owner's as none (`backend/cmd/app_development/root_team_restock_test.go`). Stories: `Pages/Inventory/Restock/RestockForm/RootTeam`, `Pages/Products/Products/RootTeam` (*Restock form keeps the pick*).

---

## the-my-supplier-tab-links-to-create-supplier-when-empty

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-01), after seeing the #191 screenshots (an empty *My Supplier*
> tab saying *Your team has no supplier yet.* with no link while other teams keep suppliers): *"when my supplier is
> empty, add help navigate to create supplier"* — his own instruction. It narrows [the-supplier-popup-points-to-create-supplier-when-none-exists](#the-supplier-popup-points-to-create-supplier-when-none-exists) for the tabbed popup.

**The verdict.** When **My Supplier** has nothing — the team keeps no supplier, nothing typed — that tab shows the
**Create Supplier** helper (the suppliers page, a new tab — [a-helper-link-opens-a-new-tab](#a-helper-link-opens-a-new-tab)),
**whether or not other teams keep suppliers**. *Other Supplier* never shows it.

| | |
| --- | --- |
| where | the *My Supplier* tab only, under *Your team has no supplier yet.* |
| when | ⚠ my spec: the team keeps no live supplier and no search is typed — a search with no match is not "empty" ([the-supplier-popup-points-to-create-supplier-when-none-exists](#the-supplier-popup-points-to-create-supplier-when-none-exists)'s rule kept) |
| who | every role that opens the popup, CS included — as before |
| on return | ⚠ my spec: *My Supplier* reads again while it is empty, so the new supplier is listed there; *Other Supplier* does not re-read |
| which tab opens | unchanged ([the-supplier-popup-has-my-supplier-and-other-supplier-tabs](#the-supplier-popup-has-my-supplier-and-other-supplier-tabs)): none of its own while other teams keep some → *Other Supplier* (given 30: other teams' listed, no helper there) — the helper waits one click away |

---

## a-restocks-notes-are-a-timeline-added-to-never-edited

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-01) — shown the notes' DB shape (`restocks.note` and `restocks.warehouse_note`, each with its writer and time, overwritten by *Ubah*) and the list's *Catatan* popup, and asked where to take the note feature (A the same popup on the warehouse list, B the note's earlier versions in the popup, C leave it): *"first we must have note outside restock table, we have restock_notes table, note can be multiple, like history, the popup show like timeline, and no edit, just append note and sorted by last inserted"* — his own instruction. It refines [three-notes-one-writer-each](#three-notes-one-writer-each) and, in the screens' record, [the-notes-are-one-per-writer](../../technical/frontend/restock_decision.md#the-notes-are-one-per-writer), [the-list-opens-the-notes-in-a-dialog](../../technical/frontend/restock_decision.md#the-list-opens-the-notes-in-a-dialog), [the-note-is-edited-from-a-button](../../technical/frontend/restock_decision.md#the-note-is-edited-from-a-button), [the-note-is-edited-in-any-status](../../technical/frontend/restock_decision.md#the-note-is-edited-in-any-status), [a-phone-edits-the-note-in-a-sheet](../../technical/frontend/restock_decision.md#a-phone-edits-the-note-in-a-sheet), [the-warehouse-writes-its-own-note](../../technical/frontend/restock_decision.md#the-warehouse-writes-its-own-note).

**The verdict.** A restock's notes leave the `restocks` row for a table of their own, **`restock_notes`**: a restock has
any number of notes, each **added once and never edited or removed**. The *Catatan* popup — and the restock page's
*Catatan* section — reads them as a **timeline, the last added on top**, with one box to **add** a note. No *Ubah*.

```
restock_notes                                  (inventory_service, a new migration)
  id                 BIGSERIAL   PK              -- the order the notes were added in; the timeline reads id DESC
  restock_id         BIGINT      NOT NULL  FK -> restocks(id) ON DELETE CASCADE
  side               TEXT        NOT NULL  CHECK (side IN ('selling', 'warehouse'))  -- the raising selling team, or the receiving warehouse
  note               TEXT        NOT NULL  CHECK (note <> '' AND char_length(note) <= 1000)
  created_by_user_id BIGINT      NOT NULL  DEFAULT 0 CHECK (created_by_user_id >= 0)  -- opaque user_service id, no FK; 0 = not recorded
  is_override        BOOLEAN     NOT NULL  DEFAULT false                               -- Root / the Administrator from outside the team
  created_at         TIMESTAMPTZ NOT NULL  DEFAULT now()
  INDEX (restock_id, id DESC)

restocks  DROP  note, note_by_user_id, note_by_is_override, note_at,
                warehouse_note, warehouse_note_by_user_id, warehouse_note_by_is_override, warehouse_note_at
```

| point | the rule |
| --- | --- |
| one timeline | ⚠ my spec: ONE timeline per restock holding both teams' notes, each under its team's badge (*Penjual* / *Gudang*) with its writer and time. Nothing is overwritten any more, so what one-writer-each protected — neither team's words replacing the other's — holds by itself |
| order | the last added on top (`id DESC`) — the owner's words |
| adding | ⚠ my spec: the box sits ABOVE the timeline — a textarea with an example ([every-form-field-shows-an-example](../../technical/frontend/context_decision.md#every-form-field-shows-an-example)) and *n/1000* ([a-limited-field-shows-its-count](../../technical/frontend/context_decision.md#a-limited-field-shows-its-count)), **Tambah Catatan** off while empty; the saved note appears on top and the box empties. Empty timeline: *Belum ada catatan.* |
| no edit, no delete | a note is never changed or removed, by anyone — Root included |
| who adds | the raising selling team's writers (Owner, Admin, CS) as *Penjual*; the receiving warehouse's members (Owner, Admin, Staff) as *Gudang* — the roles of today's two note writes; Root and the System Administrator as an override, badged *by Root team*, on the side of the team they act in; a monitoring role reads, with no add box |
| when | every status, cancelled and lost included — as the notes today ([the-note-is-edited-in-any-status](../../technical/frontend/restock_decision.md#the-note-is-edited-in-any-status)). From which status the warehouse may write stays parked (not the owner's call) — nothing refuses one |
| the raise | the form's *Catatan* at *Buat Restok* stays: a non-empty one becomes the first note (*Penjual*, the raiser, the raise's time), in the raise's transaction |
| the edit form | ⚠ my spec: the restock's note leaves the edit form — a note is added, never rewritten. The line notes stay in it |
| not part of it | the line notes (`restock_items.note`), the broken/missing notes (`restock_problem_items.note`), the courier's charge note — each stays on its own row |
| the Riwayat | ⚠ my spec: adding a note writes no trail row — the timeline is its own history, writer and time included. The old *Catatan* / *Catatan gudang* trail rows stay readable |
| notes already written | moved, not lost (the app is not in production): each non-empty `note` / `warehouse_note` becomes a row with its stored writer and time; a note from before `00050` keeps writer 0 (*penulis tidak tercatat*) and the restock's raise time — no writer is invented |
| RPCs | ⚠ my spec: `RestockRequestNoteAdd` (one note, its side from the caller's team) and `RestockRequestNoteList` (the restock's notes, newest first); `RestockRequestNoteSet`, `RestockRequestWarehouseNoteSet` and `RestockRequest`'s `note*` / `warehouse_note*` fields go. Acceptance given 22 (`docs/acceptances/inventory/restock.md`) calls `RestockRequestNoteSet`: its thens hold under the add (the restock shows the new note, the target warehouse sees it); the row's *when* is the owner's to change — raised to him with #210, not edited by a build |
| screens | ⚠ my spec: one component for the list's ⋯ *Catatan* popup and both restock pages' *Catatan* section; Terima's summary reads the timeline with no add box. On a phone, as today: the popup adds in place; the page's add opens the bottom sheet ([a-phone-edits-the-note-in-a-sheet](../../technical/frontend/restock_decision.md#a-phone-edits-the-note-in-a-sheet)) |

⛔ Not built — backlog #209 (ADDITIVE: the table, the existing notes copied in, `RestockRequestNoteAdd` / `RestockRequestNoteList`, and every write of today's notes also adding a row — so each snapshot stays green while the screens still read the old fields) and #210 (the screens switch to the timeline; then the old RPCs, the `note*` / `warehouse_note*` fields and the 8 columns go).

✅ **Built 2026-12-01 — P1, ADDITIVE (backlog #209).** The table `restock_notes` (inventory `00068`, the SQL block above, `restock_notes_restock_idx (restock_id, id DESC)`), with the notes already written copied in by the same migration — each non-empty `note` / `warehouse_note` a row with its stored writer, override mark and time, a note from before `00050` writer 0 at the restock's raise time. `RestockRequestNoteAdd` (the side from which of the restock's two teams the call is scoped to, every status, trimmed — an empty or blank note refused — no trail row) and `RestockRequestNoteList` (`RestockRequestDetail`'s policy, a marked read, newest first, paged). Every write of today's notes ALSO adds a row — the raise with a note, `RestockRequestNoteSet` and an ongoing edit that change the note, `RestockRequestWarehouseNoteSet` (a clear adds nothing) — so the timeline is complete while the screens still read the old fields: nothing was removed, every existing RPC, field, column, stamp and trail row stays. Backlog #210 switches the screens to the timeline, then removes `RestockRequestNoteSet`, `RestockRequestWarehouseNoteSet`, the `note*` / `warehouse_note*` fields and the 8 columns. Spec: [rpc.md](../../services/inventory_service/rpc.md#a-restocks-notes--a-timeline-added-to-and-never-edited-backlog-209-p1--built-2026-12-01-additive).

🔄 **2026-12-01** — the build's split, not a rule change: #210 switches the screens to the timeline (frontend only — the edit form keeps sending the stored note so nothing is cleared meanwhile); #218 then removes the old RPCs, fields, the dual write and the 8 columns.

✅ **Built 2026-12-01 — P2, the screens (backlog #210).** The restock's notes read as ONE timeline wherever a note is shown — the list's ⋯ *Catatan* popup, both restock pages' *Catatan* section and Terima's summary — one component, `RestockNoteTimeline` (`features/restock`): the last added on top (`RestockRequestNoteList`, ten a page, the growing pager past ten), each note under its team's badge (*Penjual* / *Gudang*) with its writer (the *by Root team* badge on an override; writer 0 reads *penulis tidak tercatat*) and its time in WIB, the words as typed. Over it the box that ADDS a note (`RestockRequestNoteAdd`): an example in it, *n/1000* under it, **Tambah Catatan** off while blank or saving; saved → a toast, the box empties, the notes are read again and the new one is on top; refused → the server's words, the typed text kept. Who sees the box is today's *Ubah* gate, moved — every reader of the restock but a monitoring team; Terima reads with no box. On a phone the popup adds in place and a restock page's **Tambah Catatan** opens the bottom sheet. *Ubah* is gone from both notes, with the two one-note blocks, their by-lines and the stand-in line; Terima's single-note line is gone; the edit form no longer shows the restock's *Catatan* (the line notes and *Buat Restok*'s note stay) and sends the stored note back unchanged, since the server still reads a changed note as an edit until #218. No screen calls `RestockRequestNoteSet` / `RestockRequestWarehouseNoteSet` any more; those RPCs, the `note*` / `warehouse_note*` fields, the 8 columns and the dual write stay until backlog #218. The removed test ids break the e2e specs that read the old blocks — on purpose. Acceptance given 22 (`RestockRequestNoteSet`) is not edited: its *when* is the owner's to change.

🔄 **2026-12-02 (owner, "A")** — acceptance given 22 now adds a note: `selling:all` wants to add a restock note (1 earlier note) · `RestockRequestNoteAdd` → *new note shows on top with writer and time* · *target warehouse sees new note*. Its old *edit recorded in restock timeline* then is dropped — adding a note writes no Riwayat row; the notes timeline is its own history ([restock.md given 22](../../acceptances/inventory/restock.md#create)). #218 removes `RestockRequestNoteSet` and `RestockRequestWarehouseNoteSet`.

✅ **Built 2026-12-02 — P3, the old notes removed (backlog #218).** A restock's notes are now ONLY its timeline: `RestockRequestNoteSet` and `RestockRequestWarehouseNoteSet` are deleted (their four messages stay as empty `reserved` tombstones, so the names cannot come back); `RestockRequest`'s `note`, `note_by_user_id`, `note_at_unix`, `note_by_is_override` and its four `warehouse_note*` fields, and `RestockRequestUpdateRequest.note`, are reserved (numbers and names). An edit carries no note: it writes no *note* change on the Riwayat and adds no note; the edit form sends none. The raise's note (`RestockRequestCreateRequest.note`, kept) goes straight onto the timeline as its first — trimmed, a blank one adds none, Root's raise from outside stamped *by Root team*. The dual write is gone with the columns: inventory `00069_restocks_drop_old_notes` drops the 8 `restocks` note columns, copying nothing (`00068` and the dual write had already put every note on the timeline); its Down re-adds them and fills each side from its latest timeline note. The trail's old *Catatan* / *Catatan gudang* rows stay readable. Acceptance given 22 is pinned by `TestRestockAcceptance_22_AddARestockNote` (`selling:all` through the real interceptor: the new note on top with its writer and time, and Warehouse 1's `RestockRequestNoteList` reads it). Spec: [rpc.md](../../services/inventory_service/rpc.md#a-restocks-notes--a-timeline-added-to-and-never-edited-backlog-209-p1--built-2026-12-01-additive), [database-schema.md](../../database-schema.md#a-restocks-old-notes-dropped-00069).

🔄 **2026-12-02 (owner: *"make note limit 5"*)** — the timeline shows **5 notes a page** (was 10, #210's ⚠ my spec); past 5 the pager shows — `‹ [1] [2] ›` on the restock pages and Terima, one number `‹ [2] ›` in the list's popup (a-dialog-pager-is-one-number); 5 or fewer, no pager (a-short-section-hides-its-pager). Backlog #236.

🔄 **2026-12-19 (owner, "A" to the acceptance rows of #478)** — *sorted by last inserted* holds for the server, not for a restock page: there each page of notes is drawn oldest first, the newest at the foot right over the box ([the-restock-pages-notes-read-like-a-chat](../../technical/frontend/restock_decision.md#the-restock-pages-notes-read-like-a-chat), the owner's *"catatannya bisa ascending?"*, 2026-12-16). `RestockRequestNoteList` still answers newest first; the list's ⋯ *Catatan* popup and Terima keep the newest on top (the builder's scope, asked of the owner on 2026-12-19). Acceptance: [restock.md given 22](../../acceptances/inventory/restock.md#create) now reads *new note first in the notes list, newest first, with writer and time* (the API); [given 87](../../acceptances/inventory/restock.md#notes) reads *new note last, right over the box* (the page).
