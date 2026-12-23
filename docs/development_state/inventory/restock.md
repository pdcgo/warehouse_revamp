# Development state — inventory / restock

✅ **2026-12-23: a supplier's reshipping is worked as a restock** — screens only, no backend
([a-reshipping-is-treated-as-a-restock](../../technical/frontend/restock_decision.md#a-reshipping-is-treated-as-a-restock)).
In Restok Masuk it is ticked (`restock-pick-in-<id>`), printed with the restocks (`?ids=502,in-902` — its labels one call
each, marked `oneByOne`), set arrived with the restock's own dialog (`features/restock/ArriveBoxDialog`, the slip's photo not
kept — `arrivePhoto`) and counted in on the same page; its number carries the kind's icon. Its page is
`pages/reshipping-detail`. On a phone the bulk bar is at the foot of the screen
([a-phones-bulk-bar-is-at-the-foot](../../technical/frontend/context_decision.md#a-phones-bulk-bar-is-at-the-foot)). ⚠ Test
ids that moved: [custom_shipment_selling.md](custom_shipment_selling.md).

✅ **2026-12-22: the restock form and Kirim Ulang reworked** — screens only, no backend. The product popup (shared
`ProductPickerShell`): a search icon, every page numbered when the read gives a total, *Ongoing*, *Tambahkan n*, *Lihat n
Dipilih* opening the ticked ones; the own pickers draw no team badge. The supplier popup (`SupplierChannelPicker`): chip
tabs, ‹ › only, store identities, *Gunakan Supplier*, two steps on a phone. The Produk card: its supplier the *Default*, a
line's note behind a text button. The resi is `FileDropField` (size and kind refused on the field); the account picker a
search select. On a phone every picker is a drawer (`SelectSheet`, `DialogSheet`) and Buat Restok sits at the foot.
Kirim Ulang takes the form's shape with one *Supplier Utama* held to the restock's suppliers — its store is not saved
(the `store` mark, `dropped`), a question for the backend. Records:
[restock_decision.md](../../technical/frontend/restock_decision.md#the-product-popup-adds-a-count-and-shows-what-is-picked) and
[context_decision.md](../../technical/frontend/context_decision.md#a-phones-pickers-are-drawers). A FinancialAccountSelect is
picked in a story through `components/pickers/financialAccountStory.ts`.

✅ **2026-12-21: the selling team's restock list, page and reshipping form reworked** — screens only, no backend. The
list: the number first, the warehouse a `TeamPill`, Tag and the two people behind Filter, the statistics' count then
badges; on a phone the warehouse's card (`SellingRestockPhoneBlock`), a tap opening and a hold opening the acts as a
sheet. The page: *Restok #id* as the title with the order id and resi as `ReferencePills` under it; Pembayaran over
Kiriman with Ongkir COD between, a tab of its own on a phone; Resolusi a timeline over its buttons, a new settle dialog;
every timeline newest first with `DateSortToggle`. Phone acts are drawers. The warehouse's phone cards (restock,
transfer, custom shipment) are picked by a tap and opened by a hold. The decisions are indexed at the foot of
[restock_decision.md](../../technical/frontend/restock_decision.md#the-selling-restock-list-reads-as-the-warehouses) and of
[context_decision.md](../../technical/frontend/context_decision.md#a-phones-selectable-card-is-tapped-to-pick-and-held-to-open).
Left over: `ProductLinesDialog`'s `identity` prop (and `RestockItemsCell`'s) has no caller since the dialogs are titled.

✅ **2026-12-19: the warehouse's restock page, Terima and Cetak on a phone** — screens only, no backend. The acts are at the
foot of the screen (`restock-detail-foot`, Produk tab only), each tab's own button too, and the page has no tab bar; the
badges are beside the resi; Terima's confirm is a drawer. The rules are every screen's
([context_decision.md](../../technical/frontend/context_decision.md#a-phone-pages-main-act-is-the-big-button-at-the-foot)),
the label page's is [the-label-page-counts-its-records-in-a-badge](../../technical/frontend/restock_decision.md#the-label-page-counts-its-records-in-a-badge);
the shared pieces and the test ids that moved are in [custom_shipment_warehouse.md](custom_shipment_warehouse.md).
The selling team's restock page is not reworked.

🔨 **2026-11-18: restock tags are live** (backlog #87, `the-restock-tags-prototype-is-accepted`; the rules
`a-restock-tag-is-system-or-custom`, `custom-tags-are-shared-system-tags-are-the-admins-and-the-apps`,
`a-restock-problem-is-a-system-tag`) — uncommitted. Both owner points are settled (🔄 under the accept): a tag goes on
and comes off in **every status**, and the seller's **Tag column is always drawn** (the table scrolls in its box).
- **Backend**: migration `00055_restock_tags` (`tags` — one app-wide list, unique on `lower(name)` after trim and
  space-fold, `system` / `custom`, `app_task` for the app's own; `restock_tags` keyed (restock, tag) with who / when,
  `restock_tags_tag_idx`; seeds *Barang kurang* / *Barang rusak*; a data step tags restocks already accepted with
  problem rows — 0 rows on the test database). `restock_tag.proto` + ten RPCs on `RestockRequestService`
  (rpc.md *Restock tags*): the list / the admins' list with counts; create custom (a name that exists answers that tag);
  create system, rename, delete (Root / Administrator, as their own proto messages); put a custom tag on / off from either
  side, every role but a monitor; an admin's system tag on / off. App tags locked for everyone. `RestockRequest.tags`
  on list rows and the detail; `RestockRequestListFilter.tag_ids` (ANY of) in `restockListScope`, so the list,
  `RestockSellingStat` and `RestockRequestExport` agree (the #72 matrix test carries four tag filters); the export gains
  a *Tag* column after Status. Terima (`restock_request_accept.go`) puts the problem tags on in its transaction.
- **Tests** (inventory_v1): `restock_tag_create_test.go`, `restock_tag_admin_test.go`, `restock_request_tag_add_test.go`
  (incl. every status, another team's restock refused), `restock_request_accept_tags_test.go` (incl. the migration's
  data step), `restock_request_tag_filter_test.go`, the stat matrix and export tests; 14/14 mutations killed. Race
  `restock_tags_race_test.go` (one name → one tag; put-on vs delete; two renames) — 4/4 lock mutations killed. Perf
  `restock_tags_perf_test.go` (50 000 restocks: every list case ≤ 27 ms; the index halves a rare tag's list).
- **Frontend**: the gate (`restockTagsPrototype.tsx`, `.storybook/restockTagStory.tsx`) is deleted;
  `features/restock/tagQueries.ts` (the catalogue feed, the live writes), `restockTags.ts` (wire mapping, `TAGS_CODEC`),
  `RestockTagFilter` a multi-select (`?tag=1,2`, ANY of) on both lists, sent to the list, Statistik and Ekspor; the Tag
  column and the box on both sides always. The stub answers the real RPCs (`.storybook/restockTagScenario.ts`, kit
  `restockTagKit.ts`); the four `Tags` stories are the pages' own (BEFORE stories dropped; *tag a received / a lost
  restock* added); the lists' `Rows` column stories gained *Tags*. New test ids: `restock-tag-filter-input`,
  `restock-tag-filter-picks`, `restock-tag-filter-pick-<id>`, `restock-tag-filter-more`, `restock-tag-filter-clear`.
- **Not done here**: e2e (`the_restock_list_counts_and_exports.spec.ts` expects the old export columns — it needs *Tag*
  after *Status*; no spec exercises tags yet). When a problem tag comes off waits on the problem's solution.

🔨 **2026-11-18: a restock's broken units are just broken — the rack choice is gone** (backlog #77,
`a-restocks-broken-units-are-just-broken-for-now`) — uncommitted, frontend only (the received line never carried a rack).
Terima's Rusak block keeps the count, its note and its photo and offers no *Dibuang / Ditaruh di rak*; *Taruh ke
penempatan* has the good units' rows only (one-rack-once-per-line among them), and a line is finished without a rack. The
warehouse detail's Tempat cell names the good units' places only — no sample *Rusak N → rack*. Marks gone: the accept
page's `brokenRack` (`dropped`) and the warehouse detail's (`sample`), both `conflict: true`, with Terima's *Belum
tersimpan* toast; both pages' `pending.ts` (now empty) and `features/restock/photoSamples.ts` deleted. Stories:
RestockAccept/Count *Broken, no rack*, Accept *Nothing left unkept*, RestockWarehouseDetail/Products *Broken, no rack*;
`Features/Pending/PendingMarks` brings its own example copy.

🔨 **2026-11-18: the courier's charge noted at Tandai Tiba is kept** (backlog #76,
`the-courier-charge-is-noted-at-tiba-and-final-at-terima`) — uncommitted. `RestockRequestArriveRequest` gains
`warehouse_additional_cost` / `_note` / `_file` (3–5, Accept's rules); the sign writes them in its own `UPDATE` under the
restock's existing `FOR UPDATE`, publishes nothing. Terima opens with charge, note and slip (the slip a kept `DoorPhoto`,
`file: null` + its `RestockDoorPhotos` link) and REPLACES them with what it sends; money only from *Restock Accepted*.
Both detail pages show a noted charge with a *noted — final at Terima* line (`restock.detail.courierChargeNoted*`).
Marks gone: the warehouse list's `arrivalCod` (its last — `pages/restock-warehouse/pending.ts` deleted), the warehouse
detail's `arrivalCod` (broken rack now its 1), the accept page's `codFromArrival`; the *enter it again* toast too. Tests:
`restock_request_arrive_charge_test.go`, `restock_request_arrive_charge_race_test.go`; stories in
`Features/Restock/WarehouseRestockActions`, the list's Actions, the warehouse detail's SignForBox / Payment, the selling
detail's Payment, RestockAccept/Charge. rpc.md *RestockRequestArrive — the courier's charge noted at Tiba*.

🔨 **2026-11-15: the warehouse types each line's expiry at the accept** (decisions
`the-warehouse-types-the-expiry-at-the-accept`, docs/business/inventory/context_decision.md, and
`the-expiry-prototypes-are-accepted`, technical/frontend/batches_decision.md) — uncommitted. `RestockRequestReceivedLine`
gains `expires_on` (a Jakarta day, optional; proto pattern + the handler's calendar check, `errRestockExpiryInvalid` →
InvalidArgument); `RestockRequestAccept` passes that day's Jakarta midnight on the line's `RestockLine.ExpiredAt` →
`Mint.ExpiredAt`, so the batch the line mints carries it in the same insert (no statement added — audit History row). A
line with no good unit mints no batch, so its date is stored nowhere; a past day is accepted. The accept screen:
`components/ExpiryField` in each line's *Yang tiba* (the line draft's `expiresOn`, `draft.ts`; `receivedLine` sends it only
when the line has good units), the confirm lists each line's date or — (`ConfirmSummary expiries`). The Storybook switch
`pages/restock-accept/expiryPrototype.tsx` is deleted; the stub records what the accept sent
(`.storybook/restockAcceptScenario.ts`). Tests `restock_request_accept_expiry_test.go` (5, incl. carried by a transfer,
read back by `OwnerBatchList`); stories `RestockAccept/Expiry` (9); e2e `the_expiry_is_read_off_the_box.spec.ts`. The
confirm's dismiss is now `common.cancel` (*Batal*), no longer a hard-coded English *Cancel* (`components/feedback/ConfirmDialog`,
every caller that names none). `useSideBySide` moved to `components/chrome/sideBySide.ts` (the product page reuses it).

🔨 **2026-11-13: Kiriman goes below the products when the page is narrow** (decision
`the-delivery-card-stacks-when-the-page-is-narrow`, technical/frontend/restock_decision.md) — uncommitted. Both restock
detail pages choose products | 20rem side column by the PAGE AREA's measured width (`features/restock/sideBySide.ts` — since 2026-11-15
`components/chrome/sideBySide.ts` — `useSideBySide`, on `lib/useElementWidth` — emotion drops `@container`), no longer the viewport's `xl`: side by side only
when the area holds the products card at its narrowest + the gap + 20rem — warehouse 710 (table 660 + card 50), selling
830 (table 779 + 50; it had the same fault, scrolling at 1440 and 1600 with the sidebar open). Below that, the stacked
layout: the info under the products in the nav's order. One tree for both layouts (only the info cards move; the note
and trail are not re-mounted when the sidebar toggles). Phones unchanged. Warehouse: stacked at 1440 with the sidebar
open, side by side at 1600/1920 with it and at 1440 without; selling: stacked at 1440/1600 with the sidebar, side by side
at 1920. Stories `RestockWarehouseDetail/Layout` (5) and `RestockSellingDetail/Layout` (5), `.storybook/pageStory.tsx`
`besideTheOpenSidebar`, viewport `desktop1920`.

🔨 **2026-11-13: the warehouse page's products table fits beside the open sidebar** (backlog #48) — uncommitted. At 1600px
the sidebar (258px), the nav and Kiriman's 20rem leave the Produk column 681px and the table needed 947: it scrolled
sideways and cut Placement. `pages/restock-warehouse-detail/components/LinesCard.tsx` (desktop table only; the phone's
blocks unchanged): the product cell lost its fixed 16rem (its name is cut on its one line), a problem's note is a one-line
clamp that may break anywhere (it was `truncate`, which held the column to the note's whole width; its words stay in the
tooltip, and it shows whole where there is room), the places wrap between racks. No column dropped, the counts and the
worth whole. The table's narrowest is now 660px (en and id), so it fits from ≈1580px with the sidebar open, and at 1440
with it collapsed. At 1280–1579px with the sidebar open the column was narrower than seven columns can be (521px at
1440) — the owner chose to put Kiriman below the products there (the entry above). Story `Products / Fits beside the open sidebar` (`desktop1600` viewport in `.storybook/preview.tsx`, a
sidebar-wide spacer).

🔨 **2026-11-13: Koreksi Jumlah Terima — the screens** — uncommitted. The accepted prototype is live:
*Correct Received Count* in the restock page's header (the receiving warehouse's Owner / Admin, Root and the
Administrator; accepted only; its icon on a phone) opens `features/receivedCount/CorrectReceivedCountDialog.tsx` (a
bottom sheet on a phone) on the detail's `correction_facts`, sends only the changed lines with the count the form showed
(`useCorrectRestockReceivedCount`, `features/restock/queries.ts`), and shows the server's refusal inside the form. The
lines read *corrected from N* and Kurang *N (correction)* (`features/receivedCount/corrections.ts`; the warehouse's
cell carries no Rp for it), the selling team's line detail and history row say *worth Rp … · borne by the selling
team*, the trail merges `count_corrections`, and stock / rack / batch histories read `received_count_correction`
(`MovementTable`). The prototype provider and fixtures are deleted; the stubs answer the write with the server's rules
(`.storybook/receivedCountScenario.ts`). Stories `ReceivedCount.stories.tsx` (24), e2e
`the_received_count_is_corrected.spec.ts`. Also fixed: the Broken / Missing column's *worth Rp …* is never cut (backlog
#46, story *Broken and missing · the worth is never cut*).

