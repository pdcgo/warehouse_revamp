# Decisions — shipment `context.md`

What the owner settled, recorded before it is acted on. **Append-only** — a decision that is later
reversed is renamed and its references grepped (RULE 12), never quietly edited away.

| decision | what it decided |
| --- | --- |
| [a-channel-has-an-id-and-a-unique-code](#a-channel-has-an-id-and-a-unique-code) | `shipment_channels` carries `id` (what an order stores) and a unique `code` (what a human reads) |
| [a-channel-is-soft-deleted](#a-channel-is-soft-deleted) | a channel is never removed — `is_deleted` hides it |
| [only-root-manages-channels](#only-root-manages-channels) | create, edit and delete are ROOT only — not admin, not a team |
| [tracking-is-deferred](#tracking-is-deferred) | tracking is shipment's job, and it is not designed now |
| [a-channel-is-a-courier](#a-channel-is-a-courier) | `jne` is a channel — `jne_reg` / `jne_yes` are not; the service level is the platform's |
| [a-deleted-channel-still-resolves-by-id](#a-deleted-channel-still-resolves-by-id) | `ShipmentChannelByIDs` returns deleted channels too, flagged — the picker list does not |
| [the-app-converts-the-courier-to-a-channel-id](#the-app-converts-the-courier-to-a-channel-id) | the third-party app maps platform courier text to our id — no alias table here |
| [a-deleted-code-is-restored-not-recreated](#a-deleted-code-is-restored-not-recreated) | a deleted channel comes back by restore, same id — its `code` is never reused |
| [the-handover-is-shipments-and-deferred](#the-handover-is-shipments-and-deferred) | recording parcels given to the courier is shipment's job, not designed now |
| [the-channel-list-needs-no-login](#the-channel-list-needs-no-login) | `ShipmentChannelList` is public — `allow_all`, no token read |
| [by-ids-is-public-too](#by-ids-is-public-too) | `ShipmentChannelByIDs` is public as well — every read open, every write root |
| [a-code-never-changes](#a-code-never-changes) | `code` is fixed at create — only `name` and `desc` are editable |
| [the-three-channels-are-seeded](#the-three-channels-are-seeded) | `jne`, `jnt`, `sicepat` arrive with the migration |
| [a-channel-records-updated-at](#a-channel-records-updated-at) | `shipment_channels` gains `updated_at` |
| [the-prototype-is-accepted](#the-prototype-is-accepted) | screens and `warehouse.shipment.v1` accepted at design_accept |
| [the-old-catalogue-bridges-by-code](#the-old-catalogue-bridges-by-code) | `shipping_service` is deleted; code-storing screens read `shipment_service` by code |
| [receipt-check-is-shipments](#receipt-check-is-shipments) | reading an uploaded shipping label is `ReceiptCheck`, served by `shipment_service` |
| [receipt-check-takes-the-file-bytes](#receipt-check-takes-the-file-bytes) | the request carries the file's bytes, sent beside the upload — no stored document is fetched |
| [receipt-check-returns-what-the-library-reads](#receipt-check-returns-what-the-library-reads) | it reads, it does not verify: the response is `Extract`'s `ReceiptData`, with no match verdict |
| [receipt-check-needs-a-login](#receipt-check-needs-a-login) | any signed-in user may call it — unlike the channel reads, it is NOT public |
| [a-label-outcome-is-a-result-not-an-error](#a-label-outcome-is-a-result-not-an-error) | unknown, several labels, not a label, unreadable: a `result` in a successful response |
| [receipt-check-caps-the-body-before-reading](#receipt-check-caps-the-body-before-reading) | the handler refuses a request over 3 MB before reading it; the file stays `max_len` 2 MB |
| [receipt-check-logs-only-the-result](#receipt-check-logs-only-the-result) | a log line carries the `result`, never the buyer's fields or the bytes |
| [the-receipt-check-prototype-is-accepted](#the-receipt-check-prototype-is-accepted) | the owner previewed the receipt file stories and accepted screen and contract — the backend may be built |
| [an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once](#an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once) | no page limit; attachments up to 15 MB; two label checks at once, the next one is "no check" |
| [the-label-check-stays-at-2-mb](#the-label-check-stays-at-2-mb) | the label check keeps reading files up to 2 MB; a 2–15 MB label still attaches, is not read, and the numbers are typed |
| [the-channels-are-what-orders-ship-by](#the-channels-are-what-orders-ship-by) | eight more couriers are seeded — `spx`, `grabexpress`, `jntcargo`, `idexpress`, `lex`, `anteraja`, `gosend`, `pos`; the list is what orders actually ship by, and an aggregator (KiriminAja) is never a channel |
| [an-orders-resi-links-to-the-couriers-tracking-page](#an-orders-resi-links-to-the-couriers-tracking-page) | for now an order's resi links to its courier's own tracking page; an aggregator showing the tracking on the order comes later |
| [the-tracking-link-prototype-is-accepted](#the-tracking-link-prototype-is-accepted) | the resi tracking-link design is accepted, the list's ↗ included |
| [a-tracking-link-must-carry-the-resi](#a-tracking-link-must-carry-the-resi) | a courier's tracking link must carry {resi}; one without it is refused |
| [an-orders-tracking-is-read-through-biteship](#an-orders-tracking-is-read-through-biteship) | the later A arrives: Biteship reads a resi's tracking through `backend/pkgs/san_biteship`; shipment keeps the last answer; the order shows status + history beside the link — it reports, it moves no status |
| [the-biteship-tracking-design-is-accepted](#the-biteship-tracking-design-is-accepted) | the #229 tracking screens are accepted as drawn: a status chip after the resi's ↗, the courier's trail on Pengiriman and under the warehouse's RESI, *Kode pelacakan* on Channel Pengiriman; the chip wraps on a narrow column |

---

## a-channel-has-an-id-and-a-unique-code

> Owner (2026-09-16), in [context.md](./context.md) §Table That Must Have — closing *"no channel identity rule"*.

**The verdict.** A channel has a primary-key `id` and a **unique** `code` (`jne`, `jnt`, `sicepat`), beside a
`name` and a `desc`. The order stores the `id`
([shipment-channel-is-an-id-into-shipment-service](../order/context_decision.md#shipment-channel-is-an-id-into-shipment-service)).

```mermaid
erDiagram
  shipment_channels {
    uint64 id PK "what orders.shipment_channel_id holds"
    string code UK "jne · jnt · sicepat"
    string name "shown on screens"
    string desc
    bool is_deleted "soft delete"
    timestamp created_at
  }
```

| field | rule |
| --- | --- |
| `id` | primary key — the only thing another service stores |
| `code` | unique, human-readable, stable |
| `name`, `desc` | free text, editable |
| `is_deleted` | see [a-channel-is-soft-deleted](#a-channel-is-soft-deleted) |
| `created_at` | set on create |

---

## a-channel-is-soft-deleted

> Owner (2026-09-16), `is_deleted, for soft delete` — closing *"can a channel be deleted, or only retired?"*

**The verdict.** Deleting a channel sets `is_deleted`. The row stays, so an order's `shipment_channel_id`
never points at nothing.

```mermaid
flowchart LR
  R["root deletes channel 3"] --> F["is_deleted = true"]
  F --> P["gone from the picker"]
  F --> O["row still exists — old orders keep a target"]
```

What a deleted channel still returns is settled in
[a-deleted-channel-still-resolves-by-id](#a-deleted-channel-still-resolves-by-id).

---

## only-root-manages-channels

> Owner (2026-09-16), §Who can manage — *"only root can create, edit and delete it"*. **Narrower than my
> recommendation** (root and admin).

**The verdict.** `ROLE_ROOT` alone may create, edit or delete a channel. The list is shared reference data for
every team, so no team — selling or warehouse — adds its own.

```mermaid
flowchart LR
  ROOT["ROLE_ROOT"] -->|"create · edit · delete"| C["shipment_channels"]
  ADMIN["ROLE_ADMIN"] -.->|"no"| C
  TEAM["any team role"] -.->|"no"| C
```

**The spec.** The create / edit / delete request messages carry
`request_policy = { roles: [ROLE_ROOT] }` and **no `use_scope`** — the list belongs to no team.

---

## tracking-is-deferred

> Owner (2026-09-16), §Responsibility — *"Provide tracking service [defered]"*.

**The verdict.** Tracking belongs to shipment, and is not designed in this pass. The question of whether
tracking **moves** an order's status or only **reports** it waits with it.

🔄 *(2026-12-02)* Tracking is designed now as a READ — [an-orders-tracking-is-read-through-biteship](#an-orders-tracking-is-read-through-biteship): it reports a resi's status and history; the order's status does not move from it. Whether it ever moves it stays open.

---

## a-channel-is-a-courier

> Owner (2026-09-16): **"yes its just courier"** — to *"is `jne` the channel, or `jne_reg` and `jne_yes`?"*

**The verdict.** One channel per **courier**. A service level (REG, YES, economy, instant) is not a channel and
is not stored by shipment — it is the platform's choice, and it does not change where a parcel goes at the dock.

```mermaid
flowchart LR
  A["platform: JNE REG"] --> C["channel jne"]
  B["platform: JNE YES"] --> C
  C --> D["one pile, one JNE driver"]
```

| | |
| --- | --- |
| a channel is | a courier company: `jne`, `jnt`, `sicepat` |
| a channel is NOT | a courier + service level |
| consequence | every service-level name a platform uses maps to the one courier channel |

---

## a-deleted-channel-still-resolves-by-id

> Owner (2026-09-16): **"yes"** — to *"does a deleted channel still come back when an old order asks for it by id?"*

**The verdict.** Shipment exposes two reads with different jobs. The picker list shows live channels only;
resolving by id returns **every** requested channel, deleted ones included and flagged, so an old order never
shows a blank courier.

```mermaid
flowchart LR
  PICK["order form picker"] -->|"ShipmentChannelList"| LIVE["is_deleted = false only"]
  SCREEN["order detail, order list"] -->|"ShipmentChannelByIDs"| ALL["the asked ids, deleted too"]
  ALL --> FLAG["each row carries is_deleted"]
```

**The spec.**

| RPC | shape | returns |
| --- | --- | --- |
| `ShipmentChannelList` | guideline List shape, paged | live channels only |
| `ShipmentChannelByIDs` | guideline ByIDs shape | every requested id that exists, **including** `is_deleted = true`, flag set |

A screen may mark a deleted channel's name as deleted; it never refuses to render it.

---

## the-app-converts-the-courier-to-a-channel-id

> Owner (2026-09-16): **"third party app obey our rule, they convert it, not our system responsbility"** — to
> *"who turns the platform's courier text into `shipment_channel_id`?"*. **Against my recommendation** (B, a
> shipment alias table).

**The verdict.** The third-party app reads our channel list and sends a `shipment_channel_id`. Our system never
receives, stores or matches the platform's courier text. There is **no alias table**.

```mermaid
flowchart LR
  P["platform: 'J&T Express', 'JNE REG'"] --> APP["third-party app — maps to our id"]
  APP -->|"reads"| L["ShipmentChannelList"]
  APP -->|"sends the id, or nothing"| D["order_drafts.shipment_channel_id"]
```

| | |
| --- | --- |
| shipment's contract | `ShipmentChannelList` — the codes and ids the app maps onto |
| the app's job | platform text → channel id, including REG/YES → one courier ([a-channel-is-a-courier](#a-channel-is-a-courier)) |
| the app cannot map | it sends no id — the draft's channel stays empty |
| a wrong mapping | the app's defect, corrected on the draft by a person |

**Why it is coherent.** The app already adapts one platform's page into our draft shape; the courier is one
more field it translates. Keeping platform vocabulary out of our database means a platform renaming a courier
is never our change.

⚠ **The cost:** the app needs our ids (or stable `code`s) — so a channel's `code` must never be edited once an
app maps onto it. What happens to a draft the app could not map is the order's to decide:
[an-order-cannot-be-created-without-a-channel](../order/context_clarify.md#an-order-cannot-be-created-without-a-channel).

---

## a-deleted-code-is-restored-not-recreated

> Owner (2026-09-16): **"yes"** — to *"re-creating a deleted `code`: refused (restore instead), or a new row?"*

**The verdict.** A `code` belongs to one row forever. Bringing back a deleted channel clears its `is_deleted`;
creating a channel whose `code` exists — deleted or not — is refused.

```mermaid
flowchart LR
  C["root creates 'jne'"] --> E{"a row with code jne exists?"}
  E -->|"no"| N["insert"]
  E -->|"yes, live"| X["refused — already exists"]
  E -->|"yes, deleted"| R["refused — restore channel 3 instead"]
  R --> U["is_deleted = false, same id"]
```

| | |
| --- | --- |
| uniqueness | `code` unique over **all** rows, deleted included — a plain unique index, not a partial one |
| restore | root only ([only-root-manages-channels](#only-root-manages-channels)), keeps the `id` |
| why | old orders and the third-party app ([the-app-converts-the-courier-to-a-channel-id](#the-app-converts-the-courier-to-a-channel-id)) both hold that id — a second `jne` would split them |

---

## the-handover-is-shipments-and-deferred

> Owner (2026-09-16): **"yes"** — to *"is recording the handover to the courier shipment's job, deferred like tracking?"*

**The verdict.** *"Warehouse Give to Shipping Channel"* — which parcels went to which courier, when — belongs to
shipment, and is not designed now. Until it is, the `shipped` status is the only record that a parcel left.

```mermaid
flowchart LR
  W["warehouse packs"] --> H["handover to the courier — shipment, deferred"]
  H --> T["tracking — shipment, deferred"]
  W -.->|"today"| S["order status shipped"]
```

🔄 *(2026-11-20)* The owner's later word: his acceptance checklist ([inventory/order.md](../../acceptances/inventory/order.md) given 67, 2026-11-17) has the parcel's tracking **shown on the order**. Showing it is agreed; where the tracking comes from is still open, so it stays deferred (backlog *Later*).

🔄 *(2026-11-20)* **Where the tracking comes from — settled for now.** Owner: *"later we add A, but now B"* → [an-orders-resi-links-to-the-couriers-tracking-page](#an-orders-resi-links-to-the-couriers-tracking-page): for now the order's resi links to the courier's own tracking page; an aggregator showing the tracking on the order comes later. The handover record itself stays deferred.

---

## the-channel-list-needs-no-login

> Owner (2026-09-16): **"no login at all"** — to *"does 'exposed to public' mean anyone signed in, or no login?"*.
> **Against my recommendation** (signed in).

**The verdict.** `ShipmentChannelList` is callable with no token. The courier catalogue is not a secret — the
third-party app and any screen can read it without an identity.

```mermaid
flowchart LR
  ANON["no token"] -->|"allowed"| L["ShipmentChannelList"]
  APP["third-party app"] --> L
  ROOT["ROLE_ROOT token"] -->|"only root"| W["create · update · delete · restore"]
  ANON -.->|"denied"| W
```

**The spec.** The request message carries `request_policy = { allow_all: true }` — the **existing** public
mode in `role_base/v1/role.proto` (*"the token is never read; no identity reaches the handler"*).

⚠ **Correction to my own question:** I wrote that no-login needed *"a new public marker"*. It does not —
`allow_all` already exists. Deny-by-default is unchanged: a message with no policy is still refused, and
`allow_all` is an explicit, per-message opt-in.

| | |
| --- | --- |
| `ShipmentChannelList` | `allow_all` — decided here |
| write RPCs | `roles: [ROLE_ROOT]` ([only-root-manages-channels](#only-root-manages-channels)) |
| `ShipmentChannelByIDs` | `allow_all` — [by-ids-is-public-too](#by-ids-is-public-too) |

---

## by-ids-is-public-too

> Owner (2026-09-16): **"yes"** — to *"is `ShipmentChannelByIDs` public too?"*

**The verdict.** `ShipmentChannelByIDs` carries `request_policy = { allow_all: true }`, like the list. Every
read of the courier catalogue needs no login; every write needs root.

```mermaid
flowchart LR
  ANY["anyone, no token"] --> L["ShipmentChannelList — live only"]
  ANY --> B["ShipmentChannelByIDs — deleted too, flagged"]
  ROOT["ROLE_ROOT"] --> W["create · update · delete · restore"]
```

| RPC | policy |
| --- | --- |
| `ShipmentChannelList` | `allow_all` ([the-channel-list-needs-no-login](#the-channel-list-needs-no-login)) |
| `ShipmentChannelByIDs` | `allow_all` |
| create / update / delete / restore | `roles: [ROLE_ROOT]` ([only-root-manages-channels](#only-root-manages-channels)) |

---

## a-code-never-changes

> Owner (2026-09-16): **"yes"** — to *"`code` is immutable after create; `name` stays editable"*.

**The verdict.** Once a channel is created its `code` is fixed. The update RPC edits `name` and `desc` only.

```mermaid
flowchart LR
  APP["third-party app maps 'J&T Express' to jnt"] --> CODE["code jnt — fixed forever"]
  ROOT["root edits"] --> NAME["name · desc — editable"]
  ROOT -.->|"refused"| CODE
```

**Why.** The third-party app maps onto our channels
([the-app-converts-the-courier-to-a-channel-id](#the-app-converts-the-courier-to-a-channel-id)); a renamed code
breaks that mapping with no error on our side.

🔄 *(2026-11-20)* The update RPC also edits the courier's **tracking link** (`tracking_url`) — editable like `name` and `desc`, as [the-tracking-link-prototype-is-accepted](#the-tracking-link-prototype-is-accepted) accepted (its README's build default: *"the link is editable like name and desc, so Update gains `tracking_url`"*). The `code` stays fixed.

---

## the-three-channels-are-seeded

> Owner (2026-09-16): **"yes"** — to *"seed `jne`, `jnt`, `sicepat` in the service's migration"*.

**The verdict.** `shipment_service`'s migration inserts the three channels from [context.md](./context.md)
§Shipment Channel That Exists, so a fresh database can take an order before root has done anything.

| code | name |
| --- | --- |
| `jne` | JNE |
| `jnt` | J&T |
| `sicepat` | SiCepat |

---

## a-channel-records-updated-at

> Owner (2026-09-16): **"yes"** — to *"add `updated_at`"*.

**The verdict.** `shipment_channels` carries `updated_at`, set on every edit, delete and restore.

```mermaid
erDiagram
  shipment_channels {
    uint64 id PK
    string code UK "all rows, deleted included — never changes"
    string name
    string desc
    bool is_deleted
    timestamp created_at
    timestamp updated_at "edit, delete, restore"
  }
```

---

## the-prototype-is-accepted

> Owner (2026-09-16): **"yes, i accept the design, make it fully implemented"** — at `design_accept` for the
> Storybook prototype ([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)).

**The verdict.** The screens AND the contract (`warehouse.shipment.v1`) are accepted together
([contract-accepted-with-the-screens](../../development_lifecycle_decision.md#contract-accepted-with-the-screens)),
including the five details the decisions did not state:

| accepted with the screens | |
| --- | --- |
| `ShipmentChannelListFilter.include_deleted`, default false | the management page sets it; the picker and the app do not |
| `ShipmentChannelByIds` | the repo's `ByIds` spelling |
| proto field `desc` | the column's own name |
| code `^[a-z0-9_]+$`, max 40 | a stable lowercase key |
| restore has no confirm, delete does | restore is undone by deleting |

A contract change from here is a new pass, not an amendment.

---

## the-old-catalogue-bridges-by-code

> Owner (2026-09-16): **"Shipment, plus a code bridge"** — to *"how far does fully implemented go, while order and
> restock screens still store a courier CODE?"*

**The verdict.** `shipment_service` replaces `shipping_service` as the ONE courier catalogue now. Screens that still
store a courier **code** (`shipping_code` on selling orders and restocks) read names from `shipment_service` by that
code. Moving those records to `shipment_channel_id` belongs to the order redesign, not to this pass.

```mermaid
flowchart LR
  ROOT["root — /shipping page"] --> S["shipment_service"]
  NEW["future order_service — shipment_channel_id"] -.->|"ByIds"| S
  OLD["selling orders, restocks — shipping_code"] -->|"List, matched by code"| S
  X["shipping_service, warehouse.shipping.v1"] -->|"deleted"| GONE["—"]
```

| | |
| --- | --- |
| deleted | `shipping_service`, `warehouse.shipping.v1`, `pages/shipping-channels` |
| kept, re-pointed | `ShippingSelect` (live channels, still emits a code), `ShippingBadge` (names by code, deleted ones included) |
| the `/shipping` menu | opens the new page, **root only** ([only-root-manages-channels](#only-root-manages-channels)) |
| ⚠ old data | existing rows with a code outside the new seed (e.g. `anteraja`) render as the raw code until root creates that channel |
| ⚠ old table | `shippings` is left in existing databases, unused — no migration of another service may drop it |

✅ **Built 2026-11-06** — the order redesign's move: selling orders and drafts store `shipment_channel_id` (selling `00044`, [shipment-channel-is-an-id-into-shipment-service](../order/context_decision.md#shipment-channel-is-an-id-into-shipment-service)); the order screens pick with `ShipmentChannelSelect` and name with `ShipmentChannelBadge` (through `OrderCourierBadge`). No selling record stores a courier code any more.

---

## receipt-check-is-shipments

> Owner (2026-10-05), in [context.md](./context.md) §What Exposed to Public 2 and §`ReceiptCheck` rpc: *"provide tool
> for check receipt that named `ReceiptCheck`"*, *"its use receipt reader"*. This answers
> [receipt_readers Q3](../../technical/packages/receipt_readers/context_clarify.md#question), *which service hosts the
> scan?* **Against my recommendation** (order_service).

**The verdict.** The RPC that reads an uploaded shipping label is **`ReceiptCheck`**, served by `shipment_service`,
and it runs [`san_receipt_readers.Extract`](../../technical/packages/receipt_readers/context.md). The name
`ReceiptScan` from the receipt reader's clarify is retired.

```mermaid
flowchart LR
  F["the order form, a label file"] -->|"ReceiptCheck"| S["shipment_service"]
  S --> E["san_receipt_readers.Extract"]
  E --> R["receipt, order ref, recipient"]
  S --- C["shipment_channels"]
```

| | |
| --- | --- |
| host | `shipment_service`, not order_service as I had recommended |
| name | `ReceiptCheck`, replacing `ReceiptScan` |
| engine | `backend/packages/san_receipt_readers`: a package, and this RPC is its only caller |
| still open | who may call it, read or verify, bytes or a stored document: [the clarify](./context_clarify.md#question) |

**Why I now agree.** A receipt is the courier's number for one parcel. Shipment already owns two deferred jobs, the
handover ([the-handover-is-shipments-and-deferred](#the-handover-is-shipments-and-deferred)) and tracking
([tracking-is-deferred](#tracking-is-deferred)), and both are keyed on that number. My order_service argument looked
only at today's caller.

---

## receipt-check-takes-the-file-bytes

> Owner (2026-10-05): **"for q4 take file byte"**, to *"the file: its bytes, or a stored document?"* (was Q4,
> re-routed from [receipt_readers Q2](../../technical/packages/receipt_readers/context_clarify.md#question)). As
> recommended.

**The verdict.** `ReceiptCheckRequest` carries the file's bytes. The order form sends them while it uploads the same
file to storage, and shipment never fetches a stored document.

```mermaid
flowchart LR
  P["the label file, picked"] -->|"the bytes"| RC["ReceiptCheck"]
  P -->|"RequestUpload, PUT, ConfirmUpload"| D["document_service and storage"]
  RC --> E["san_receipt_readers.Extract"]
  RC -.->|"never"| D
```

| | spec |
| --- | --- |
| request | `bytes file_content`, the name `settlement_importer` already uses for a file |
| document_service | not called: no service-to-service read |
| starts | as soon as the file is picked, beside the upload rather than after it |
| known cost | the server can't prove the checked bytes are the stored ones. Harmless, because the check gives no verdict ([receipt-check-returns-what-the-library-reads](#receipt-check-returns-what-the-library-reads)) |

---

## receipt-check-returns-what-the-library-reads

> Owner (2026-10-05): **"for q3 return resp on library"**, to *"'check': read the label, or verify it?"* (was Q3). As
> recommended: read.

**The verdict.** `ReceiptCheck` reads; it does not verify. Its response is what
[`Extract`](../../technical/packages/receipt_readers/context.md) returns, field for field. Comparing that with what
the person typed is the order form's job, and the server gives no match verdict, so nothing can block an order on it.

```mermaid
flowchart LR
  F["the file's bytes"] --> E["Extract"]
  E --> D["ReceiptData"]
  D --> R["ReceiptCheckResponse, the same fields"]
  R --> FORM["order form: fills EMPTY fields, warns on a mismatch"]
  R -.->|"no verdict"| O["OrderCreate is never blocked by it"]
```

| response field | from `ReceiptData` |
| --- | --- |
| `receipt` | `Receipt`: the tracking number, or an instant label's pickup code |
| `order_ref_id` | `OrderID`. The name follows [receipt_readers critique 2](../../technical/packages/receipt_readers/context_clarify.md#critique) |
| `customer_name` · `phone` · `address` | `CustomerName` · `Phone` · `Address`; `""` = not printed, or masked |
| **not in it** | a match flag, the typed receipt, a courier ([courier-is-not-read](../../technical/packages/receipt_readers/context_decision.md#courier-is-not-read)) |

⚠ Not decided here: how `Extract`'s **errors** reach the caller. The `result` enum is still my proposal
([an-unknown-label-is-not-an-error](./context_clarify.md#critique)).

---

## receipt-check-needs-a-login

> Owner (2026-10-05): **"for q2, signed user only"**, to *"who may call `ReceiptCheck`: anyone, or anyone signed in?"*
> (was Q2). As recommended. It narrows §What Exposed to Public 2: "public" here does **not** mean no login, as it did
> for the channel list ([the-channel-list-needs-no-login](#the-channel-list-needs-no-login)).

**The verdict.** Any signed-in user may call `ReceiptCheck`, whatever their role or team. A caller without a valid token
is refused. The channel reads stay open to everyone.

```mermaid
flowchart LR
  ANON["no token"] -->|"allowed"| L["ShipmentChannelList, ShipmentChannelByIds"]
  ANON -.->|"refused"| RC["ReceiptCheck"]
  USER["any valid token, any role"] -->|"allowed"| RC
  ROOT["ROLE_ROOT"] --> W["create, update, delete, restore"]
```

| | spec |
| --- | --- |
| policy | `request_policy = { allow_only_authenticated: true }` |
| scope | **no `use_scope` field**: the check stores nothing and reads no team's data, so there is no team to check |
| why not public | it parses a file the caller sends (up to 2 MB, barcode decoding, a PDF library that panics on hostile input), so an anonymous caller could loop it |

| RPC | policy |
| --- | --- |
| `ShipmentChannelList`, `ShipmentChannelByIds` | `allow_all` |
| `ReceiptCheck` | `allow_only_authenticated` — decided here |
| create / update / delete / restore | `roles: [ROLE_ROOT]` |

---

## a-label-outcome-is-a-result-not-an-error

> Owner (2026-10-05): **"yes"**, to *"outcomes as a field, not errors"* (critique an-unknown-label-is-not-an-error).

**The verdict.** Every answer `Extract` can give about a file comes back in a **successful** response, as a `result`.
Only a fault in the handler itself is a Connect error. A label the reader hasn't learned yet is normal, not a failure.

```mermaid
flowchart LR
  E["Extract"] -->|"ReceiptData"| R1["READ"]
  E -->|"neither exported error"| R2["UNKNOWN_LABEL"]
  E -->|"more than one label"| R3["MULTIPLE_LABELS"]
  E -->|"ErrNotShippingLabel"| R4["NOT_SHIPPING_LABEL"]
  E -->|"ErrUnreadable"| R5["UNREADABLE"]
  H["the handler itself breaks"] --> X["a Connect error"]
```

| `result` | the fields | the order form |
| --- | --- | --- |
| `READ` | filled, `""` where not printed or masked | fills the EMPTY fields, warns on a mismatch |
| `UNKNOWN_LABEL` | all `""` | nothing: the person types |
| `MULTIPLE_LABELS` | all `""`, never page 1 | "this file holds several labels" |
| `NOT_SHIPPING_LABEL` | all `""` | "this is not a shipping label" |
| `UNREADABLE` | all `""` | "this file can't be opened" |

⚠ `MULTIPLE_LABELS` reaches the caller only once the reader exports that error
([receipt_readers critique 4](../../technical/packages/receipt_readers/context_clarify.md#critique)). Until then a bulk
print is `UNKNOWN_LABEL`: still safe, since nothing is filled.

---

## receipt-check-caps-the-body-before-reading

> Owner (2026-10-05): **"yes"**, to *"a 3 MB request cap on this handler only"* (critique the-cap-arrives-too-late).

**The verdict.** The `ReceiptCheck` handler is mounted with `connect.WithReadMaxBytes` of 3 MB, so a larger request is
refused before it is read into memory. The contract still says the file's own limit: `max_len` 2 MB, `Extract`'s cap.

```mermaid
flowchart LR
  B["a request body"] --> T{"over 3 MB?"}
  T -->|"yes"| X["refused, never read"]
  T -->|"no"| V{"file over 2 MB, max_len?"}
  V -->|"yes"| Y["invalid argument"]
  V -->|"no"| E["Extract"]
```

| | spec |
| --- | --- |
| transport | `connect.WithReadMaxBytes(3 << 20)` on `ReceiptService` only; the channel handlers keep the default |
| why 3 MB | 2 MB of bytes is about 2.7 MB as base64 in JSON, which the browser sends |
| contract | `bytes file_content` with `min_len: 1, max_len: 2097152` |
| precedent | `settlement_importer_service/register.go` caps its file upload the same way |

---

## receipt-check-logs-only-the-result

> Owner (2026-10-05): **"yes"**, to *"log only the result"* (critique the-response-carries-a-buyer).

**The verdict.** Whatever `ReceiptCheck` logs carries the `result` and the file's size, never the receipt, the order
number, the buyer's name, address or phone, and never the bytes.

| logged | never logged |
| --- | --- |
| `result`, the file's size, the duration | `receipt`, `order_ref_id`, `customer_name`, `phone`, `address`, the file |

**Why.** The caller sent the file, so the response leaks nothing to them, but a log line would copy a buyer's address
into our logs. That's the same reason the receipt samples stay out of git
([receipt_readers Q5](../../technical/packages/receipt_readers/context_clarify.md#question)).

## the-receipt-check-prototype-is-accepted

> Owner, in chat (2026-10-23): **"for 5, i accept"** — after previewing the six `Pages/Order/OrderCreate` stories of the
> receipt file. `design_accept` for `ReceiptCheck`: the screen and the contract
> ([contract-accepted-with-the-screens](../../development_lifecycle_decision.md#contract-accepted-with-the-screens)). The
> backend pass may start.

**The verdict.** The prototype stands as built: the label PDF is read when it is attached, its two numbers fill only empty
boxes, a mismatch warns at Create, and several labels, a file that is not a label, and an unreadable file each say so —
while a label the reader does not know says nothing.

```mermaid
flowchart LR
  F["the label PDF, attached on the order form"] --> R["ReceiptCheck - shipment_service, 3 MB cap, login"]
  R -->|"known label"| N["both numbers - fill the empty boxes"]
  R -->|"multipleLabels, notShippingLabel, unreadable"| S["the card says so"]
  R -->|"unknownLabel"| Q["nothing shown"]
```

**What it accepts — every rule already decided:** [receipt-check-is-shipments](#receipt-check-is-shipments),
[receipt-check-takes-the-file-bytes](#receipt-check-takes-the-file-bytes),
[receipt-check-returns-what-the-library-reads](#receipt-check-returns-what-the-library-reads),
[receipt-check-needs-a-login](#receipt-check-needs-a-login),
[a-label-outcome-is-a-result-not-an-error](#a-label-outcome-is-a-result-not-an-error),
[receipt-check-caps-the-body-before-reading](#receipt-check-caps-the-body-before-reading),
[receipt-check-logs-only-the-result](#receipt-check-logs-only-the-result).

| | |
| --- | --- |
| not part of it | the label's recipient (name, phone, address) — read, not used; whether it fills the customer card is not asked yet |
| ✅ built *(2026-10-23)* | `shipment_v1/receipt_check.go` runs `san_receipt_readers.Extract` on the bytes and maps its answer to the `result`: `ErrUnreadable` → `UNREADABLE`, `ErrNotShippingLabel` → `NOT_SHIPPING_LABEL`, any other error → `UNKNOWN_LABEL`, the fields filled only on `READ`; it logs the result, the size and the time. `ReceiptService` is mounted in `register.go` with `connect.WithReadMaxBytes(3 << 20)`. Pinned by `receipt_check_test.go` on every real sample, through the mounted handler for the login and both caps. The order form's `receiptScan` mark is gone. ⚠ `MULTIPLE_LABELS` stays unreachable until the reader exports its error, and a 2 MB file of many pages costs seconds to over a minute of CPU: [ReceiptCheck.md](../../../audits/services/shipment_service/performances/ReceiptCheck.md). Flow: [rpc.md](../../services/shipment_service/rpc.md#receiptcheck--read-an-uploaded-shipping-label) |

## an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once

> Owner, in chat (2026-10-23): *"we dont care about page count, just add size limit filter its max 15 mb"*, then
> **"yes"** to *"15 MB on both, plus a limit of 2 checks at once, all inside this repo"*. Against the audit's page cap
> ([ReceiptCheck audit](../../../audits/services/shipment_service/performances/ReceiptCheck.md)).

**The verdict.** No page limit anywhere. A file attached to an order may be up to **15 MB**. At most **two** label checks
run at the same moment; a third is answered at once with "no check", and the person types the numbers as they do for any
label the check cannot read. A huge file can slow the label check, never the rest of the system.

```mermaid
flowchart LR
  A["a file attached to the order - up to 15 MB"] --> U["the document upload"]
  A -->|"a PDF"| C{"two checks already running?"}
  C -->|"yes"| N["no check - the person types the numbers"]
  C -->|"no"| R["ReceiptCheck reads it"]
```

**The spec.**

| | |
| --- | --- |
| the attachment | up to 15 MB — the upload's ceiling, on the form and in the document service (was 10 MB) |
| pages | never counted, never refused for their number |
| checks at once | two; the next is refused immediately (`ResourceExhausted`), and the form treats it as "no check" |
| ⚠ the label check's own size | still **2 MB** — the reader package caps it in its own code, in its own repository. Raising it is asked separately |
| supersedes | the audit's page cap, not taken |
| ✅ built *(2026-10-23)* | **15 MB:** `docstore.DefaultMaxSizeBytes = 15 << 20`, held by `RequestUpload` (declared size) and `ConfirmUpload` (the bytes that landed) — ⚠ ONE ceiling for every upload kind, so payment proofs, product images, profile pictures and order exports got 15 MB too ([rpc.md](../../services/document_service/rpc.md#two-phase-presigned-put-upload)); the order form's `MAX_BYTES` and its help text say 15 MB. Pinned by `confirm_upload_test.go` and `TestRequestUpload_TooLarge` (15 MB accepted, one byte more refused) and the `RefusesAFileOver15MB` story. **Two at once:** a buffered channel of 2 on shipment's `Service`, taken without waiting — a third `ReceiptCheck` is `ResourceExhausted` before the reader sees a byte, the slot is given back when `Extract` returns (a cancelled request keeps it until then), per API process. Pinned by `TestReceiptCheck_TwoChecksRunAtOnceAndTheThirdIsRefused` and the `ABusyCheckIsNoCheck` story (no notice, no toast). The 2 MB / 3 MB label caps are unchanged. Flow: [rpc.md](../../services/shipment_service/rpc.md#receiptcheck--read-an-uploaded-shipping-label) |
| 🔄 settled *(2026-10-26)* | the label check's own size stays 2 MB — [the-label-check-stays-at-2-mb](#the-label-check-stays-at-2-mb) |
| 🔄 *(2026-12-02)* | the ✅ row's *ONE ceiling for every upload kind* no longer holds for app files: the `app_file` type has its own **50 MB** (backlog #241); every other kind, the attachment included, keeps 15 MB — [root-publishes-apps-and-the-teams-download-them](../apps/context_decision.md#root-publishes-apps-and-the-teams-download-them) |

## the-label-check-stays-at-2-mb

> Owner, in chat (2026-10-26): **"A"** — to *"the label check's size: A keeps it at 2 MB, or B raises it to 15 MB, which
> needs a push to `san_receipt_readers`?"* As recommended. Closes the ⚠ row *"the label check's own size"* left open by
> [an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once](#an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once).

**The verdict.** The two limits answer different questions and stay different. **15 MB** is what a person may attach to
an order. **2 MB** is what the label check will read. A label is about 60 KB, so only a file that is not an ordinary
label falls between them — and for that file the check has nothing useful to say, while the PDF library's page lookup
would let a large crafted file cost up to an hour of CPU
([ReceiptCheck audit](../../../audits/services/shipment_service/performances/ReceiptCheck.md)).

```mermaid
flowchart LR
  F["a PDF attached to the order"] --> S{"its size"}
  S -->|"up to 2 MB"| C["the label check reads it - the numbers are filled in"]
  S -->|"2 to 15 MB"| U["attached, not read - answered unreadable, the person types the numbers"]
  S -->|"over 15 MB"| R["refused by the upload"]
```

**The spec.**

| | |
| --- | --- |
| the check reads | up to 2 MB — the reader's `maxSize`, the proto's `max_len`, the form's `LABEL_MAX_BYTES`; the request body cap stays 3 MB (2 MB as base64 in JSON) |
| a 2–15 MB PDF | uploads and attaches as any file; the form answers it `unreadable` without sending it, and the person types the tracking number and the order id |
| `san_receipt_readers` | unchanged — nothing is pushed to it |
| ✅ built | nothing to build — this is what runs today ([receipt-check-caps-the-body-before-reading](#receipt-check-caps-the-body-before-reading)) |

---

## the-channels-are-what-orders-ship-by

> Owner, in chat (2026-10-31): *"yes, follow your recomendation"* — answering [Q1](./context_clarify.md#question), *are
> SPX, GrabExpress, J&T Cargo, ID Express, LEX, AnterAja, GoSend and Pos Indonesia channels?* As recommended, and seeded the
> way [the-three-channels-are-seeded](#the-three-channels-are-seeded) seeded the first three.

**The verdict.** Every courier our live orders ship by is a channel. The eight that labels from live orders show, and
that [context.md](./context.md) §Shipment Channel That Exists did not list, arrive with a migration — so every database,
production included, has them before root does anything, and [no-order-without-a-courier](../order/context_decision.md#no-order-without-a-courier)
can be built without refusing an order a seller ships today. The list is **what orders actually ship by**, checked
against real labels, not a fixed set.

```mermaid
flowchart LR
  L["a live order's label"] --> C{"which courier carries it?"}
  C -->|"jne, jnt, sicepat - 00001"| Y["its channel"]
  C -->|"the eight - 00002"| Y
  K["a KiriminAja booking"] -->|"the courier it booked, e.g. ID Express"| C
  Y --> O["the order's shipment_channel_id"]
```

**The spec.**

| code | name | seen on |
| --- | --- | --- |
| `spx` | SPX Express | Shopee labels — instant, `STD`, `ECO` |
| `grabexpress` | GrabExpress | a same-day label |
| `jntcargo` | J&T Cargo | a TikTok label — J&T's freight brand, not J&T Express (`jnt`) |
| `idexpress` | ID Express | a label booked through KiriminAja |
| `lex` | LEX | Lazada's own courier |
| `anteraja` | AnterAja | Shopee labels |
| `gosend` | GoSend | a same-day Shopee label |
| `pos` | Pos Indonesia | Shopee labels |

| | |
| --- | --- |
| where | [00002_seed_more_shipment_channels.sql](../../../backend/services/shipment_service/db_migrations/00002_seed_more_shipment_channels.sql) — rows, no schema change |
| a code root already made | kept as it is: the insert skips a code that exists (`ON CONFLICT (code) DO NOTHING`), deleted or not ([a-deleted-code-is-restored-not-recreated](#a-deleted-code-is-restored-not-recreated)) |
| down | removes nothing — a channel is never removed ([a-channel-is-soft-deleted](#a-channel-is-soft-deleted)), an order may already point at one, and re-running up is harmless |
| an aggregator | never a channel — KiriminAja books a courier, and the order points at the courier it booked ([a-channel-is-a-courier](#a-channel-is-a-courier)) |
| the next courier | root adds it from the channels page; seeding it too is for one every database needs |

**What it leaves** (HARD RULE 11): [context.md](./context.md) §Shipment Channel That Exists still lists three — yours to
update, reported in the clarify's [the-channel-list-names-three](./context_clarify.md#the-channel-list-names-three).
[the-three-channels-are-seeded](#the-three-channels-are-seeded) stays true of `00001`.

---

## an-orders-resi-links-to-the-couriers-tracking-page

> Owner (Heri), in chat (2026-11-20): *"later we add A, but now B"* — **B for now, against my recommendation** (A was recommended) — to: *where should the order's tracking come from?* — A: a tracking aggregator (one paid API reading a resi across JNE, J&T, SiCepat, AnterAja and the others; the order shows the latest status and its history, refreshed on open and kept so repeat views cost no lookup; an account + API key from the owner); B: a link — the order shows its resi as a link to the courier's own tracking page (no cost, no account, the tracking itself not on the order); C: each courier's own API. The row it answers: [inventory/order.md](../../acceptances/inventory/order.md) given 67, *"parcel tracking shown on order"* ([the-handover-is-shipments-and-deferred](#the-handover-is-shipments-and-deferred) 🔄).

**The verdict.** **Now:** an order's resi links to its courier's own tracking page — the app reads no tracking itself, so [tracking-is-deferred](#tracking-is-deferred)'s open point (does tracking move the order's status or only report it) stays open. **Later:** A — an aggregator shows the tracking on the order; it comes as its own slice, with its account and key from the owner, and replaces or sits beside the link then.

**What it does NOT settle:** where each courier's link comes from (a link per [channel](#a-channel-is-a-courier), kept by root as [only-root-manages-channels](#only-root-manages-channels) says, is the build's default to show in the design accept), and which screens show it — both are drawn in the prototype first. ⛔ Not built.

✅ **Built 2026-11-20** (backlog #103) — the **Now** verdict: an order's resi links to its courier's own tracking page, one link per channel kept by root (`ShipmentChannel.tracking_url`, shipment `00003`, no backfill — every courier starts with none); the app still reads no tracking itself, so [tracking-is-deferred](#tracking-is-deferred)'s open point stays open. The screens are [the-tracking-link-prototype-is-accepted](#the-tracking-link-prototype-is-accepted)'s. Flow: [rpc.md](../../services/shipment_service/rpc.md#shipmentchannelcreate--shipmentchannelupdate--the-tracking-link).

🔄 *(2026-12-02)* **The Later: A arrives.** Owner: *"can in pkgs we have san_biteship, and implementing check tracking ?"* → [an-orders-tracking-is-read-through-biteship](#an-orders-tracking-is-read-through-biteship): the aggregator is Biteship; the link stays beside the tracking. ⛔ Not built — backlog #228, #229.

---

## the-tracking-link-prototype-is-accepted

> Owner (Heri), in chat (2026-11-20): *"A"*, as recommended — the first question of the #103 prototype's accept (pictures `D:/hermes/profiles/revamp_dev/accepts/accept103/` 01–18, README there): *"Approve the design as drawn? **A** approve, including the ↗ in the seller's list — a seller can follow a parcel in one click, and the list still fits the screen; **B** approve, but without the ↗ in the list, so only the order pages get the link."* The message listed the screens: the seller's order page (↗ *Lacak di situs kurir* beside the resi, the copy button stays), the warehouse's order page (the resi now shown, with the link), the seller's list (a small ↗ in the Resi column), root's *Channel Pengiriman* (one optional tracking link per courier; a courier with none stays copy-only).

**The verdict.** The tracking-link design ([an-orders-resi-links-to-the-couriers-tracking-page](#an-orders-resi-links-to-the-couriers-tracking-page)) is accepted as drawn, the seller's list ↗ included: root keeps one optional `https://` link per courier on *Channel Pengiriman* (`Link pelacakan`, `{resi}` where the number goes, URL-encoded); the ↗ *Lacak di situs kurir* opens it in a new tab beside the copyable resi on the seller's order page (Info and Pengiriman), on the warehouse's order page (which now shows the resi), and as an icon in the seller's list Resi cell; a courier with no link reads as today. The README's *build defaults* hold (every status; a deleted courier's link still opens; the pick page, the warehouse's queue, the print page, Find Parcel, the order form, restock / transfer / custom-shipment and return resis are left out).

*(Asked next: whether a link with no `{resi}` — a courier whose page cannot open on the number — is refused as drawn or accepted with the resi copied on the click.)*

⚠ Not built — go-live is backlog #103.

🔄 *(2026-11-20)* The question asked next is answered: a link without `{resi}` is refused, as drawn — [a-tracking-link-must-carry-the-resi](#a-tracking-link-must-carry-the-resi).

✅ **Built 2026-11-20** (backlog #103) — live as drawn: `tracking_url` on `ShipmentChannel` (read by List and ByIds, a deleted channel's included) and on `ShipmentChannelCreateRequest` / `ShipmentChannelUpdateRequest` (root only, `max_len` 500; Update writes it as sent, so an empty one clears it); the handler refuses a link that is not `https://`, holds no `{resi}` or is no address, each for its own reason (`shipment_v1/tracking_url.go`), and the table's CHECK holds the first two. Screens: *Channel Pengiriman*'s *Link pelacakan* column and optional field (hint, refusals on leaving the field, Simpan off until fixed); the ↗ *Lacak di situs kurir* (new tab, `noopener noreferrer`) beside the copyable resi on the seller's order page (Info reference + Pengiriman leg), on the warehouse's order page (its Info tab now shows the RESI, copyable), and as an icon in the seller's list Resi cell (its click does not open the order). The link is read from the session's courier catalogue, deleted couriers included — no request per row. The Storybook prototype (`trackingLinkPrototype.tsx`) is deleted; its stories are live (`Pages/Order/OrderDetailPage/Tracking link`, `Pages/Order/SellerOrderListPage/Tracking link`, `Pages/Shipment/ShipmentChannels/Tracking link`). Flow: [rpc.md](../../services/shipment_service/rpc.md#shipmentchannelcreate--shipmentchannelupdate--the-tracking-link).

---

## a-tracking-link-must-carry-the-resi

> Owner (Heri), in chat (2026-11-20): *"A"*, **against my recommendation (B)** — the second question of the #103 accept (mock `D:/hermes/profiles/revamp_dev/accepts/accept103/14_MOCK_q2_option_B_link_without_resi_desktop.png`, as drawn `11_proposed_channels_refuses_without_resi_desktop.png`): *"Some couriers' tracking pages may only work if you open the page and type or paste the resi yourself. What should happen when root saves such a link? **B** (recommended) accept it — the ↗ opens the courier's tracking page and copies the resi at the same time, so the person just pastes it; links that don't start with https:// are still refused; **A** (as drawn) refuse it — that courier gets no link, and its orders' resi stays copy-only."*

**The verdict.** A courier's tracking link must carry `{resi}` where the number goes: *Channel Pengiriman* refuses a link without `{resi}` (*Link harus memuat {resi}, di tempat nomor resi*), as it refuses one that is not `https://`, and the server refuses both. A courier whose page cannot open on the number gets no link — its orders' resi stays copy-only, as today.

⚠ Not built (backlog #103).

✅ **Built 2026-11-20** (backlog #103) — refused on the form (*Link harus memuat {resi}, di tempat nomor resi*, Simpan off) and by the server (`InvalidArgument` *the tracking link must hold {resi} where the resi goes*, on create and update), and by the table's CHECK `shipment_channels_tracking_url_shape`. Pinned by `TestShipmentChannelTrackingLink_RefusesEachForItsOwnReason` and the `Refuses a link without {resi}` story.

---

## an-orders-tracking-is-read-through-biteship

> Owner (Heri), in chat (2026-12-02, `revamp_dev` desktop chat): *"can in pkgs we have san_biteship, and implementing check tracking ?"* — his own instruction: the **Later: A** of [an-orders-resi-links-to-the-couriers-tracking-page](#an-orders-resi-links-to-the-couriers-tracking-page) (*"later we add A, but now B"*, 2026-11-20) arrives, with the aggregator named.

**The verdict.** The tracking aggregator is **Biteship** — its public tracking (`GET /v1/trackings/:waybill_id/couriers/:courier_code`) reads any resi from any source, one paid lookup each (Rp10 a request on the free plan; a monthly quota on the paid ones). A new package `backend/pkgs/san_biteship` is the only code that talks to it. Shipment owns the read ([tracking-is-deferred](#tracking-is-deferred)) and keeps the last answer per courier + resi, so a repeat view costs no lookup; the order shows the latest status and its history, the #103 link staying beside it. Tracking **reports** only — the order's status never moves from it, so [tracking-is-deferred](#tracking-is-deferred)'s open point stays open.

```mermaid
flowchart LR
  P["order page opens"] --> R["ShipmentTrackingGet: channel id + resi"]
  R --> K{"kept copy under 30 min, or a final status?"}
  K -->|"yes"| A["answer the kept copy - no lookup"]
  K -->|"no"| B["san_biteship: GET /v1/trackings/resi/couriers/code"]
  B --> S["keep it in shipment_trackings"] --> A2["answer: status + history"]
```

| point | ⚠ my spec |
| --- | --- |
| the package | `backend/pkgs/san_biteship`, inside this repo (a package of the root module, like `san_config`) — no own repo; `New(apiKey, opts…)` + `PublicTracking(ctx, waybill, courierCode)`; typed statuses; named errors (no key, refused key, resi not found, any other API error with its code and message); no retry, goroutine or timer — the caller decides; README, `doc.go`, a compiled `example_test.go`; tested against a fake server only — no test calls Biteship |
| the key | `biteship.api_key` in the app config (config.yaml / env `BITESHIP_API_KEY`) and `biteship.base_url` (default `https://api.biteship.com`; a test or the e2e backend points it at a fake). Never committed — the repo is public. No key → the read answers *not configured*, makes no call, and nothing else changes |
| which courier | a channel gains `biteship_courier_code` (`''` = Biteship cannot track it; that courier's orders keep the link only), seeded by a shipment migration: `jne`→jne, `jnt`→jnt, `sicepat`→sicepat, `anteraja`→anteraja, `idexpress`→idexpress, `pos`→pos, `jntcargo`→jntcargo, `gosend`→gojek, `grabexpress`→grab; `spx`, `lex` → `''` (not on Biteship's courier list). Root keeps it, like the tracking link ([only-root-manages-channels](#only-root-manages-channels)); its field on *Channel Pengiriman* comes with the screens |
| the read | `ShipmentTrackingGet` (channel id + resi) on shipment → a state (*tracked*, *courier not trackable*, *not configured*, *resi not found yet*, *lookup failed*), the latest status, the history newest first (time, status, note), Biteship's courier link, and when it was read. Signed-in users only — a lookup costs money (the channel reads stay public) |
| what is kept | one row per courier code + resi (trimmed, case kept) in a new `shipment_trackings`: the last answer and when it was read. A copy read in the last 30 minutes answers without a lookup; a final status (delivered, returned, cancelled, disposed) is never looked up again; a failed lookup answers the kept copy, if any, as *lookup failed*. No lock is held across the call — two opens at the same second may both pay; one row stays |
| which records | orders only (the decision's scope). Restock, custom-shipment and return resis can call the same read later — not in this build |
| the screens | the seller's and the warehouse's order pages, beside the resi and its ↗ link; *Channel Pengiriman*'s courier-code field. Drawn first — mock → the owner's accept → Storybook prototype → live |

*(Not asked — the build's defaults)*: the 30-minute window, a 10 s timeout per lookup, Biteship's statuses read in Indonesian words on the screens.

⛔ Not built — backlog #228 (the package + shipment's read), #229 (the screens).

✅ **Built 2026-12-02** (backlog #228) — the package and shipment's read, no screen yet: `backend/pkgs/san_biteship` (`New` + `WithBaseURL` / `WithHTTPClient`, `PublicTracking` — one request, no retry; typed `Status` with `Final()`; `ErrNoAPIKey` / `ErrUnauthorized` / `ErrNotFound` / `*APIError`; tested against a fake server only); the config's `biteship.api_key` / `biteship.base_url` (env `BITESHIP_API_KEY` / `BITESHIP_BASE_URL`) in both servers — no key, no client, and the read answers *not configured*; `ShipmentChannel.biteship_courier_code` seeded by shipment `00004` as the *which courier* row says (deleted channels too), root only on create and update (absent leaves it, `""` clears it); `ShipmentTrackingGet` (`ShipmentTrackingService`, any signed-in user) answers *tracked*, *not trackable*, *not configured*, *not found* or *lookup failed*, keeping one row per courier code + resi in `shipment_trackings` (30 minutes, a final status for good, an upsert, no lock across the lookup). Where Biteship's docs are silent the build maps a not-found from its code `40003003` or HTTP 404. The screens are #229. Flow: [rpc.md](../../services/shipment_service/rpc.md#shipmenttrackingget--a-resis-tracking-through-biteship).

🔄 *(2026-12-08)* The screens' mocks are accepted as drawn — [the-biteship-tracking-design-is-accepted](#the-biteship-tracking-design-is-accepted). ⛔ Screens not built — backlog #229.

✅ **Screens built 2026-12-08** (backlog #229) — [the-biteship-tracking-design-is-accepted](#the-biteship-tracking-design-is-accepted) carries what was built.

---

## the-biteship-tracking-design-is-accepted

> Owner (Heri), in chat (2026-12-08, `revamp_dev` desktop chat): *"A"*, as recommended — to the #229 mock accept (pictures `D:/hermes/profiles/revamp_dev/accepts/229/` 01–18, README there; asked first 2026-12-02 14:35, re-asked 2026-12-08): *"Do you accept this look? **A** (recommended): accept as drawn. I build the Storybook prototype next. On narrow screens (1181 px), the badge wraps under the resi. **B**: accept, but on narrow screens the badge shows only the status, and the time moves to a tooltip. **C**: change something."* The message listed: the seller's page (a status badge beside the resi, e.g. *Dalam perjalanan · 2 Des 10.14*, and the courier's real history under Pengiriman), the warehouse's page (the same badge beside RESI, the history as a new field under it), root's *Channel Pengiriman* (a new optional *Kode pelacakan*; empty = that courier is not tracked), and today's invented 4-row history removed.

**The verdict.** The tracking screens of [an-orders-tracking-is-read-through-biteship](#an-orders-tracking-is-read-through-biteship) are accepted as drawn in `accepts/229` (README *Design as drawn*):

| where | as drawn |
| --- | --- |
| the chip | the app's Badge, like the order status badge: `<latest status> · <time>` (id time format, `2 Des 10.14`); blue subtle in transit, green subtle when delivered; after the ↗ in the same wrapping row — the seller's Info reference and the warehouse's RESI; not repeated in the seller's Pengiriman leg |
| narrow column | the chip **wraps** under the resi (1181 px, picture 01b) — the time is not dropped (B not taken); on a phone it takes its own line |
| the trail | the leg's existing `Rail`, newest first, the newest dot in brand colour and its title bold, `time · note` under each; then one muted line *Dibaca HH.MM dari Biteship*; no refresh button |
| the warehouse's page | a new field **JEJAK PENGIRIMAN** in the *Pelanggan & pengiriman* grid, pinned under RESI — no existing field moves; on a phone it follows ID PESANAN |
| the states | *not trackable*: no chip, *Kurir ini tidak dilacak di aplikasi — buka ↗ di situs kurir* (the ↗ only when the courier has a link) · *not found*: no chip, *Resi belum terbaca di kurir — biasanya muncul beberapa jam setelah paket diserahkan* · *lookup failed* with a kept copy: the kept trail and chip, ⚠ *Gagal membaca data terbaru — menampilkan data HH.MM* in place of the *Dibaca* line · *not configured*: exactly today's screen |
| the ⚠ marks | *Jejak pengiriman*'s *belum diimplementasi* mark and the page's *1 bagian layar ini belum diimplementasi* bar go (they stay only while not configured, as today) |
| Channel Pengiriman | a **Kode pelacakan** column after *Link pelacakan* (mono, `—` when empty) and a fifth, optional field *Kode pelacakan (Biteship)* under *Link pelacakan*, hint *Kosong = pesanan kurir ini tidak dilacak di aplikasi*, no `*` |
| today's invented trail | `pages/order-detail/shipmentMock.ts` (`mockOutboundTrail`) is deleted — every Dikirim order today shows a made-up history |

| point | ⚠ my spec (not drawn — the build's defaults) |
| --- | --- |
| *lookup failed* with no kept copy | no chip; the trail area reads the *not found* line's place with *Gagal membaca data dari kurir — coba buka lagi nanti* |
| returned / cancelled / disposed | a chip like the others: red subtle for returned, grey subtle for cancelled and disposed |
| the courier's notes | shown as the courier wrote them (often English, upper case); the status word is Biteship's status in Indonesian (*picked* Diterima di gerai, *in_transit* Dalam perjalanan, *dropping_off* Dibawa kurir, *delivered* Terkirim, …) — Biteship has no *Tiba di kota tujuan*; such a row reads *Dalam perjalanan* with the courier's note |

*(Asked later: the return resi — [the-return-leg-waits-for-tracking](../../technical/frontend/order_detail_decision.md#the-return-leg-waits-for-tracking) said it is asked again when tracking is designed.)*

⛔ Not built — backlog #229 (Storybook prototype → live, no second accept).

✅ **Built 2026-12-08** (backlog #229, e2e pending) — the screens as drawn, live (no prototype phase: #228's read was already served, so the Storybook stories ARE the prototype, on the real stub): `frontend/src/features/shipment/tracking.ts` (`useShipmentTracking` — read ONCE per page open, only when the order has a courier and a resi, at any status; `trackingReadOf` maps each answer) and `ShipmentTracking.tsx` (`TrackingChip`, `TrackingTrail`); the seller's Info reference gets the chip after the ↗ (`OrderReferences`), Pengiriman the trail (`ShipmentLeg`, chip not repeated); the warehouse's RESI the chip and *Jejak pengiriman* as a field appended last, pinned to RESI's column (`InfoPanel`); *Channel Pengiriman* the *Kode pelacakan* column after the link and the optional *Kode pelacakan (Biteship)* field (lower-cased as typed, refused unless `[a-z0-9_]`, the value shown always sent — emptied clears it); `pages/order-detail/shipmentMock.ts` deleted; the trail's ⚠ mark and the page's strip only while *not configured*. ⚠ my spec, not drawn: a *Dibaca* / *menampilkan data* time read before today carries its day (`2 Des 13.05` — a final status is kept for good); an order with no resi reads *Belum ada resi — jejak pengiriman terbaca setelah resi diisi* and makes no read; a read the seat may not make (PermissionDenied — the admin monitor; the RPC is not NO_SIDE_EFFECTS) reads as before tracking, without the ⚠; any other read error shows the *failed, nothing kept* line; *on_hold*, *rejected* and *courier_not_found* chips are blue like in transit; Biteship's own `link` is not drawn (the channel's ↗ stays the courier's page); while the read is on its way the trail's place shows two skeleton lines. Stories: *Features/Shipment/Tracking*, *Pages/Order/OrderDetailPage/Tracking*, *Pages/Shipment/ShipmentChannels/Tracking code*.
