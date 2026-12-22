# settlement_importer_service — RPC flows

A platform statement, uploaded as a file and posted to the settlement ledger line by line
([settlement_importer.md](../../business/settlement/settlement_importer.md) · decided:
[settlement_importer_decision.md](../../business/settlement/settlement_importer_decision.md)).

| RPC | what it is |
| --- | --- |
| `ShopeeSettlementImport` · `TiktokSettlementImport` | one import, **server-streamed** — `level`, `message`, `step`, `count`, `file` |
| `UploadedFileList` | the import screen — a team's uploads, newest first, filtered by shop, platform, status |
| `UploadedFileByIds` | one file's page reads its own row |
| `UploadedFileLineList` | one file's lines by outcome — held · skipped · posted to the shop |

**It owns no ledger and calls four services**, each through an interface it declares and a Connect client
the composition root builds ([settlement_importer_deps.go](../../../backend/cmd/app_development/settlement_importer_deps.go)),
forwarding the **uploader's own token** (`san_auth.ForwardBearer`) — so every call is authorized as the
uploader, and every row posted is theirs.

```mermaid
flowchart LR
  FE["the Import File dialog"] -->|"a server stream"| I["settlement_importer_service"]
  I -->|"ShopAccessCheck"| SH["the shop — selling_service"]
  I -->|"RequestUpload, PUT, ConfirmUpload"| D["document_service"]
  I -->|"OrderByExternalRefs"| O["orders — selling_service"]
  I -->|"SettlementPost, source importer"| S["settlement_service"]
  S -.->|"an imported shop row — its primary CS"| SH
  I --> T[("uploaded_files, uploaded_file_lines")]
```

---

## One import

