# Decisions — `settlement_importer.md`

What the owner settled, recorded before it is acted on. **Append-only** — a decision that is later
reversed is renamed and its references grepped (RULE 12), never quietly edited away. The open set is
[settlement_importer_clarify.md](./settlement_importer_clarify.md).

| decision | what it decided |
| --- | --- |
| [the-import-is-one-streamed-call](#the-import-is-one-streamed-call) | one server-streaming call per file — the file goes IN the call, is stored, read and posted record by record while the stream reports progress. No queue |
| [the-file-is-named-by-its-content-hash](#the-file-is-named-by-its-content-hash) | the stored statement's filename is the hash of its bytes, computed by the importer — the person's own filename is not sent |
| [superseded-an-imported-row-names-its-orders-creator-else-the-uploader](#superseded-an-imported-row-names-its-orders-creator-else-the-uploader) | ⛔ **superseded in part** by [user-id-is-the-orders-creator-else-the-shops-primary-cs](#user-id-is-the-orders-creator-else-the-shops-primary-cs) — a row whose ref finds an order named that order's creator, any other row the uploader, as both `actor_id` and `user_id` |
| [a-tiktok-row-finds-its-order-by-related-order-id](#a-tiktok-row-finds-its-order-by-related-order-id) | a TikTok row finds its order by `Related order ID`, on every row — never by `Order/adjustment ID`. Empty means the shop |
| [the-excel-reader-reads-every-statement](#the-excel-reader-reads-every-statement) | the importer parses no workbook itself — the Excel Reader package reads every statement, and stays a function: what to skip, look up, key and round is the importer's |
| [a-server-stream-is-authorized-on-its-request](#a-server-stream-is-authorized-on-its-request) | the access interceptor checks a SERVER stream's one request exactly as it checks a unary call. Client and bidi streams stay refused. Not built yet |
| [an-upload-is-never-reverted](#an-upload-is-never-reverted) | no file-level revert — what an import posts stays posted, and a wrong row is corrected by hand, row by row |
| [an-unmatched-ref-posts-to-the-shop](#an-unmatched-ref-posts-to-the-shop) | a ref that finds no order posts to the shop, under the uploader — it is not held |
| [an-import-request-is-a-shop-and-its-file](#an-import-request-is-a-shop-and-its-file) | an import request is the shop and the file's bytes — the same two fields for both platforms |
| [every-stream-message-is-a-leveled-log-line](#every-stream-message-is-a-leveled-log-line) | every message an import streams is a log line with a level — `INFO`, `WARN` or `ERROR` — and its text |
| [the-shop-is-checked-before-the-file-is-stored](#the-shop-is-checked-before-the-file-is-stored) | before the file is stored, the importer asks ShopService whether the caller may work on the shop and whether it is the right shop |
| [a-file-with-another-shops-orders-is-refused](#a-file-with-another-shops-orders-is-refused) | after extraction, a ref whose order is in ANOTHER shop of the team fails the whole file, before anything posts |
| [the-import-has-no-dry-run-for-now](#the-import-has-no-dry-run-for-now) | no dry run — an import posts as it reads. Deferred, not refused |
| [only-a-successful-withdrawal-is-recorded](#only-a-successful-withdrawal-is-recorded) | only a withdrawal that succeeded is recorded — a failed one, and the refund that returns it, are skipped |
| [an-import-finishes-whether-anyone-watches](#an-import-finishes-whether-anyone-watches) | an import finishes whether or not anyone watches — closing the tab ends the stream, never the import. No Cancel, no rollback |
| [the-row-key-is-the-only-dedupe](#the-row-key-is-the-only-dedupe) | duplicates are caught row by row, never file by file — a row whose key is already in the ledger is not posted again, and the same file twice is a second upload |
| [user-id-is-the-orders-creator-else-the-shops-primary-cs](#user-id-is-the-orders-creator-else-the-shops-primary-cs) | a row's `user_id` is its order's creator when its ref finds the order, else the shop's primary CS from `ShopAccessCheck` — decided row by row |
| [settlement-asks-the-shop-for-its-primary-cs](#settlement-asks-the-shop-for-its-primary-cs) | an imported shop row counts for the shop's primary CS, which settlement asks the shop service for and writes on the row — the importer passes no person |
| [cs-and-up-import-daily](#cs-and-up-import-daily) | the selling team's CS and up import — the settlement write set — and they import daily |
| [tiktok-affiliate-commission-posts-as-affiliate-fee](#tiktok-affiliate-commission-posts-as-affiliate-fee) | a TikTok order's affiliate commission posts as its own `affiliate_fee` row, beside a `fund` that carries the payout before it |
| [a-shop-with-no-primary-cs-cannot-import](#a-shop-with-no-primary-cs-cannot-import) | a shop with no primary CS cannot import — the shop check refuses the file with *"choose a primary CS first"* |
| [the-prototype-and-its-contract-are-accepted](#the-prototype-and-its-contract-are-accepted) | ✅ design_accept passed — the two pages, the dialog, the menu and the five-RPC contract are what the backend builds against |
| [the-source-is-named-importer](#the-source-is-named-importer) | an imported row's `source_type` is `importer` — renamed from `exporter` before the first import writes one |
| [the-screens-as-built-are-accepted](#the-screens-as-built-are-accepted) | ✅ the frontend as built is accepted — the import screens on the real API, the shop's primary CS, and the report's Withdrawn and Position to date |
| [two-live-orders-on-a-ref-post-to-the-shop](#two-live-orders-on-a-ref-post-to-the-shop) | a ref on two or more live orders posts to the shop, naming them — as an unmatched ref does |
| [the-import-pages-tab-note-stays-on-a-phone](#the-import-pages-tab-note-stays-on-a-phone) | on a phone the tab's explanation line stays, on every tab, wrapped whole |
| [a-phone-import-block-opens-only-its-order-link](#a-phone-import-block-opens-only-its-order-link) | a phone block opens nothing itself; only its order link opens the order |
| [the-import-detail-phone-prototype-is-accepted](#the-import-detail-phone-prototype-is-accepted) | the import detail page on a phone, as drawn |
| [a-shopee-row-books-the-kind-its-type-names](#a-shopee-row-books-the-kind-its-type-names) | a Shopee row books the kind its own type names (affiliate, ads, shipping, reimbursements) — the sync by `transaction_type`, the file by *Deskripsi*; an unknown one keeps its group's kind |
| [a-synced-row-reads-as-the-panel-shows-it](#a-synced-row-reads-as-the-panel-shows-it) | a synced wallet transaction is recorded in the panel's words — its title and its readable note (`title · note`), never Shopee's raw JSON comment |
| [the-extension-syncs-tiktok-statement-transactions](#the-extension-syncs-tiktok-statement-transactions) | a TikTok settled transaction syncs from the extension as Shopee's wallet one does — by hand, under `tiktok:statement:<id>`, one date line per shop BY DAY, booked by the file's Type table with the affiliate commission split |

## the-import-is-one-streamed-call

> `settlement_importer.md` §Rpc That Must Have 1–2 and §Flow *(owner, 2026-09-28)* —
> *"`TiktokSettlementImport(response) return (stream response)`"*, and a flow that uploads to the document
> service, extracts, then loops *"Every Settlement Record"*: post, *"Send Message Log"*, *"send step and
> count record for frontend progress render"* — and *"close stream"*.

**The verdict.** An import is **one server-streaming call per file** — the long-task shape of
[the code guideline](../../../guidelines/code-implementation-guideline.md#implementation-for-long-running-task-rpc).
The file travels in the request. The importer stores it in `document_service` first, extracts the records,
and posts them one by one, streaming a log line and the progress after each. The stream closing is the
import finishing. ⚠ **Amended** by [an-import-finishes-whether-anyone-watches](#an-import-finishes-whether-anyone-watches): the server closes it when the import finishes — a client that leaves early closes only its own end. It **overtakes** the clarify's recommendation to queue the file and return at once.

```mermaid
sequenceDiagram
    participant fe as Frontend
    participant import as Importer
    participant doc as Document Service
    participant settle as Settlement Service
    fe->>+import: the import call, carrying the file
    import->>doc: store it
    import-->>fe: message log
    import->>import: extract the records
    import-->>fe: count — how many records
    loop every record
        import->>settle: SettlementPost
        settle-->>import: created, or already there
        import-->>fe: message log, then step and count
    end
    import-->>-fe: close stream
```

### The spec

| | |
| --- | --- |
| shape | `rpc TiktokSettlementImport(…Request) returns (stream …Response)` — `ShopeeSettlementImport` the same |
| each response | `message`, the guideline's must-have — one slog line bound to the stream · plus `step` and `count`, so the screen draws progress without parsing a log |
| the file | in the request, not a `document_id`. The importer is therefore `document_service`'s client, through its shipped two-phase contract — `RequestUpload`, PUT, `ConfirmUpload` — under the uploader's own token |
| the order | **stored before it is read** — so a file the reader refuses is still kept, and that is exactly the file a developer needs: `cannot_open.xlsx` was one |
| per record | one `SettlementPost`. *Created* or *already there* is its idempotency on `unique_id`, already built |
| no queue | no worker, and no job table for a screen to poll |

### What it does NOT settle

- ⛔ **How a stream is authorized** — the access interceptor refuses every streaming RPC today:
  [importer Q7](./settlement_importer_clarify.md#question). ✅ **Answered** — [a-server-stream-is-authorized-on-its-request](#a-server-stream-is-authorized-on-its-request).
- **Whether the import finishes when nobody is watching** — [importer Q8](./settlement_importer_clarify.md#question). ✅ **Answered** — [an-import-finishes-whether-anyone-watches](#an-import-finishes-whether-anyone-watches).
- **A record that cannot post** — the flow draws two outcomes, the samples produce five:
  [critique 7](./settlement_importer_clarify.md#critique).

## the-file-is-named-by-its-content-hash

> Chat *(owner, 2026-09-28)* — *"make filename as content hash"*.

**The verdict.** The statement the importer stores in `document_service` is named by the **hash of its
bytes**, not by whatever the person's file happened to be called. The importer computes it over the bytes it
received; the client sends neither the name nor the hash.

```mermaid
flowchart LR
  B["the bytes, as received"] --> H["sha256 — 64 hex characters"]
  H --> N["the filename — the hash, plus .xlsx"]
  N --> R["RequestUpload"]
  H --> U["uploaded_files.content_sha256 — the same value"]
```

### The spec

| | |
| --- | --- |
| the name | the hash plus `.xlsx`. ⚠ **The extension stays**: `document_service` builds the storage key from the document's uuid and the filename's extension ([tokens.go:83](../../../backend/services/document_service/document_v1/tokens.go#L83)), so a bare hash would store the file with none |
| which hash | **sha256** — ⚠ *content hash* did not say which, so this part is my proposal. Not md5, the row keys' hash: once the hash is an identity ([importer Q9](./settlement_importer_clarify.md#question)), two different files must never share one, and sha256 costs the same. ⚠ **Amended** by [the-row-key-is-the-only-dedupe](#the-row-key-is-the-only-dedupe): the hash never became an identity — sha256 stays, at the same cost. 64 characters, inside the 255 `RequestUpload` allows |
| computed by | the importer, over the bytes it received — never a value the client sends |
| the request | carries **no `filename`** — there is nothing left for it to say |
| the person's own name for the file | not kept. The list tells files apart by shop and date range, which the platform's generated names do not |

### What it does NOT settle

- **What the same bytes do a second time.** The name alone dedupes nothing: `document_service` keys every
  object by a fresh uuid and nothing is unique on `documents.filename`, so one file uploaded twice is two
  stored copies with one name — [importer Q9](./settlement_importer_clarify.md#question). ✅ **Answered** — and that stands: the row
  keys dedupe, never the file ([the-row-key-is-the-only-dedupe](#the-row-key-is-the-only-dedupe)).
- ⚠ **The hash names BYTES, not a report.** Measured: 0 of the 26 samples share bytes, and the one re-saved
  pair — `awan_beban_return` and its `_simple` copy — hashes differently. A TikTok export also stamps its own
  `modified` time into the file, so re-downloading a period is new bytes too. What stops those from
  double-posting is the line keys, not the name.

## superseded-an-imported-row-names-its-orders-creator-else-the-uploader

> ⛔ **SUPERSEDED IN PART (2026-09-29) by [user-id-is-the-orders-creator-else-the-shops-primary-cs](#user-id-is-the-orders-creator-else-the-shops-primary-cs).**
> The owner replaced the section below with one that decides `user_id` only: a row with no order now goes to the
> shop's primary CS, not the uploader — and, by my reading, the log's actor stays whoever posted, so
> [importer Q10](./settlement_importer_clarify.md#question) closes. The order's creator for a row whose ref finds its
> order still stands. Kept as the record, per the header.

> `settlement_importer.md` §How We Decide `actor_id` / `user_id` in Settlement importer *(owner, 2026-09-28)* —
> *"if settlement record have ref id, query in order by `order_external_ref_id`, if not found use user id
> that carry on identity."*

**The verdict.** Every imported row names one person, chosen row by row. A row whose ref finds an order
names **that order's creator**. A row with no ref, or a ref that finds no order, names **the uploader** —
the identity on the import's token. That person is both the log's `actor_id` and the per-user report's
`user_id`.

It answers [analytic Q7](./analytic_context_clarify.md#question): **the uploader carries an imported
shop-level row** — a fee, an ad charge, a withdrawal — in the per-user report, and with
[the-user-carry-is-kept](./context_decision.md#the-user-carry-is-kept), for good. My recommendation there,
user 0, is declined — so the per-user list ranks whoever uploads by the shop-level money they bring in.

```mermaid
flowchart TD
  R["an imported record"] --> Q{"does it carry an order ref?"}
  Q -->|"no — a fee, an ad, a withdrawal"| U["the uploader — the identity on the import's token"]
  Q -->|"yes"| L["selling_service — the order by order_external_ref_id"]
  L -->|"found"| C["that order's creator"]
  L -->|"not found"| U
  C --> P["one person — actor_id on the log, user_id in the per-user report"]
  U --> P
```

### The spec

| | |
| --- | --- |
| the ref | Shopee: `No. Pesanan`. TikTok: `Order/adjustment ID` on an `Order` row, `Related order ID` on any other — an adjustment's own ID names no order. ⚠ My reading: the doc says *ref id*, and a TikTok row carries two · ✅ **Settled** by [a-tiktok-row-finds-its-order-by-related-order-id](#a-tiktok-row-finds-its-order-by-related-order-id): `Related order ID` on every row — the same order, by one rule |
| the lookup | `selling_service`'s, over RPC — `orders` is its table (HARD RULE 3). One call per file, never one per record ([critique 4](./settlement_importer_clarify.md#critique)). ⚠ `order_external_ref_id` is not unique yet: [superseded-an-order-is-unique-by-shop-and-marketplace-ref](../order/context_decision.md#superseded-an-order-is-unique-by-shop-and-marketplace-ref) is decided and not built |
| the order's creator | `orders.created_by_user_id` — the person settlement stamps on the order's account when it opens ([the-creator-is-stamped-on-the-state-row](./context_decision.md#the-creator-is-stamped-on-the-state-row)) |
| the uploader | the identity on the import's token. It stays on the importer's own row, `uploaded_files.created_by`, whoever each line names — so who brought a file in is never lost |
| the per-user report | **unchanged** — the fold already credits an order row to its creator and a shop row to its actor ([analytic_fold.go:72](../../../backend/services/settlement_service/settlement_v1/analytic_fold.go#L72)). What moves is the LOG: an imported order row's `actor_id` is its creator, not the uploader |

⚠ **It amends three recorded rows** that gave an exporter row *"the person whose login the exporter runs
under"* — in [every-entry-names-its-actor](./context_decision.md#every-entry-names-its-actor),
[actor-id-is-the-pic](./context_decision.md#actor-id-is-the-pic) and
[a-shop-addressed-row-is-attributed-to-its-actor](./context_decision.md#a-shop-addressed-row-is-attributed-to-its-actor).
Each is annotated where it stands. The PIC verdict itself holds, and this is it applied: *"the human
answerable for it, not merely whichever session happened to write the row"*.

### What it does NOT settle

- ⛔ **How the log comes to name the creator.** `SettlementPost` takes its actor from the caller's token and
  has no field for anyone else — [importer Q10](./settlement_importer_clarify.md#question).
- **Whether a ref that finds no order posts at all.** Posted, it lands on the shop for good; held, it waits
  for its order — [importer Q2](./settlement_importer_clarify.md#question). ✅ **Answered** — [an-unmatched-ref-posts-to-the-shop](#an-unmatched-ref-posts-to-the-shop): it posts.

## a-tiktok-row-finds-its-order-by-related-order-id

> Chat *(owner, 2026-09-28)* — *"tiktok use Related order ID"* — which of a TikTok row's two refs finds its
> order.

**The verdict.** A TikTok `Order details` row finds its order by **`Related order ID`**, on every row —
never by `Order/adjustment ID`. That one lookup addresses the row (`order_id`) and names its person
([superseded-an-imported-row-names-its-orders-creator-else-the-uploader](#superseded-an-imported-row-names-its-orders-creator-else-the-uploader) · 🔄 now [user-id-is-the-orders-creator-else-the-shops-primary-cs](#user-id-is-the-orders-creator-else-the-shops-primary-cs)). Empty means the row belongs to the shop. It settles the part of that decision's spec
I had flagged as my reading, and finds the same order on every sampled row — by one rule instead of two.

```mermaid
flowchart LR
  O["an Order row"] -->|"Related order ID is its own id"| F["find the order"]
  A["an adjustment"] -->|"Related order ID is the order it adjusts"| F
  S["a shop-level charge"] -->|"Related order ID is empty"| SH["the shop, under the uploader"]
  F -->|"found"| C["order_id, and the order's creator"]
  F -->|"not found"| Q["importer Q2 — post or hold"]
```

### The spec

| | |
| --- | --- |
| the column | `Related order ID` — `RelatedOrderRefID` on the reader's item |
| on an `Order` row | equal to the row's own id on **all 2,710** sampled — asserted by [TestTiktokAdjustmentsCarryAnAdjustmentID](../../../backend/pkgs/san_excel_readers/tiktok_test.go#L692) |
| on an adjustment | the order it adjusts — **8 of the 23** sampled. Its own `Order/adjustment ID` is an adjustment id, which names no order |
| empty | shop-level — **15 of the 23**: addressed to the shop, and named for the uploader |
| the reader | unchanged — both columns stay on the item, and which one to look up is the importer's call |

## the-excel-reader-reads-every-statement

> `settlement_importer.md` §General 2 *(owner, 2026-09-28)* — *"for reading excel, we use
> [Excel Reader](../../technical/packages/excel_readers/context.md)"*.

**The verdict.** The importer parses no workbook itself. Every statement is read by the Excel Reader
package — [`san_excel_readers`](../../../backend/pkgs/san_excel_readers/), one reader per platform — and the
importer works on the items it returns. The package stays a **function**: what to skip, which ref finds an
order, the key's prefix and the whole-rupiah conversion are the importer's policy, never the reader's. It
is what this design already drew, so nothing changes shape.

```mermaid
flowchart LR
  F["the stored file"] --> R{"Excel Reader"}
  R -->|"not this platform's file"| X["FAILED — nothing posted, the file kept"]
  R --> I["items — GenerateUniqueID, SettlementType"]
  I --> P["the importer's policy — skip, look up, key, whole rupiah"]
  P --> S["SettlementPost"]
```

### The spec

| | |
| --- | --- |
| Shopee | `NewShopeeSettlementDocument` → `GetItems()`. `GetShopUsername()` names the seller account the file was exported for |
| TikTok | `NewTiktokSettlementDocument` → `GetItems()` (`Order details`) and `GetWithdrawals()` (`Withdrawal records`). `GetCurrency()` is the IDR check ([critique 8](./settlement_importer_clarify.md#critique)) |
| per item | `GenerateUniqueID()` — the base of the importer's key · `SettlementType()` |
| the reader's refusals | `ErrNotShopeeReport` / `ErrNotTiktokReport` → the file FAILS, nothing posted · `ErrNoSettlementTypeMapping` → the line is HELD, or SKIPPED when the skip list names it ([critique 6](./settlement_importer_clarify.md#critique)). Never a panic: the vocabulary is open, and one new type must not end a file |
| the importer's policy, not the reader's | the skip list · [a-tiktok-row-finds-its-order-by-related-order-id](#a-tiktok-row-finds-its-order-by-related-order-id) · the key's `<platform>:<sheet>:` prefix · `float64` → whole rupiah ([critique 8](./settlement_importer_clarify.md#critique)) |

### What it does NOT settle

- ✅ **Accepted 2026-09-29 — the built item is the TikTok contract**
  ([the-built-tiktok-item-is-the-contract](../../technical/packages/excel_readers/context_decision.md#the-built-tiktok-item-is-the-contract)). Was:
  ⛔ **The TikTok key.** The reader's item IS its key, the reader doc's TikTok struct is Shopee's six columns,
  and the built one is a deviation still waiting on your word — [critique 14](./settlement_importer_clarify.md#critique).

## a-server-stream-is-authorized-on-its-request

> Chat *(owner, 2026-09-28)* — *"for q 7 yes"*, to [importer Q7](./settlement_importer_clarify.md#question):
> may the access interceptor authorize a SERVER stream?

**The verdict.** The access interceptor authorizes a **server stream** on its one request: when that request
is read, the same policy and team-scope check a unary call gets runs on it, before the handler's body does
anything. **Client and bidi streams stay refused** — they carry many messages, and "the request" means
nothing there. Both imports become callable once it is built.

```mermaid
sequenceDiagram
    participant c as caller
    participant i as access interceptor
    participant h as import handler
    c->>i: a server stream, carrying one request
    i->>i: wrap the connection's Receive
    Note over i,h: connect-go reads the request before the handler body runs
    i->>i: policy and team scope, checked on that request
    alt allowed
        i->>h: the request
        h-->>c: message, step, count, then close
    else denied
        i-->>c: denied, and the handler never runs
    end
```

### The spec

| | |
| --- | --- |
| which streams | **server** streams only. Client and bidi streams stay `Unimplemented` |
| where | the access interceptor ([interceptor.go:57](../../../backend/services/user_service/access_interceptors/interceptor.go#L57)) wraps the stream's connection, and its first `Receive` runs the check a unary call gets — policy, then team scope — unchanged |
| the scope in `ctx` | not available: `next` is called before `Receive` decodes the request, so a stream handler reads `team_id` off its own request |
| the proof | one test — a non-member calling a mounted server stream is refused before the handler runs, and a member streams |
| in the same commit | `CLAUDE.md` §Rules that are easy to get wrong, [docs/faq/contract.md](../../faq/contract.md#where-do-i-declare-who-may-call-an-rpc) and [docs/faq/workflow.md](../../faq/workflow.md#why-does-san-remote-have-its-own-token-instead-of-a-normal-login) — *server streams are authorized on their request, client and bidi streams are refused* — and the comment at [tools/san/remote/auth.go:34](../../../tools/san/remote/auth.go#L34) |
| ✅ state | **built 2026-09-29** (19c9a95) — a server stream's token is checked from its headers before the handler runs, and its one request through `Receive`, before the handler body; client and bidi streams stay refused. Was: not built |

🔄 *(2026-11-16, re-audit)* **Built** — as the *✅ state* row above says (19c9a95): `WrapStreamingHandler` (`user_service/access_interceptors/interceptor.go`) authorizes a server stream's one request in `Receive` and refuses client and bidi streams (`interceptor_test.go`: `TestServerStreamIsAuthorizedOnItsRequest`, `TestServerStreamRefusesANonMemberBeforeTheHandler`, `TestClientAndBidiStreamsAreRefused`). The index row's *Not built yet* is history.

## an-upload-is-never-reverted

> Chat *(owner, 2026-09-28)* — *"for q4, no, revert cost is hard"*, to
> [importer Q4](./settlement_importer_clarify.md#question): may an upload be reverted?

**The verdict.** There is **no file-level revert**. What an import posts stays posted — no
`UploadedFileRevert`, no `reverted` status, no revision suffix on a key. A wrong row is corrected the way
every settlement row is: a new row, by hand ([a-correction-is-a-new-row](./context_decision.md#a-correction-is-a-new-row)).
It **declines my recommendation**: a compensating row per row, a revision per line and a status to track
them cost more than they are worth to you.

```mermaid
flowchart LR
  P["an import posts a row"] --> K["its key is taken, for good"]
  K --> A["the same line again answers already there"]
  K --> W{"was the row wrong?"}
  W -->|"an order row"| O["reversed by hand, on the order's Settlement tab"]
  W -->|"a shop row"| N["no screen lists it — only the API"]
```

### The spec

| | |
| --- | --- |
| gone from the design | `UploadedFileRevert` · the **Revert** action · the `reverted` status · `uploaded_file_lines.revision` · the `:r<n>` key suffix |
| a wrong order row | reversed by hand, row by row, on the order's Settlement tab — its per-row Reverse is built |
| a wrong shop row | ⚠ **no screen** — no RPC lists a shop's own rows yet ([state report](../../development_state/settlement/context.md)), so it is offset through the API or not at all |
| what protects the ledger now | checking BEFORE the post — the shop guard ([importer Q3](./settlement_importer_clarify.md#question)) and a dry run ([importer Q11](./settlement_importer_clarify.md#question)) · ✅ the file check decided — [a-file-with-another-shops-orders-is-refused](#a-file-with-another-shops-orders-is-refused) · ⚠ the dry run declined for now — [the-import-has-no-dry-run-for-now](#the-import-has-no-dry-run-for-now) |

### What it accepts

- **A mistake at the first import stays** unless someone offsets it by hand, row by row: a wrong mapping, a
  file in the wrong shop, a line posted to the shop before its order existed ([an-unmatched-ref-posts-to-the-shop](#an-unmatched-ref-posts-to-the-shop)), a
  TikTok key that moves ([importer critique 14](./settlement_importer_clarify.md#critique)).

## an-unmatched-ref-posts-to-the-shop

> Chat *(owner, 2026-09-28)* — *"for 3. post it to shop"*, to [importer Q2](./settlement_importer_clarify.md#question)
> as last put: a ref that finds no order — post it to the shop, or hold it for its order?

**The verdict.** A line whose ref finds **no order** is **posted to the shop** (`order_id = 0`), under the
uploader ([superseded-an-imported-row-names-its-orders-creator-else-the-uploader](#superseded-an-imported-row-names-its-orders-creator-else-the-uploader) — ⚠ **amended** by [user-id-is-the-orders-creator-else-the-shops-primary-cs](#user-id-is-the-orders-creator-else-the-shops-primary-cs): the uploader stays its actor, and the report counts it for the shop's primary CS). It is not held, so the shop's report carries every line of the file from
the day it is imported. It **declines my recommendation** to hold the line until its order exists.

```mermaid
flowchart LR
  L["a line with a ref"] --> Q{"its order exists?"}
  Q -->|"yes"| O["posted to the order, under its creator"]
  Q -->|"no"| S["posted to the shop, under the uploader"]
  S --> F["for good — the order, entered later, never receives it"]
```

### The spec

| | |
| --- | --- |
| the row | `order_id = 0`, the file's `shop_id`, the uploader as actor, the line's own key |
| the importer's own record | outcome `posted`, reason `no_order` — so a file's page can say how many lines went to the shop for want of an order |
| the order, entered later | never receives the line: posting it under the order is refused, because the shop's account already holds its key ([post_entry.go:338](../../../backend/services/settlement_service/settlement_v1/post_entry.go#L338)), and nothing reverts ([an-upload-is-never-reverted](#an-upload-is-never-reverted)) |
| held now | only what cannot post at all — a type nobody mapped, a fractional amount, a refusal from settlement |

### What it accepts

- **An order entered after its statement was imported stays short for good.** Its Settlement tab shows the
  sale with nothing received, and the per-user report shows its creator short by that amount and the
  uploader ahead by it. ⚠ **Amended** by [user-id-is-the-orders-creator-else-the-shops-primary-cs](#user-id-is-the-orders-creator-else-the-shops-primary-cs): the shop's primary CS ahead by it, not the uploader.

## an-import-request-is-a-shop-and-its-file

> `settlement_importer.md` §Rpc Detail 1–2 *(owner, 2026-09-28)* — for TikTok and for Shopee,
> `message Payload { uint64 shop_id  bytes file_content }` — and §Rpc That Must Have, now
> `(request) return (stream response)`.

**The verdict.** An import request is **the shop and the file's bytes** — the same two fields for both
platforms. The file rides in the call, as [the-import-is-one-streamed-call](#the-import-is-one-streamed-call)
already had it, and nothing else describes it: no filename
([the-file-is-named-by-its-content-hash](#the-file-is-named-by-its-content-hash)), and no platform — the RPC
says which.

```mermaid
flowchart LR
  S["shop_id — the shop the person picked"] --> Q["the import request"]
  F["file_content — the statement's bytes"] --> Q
  Q --> I["TiktokSettlementImport or ShopeeSettlementImport"]
```

### The spec

| | |
| --- | --- |
| `shop_id` | the shop the person picked. ⚠ The file does not confirm it — [importer Q3](./settlement_importer_clarify.md#question) is the check |
| `file_content` | the workbook's bytes, as uploaded — stored first, then read ([the-import-is-one-streamed-call](#the-import-is-one-streamed-call)) |
| both platforms | the same two fields |

### What it does NOT settle

- ✅ **Closed by [the-prototype-and-its-contract-are-accepted](#the-prototype-and-its-contract-are-accepted)** — the scope, the
  names and the cap below ship in the accepted contract. Was:
- ⛔ **The team scope** — with no `team_id`, only root and admin could call it ([critique 15](./settlement_importer_clarify.md#critique)).
- ⛔ **The names** — two messages called `Payload` do not compile ([critique 16](./settlement_importer_clarify.md#critique)).
- ⚠ **A size cap** ([critique 17](./settlement_importer_clarify.md#critique)) · **a dry-run flag** ([importer Q11](./settlement_importer_clarify.md#question)). ✅ The flag is declined for now — [the-import-has-no-dry-run-for-now](#the-import-has-no-dry-run-for-now).

## every-stream-message-is-a-leveled-log-line

> `settlement_importer.md` §Rpc Detail 3 *(owner, 2026-09-28)* —
> `enum LogLevel { UNSPECIFIED, INFO, WARN, ERROR }` and `message Response { LogLevel level  string message }`.

**The verdict.** Every message an import streams is **a log line with a level** — `INFO`, `WARN` or
`ERROR` — and its text. It meets the guideline's one must-have, `string message`, and adds what the
guideline's text-only line lacks: how serious the line is, so the screen can colour it and count what went
wrong without reading it.

```mermaid
flowchart LR
  L["the importer logs a step"] --> V{"its level"}
  V -->|"INFO"| I["progress, a line posted or already there"]
  V -->|"WARN"| W["a line that did not post — held, skipped, refused"]
  V -->|"ERROR"| E["the file failed — the stream ends"]
```

### The spec

| | |
| --- | --- |
| the enum | `LOG_LEVEL_UNSPECIFIED = 0`, then `INFO`, `WARN`, `ERROR` — lint-clean as written |
| which level | ⚠ my proposal: **INFO** for progress and for a line posted or already there · **WARN** for a line that did not post · **ERROR** for the file failing — the last message before the stream ends |
| the binding | the guideline binds slog to the stream through an `io.Writer` ([code-implementation-guideline.md](../../../guidelines/code-implementation-guideline.md#implementation-for-long-running-task-rpc)), which hands over formatted text — the level is inside it, not a field. To fill `level`, bind a `slog.Handler`: it receives each record's level beside its message |

### What it does NOT settle

- ✅ **Closed by [the-prototype-and-its-contract-are-accepted](#the-prototype-and-its-contract-are-accepted)** — the response
  carries `step`, `count` and `file`. Was:
- ⚠ **The progress your flow sends.** §Flow sends a count and a step, and this response carries neither —
  [Contradiction](./settlement_importer_clarify.md#the-flow-sends-a-step-and-a-count-and-the-response-has-nowhere-to-put-them).

## the-shop-is-checked-before-the-file-is-stored

> `settlement_importer.md` §Flow *(owner, 2026-09-28)* — a *"Validation File Flow"* block, first in the flow:
> *"check shop: is caller that access on shop, is shop correct"*, sent to the Shop Service, then *"Send Message
> Log"* — and only then the upload. The separate `## How We Validate File` it grew from is gone.

> 🔄 *(2026-09-29)* `ShopService` moves to its own `shop_service` —
> [the-shop-gets-its-own-service](../shop/context_decision.md#the-shop-gets-its-own-service). Read *`selling_service`*
> below as *`shop_service`*. The call is `ShopAccessCheck`, and who may import is
> [a-write-needs-a-grant-or-a-manager](../shop/context_decision.md#a-write-needs-a-grant-or-a-manager).

**The verdict.** Before the file is stored, the importer asks `selling_service`'s **ShopService** two things
about the shop the request names: may **this caller** work on it, and is it the **right shop**. Only then is
the file uploaded, read and posted.

```mermaid
sequenceDiagram
    participant fe as Frontend
    participant import as Importer
    participant shop as ShopService
    participant doc as Document Service
    fe->>import: the import request
    import->>shop: the shop, under the caller's token
    shop-->>import: the shop, and whether the caller may work on it
    alt the caller may, and it is the right shop
        import->>doc: store the file
        import-->>fe: message log, then the import runs
    else refused
        import-->>fe: an ERROR line, the stream ends, nothing stored
    end
```

### The spec

| | |
| --- | --- |
| the service | `ShopService`, in `selling_service` ([selling.proto](../../../proto/warehouse/selling/v1/selling.proto)) — shops live there · ⚠ **Amended** by §Flow 1 *(owner, 2026-09-29)*: the call is **`ShopAccessCheck`** — the shop, its primary CS and the caller's access in one answer ([one-call-answers-the-shop-and-the-access](../shop/context_decision.md#one-call-answers-the-shop-and-the-access)) |
| the right shop | ⚠ my reading: `ShopDetail(team_id, shop_id)` answers it — the shop exists in the request's team, is not `deleted`, and its `marketplace` is the RPC's platform, so a TikTok file into a Shopee shop fails here · 🔄 read off `ShopAccessCheck`'s `shop` now · 🔄 *(2026-10-19)* a **closed** shop passes — its last payouts arrive after the close ([a-closed-shop-refuses-only-new-selling](../shop/context_decision.md#a-closed-shop-refuses-only-new-selling)) |
| the caller may work on it | shop access (#86): `shop_users`, one grant of one user to one shop. ⚠ **Nothing reads it today** except its own three RPCs, so this is its first enforcement — and who counts is [importer Q12](./settlement_importer_clarify.md#question), ➡ re-routed to [shop Q1](../shop/context_clarify.md#question) · 🔄 `ShopAccessCheck`'s `is_have_access` now |
| when it fails | ⚠ my proposal: an `ERROR` line naming what failed, then the stream ends |
| the order | before the upload — a refused request stores nothing |

### What it does NOT settle

- **Whether the FILE belongs to the shop.** The check runs before the file is read, so it proves the shop is
  right for the caller and the platform, not that the statement came from it — [importer Q3](./settlement_importer_clarify.md#question),
  after extraction.
- **Who counts as a shop's user** — its listed users only, or the team's owner and admin too:
  [importer Q12](./settlement_importer_clarify.md#question). ➡ Re-routed to [shop Q1](../shop/context_clarify.md#question) — the shop's own doc can answer it.
- ⚠ A TikTok export also carries **Tokopedia** orders (`Order Source`), and `MARKETPLACE_TOKOPEDIA` is its own
  value — whether a TikTok file may go into a Tokopedia shop waits on
  [excel_readers Q2](../../technical/packages/excel_readers/context_clarify.md#question).

## a-file-with-another-shops-orders-is-refused

> Chat *(owner, 2026-09-28)* — *"for q3, yes"*, to [importer Q3](./settlement_importer_clarify.md#question):
> refuse a file whose orders belong to ANOTHER shop?

**The verdict.** After the file is read, every ref is looked up across the request's **team** in one call. If
any ref's order is found in the team but **not in the chosen shop**, the file **fails** before anything posts:
an `ERROR` line names the shop those orders belong to, and the stream ends. An order belongs to exactly one
shop, so a statement's orders say which shop it came from — this works for TikTok, whose file names no shop,
and needs no new column on `Shop`. It pairs with [the-shop-is-checked-before-the-file-is-stored](#the-shop-is-checked-before-the-file-is-stored): that check proves the shop, this one
proves the file.

```mermaid
flowchart LR
  E["the file, extracted"] --> L["one lookup — every ref, across the team"]
  L --> C{"a ref whose order is in ANOTHER shop?"}
  C -->|"yes, even one"| F["FAILED — an ERROR line names that shop, nothing posted"]
  C -->|"no"| P["the loop posts — refs with no order go to the shop"]
```

### The spec

| | |
| --- | --- |
| when | after extraction, in the one bulk order lookup — before the first post |
| the rule | a ref whose order is found in the team but not in the chosen shop. ⚠ My refinement: a ref the chosen shop also has counts as that shop's, so a ref two shops happen to share never fails a file by itself |
| one is enough | a single ref in another shop fails the whole file — a statement belongs to one shop, so one stray order means the wrong file |
| on failure | an `ERROR` line naming the shop the orders belong to · nothing posted · the stored file kept, and its row reads `failed` |
| refs with no order | not evidence either way — they post to the shop ([an-unmatched-ref-posts-to-the-shop](#an-unmatched-ref-posts-to-the-shop)) |

### What it does NOT settle

- ⚠ **A file with no findable order at all** — a brand-new shop, orders never entered, or another TEAM's
  statement, since the lookup sees only this team — cannot be checked, and posts on the person's word. With no
  revert, a dry run is what would show it — *0 of 830 lines found an order* ([importer Q11](./settlement_importer_clarify.md#question)). ⚠ Declined for now — [the-import-has-no-dry-run-for-now](#the-import-has-no-dry-run-for-now).
- ⚠ A Shopee file also names its seller (`Username (Penjual)`), but `Shop` stores no username and a TikTok file
  names nothing — so the orders stay the check that works for both.

## the-import-has-no-dry-run-for-now

> Chat *(owner, 2026-09-28)* — *"for q11 no need, its overkill for now"*, to
> [importer Q11](./settlement_importer_clarify.md#question): may an import run dry first?

**The verdict.** No dry run — **for now**. An import posts as it reads: there is no `dry_run` flag and no
preview. It **declines my recommendation** as more than the first version needs — deferred, not refused, and
adding it later changes nothing already built.

```mermaid
flowchart LR
  U["the shop check — before the upload"] --> X["extract the file"]
  X --> F["the file check — before the first post"]
  F --> P["post, line by line — nothing previews it"]
```

### The spec

| | |
| --- | --- |
| what guards an import now | two checks, both decided: the shop before the upload ([the-shop-is-checked-before-the-file-is-stored](#the-shop-is-checked-before-the-file-is-stored)) and the file's orders before the first post ([a-file-with-another-shops-orders-is-refused](#a-file-with-another-shops-orders-is-refused)) |
| what nothing catches | a file with no findable order — a new shop, orders never entered, another team's statement — posts on the person's word, and stays ([an-upload-is-never-reverted](#an-upload-is-never-reverted)) |
| what the person still sees | ⚠ my proposal: a line posted to the shop because its order is missing logs a `WARN`, though it posts — so the closing summary names every such line |
| adding it later | one `bool dry_run` on the request, and the post skipped when it is set |

## only-a-successful-withdrawal-is-recorded

> Chat *(owner, 2026-09-29)* — *"dont record failed withdrawal, only success"*, to
> [importer Q6](./settlement_importer_clarify.md#question): is a FAILED withdrawal booked?

**The verdict.** Only a withdrawal that **succeeded** is recorded — money that actually left for the bank. A
failed one is not, and neither is the refund that returns it. It **declines my recommendation** to book both
rows at face value: the ledger's withdrawals now equal the money that reached the bank.

```mermaid
flowchart LR
  W["a Penarikan Dana row"] --> S{"its status, and which way the money moves"}
  S -->|"Transaksi Selesai, money out"| R["RECORDED — a withdrawal"]
  S -->|"Gagal"| K["SKIPPED — the failed debit"]
  S -->|"money back in — Pengembalian Dana untuk Penarikan Gagal"| K2["SKIPPED — its refund"]
```

### The spec

| | |
| --- | --- |
| Shopee — recorded | a `Penarikan Dana` row with status `Transaksi Selesai` and money going out — 168 in the samples |
| Shopee — skipped | ⚠ my reading of *"only success"*: the `Gagal` debit **and** its refund — money coming back, described *"Pengembalian Dana untuk Penarikan Gagal"*, itself marked `Transaksi Selesai`. 2 pairs in the samples: `awan_wdgagal` at 5,899,085 and `luxy_wdgagal` at 3,977,187 |
| ⚠ the trap | skipping only `Gagal` keeps the refund — completed, +5.9M — and drops the debit: the shop reads 5.9M richer, for good |
| TikTok | recorded only when `Status` is `Transferred` — every sample is. Any other status is skipped |
| a skipped row | outcome `skipped`, reason `failed_withdrawal`, a `WARN` on the stream — so the file's page lists them |
| a status never seen | skipped too — a withdrawal still processing, say. Re-imported once it completes, it posts then: skipping writes nothing |
| ✅ the build | **built 2026-09-29** (5039c93) — `ShopeeSettlementDocument.GetDetails()` carries each row's `Status` and `Jenis Transaksi`, outside the hash, and the importer posts a `Penarikan Dana` only when it completed and money left. Was: the Shopee reader reads no `Status` column. It has to come from the DOCUMENT, beside the item and outside the hash ([hash-the-whole-struct](../../technical/packages/excel_readers/context_decision.md#hash-the-whole-struct)), so no key moves — [Contradiction](./settlement_importer_clarify.md#the-reader-leaves-the-status-out-and-the-importer-now-needs-it) |

### What it accepts

- **For a day, the ledger and Shopee's own balance differ.** Shopee shows the failed withdrawal leave and come
  back; the ledger never moves. By the refund's day they agree again.

## an-import-finishes-whether-anyone-watches

> Chat *(owner, 2026-09-29)* — *"no need cancel/rollback"*, to [importer Q8](./settlement_importer_clarify.md#question):
> does an import keep going after the person stops watching? Read as **yes** — nothing cancels an import, and
> nothing rolls it back.

**The verdict.** An import **finishes whether or not anyone is watching**. A closed tab, a sleeping phone or a
dropped connection ends the stream — the window onto the import — never the import itself. There is **no
Cancel**, and no rollback ([an-upload-is-never-reverted](#an-upload-is-never-reverted)).

```mermaid
sequenceDiagram
    participant fe as Frontend
    participant import as Importer
    participant settle as Settlement
    fe->>import: the import
    import->>settle: lines 1 to 400
    fe--ximport: the tab closes
    Note over import: the work is detached from the request, so it carries on
    import->>settle: lines 401 to 830
    import->>import: its row reads done
```

### The spec

| | |
| --- | --- |
| the work | detached from the request with `context.WithoutCancel` — it keeps the uploader's identity for every call, and drops only the cancellation |
| the stream | a window: once nobody listens, a failed send is noted once in the server log and the import carries on. Its log lines still reach the server log |
| no Cancel | nothing stops an import once it starts — the two checks refuse a wrong shop or a wrong file before anything posts |
| a server stopped mid-file | the file is half-posted, its row's `updated_at` stops moving, and the list shows it **interrupted** — ⚠ my proposal: *running* with no update for two minutes, worked out when listed, no sweeper |
| recovery | upload the same file again — every posted line answers *already there*, the rest post. Whether that re-runs the same row is [importer Q9](./settlement_importer_clarify.md#question) — ✅ **answered**: it does not, the same file again is a second row ([the-row-key-is-the-only-dedupe](#the-row-key-is-the-only-dedupe)) |

### What it accepts

- **Closing the tab does not stop an import.** A file that passes both checks posts in full.

## the-row-key-is-the-only-dedupe

> `settlement_importer.md` §Flow *(owner, 2026-09-29)* — the loop now opens *"row generate `GenerateUniqueID`"*,
> before *"post to settlement service"*. And in chat, to [importer Q9](./settlement_importer_clarify.md#question) — the
> same bytes a second time, a second upload or the first one re-run? — *"every row `GenerateUniqueID` so when its
> exist, dont post it"*.

**The verdict.** Duplicates are caught **row by row, never file by file**. Every row is keyed by the reader's
`GenerateUniqueID()`, and a row whose key is already in the ledger is **not posted again**. Nothing checks the
file itself: the same bytes a second time are a **second upload** — stored again, with their own row in the list,
and their lines answer *already there*. It **declines my recommendation** — the first upload re-run, the hash
unique per team — as unneeded: the row key already stops every double post.

```mermaid
flowchart LR
  F["an upload — a new file, or the same one again"] --> X["extract with san_excel_readers"]
  X --> K["each row — its GenerateUniqueID"]
  K --> P["SettlementPost under that key"]
  P -->|"a key the ledger has not seen"| N["POSTED"]
  P -->|"a key already in the ledger"| E["ALREADY THERE — nothing written"]
```

### The spec

| | |
| --- | --- |
| the key | the row's `GenerateUniqueID()` — the reader's hash of the row's own fields ([hash-the-whole-struct](../../technical/packages/excel_readers/context_decision.md#hash-the-whole-struct)). ⚠ Written `<platform>:<sheet>:<hash>` — the prefix is my proposal, from the clarify's key recipe |
| *"when its exist, dont post it"* | ⚠ my reading: settlement's own check, which already does it. `SettlementPost` finds the key, writes nothing and answers `created: false` — your flow's *"already exists"*. No lookup before the post: it would be a second call per row for the same answer |
| the same file twice | a second upload — stored again, a second row in the list. Every line answers *already there*, except a line held the first time whose type has been mapped since: that one posts now |
| an interrupted file | upload it again — a new row finishes the job. The first stays *interrupted*, with the same `content_sha256` |
| the file's hash | its name in `document_service`, never a key — nothing is unique on it and nothing looks it up |
| two people, one file, one moment | both run, and each line is written once: settlement locks the account before it looks for the key ([post_entry.go:225](../../../backend/services/settlement_service/settlement_v1/post_entry.go#L225)), so the later post answers *already there* |
| measured | a line keeps its key from file to file: **193 lines appear in two or more samples, and 0 change key** — 141 Shopee lines in a re-saved copy (`awan_beban_return` / `_simple`), 43 TikTok orders and 9 TikTok withdrawals in three overlapping downloads (`niko_*`) |

### What it leans on

- ⛔ **Settlement refusing a key that another SHOP holds — and today it does not.** Its key check compares only
  the order ([post_entry.go:338](../../../backend/services/settlement_service/settlement_v1/post_entry.go#L338)), as
  [the-idempotency-key-is-global](./context_decision.md#the-idempotency-key-is-global) specifies. Measured
  2026-09-29: a shop row's key posted to shop 30, then to shop 31 — and to a shop in another TEAM — answered
  *already exists* both times and returned shop 30's row. So a statement posted into the wrong shop, with no order
  to find, reads *already there* line by line in the right one, and nothing says where the money went —
  [settlement critique 7](./context_clarify.md#critique). ✅ **Fixed 2026-09-29** — [a-key-held-by-another-account-is-refused](./context_decision.md#a-key-held-by-another-account-is-refused):
  refused now, so such a line reads *refused*, never *already there*.
- ⚠ **The key staying put.** It is now the only thing between a re-download and a double post, so a TikTok period
  re-downloaded in the 2026-09 layout ([critique 14](./settlement_importer_clarify.md#critique)) matters more.

### What it accepts

- **One file uploaded twice is two rows in the list**, the second reading *already there* throughout.
- **An interrupted row stays interrupted** after the file is uploaded again — the row that finished it carries the
  same hash.
- **Uploading the same file again is the retry** — for an interrupted import, and for held lines once their
  mapping exists. A Reprocess button would be a convenience, not a need.

## user-id-is-the-orders-creator-else-the-shops-primary-cs

> `settlement_importer.md` §How We Decide `user_id` in Settlement importer in Every Rows *(owner, 2026-09-29)* — a
> flowchart per row: an order ref whose order exists → *"use user_id from order"*; no ref, or no such order →
> *"use primary_user_id from rpc `ShopAccessCheck`"*. It replaces §How We Decide `actor_id` / `user_id`.

**The verdict.** Every imported row's **`user_id`** — the person the per-user report counts it for — is decided row
by row. A row whose ref finds its order: **that order's creator**. A row with no ref, or a ref that finds no order:
**the shop's primary CS**, the `primary_user_id` that `ShopAccessCheck` returns
([one-call-answers-the-shop-and-the-access](../shop/context_decision.md#one-call-answers-the-shop-and-the-access)). It **supersedes**
the uploader as the fallback ([superseded-an-imported-row-names-its-orders-creator-else-the-uploader](#superseded-an-imported-row-names-its-orders-creator-else-the-uploader)).

```mermaid
flowchart TD
  R["an imported row"] --> Q{"does it carry an order ref?"}
  Q -->|"yes"| L["its order, looked up in selling_service"]
  L -->|"found"| C["user_id — that order's creator"]
  L -->|"not found"| P["user_id — the shop's primary CS, from ShopAccessCheck"]
  Q -->|"no — a fee, an ad, a withdrawal"| P
```

### The spec

| | |
| --- | --- |
| a row whose ref finds its order | its creator — the person stamped on the order's settlement account when the order was placed. ✅ **The per-user report already does this** ([analytic_fold.go:72](../../../backend/services/settlement_service/settlement_v1/analytic_fold.go#L72)): nothing to build |
| any other row | the shop's primary CS — `primary_user_id`, asked once per file by the shop check the importer already makes ([the-shop-is-checked-before-the-file-is-stored](#the-shop-is-checked-before-the-file-is-stored)) · 🔄 **Amended** by [settlement-asks-the-shop-for-its-primary-cs](#settlement-asks-the-shop-for-its-primary-cs): settlement asks for it on each imported shop row — the importer's own ask stays its check |
| which primary | the one at import time — not the one when the money moved |
| the log's `actor_id` | ⚠ my reading: **whoever posted — the uploader**, from the token, on every row. The section named `actor_id` / `user_id` and now names `user_id` only. So an order's Settlement page says *by* the uploader, and the report counts the row for the person your flow names |
| ⛔ getting a shop row to its primary CS | the fold counts a shop row for its ACTOR — the uploader — and nothing carries the primary to it: [importer Q13](./settlement_importer_clarify.md#question) — ✅ **decided**: [settlement-asks-the-shop-for-its-primary-cs](#settlement-asks-the-shop-for-its-primary-cs) |
| ⛔ a shop with no primary CS | the flow always ends on a person, and a shop can have none: [importer Q14](./settlement_importer_clarify.md#question) — ✅ **decided**: [a-shop-with-no-primary-cs-cannot-import](#a-shop-with-no-primary-cs-cannot-import) |

### What it replaces

- **The uploader as the fallback** — and with it the answer to [analytic Q7](./analytic_context_clarify.md#question):
  an imported shop-level row — a fee, an ad charge, a withdrawal — is carried by the shop's primary CS, not by
  whoever uploads. The per-user list no longer ranks the uploader by the shop's money.
- **[Importer Q10](./settlement_importer_clarify.md#question)** — how the log names the order's creator. By my reading
  it no longer has to: the actor stays whoever posted.
- ⚠ It **conflicts** with your 2026-09-10 answer that a shop row counts for its actor —
  [a-shop-addressed-row-is-attributed-to-its-actor](./context_decision.md#a-shop-addressed-row-is-attributed-to-its-actor).
  Recorded as a [Contradiction](./settlement_importer_clarify.md#an-imported-shop-row-goes-to-the-shops-primary-cs-and-a-shop-row-goes-to-whoever-posted-it).

### What it accepts

- **One person carries a shop's shop-level money for good** — every fee, ad charge and withdrawal an import brings
  in goes to the primary CS of the day ([the-user-carry-is-kept](./context_decision.md#the-user-carry-is-kept)).
- **Two names on one row** — the Settlement page's *by* is who posted it, and the report counts it for whose it is.

## settlement-asks-the-shop-for-its-primary-cs

> Chat *(owner, 2026-09-29)* — *"im prefer b"*, to [importer Q13](./settlement_importer_clarify.md#question): how does
> an imported shop row reach the shop's primary CS — (a) the importer passes the person on the post, or (b) settlement
> asks the shop service itself?

**The verdict.** **Settlement asks the shop.** When an imported row lands on a shop — no order — settlement asks
`selling_service` for the shop's primary CS and writes that person on the row as its **`user_id`**. The per-user
report counts the row for them. The importer passes no person. It **declines my recommendation** (a): nothing a
caller sends can name the person, at the price of a call to the shop service for every such row.

```mermaid
sequenceDiagram
    participant import as Importer
    participant settle as Settlement
    participant shop as ShopService
    import->>settle: SettlementPost — a shop row, source exporter
    settle->>shop: ShopAccessCheck — this shop
    shop-->>settle: primary_user_id
    settle->>settle: the row — user_id is the primary CS, the actor is the uploader
    settle-->>import: created
```

### The spec

| | |
| --- | --- |
| which rows | an **imported** row with **no order** — `source_type` `exporter`, the importer's source (its rename is the [Contradiction](./settlement_importer_clarify.md#the-service-has-a-third-name-and-the-contract-still-carries-the-first)). A shop row posted by hand keeps its actor ([a-shop-addressed-row-is-attributed-to-its-actor](./context_decision.md#a-shop-addressed-row-is-attributed-to-its-actor)); an order row keeps its stamped creator |
| the call | ⚠ my proposal: `ShopAccessCheck` — the shop call that already returns `primary_user_id` ([one-call-answers-the-shop-and-the-access](../shop/context_decision.md#one-call-answers-the-shop-and-the-access)) — under the caller's token, with the request's `team_id`. No second shop RPC |
| when | ⚠ my proposal: **before** the ledger transaction — never while the shop's account row is locked ([post_entry.go:295](../../../backend/services/settlement_service/settlement_v1/post_entry.go#L295)), or every post on that shop waits on the network |
| written | 🆕 `settlement_logs.user_id` — the person a row counts for, written once. 0 on every other row, meaning its actor |
| carried | `SettlementLogPosted` gains `user_id`, built from the row like every other field ([events.go:66](../../../backend/services/settlement_service/settlement_v1/events.go#L66)). The replay re-reads the events, so the person is written on the row — never asked again later |
| counted | the fold: an order row → its stamped creator · a shop row → `user_id` when set, else its actor ([analytic_fold.go:75](../../../backend/services/settlement_service/settlement_v1/analytic_fold.go#L75)) |
| the shop service fails | ⚠ my proposal: the post is **refused** — never a quiet fallback to the actor, which would count the row for the wrong person for good. The importer holds the line with its reason, and the same file again posts it |
| no primary CS | 0 from the shop — never counted for user 0. Refuse, or count for the uploader, is [importer Q14](./settlement_importer_clarify.md#question) — ✅ **refuse**: [a-shop-with-no-primary-cs-cannot-import](#a-shop-with-no-primary-cs-cannot-import) |

### What it costs

- ✅ **Built 2026-09-29** (9f20652) — `ShopPrimary`, an interface settlement owns, answered at the composition root by a Connect client to `ShopAccessCheck`. Was:
- ⛔ **Settlement's first call into another service.** Today it depends on its database, its event sender and the
  replay broker, nothing else ([service.go:50](../../../backend/services/settlement_service/settlement_v1/service.go#L50)). A `ShopService` client joins its Wire set, and
  [rpc.md](../../services/settlement_service/rpc.md) gains the flow in the commit that builds it (HARD RULE 3).
- **A call per imported shop row** — the whole file when no order is found, ~1,500 on the largest Shopee sample.
  The performance audit measures it once built.
- **Imports lean on the shop service line by line** — down mid-file, the rest of the file's shop lines are held.

## cs-and-up-import-daily

> Chat *(owner, 2026-09-29)* — *"for q1, yes cs and up and daily"*, to [importer Q1](./settlement_importer_clarify.md#question):
> who uploads, and how often?

**The verdict.** The selling team's **CS and up** import — the same people who may post to settlement — and they
import **daily**: each shop's statement, downloaded from the platform and uploaded that day. It is my recommendation.

```mermaid
flowchart LR
  P["CS, team admin, team owner — and root, admin"] --> D["every day, for each shop — download its statement"]
  D --> U["upload it — one import"]
  U --> L["the ledger — a day's rows land on their own day"]
```

### The spec

| | |
| --- | --- |
| the policy | `[ROOT, ADMIN, TEAM_OWNER, TEAM_ADMIN, TEAM_CUSTOMER_SERVICE]` on both import requests and `UploadedFileList` — the settlement write set ([the-write-set-is-cs-and-up](./context_decision.md#the-write-set-is-cs-and-up)), since every row posts under the uploader's token |
| ⛔ the scope | team-level roles need a `use_scope` field, and §Rpc Detail's request has none — as written, only root and admin could import ([critique 15](./settlement_importer_clarify.md#critique)) |
| which shops | a role lets a person import for the team; which of its shops is the shop check's ([shop Q1](../shop/context_clarify.md#question)) |
| daily | ⚠ my reading: a working rhythm, not a rule the system enforces — nothing refuses a second upload in a day or chases a missed one. Overlapping statements are safe ([the-row-key-is-the-only-dedupe](#the-row-key-is-the-only-dedupe)) |
| why daily | the report puts a row on the day it is posted ([posted-on-buckets-the-report](./context_decision.md#posted-on-buckets-the-report)) — uploaded daily, a day's money lands on its own day, give or take the platform's lag |
| a missed day | the list shows each file's own date range, so a gap is visible — ⚠ my proposal, from the clarify's screens |

### What it closes

- [Critique 1](./settlement_importer_clarify.md#critique) — the service had RPCs before a person or a job. Now it has both.
- [Critique 10](./settlement_importer_clarify.md#critique) — a late upload lands on its upload day. Daily keeps that lag to a day.

## tiktok-affiliate-commission-posts-as-affiliate-fee

> Chat *(owner, 2026-09-29)* — *"for q5 yes Split it out as its own affiliate_fee"*, to
> [importer Q5](./settlement_importer_clarify.md#question): does TikTok's affiliate commission get its own row?

**The verdict.** A TikTok order's **affiliate commission** posts as its **own `affiliate_fee` row**, beside the
order's `fund`. The `fund` row carries the payout **before** the commission, so the two together still equal
TikTok's `Total settlement amount`: the gap is unchanged, and its breakdown now shows the commission. It is my
recommendation.

```mermaid
flowchart LR
  R["a TikTok Order row — Total settlement amount 97,000"] --> F["fund — 100,000, the payout before the commission"]
  R --> A["affiliate_fee — minus 3,000, its key plus :affiliate_fee"]
  F --> S["together 97,000 — TikTok's own figure"]
  A --> S
```

### The spec

| | |
| --- | --- |
| the commission | the sum of the row's `Affiliate …` columns, read off the reader's `TiktokSettlementDetail` — the item carries no fee, and the split is the importer's policy ([the-excel-reader-reads-every-statement](#the-excel-reader-reads-every-statement)). ⚠ My proposal: every column whose header starts `Affiliate`, so a new one in the family is counted |
| measured | every TikTok layout carries four. `Affiliate Commission` and `Affiliate Shop Ads commission` hold money; `Affiliate partner commission` and `Affiliate Partner shop ads commission` are 0 in every sample. The 2026-09 layout adds `Affiliate commission deposit` and `… refund`, 0 in its one small file — unmeasured. On `shipping_issurance.xlsx`: −2,236,212 + −204,105 = **−2,440,317** |
| which rows | `Order` rows — the only ones carrying a commission, in 14 of 14 files. A row whose commission is 0 posts its `fund` alone |
| the two rows | `fund` = `Total settlement amount` − the commission · `affiliate_fee` = the commission, negative. Both address the same order, and both count for its creator |
| the keys | `fund` keeps the row's key; `affiliate_fee` is the same key plus `:affiliate_fee` |
| ⛔ a file with no affiliate column | ⚠ my proposal: **refused** at extraction. Posted whole, its `fund` would carry the commission already — and a later download that has the column would add an `affiliate_fee` beside it, under a key that is new. The commission, taken twice |
| the type | `affiliate_fee` is one of settlement's original eight — `SettlementPost` takes it and the report has its column today |

### What it accepts

- **The platforms differ.** Shopee's affiliate charges stay inside `marketplace_adjustment`, because its mapping reads
  `Tipe Transaksi` alone ([shopee-maps-on-tipe-transaksi-alone](../../technical/packages/excel_readers/context_decision.md#shopee-maps-on-tipe-transaksi-alone)).
- **A commissioned order posts two rows**, so a file's posted count is more than its line count.

## a-shop-with-no-primary-cs-cannot-import

> Chat *(owner, 2026-09-29)* — *"for q14, Refuse at the shop check with 'choose a primary CS first'"*, to
> [importer Q14](./settlement_importer_clarify.md#question): a shop with no primary CS — refuse, or count its rows for
> the uploader?

**The verdict.** A shop with **no primary CS cannot import**. The shop check refuses the file before it is stored —
an `ERROR` line, *"choose a primary CS first"* — and the stream ends. Nothing posts, and no row is ever counted for
nobody. It is my recommendation.

```mermaid
flowchart LR
  I["the import request"] --> C["ShopAccessCheck — the shop check"]
  C -->|"primary_user_id is 0"| X["ERROR — choose a primary CS first, the stream ends, nothing stored"]
  C -->|"a primary, and the caller has access"| S["store the file, then import"]
```

### The spec

| | |
| --- | --- |
| where | the shop check, before the file is stored ([the-shop-is-checked-before-the-file-is-stored](#the-shop-is-checked-before-the-file-is-stored)) — `ShopAccessCheck` answers `primary_user_id` 0 |
| the line | `ERROR` — *"choose a primary CS first"*, your words. ⚠ My proposal: the shop's name in front, so a person importing several shops knows which |
| settlement's half | ⚠ my reading: the same rule. A shop row whose shop answers no primary is **refused**, never counted for the uploader ([settlement-asks-the-shop-for-its-primary-cs](#settlement-asks-the-shop-for-its-primary-cs)). It catches a primary removed mid-import: the line is held, and the same file again posts it |
| who fixes it | whoever may choose a shop's primary — [shop Q7](../shop/context_clarify.md#question) |

### What it accepts

- **A shop that loses its primary stops importing** until someone picks another — which is what makes the gap visible.

## the-prototype-and-its-contract-are-accepted

> Chat *(owner, 2026-09-29)* — *"i have review the frontend, make it fully implemented"*, after the Storybook
> prototype — **Pages / Settlement / Imports** and **ImportDetail** — and its contract were put up for design_accept.

**The verdict.** The owner reviewed the prototype and **accepted it**: the `design_accept` gate
([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)) is passed. The two pages, the
dialog, the menu and the contract they carry
([contract-accepted-with-the-screens](../../development_lifecycle_decision.md#contract-accepted-with-the-screens)) are
what `backend_analysis` and the build work from — and *"fully implemented"* is the build's bar.

```mermaid
flowchart LR
  P["the prototype — two pages, the dialog, the menu"] --> A{"design_accept"}
  C["the contract — five RPCs"] --> A
  A -->|"accept, 2026-09-29"| B["backend_analysis"]
  B --> I["the interceptor, the shop, orders, settlement — then the importer"]
  I --> T["tests, then the audits, then the state report"]
```

### The spec — what was accepted

| | |
| --- | --- |
| the list | `/settlement/imports` — one row per upload: shop, the statement's own range, who and when, status, the four tallies · shop and status filters, paged · a running row refreshes every 5 s |
| the dialog | **Import File** — the shop picks the platform, an .xlsx up to 10 MB, then the stream: bar, tallies, log, and what did not post. Closing it keeps the import going |
| one file's page | `/settlement/imports/:fileId` — the tally, then the held · skipped · posted-to-the-shop rows, and the original to download |
| the menu | **Settlement Imports**, for a selling team's CS and up |
| the contract | [settlement_importer.proto](../../../proto/warehouse/settlement_importer/v1/settlement_importer.proto) — `TiktokSettlementImport` and `ShopeeSettlementImport` (server streams) · `UploadedFileList` · `UploadedFileByIds` · `UploadedFileLineList` |
| where it departs from §Rpc Detail | a scoped `team_id` ([critique 15](./settlement_importer_clarify.md#critique)) · one request and one response name per RPC (critique 16) · a 10 MB cap (critique 17) · `step`, `count` and `file` beside `level` and `message` (the step-and-count Contradiction). **All four close here** |
| my proposals in it | the 5 s refresh while a file runs · the .xlsx and 10 MB checks before sending · the refusal line names the shop — accepted with the screens |

### What it leaves to the build

- **The stub is the acceptance spec.** Every rule a story plays against
  [stubTransport.ts](../../../frontend/.storybook/stubTransport.ts) — the shop check before storing, a wrong-shop file
  refused after storing, an import that finishes after its stream is dropped — the server plays the same.
- ⚠ Your §Rpc Detail still reads `Payload` and `Response`, with no `team_id` — yours to update when you next edit it.
  What ships is the contract above.

🔄 *(2026-11-19)* The owner's later word widens the rows shown: his acceptance checklist ([settlement/settlement_importer.md](../../acceptances/settlement/settlement_importer.md), *open import detail*, 2026-11-17) asks for **each row shown with its result** — the rows posted to their own order and the rows already there too, not only the held · skipped · posted-to-the-shop rows above. Backlog #93.

✅ **Built 2026-11-19** (backlog #93, the 🔄 line above). One file's page now shows each of its rows with its result, in its own tab/list: after Held · Skipped · Posted to the shop (unchanged, in their place, the same counts) come **Posted** (`lines-tab-posted` — every posted row, as many as the tally's Posted: a row on its order says *Posted to its order* with the order a link under it, `line-order-<id>`; a row naming no order, such as a withdrawal, *Posted to the shop — the row names no order*; a row posted to the shop keeps its own reason and found orders) and **Already there** (`lines-tab-existing` — the rows whose key was already in the ledger, [the-row-key-is-the-only-dedupe](#the-row-key-is-the-only-dedupe), each *Already in the ledger — imported before*, its order linked when it has one). Same columns (date, ref, type, recorded as, amount, why), the same `UploadedFileLineList` read with an outcome filter per tab, paged on the server like the others. No proto, Go or schema change. Code: [index.tsx](../../../frontend/src/pages/settlement-import-detail/index.tsx), [queries.ts](../../../frontend/src/features/settlementImport/queries.ts); stories *Pages / Settlement / ImportDetail / Rows* (*Posted · each with its order*, *Already there*, *An empty view*) — the page's stories now grouped by part ([stories-are-grouped-by-the-part-of-the-screen](../../technical/frontend/context_decision.md#stories-are-grouped-by-the-part-of-the-screen)).

## the-source-is-named-importer

> Chat *(owner, 2026-09-29)* — *"Rename to importer"*, to the
> [Contradiction](./settlement_importer_clarify.md#the-service-has-a-third-name-and-the-contract-still-carries-the-first):
> imported rows are stored with `source_type` `exporter`, the service's old name — rename it before the first import
> writes one?

**The verdict.** A row the importer posts is `source_type` **`importer`** — the name of the service that writes it.
`exporter`, left from when the service was `export_service`, leaves the contract and the stored text. It is my
recommendation, and it lands before the first import, while nothing but tests and a local run has written the old
value.

```mermaid
flowchart LR
  E["exporter — SOURCE_TYPE_EXPORTER"] -->|"renamed 2026-09-29"| I["importer — SOURCE_TYPE_IMPORTER"]
  I --> R["every row settlement_importer_service posts"]
  M["manual — a person on the order page"] --> K["unchanged"]
  O["order — order_service's sale and cancel"] --> K
```

### The spec

| | |
| --- | --- |
| the enum | `SOURCE_TYPE_EXPORTER = 1` → `SOURCE_TYPE_IMPORTER = 1` — the number stays, so a stored binary reads the same. The JSON name changes, which is free while nothing sends it |
| the stored text | `exporter` → `importer` — in the mapper ([mapper.go](../../../backend/services/settlement_service/settlement_v1/mapper.go)), and a settlement migration rewrites any `exporter` row a test or a local run left behind |
| the sites | the proto, the mapper, settlement's tests, the Storybook fixtures, the frontend's source label |
| the record | the eight append-only decisions that say `export_service` stay as they are |

## the-screens-as-built-are-accepted

> Chat *(owner, 2026-09-29)* — *"Accept as built"*, to: the import screens are the prototype you reviewed, now on the
> real API, and two parts are new since that review — the shop pages' primary CS, and the report's Withdrawn and
> Position to date columns. Have you reviewed the frontend as built?

**The verdict.** The owner accepted the frontend **as built**. That covers the importer's screens on the real API,
and the two parts built after [the-prototype-and-its-contract-are-accepted](#the-prototype-and-its-contract-are-accepted)
to carry the decisions it depends on. No screen of this pass is waiting on a review.

```mermaid
flowchart LR
  P["the prototype — accepted before the build"] --> W["wired to the real API"]
  S["the shop's primary CS — badge, Make primary, No primary CS"] --> A{"accept as built, 2026-09-29"}
  R["the report — Withdrawn, Position to date"] --> A
  W --> A
  A --> D["the importer's screens are done"]
```

### The spec — what was accepted

| | |
| --- | --- |
| the import screens | `/settlement/imports`, **Import File**, `/settlement/imports/:fileId` — the accepted prototype on the real API (f163139, c9c1861) · e2e `settlement_imports.spec.ts` |
| the shop's primary CS | the **Primary CS** badge on its grant, **★ Make primary** on every other granted user for an owner or admin, a *No primary CS* warning on the shop's page and a badge on `/shops` ([the-primary-cs-is-a-flag-on-a-grant](../shop/context_decision.md#the-primary-cs-is-a-flag-on-a-grant), c9c1861) · e2e `shops.spec.ts` |
| the report | **Withdrawn** as its own column and total, and the headline **Position to date** ([the-report-headline-is-position-to-date](../../technical/frontend/settlement_report_decision.md#the-report-headline-is-position-to-date), 9f20652) · Storybook **Pages / Settlement / Report** |

## two-live-orders-on-a-ref-post-to-the-shop

> Owner, in chat (2026-10-15): *"for Settlement Q15, yes"* — answering [Q15](./settlement_importer_clarify.md#question),
> *a ref on two live orders — which one does a statement line post to?*, as recommended (option b). Raised by the order
> context's [a-duplicate-ref-is-warned-not-refused](../order/context_decision.md#a-duplicate-ref-is-warned-not-refused).

**The verdict.** A line whose ref finds **two or more live orders** in the shop is posted to the **shop**, exactly as a ref
that finds none ([an-unmatched-ref-posts-to-the-shop](#an-unmatched-ref-posts-to-the-shop)), and the import's result names
every order it found. No order is credited with money that may be another's. A live order still beats a cancelled one —
the common double, cancel and re-create, keeps posting to its one live order.

```mermaid
flowchart LR
  L["a statement line - SHP-123"] --> Q{"live orders with SHP-123 in this shop"}
  Q -->|"one"| O["that order - a cancelled one with the same ref is ignored"]
  Q -->|"none"| S["the shop - no_order"]
  Q -->|"two or more"| M["the shop - names 9001 and 9002"]
```

### The spec

| | |
| --- | --- |
| live orders found | one → that order · none → the shop, reason `no_order` · **two or more → the shop**, with its own reason |
| the importer's record | outcome `posted`, a reason that says *several live orders*, and the order ids it found — so a person can place the money |
| cancelled orders | still lose to a live one, as built |
| the build | ⚠ `orderInShop` ([import_run.go:534](../../../backend/services/settlement_importer_service/settlement_importer_v1/import_run.go#L534)) still picks the **newest** of two live orders — to change when this is built |

**What it accepts.** Like an unmatched line, the two orders' Settlement tabs show the sale with nothing received until a
person settles it by hand; the reason the doubles exist is kept out of this repository, so the system cannot place it.

---

## the-import-pages-tab-note-stays-on-a-phone

> Owner (Heri), in chat (2026-11-19): *"A"*, as recommended — to Q1 of the #94 Storybook prototype (the settlement import detail page on a phone, `pages/settlement-import-detail/stories/Phone.stories.tsx`; screenshots of the Held, Posted and Already there tabs at 390 px, 320 px with a long shop name, the desktop unchanged, and today's page at 390 px as BEFORE): the explanation line under the tabs (e.g. *"Baris ini tidak bisa tercatat… unggah file yang sama lagi"*) takes 2–4 lines on a phone — **A** keep it on every tab, as drawn (on *Ditahan* it is the only place that says how to retry, and it wraps whole); **B** hide it on every tab; **C** keep only *Ditahan*'s line.

**The verdict.** On a phone the import detail page keeps each tab's explanation line under the tab row, on **every** tab, wrapped in full — never cut or hidden.

⚠ Not built — the prototype only (backlog #94).

✅ **Built 2026-11-19** (backlog #94). Live on a phone: the page keeps each tab's note (`lines-note`) under the sliding tab row on all five tabs, wrapped whole — never clamped or hidden (the desktop draws it as before). Code: [index.tsx](../../../frontend/src/pages/settlement-import-detail/index.tsx); story *Pages / Settlement / ImportDetail / Phone* › *Every tab keeps its note* (a one-line clamp fails it).

---

## a-phone-import-block-opens-only-its-order-link

> Owner (Heri), in chat (2026-11-19): *"A"*, as recommended — to Q2 of the #94 Storybook prototype: what does a tap on a statement row's block do on a phone? A block names one order, two (a ref on several live orders) or none (held, skipped, withdrawals). **A** only the order link opens the order, as drawn — the same as the desktop row; **B** a block with exactly one order opens it on a tap (and lights up under the thumb), the others open nothing.

**The verdict.** On a phone a statement row's block opens **nothing** itself and does not light up under the thumb; only its order link(s) open the order — as the desktop row.

⚠ Not built — the prototype only (backlog #94).

✅ **Built 2026-11-19** (backlog #94). Live on a phone: each statement row is a block ([LineBlock.tsx](../../../frontend/src/pages/settlement-import-detail/components/LineBlock.tsx)) with no handler, role, tab stop or pointer of its own; only its order link(s) (`line-order-<id>`, `line-found-order-<id>-<order>`) open the order. Story *Pages / Settlement / ImportDetail / PhoneRows* › *A block opens only its order links* (a pointer on the block fails it).

---

## the-import-detail-phone-prototype-is-accepted

> Owner (Heri), in chat (2026-11-19): *"A"* to both questions of the #94 Storybook prototype (`pages/settlement-import-detail/stories/Phone.stories.tsx`, screenshots in the accept: Held, Posted to the shop, Posted, Already there at 390 px, 320 px with a long shop name, the desktop at 1366 unchanged, today's page at 390 px as BEFORE) — [the-import-pages-tab-note-stays-on-a-phone](#the-import-pages-tab-note-stays-on-a-phone), then [a-phone-import-block-opens-only-its-order-link](#a-phone-import-block-opens-only-its-order-link) — after being told the phone design would be recorded as accepted with the second answer.

**The verdict.** The import detail page reads on a phone as drawn: the shop as a 20 px title with its badges wrapping and Download as an icon on that row; the tally two a row; the five tabs (Held first, the accepted order) on one row that slides sideways and never shrinks; each statement row as a block — ref and amount (red when money left), the result with its order link(s), the importer's detail, the statement's type → what it was recorded as, the day · sheet; grey skeletons while loading (the next page keeps its rows; another tab never shows the previous tab's); the empty hint; the centred growing pager. Below `md` only — the desktop draws today's page.

*(Not asked — standing rules the go-live applies to the live page, both shells, per the prototype README:)* the growing pager, the empty hint, skeletons instead of a spinner, WIB time and short dates, and a Mobile story — each from its own existing decision.

⚠ Not built — the prototype only (backlog #94).

✅ **Built 2026-11-19** (backlog #94). Live, both shells. Below `md` the page draws the accepted phone design for real — `useIsMobile()`, a JS breakpoint, so one layout mounts; the Storybook-only gate `phonePrototype.tsx` is deleted. The standing rules apply on the desktop too, each from its own decision: one `GrowingPager` (`lines-pager`) in place of the old `Pagination` — 10 / 20 / 50 per page on a desktop, centred with no size on a phone ([every-list-pages-with-the-growing-pager](../../technical/frontend/context_decision.md#every-list-pages-with-the-growing-pager), [a-phone-pager-is-centred-without-a-page-size](../../technical/frontend/context_decision.md#a-phone-pager-is-centred-without-a-page-size)); the `EmptyHint` in place of the table on an empty tab, its title the old sentence and `lines-empty` kept ([an-empty-list-shows-a-hint](../../technical/frontend/context_decision.md#an-empty-list-shows-a-hint)); `ListSkeleton` for the file's and a tab's first load instead of a spinner, `import-detail-loading` / `lines-loading` ([motion-is-small-quick-and-shared](../../technical/frontend/context_decision.md#motion-is-small-quick-and-shared)); the by-line in the app's language and WIB (the full form) and the table's date cells short, *27 Sep* ([a-table-date-is-short-and-every-time-is-wib](../../technical/frontend/context_decision.md#a-table-date-is-short-and-every-time-is-wib)); and a new tab shows its skeleton until its own rows land, never the previous tab's (this decision's guard). Every existing test id kept; the prototype's new ones live as they were. No proto, Go or i18n change. Code: [index.tsx](../../../frontend/src/pages/settlement-import-detail/index.tsx), [LineBlock.tsx](../../../frontend/src/pages/settlement-import-detail/components/LineBlock.tsx); stories *Pages / Settlement / ImportDetail* › Default, **Mobile** right after it ([every-page-has-a-mobile-story](../../technical/frontend/context_decision.md#every-page-has-a-mobile-story)), *…/Phone* (7) and *…/PhoneRows* (10), and the desktop's *Rows*, *File* and *States* gained a story per standing rule.

----
## the-extension-syncs-shopee-wallet-transactions

> Chat *(owner, 2026-12-05)*, on the extension's Penyelesaian tab (Seller Centre's *Saldo Saya* transactions): *"can it
> sync to our settlement ?"* — offered A (the extension fetches Shopee's own Transaction Report and feeds
> `ShopeeSettlementImport`), **B** (post each transaction directly under Shopee's `transaction_id`, a new source), C (no
> sync): *"B"*. Then *"sync is manual per item or per selected, for prevent upload twice we have like unique ref right ?"*;
> asked how one transaction is kept from arriving once by file and once by sync — A (one date line per shop), B (match
> on order + type + amount + second, unverified), C (no guard): *"A"*.

**The verdict.** A CS syncs Shopee wallet transactions from the extension, **by hand — one row, or the rows they
select** — into the shop they pick. Each is posted to settlement **under Shopee's own transaction id**, so syncing it
again answers *already there*. Because a file's key (an md5 of its columns) can never equal a synced row's, **each shop
has one date line between the two sources**: a transaction at or before the shop's newest **file-imported** Shopee
transaction cannot be synced, and once a shop has synced, a later file upload **skips** its rows from the shop's first
synced transaction on.

```mermaid
flowchart LR
  T["a wallet transaction, picked in the panel"] --> L{"at or before the shop's newest file-imported row?"}
  L -->|"yes"| F["NOT SYNCED - Sudah lewat impor file"]
  L -->|"no"| M{"its type mapped, a withdrawal completed?"}
  M -->|"no"| H["NOT SYNCED - held / skipped, as a file line would be"]
  M -->|"yes"| P["SettlementPost under shopee:wallet:transaction_id"]
  P --> N["POSTED, or ALREADY THERE"]
  U["a later Shopee file upload for that shop"] --> S{"a row at or after the shop's first synced transaction?"}
  S -->|"yes"| K["SKIPPED - synced_by_extension, a WARN line"]
  S -->|"no"| I["imported as today"]
```

### The spec

| | |
| --- | --- |
| who, when | CS and up ([cs-and-up-import-daily](#cs-and-up-import-daily)); by hand only — a row's own action, or a selection + one button. Nothing syncs by itself |
| the shop | the shop the CS picks, as the import trusts it ([the-picked-shop-is-trusted-no-platform-ref](../shop/context_decision.md#the-picked-shop-is-trusted-no-platform-ref)); ⚠ my spec: it opens on the team's only Shopee shop the person may write on, as the panel's Kirim card does. The safety net is the import's own: a transaction whose order belongs to ANOTHER shop of the team is refused ([a-file-with-another-shops-orders-is-refused](#a-file-with-another-shops-orders-is-refused), per transaction here) |
| the key | ⚠ my spec `shopee:wallet:<transaction_id>` — settlement's global `unique_id`; a re-sync answers *already there* ([the-row-key-is-the-only-dedupe](#the-row-key-is-the-only-dedupe)) |
| the date line | per shop: the newest `at` among the shop's Shopee FILE lines that posted or were already there. A transaction with `create_time` at or before it is refused, reason `before_file_line`; the panel shows those rows *Sudah lewat impor file*, not selectable |
| the file side | once the shop has a synced transaction, a Shopee file upload for it SKIPS every row at or after the shop's EARLIEST synced transaction: outcome `skipped`, reason `synced_by_extension`, a `WARN` on the stream with the count — older rows import as today |
| the type | ⚠ my spec: Shopee's numeric `transaction_type` → the file's *Tipe Transaksi* group (the wallet page's own type filter groups them) → the reader's existing table ([the-excel-reader-reads-every-statement](#the-excel-reader-reads-every-statement)): order income → `fund`, *Penarikan Dana* → `withdrawal`, *Penyesuaian* → `marketplace_adjustment`, *Pembayaran dengan Saldo Penjual* → `marketplace_adjustment`; a type with no mapping is HELD (not posted, said so), as a file line is |
| withdrawals | only a completed one ([only-a-successful-withdrawal-is-recorded](#only-a-successful-withdrawal-is-recorded)); a failed one and its refund are skipped |
| the amount | whole rupiah, signed by Shopee's direction (`money_flow` 2 in, 3 out) |
| the order and the user | `order_sn` finds the order across the team, as a file's *No. Pesanan* does; `user_id` = the order's creator, else the shop's primary CS ([user-id-is-the-orders-creator-else-the-shops-primary-cs](#user-id-is-the-orders-creator-else-the-shops-primary-cs)); no order → posted to the shop ([an-unmatched-ref-posts-to-the-shop](#an-unmatched-ref-posts-to-the-shop)) |
| the source | ⚠ my spec: settlement's `SourceType` gains `SOURCE_TYPE_EXTENSION` — a platform's transaction posted one by one by a person from the extension, never a file |
| the record | ⚠ my spec: each sync call is kept like an upload — a row in the import list of kind *extension*, no stored file, its lines with their outcomes — so the import pages show what was synced, held or refused |
| what the panel reads | per row: synced already · before the file line · type not mapped · syncable — one read for the rows on screen |

### What it accepts

- **A shop that synced cannot later fill those days from a file** — the file's rows from the first synced transaction on
  are skipped, even for a transaction nobody synced. Sync it from the panel instead.
- **A transaction older than the shop's newest file row can only come from a file.**

✅ **Built 2026-12-05** (backlog #281, the backend half — the panel is #282) — `ShopeeWalletSync` posts up to 200 picked transactions a call through the import's own policy (the shop check, the order lookup across the team, the other-shop refusal **per transaction**, user_id, `SettlementPost`, outcomes), and `ShopeeWalletSyncState` (`NO_SIDE_EFFECTS`) answers SYNCED · BEFORE_FILE_LINE · NOT_MAPPED · SKIPPED · SYNCABLE plus the shop's file line. The ⚠ points, as built: **the key** `shopee:wallet:<transaction_id>`, as written; **the source** `SOURCE_TYPE_EXTENSION = 4` — settlement counts its shop rows for the shop's primary CS like an imported row, Entri Toko reads its statement line, and both settlement screens draw the *Impor* badge for it ([the-source-is-a-badge](../../technical/frontend/order_settlement_decision.md#the-source-is-a-badge) names no fifth); **the record** — an `uploaded_files` row of kind `extension` (00006), `document_id` / `content_sha256` empty (the file page already reads empty as no original, so no column became nullable), its period the transactions' Jakarta days, its lines on sheet *Saldo Saya*; the list labels it *Sinkron ekstensi* / *Extension sync* and its page shows no Download; **the type** — Shopee's numeric type → the file's *Tipe Transaksi* → the reader's table: the wallet page's *Tipe Transaksi* filter asks Seller Centre for its groups at run time (`get_wallet_transaction_types_meta`), so its bundle holds no number → option table; the table was derived from the page's own title chain instead — 101 102 → Penghasilan dari Pesanan (`fund`), 201 203 4000 4001 → Penarikan Dana (`withdrawal`), 501 502 503 → Pembayaran dengan Saldo Penjual (`marketplace_adjustment`), 401 402 406 407 408 411 415 461 468 471 474 477 (the *Penyesuaian oleh Shopee* titles) → Penyesuaian (`marketplace_adjustment`). **Unresolved — held as not mapped, one line in `shopeeWalletFileTypes` each:** 301 302 504 505 (refunds; the file reader maps no refund type either), 801 802 (SPinjam), 404 405 412 413 414 416 417 418 419 450 451 460 462 463 464 465 469 472 473 (their own titles, no proof which file type), 478 479 483 484 (no title at all). **Withdrawals** post only at Shopee `status` 3 (*Transaksi Selesai* — the bundle's status table: 1 initial, 2 processing, 3 completed, 4 failed, 100 partly completed) with money going out; the extension's `ShopeeSettlement` gained `optional int32 status` and its reader reads it. **The date line** compares a new `uploaded_file_lines.occurred_at` (00006) to the second; a line written before it carries 23:59:59 WIB of its day — the latest it can have been, so the file line is never drawn earlier than the truth. A refused shop check refuses the whole call (NotFound / PermissionDenied / FailedPrecondition) with nothing recorded. Not built, reported: a per-shop first-synced moment kept on a row (the sync line reads one index probe per sync call — 6 ms at 2,006 calls), and folding the sync's per-line row update into one.

🔄 *(2026-12-07)* **The badge: *Ekstensi* (owner A)** — see [the-source-is-a-badge](../../technical/frontend/order_settlement_decision.md#the-source-is-a-badge). Backlog #283.

🔄 *(2026-12-07)* **The type table is Shopee's own grouping.** The owner: *"why Adjustment for Affiliate Free Sample Shipping Fee cant sync"* — type 464 was held *Belum dipetakan*: #281 derived the table from the page's titles and could not prove 464's group. Read in his Seller Centre (2026-12-07): the wallet page's *Tipe Transaksi* filter comes from `GET /api/v4/seller/local_wallet/get_wallet_transaction_types_meta?client_type=1` → `transaction_tabs[]` (tab_type, tab_type_name, transaction_types, per money_flow the type names) — Shopee's OWN grouping: 1 `wallet_order_income` (101 102 2101 2102) → *Penghasilan dari Pesanan*; 2 `wallet_adjustment_filter` (401 402 404 405 406 407 408 411–419 460–465 468 469 471–474 477 478 479 483 484 2406 2407 — 464 is AFFILIATE_SAMPLE_SHIPPING_FEE_DEDUCT) → *Penyesuaian*; 3 `wallet_wallet_payment` (501 502 503 450) → *Pembayaran dengan Saldo Penjual*; 4 `wallet_refund_from_order` (301 302 451 504 505) → *Pengembalian Dana atas Pesanan*; 5 `wallet_withdrawals` (201 203 4000 4001) → *Penarikan Dana*; 8 `seller_loan` (801 802) → SPinjam. ⚠ my spec: the table follows those groups through the reader's existing file-type table, so a synced row books as its file row would (464 → `marketplace_adjustment`); groups the file table has no type for — refunds from orders and SPinjam — stay HELD, as their file lines are. Backlog #285.

✅ **Built 2026-12-07** (backlog #285) — *The type table is Shopee's own grouping*, as written: `shopeeWalletFileTypes` ([wallet_record.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/wallet_record.go)) now lists every type of `get_wallet_transaction_types_meta`'s tab 1 → *Penghasilan dari Pesanan* (`fund`), tab 2 → *Penyesuaian* (`marketplace_adjustment`), tab 3 → *Pembayaran dengan Saldo Penjual* (`marketplace_adjustment`) and tab 5 → *Penarikan Dana* (`withdrawal`) — 47 numbers, each with Shopee's own NAME beside it and a comment naming the endpoint and the 2026-12-07 read; #281's title-chain derivation comment is gone. **What changed against #281's ✅ list of unresolved types:** every one of its 21 mappings keeps its file type; newly mapped — 464 (AFFILIATE_SAMPLE_SHIPPING_FEE_DEDUCT, the owner's case) with 404 405 412 413 414 416 417 418 419 460 462 463 465 469 472 473 478 479 483 484 → *Penyesuaian*, 450 PAID_ADS_CHARGE → *Pembayaran dengan Saldo Penjual*, plus 2101 2102 (order income) and 2406 2407 (adjustment), which Shopee lists for MY only. **Still held** *Belum dipetakan*, as their file lines are (the reader has no type for the group): tab 4 refunds from orders — 301 302 504 505 and 451 PAID_ADS_REFUND — and tab 8 SPinjam 801 802. **Withdrawals** keep [only-a-successful-withdrawal-is-recorded](#only-a-successful-withdrawal-is-recorded) unchanged: 201 WITHDRAWAL_CREATED, 4000 and 4001 post only at status 3 with money going out; 203 WITHDRAWAL_CANCELLED is the money coming back (Shopee lists it as money in) → skipped `failed_withdrawal`. Pinned by `TestShopeeWalletFileTypes_AreShopeesOwnGrouping` (each number of tabs 1, 2, 3, 5 to its file type, tabs 4 and 8 held, nothing else mapped), `TestClassifyWallet_EachTabBooksAsItsFileLine`, `TestClassifyWallet_WithdrawalTabKeepsTheRule` and the DB test `TestShopeeWalletSync_AffiliateSampleShippingFeeSyncsAsAdjustment` (464 reads SYNCABLE, posts `marketplace_adjustment` −9.500 to the shop, then reads SYNCED). The extension's own type labels are not part of this.

🔄 *(2026-12-07)* **The type books its own kind (owner B)** — a synced transaction's kind follows its own `transaction_type`, not only its group: [a-shopee-row-books-the-kind-its-type-names](#a-shopee-row-books-the-kind-its-type-names).

✅ **Built 2026-12-07** (backlog #287) — *The type books its own kind*: `shopeeWalletFileTypes` carries each listed type's own kind beside its file *Tipe Transaksi*, 501 by its note — the table, its evidence and its tests are in [a-shopee-row-books-the-kind-its-type-names](#a-shopee-row-books-the-kind-its-type-names).

🔄 *(2026-12-08)* **A synced row reads as the panel shows it** — title and readable note, not the raw `comment`: [a-synced-row-reads-as-the-panel-shows-it](#a-synced-row-reads-as-the-panel-shows-it).

---

## a-shopee-row-books-the-kind-its-type-names

> In chat *(owner, 2026-12-07)*, on Entri Toko: every Shopee row lands in only three of a shop entry's eleven kinds —
> `fund`, `withdrawal`, `marketplace_adjustment` — so an affiliate fee, an ads charge or a lost-parcel payment all read
> *Penyesuaian marketplace* and the kind filter finds none of them. Offered A (keep the kinds, Shopee's description as a
> column + filter), **B** (map each Shopee type to its own kind, on the sync AND the file), C (leave it): *"B"*.
> **Against my recommendation** (A: one table, file and sync can never drift).

**The verdict.** A Shopee row books **the kind its own type names** — an affiliate charge is `affiliate_fee`, an ads
charge `external_ads_fee`, a lost-parcel payment `logistic_reimbursement` — not its *Tipe Transaksi* group's one kind.
Both sources do it: the **extension sync** reads Shopee's numeric `transaction_type`, the **file** (which has no number)
reads the row's *Deskripsi*. A row neither table recognises keeps its group's kind, as today. This reverses the
*keying on the column, not the description* half of
[shopee-maps-on-tipe-transaksi-alone](../../technical/packages/excel_readers/context_decision.md#shopee-maps-on-tipe-transaksi-alone)
for the groups that bundle several kinds; its *an unknown group is an error* half stands.

```mermaid
flowchart LR
  S["a synced wallet transaction"] --> N{"its transaction_type in the type table?"}
  F["a Shopee file row"] --> D{"its Deskripsi in the description table?"}
  N -->|"yes"| K["that type's own kind"]
  D -->|"yes"| K
  N -->|"no"| G["its group's kind, as today"]
  D -->|"no"| G
  G --> P["SettlementPost"]
  K --> P
```

### The spec

| | |
| --- | --- |
| affiliate_fee | ⚠ my spec: 460 AFFILIATE_FEE_DEDUCT · 412 AFFILIATE_COMMISSION_FEE_ADD · 462 / 463 AMS_COMMISSION_FEE_ADD / DEDUCT · 464 AFFILIATE_SAMPLE_SHIPPING_FEE_DEDUCT (the owner's *"Adjustment for Affiliate Free Sample Shipping Fee"*) |
| external_ads_fee | ⚠ my spec: 450 PAID_ADS_CHARGE · 501 PAID_BY_WALLET when its description is the ads top-up (*Isi Ulang Saldo Iklan/Koin Penjual* — the reader's own note calls `external_ads_fee` its home) |
| shipment_adjustment | ⚠ my spec: 408 FSF_COST_PASSING_DEDUCT · 468 SHIPPING_FEE_CLAIM_ADD |
| logistic_reimbursement | ⚠ my spec: 461 LOST_PARCEL_SELLER_ADD |
| platform_reimbursement | ⚠ my spec: Shopee compensating the seller — 415 SELLER_COMPENSATE_ADD · 465 NON_RECEIPT_RR_SELLER_COMPENSATE_ADD · 471 INSTANT_CANCELLATION_SELLER_COMPENSATE_ADD · 474 FULFILMENT_COMPENSATE_ADD · 477 RETURN_COMPENSATION_SERVICE_ADD |
| marketplace_program | ⚠ my spec: 416 / 417 CAMPAIGN_PACKAGE_ADD / MINUS — a programme the seller joins, as FLEXI is ([flexi-is-a-marketplace-program](../../technical/packages/excel_readers/context_decision.md#flexi-is-a-marketplace-program)) |
| marketplace_adjustment | every other *Penyesuaian* and *Pembayaran dengan Saldo Penjual* type, as today (401 402 404–407 411 413 414 418 419 469 472 473 478 479 483 484 2406 2407 · 502 503 · 501 that is not the ads top-up) |
| the file side | ⚠ my spec: the Excel reader keeps `Tipe Transaksi` as the first key and, inside *Penyesuaian* and *Pembayaran dengan Saldo Penjual*, a *Deskripsi* table (case-folded, as TikTok's lookup is) picks the same kind the sync's number does. A description the table does not know keeps the group's kind — never an error, never `other`, because the group IS known |
| one transaction, one kind | ⚠ my spec: a test pins that each type's Shopee description gives the file the same kind the number gives the sync — the date line already keeps one transaction from arriving both ways, this keeps the two from disagreeing on what it is |
| rows already posted | ⚠ my spec: not re-booked — a settlement row is never edited, and a re-import answers *already there* under its old kind. Nothing is in production, so no history needs moving |
| refunds, SPinjam | still HELD, as #285 leaves them |
| TikTok | untouched — its reader already maps per type |

✅ **Built 2026-12-07** (backlog #287) — both sides, as the spec table says; nothing in proto, the schema or a screen changed. **The sync** — #285's one table, `shopeeWalletFileTypes` ([wallet_record.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/wallet_record.go)), now carries each listed type's own kind beside its file *Tipe Transaksi*: `affiliate_fee` 412 460 462 463 464 · `external_ads_fee` 450 · `shipment_adjustment` 408 468 · `logistic_reimbursement` 461 · `platform_reimbursement` 415 465 471 474 477 · `marketplace_program` 416 417; 501 books `external_ads_fee` only when Shopee's note, case-folded, contains *saldo iklan*; every other type books its group's kind through the reader's table, and refunds (tab 4) and SPinjam stay held. **The file** — `ShopeeSettlementItem.SettlementType()` ([shopee.go](../../../backend/pkgs/san_excel_readers/shopee.go)) keeps *Tipe Transaksi* first (an unknown one is still an error), then inside *Penyesuaian* and *Pembayaran dengan Saldo Penjual* reads `shopeeDescriptionKinds`, folded with TikTok's `foldKeys` and matched by the words a description STARTS with — Shopee writes the order or parcel number into the sentence, so a whole-text key would never match twice: *Pemotongan biaya komisi AMS untuk Pesanan …* → `affiliate_fee` (463 AMS_COMMISSION_FEE_DEDUCT; `awan_biaya_ams.xlsx`), *Kompensasi kehilangan untuk paket …* → `logistic_reimbursement` (461 LOST_PARCEL_SELLER_ADD; `awan_biaya_ams.xlsx`, `shopee_wd_tidak_cocok.xlsx`), *Isi Ulang Saldo Iklan/Koin Penjual* → `external_ads_fee` (501; the real import the reader notes). An unknown description keeps the group's kind; `ShopeeSettlementItem`'s fields are untouched ([hash-the-whole-struct](../../technical/packages/excel_readers/context_decision.md#hash-the-whole-struct)). **Left at the group's kind, for want of evidence:** the samples' other 57 *Penyesuaian* rows (*… biaya premi Pesanan yang Gagal Terkirim …*, *Penyesuaian untuk …*, *[Penambahan Wallet] Penggantian Dana Sebagian Barang Hilang …* — none names one listed type); and no file description of 412 460 462 464 450 408 468 415 465 471 474 477 416 417 has been seen (the local dev database holds no Shopee file line, and its synced lines are 101 and 4000 with empty notes), so a FILE row of those types books `marketplace_adjustment` until its description gets a line. ⚠ Seller Centre's own title chain (the panel's `walletLabels.ts`) gives the top-up words to 502 / 503, not 501 — reported to the owner, built as written. **One transaction, one kind:** `TestWalletKinds_AgreeWithTheFileReader` (each evidenced pair, and every tab-2 type without a kind of its own against the samples' unknown descriptions). **Not re-booked:** neither key carries the kind — `TestShopeeKinds_APostedRowIsNotReBooked`. Also `TestShopeeSettlementTypeReadsTheDescription`, `TestShopeeSampleAdjustmentsBookTheirOwnKind`, `TestShopeeWalletFileTypes_OwnKindsAreTheDecisionsTable`, `TestClassifyWallet_AdsTopUpByItsNote` and the DB tests `TestShopeeWalletSync_EachTypeBooksTheKindItNames` and `TestShopeeSettlementImport_ADescriptionBooksTheKindItNames`; #285's DB test is renamed `TestShopeeWalletSync_AffiliateSampleShippingFeeSyncsAsAffiliateFee` (464 now posts `affiliate_fee`, 450 `external_ads_fee`).

🔄 *(2026-12-07)* **The held refunds and SPinjam book too, on the sync (owner A).** The owner: *"is all mapped ?"* — 7 of Shopee's 54 wallet types were still held after #285 (tab 4 *Pengembalian Dana atas Pesanan*, tab 8 SPinjam). Offered A (map all 7 on the sync), B (the 5 refunds only, SPinjam held), C (keep all 7 held); **owner A**. ⚠ my spec, the kinds: 451 PAID_ADS_REFUND → `external_ads_fee` (the ads charge coming back); 301 REFUND_VERIFIED_ADD · 302 AUTO_REFUND_ADD · 504 SPM_REFUND_ADD · 505 APM_REFUND_ADD → `marketplace_adjustment`; 801 AUTO_DEDUCT_SELLER · 802 DISBURSEMENT_LOAN_SELLER → `other` — the shop's balance matches Shopee's while a loan is never counted as income or cost. A synced line names its group: *Pengembalian Dana atas Pesanan (301)*, *SPinjam (802)*. The FILE side is unchanged — a file line of those groups stays held until a real *Saldo Saya* file shows Shopee's words for them (no guessed *Tipe Transaksi* text). This replaces the table's *refunds, SPinjam — still HELD* row and #285's held half; a type outside Shopee's 54 is still held. Backlog #290.

✅ **Built 2026-12-07** (backlog #290) — *The held refunds and SPinjam book too, on the sync*, as written, the sync only; nothing in proto, the schema, a screen or `san_excel_readers` changed. `shopeeWalletFileTypes` ([wallet_record.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/wallet_record.go)) now maps all 54 of Shopee's types: 451 PAID_ADS_REFUND → `external_ads_fee`; 301 REFUND_VERIFIED_ADD, 302 AUTO_REFUND_ADD, 504 SPM_REFUND_ADD, 505 APM_REFUND_ADD → `marketplace_adjustment`; 801 AUTO_DEDUCT_SELLER, 802 DISBURSEMENT_LOAN_SELLER → `other` — each carries its kind directly, with no file *Tipe Transaksi* (a new `group` beside `file` names the synced line: *Pengembalian Dana atas Pesanan (301)*, *SPinjam (802)*), so a direction never changes the kind and the amount keeps Shopee's sign (802 money in posts +, 801 money out −). Settlement takes `other` and a money-in `external_ads_fee` from the sync's `SettlementPost` as any other row: the post checks the kind and the grain, never the sign. A type outside the 54 (e.g. 999) is still held `unmapped_type` / NOT_MAPPED. **The file side** is untouched — a file row typed *Pengembalian Dana atas Pesanan* or *SPinjam* is still held (`TestShopeeSettlementImport_ARefundOrSPinjamRowIsStillHeld`, `TestShopeeFile_TheRefundAndLoanGroupsHaveNoFileType`). Tests: `TestShopeeWalletFileTypes_AreShopeesOwnGrouping` (54 mapped, nothing else), `TestShopeeWalletFileTypes_OwnKindsAreTheDecisionsTable`, `TestClassifyWallet_EachTabBooksAsItsFileLine` (both directions), `TestClassifyWallet_TheRefundsAndSPinjamBookTheirOwnKind`, `TestClassifyWallet_ATypeOutsideShopeesTabsIsHeld`, and the DB test `TestShopeeWalletSync_AffiliateSampleShippingFeeSyncsAsAffiliateFee` (451 +external_ads_fee, 301 marketplace_adjustment, 802 + / 801 − other: SYNCABLE before, SYNCED after; 999 NOT_MAPPED); the sync tests that used 301 / 801 as the unmapped example now use the made-up 999. ⚠ The e2e spec `settlement_selling_wants_to_sync_shopee_wallet.spec.ts` still sends 301 as its NOT_MAPPED row (T4) — the e2e owner's to move to a made-up type.

🔄 *(2026-12-08)* **The ads top-up is 501, 502 and 503 (owner A, as recommended).** #287's builder found the extension's own labels (`walletLabels.ts`) put the top-up words on 502 SPM_DEDUCT and 503 APM_DEDUCT, not 501 — asked: A the "saldo iklan" note rule on all three · B 501 only · C wait for a real synced top-up; the owner: *"A"*. A synced 501, 502 or 503 whose note holds "saldo iklan" (case-folded) books `external_ads_fee`, else `marketplace_adjustment`; the file side already books the top-up by its *Deskripsi*, whatever the number.

✅ **Built 2026-12-08** (backlog #295) — `shopeeWalletFileTypes` marks 502 and 503 `adsTopUp` beside 501 (`wallet_record.go`); `TestClassifyWallet_AdsTopUpByItsNote`, `TestWalletKinds_AgreeWithTheFileReader` and the DB test `TestShopeeWalletSync_EachTypeBooksTheKindItNames` (a synced 503 top-up → external_ads_fee) pin it; both mutants (502 / 503 back to the group's kind) killed. ⚠ Still unseen: a real synced top-up's note — the sync's note is Shopee's `comment`, often empty, so the rule may not fire until one is seen.

---

## a-synced-row-reads-as-the-panel-shows-it

> In chat *(owner, 2026-12-08)*: *"why reference {"free_sample_order_id":"1795768144011236743"} in shop entries"* —
> a synced 464 (affiliate free-sample shipping fee) whose Reference on Entri Toko is Shopee's raw `comment`. Offered
> **A** (the extension sends what its panel shows — the title and the readable note — and that is the row's note), B
> (keep the raw JSON, Entri Toko formats it when drawn), C (leave it): *"A"*, as recommended.

**The verdict.** A synced wallet transaction is recorded **in the words the side panel shows it**: Shopee's title for
the row and its note made readable (a JSON `comment`'s labelled fields in Shopee's words, never the raw JSON). Both the
ledger row's note and the statement line's description read
*"Adjustment for Affiliate Free Sample Shipping Fee · Free Sample Order ID: 1795768144011236743"* — so Entri Toko's
Reference, the order ledger and the search all read Shopee's words.

### The spec

| | |
| --- | --- |
| the wire | ⚠ my spec: `ShopeeWalletTransaction.title` (new, 9) — the row's label as the panel titles it (`shopee/settlement.ts` `label`: Shopee's own title, else walletLabels.ts's); `description` (8) becomes the note **as the panel shows it** (`settlementNoteOf` — each labelled field `Label: value`, joined ` · `, or the plain text), no longer the raw `comment` |
| the stored text | ⚠ my spec: the server joins them — `title · note`, either alone when the other is empty, cut to 500 for the ledger note as today; the statement line's description the same text. Both empty → "" (the Reference falls back to the sheet, *Saldo Saya*) |
| the ads top-up rule | ⚠ my spec: [the 501 / 502 / 503 rule](#a-shopee-row-books-the-kind-its-type-names) reads that joined text — the top-up's words (*Isi Ulang Saldo Iklan/Koin Penjual*) are its TITLE, so the rule now sees them |
| the raw comment | not kept — the panel reads it from Shopee whenever it lists the row |
| rows already synced | keep their note (a row is never edited) — one row on the dev database; nothing in production |
| an older extension | still sends the raw comment as `description` and no title — recorded as it sends it |

✅ **Built 2026-12-08** (backlog #296) — as the spec table says; no migration (a line's `description` is `TEXT`), nothing on Entri Toko or in settlement_service. **The wire** — `ShopeeWalletTransaction.title` (9, max 500) is new and `description` (8) is the note as the panel shows it ([settlement_importer.proto](../../../proto/warehouse/settlement_importer/v1/settlement_importer.proto)). **The extension** — `syncTransactionOf` ([walletSync.ts](../../../frontend/src/extension/pages/sidepanel/walletSync.ts)) sends `title` = the row's `label` (cut to the request's 500 characters, so one long label never refuses a call) and `description` = `syncNoteOf`: the panel's own `settlementNoteOf` — each labelled field `Label: value` joined ` · `, then the plain text (one that only repeats the title left out) — never the raw JSON; the order-number field the panel's row drops (it draws the order beside it) is KEPT, since the stored text stands alone. **The server** — `walletTransactionsOf` reads `title` and `walletStoredText` ([shopee_wallet_sync.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/shopee_wallet_sync.go)) joins `title · description`, each trimmed, either alone when the other is empty, "" when both are — the ledger row's note (cut to 500, as before), the statement line's description (`walletRecord`), and what `walletKind`'s 501 / 502 / 503 ads top-up rule reads, so a top-up TITLED *Isi Ulang Saldo Iklan/Koin Penjual* with an empty comment now books `external_ads_fee`. An older extension (no title, the raw comment) is stored as sent; rows already synced are not rewritten. The owner's row, synced again by this build, would read *"Adjustment for Affiliate Free Sample Shipping Fee · Free Sample Order ID: 1795768144011236743"*. Tests: `TestWalletStoredText_TitleAndNoteJoined`, `TestWalletTransactionsOf_ReadsTheTitle`, `TestClassifyWallet_AdsTopUpByItsTitle`, and the DB tests `TestShopeeWalletSync_StoresTheTitleAndTheReadableNote` (title + a JSON-made note, title only, note only, neither → "", trimmed, a long one cut to 500 on the note only — the ledger note and the line's description each), `TestShopeeWalletSync_TheAdsTopUpReadsItsTitle` (501 502 503 titled, empty comment → `external_ads_fee`; a 501 titled otherwise → `marketplace_adjustment`), `TestShopeeWalletSync_AnOlderExtensionIsStoredAsSent`; `walletSync.test.ts` (a JSON note, the kept order field, a plain note, an empty / unlabelled / broken-JSON note, a title only, the 500 cut); the story *Yes → one call; recorded, …* (`SettlementSyncMove.stories.tsx`) pins the live panel's request carrying each row's title and readable note. Mutants killed: 4 Go, 5 unit, 2 story.

---

## the-extension-syncs-tiktok-statement-transactions

> Chat *(owner, 2026-12-08)*: *"can we plan extension to support tiktok too"*, then **A** on the plan
> ([the-panel-also-reads-tiktok-shop](../../technical/frontend/san_warehouse_extension_decision.md#the-panel-also-reads-tiktok-shop))
> whose step 5 reads: *"TikTok's finance list in the panel, then a sync into our settlement reusing the TikTok file
> import's classification, as Shopee's wallet sync reuses the Shopee file's"*.

**The verdict.** A CS syncs TikTok Shop's settled transactions from the extension's Penyelesaian tab exactly as Shopee's
wallet transactions are synced ([the-extension-syncs-shopee-wallet-transactions](#the-extension-syncs-shopee-wallet-transactions)):
**by hand — one row or the selected rows — into the shop they pick**, each posted **under TikTok's own id**, **one date
line per shop** between the sync and the file, and each row **booked as its file row would be** — the file's *Type*
table, and an order's affiliate commission as its own `affiliate_fee`. Its source is the page Seller Center's *Transaksi*
lists (`statement/order/list`, read 2026-12-11 — the extension decision's 🔄 *Step 5's probe*).

```mermaid
flowchart LR
  T["a settled TikTok row, picked in the panel"] --> L{"its Jakarta day on or before the day of the shop's newest file line?"}
  L -->|"yes"| F["NOT SYNCED - Sudah lewat impor file"]
  L -->|"no"| M{"its type in the file's table?"}
  M -->|"no"| H["NOT SYNCED - held, as a file row of an unknown Type"]
  M -->|"yes"| P["SettlementPost under tiktok:statement:id"]
  P --> A["an order with a commission: fund + affiliate_fee"]
  U["a later TikTok file upload for that shop"] --> S{"an Order details row on or after the day of the shop's first synced row?"}
  S -->|"yes"| K["SKIPPED - synced_by_extension, a WARN line"]
  S -->|"no"| I["imported as today, and every Withdrawal records row"]
```

### The spec

| | |
| --- | --- |
| the calls | ⚠ my spec: `TiktokStatementSync` (≤ 200 rows a call) and `TiktokStatementSyncState` (`NO_SIDE_EFFECTS`, ≤ 200 rows) beside `ShopeeWalletSync` / `ShopeeWalletSyncState`, the same roles (root, administrator, selling owner / admin / CS), the same shop check (a TikTok shop of the team the caller may work on, with a primary CS), the same outcomes and states |
| which rows | ⚠ my spec: settled rows only — `settlement_status` 2 with a `settlement_time`. An *Untuk Dibayar* row is TikTok's estimate: no money has moved and no file holds it; the panel never offers it and the server refuses it (`invalid_argument`) |
| the key | ⚠ my spec: `tiktok:statement:<statement_detail_id>` — the row's own id; settlement's global `unique_id` answers *already there* to a re-sync ([the-row-key-is-the-only-dedupe](#the-row-key-is-the-only-dedupe)). The affiliate row: the same key plus `:affiliate_fee`, as the file's |
| the type | ⚠ my spec: TikTok's `trade_type` (with `other_fee.type` for an adjustment) → the file's *Type* text → the reader's own table ([the-excel-reader-reads-every-statement](#the-excel-reader-reads-every-statement)), mapped only where Seller Center's own code name says the file's words: 1 → *Order* (`fund`, all 98 rows read); 9 GMV payment for ads → *GMV Payment for TikTok Ads* (`external_ads_fee`); adjustment 11 logistic compensation → *Logistics reimbursement*; adjustment 20 → *Platform commission adjustment*; adjustment 5 → *Other adjustment*. Every other type is HELD (`NOT_MAPPED`), as a file row whose *Type* the table does not know — none has been seen in the owner's data; one that shows up is mapped by its file word once a real one is seen |
| the affiliate commission | as the file's ([tiktok-affiliate-commission-posts-as-affiliate-fee](#tiktok-affiliate-commission-posts-as-affiliate-fee)): an order's commission posts as its own `affiliate_fee` row (negative), its `fund` = the settlement − the commission. The extension reads it at the sync from the row's detail — the sum of the `out_come` lines whose `type` starts `affiliate` — and sends it with the row; ⚠ my spec: an order row sent without it is refused (`invalid_argument`), as a file with no affiliate column is |
| the amount | `settlement_amount`, whole rupiah, signed as TikTok gives it; a fraction → `FAILED`, as the file's |
| the order and the user | `trade_order_id` finds the order across the team ([a-tiktok-row-finds-its-order-by-related-order-id](#a-tiktok-row-finds-its-order-by-related-order-id)); empty or no such order → the shop ([an-unmatched-ref-posts-to-the-shop](#an-unmatched-ref-posts-to-the-shop)); another shop's order → `REFUSED_OTHER_SHOP` ([a-file-with-another-shops-orders-is-refused](#a-file-with-another-shops-orders-is-refused), per row); `user_id` as the file's ([user-id-is-the-orders-creator-else-the-shops-primary-cs](#user-id-is-the-orders-creator-else-the-shops-primary-cs)) |
| the time | `settlement_time` — the ledger row's day is its Jakarta day, as the file's *Order settled time* |
| the date line — BY DAY | ⚠ my spec: TikTok's file gives a settled DATE only (*Order settled time*, `2006/01/02`), so the line is drawn by Jakarta day: a row whose day is **on or before** the day of the shop's newest TikTok file line (an *Order details* line that posted or was already there) is `BEFORE_FILE_LINE` — *Sudah lewat impor file*, not selectable; once the shop has synced, a TikTok file upload SKIPS its *Order details* rows **on or after** the day of the shop's earliest synced row (`synced_by_extension`, one `WARN` line with the count). Its *Withdrawal records* rows import as today — the panel does not list withdrawals |
| the source and the record | as Shopee's: `SOURCE_TYPE_EXTENSION` (the *Ekstensi* badge); each call kept like an upload — kind `extension`, platform TikTok, no stored file, its lines on sheet *Transaksi* |
| the stored text | ⚠ my spec, as [a-synced-row-reads-as-the-panel-shows-it](#a-synced-row-reads-as-the-panel-shows-it): the row's label as the panel shows it — *Pesanan*, or *Penyesuaian · <Seller Center's own words for the adjustment>* |

### What it accepts

- As Shopee's: **a shop that synced cannot later fill those days from a file**, and **a row on or before the shop's
  newest file day can only come from a file**. By day, not by second: the first synced day's other rows come from the
  panel too.
- **Withdrawals still come from the file.**

⛔ Not built — backlog #311.

✅ **Built 2026-12-11** (backlog #311 phase 1, the backend — the panel is phase 2) — `TiktokStatementSync` (≤ 200 settled rows a call) and `TiktokStatementSyncState` (`NO_SIDE_EFFECTS`, ≤ 200 rows) beside the Shopee pair, the same roles, shop check, outcomes and record, as the spec table says ([settlement_importer.proto](../../../proto/warehouse/settlement_importer/v1/settlement_importer.proto), [tiktok_statement_sync.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/tiktok_statement_sync.go)). The ⚠ points, as built: **which rows** — `settlement_status` 2 only; any other refuses the whole call (`InvalidArgument`, naming the row), the state read too. **The key** `tiktok:statement:<statement_detail_id>`, the commission's `…:affiliate_fee`. **The type** — `tiktokStatementFileTypes` ([tiktok_statement_record.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/tiktok_statement_record.go)) holds the file's *Type* WORD, never a kind: 1 → *Order*, 9 → *GMV Payment for TikTok Ads*, 2/11 → *Logistics reimbursement*, 2/20 → *Platform commission adjustment*, 2/5 → *Other adjustment*, each booked by the reader's own table; every other code is held `unmapped_type` (NOT_MAPPED). **The commission** — `affiliate_commission` (optional, ≤ 0) is required on an order row; the split is the file's own, extracted from `readTiktok` into ONE `withCommission` both call (a mutant in it fails the file's test and the sync's), the commission following every decision about its fund; a fund that posted while its commission could not reads FAILED and a re-sync posts the commission. **The date line BY DAY** — measured first: a TikTok file's `At` is midnight in the zone its *Reports* sheet states, UTC+7 on every sample, so both sides compare Jakarta days ([date_line.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/date_line.go)'s `dateLine`: Shopee's to the second, unchanged; TikTok's by day): the file line is the newest *Order details* file line that posted or was already there (a later *Withdrawal records* line never moves it); `TiktokSettlementImport` skips the *Order details* rows — fund and commission — on or after the day of the shop's earliest synced row, one `WARN`, and imports its *Withdrawal records* as before. A file row dated D and a row synced at 15:00 on D are the same day both ways (pinned). **The record** — kind `extension`, platform TikTok, lines on sheet *Transaksi*, its period the rows' Jakarta days; the web app's import list reads platform and kind generically, no screen changed. **The stored text** — `title` trimmed; none sent → the file import's words, `<Type> — <reference_id>`. **Schema** — `00008` adds `uploaded_file_lines_tiktok_statement_key_idx` (unique_id) WHERE sheet = 'Transaksi', a pure index: the state read 71.9 → 7.2 ms at 2,006 sync calls (its key read 45.5 → 0.6 ms), every writer of the table within noise. Tests: `TestTiktokStatementFileTypes_TheWholeTable`, `TestTiktokStatementKinds_AgreeWithTheFileReader`, `TestTiktokDateLine_IsDrawnByJakartaDay`, the DB tests `TestTiktokStatementSync_*` (posted then already there, the commission split and its refusal, not mapped, on or before the file day, another shop's order and an empty one, a row not settled, a fraction, a commission that cannot post, the shop check, the five codes booked as their file rows, the roles through the real interceptor), `TestTiktokStatementSyncState_AnswersEachRow`, `TestTiktokSettlementImport_SkipsOrderRowsFromTheFirstSyncedDayOn`, the race `TestRace_TiktokStatementSync_OneRowEightTimes` and the perf `TestPerf_TiktokStatementSync`; 18 mutants killed, the request_policy among them. Every Shopee test unchanged and green. ⚠ Seen, not built: SYNCED reads the row's own (fund) key — the state rows carry no commission — so a row whose commission alone could not post reads SYNCED until someone syncs it again.

✅ **Built 2026-12-11** (backlog #363) — ⚠ my spec, settling the #311 line's *Seen, not built*: a row reads **SYNCED only when every line its sync writes landed** — its own key and, whenever a sync of the shop wrote one, its affiliate commission's `…:affiliate_fee` (posted or already there, in any of the shop's syncs). An order whose fund posted while its commission was refused reads **SYNCABLE** — the panel offers it again, and syncing it posts the commission (the fund answering already there) — and SYNCED once it has. The state rows still carry no commission, so the read asks both keys of every row in ONE grouped lookup on 00008's partial index (`tiktokLinesLanded` and `tiktokStatementWhole` in [tiktok_statement_sync_state.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/tiktok_statement_sync_state.go)); a row with no commission line reads as before, and the proto's SYNCED comment says so. Shopee's state read is unchanged; the panel draws no new state (a half-synced row is a syncable row). Measured at #311's perf size, its seed now carrying each call's commission line (one in ten refused): the state call 5.89 → 6.02 ms median (within #311's 7.2 ms), its key read 0.56 → 0.89 ms. Tests: `TestTiktokStatementSyncState_AHalfSyncedRowIsNotSynced` (red before the fix); 9 mutants killed.