🔨 **2026-11-13: Koreksi Jumlah Terima — the backend** — uncommitted. `RestockRequestService.RestockReceivedCountCorrect`
(`inventory_v1/restock_received_count_correct.go`, `received_count_shared.go`) — the receiving warehouse's Owner / Admin,
Root and the Administrator stamped `is_override`; per line `expected_received_count` (a stale form refused), the real
count and a rack; refused as the prototype's rules (`features/receivedCount/rules.ts`) plus a counted rack and not
accepted; one `adjustment` at the batch's price (`restock_correction` rows), the line's `received_count`, a
`restock_count_corrections` row (00043), the door's missing signed and the Restock metric on the CORRECTION's day; then
`RestockReceivedCountCorrected` → supplier figures on that day. No Team Balance. The detail carries `corrected_from`,
`missing_by_correction` (+ `_total` for the selling team), `correction_facts` (the receiving warehouse) and
`count_corrections`. Tests `restock_received_count_correct_test.go` (10), race / perf files, supplier
`analytic_fold_correction_test.go` — [rpc.md](../../services/inventory_service/rpc.md#koreksi-jumlah-terima--restockreceivedcountcorrect--warehousetransferreceivedcountcorrect-backend-built-2026-11-13).

🔀 **2026-11-09: after the `backup/inventory` merge, monitoring keeps what only reads**
([monitoring-keeps-what-only-reads](../../technical/frontend/context_decision.md#monitoring-keeps-what-only-reads)) —
uncommitted. The admin team reading a team keeps Catatan (read, `NoteEditor` hides its Ubah through `useCanWrite`) and
Cetak label; every other restock action is gone. Stories: RestockSelling `Notes / Monitoring, read only`,
RestockWarehouse `Actions / Monitoring, Print only`.

🔀 **2026-11-02: the selling detail follows the screen rules** — uncommitted, for the owner's pass
([the-restock-detail-follows-the-screen-rules](../../technical/frontend/restock_decision.md#the-restock-detail-follows-the-screen-rules)).
`pages/restock-selling-detail`: icon actions on a phone (`SellingRestockActions` `compact`), product lines as blocks on a
phone, two-line cells, Default and Mobile stories. Then the product page's shape
([the-restock-detail-is-the-product-pages-shape](../../technical/frontend/restock_decision.md#the-restock-detail-is-the-product-pages-shape)):
one page of sections with the nav on the left, the order id and the tracking number as the title, no tabs; *Faktur* is
*Order ID* everywhere ([the-store-reference-is-the-order-id](../../technical/frontend/restock_decision.md#the-store-reference-is-the-order-id)).
The notes: one per writer ([the-notes-are-one-per-writer](../../technical/frontend/restock_decision.md#the-notes-are-one-per-writer)),
the warehouse note (#67), the selling note's author and time (#58) and an edit's trail row naming what changed (#57) are
stored since 2026-11-16.
The selling note is edited in any status ([the-note-is-edited-in-any-status](../../technical/frontend/restock_decision.md#the-note-is-edited-in-any-status)),
kept in every status through `RestockRequestNoteSet` (#59, 2026-11-16) — on its way too, the note alone, since #71
(2026-11-18).
On a phone the restock page edits it in a bottom sheet, the list's dialog in place
([a-phone-edits-the-note-in-a-sheet](../../technical/frontend/restock_decision.md#a-phone-edits-the-note-in-a-sheet)).
The timeline centres each icon, gives every person one width, and runs its line icon to icon
([the-timeline-is-centred-and-lines-up](../../technical/frontend/restock_decision.md#the-timeline-is-centred-and-lines-up)).
The form is `pages/restock-form/` (`RestockFormPage`, stories *RestockForm*), on the screen rules
([the-restock-form-follows-the-screen-rules](../../technical/frontend/restock_decision.md#the-restock-form-follows-the-screen-rules)):
Order ID, an example and a count in every typed field, lines as rows, Default and Mobile stories. No proto change. Then three columns from 2xl, the warehouse over the note, the money
sticky ([the-restock-form-is-three-columns](../../technical/frontend/restock_decision.md#the-restock-form-is-three-columns)).
The product picker's pager is one number, ‹ [2] › — `GrowingPager compact`
([a-dialog-pager-is-one-number](../../technical/frontend/context_decision.md#a-dialog-pager-is-one-number)).
The card is Produk dan Supplier: a supplier for all products leads it, from the start — Pilih Supplier, then a pick;
lines follow it, a line may pick its own ([one-supplier-for-all-in-two-steps](../../technical/frontend/restock_decision.md#one-supplier-for-all-in-two-steps),
[the-supplier-leads-the-produk-card](../../technical/frontend/restock_decision.md#the-supplier-leads-the-produk-card)).
Now two titled parts — Supplier, a rule, Produk with Pilih Produk; the supplier popup keeps its height
([the-card-is-supplier-then-produk](../../technical/frontend/restock_decision.md#the-card-is-supplier-then-produk)).
The warehouse over the payment; the note between Rincian and Buat Restok in the sticky column, which is capped at
the window ([the-note-sits-over-buat-restok](../../technical/frontend/restock_decision.md#the-note-sits-over-buat-restok)).
Over Buat Restok, `ReadyLine`: the first thing missing (+N on asking), or ✓ Siap dibuat
([a-save-button-says-what-it-waits-for](../../technical/frontend/context_decision.md#a-save-button-says-what-it-waits-for)).
The checks run products (each with a supplier) → warehouse → account → resi; the supplier and the resi are required on
the form, ⚠ not by the server and against the business record
([the-checks-run-products-warehouse-account-resi](../../technical/frontend/restock_decision.md#the-checks-run-products-warehouse-account-resi)).
Every product's count and total (above 0) are required too
([the-count-and-total-are-required](../../technical/frontend/restock_decision.md#the-count-and-total-are-required)); a product's
*Dibeli dari* is the supplier part's `SupplierBox` ([a-product-picks-its-supplier-from-the-same-box](../../technical/frontend/restock_decision.md#a-product-picks-its-supplier-from-the-same-box)).
A product's note is two rows; the empty Produk hint is full size; Rincian's product list folds
([a-line-note-is-two-rows](../../technical/frontend/restock_decision.md#a-line-note-is-two-rows),
[an-empty-produk-is-the-full-size-hint](../../technical/frontend/restock_decision.md#an-empty-produk-is-the-full-size-hint),
[the-summary-folds-its-products](../../technical/frontend/restock_decision.md#the-summary-folds-its-products)).
No scrollbar flashes through the fold ([the-summary-folds-without-a-scrollbar](../../technical/frontend/restock_decision.md#the-summary-folds-without-a-scrollbar)).
An edit opens with its one shared supplier on top, one product included ([an-edit-opens-with-its-one-supplier](../../technical/frontend/restock_decision.md#an-edit-opens-with-its-one-supplier)).
The form goes back where it was opened — the list or the restock's page; by a link, the list ([the-restock-form-returns-where-it-was-opened](../../technical/frontend/restock_decision.md#the-restock-form-returns-where-it-was-opened)).

✅ **2026-12-02 (backlog #218, uncommitted): the old notes removed** ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)). `RestockRequestNoteSet` / `RestockRequestWarehouseNoteSet` deleted (tombstone messages), `RestockRequest.note*` / `warehouse_note*` and `RestockRequestUpdateRequest.note` reserved, the dual write and the edit's note handling gone; inventory `00069` drops the 8 `restocks` note columns (its Down refills each side's latest timeline note). The raise's note is the timeline's first (trimmed); the edit form sends no note. The timeline is a restock's only notes: the paragraph above on one note per writer, `RestockRequestNoteSet` and the bottom-sheet note edit is history.

✅ **2026-12-01 (backlog #209 + #210, uncommitted): a restock's notes are a timeline, added to and never edited** ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited), owner's instruction). #209: inventory `00068` `restock_notes` (the old notes copied in), `RestockRequestNoteAdd` / `RestockRequestNoteList`, and a dual write from the raise, both note sets and an edit's note change. #210: one `RestockNoteTimeline` (features/restock) in the list's ⋯ *Catatan* popup, both restock pages' *Catatan* section and Terima's summary (read-only) — `SellingNote` and `NoteEditor` are gone; the box follows the old Ubah's gate (`useCanWrite`, so the admin team's monitoring reads with no box). The entries below about one note per writer, Ubah and `NoteEditor` are history. #218 removes the old RPCs, fields and the 8 `restocks` note columns.

✅ **2026-11-16 (backlog #58 + #59, uncommitted): the selling note's own writer, and a late note kept.** inventory `00050`
keeps who last wrote `restocks.note` and when (`note_by_user_id`, `note_by_is_override`, `note_at` — the raise, or an edit /
note set that changes it; never backfilled), and `RestockRequestNoteSet` writes the note alone in every status with an
edit's trail row (the note before and after). The three pages read the real writer (`SellingNoteHead`, Root badge on an
override); a note written before reads the restock's last raise or edit, labelled as that
(`restock-detail-note-selling-by-fallback`). The `sellingNoteBy` and `lateNote` marks are gone
([rpc.md](../../services/inventory_service/rpc.md#the-selling-note--its-own-writer-kept-in-any-status-built-2026-11-16)).
The warehouse's own note is still unstored (backlog #67).

🔀 **2026-11-04: the warehouse's inbound list follows the screen rules** — uncommitted, for the owner's pass
([the-warehouse-restock-list-follows-the-screen-rules](../../technical/frontend/restock_decision.md#the-warehouse-restock-list-follows-the-screen-rules)).
`pages/restock-warehouse`: the card strip, `FilterBar` with a search (`q`), short dates, a block per restock on a phone,
the empty hints, `GrowingPager`, Default and Mobile stories. No proto change.
Then Dari is the team with who raised it under it, and Dibuat and Sampai are columns — Sampai with who signed for the box
([the-inbound-row-says-who-and-when](../../technical/frontend/restock_decision.md#the-inbound-row-says-who-and-when)).
No restock value on the warehouse's list; its money card is the COD it paid this month — ⚠ a sample. **Backend needed:**
a sum of `warehouse_additional_cost` over the restocks a warehouse accepted in a window
([the-warehouse-sees-the-cod-it-paid](../../technical/frontend/restock_decision.md#the-warehouse-sees-the-cod-it-paid)).
Screen state only: each line still saves its own supplier.

🔀 **2026-11-04: the form takes the courier and checks its references** — uncommitted, for the owner's pass. The courier
is required ([the-courier-is-required-on-the-form](../../technical/frontend/restock_decision.md#the-courier-is-required-on-the-form)). A resi or Order ID already on another
restock of this team is in danger under its field and holds Buat back — `useRestockRefInUse` over `RestockRequestList`'s
search, no proto change ([a-reference-in-use-stops-the-restock-form](../../technical/frontend/restock_decision.md#a-reference-in-use-stops-the-restock-form)).
**Backend needed:** a resi refused on create and update while another restock not cancelled holds it, across teams; the
same for the Order ID; and `shipment_id > 0`.

✅ **2026-11-16 (backlog #56, uncommitted): the server half, within the team.** inventory `00048`'s two partial unique
indexes hold a resi and an Order ID to one restock of the team that is not cancelled (letter case and spaces aside); Create
and an ongoing Update answer AlreadyExists with `RestockReferenceInUse` naming the holder, and the form shows it as the
field's danger ([rpc.md](../../services/inventory_service/rpc.md#a-reference-in-use--the-resi-and-the-order-id-held-by-one-restock-built-2026-11-16)).
The Order ID's pending mark is gone. ⚠ *Across teams* above is NOT built: the decision checks this team's restocks only and
does not define another team's resi — the `receiptCheck` mark stays for it. `shipment_id > 0` is still the form's only.
🔄 **2026-12-09 (backlog #344, owner B): another team's resi warns, and saving still works** — `RestockReceiptHeldByOtherTeam` + inventory `00070` ([rpc.md](../../services/inventory_service/rpc.md#a-resi-another-teams-restock-holds--a-warning-built-2026-12-09)); the `receiptCheck` mark and `restock-form/pending.ts` are gone.

🔀 **2026-11-04: the courier's charge at Tandai Tiba** — uncommitted, for the owner's pass. The sign dialog carries the
accept page's charge (`CourierCharge`, moved to `features/restock/`): optional at Tiba, final at Terima, one charge
([the-cod-can-be-noted-when-the-box-arrives](../../technical/frontend/restock_decision.md#the-cod-can-be-noted-when-the-box-arrives)). ⚠ `dropped`: Arrive takes no charge.
**Backend needed:** the charge and its note on `RestockRequestArrive`, and the accept page opening with them.
The words: Tiba marks, Terima is final; the sign toast and the list's *Sampai* column fixed
([tiba-marks-and-terima-is-final](../../technical/frontend/restock_decision.md#tiba-marks-and-terima-is-final)).
Then a photo of the broken units on the accept page — one per line, optional, the camera on a phone
([a-broken-product-carries-a-photo](../../technical/frontend/restock_decision.md#a-broken-product-carries-a-photo)). ⚠ `dropped`: never uploaded.
**Backend needed:** a photo per broken row on `RestockRequestReceivedLine`, shown back on both detail pages.
Both detail pages show where it is read back — the selling page's Penyesuaian dialog and phone block, the warehouse
page's broken cell — with a sample drawing, ⚠ `sample` ([the-detail-pages-show-the-broken-photo](../../technical/frontend/restock_decision.md#the-detail-pages-show-the-broken-photo)).
At Terima the broken units are thrown away or put on a rack, then required — ⚠ `dropped`
([a-broken-product-may-go-on-a-rack](../../technical/frontend/restock_decision.md#a-broken-product-may-go-on-a-rack); withdrawn and removed 2026-11-18, #77 — broken is just broken, no rack); the courier's charge takes an optional photo of the
slip at Tiba and Terima — ⚠ `dropped` ([the-courier-slip-has-an-optional-photo](../../technical/frontend/restock_decision.md#the-courier-slip-has-an-optional-photo)). The `thoni`
comparison is closed: the rest stays ours ([the-rest-of-thonis-restock-stays-ours](../../technical/frontend/restock_decision.md#the-rest-of-thonis-restock-stays-ours)).
The two parts that go against a business decision — the broken rack, the charge at Tiba — say so in their marks
([a-conflict-with-a-business-decision-is-said-in-its-mark](../../technical/frontend/context_decision.md#a-conflict-with-a-business-decision-is-said-in-its-mark)).
The detail pages show the slip photo, and the warehouse's the broken rack (removed 2026-11-18, #77) — samples
([the-detail-pages-show-the-slip-and-the-broken-rack](../../technical/frontend/restock_decision.md#the-detail-pages-show-the-slip-and-the-broken-rack)); Terima opens with the restock's own charge, empty
today, marked missing ([terima-starts-from-the-charge-noted-at-tiba](../../technical/frontend/restock_decision.md#terima-starts-from-the-charge-noted-at-tiba)).
The warehouse's restock page follows the screen rules and the selling page's shape — sections under a nav, the resi
as its title ([the-warehouse-restock-detail-follows-the-screen-rules](../../technical/frontend/restock_decision.md#the-warehouse-restock-detail-follows-the-screen-rules)); the box, not the purchase — pictures, no
supplier, price, total or Pembayaran ([the-warehouse-reads-the-box-not-the-purchase](../../technical/frontend/restock_decision.md#the-warehouse-reads-the-box-not-the-purchase)); the warehouse
writes its own note there, dropped ([the-warehouse-writes-its-own-note](../../technical/frontend/restock_decision.md#the-warehouse-writes-its-own-note)).
Terima follows the screen rules ([the-restock-accept-follows-the-screen-rules](../../technical/frontend/restock_decision.md#the-restock-accept-follows-the-screen-rules)):
`ReadyLine` by its button (the charge, then each unfinished line by product and first blocker), its icon on a phone's
header row, Back and Terima to where it was opened (`WarehouseRestockActions` records the opener; by a link, the
restock's page), a problem's note labelled with an example and 0/200, `formatUnixDate`, `ListSkeleton`; stories in
folders (Accept, Charge, Count, PutAway, States) behind Default and Mobile. No proto change, the marks unchanged.
Terima opens with the restock page's five cards across its width, live from the drafts
([terima-leads-with-the-box-stats](../../technical/frontend/restock_decision.md#terima-leads-with-the-box-stats)) —
`BoxStatCards` (`features/inventory/BoxStatCards.tsx`, `prefix="accept"`), which `BoxStats` wraps for the detail pages
and Terima Retur reads too ([the-return-summary-is-the-restocks-five-cards](../../technical/frontend/returns_decision.md#the-return-summary-is-the-restocks-five-cards));
the line grid and `PcsMark` are shared with Terima Retur (`features/inventory/countedLineLayout.ts`,
`components/badges/PcsMark.tsx`).
Then the box left, the info right from `xl` — the lines first when narrower; a line card arranges its parts by the
lines column's width (three, two, stacked); back is an icon; the marks renumbered to the page's order
([the-accept-page-puts-the-box-left-and-the-info-right](../../technical/frontend/restock_decision.md#the-accept-page-puts-the-box-left-and-the-info-right)).
Then the info is who (one line each, small pictures — `TeamItem size="xs"`) and the parcel, ending with the COD charge
the warehouse pays; no goods, shipping or total
([the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid](../../technical/frontend/restock_decision.md#the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid));
no price per piece on a line, the worth of a broken or missing unit kept
([the-accept-line-shows-no-price](../../technical/frontend/restock_decision.md#the-accept-line-shows-no-price)); *n dari n pcs*
a badge in its state's tone ([the-box-count-says-its-state-in-colour](../../technical/frontend/restock_decision.md#the-box-count-says-its-state-in-colour));
a problem's note two rows ([a-problem-note-is-a-two-row-textarea](../../technical/frontend/restock_decision.md#a-problem-note-is-a-two-row-textarea)).
Fixed: the broken units' rack picker stood 12rem tall in its column (`PlacementSelect alone`).
Then a line's placement rows never share a rack — taken racks disabled in each picker (`RackSelect takenRackIds`,
[one-rack-once-per-line](../../technical/frontend/restock_decision.md#one-rack-once-per-line)); *Dipesan 12 pcs* highlighted — only the *n pcs*, a small badge, there and in the header's count
([the-pcs-alone-is-highlighted](../../technical/frontend/restock_decision.md#the-pcs-alone-is-highlighted));
Paket carries no ongkir; the courier-charge section says as text what the warehouse paid, and Ubah opens its form with
Tiba's values (`ChargeSection`); Terima waits for nothing about it
([the-cod-paid-is-said-in-its-own-section](../../technical/frontend/restock_decision.md#the-cod-paid-is-said-in-its-own-section));
every empty `QuantityInput` shows its minimum as placeholder
([a-quantity-field-shows-its-minimum-until-typed](../../technical/frontend/context_decision.md#a-quantity-field-shows-its-minimum-until-typed)).
Then a line names no supplier (the page reads none), its good/broken/missing sit under *Dipesan*, and broken and missing
are each a block of their own
([the-line-reads-ordered-then-what-it-came-to](../../technical/frontend/restock_decision.md#the-line-reads-ordered-then-what-it-came-to),
[the-broken-and-the-missing-are-blocks-of-their-own](../../technical/frontend/restock_decision.md#the-broken-and-the-missing-are-blocks-of-their-own)).
The put-away panel is off until Diterima is set, a good row holds at most Diterima − Rusak, and broken units on a rack
get their rack as a row of that panel, marked Rusak (removed 2026-11-18, #77)
([putaway-waits-for-the-count](../../technical/frontend/restock_decision.md#putaway-waits-for-the-count),
[the-broken-units-rack-is-a-marked-placement](../../technical/frontend/restock_decision.md#the-broken-units-rack-is-a-marked-placement));
Rusak is off while Diterima is blank or 0, and empties when it goes back to 0
([broken-waits-for-something-received](../../technical/frontend/restock_decision.md#broken-waits-for-something-received)).
Terima keeps the store's reference in Paket, named *Order ID*, not *Invoice* — unlike the warehouse's restock page
([terima-keeps-the-order-id](../../technical/frontend/restock_decision.md#terima-keeps-the-order-id)). No open
difference with the warehouse page is left. The ready line's names jump to their line or the charge and blink
(`ReadyLine onSelect`, `jumpTo` in `lib/useScrollSpy`); the confirm shows the box in figures
([the-ready-line-jumps-to-what-it-names](../../technical/frontend/restock_decision.md#the-ready-line-jumps-to-what-it-names),
[the-confirm-says-the-count](../../technical/frontend/restock_decision.md#the-confirm-says-the-count)).
Reviewed complete for this stage on 2026-11-06: every screen rule applied, desktop and phone checked; only the four
pending marks remain.

🔀 **2026-10-31: the selling list follows the screen rules** — uncommitted, for the owner's pass
([the-restock-list-follows-the-screen-rules](../../technical/frontend/restock_decision.md#the-restock-list-follows-the-screen-rules)).
`pages/restock-selling`: a title, the card strip, `FilterBar`, two-line cells, a block per restock on a phone,
`EmptyHint`, `GrowingPager`, a Mobile story. Then the owner's column order
([the-restock-list-leads-with-its-references](../../technical/frontend/restock_decision.md#the-restock-list-leads-with-its-references)):
Referensi first, the order and tracking numbers copyable and capped (`CopyText` `maxW`), no #id on the desktop row.
Then the statistics
([the-restock-statistics-count-transactions-under-the-tabs](../../technical/frontend/restock_decision.md#the-restock-statistics-count-transactions-under-the-tabs)):
under the tabs, shut until opened — **real since 2026-11-16** (#72): `RestockSellingStat` over the list's own filters
returns, per status and in total, the restock count, the pieces ordered
([jumlah-barang-counts-the-pieces-ordered](../../technical/frontend/restock_decision.md#jumlah-barang-counts-the-pieces-ordered)),
the distinct products, the goods value, the shipping, the courier's charge at the door — and the transaction value per
paying account. The selling list no longer reads `OwnerStockStat`. Then Ekspor and a courier filter
([the-restock-list-exports-and-filters-by-courier](../../technical/frontend/restock_decision.md#the-restock-list-exports-and-filters-by-courier)),
the courier filter built 2026-11-16 (`RestockRequestListFilter.shipment_id`, #68; the statistics read takes the same
filter); Ekspor built 2026-11-16 (#73): `RestockRequestExport`, a server stream on `san_export` over the list's own
predicate and tab (the raising side only, every page, the screen's twelve columns, exact money, WIB moments) ending in an
expiring link to a private `TABLE_EXPORT`; progress on the button (`useRestockExport`), its ⚠ mark and toast gone; HIDDEN
while the admin team monitors — it stores a file, so it is not a read (monitoring-keeps-what-only-reads); see
[rpc.md](../../services/inventory_service/rpc.md#restockrequestexport--the-selling-list-as-a-file-built-2026-11-16).
The cancel dialog warned that a cancellation will be checked
([a-restock-cancel-warns-it-will-be-checked](../../technical/frontend/restock_decision.md#a-restock-cancel-warns-it-will-be-checked)),
⚠ marked `missing` on the list and the selling detail, until 2026-12-09: a cancel is just a cancel (owner A, #345) — the
warning and both `cancelReview` marks are gone, the dialog asks only whether the money came back, and both pages'
pending lists are empty. The Statistik button ends the tab row on a desktop and is an
icon beside Filter on a phone
([the-statistics-button-ends-the-tab-row](../../technical/frontend/restock_decision.md#the-statistics-button-ends-the-tab-row)),
since a rule for every list, the seller's order list included
([a-statistics-button-ends-the-tab-row](../../technical/frontend/context_decision.md#a-statistics-button-ends-the-tab-row),
`components/chrome/StatsToggle`).
Screen decisions for the restock screens now go in
[docs/technical/frontend/restock_decision.md](../../technical/frontend/restock_decision.md). On the screen rules
(2026-11-06): the selling list and detail, the form, the warehouse list and detail, Terima, Cetak Label
([the-restock-labels-follow-the-screen-rules](../../technical/frontend/restock_decision.md#the-restock-labels-follow-the-screen-rules)).
Cetak Label is then set up in mm — paper, grid, padding, each text and its size, the run's limit and page; one paper a
printed page; defaults 35 × 15 mm, padding 2 mm; the settings auto-saved to the device's local storage (owner-confirmed),
only what differs from the defaults (key v3)
([the-label-is-set-up-in-mm](../../technical/frontend/restock_decision.md#the-label-is-set-up-in-mm),
[the-label-settings-are-remembered](../../technical/frontend/restock_decision.md#the-label-settings-are-remembered));
the sticker carries no price any more. The page is the settings held in view beside a Pratinjau card — white stickers
on a grey ground, three a row
([the-label-page-is-settings-and-a-preview](../../technical/frontend/restock_decision.md#the-label-page-is-settings-and-a-preview));
then one paper in Pratinjau and, under it, Yang Dicetak — each label once with its count to print, typed over; what
prints is exactly those counts
([the-print-list-is-each-label-and-its-count](../../technical/frontend/restock_decision.md#the-print-list-is-each-label-and-its-count));
Ctrl+P / ⌘P on the page is its own print, as Cetak
([ctrl-p-prints-the-labels](../../technical/frontend/restock_decision.md#ctrl-p-prints-the-labels)).
Cetak Label opens from Tiba too, beside Terima: the labels are built on the screen from the restock's own lines — one per
line, counted as ordered, no placement, the SKU alone in the QR, and `RestockRequestLabels` is not called (it answers
an accepted restock only)
([labels-print-from-arrived](../../technical/frontend/restock_decision.md#labels-print-from-arrived)).
Several restocks print in one run: a Restok card over the Pratinjau — a row jumps to its group in Yang Dicetak
([labels-a-restock-jumps-to-its-labels](../../technical/frontend/restock_decision.md#labels-a-restock-jumps-to-its-labels)) — (each restock, its label count, ✕; *Tambah Restok*,
a search select over `RestockRequestList` asked twice — ARRIVED and ACCEPTED — and merged), Yang Dicetak grouped by
restock. ONE address for one restock or several, `/inventories/restock/labels?ids=503,502`; every Cetak opens it and
the old `/inventories/restock/:id/labels` is a loader redirect to `?ids=:id`
([the-labels-have-one-address](../../technical/frontend/restock_decision.md#the-labels-have-one-address)). ⚠ Each restock is
read on its own — no read takes several ids — and the page marks it, a pending part of the new kind `interim`
([the-labels-mark-their-one-by-one-read](../../technical/frontend/restock_decision.md#the-labels-mark-their-one-by-one-read)). Each restock is read
with the shared `restockRequestQuery` / `restockLabelsQuery` options through `useQueries`
(`pages/restock-labels/labelSets.ts`)
([labels-print-several-restocks](../../technical/frontend/restock_decision.md#labels-print-several-restocks)). The
labels' action reads *Cetak* ([print-is-the-labels-action](../../technical/frontend/restock_decision.md#print-is-the-labels-action)),
and on the page *Cetak* is the one print button — *Unduh PDF* is gone, a PDF is saved from the print dialog
([cetak-is-the-one-print-button](../../technical/frontend/restock_decision.md#cetak-is-the-one-print-button)).
The warehouse list ticks restocks — a box per row, enabled when Cetak is one of its acts, a page box in the head — and
*Cetak N Restok* in the title's row opens Cetak Label with them; the ticks are ids, outlasting pages, tabs and filters
([the-list-prints-the-ticked-restocks](../../technical/frontend/restock_decision.md#the-list-prints-the-ticked-restocks);
`features/restock/labelsPath.ts` builds the address for both). Cetak Label's left column now fits the window as
Product Discover's filters do — one hook, `lib/useFitToWindow`, which `FilterPanel` moved onto
([the-label-settings-scroll-inside-their-card](../../technical/frontend/restock_decision.md#the-label-settings-scroll-inside-their-card),
[a-sticky-side-column-ends-above-the-windows-foot](../../technical/frontend/context_decision.md#a-sticky-side-column-ends-above-the-windows-foot)).
**There is no Struk** (2026-11-07): `pages/batch-receipt` (#219) was built without a decision and is not needed — the
page, its action, `useBatchReceipt` and its copy are gone; an accepted restock offers Cetak alone, and
`/inventories/restock/:id/receipt` is a loader redirect to the restock
([there-is-no-struk](../../technical/frontend/restock_decision.md#there-is-no-struk)). inventory_service's `BatchReceipt`
RPC is untouched and no longer read by any screen. With it the restock flow's screens are all on the screen rules.
Cetak Label's last three (2026-11-07): a typed count is keyed by the restock, product, batch and placement
([a-label-count-follows-its-label](../../technical/frontend/restock_decision.md#a-label-count-follows-its-label)); at
most 50 restocks a print, `LABELS_MAX_RESTOCKS` in `features/restock/labelsPath.ts`, on the page and the list's ticks
([at-most-fifty-restocks-a-print](../../technical/frontend/restock_decision.md#at-most-fifty-restocks-a-print)); the
stories' address probe is hidden (`LocationProbe hidden`,
[the-labels-address-probe-is-hidden](../../technical/frontend/restock_decision.md#the-labels-address-probe-is-hidden)).
What is left on restock is the ⚠ marks — each waits on a read or a write the screen cannot make yet.

✅ **2026-11-05: the paying account is checked server-side** — uncommitted
([a-restock-names-its-paying-account](../../business/inventory/restock_decision.md#a-restock-names-its-paying-account)).
`RestockRequestCreate`, and an ongoing `RestockRequestUpdate` that CHANGES the account, refuse one that is not the team's
ACTIVE OPERATIONAL account — FailedPrecondition naming it, the expense *Paid from* words. Inventory owns
`PayingAccounts` ([paying_accounts.go](../../../backend/services/inventory_service/inventory_v1/paying_accounts.go), the 8th
`NewService` dep; nil = unchecked, tests only); the composition root's `restock_accounts.go` answers it from
`FinancialAccountByIds`, sharing `teamAccount` with `expense_accounts.go`. Asked before the transaction / the lock; an
unchanged account is kept even if archived since (the supplier rule). Tests: `restock_request_test.go`
(`TestRestockRequestCreate_TakesAnyActiveAccount`,
`TestRestockRequestUpdate_TakesAnyChangedActiveAccount` — renamed 2026-12-04, #247: any active account pays), `cmd/app_development/restock_accounts_test.go`
(real seam + wired create), race `restock_request_account_race_test.go`, perf `restock_accounts_perf_test.go`
([Create](../../../audits/services/inventory_service/performances/RestockRequestCreate.md) /
[Update](../../../audits/services/inventory_service/performances/RestockRequestUpdate.md), ✅ ≈0.5 ms added). Stub
`restockStub.ts` refuses the same (`activeAccountRefusal` since #247); story `ARefusedPayingAccountIsSaid`. e2e seeds that raise
restocks (`found_requests`, `liability`, `opname_sessions`, `stock_count_cancel`, `orders` ×2) now mark their account
operational. Flow: [rpc.md](../../services/inventory_service/rpc.md#the-paying-account--one-of-the-teams-active-accounts).
⚠ For the owner: an UNCHANGED account is not re-checked on edit (else un-marking an account locks every restock that
named it) — say if an ongoing edit should re-check it too.

✅ **2026-11-04: the three money events have a listener** — uncommitted. `financial_account_service`'s
[restock_payment_listener.go](../../../backend/services/financial_account_service/financial_account_v1/restock_payment_listener.go)
posts *Created* (the amount out), *Updated* (the difference, or the whole payment moved between accounts) and *Cancelled*
(the refund when the money came back) as `restock` rows; subscriptions `financial-account-restock-{created,updated,cancelled}`
in `san pubsub ensure`. Flow: [rpc.md](../../services/financial_account_service/rpc.md#the-restock-payment-listener). The
"Nothing LISTENS" note below is history. The restock screens' `costEvent` marks are the frontend pass's to remove.

✅ **2026-10-17: the accept is on the ledgers, the tables carry the owner's names, the money is `double`** — uncommitted,
for the owner's review ([ledgers.md](ledgers.md), stages 2a, 2c, 2b).

| | |
| --- | --- |
| the accept | one `restock` transaction (`PostRestock`): a batch per line with good units at the landed price, the good units on the racks named; `restocks.transaction_id` set. No old `stock_*` write is left |
| `00030` | `restock_requests` → `restocks` (`team_id`, `invoice_ref_id`, `shipment_cost`; `shipping_code` dropped; `subtotal` and `total` stored) · `restock_request_items` → `restock_items` (`count`, `total`, `price_unit` stored as total ÷ count, `received_count` = the box, broken included) · `restock_damaged_units` → `restock_problem_items`, keyed by restock + product (composite FK to its line, one row per kind, the line's store copied) · `restock_logs` keyed by `restock_id`, its `at` folded into `created_at` |
| money | `DOUBLE PRECISION` in the tables, `double` in `restock_request.proto` and the four restock events; the landed price is no longer floored at each step, so the screens round it once for display (Coffee's 34.215,69 shows Rp 34.216, where it showed 34.215) |
| models | one per file: `restock.go`, `restock_item.go`, `restock_problem_item.go`, `restock_log.go` (`Restock`, `RestockItem`, `RestockProblemItem`); the problems hang off the restock, not the line |
| tests | the restock suites rewritten onto the new names; `restock_request_totals_test.go` pins the stored totals over create, an ongoing edit and an arrived edit, and the problem rows' keys |
| e2e | `restock.spec` (6), `liability.spec` (6), `opname.spec` (4) and `orders.spec` (19, 2 deliberately skipped) green: every seed names a paying account, uses `count`/`total` and `RestockRequestAccept` onto a real rack; the detail tests assert the decided screen (broken and missing with their notes, the courier's charge outside the total) |
| left | the count lock on the accept's rack picker (below). The accept is audited and fixed — 17 statements whatever the lines ([RestockRequestAccept](../../../audits/services/inventory_service/performances/RestockRequestAccept.md)) |

🔨 **2026-10-15: building.** Stage 1 (`0f5ea6f`: migration 00024, every handler on the decided tables) and stage 2
(`1b9548b`: Arrive, MarkLost) committed. Stage 3 done: `SupplierChannelByIds`, a line's store checked against its
supplier, and *Restock Created / Updated / Cancelled* published after commit. ⚠ Nothing LISTENS to those three yet:
financial_account_service's subscription is its own to add. Next: the accept on the ledgers, then stage 4 (pending
marks, e2e, audits).
🔄 **2026-10-16:** the owner's restock create now upserts `warehouse_products` before its transaction, and inventory
context.md defines the table with a team column. The build links inside the transaction (create **and** update); the team
column is ✅ **built 2026-11-15** as `owner_team_id` (inventory 00047), written under the restock's team by both
([the-warehouse-link-names-its-owner-team](../../business/inventory/context_decision.md#the-warehouse-link-names-its-owner-team)).
✅ **The accept is unblocked (2026-10-15):** the five ledger rules it needed are decided —
[the-caller-opens-the-transaction](../../technical/ledger/mutation_and_ledger_decision.md#the-caller-opens-the-transaction),
[ledger-logs-are-append-only](../../technical/ledger/mutation_and_ledger_decision.md#ledger-logs-are-append-only),
[both-ledgers-count-the-same-units](../../business/inventory/context_decision.md#both-ledgers-count-the-same-units),
[a-batch-keeps-its-supplier](../../business/inventory/context_decision.md#a-batch-keeps-its-supplier),
[money-is-double-in-the-api-too](../../technical/stock/design_decision.md#money-is-double-in-the-api-too) (restock's money
turns `double` on the wire and in its tables in the same commit as the accept moves onto the ledgers).

✅ **2026-10-15: design_accept passed** ([the-restock-prototype-is-accepted](../../business/inventory/restock_decision.md#the-restock-prototype-is-accepted)).
**Next step: build.** The accept waits for the ledgers (no switch-over is staged — nothing is in production:
[no-switch-over-the-ledgers-replace-todays-tables](../../technical/stock/design_decision.md#no-switch-over-the-ledgers-replace-todays-tables)). The parts that write no stock are built
now ([restocks-non-stock-parts-come-before-the-switch-over](../../business/inventory/restock_decision.md#restocks-non-stock-parts-come-before-the-switch-over)). The e2e ids (step 6 below) are fixed now, so the specs can be updated with the backend step.

🔄 **2026-10-14:** one decision reversed. The courier's debt is no longer written inside the accept: balance posts it from
*Restock Accepted* ([balance-posts-the-couriers-debt-from-the-event](../../business/inventory/restock_decision.md#balance-posts-the-couriers-debt-from-the-event)).
Step 5 below changed with it. The backend also waits on
the ledgers' open questions ([biggest_question #1](../../biggest_question.md)). restock.md lags six decided fields
([restock-md-lags-the-decided-tables](../../business/inventory/restock_clarify.md#restock-md-lags-the-decided-tables)).
✅ **No question is open.** Q22 and Q23, which moved in when the owner deleted context.md's receiving flow, are both
decided ([all-qty-is-every-unit-ordered](../../business/inventory/restock_decision.md#all-qty-is-every-unit-ordered),
[a-box-nobody-raised-comes-in-by-the-teams-restock](../../business/inventory/restock_decision.md#a-box-nobody-raised-comes-in-by-the-teams-restock)).
✅ *(2026-10-15)* **The prototype now prices as decided** — [unit-price-is-line-price-plus-costs-per-unit](../../business/inventory/restock_decision.md#unit-price-is-line-price-plus-costs-per-unit)
and [all-qty-is-every-unit-ordered](../../business/inventory/restock_decision.md#all-qty-is-every-unit-ordered):

| | the accept handler, still | decided |
| --- | --- | --- |
| the goods half | line total ÷ good units | the line's `price_unit`, total ÷ ordered count |
| the cost half | (shipping + courier's charge) ÷ every good unit | ÷ every unit ordered, across the restock |
| a broken or missing row's price | the goods share, `line total × n ÷ line count` | the landed unit price, the same as the batch's |

`features/restock/counting.ts` (`unitGoods`, `unitHpp`), the accept page's problem values and the stub's problem prices
follow the right column, pinned by the `ProblemUnitsCarryTheLandedPrice` story. The handler keeps the left column until
the backend step rebuilds the accept on the ledgers; until then it counts the door's problems twice.
⚠ **The accept must wait for the ledgers** ([the-decided-ledgers-come-before-the-restock-accept](../../business/inventory/restock_decision.md#the-decided-ledgers-come-before-the-restock-accept)),
like the transfer, opname and placement. ⚠ **The accept prototype ignores opname's rack lock**: put-away onto a rack
being counted must be refused ([a-lock-stops-sales-and-cancels-too](../../business/inventory/opname_decision.md#a-lock-stops-sales-and-cancels-too)).
RackSelect in the accept offers every rack today. **Planned:** `RackListRequest.product_id`, and on each row
a `counting` flag for that product (the same meaning as `RackStock`'s `counting`, false until opname is built); RackSelect
takes a `productId` and shows those racks disabled, *being counted*. Deferred on 2026-10-15 only because another session
had uncommitted protos and `gen/` in this checkout, and `buf generate` rewrites all of `gen/`.

**As of 2026-10-09, the restock is DECIDED and PROTOTYPED. It is not built.** All 45 decisions are in
[restock_decision.md](../../business/inventory/restock_decision.md), and no question is open. The last one,
[a-line-added-after-arrival-names-its-supplier](../../business/inventory/restock_decision.md#a-line-added-after-arrival-names-its-supplier),
lets a line added while `arrived` name its supplier and store. The form and its story already do this, and the backend
step must allow it in Update's arrived window. The screens run in Storybook against a stub that plays the decided
rules. The contract was changed in place
([the-restock-contract-changes-in-place](../../business/inventory/restock_decision.md#the-restock-contract-changes-in-place)),
and the backend was carried along only far enough to compile and stay green. **Next step: the owner's design_accept on
the Storybook screens, then the backend step.**

## Lifecycle as decided

```mermaid
stateDiagram-v2
  [*] --> ongoing: selling team raises
  ongoing --> arrived: warehouse signs for the box
  ongoing --> accepted: warehouse counts in
  arrived --> accepted: warehouse counts in
  ongoing --> cancelled: selling team, money returned
  ongoing --> lost: selling team gives up
  lost --> arrived: a late box is signed for
```

## What exists

| | |
| --- | --- |
| contract | `proto/warehouse/inventory/v1/restock_request.proto`, rewritten in place: statuses ONGOING=1 · ACCEPTED=2 · CANCELLED=3 · ARRIVED=4 · LOST=5 · problems BROKEN/MISSING with a system price · a line carries count, total, `price_unit`, `received_count`, `supplier_id`, `supplier_channel_id`, `note` · `RestockLog` replaces the events · new RPCs `RestockRequestArrive`, `RestockRequestAccept` (was Fulfill), `RestockRequestMarkLost` · Cancel carries `money_returned` · `events/v1`: `RestockAccepted` gains `accepted_at_unix` and per line `missing_count` (was lost), `supplier_id`, `supplier_channel_id`, plus new events `RestockCreated`/`Cancelled`/`Updated` (401–403) · `supplier/v1`: `SupplierChannel.deleted`, `SupplierChannelByIds` |
| backend: stored (00024, `0f5ea6f`) | every contract field has a column; statuses `ongoing`/`arrived`/`accepted`/`lost`/`cancelled`; problems `broken`/`missing` with a stored landed price; `restock_logs` is the trail; the courier's one charge + note on the restock; each line's supplier, store and note; a product once per restock (unique index). The mapper has no stopgaps left |
| backend: Arrive, MarkLost (stage 2) | implemented with a test per rule — `restock_request_arrive_test.go` (6), `restock_request_mark_lost_test.go` (5) |
| backend: stage 3 | `supplier_v1/supplier_channel_by_ids.go` (+ test) · the `SupplierChecker` port asks `Stores` (`restock_line_stores.go`, `restock_request_store_test.go`) — the composition root's `SupplierClients` carries both supplier_service clients, so `wire.go` is unchanged · `restock_money_events.go` (+ test) publishes the three money events; Create, Update (only when money moved) and Cancel call it |
| backend: ported | accept (git-mv'd from fulfill), create, update, cancel, labels, the accepted event, stock cost, owner stock, product stock summary, inbound stat (`status IN restockInboundStatuses`, which is ongoing + arrived), and supplier's `analytic_fold.go` (`GetMissingCount`) |
| frontend: features | `features/restock/`: `summary.ts`, `lines.ts`, `counting.ts`, `statusTabs.ts`, `dateFields.ts`, `problemType.ts`, `queries.ts` (+ Accept/Arrive/MarkLost hooks), `LineSupplier`, `RestockItemsCell`, `SellingRestockActions`, `WarehouseRestockActions`, `RestockTimeline` (each with a story), `storyRestock.ts` (stories only) · `features/suppliers/queries.ts`: `useSupplierChannelsByIds` |
| frontend: components | `badges/RestockStatusBadge` (5 statuses) · new `badges/DeletedBadge` · new `pickers/SupplierChannelPicker` (the Connect Supplier Channel popup, all suppliers) · `pickers/RackSelect` `allowUnplaced` (default true; the accept passes false, per [there-is-no-unplaced-pile](../../business/inventory/restock_decision.md#there-is-no-unplaced-pile)) · `feedback/ConfirmDialog`: optional body, `confirmDisabled`, `dismissLabel` · `pickers/DamageTypeSelect` **removed** |
| frontend: pages | restock-form, restock-accept, restock-selling, restock-selling-detail, restock-warehouse, restock-warehouse-detail, restock-labels (each with an `index.stories.tsx`; all but labels have a `pending.ts`) · warehouse-product type fixes |
| Storybook | `.storybook/restockFixtures.ts` (restocks 501–507, one per state) · `.storybook/restockStub.ts` plays the decided rules (`resetRestockStub` runs in preview's `beforeEach`, `restockWire(id)`) · `supplierStub.ts` + `supplierChannelByIds` |
| backend: resolutions (backlog #101 P1, 2026-11-20) | `RestockResolutionCreate` (refund / return / reshipping), `RestockRequestSettle` (*Tandai Selesai*), the inbound SUPPLIER_RESHIPPING parcel (`CustomShipmentResiSet` / `PricesSet` / `MarkLost` / `Arrive` / `Receive`), migration `00060` (`restock_resolutions`, `restock_custom_shipments`, the settled mark), events 413 `RestockRefunded` → financial_account, 414 `CustomShipmentReceived` → liability; Detail `resolutions[]`, list `resolution_count` + filter `settled` — [rpc.md](../../services/inventory_service/rpc.md#restock-resolutions-and-the-inbound-parcel-backlog-101-p1--backend-built-2026-11-20). The screens: phase 2, the row below |
| frontend: resolutions (backlog #101 P2, 2026-11-20) | live on the phase-1 API, the prototype's gate gone — `features/restockResolution/` (`resolutions.ts` types + wire mapping, `queries.ts`, `ResolutionSection`, `InboundActions`, `InboundRows`, `ListMarks`, `SettlementStep`); the Resolusi section on the selling detail (settled ones keep *Catat Resolusi*), Retur via Paket Baru's `resolution`, Kirim Ulang page `/inventories/restock/:requestId/reshipping`, the inbound parcel page `/inventories/custom-shipments/in/:parcelId`, the inbound rows on Restok Masuk (`direction` INBOUND) and Kirim Paket (both ways, kind SUPPLIER_RESHIPPING), the Hilang tab LOST + UNSETTLED (list + export); the Hilang card unchanged. Storybook `.storybook/restockResolutionScenario.ts` in restockStub / customShipmentStub; 7 story files — [restock_decision.md](../../technical/frontend/restock_decision.md#the-restock-resolutions-prototype-is-accepted) |
| backend: Riwayat (backlog #101 P2, 2026-11-20) | real trail rows for a resolution, a settle and a reopen (`inventory_v1/restock_settlement_log.go`), in the same transactions; `RestockLog.kind` + 4 change fields; migration `00061_restock_log_settlement_rows`; `restock_settlement_log_test.go` |
| docs | `docs/services/inventory_service/rpc.md` restock section (lifecycle, the accept transaction, the rules, the event) · liability, selling and supplier `rpc.md`: Fulfill renamed to Accept |
| tests | Go: every package green from the root, 0 skips · stories: **1171** green · mermaid: 1006 parse |

## Pending marks

✅ *(2026-11-18)* A restock's broken units are just broken (backlog #77): the accept page's `brokenRack` (`dropped`) and
the warehouse detail's (`sample`) are gone with the rack they marked; both pages' `pending.ts` are deleted.

✅ *(2026-11-18)* The courier's charge noted at Tandai Tiba is kept (backlog #76): its `dropped` marks on the warehouse
list and detail and the accept page's `codFromArrival` (`missing`) are gone.

⚠ *(2026-11-05)* **Ten are back** — the accept page's slip photo and broken rack are `dropped` too. The warehouse list's COD
card is a `sample`; the broken photo on both detail pages is a
`sample` ([the-detail-pages-show-the-broken-photo](../../technical/frontend/restock_decision.md#the-detail-pages-show-the-broken-photo)); the accept page's broken photo is `dropped`
([a-broken-product-carries-a-photo](../../technical/frontend/restock_decision.md#a-broken-product-carries-a-photo)); the courier's charge noted at Tandai Tiba is
`dropped` on the warehouse list and its detail ([the-cod-can-be-noted-when-the-box-arrives](../../technical/frontend/restock_decision.md#the-cod-can-be-noted-when-the-box-arrives)); and the form's two reference checks are
`derived` — screen-only, this team's restocks only ([a-reference-in-use-stops-the-restock-form](../../technical/frontend/restock_decision.md#a-reference-in-use-stops-the-restock-form)).
The COD card:
([the-warehouse-sees-the-cod-it-paid](../../technical/frontend/restock_decision.md#the-warehouse-sees-the-cod-it-paid)).
A `thoni` feature not yet taken is deliberately NOT marked
([thonis-restock-is-weighed-one-feature-at-a-time](../../technical/frontend/restock_decision.md#thonis-restock-is-weighed-one-feature-at-a-time)).

✅ *(2026-10-15)* **Removed from all six restock pages**, with their `pending.ts` files, the action components' `pending`
prop and the `restock.*.pending` translations: every one of the 28 marks named something stages 1–3 now store or do.
Checked against the real dev API (screens shot, `[data-testid^=not-implemented]` counted at 0).
`OnlyTheReferenceChecksAreMarked` (was `NothingIsMarkedNotImplemented`) on the request form fails the day a third mark
comes back. 🔄 2026-12-09 (#344): the form's last mark is gone — `NothingIsMarkedAnyMore` fails the day one comes back.

## The label photo opens (#18, 2026-11-04)

`restocks.receipt_file` is the DOCUMENT ID the form's ReceiptUpload stores (a photo of the label,
[the-receipt-is-the-tracking-number](../../business/inventory/restock_decision.md#the-receipt-is-the-tracking-number)), but both
detail pages rendered it as a link's `href`, so the link went nowhere. Now one shared `features/restock/ReceiptPhoto.tsx`:

| reader | shows |
| --- | --- |
| the selling team (the document's owner), `restock-selling-detail` InfoPanel | **Open Label Photo** — mints a signed URL on click with `documentClient.getDownloadUrl` (the PaymentProof / transfer LabelPhoto shape), never on render |
| the warehouse, `restock-warehouse-detail` | **Open Label Photo** — mints the link on click through inventory's `RestockReceiptPhoto` (below) |
| nothing attached | *No photo of the label* |

✅ **Built 2026-11-04 — the warehouse opens it**
([the-restocks-warehouse-opens-its-label-photo](../../business/inventory/restock_decision.md#the-restocks-warehouse-opens-its-label-photo)).
`RestockRequestService.RestockReceiptPhoto(team_id, request_id)` — Warehouse Owner/Admin/Staff + Root/Administrator,
`NO_SIDE_EFFECTS` — checks `restocks.warehouse_id = team_id` (else NotFound, as an unknown id), refuses a restock with no
photo as FailedPrecondition *this restock has no label photo*, then asks inventory's `ReceiptPhotoLinker` →
`cmd/app_development/restock_photo_linker.go` → `document_v1.LabelURL` (the OrderLabels seam, unchanged: an active
`order_receipt` of the owner inventory names — the restock's selling team). No share; GetDownloadUrl as the warehouse
stays NotFound. `ReceiptPhoto` takes `requestId` + `opensAs: "owner" | "warehouse"` (the `canOpen` prop and the
`restock.detail.receiptPhotoSellerOnly` key are gone); the seller's path is unchanged.
Tests: `inventory_v1/restock_receipt_photo_test.go` (own warehouse gets the link, another / unknown / the selling team as
scope NotFound without asking the seam, no photo and a file the seam refuses both FailedPrecondition, a seam failure is
the error, unwired is Unimplemented, policy + NO_SIDE_EFFECTS pinned); `cmd/app_development/restock_photo_linker_test.go`
(real upload + wiring: the warehouse's link, another warehouse NotFound, GetDownloadUrl NotFound, a payment proof or
another team's receipt refused); perf probe `restock_receipt_photo_perf_test.go` (1 PK lookup, ≈0.5 ms over 50 000
restocks). Stories: `Features/Restock/ReceiptPhoto` (`TheWarehouseOpensTheLabelPhoto`, `AnotherWarehouseIsRefused`,
`TheSellerOpensItsOwnUpload`, `NoPhoto`), warehouse page `TheWarehouseOpensTheLabelPhoto` (replaces
`TheLabelPhotoIsTheSellersToOpen`), selling page `TheLabelPhotoOpensASignedLink`, `NoLabelPhoto`. e2e
*Restock detail: the label photo opens through a signed link (#18)* (seller) and *Restock detail: the warehouse's staff
opens the seller's label photo* (a WAREHOUSE_STAFF user, real server). The fixture's 503 carries a document id.

## Backend analysis — the parts that write no stock (2026-10-15)

Scope: [restocks-non-stock-parts-come-before-the-switch-over](../../business/inventory/restock_decision.md#restocks-non-stock-parts-come-before-the-switch-over).
🔄 Nothing is in production, so there is no data to protect. Restock's tables take the owner's names (`restocks`,
`restock_items`, `restock_problem_items`, and the columns in restock.md) **in the commit that moves the accept onto the
ledgers**: 13 of the 36 files that read them are stock readers that commit rewrites anyway (75 raw SQL references, 116
field references). 00024 adds the decided columns under today's names.

**Migration 00024**, on today's tables. Dev data checked 2026-10-15: 14 restocks, no duplicate products, no problem rows,
one courier-charge line with no note.

| change | data | |
| --- | --- | --- |
| status `pending` → `ongoing`, `fulfilled` → `accepted`; new `arrived`, `lost` | rewritten in place | |
| problem `lost` → `missing`; drop the note's `CHECK (reason <> '')` | rewritten in place | |
| `restock_requests` + `receipt_file`, `shipment_id`, `finance_account_id`, `transaction_id`, `warehouse_additional_cost` + `_note`, `arrived_by_user_id`/`arrived_at`, `lost_by_user_id`/`lost_at` | new, defaulted | `order_ref` keeps holding the invoice reference until the rename |
| `restock_request_items` + `supplier_id`, `supplier_channel_id`, `note`; `UNIQUE (restock_request_id, product_id)` | each line takes its restock's `supplier_id` | the migration stops, naming the restocks, if a product appears twice |
| `restock_cost_lines` → the two charge columns | summed, notes joined | ⚠ **then dropped** |
| `restock_request_events` → 🆕 `restock_logs` (from, to, actor, description, at) | every event copied as a log row | ⚠ **then dropped** |
| `restock_requests.supplier_id` | copied onto each line | ⚠ **then dropped** — the supplier figures read the lines' |

**Then, in four commits:**

```mermaid
flowchart LR
  S1["1 - migration 00024, models, mapper without stopgaps, every handler adapted, tests green"] --> S2["2 - Arrive, MarkLost, the duplicate guard, the arrived-window edits, the trail"]
  S2 --> S3["3 - Created, Updated, Cancelled events and their topics, SupplierChannelByIds"]
  S3 --> S4["4 - pending marks removed, e2e updated, audits, docs"]
```

⚠ **Shared files.** `tools/san/pubsub.go`, `proto/warehouse/events/v1/event.proto`, `backend/cmd/app_development/wire.go`
and `docs/database-schema.md` carry another session's uncommitted edits. Steps 1 and 3 touch them, so those commits
stage hunk by hunk.

## The backend step: what it has to do

1. **Migrations** (inventory_service owns them; `docs/database-schema.md` in the same commit): rename the stored
   statuses (`pending` → `ongoing`, `fulfilled` → `accepted`) and the stored problem `lost` → `missing`, and drop the
   problem note's `CHECK`. Add columns for everything listed as dropped: line supplier/channel/note/count/total,
   restock receipt_file, shipment_id, invoice_ref_id, finance_account_id, the courier's charge and its note,
   arrived/lost actors and times, and the `restock_logs` trail. Then delete the bridges in the mapper.
2. **Arrive and MarkLost** for real. Implement `SupplierChannelByIds`.
3. ⚠ **Batch stopgap.** `restock_request_accept.go:243-244` sets `ArrivedQty = received + missing` and
   `DamagedQty = broken + missing` so the batch reads stay right. That contradicts
   [one-batch-per-line](../../business/inventory/restock_decision.md#one-batch-per-line); replace it when the batch
   is reworked.
4. ⚠ **No duplicate-product guard.**
   [a-product-appears-once-per-restock](../../business/inventory/restock_decision.md#a-product-appears-once-per-restock)
   is enforced by the form only. Create and update accept the same product twice.
5. **Events.** Publish `RestockCreated`/`Cancelled`/`Updated`, and add their topics to `pubsub ensure`. 🔄 **The
   courier's debt moves out of the accept**
   ([balance-posts-the-couriers-debt-from-the-event](../../business/inventory/restock_decision.md#balance-posts-the-couriers-debt-from-the-event)):
   add the charge and its note to `RestockAccepted` (`events/v1`), give `liability_service` a `restock-accepted`
   subscriber that posts the `incidental_fee` once per restock, and delete the `PostRestockOutlay` call
   (`restock_request_accept.go`, and its port and test) together with its code comment. The accept's own transaction
   keeps the charge and its note on the restock.
6. **Stale e2e.** Update `e2e/inventory/restock.spec.ts` and `e2e/inventory/orders.spec.ts` for the reworked screens. Ids that no longer
   exist: `accept-cod-fee`, `accept-cost-note-0`, `restock-detail-edit`, `restock-detail-short`,
   `restock-detail-cost-incidental`, `restock-detail-labels`, `restock-timeline-created-by`,
   `restock-detail-lost-<id>`. They were left alone on purpose, because the prototype's ids may still move at
   design_accept. **They fail as they stand.**
7. Audit every new or changed write RPC (`audit-rpc-performance`, `audit-sql`). The accept locks the restock row
   first ([accept-locks-the-restock](../../business/inventory/restock_decision.md#accept-locks-the-restock)).

## Elsewhere

- The `thoni` branch's restock design is a reference the owner weighs one feature at a time; this branch does not
  follow it ([thonis-restock-is-weighed-one-feature-at-a-time](../../technical/frontend/restock_decision.md#thonis-restock-is-weighed-one-feature-at-a-time)).
- warehouse-product's **Incoming** reads ongoing restocks only (comment at `pages/warehouse-product/index.tsx:99`).
  An arrived box is incoming too, but the activity read takes one status.
- The receipt photo's upload type is not designed. It stays a `dropped` mark.
- Fixture: team 12 has only product 74, so a story that needs two of one team's products adds its own.
- `qrcode.react` sometimes misses Vite's optimizeDeps on the first labels story run. A re-run passes.
- The other inventory clarifies (context, order, opname, transaction) are still open; see
  [biggest_question.md](../../biggest_question.md).