[the-import-is-one-streamed-call](../../business/settlement/settlement_importer_decision.md#the-import-is-one-streamed-call).
The access interceptor has checked the request's team before the handler runs
([a-server-stream-is-authorized-on-its-request](../../business/settlement/settlement_importer_decision.md#a-server-stream-is-authorized-on-its-request));
the handler reads `team_id` off its own request, since a stream's ctx carries no scope.

```mermaid
sequenceDiagram
    participant fe as Frontend
    participant I as Importer
    participant SH as ShopAccessCheck
    participant D as document_service
    participant O as OrderByExternalRefs
    participant S as SettlementPost
    fe->>I: team, shop, the file — a server stream
    I->>SH: the shop, under the uploader's token
    alt not the team's, no access, another platform, or no primary CS
        I-->>fe: ONE ERROR line — nothing stored, the stream ends
    else the shop passes
        I-->>fe: INFO — shop checked
        I->>D: RequestUpload named sha256.xlsx, PUT, ConfirmUpload
        I->>I: uploaded_files — running
        I-->>fe: INFO — file stored, with the row
        Note over I: DETACHED from here — a closed tab ends the stream, never the import
        I->>I: read it with san_excel_readers, and the importer's policy
        I-->>fe: INFO — read N rows, with count
        I->>O: every ref, one call
        alt a ref whose orders are ALL in another shop
            I-->>fe: ERROR — that shop named, the row FAILED, nothing posted
        else
            loop every line
                opt it may post
                    I->>S: the line under its key
                    S-->>I: created, already there, or refused
                end
                I->>I: uploaded_file_lines, and the row's tallies and updated_at
                I-->>fe: INFO or WARN — Row n, with step, count and the row
            end
            I-->>fe: INFO — done, with the four tallies
        end
    end
```

| | |
| --- | --- |
| **a refusal** | always an `ERROR` line and a normal end of stream, never a connect error. Before the file is stored there is no row; after, the row reads `failed` — the screen tells the two apart by whether a file came with it |
| **the shop check** | not the team's → *"not one of your team's shops"* · no access (a grant, or the team's owner or admin — [a-write-needs-a-grant-or-a-manager](../../business/shop/context_decision.md#a-write-needs-a-grant-or-a-manager)) · the shop's marketplace is not the RPC's · no primary CS → *"… has no primary CS — choose a primary CS first"* ([a-shop-with-no-primary-cs-cannot-import](../../business/settlement/settlement_importer_decision.md#a-shop-with-no-primary-cs-cannot-import)) |
| **the file** | stored FIRST, named `<sha256>.xlsx` ([the-file-is-named-by-its-content-hash](../../business/settlement/settlement_importer_decision.md#the-file-is-named-by-its-content-hash)), resource type `SETTLEMENT_STATEMENT` (private) — so a file the reader refuses is still kept |
| **the file check** | a ref whose orders are ALL in another shop fails the file, naming the shop holding the most such refs; a ref the chosen shop also has counts as its own ([a-file-with-another-shops-orders-is-refused](../../business/settlement/settlement_importer_decision.md#a-file-with-another-shops-orders-is-refused)) |
| **the detach** | `context.WithoutCancel` — the uploader's identity and token ride on, only the cancellation is dropped. The stream is a window (`streamSink`): the handler detaches it before it returns, and a send after the viewer left is noted once in the server log. `Service.Wait` lets a shutdown finish running imports while the server still serves |
| **a server stopped mid-file** | the row stays `running`, its `updated_at` stops, and after two minutes it reads `interrupted` — the same file again finishes it, every posted line answering *already there* |
| **the log** | the long-task guideline's slog binding, as a `slog.Handler`: each record's LEVEL becomes `level`, the attributes `step` · `count` · `file` become fields, everything also reaches the server log |
| **the size** | the file is held to 10 MB by the request's `max_len`; the handler reads at most 15 MB, since the browser's JSON carries 10 MB as ~13.4 MB of base64 |

## What a line becomes

```mermaid
flowchart TD
  R["a line the reader yields"] --> SK{"must it NOT post, by decision?"}
  SK -->|"Earnings, GMV Pay Deduction"| S1["SKIPPED — repeats the order rows, INFO"]
  SK -->|"a withdrawal that did not succeed, or its refund"| S2["SKIPPED — failed_withdrawal, WARN"]
  SK -->|"no"| H{"can it post?"}
  H -->|"a type nobody mapped"| H1["HELD — unmapped_type, WARN"]
  H -->|"a fraction of a rupiah"| H2["HELD — fractional_amount, WARN"]
  H -->|"yes"| P["SettlementPost"]
  P -->|"refused"| H3["HELD — refused, the message kept, WARN"]
  P -->|"already there"| E["EXISTING, INFO"]
  P -->|"created, to its order"| P1["POSTED, INFO"]
  P -->|"created, its ref found no order"| P2["POSTED to the shop — no_order, WARN"]
  P -->|"created, its ref is on two or more live orders"| P3["POSTED to the shop — several_orders, the ids kept, WARN"]
```

| platform | the ref | key | the importer's policy |
| --- | --- | --- | --- |
| Shopee `Rincian Transaksi` | `No. Pesanan` | `shopee:rincian_transaksi:<hash>` | a `Penarikan Dana` posts only when `Status` is `Transaksi Selesai` AND money left ([only-a-successful-withdrawal-is-recorded](../../business/settlement/settlement_importer_decision.md#only-a-successful-withdrawal-is-recorded)) — the status is read off the reader's detail, never the hashed item |
| TikTok `Order details` | `Related order ID` ([a-tiktok-row-finds-its-order-by-related-order-id](../../business/settlement/settlement_importer_decision.md#a-tiktok-row-finds-its-order-by-related-order-id)) | `tiktok:order_details:<hash>` | an `Order` row's `Affiliate …` columns post as their own `affiliate_fee` row, key `…:affiliate_fee`, and the `fund` carries the payout before them ([tiktok-affiliate-commission-posts-as-affiliate-fee](../../business/settlement/settlement_importer_decision.md#tiktok-affiliate-commission-posts-as-affiliate-fee)) — a fund held holds its commission with it. A file with no `Affiliate` column is refused, and so is one not in IDR |
| TikTok `Withdrawal records` | none — the shop | `tiktok:withdrawal_records:<hash>` | `Withdrawal` posts only when `Transferred`; `Earnings` and `GMV Pay Deduction` are skipped |

Every posting line goes to settlement as source `importer`, with the order's creator when its ref finds
the order — stamped on the account if the post opens it — and to the shop otherwise, where settlement
itself asks the shop for the primary CS the row counts for
([settlement-asks-the-shop-for-its-primary-cs](../../business/settlement/settlement_importer_decision.md#settlement-asks-the-shop-for-its-primary-cs)).
The order a ref finds, among several in the shop (`orderInShop`): **exactly one live order** is the line's, a cancelled
one never beating it; **no live order** falls back to the newest cancelled one, as built; **two or more live orders** pick
none — the line posts to the SHOP (order 0, no creator, so settlement counts it for the primary CS), reason
`several_orders`, every live id kept in `found_order_ids` (ascending) and named on its WARN line, and it counts into
`rows_posted_to_shop` ([two-live-orders-on-a-ref-post-to-the-shop](../../business/settlement/settlement_importer_decision.md#two-live-orders-on-a-ref-post-to-the-shop)).
The file page's *Posted to the shop* view lists both reasons, the found ids as links to the orders.

### The line's amount is a double (settlement_importer 00004)

`uploaded_file_lines.change` and `UploadedFileLine.change` are doubles since 2026-11-06
([every-ledger-moves-to-double-rounded-when-frozen](../../business/order/context_decision.md#every-ledger-moves-to-double-rounded-when-frozen)),
and `LedgerPost.Change` is passed to settlement's `double change` as it is. A FRACTION IS STILL HELD (`fractional_amount`,
critique 8 — never rounded here, the line keeps 0 and its figure in `detail`); what changed is the test for one:
`wholeRupiah` asks `san_money.IsWhole` (whole to 4 places), so float dust from the reader's arithmetic (99.999,99999) is
whole rupiah and posts instead of being held — as the reader's own figure, never rounded ([the-backend-never-rounds-money](../../business/order/context_decision.md#the-backend-never-rounds-money), 2026-11-06;
it was sent as the whole number 100.000 before). The IsWhole test is a check on the file
(a-fractional-statement-line-is-still-held), not a rounding.

## The reads

| RPC | shape | scope |
| --- | --- | --- |
| `UploadedFileList` | the guideline List — `ids`, `GENERAL` (name = the statement's range) and `FILE` slices, paged; newest first, or by `period_to` | the team's rows only; the status filter draws RUNNING and INTERRUPTED on the same two-minute line |
| `UploadedFileByIds` | the guideline ByIds — id → its slices | another team's file is absent |
| `UploadedFileLineList` | the guideline List over one file's lines, filtered by outcomes AND reasons — the file page asks HELD, SKIPPED, and POSTED + NO_ORDER | another team's file is `NotFound` (`SettlementImporterServiceError.uploaded_file_not_found`) |

### The statement a ledger row came from — `StatementLinesBySettlementLogIds` (in-process, 2026-11-07)

Not an RPC: settlement's Shop Entries asks it through the composition root
(`cmd/app_development/settlement_shop_entries.go`, [the-shop-entries-page-is-accepted](../../technical/frontend/settlement_report_decision.md#the-shop-entries-page-is-accepted)).
Per settlement log id, ONE line — `DISTINCT ON (settlement_log_id)`, the line that **posted** the row first, else the
first line that found it (a re-import's `existing`) — with its file's platform, period and uploader (`created_by_user_id`).
The reason is said only by the posting line (`no_order` / `several_orders`, else empty — a line that names no order).
Scoped by the files' team; the root team reads every team's. Over `uploaded_file_lines_settlement_log_idx
(settlement_log_id, id) WHERE settlement_log_id <> 0` (00005): 3 ms for a page of 20 ids, 51 lines each — probe
`statement_lines_perf_test.go`.

### The rows a ref names — `SettlementLogIdsByOrderRef` (in-process, 2026-12-07)

Not an RPC, and it writes nothing: settlement's Entri Toko search asks it beside the read above
([shop-entries-search-the-reference](../../technical/frontend/settlement_report_decision.md#shop-entries-search-the-reference)) —
the `settlement_log_id`s whose line's `order_ref` holds `q` (`ILIKE`, escaped, trimmed; an empty `q` asks nothing).
Only a line that **posted** its row to the shop because the ref found no order or several is read
(`outcome = 'posted' AND reason IN ('no_order', 'several_orders')`, written as literals): those are the lines whose ref
the screen shows — a ref that found its order posted to the ORDER's row, and a re-import's `existing` line says nothing
the posting line did not. Scoped by the files' team (the root team reads every team's) and, when asked, the files' shop.
Over `uploaded_file_lines_shop_ref_idx (uploaded_file_id) INCLUDE (order_ref, settlement_log_id) WHERE outcome =
'posted' AND reason IN ('no_order', 'several_orders')` (00007): 52–71 ms for a ref at a year of a big team's lines
(912 500, 9% in the index) against 640–700 ms without it; the file import and the sync, the table's writers, within
noise — probe `statement_order_refs_perf_test.go`.

Code: [backend/services/settlement_importer_service/settlement_importer_v1/](../../../backend/services/settlement_importer_service/settlement_importer_v1/).

## The override stamp on the reads — the "by Root team" badge (built 2026-11-11)

[an-override-shows-a-platform-badge](../../business/user/context_decision.md#an-override-shows-a-platform-badge), accepted as
[the-override-badge-is-accepted-as-by-root-team](../../business/user/context_decision.md#the-override-badge-is-accepted-as-by-root-team):
every read a screen names a person from now carries the record's own `is_override` (stamped at the write by
`san_auth.IsOverride`, [an-override-is-stamped-in-every-service](../../business/user/context_decision.md#an-override-is-stamped-in-every-service)),
and the screen draws the shared `ActorName` / `RootTeamBadge` beside the person. Never sent by a caller; a row from
before the column reads false.

| read | field | read from | performance |
| --- | --- | --- | --- |
| `UploadedFileList`, `UploadedFileByIds` (and the import streams) | `UploadedFile.is_override` (16) — the uploader | `uploaded_files.is_override`, same row | nil |
| `StatementLinesBySettlementLogIds` (in-process, for settlement's Entri Toko) | `StatementLineSource.UploadedByIsOverride` | `f.is_override` beside `f.created_by_user_id` in the existing join | nil |

## The extension's sync — `ShopeeWalletSync` and `ShopeeWalletSyncState` (built 2026-12-05)

[the-extension-syncs-shopee-wallet-transactions](../../business/settlement/settlement_importer_decision.md#the-extension-syncs-shopee-wallet-transactions):
a CS picks Shopee wallet transactions in the extension's Penyelesaian panel and syncs them — one row, or a selection of
up to 200 — into the shop they pick. Each posts through `SettlementPost` under `shopee:wallet:<transaction_id>`, source
`SOURCE_TYPE_EXTENSION`, under the CS's own token; a re-sync answers ALREADY_THERE. It is the file import's policy, row by
row ([shopee_wallet_sync.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/shopee_wallet_sync.go)
reuses `checkShop`, `OrdersByRefs`, `foreignShop`, `importLine` → `postLine`, `tally`, `saveFile`), and each call is KEPT
LIKE AN UPLOAD: an `uploaded_files` row of `kind = 'extension'` (no document) with one line per transaction, so the
import pages list it ("Sinkron ekstensi" / "Extension sync") and the state read answers SYNCED from these tables.

```mermaid
sequenceDiagram
  participant P as extension panel
  participant I as settlement_importer
  participant S as shop_service
  participant O as selling_service
  participant L as settlement_service
  P->>I: ShopeeWalletSync(team, shop, up to 200 transactions)
  I->>S: ShopAccessCheck — access, Shopee, a primary CS
  S-->>I: refused → NotFound (shop_not_in_team) / PermissionDenied / FailedPrecondition (shop_wrong_marketplace, shop_no_primary_cs), nothing recorded
  I->>I: the shop's FILE line — newest occurred_at of its Shopee file lines posted or existing
  I->>O: OrderByExternalRefs(every order_sn, once)
  I->>I: uploaded_files row, kind extension, running
  loop each transaction
    I->>I: at or before the file line → skipped before_file_line
    I->>I: its order in another shop → held other_shop, nothing posted
    I->>I: numeric type → file Tipe Transaksi, then its own kind or the group's (the reader's table), else held unmapped_type
    I->>I: a withdrawal not completed, or money back in → skipped failed_withdrawal
    I->>L: SettlementPost(shopee:wallet:id, EXTENSION, signed amount, order or shop, note = title · description)
    L-->>I: created, or already there
    I->>I: the line, its outcome, the row's tallies
  end
  I-->>P: one outcome per transaction, the record's id, the file line
```

| outcome | the line | when |
| --- | --- | --- |
| POSTED / ALREADY_THERE | `posted` / `existing` | settlement created the row / held the key already |
| BEFORE_FILE_LINE | `skipped`, `before_file_line` | `created_at` at or before the shop's file line |
| REFUSED_OTHER_SHOP | `held`, `other_shop` (detail: the shop) | its `order_sn` finds orders of the team, none in this shop |
| NOT_MAPPED | `held`, `unmapped_type` | a numeric type with no file type (`shopeeWalletFileTypes`, [wallet_record.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/wallet_record.go)) |
| SKIPPED | `skipped`, `failed_withdrawal` | a withdrawal-group type whose `status` is not 3 (completed) or whose money comes back in |
| FAILED | `held`, `refused` / `fractional_amount` | settlement refused it, or a fraction of a rupiah |

*(2026-12-07, #290)* NOT_MAPPED is now only a type outside Shopee's 54: tab 4 *Pengembalian Dana atas Pesanan* (301 302 451 504 505) and tab 8 SPinjam (801 802) have no file *Tipe Transaksi* yet each carries its own kind in `shopeeWalletFileTypes` — 451 `external_ads_fee`, the refunds `marketplace_adjustment`, SPinjam `other` — and its line is named by the group (`SPinjam (802)`); a FILE row of either group is still held `unmapped_type` ([a-shopee-row-books-the-kind-its-type-names](../../business/settlement/settlement_importer_decision.md#a-shopee-row-books-the-kind-its-type-names)).

*(2026-12-08, #296)* **A synced row reads as the panel shows it** ([a-synced-row-reads-as-the-panel-shows-it](../../business/settlement/settlement_importer_decision.md#a-synced-row-reads-as-the-panel-shows-it)).
Each `ShopeeWalletTransaction` carries the row in the panel's words — `title` (9, max 500): the row's label (Shopee's
own title, else the extension's for its type); `description` (8, max 4000): its note as the panel shows it (the
extension's `settlementNoteOf` — a JSON `comment`'s labelled fields `Label: value` joined ` · `, the order-number field
kept, or the plain text; never the raw JSON). The server stores ONE text, `title · description` (`walletStoredText`: each
trimmed, either alone when the other is empty, `""` when both are) — the ledger row's note (cut to 500), the line's
`description` (what Entri Toko's Reference reads), and what the 501 / 502 / 503 ads top-up rule reads, so a top-up titled
*Isi Ulang Saldo Iklan/Koin Penjual* books `external_ads_fee` with an empty comment. An older extension (no title, the raw
`comment`) is stored as it sends it; rows already synced keep their note.

| sent (title · description) | stored note and line description |
| --- | --- |
| `Adjustment for Affiliate Free Sample Shipping Fee` · `Free Sample Order ID: 1700000000000000001` | `Adjustment for Affiliate Free Sample Shipping Fee · Free Sample Order ID: 1700000000000000001` |
| `Penarikan Dana` · `Catatan contoh dari Shopee` (a plain note) | `Penarikan Dana · Catatan contoh dari Shopee` |
| `Isi Ulang Saldo Iklan/Koin Penjual` · *(empty — the ads top-up)* | `Isi Ulang Saldo Iklan/Koin Penjual` → `external_ads_fee` |
| *(no title — an older extension)* · `{"free_sample_order_id":"1700000000000000001"}` | the raw comment, as sent |

**The state read** (`NO_SIDE_EFFECTS`) runs the same shop check, reads the file line, and looks the rows' keys up ONCE
among this shop's synced lines — then answers per row SYNCED → BEFORE_FILE_LINE → NOT_MAPPED → SKIPPED → SYNCABLE,
first match wins. Whose order a row belongs to is the sync's alone (not on screen).

**The file side** — a Shopee `ShopeeSettlementImport` reads the shop's SYNC line (the earliest `occurred_at` of its
`extension` lines posted or existing); every row at or after it is `skipped`, reason `synced_by_extension`, whatever was
decided about it before, and ONE `WARN` line says how many ([date_line.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/date_line.go)).
Older rows import as before; a shop that never synced is untouched.

| read | query | performance ([audit](../../../audits/services/settlement_importer_service/performances/ShopeeWalletSync.md)) |
| --- | --- | --- |
| the file line | LATERAL over the shop's `file` uploads, `uploaded_file_lines_file_at_idx` | 5.6–9.1 ms at 365 uploads × 300 lines (31–36 ms without the index) |
| the sync line | the same over its `extension` uploads | 6.0 ms at 2,006 calls (11.0 ms without) |
| the synced keys | `uploaded_file_lines_wallet_key_idx` + `uploaded_files_pkey` | 1.1–2.4 ms for 200 keys (61.5 ms without) |
| `ShopeeWalletSync`, 200 rows | 2 statements a row + 3 | 221 ms rolled back, ledger faked |

## The extension's TikTok sync — `TiktokStatementSync` and `TiktokStatementSyncState` (built 2026-12-11)

[the-extension-syncs-tiktok-statement-transactions](../../business/settlement/settlement_importer_decision.md#the-extension-syncs-tiktok-statement-transactions):
Shopee's sync, for TikTok Shop's SETTLED rows on Seller Center's *Transaksi* page — by hand, up to 200 a call, into the
TikTok shop the CS picks. Each row posts under `tiktok:statement:<statement_detail_id>`, source `SOURCE_TYPE_EXTENSION`,
and books as the TikTok FILE's row of the same *Type* would: `tiktokStatementFileTypes`
([tiktok_statement_record.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/tiktok_statement_record.go))
maps TikTok's `trade_type` / `other_fee.type` to the file's *Type* WORD (1 → *Order*, 9 → *GMV Payment for TikTok Ads*,
2/11 → *Logistics reimbursement*, 2/20 → *Platform commission adjustment*, 2/5 → *Other adjustment*; anything else held
`unmapped_type`), and the kind is always the reader's own for that word. An ORDER's affiliate commission (sent by the
extension, REQUIRED on a trade_type 1 row) splits off exactly as the file's — one function, `withCommission`
([statement.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/statement.go)), serves both:
fund = settlement − commission under the key, `affiliate_fee` = the commission under the key plus `:affiliate_fee`, the
fee following every decision made about its fund. The call is kept like an upload — `kind = 'extension'`,
`platform = 'tiktok'`, its lines on sheet *Transaksi* — through the import's own `checkShopCode`, `OrdersByRefs`,
`foreignShop`, `settleLine` → `postLine`, `tally`, `saveFile`.

```mermaid
sequenceDiagram
  participant P as extension panel
  participant I as settlement_importer
  participant S as shop_service
  participant O as selling_service
  participant L as settlement_service
  P->>I: TiktokStatementSync(team, shop, up to 200 settled rows)
  I->>I: a row not settled, or an order without its commission → InvalidArgument (row_not_settled, row_without_commission), nothing recorded
  I->>S: ShopAccessCheck — access, TikTok, a primary CS
  S-->>I: refused → NotFound (shop_not_in_team) / PermissionDenied / FailedPrecondition (shop_wrong_marketplace, shop_no_primary_cs), nothing recorded
  I->>I: the shop's FILE line — newest occurred_at of its TikTok Order details file lines posted or existing
  I->>O: OrderByExternalRefs(every order_id, once)
  loop each row
    I->>I: its Jakarta day on or before the file line's day → skipped before_file_line
    I->>I: its order in another shop → held other_shop, nothing posted
    I->>I: trade_type and other_fee.type → the file's Type word → the reader's kind, else held unmapped_type
    I->>I: an order → fund (settlement − commission) and its affiliate_fee line, the pair decided together
  end
  I->>I: uploaded_files row, kind extension, platform tiktok, running
  loop each line
    I->>L: SettlementPost(tiktok:statement:id, EXTENSION, signed amount, order or shop, note = title)
    L-->>I: created, or already there
    I->>I: the line, its outcome, the row's tallies
  end
  I-->>P: one outcome per row, the record's id, the file line's day
```

| outcome | the row's line(s) | when |
| --- | --- | --- |
| POSTED / ALREADY_THERE | `posted` / `existing` | settlement created the row / held the key already. With a commission: POSTED when either line posted now |
| BEFORE_FILE_LINE | `skipped`, `before_file_line` (its commission too) | `settled_at`'s Jakarta day on or before the day of the shop's file line |
| REFUSED_OTHER_SHOP | `held`, `other_shop` (detail: the shop; its commission too) | its `order_id` finds orders of the team, none in this shop |
| NOT_MAPPED | `held`, `unmapped_type` | a code with no file word (`TikTok type 2/6`) |
| FAILED | `held`, `refused` / `fractional_amount` | settlement refused it, or a fraction of a rupiah — also a fund that landed while its commission could not (syncing it again retries the commission) |

**The stored text** is the panel's label (`title`, trimmed — *Pesanan*, *Penyesuaian · …*), the ledger note cut to 500;
none sent → the file import's own words, `<Type> — <reference_id>`. The commission's line reads
`Affiliate commission — <reference_id>`, as the file's.

**The date line, BY JAKARTA DAY** ([date_line.go](../../../backend/services/settlement_importer_service/settlement_importer_v1/date_line.go)):
the same two reads as Shopee's, generalised by a `dateLine` (`shopeeDateLine` to the second, `tiktokDateLine` by day). A
TikTok file row's `occurred_at` is midnight of its date in the file's stated zone (UTC+7 on every sample), so a file
row dated D and a row synced at 15:00 on D are the same Jakarta day: the row is BEFORE_FILE_LINE, and once a row of D is
synced a later file's *Order details* rows of D are skipped. The TikTok FILE line reads only *Order details* lines (a
LITERAL `l.sheet = 'Order details'` in the LATERAL — a newer *Withdrawal records* line never moves it). The file side:
`TiktokSettlementImport` skips every *Order details* row — fund and commission — on or after the day of the shop's
EARLIEST synced TikTok row (`synced_by_extension`, ONE `WARN`: *"N rows from 2026-09-04 on are synced from the
extension — skipped"*); its *Withdrawal records* rows import as before.

**The state read** (`NO_SIDE_EFFECTS`) — the rows' own check (settled only), the shop check, the file line, and the rows'
keys looked up ONCE among this shop's synced *Transaksi* lines: SYNCED → BEFORE_FILE_LINE → NOT_MAPPED → SYNCABLE, first
match wins; `file_line_day` `YYYY-MM-DD` or `""`. SYNCED reads the row's own key (the fund's).

| read / call (median of 5, rolled back, ledger faked) | query | measured ([perf test](../../../backend/services/settlement_importer_service/settlement_importer_v1/tiktok_statement_sync_perf_test.go), 365 TikTok uploads × 300 lines + 2,006 sync calls of shop 25) |
| --- | --- | --- |
| the TikTok file line | LATERAL over the shop's 365 `file` uploads, `uploaded_file_lines_file_at_idx` backward, the sheet a filter (6 withdrawal lines stepped over a probe) | 3.1–3.7 ms |
| the TikTok sync line (the file side's one extra read) | the same over its `extension` uploads, index-only | 5.4 ms at 2,006 calls |
| the synced keys | `uploaded_file_lines_tiktok_statement_key_idx` (`00008`) + `uploaded_files_pkey` | 0.6 ms for 200 keys (45.5 ms, a Parallel Seq Scan, without `00008`) |
| `TiktokStatementSyncState`, 200 rows | 2 queries, none per row | 7.2 ms (71.9 ms without `00008`) |
| `TiktokStatementSync`, 200 rows (100 commissioned orders = 300 lines) | 2 statements a line + 3 = 603 | 383 ms (434 ms without `00008` — noise) |
| `TiktokSettlementImport`, 1,000 orders | 3,554 (+1: the sync line) | 2.69 s (2.83 s without `00008`) |

**The panel's half** (#311 phase 2b — [TiktokSettlementSync.tsx](../../../frontend/src/extension/pages/sidepanel/components/TiktokSettlementSync.tsx),
the order of things pure in [tiktokSync.ts](../../../frontend/src/extension/pages/sidepanel/tiktokSync.ts)
`runTiktokSync`): on Penyelesaian's *Selesai* segment of a TikTok Shop tab, the state read goes once per page of Selesai
rows (an *Untuk Dibayar* row is never asked about nor sent). A sync reads each ORDER row's affiliate commission FIRST,
through the extension's service worker — `TiktokSettlementService.ExtractSettlementDetail`, at most 20 ids a call, one
call after another — and only then calls `TiktokStatementSync` (at most 200 rows a call), the commission on each order
row and on no other. A detail read that fails, or answers no commission for an order row, sends NOTHING: the panel says
so with *Coba lagi*, the ticks kept — the server's refusal of an order without its commission is never what it relies on.

```mermaid
sequenceDiagram
  participant P as extension panel
  participant W as service worker
  participant C as Seller Center tab
  participant I as settlement_importer
  P->>I: TiktokStatementSyncState(team, shop, one page of Selesai rows)
  I-->>P: a state per row — the marks and the checkboxes
  P->>W: ExtractSettlementDetail(the ORDER rows' ids, up to 20 a call)
  W->>C: statement/transaction/detail, one id after another
  C-->>W: each row's out_come lines
  W-->>P: each id's affiliate commission
  P->>P: a read failing or a commission missing → nothing sent, said with Coba lagi
  P->>I: TiktokStatementSync(team, shop, up to 200 rows, the commission on each order row)
  I-->>P: one outcome per row
  P->>I: TiktokStatementSyncState again — the marks re-read
```
