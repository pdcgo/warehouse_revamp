# Decisions — the restock screens

The owner's decisions about how the **restock screens** look and behave — first the selling team's list
(`/inventories/restock`, `pages/restock-selling`), then its detail and its form. **Append-only** (RULE 12): a reversed
decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). What a restock *is* — its statuses,
its money, who may do what — stays in [inventory/restock_decision.md](../../business/inventory/restock_decision.md).

| decision | what it decided |
| --- | --- |
| [the-restock-list-follows-the-screen-rules](#the-restock-list-follows-the-screen-rules) | the selling team's restock list takes every rule in `context_decision.md` before the owner's own pass — a title, the card strip, `FilterBar`, two-line cells, a block per restock on a phone, `EmptyHint`, `GrowingPager`. Its column order and its *Restok* column are REPLACED by [the-restock-list-leads-with-its-references](#the-restock-list-leads-with-its-references); its two in-flight cards by [the-restock-statistics-count-transactions-under-the-tabs](#the-restock-statistics-count-transactions-under-the-tabs) |
| [the-restock-list-leads-with-its-references](#the-restock-list-leads-with-its-references) | the columns run Referensi · Pemasok · Gudang · Produk · Total · Pengiriman · Status · Dibuat · Diterima · Aksi; the order number and the tracking number are copyable, cut at a width with a tooltip saying them whole — 🔄 2026-12-24: the columns are now [the-restock-lists-columns](#the-restock-lists-columns) |
| [the-restock-lists-columns](#the-restock-lists-columns) | both restock lists read who, then the parcel, then its order id, then the goods: Gudang (or Dari) · Pengiriman · Order ID · Produk · … — the courier over its resi, the order id its own column, no store name under the supplier |
| [rincian-stands-beside-the-sum](#rincian-stands-beside-the-sum) | on the statistics' *Nilai transaksi* card *Rincian ›* stands beside *barang + ongkir*, not at the end of the card's name |
| [the-restock-statistics-count-transactions-under-the-tabs](#the-restock-statistics-count-transactions-under-the-tabs) | the statistics sit under the status tabs, shut until opened — Semua Status: the total and a card per status, led by the transaction count; a status: Transaksi · Jumlah barang · Jumlah SKU · Nilai barang · Ongkir COD · Nilai transaksi, its Rincian › per paying account. Sample figures, marked. Its own row for the Statistik button is REPLACED by [the-statistics-button-ends-the-tab-row](#the-statistics-button-ends-the-tab-row) — 🔄 2027-01-02: *Rincian ›* stands beside *barang + ongkir*, [rincian-stands-beside-the-sum](#rincian-stands-beside-the-sum); a status tab's figures copy, [a-status-tabs-figures-copy-as-bare-numbers](context_decision.md#a-status-tabs-figures-copy-as-bare-numbers) |
| [the-statistics-button-ends-the-tab-row](#the-statistics-button-ends-the-tab-row) | the Statistik button sits at the right end of the tab row on a desktop, and is an icon beside Filter on a phone — no row of its own. A rule for every list since: [a-statistics-button-ends-the-tab-row](context_decision.md#a-statistics-button-ends-the-tab-row) |
| [the-restock-list-exports-and-filters-by-courier](#the-restock-list-exports-and-filters-by-courier) | **Ekspor** beside *Restok Baru* and a **courier** filter after the warehouse — both on screen and marked `dropped`: the contract has neither yet |
| [a-restock-cancel-warns-it-will-be-checked](#a-restock-cancel-warns-it-will-be-checked) | the cancel dialog says, in a warning, that a cancellation is checked — on the list's ⋯ and on the detail's header alike · 🔄 2026-12-21: it warns that a cancel cannot be undone — [a-restock-cancel-warns-it-cannot-be-undone](#a-restock-cancel-warns-it-cannot-be-undone) |
| [a-phone-restock-is-four-lines](#a-phone-restock-is-four-lines) | on a phone a restock is four lines with room around them — the reference and the value lead, bold; the tracking number and the pieces; the supplier and the warehouse; the status and when — the store, the SKUs and the accepted date are the detail page's · 🔄 2026-12-21: the warehouse's card — [a-phone-selling-restock-card-mirrors-the-warehouses](#a-phone-selling-restock-card-mirrors-the-warehouses) |
| [the-restock-detail-follows-the-screen-rules](#the-restock-detail-follows-the-screen-rules) | the selling detail takes every rule in `context_decision.md` before the owner's own pass — a phone header that stays, its actions as icons; product lines as blocks on a phone; rows that light up; two-line cells; copyable references; a Mobile story. Its tabs and its own phone header are REPLACED by [the-restock-detail-is-the-product-pages-shape](#the-restock-detail-is-the-product-pages-shape) |
| [the-restock-detail-is-the-product-pages-shape](#the-restock-detail-is-the-product-pages-shape) | the selling detail is ONE page of sections with the navigation on its left, as the product page — no tabs; its title is the order id with the tracking number under it, back is an icon, the restock's own number is not shown |
| [the-store-reference-is-the-order-id](#the-store-reference-is-the-order-id) | the store's reference on a restock is called **Order ID**, never *Faktur* — on the list, its phone block, the detail and the search |
| [the-title-is-the-reference-alone](#the-title-is-the-reference-alone) | the detail's title is the order id's VALUE alone, no label; the tracking number labelled under it; with no order id the tracking number leads alone · 🔄 2026-12-21: the number is the title — [a-restocks-title-is-its-number](#a-restocks-title-is-its-number) |
| [payment-is-a-receipt-on-the-right](#payment-is-a-receipt-on-the-right) | Pembayaran is a small receipt — the account, then each line's figure held right, the total last — in a right column with Ongkir COD under it on a wide screen |
| [the-timeline-is-not-a-card-in-a-card](#the-timeline-is-not-a-card-in-a-card) | inside its section the timeline draws no card of its own |
| [the-notes-are-one-per-writer](#the-notes-are-one-per-writer) | the Catatan section holds one note per writer — the selling team's, with who and when, and the warehouse's (not stored yet, marked); the system's voice is the Riwayat, whose edit rows should say what changed (marked) |
| [the-list-opens-the-notes-in-a-dialog](#the-list-opens-the-notes-in-a-dialog) | every list row's ⋯ ends with **Catatan**, opening a dialog of both notes; the selling team's is edited there while the restock is on its way. Its open textarea is REPLACED by [the-note-is-edited-from-a-button](#the-note-is-edited-from-a-button) |
| [the-note-is-edited-from-a-button](#the-note-is-edited-from-a-button) | in the notes dialog the note is read first; **✎ Ubah** opens the edit in the dialog — never closing it — and a click outside does not throw the typing away |
| [the-product-lines-open-in-a-dialog](#the-product-lines-open-in-a-dialog) | a row's *SKU +N lainnya* opens the products in a **dialog** (`ProductLinesDialog`), a block per line on a phone — it was a popover |
| [the-open-points-are-settled](#the-open-points-are-settled) | the readings the owner had not answered, answered: the payments' Rincian stays, the four-line block stays restock's for now, the range opens on every date, the cancel warning is the restock's alone |
| [the-count-is-one-adjustment-column](#the-count-is-one-adjustment-column) | the products table's Datang · Baik · Rusak · Kurang are one column, **Penyesuaian** — *Sesuai*, or the good units with a badge per problem — its figures opening in a dialog |
| [the-note-is-edited-in-any-status](#the-note-is-edited-in-any-status) | Ubah is on the selling note in every status; past the restock's way the server does not keep it yet — the save says so, marked `dropped` |
| [the-timeline-names-its-people-small](#the-timeline-names-its-people-small) | a timeline step's person is a small avatar and the name alone (`UserItem` `size="xs"`); the products' total line reads *Stok aman untuk diterima gudang* |
| [the-timeline-is-centred-and-lines-up](#the-timeline-is-centred-and-lines-up) | a timeline step's icon sits at the middle of its step, its person column is one width on every step, and the line runs icon to icon · 🔄 2026-12-16: no person column — each step is headed by its date and the person ([a-timeline-step-is-headed-by-its-date-and-person](context_decision.md#a-timeline-step-is-headed-by-its-date-and-person)) |
| [a-phone-edits-the-note-in-a-sheet](#a-phone-edits-the-note-in-a-sheet) | on a phone the restock page's Ubah opens a bottom sheet; the list's dialog edits in place; Tutup hides while a note is typed |
| [the-label-photo-is-foto-resi](#the-label-photo-is-foto-resi) | `receipt_file` reads *Foto resi* in Indonesian, on every screen that shows it — the word people use for the printed label |
| [the-form-is-a-restock-not-a-request](#the-form-is-a-restock-not-a-request) | the form page is `restock-form` / `RestockFormPage`, its story *RestockForm*, and it is titled *Restok Baru* / *Ubah Restok* |
| [the-restock-form-follows-the-screen-rules](#the-restock-form-follows-the-screen-rules) | the form (create and edit) on the every-screen rules — Order ID, an example and a count in every typed field, Buat ＋ / Simpan 💾, lines as rows, an empty hint with the picker, Default and Mobile stories |
| [the-restock-form-is-three-columns](#the-restock-form-is-three-columns) | the form fills the canvas — three columns from `2xl` (the lines · the payment, the warehouse over the note · the money), the money column sticky; the product picker pages with `GrowingPager` |
| [one-supplier-for-all-in-two-steps](#one-supplier-for-all-in-two-steps) | a supplier for all products, not on screen until asked — **Samakan Supplier**, then a pick; every line follows it, a line may pick its own and come back with **Ikut Semua**; screen state only |
| [the-supplier-leads-the-produk-card](#the-supplier-leads-the-produk-card) | the supplier for all products is its own box at the TOP of the card — now **Produk dan Supplier** — on screen from the start with **Pilih Supplier**; it REPLACES the *not from the start* of [one-supplier-for-all-in-two-steps](#one-supplier-for-all-in-two-steps) |
| [the-card-is-supplier-then-produk](#the-card-is-supplier-then-produk) | the card is two titled parts — **Supplier** (a line that stays: optional, for all or per product; the choice in a field-like box), a rule, then **Produk** with Pilih Produk in its title; the supplier popup keeps its height |
| [the-note-sits-over-buat-restok](#the-note-sits-over-buat-restok) | the warehouse over the payment; the restock note in the money column, between the summary and **Buat Restok**; the column capped at the window; the supplier box one height, picked or not |
| [what-is-missing-is-one-line-over-buat](#what-is-missing-is-one-line-over-buat) | what still stands between the form and Buat Restok is ONE short line over the button — *Belum diisi: gudang · rekening · produk* — not a list under it |
| [the-checks-run-products-warehouse-account-resi](#the-checks-run-products-warehouse-account-resi) | the form checks the products (some, each with a **supplier**, real counts) → the warehouse → the paying account → the **resi**; the supplier and the resi become required on this form |
| [the-count-and-total-are-required](#the-count-and-total-are-required) | every product's count (at least 1) and total (above Rp 0) are required, marked `*`, checked after its supplier |
| [a-product-picks-its-supplier-from-the-same-box](#a-product-picks-its-supplier-from-the-same-box) | a product's *Dibeli dari* is the supplier part's box — `SupplierBox`, a field with *Belum dipilih* and **Pilih Supplier**, or the supplier with **Ganti** |
| [a-line-note-is-two-rows](#a-line-note-is-two-rows) | a product's note is a textarea, two rows to start |
| [an-empty-produk-is-the-full-size-hint](#an-empty-produk-is-the-full-size-hint) | with no product yet, the Produk part shows `EmptyHint` at its full size, not the small one |
| [the-summary-folds-its-products](#the-summary-folds-its-products) | Rincian's product list folds away under its heading — open to start |
| [the-summary-folds-without-a-scrollbar](#the-summary-folds-without-a-scrollbar) | no scrollbar flashes while Rincian's products fold or unfold; the list keeps its scrollbar gutter |
| [an-edit-opens-with-its-one-supplier](#an-edit-opens-with-its-one-supplier) | an edit whose open products all name one supplier and store opens with it on top — ONE product counts |
| [the-restock-form-returns-where-it-was-opened](#the-restock-form-returns-where-it-was-opened) | an edit's Simpan and Kembali go back to the list or the restock's page, whichever opened it; by a link, the list |
| [the-warehouse-restock-list-follows-the-screen-rules](#the-warehouse-restock-list-follows-the-screen-rules) | the warehouse's inbound list (`pages/restock-warehouse`) takes every rule in `context_decision.md` before the owner's own pass — the card strip, `FilterBar` with a search, short dates, a block per restock on a phone, the empty hints, `GrowingPager` — 🔄 its strip: the search fills it and Reset ends it ([the-warehouse-restock-search-fills-and-reset-ends-the-strip](#the-warehouse-restock-search-fills-and-reset-ends-the-strip)); its cards stay above the filters ([the-warehouse-restock-summary-stays-above-the-filters](#the-warehouse-restock-summary-stays-above-the-filters)); its title is **Restok** ([the-warehouse-restock-list-is-restok](#the-warehouse-restock-list-is-restok)); *Pengiriman terlama* is a pale red card past 3 days, not its figure red from 3 ([the-longest-delivery-is-pale-red-past-three-days](#the-longest-delivery-is-pale-red-past-three-days)) |
| [the-inbound-row-says-who-and-when](#the-inbound-row-says-who-and-when) | the inbound row's *Dari* is the team with who raised it small under it; **Dibuat** and **Sampai** are columns of their own, Sampai naming who signed for the box; a product cell's *+N lainnya* starts at the text's left edge, on every list |
| [the-warehouse-sees-the-cod-it-paid](#the-warehouse-sees-the-cod-it-paid) | the warehouse's list shows no restock value — its one money card is the **COD it paid** couriers at the door this month, owed back by the selling teams; a sample until a read sums it — 🔄 2026-12-15: the card says no more than its month, no *ditagih kembali* note ([the-warehouse-restock-cards-carry-an-icon-and-a-large-figure](#the-warehouse-restock-cards-carry-an-icon-and-a-large-figure)) |
| [the-inbound-status-sits-before-its-dates](#the-inbound-status-sits-before-its-dates) | the inbound table runs Restok · Dari · Produk · Pengiriman · **Status** · Dibuat · Sampai · Aksi — the status right before the dates, as on the selling list — 🔄 2026-12-24: the columns are now [the-restock-lists-columns](#the-restock-lists-columns) |
| [thonis-restock-is-weighed-one-feature-at-a-time](#thonis-restock-is-weighed-one-feature-at-a-time) | this branch does not follow `thoni`; that branch's restock design is a reference the owner weighs one feature at a time, later — and none of its features is marked pending meanwhile |
| [the-courier-is-required-on-the-form](#the-courier-is-required-on-the-form) | the courier is required on the restock form, checked after the Order ID and before the resi |
| [a-reference-in-use-stops-the-restock-form](#a-reference-in-use-stops-the-restock-form) | a resi or an Order ID already on another restock — not cancelled, not this one — is in **danger** under its field, with that restock's number and status, and holds Buat/Simpan back; checked over this team's restocks, marked `derived` |
| [the-cod-can-be-noted-when-the-box-arrives](#the-cod-can-be-noted-when-the-box-arrives) | the courier's charge can be noted at **Tandai Tiba** as well as at **Terima** — the same amount and note, optional at Tiba and final at Terima; at Tiba it is not kept yet (`dropped`) |
| [tiba-marks-and-terima-is-final](#tiba-marks-and-terima-is-final) | Tiba only marks, Terima is final, and Terima may come straight from Dalam Perjalanan. The words stay — Tandai Tiba → *Tiba*, Terima → *Diterima* — and the three places that blurred them are fixed |
| [a-broken-product-carries-a-photo](#a-broken-product-carries-a-photo) | at Terima a line with broken units takes one photo of them, under the broken note — optional, replaced or removed; on a phone the picker opens the camera. Not kept yet (`dropped`) |
| [the-detail-pages-show-the-broken-photo](#the-detail-pages-show-the-broken-photo) | both detail pages show the broken units' photo — in the selling page's Penyesuaian dialog, as a thumbnail on a phone's block and beside the warehouse page's broken count — a sample drawing for now (`sample`) |
| [a-broken-product-may-go-on-a-rack](#a-broken-product-may-go-on-a-rack) | at Terima a line's broken units are **thrown away** (the default) **or put on a rack**, which must then be chosen; the rack is not kept yet (`dropped`) |
| [the-courier-slip-has-an-optional-photo](#the-courier-slip-has-an-optional-photo) | the courier's charge takes an optional **photo of the slip** — at Tandai Tiba and at Terima; not kept yet (`dropped`) |
| [the-rest-of-thonis-restock-stays-ours](#the-rest-of-thonis-restock-stays-ours) | the rest of the `thoni` restock stays ours: the count at Terima, the total above 0, one line per product, returns apart — and its backend is not this screen work's to weigh |
| [the-detail-pages-show-the-slip-and-the-broken-rack](#the-detail-pages-show-the-slip-and-the-broken-rack) | the courier's slip photo shows under the charge on both detail pages, and the broken units' rack under the good units' places on the warehouse's — both samples (`sample`) |
| [terima-starts-from-the-charge-noted-at-tiba](#terima-starts-from-the-charge-noted-at-tiba) | Tiba and Terima can both change the charge; Terima opens with the one already on the restock, so a charge noted at Tiba is not typed again — empty today, marked `missing` |
| [the-warehouse-restock-detail-follows-the-screen-rules](#the-warehouse-restock-detail-follows-the-screen-rules) | the warehouse's restock page takes every screen rule and the selling page's shape — one page of sections under a nav, the tracking number as its title, the money on the right, the lines in two-line cells and blocks on a phone |
| [the-warehouse-reads-the-box-not-the-purchase](#the-warehouse-reads-the-box-not-the-purchase) | the warehouse's restock page shows the box, not the purchase: the product's picture, and no supplier, no goods' price, no line total and no Pembayaran |
| [the-warehouse-writes-its-own-note](#the-warehouse-writes-its-own-note) | on its own restock page the warehouse writes its note — Ubah, as the selling note's — and reads the selling team's; not kept yet (`dropped`) |
| [the-charge-is-asked-for-before-it-is-filled](#the-charge-is-asked-for-before-it-is-filled) | the courier's charge is asked first — *Ongkir COD dari kurir: (• Tidak ada) ( Ada )*, a radio pill; on *Ada* the amount and the note (a textarea) appear and are required. At Tandai Tiba and at Terima — 🔄 2026-12-15: in the restock's Tandai Tiba dialog the pills lead it, *Tanpa / Ada Ongkir COD*, with no title or hint above them ([the-tandai-tiba-dialog-asks-the-cod-first](#the-tandai-tiba-dialog-asks-the-cod-first)) — 🔄 2026-12-16: not at Terima any more, whose card says the charge and opens a dialog of the form alone ([the-accept-cod-is-its-info-and-a-button](#the-accept-cod-is-its-info-and-a-button)) |
| [the-restock-page-leads-with-the-box](#the-restock-page-leads-with-the-box) | both restock pages lead with the box — Produk first, opened by five cards of what the box is — and the info on the right: Kiriman over the money (Pembayaran, Ongkir COD) |
| [the-warehouse-sees-the-ongkir-it-paid](#the-warehouse-sees-the-ongkir-it-paid) | on the warehouse's restock page the ongkir shown is the one **it paid** — the COD charge — a fact in Kiriman after the courier, not a section; the selling team's own ongkir is not shown |
| [a-door-photo-is-a-thumbnail-that-opens-whole](#a-door-photo-is-a-thumbnail-that-opens-whole) | a photo from the door is a small thumbnail everywhere it is read back — the selling page's Penyesuaian dialog too — and opens whole in a dialog of its own; never drawn wide and cut to fit |
| [the-restock-accept-follows-the-screen-rules](#the-restock-accept-follows-the-screen-rules) | Terima follows the screen rules: one ready line by its button, its icon on a phone's header row, every way out to where it was opened, a problem's note labelled with an example and its count, the app's dates, a skeleton, and its stories in folders |
| [the-accept-page-puts-the-box-left-and-the-info-right](#the-accept-page-puts-the-box-left-and-the-info-right) | Terima's lines are the main column and the restock's record with the courier's charge a 20rem column on the right from `xl`; narrower, the lines first; a line card arranges its three parts by its column's width; back is its icon alone |
| [the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid](#the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid) | Terima's info is two cards: who (restock, team, person — one line each, small pictures) and the parcel, which ends with the COD charge this warehouse pays; no goods, shipping or total — 🔄 2026-12-16: *Oleh*, not *Orang*; the charge's card above the who card ([the-accept-cod-is-its-info-and-a-button](#the-accept-cod-is-its-info-and-a-button)); the cards titled with their icons ([the-accept-info-cards-are-titled-as-the-order-details](#the-accept-info-cards-are-titled-as-the-order-details)) · 🔄 2026-12-16: the notes leave Paket for a card of their own ([the-accept-notes-are-a-card-of-their-own](#the-accept-notes-are-a-card-of-their-own)) |
| [the-accept-line-shows-no-price](#the-accept-line-shows-no-price) | a Terima line shows no price per piece and no HPP — only what a broken or missing unit was worth |
| [the-box-count-says-its-state-in-colour](#the-box-count-says-its-state-in-colour) | Terima's *n dari n pcs* is a badge in the tone of where the count stands — info while counting, success whole, warning short, error over |
| [a-problem-note-is-a-two-row-textarea](#a-problem-note-is-a-two-row-textarea) | a broken or missing unit's note is a two-row textarea, as the charge's note is |
| [one-rack-once-per-line](#one-rack-once-per-line) | a Terima line's placement rows never share a rack — each row's picker shows the racks the others hold, disabled, with no words beside them |
| [the-ordered-count-is-highlighted-in-pcs](#the-ordered-count-is-highlighted-in-pcs) | a Terima line's ordered count reads *Dipesan 12 pcs*, highlighted in the primary tone, found at a glance |
| [the-pcs-alone-is-highlighted](#the-pcs-alone-is-highlighted) | on Terima only the *n pcs* is highlighted — a small badge at the text's size, the words around it plain — on a line's *Dipesan* and in the header's *dari … di dalam paket* · 🔄 2026-12-16: the header reads *Diterima [n dari m pcs]*, no *di dalam paket* ([the-header-count-reads-diterima](#the-header-count-reads-diterima)) |
| [the-cod-paid-is-said-in-its-own-section](#the-cod-paid-is-said-in-its-own-section) | Paket carries no ongkir; Terima's courier-charge section says as text what the warehouse paid — *Dibayar gudang Rp 15.000 · Biaya COD · diganti oleh …* — and Ubah opens its form, Tiba's values in it — 🔄 2026-12-16: Ubah / Tambah opens a dialog of the form alone ([the-accept-cod-is-its-info-and-a-button](#the-accept-cod-is-its-info-and-a-button)); the text reads as the owner's mock ([the-accept-cod-reads-as-the-owners-mock](#the-accept-cod-reads-as-the-owners-mock)) |
| [the-line-reads-ordered-then-what-it-came-to](#the-line-reads-ordered-then-what-it-came-to) | a Terima line names no supplier; its good, broken and missing sit under *Dipesan* in the product's column, each in its tone · 🔄 2026-12-16: the outcome's figures are pills, the worth a grey *−Rp* badge with a tooltip, *Baik* alone ([the-line-outcomes-are-pills-and-the-loss-a-grey-badge](#the-line-outcomes-are-pills-and-the-loss-a-grey-badge)); the expiry under it ([the-terima-expiry-sits-under-the-detail](#the-terima-expiry-sits-under-the-detail)) |
| [the-broken-and-the-missing-are-blocks-of-their-own](#the-broken-and-the-missing-are-blocks-of-their-own) | on Terima the broken units' details and the missing units' note are each a block with an edge and a heading in its tone — never one running list · 🔄 2026-12-16: the blocks are info with Tambah / Ubah opening a dialog ([the-problem-notes-are-info-that-opens-a-dialog](#the-problem-notes-are-info-that-opens-a-dialog)) |
| [putaway-waits-for-the-count](#putaway-waits-for-the-count) | Terima's put-away panel is off until Diterima is set; a good row then holds at most what Diterima leaves good |
| [the-broken-units-rack-is-a-marked-placement](#the-broken-units-rack-is-a-marked-placement) | broken units put on a rack get their rack as a row of the put-away panel, marked Rusak with their pcs; the Rusak block only chooses |
| [broken-waits-for-something-received](#broken-waits-for-something-received) | Terima's Rusak is off while Diterima is blank or 0, and empties when Diterima goes back to 0 |
| [terima-keeps-the-order-id](#terima-keeps-the-order-id) | Terima's Paket card keeps the store's reference, named *Order ID* — never *Invoice* |
| [the-ready-line-jumps-to-what-it-names](#the-ready-line-jumps-to-what-it-names) | each thing Terima's ready line names is a link — the page scrolls to that line or the charge, clear of the header, and it blinks |
| [the-confirm-says-the-count](#the-confirm-says-the-count) | Terima's confirm shows the box in figures — good, broken, missing in pcs and the COD charge — before its sentence |
| [the-restock-labels-follow-the-screen-rules](#the-restock-labels-follow-the-screen-rules) | Cetak Label follows the screen rules: back as an icon to where it was opened, icons on a phone's one-row header, the size as pills, the app's dates, a skeleton, an Alert and an EmptyHint, Default and Mobile stories |
| [the-label-is-set-up-in-mm](#the-label-is-set-up-in-mm) | a label run is set up in mm — the paper (35 × 15), rows × columns and gap on it (1 × 1, 0), padding (2 mm) all round or per side, SKU · placement · name · date each with its size, bold, centred, condensed, the QR's gap, the name's lines, a limit and a page; one paper a printed page |
| [the-label-settings-are-remembered](#the-label-settings-are-remembered) | the label settings save themselves to the device's local storage on every change; Kembalikan Default puts them back |
| [the-label-page-is-settings-and-a-preview](#the-label-page-is-settings-and-a-preview) | Cetak Label is the settings held in view beside a Pratinjau card — white stickers on a grey ground, three a row at up to 2× |
| [the-print-list-is-each-label-and-its-count](#the-print-list-is-each-label-and-its-count) | Cetak Label shows one paper in Pratinjau, then Yang Dicetak: each label once with its count to print, typed over — what prints is exactly those counts |
| [ctrl-p-prints-the-labels](#ctrl-p-prints-the-labels) | on Cetak Label, Ctrl+P / ⌘P is the page's own print — the same act as Cetak; with nothing to print it says so |
| [labels-print-from-arrived](#labels-print-from-arrived) | Cetak Label opens from Tiba too, beside Terima: one label per line, as many as ordered, no placement, the SKU alone in the QR — and the page says so |
| [the-label-qr-is-the-product-code](#the-label-qr-is-the-product-code) | a sticker's QR is the product code alone — accepted and arrived alike; it was `sku/batch` on an accepted restock, which the order's package validation refused |
| [labels-print-several-restocks](#labels-print-several-restocks) | Cetak Label prints several restocks in one run: a Restok card over the Pratinjau — each restock with its labels and ✕, and *Tambah Restok* (a search select of Tiba and Diterima) — and Yang Dicetak is grouped by restock |
| [print-is-the-labels-action](#print-is-the-labels-action) | the labels' action is *Cetak* — the verb alone, on the list's row, the restock's page and its sticky bar; the page it opens is still Cetak Label |
| [the-list-prints-the-ticked-restocks](#the-list-prints-the-ticked-restocks) | the warehouse list has a box before each row — enabled for Tiba and Diterima — and a page box in the head; while any is ticked the title's row offers *Cetak N Restok*, opening Cetak Label with all of them — 🔄 2026-12-15: Cetak is in the card above the table, not the title's row ([the-warehouse-restock-prints-from-the-bulk-card](#the-warehouse-restock-prints-from-the-bulk-card)) |
| [the-label-settings-scroll-inside-their-card](#the-label-settings-scroll-inside-their-card) | Cetak Label's settings are the whole left column, as Product Discover's filter panel is: it sticks and ends a gutter above the window's foot wherever it stands; the title stays and the groups scroll inside, the bar on the card's edge |
| [labels-a-restock-jumps-to-its-labels](#labels-a-restock-jumps-to-its-labels) | on Cetak Label, a restock in the Restok card takes you to its labels — Yang Dicetak scrolls to its group, which blinks where it lands |
| [the-labels-have-one-address](#the-labels-have-one-address) | Cetak Label has one address, `/inventories/restock/labels?ids=…`, for one restock or several; every way in opens it, and the old `/inventories/restock/:id/labels` redirects to `?ids=:id` — 🔄 the address is `/inbound/restock/labels?ids=…` since [a-route-follows-its-menu-group](context_decision.md#a-route-follows-its-menu-group) — 🔄 2026-12-11 `/inventories/restock/labels?ids=…` again, [the-routes-are-back-under-inventories](context_decision.md#the-routes-are-back-under-inventories) |
| [cetak-is-the-one-print-button](#cetak-is-the-one-print-button) | Cetak Label has one print button, *Cetak* — no *Unduh PDF*: both opened the same print dialog, which is where a PDF is saved |
| [the-labels-mark-their-one-by-one-read](#the-labels-mark-their-one-by-one-read) | Cetak Label reads each restock on its own — a detail, and an accepted one's labels — and says so: an `interim` pending mark on the Restok card and in the strip under the title |
| [the-labels-stories-are-folders-by-part](#the-labels-stories-are-folders-by-part) | Cetak Label's 22 stories are folders by the part of the screen — Default and Mobile first, then Header, Restocks, Settings, States, ToPrint — as every big page's are |
| [there-is-no-struk](#there-is-no-struk) | there is no Struk — the goods-received receipt (#219) was built without a decision and is not needed: an accepted restock offers Cetak alone, and the receipt's address lands on the restock |
| [a-label-count-follows-its-label](#a-label-count-follows-its-label) | on Cetak Label a typed count belongs to the label it was typed for — the restock, product, batch and placement — never to the place it sat in the list |
| [at-most-fifty-restocks-a-print](#at-most-fifty-restocks-a-print) | at most 50 restocks a print — Cetak Label's address holds the first 50 and Tambah Restok stops there; the list's ticks stop there too, each saying why |
| [the-labels-address-probe-is-hidden](#the-labels-address-probe-is-hidden) | the address a Cetak Label story reads (`?ids=…`) is kept off the screen under review — in the DOM for the test, not shown |
| [the-delivery-card-stacks-when-the-page-is-narrow](#the-delivery-card-stacks-when-the-page-is-narrow) | the restock warehouse page puts Kiriman below the products whenever the page area is too narrow for both | owner, as recommended | — |
| [jumlah-barang-counts-the-pieces-ordered](#jumlah-barang-counts-the-pieces-ordered) | the status cards' *Jumlah barang* is the pieces ordered on the lines, on every status — the rows' *N pcs*, the same basis as *Nilai barang* |
| [the-restock-tags-prototype-is-accepted](#the-restock-tags-prototype-is-accepted) | restock tags are accepted as drawn, the Tag filter taking several tags (any of them); tagging in every status; the Tag column always drawn (🔄 A, A) — 🔄 the admin's *Buat tag sistem* is offered no more inside a selling or warehouse team: [a-system-tag-is-not-made-from-a-selling-or-warehouse-team](#a-system-tag-is-not-made-from-a-selling-or-warehouse-team) |
| [the-restock-resolutions-prototype-is-accepted](#the-restock-resolutions-prototype-is-accepted) | restock resolutions are accepted as drawn: the Resolusi section (refund / Retur ke Supplier / Kirim Ulang, Tandai Selesai), the inbound parcel at the warehouse (Tiba with door charge, Terima count-in) |
| [terima-leads-with-the-box-stats](#terima-leads-with-the-box-stats) | Terima opens with the restock page's five cards — Produk, Datang, Baik, Rusak, Kurang — across the page's width over the lines and the info, live from the count as it is typed · 🔄 2026-12-16: Baik, Rusak and Kurang's figures in their tone when above 0 ([a-box-cards-figure-is-coloured-when-there-is-one](#a-box-cards-figure-is-coloured-when-there-is-one)) |
| [the-warehouse-restock-search-fills-and-reset-ends-the-strip](#the-warehouse-restock-search-fills-and-reset-ends-the-strip) | on the warehouse's restock list the search takes all the room the strip leaves and Reset ends it — there from the start, off until a filter narrows; the list applying [a-list-search-fills-the-strip-and-reset-ends-it](context_decision.md#a-list-search-fills-the-strip-and-reset-ends-it) |
| [the-warehouse-restock-summary-stays-above-the-filters](#the-warehouse-restock-summary-stays-above-the-filters) | the warehouse's restock cards stay above the filter strip — though *Dari* narrows them |
| [the-warehouse-restock-list-is-restok](#the-warehouse-restock-list-is-restok) | the warehouse list is titled **Restok**, its line *Restok ke gudang ini, menunggu datang untuk diterima dan ditempatkan ke rak.* — not *Restok Masuk* |
| [the-warehouse-restock-cards-carry-an-icon-and-a-large-figure](#the-warehouse-restock-cards-carry-an-icon-and-a-large-figure) | each of the warehouse list's five cards carries a small icon top-right and its figure two sizes up (20px, the lead 24px) in Lato Black, its label the owner's — *Restok / Produk / Unit sedang dikirim*, *Pengiriman terlama*; the COD card drops its *ditagih kembali* note — 🔄 2026-12-15: the labels say *belum selesai*, the three notes one, pcs on the units ([the-warehouse-restock-cards-say-not-finished](#the-warehouse-restock-cards-say-not-finished)) — 🔄 2026-12-15: the lead card's figure is 20px too, not 24 ([a-large-strips-figures-are-one-size](#a-large-strips-figures-are-one-size)) — 🔄 2026-12-16: every summary card now, the box cards first ([a-summary-card-carries-an-icon-and-a-bold-figure](context_decision.md#a-summary-card-carries-an-icon-and-a-bold-figure)) |
| [the-longest-delivery-is-pale-red-past-three-days](#the-longest-delivery-is-pale-red-past-three-days) | *Pengiriman terlama* is a pale red card once the longest delivery has waited more than 3 days — as the lead card is pale blue; plain grey up to 3 days and with none |
| [the-warehouse-restock-cards-say-which-filter-narrows-them](#the-warehouse-restock-cards-say-which-filter-narrows-them) | a small line under the cards: *Filter tim mempengaruhi statistik, kecuali bagian Ongkir COD.* |
| [the-phone-sheets-date-fills-its-row](#the-phone-sheets-date-fills-its-row) | in a phone's filter sheet the date button fills its row, as every control there — fixed in the shared picker, so on every list |
| [a-restock-filter-carries-its-icon](#a-restock-filter-carries-its-icon) | on the warehouse's restock list every filter carries a small icon at its start — the team a building, the tags a tag, the person a person; the date and the search already had theirs; the team's field reads *Semua tim* — 🔄 2026-12-16: the team's icon is a group of people (`Users`) |
| [the-empty-list-says-to-widen-the-dates](#the-empty-list-says-to-widen-the-dates) | an empty warehouse restock list whose cards count restocks on their way says the date window hides them, and *Perlebar Tanggal* opens the date panel — on a phone, the sheet with it — 🔄 2026-12-15: its words say *belum selesai* ([the-warehouse-restock-cards-say-not-finished](#the-warehouse-restock-cards-say-not-finished)) |
| [the-warehouse-restock-prints-from-the-bulk-card](#the-warehouse-restock-prints-from-the-bulk-card) | the ticked restocks print from the order list's card above the table — an instruction and no button until a tick, then *n dipilih dari maks. 50*, **Cetak Label** and **Batalkan Pilihan**; nothing in the title's row |
| [the-warehouse-restock-cards-say-not-finished](#the-warehouse-restock-cards-say-not-finished) | the warehouse list's queue cards read **Restok / Produk / Unit belum selesai**, one note under all three — *dalam perjalanan atau menunggu ditempatkan* — the units' figure followed by **pcs**, the longest delivery's date *dari …*, the COD's line *di bulan ini · dari n restok* |
| [a-large-strips-figures-are-one-size](#a-large-strips-figures-are-one-size) | on the warehouse restock list every card's figure is the same 20px — the pale blue lead card is no longer a size up; its colour alone says it leads |
| [the-tandai-tiba-dialog-asks-the-cod-first](#the-tandai-tiba-dialog-asks-the-cod-first) | the restock's Tandai Tiba dialog opens on its pills — **Tanpa Ongkir COD** (default) · **Ada Ongkir COD**; Tanpa says *Resi ⧉ akan diubah menjadi [Tiba]* and that the selling team can still correct it; Ada is the form alone, after *Ongkir COD akan ditagih ke tim penjual.* — 🔄 2026-12-15: Tanpa is a card of the restock, the resi in it, and both states one height ([the-tandai-tiba-dialog-shows-the-restock](#the-tandai-tiba-dialog-shows-the-restock)) — 🔄 2026-12-16: two cards, no label ([the-tandai-tiba-cod-choice-is-two-cards](#the-tandai-tiba-cod-choice-is-two-cards)); the form after the mock ([the-cod-form-is-drawn-after-the-mock](#the-cod-form-is-drawn-after-the-mock)); the status and a warning under the card ([the-tandai-tiba-restock-info-is-drawn-as-the-picture](#the-tandai-tiba-restock-info-is-drawn-as-the-picture)) |
| [the-tandai-tiba-dialog-shows-the-restock](#the-tandai-tiba-dialog-shows-the-restock) | under Tanpa the restock is a card — **Dari** (the team), **Kurir**, **Resi** ⧉ (each its own row), **Produk** (*n produk · m pcs*), and at its foot *Pengiriman ini akan diubah menjadi [Tiba]*; Tanpa and Ada are drawn in one cell, so the dialog is one height in both — 🔄 2026-12-16: drawn as the owner's picture ([the-tandai-tiba-restock-info-is-drawn-as-the-picture](#the-tandai-tiba-restock-info-is-drawn-as-the-picture)) |
| [a-cell-with-a-modal-opens-it-not-the-record](#a-cell-with-a-modal-opens-it-not-the-record) | on the warehouse restock list a click in the **Tag** cell opens *Ubah Tag* for whoever may tag, and a click in the **Aksi** cell beside its button opens nothing — neither opens the restock; a cell with no modal (a monitor's Tag cell, an Aksi cell with no act) opens the restock as the rest of the row does — 🔄 2026-12-16: Produk and Pengiriman open it too ([every-cell-but-aksi-and-tag-opens-the-restock](#every-cell-but-aksi-and-tag-opens-the-restock)) |
| [every-cell-but-aksi-and-tag-opens-the-restock](#every-cell-but-aksi-and-tag-opens-the-restock) | on the warehouse restock list every cell opens the restock but Aksi and a Tag cell with its popup — Produk and Pengiriman did not; their own controls keep theirs (*+n lainnya*, the resi's copy). The row lights up under the pointer |
| [the-accept-cod-is-its-info-and-a-button](#the-accept-cod-is-its-info-and-a-button) | Terima's COD card comes first in its info column and says the charge as text, with one button — Ubah, or Tambah with none — opening a dialog of the form alone (Simpan, Batal, ⚠ Hapus Ongkir in Ubah's); *Oleh*, not *Orang* |
| [the-accept-cod-reads-as-the-owners-mock](#the-accept-cod-reads-as-the-owners-mock) | the COD card as the owner's mock: a plain truck, *Ongkir COD*, Ubah as a link, a rule; on a grey ground the figure, the note with its icon only when there is one, *Akan ditagih ke {team}* with its own; no *Dibayar di gudang*; none at 12px |
| [the-accept-info-cards-are-titled-as-the-order-details](#the-accept-info-cards-are-titled-as-the-order-details) | Terima's Restok and Paket cards are the shared `Section`, as the order detail's: an icon, then the title bold — *Restok #502*, *Paket* |
| [the-cod-form-is-drawn-after-the-mock](#the-cod-form-is-drawn-after-the-mock) | the COD form, wherever it is drawn, after the owner's mock with our words: one field a row, full width, the amount's figure at the left, the slip a box across the form that is its own button |
| [the-tandai-tiba-cod-choice-is-two-cards](#the-tandai-tiba-cod-choice-is-two-cards) | Tandai Tiba's COD choice is two cards — an icon over each label, the picked one tinted with a ✓ — with no label over them; Terima Kiriman has no choice |
| [the-tandai-tiba-restock-info-is-drawn-as-the-picture](#the-tandai-tiba-restock-info-is-drawn-as-the-picture) | Tandai Tiba's restock card as the owner's picture — a grey ground, each value at the right in bold; under it *Status setelah dikonfirmasi [Tiba]* and a warning to check the stock, in the picture's words |
| [a-note-is-a-grey-card-under-its-date-and-writer](#a-note-is-a-grey-card-under-its-date-and-writer) | a restock note is headed by its date and writer ([a-timeline-step-is-headed-by-its-date-and-person](context_decision.md#a-timeline-step-is-headed-by-its-date-and-person)), its words in a grey card, its team's badge (*Penjual* / *Gudang*) inside the card under the words |
| [a-box-cards-figure-is-coloured-when-there-is-one](#a-box-cards-figure-is-coloured-when-there-is-one) | the five box cards' *Baik* figure is green, *Rusak* red, *Kurang* amber — the figure alone, and only above 0; a 0 and the "—" of a box not counted stay plain — on Terima and both restock pages |
| [a-terima-line-is-drawn-after-the-owners-picture](#a-terima-line-is-drawn-after-the-owners-picture) | a Terima line as the owner drew it: the header, the outcome pills, the expiry, the counts across the form, the problems' notes as info, the put-away — each part its own decision below |
| [the-header-count-reads-diterima](#the-header-count-reads-diterima) | Terima's header reads *Diterima [n dari m pcs]* — *di dalam paket* is gone |
| [the-line-outcomes-are-pills-and-the-loss-a-grey-badge](#the-line-outcomes-are-pills-and-the-loss-a-grey-badge) | a Terima line's *Baik*, *Rusak*, *Kurang* figures are round pills in their tone (grey at 0); a problem's loss is a grey *−Rp…* badge under it, its words in a tooltip; no *— masuk stok* |
| [the-terima-expiry-sits-under-the-detail](#the-terima-expiry-sits-under-the-detail) | Terima's expiry sits under the line's outcome, its picker across the column, how long is left in a badge under it — *Tanpa kedaluwarsa* with none |
| [a-count-at-the-door-is-a-box-across-the-form](#a-count-at-the-door-is-a-box-across-the-form) | Terima's counts are `QuantityInput fill` boxes: Diterima the section's width with *Semua Tiba* on its label line, Rusak and Kurang side by side; − and + 36px circles with 14px glyphs, 4px off the figure, never stretched; `boxed` for a quantity in a row |
| [received-and-missing-set-each-other](#received-and-missing-set-each-other) | Terima's new *Kurang* box and *Diterima* always add up to what was ordered — typing one sets the other; Kurang cleared clears the count |
| [the-over-count-warns-as-tandai-tiba-does](#the-over-count-warns-as-tandai-tiba-does) | a count above the line is a warning `Alert` on grey at `sm`, as Tandai Tiba's: *Lebih n dari pesanan* and who adds them |
| [the-problem-notes-are-info-that-opens-a-dialog](#the-problem-notes-are-info-that-opens-a-dialog) | Terima's broken and missing notes are info blocks as the COD charge is — what was written and the photo, or *Belum ada catatan.* — with Tambah / Ubah opening the form in a dialog; an uploading photo holds Simpan |
| [a-problem-note-is-removed-from-its-dialog](#a-problem-note-is-removed-from-its-dialog) | Ubah's note dialog carries *Hapus Catatan*, as Hapus Ongkir: the note and photo go, the count stays |
| [placed-before-is-a-bordered-card](#placed-before-is-a-bordered-card) | *Pernah ditaruh di sini* is a card with a border and no ground of its own; each option a grey chip a step darker than the panel, its count a dark round pill, no *di sini* |
| [the-terima-put-away-row-is-md](#the-terima-put-away-row-is-md) | Terima's put-away row — the rack picker, the quantity (Diterima's box, `boxed`), the bin — and *Pisah ke Penempatan Lain* (across the panel, primary) are `md`; `RackSelect` gains `size` |
| [the-accept-notes-are-a-card-of-their-own](#the-accept-notes-are-a-card-of-their-own) | Terima's notes leave Paket for a *Catatan* card of their own, the restock pages' notes icon |
| [an-info-blocks-action-lights-up](#an-info-blocks-action-lights-up) | Terima's Tambah / Ubah on the COD charge and the problem notes take a pale primary ground under the pointer |
| [the-put-away-quantity-fills-its-row-on-a-phone](#the-put-away-quantity-fills-its-row-on-a-phone) | on a phone Terima's put-away quantity takes the whole line under the rack picker, up to the bin |
| [the-ubah-tag-popup-shows-the-restock](#the-ubah-tag-popup-shows-the-restock) | the restock list's *Ubah Tag* (both sides) opens with the restock's **identity card** — a tile with the Restok icon, the **resi** bold and copyable as its title, the courier under it, the status at its right; the chips in a card of their own (at least 6rem), a size up, a custom one with a tag icon as a system one has its lock; a note that no system tag is made here |
| [a-system-tag-is-not-made-from-a-selling-or-warehouse-team](#a-system-tag-is-not-made-from-a-selling-or-warehouse-team) | the restock tag box offers *Buat tag sistem* to nobody inside a selling or warehouse team — Root and the Administrator acting there included; they still put one on, take it off and manage tags. ⚠ against the business decision that admins make system tags — recorded in the section |
| [a-line-notes-icon-opens-a-popover](#a-line-notes-icon-opens-a-popover) | on both restock pages a product line's note icon opens a **popover** on a click — *Catatan* and the words, readable, selectable, on a touch screen too — and its **tooltip** still says it on hover; the tooltip shuts while the popover is open |
| [the-restock-pages-notes-sit-above-the-add-box](#the-restock-pages-notes-sit-above-the-add-box) | on both restock pages the Catatan section draws the **notes first**, the box to add one (on a phone its Tambah Catatan button) **under** them; the list's ⋯ Catatan popup keeps its box on top |
| [the-restock-pages-notes-read-like-a-chat](#the-restock-pages-notes-read-like-a-chat) | on both restock pages each page of notes is drawn **oldest first**, the newest at the foot right over the box, the pager **over** the list; page 1 is still the newest five. ⚠ against the business decision's *"sorted by last inserted"* — recorded in the section; the popup and Terima keep the last added on top · 🔄 2026-12-21: newest first by default on the pages, a toggle turns it; the list's popup reads oldest first with the box under — [a-timeline-reads-newest-first](context_decision.md#a-timeline-reads-newest-first), [the-list-notes-dialog-adds-under-its-notes](#the-list-notes-dialog-adds-under-its-notes) |
| [an-app-tag-in-kelola-tag-is-oleh-sistem](#an-app-tag-in-kelola-tag-is-oleh-sistem) | in the restock *Kelola tag* dialog an app's tag says **oleh sistem** where it said *Dipasang aplikasi*; the tag picker's note keeps its words |
| [the-received-count-form-sums-the-change-above-the-restock](#the-received-count-form-sums-the-change-above-the-restock) | *Koreksi Jumlah Terima* says what it is in one line under its title, opens with three cards in its header, not scrolling — the units it comes to, **Unit lebih** green, **Unit kurang** red — then the restock's identity card as Ubah Tag shows it; no *nothing changed* note, no note on units already gone; the dialog is `xl` · 🔄 2026-12-17: the summary a little smaller (`compact`), 12px to what scrolls under it |
| [a-received-count-line-reads-product-batch-then-the-count](#a-received-count-line-reads-product-batch-then-the-count) | a line of the form is a card: the product (picture, SKU copyable) with its batch and a *Sisa stok* badge at its right; under them Dipesan · Diterima · Rusak · Kurang, each number in its tone on a grey pill, the count in Terima's box at their right; a count that cannot be saved reddens the card, a short word under the box; the rack in a card under the line · 🔄 2026-12-17: the figures, *Koreksi diterima* and its box at `sm` |
| [the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill](#the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill) | on the warehouse's restock page a problem's worth is a grey *−Rp…* badge, its words in a tooltip (as Terima); each rack in Penempatan a round pill, its units in a green circle |
| [a-lines-problems-are-a-note-row-under-it](#a-lines-problems-are-a-note-row-under-it) | on the warehouse's restock page Rusak / Kurang are their counts alone; a line with either gets a row under it, no line between, a note-like card per problem — the photo (or an icon) on its left, the note (or *Tidak ada catatan*, muted), *Rusak 2* / *Kurang 1* and the worth under it; the table's last row draws no line |
| [the-restock-pages-box-cards-say-their-share](#the-restock-pages-box-cards-say-their-share) | on both restock pages Datang / Baik / Rusak / Kurang say *96,7% dari 30 dipesan* under their figure once counted |
| [a-phones-counts-are-pills](#a-phones-counts-are-pills) | on the warehouse's restock page on a phone a line's Dipesan / Datang / Baik are pills, the figure in a circle — as the racks are |
| [the-phones-restock-badges-sit-under-the-resi](#the-phones-restock-badges-sit-under-the-resi) | on the warehouse's restock page on a phone the status and the marks are a line under the resi — the page's title and the sticky bar alike; no section nav ([a-phone-detail-page-has-no-section-chips](context_decision.md#a-phone-detail-page-has-no-section-chips)). 🔄 2026-12-19: beside the resi again, now the acts are at the foot — [a-phone-titles-badges-sit-beside-it](context_decision.md#a-phone-titles-badges-sit-beside-it) |
| [the-phones-warehouse-restock-is-in-tabs](#the-phones-warehouse-restock-is-in-tabs) | on a phone the warehouse's restock page is five tabs — Produk, Kiriman, Tag, Catatan, Riwayat — as pills on as many rows as they need, one section shown at a time; a desktop stays one page of sections |
| [the-phones-delivery-facts-are-a-list](#the-phones-delivery-facts-are-a-list) | on a phone Kiriman is a list: each fact its icon, its name, its value under the name in bold, a thin line between two |
| [a-phones-text-is-a-size-up](#a-phones-text-is-a-size-up) | on the warehouse's restock page on a phone names and values are 14px and what is small 13 — over the desktop's 12 for the small, under its 16 for the names; the summary's figures 16px, their words 12 |
| [a-phones-tab-button-sits-at-the-foot](#a-phones-tab-button-sits-at-the-foot) | on a phone a tab's button (Tambah Tag, Kelola Tag, Tambah Catatan) is full width at the foot of the screen, over the tab bar, while the content is short — after the content once it fills the screen. 🔄 2026-12-19: 40px, always at the foot of the screen, and no tab bar under it — [a-foot-button-takes-the-tab-bars-place](context_decision.md#a-foot-button-takes-the-tab-bars-place) |
| [a-phone-adds-a-tag-in-a-sheet](#a-phone-adds-a-tag-in-a-sheet) | on a phone a tag is added from a *Tambah Tag* button at the foot, in a sheet from the bottom: the search, then the tags as rows; a tap puts it on and closes the sheet. An admin's *Kelola Tag* opens one too |
| [a-problems-count-is-a-pill](#a-problems-count-is-a-pill) | on the warehouse's restock page *Rusak* / *Kurang* under a line are pills, the count in a filled circle at the end — as the racks are |
| [the-restock-tag-cell-offers-a-plus-and-darkens](#the-restock-tag-cell-offers-a-plus-and-darkens) | on the warehouse's restock list an empty Tag cell holds a round grey +, and the cell goes a step darker under the pointer — where its click opens Ubah Tag |
| [the-received-count-summary-is-two-lines-on-a-phone](#the-received-count-summary-is-two-lines-on-a-phone) | on a phone *Koreksi Jumlah Terima*'s three summary cards are two lines each — the name, then the figure with its icon at the row's end; no line under the figure |
| [an-accepted-row-has-no-print-button](#an-accepted-row-has-no-print-button) | on the warehouse's restock list a *Diterima* row has no button; *Cetak* is in its ⋯ |
| [the-list-corrects-a-received-count-from-its-menu](#the-list-corrects-a-received-count-from-its-menu) | on the warehouse's restock list a *Diterima* row's ⋯ offers *Koreksi Jumlah Terima* to whoever may correct it; the form opens over the list |
| [the-tandai-tiba-dialog-is-a-sheet-on-a-phone](#the-tandai-tiba-dialog-is-a-sheet-on-a-phone) | on a phone *Tandai Tiba* opens as a sheet from the bottom, its two buttons half the row each; a desktop keeps the dialog |
| [the-warehouse-detail-says-its-cod-short](#the-warehouse-detail-says-its-cod-short) | on the warehouse's restock page no Ongkir COD reads *Tidak ada* at `sm`; one reads its figure, its note and slip, and *Akan ditagih ke tim penjual* — no long explanation |
| [the-restock-rows-step-is-filled](#the-restock-rows-step-is-filled) | on the warehouse's restock list a row's step (*Tandai Tiba*, *Terima*) is filled in the main tone, not outlined |
| [the-restock-number-has-no-heading](#the-restock-number-has-no-heading) | on the warehouse's restock list the number's column draws no heading — the word is only spoken |
| [the-restock-list-product-dialog-shows-pictures](#the-restock-list-product-dialog-shows-pictures) | the warehouse's restock list's products dialog draws each product as the restock's page does: its picture, opening big, its name, its SKU to copy, its quantity |
| [the-phones-restock-card-is-held-to-select](#the-phones-restock-card-is-held-to-select) | on a phone a restock's card has no box, no button and no ⋯: a tap opens the restock, where its acts are; holding it selects it for printing, and the card's colour says so · 🔄 2026-12-21: a tap picks and a hold opens — [a-phones-selectable-card-is-tapped-to-pick-and-held-to-open](context_decision.md#a-phones-selectable-card-is-tapped-to-pick-and-held-to-open) |
| [the-phones-restock-list-is-compact](#the-phones-restock-list-is-compact) | on a phone the warehouse's restock list has small summary cards, *Restok belum selesai* on a row of its own, and its statuses as pills on as many rows as they need — 🔄 2026-12-26: *Restok belum selesai* stands tall at the left of the other two, not on a row of its own ([an-odd-strip-stands-its-lead-tall](context_decision.md#an-odd-strip-stands-its-lead-tall)) |
| [the-phones-restock-filters-say-what-is-set](#the-phones-restock-filters-say-what-is-set) | on a phone the filters set in the sheet are chips under the search; the date opens a drawer of its own; the people list is as wide as the whole *Dibuat oleh* control |
| [the-door-charge-is-a-grey-cod-badge-under-the-status](#the-door-charge-is-a-grey-cod-badge-under-the-status) | on the warehouse's list a restock whose door charge the warehouse paid shows a grey *COD {amount}* under its status, *Dibayar oleh gudang* on hover; nothing otherwise |
| [the-restock-product-dialog-names-its-restock](#the-restock-product-dialog-names-its-restock) | both restock lists' product dialog is headed by the restock's identity card · 🔄 2026-12-21: titled *Produk Restok #501*, no card — [a-product-dialog-is-titled-by-its-record](context_decision.md#a-product-dialog-is-titled-by-its-record) |
| [the-label-page-counts-its-records-in-a-badge](#the-label-page-counts-its-records-in-a-badge) | several records on the label page: the title is *Label*, how many a grey badge beside it; the title sticks, and on a phone Cetak is at the foot |
| [the-selling-restock-list-reads-as-the-warehouses](#the-selling-restock-list-reads-as-the-warehouses) | the selling list on a desktop: a subtitle, the number first, the warehouse a pill, the supplier's others a +n circle, Tag and the two people behind Filter with their chips and Reset |
| [a-restock-pile-card-reads-count-then-badges](#a-restock-pile-card-reads-count-then-badges) | a statistics card: the count, *transaksi* small after it, the pieces and the value two badges under it |
| [a-phone-selling-restock-card-mirrors-the-warehouses](#a-phone-selling-restock-card-mirrors-the-warehouses) | on a phone the selling restock is the warehouse's card: the number and the status lead, the order id and the value under them — it replaces the four lines |
| [a-phone-restock-card-opens-its-acts-when-held](#a-phone-restock-card-opens-its-acts-when-held) | on the selling phone a tap opens the restock and a hold opens its acts as a sheet; the card has no ⋯ |
| [a-phones-restock-acts-are-drawers](#a-phones-restock-acts-are-drawers) | on a phone the notes, the cancel, the mark-lost, Catat Resolusi and the refund open from the bottom |
| [a-restock-cancel-warns-it-cannot-be-undone](#a-restock-cancel-warns-it-cannot-be-undone) | the cancel warns that it cannot be brought back, under the identity card — it replaces the *will be checked* warning |
| [a-status-move-says-from-what-to-what](#a-status-move-says-from-what-to-what) | the cancel and the mark-lost say the status move, its badge now → the badge it will have |
| [a-restocks-title-is-its-number](#a-restocks-title-is-its-number) | a restock page's title is *Restok #1001* on every width; the order id and the resi are pills under it — it replaces the reference as the title |
| [the-paying-account-is-an-identity](#the-paying-account-is-an-identity) | Pembayaran's account is an identity card: its kind's icon, the name, the provider and the last four |
| [the-selling-restock-puts-the-payment-over-the-delivery](#the-selling-restock-puts-the-payment-over-the-delivery) | on the selling page Pembayaran sits over Kiriman |
| [the-ongkir-cod-sits-over-the-delivery](#the-ongkir-cod-sits-over-the-delivery) | on a desktop Ongkir COD sits between Pembayaran and Kiriman |
| [the-phones-payment-is-its-own-tab](#the-phones-payment-is-its-own-tab) | on a phone Pembayaran is a tab, its figures a size up; the who-owes line is dropped |
| [the-phones-ongkir-cod-leads-the-delivery-tab](#the-phones-ongkir-cod-leads-the-delivery-tab) | on a phone Ongkir COD is Kiriman's first fact, drawn as the others |
| [the-selling-products-phone-line-is-drawn-as-the-warehouses](#the-selling-products-phone-line-is-drawn-as-the-warehouses) | on a phone the selling page's product line is the warehouse page's |
| [the-resolutions-are-a-timeline-over-their-buttons](#the-resolutions-are-a-timeline-over-their-buttons) | Resolusi is a timeline as the notes are, over `md` buttons; Catat Resolusi has a chevron and a narrow menu; on a phone *Catat* and *Selesai* at the foot |
| [the-settled-mark-is-one-line](#the-settled-mark-is-one-line) | a settled restock's mark is one line: ✓ *Selesai*, who and when |
| [the-settle-dialog-says-what-it-does](#the-settle-dialog-says-what-it-does) | Tandai Selesai: the restock's card, what was recorded, what settling does line by line, and grey warnings |
| [the-list-notes-dialog-adds-under-its-notes](#the-list-notes-dialog-adds-under-its-notes) | the list's notes dialog reads as the pages' Catatan — oldest first, the box under them, no Tutup |
| [the-warehouse-list-opens-the-notes-too](#the-warehouse-list-opens-the-notes-too) | the warehouse list's ⋯ has *Catatan* in every status, for a monitor too |
| [the-product-popup-adds-a-count-and-shows-what-is-picked](#the-product-popup-adds-a-count-and-shows-what-is-picked) | the product popup: a search with its icon, every page numbered, *Ongoing* for *Masuk*, the SKU copies, *Tambahkan n*, an empty hint with its icon, and *Lihat n Dipilih* opening the ticked ones |
| [the-supplier-popup-picks-a-supplier-then-its-store](#the-supplier-popup-picks-a-supplier-then-its-store) | the supplier popup, *Supplier Default*: chip tabs, ‹ › only, ticks, wider, a grey ground each side, the search in the suppliers' panel, the pick an identity over its stores, a store an identity, *Gunakan Supplier* |
| [the-top-supplier-is-every-products-default](#the-top-supplier-is-every-products-default) | the Produk card's supplier is *Default* — every line following it says so; the products sit on grey, edge to edge, each lighting up |
| [a-line-shows-its-total-and-a-note-on-request](#a-line-shows-its-total-and-a-note-on-request) | a line: its count as Terima's, the SKU copies, its total in rupiah with no price-per-piece under it, *Catatan produk* under *Dibeli dari*, opened and removed by a text button |
| [the-resi-is-a-drop-field](#the-resi-is-a-drop-field) | the resi is a box across the form a file is dropped on or picked into; attached, the box shows it · 📝 other upload forms take it later, those the owner names |
| [the-restock-note-grows-as-it-is-written](#the-restock-note-grows-as-it-is-written) | the restock's note starts six rows high and grows with what is written; the courier field's text a size up |
| [the-restock-form-on-a-phone-keeps-buat-at-the-foot](#the-restock-form-on-a-phone-keeps-buat-at-the-foot) | on a phone the supplier is a card of its own, every picker a drawer, Buat Restok and its line at the screen's foot |
| [kirim-ulang-is-the-restock-forms-shape](#kirim-ulang-is-the-restock-forms-shape) | Kirim Ulang: the title, the restock as a badge, three parts, a line's total, its problem badge only where it had one, the summary over the note |
| [kirim-ulang-has-one-main-supplier](#kirim-ulang-has-one-main-supplier) | one *Supplier Utama*, held to the restock's suppliers and their stores, opening on the one the lines name · ⚠ the store is not saved — asked of the backend |
| [a-reshipping-is-treated-as-a-restock](#a-reshipping-is-treated-as-a-restock) | a supplier's reshipping lies among the warehouse's restocks and is worked as one: ticked, printed, set arrived, counted in — on both its lists |
| [a-reshippings-number-carries-its-kind](#a-reshippings-number-carries-its-kind) | in the restock list a reshipping is *#902 ↷* on the kind's colour, its name on hover; no badge under its status |
| [a-reshippings-page-is-its-readers-own](#a-reshippings-page-is-its-readers-own) | a reshipping's page is the restock's for the warehouse, the custom shipment's for the selling team |

## the-restock-list-follows-the-screen-rules

> Owner, in chat (2026-10-31): *"sekarang kita ke inventory restock selling, inisiasi dulu"* — start the screen from the
> rules every screen follows, before deciding anything about it.

```
Restok                                                              [+ Restok Baru]
[Masuk  81            ] [Nilai barang masuk  Rp 2.785.000]
[⌕ Cari restok, resi, faktur, atau SKU] [Semua gudang ⌄] [Siapa saja yang membuat ⌄] [… menerima ⌄] [Dibuat · Semua tanggal ⌄]  Hapus filter
Semua Status · Dalam Perjalanan · Tiba · Diterima · Hilang · Dibatalkan
Restok                     Pemasok                          Tujuan        Status       Diterima   Produk  Referensi  Pengiriman  Nilai  Aksi
#501                       PT Sumber Makmur +1 pemasok lain  Gudang Pusat  Dalam Perj.  —          …       …          JNE         …      ⋯
29 Okt 13:05 · oleh Rina   [Shopee] Sumber Makmur Official
                                                                         Per halaman [20 ⌄]  ‹ [1] ›

on a phone
Restok                                                              [+]
[Masuk 81] [Nilai barang masuk Rp 2.785.000]
[⌕ Cari restok …]  [Filter]
#501 [Dalam Perjalanan]                                             ⋯
29 Okt 13:05 · oleh Rina
PT Sumber Makmur +1 pemasok lain
[Shopee] Sumber Makmur Official
▣ Gudang Pusat
3 produk · 64 pcs                                       Rp 2.080.000
SKU-BERAS-5K +2 lainnya
```

| rule | applied |
| --- | --- |
| [the-desktop-shell-has-no-top-bar](context_decision.md#the-desktop-shell-has-no-top-bar) | the page names itself — **Restok**. It had no heading and leaned on the breadcrumb, which is gone. Still no team badge and no blurb under it: the owner had taken both off, and the switcher names the team |
| [an-action-button-carries-its-icon](context_decision.md#an-action-button-carries-its-icon) · [a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon) | **＋ Restok Baru**; on a phone its ＋ alone, on the title's row |
| [a-list-summary-is-the-order-lists-card-strip](context_decision.md#a-list-summary-is-the-order-lists-card-strip) | *Masuk* and *Nilai barang masuk* are two `SummaryCard`s in a `SummaryStrip` — they were Chakra `Stat`s. Unchanged in meaning: in flight over the whole team, narrowed by the warehouse filter and nothing else |
| [a-phone-filters-from-a-sheet](context_decision.md#a-phone-filters-from-a-sheet) · [clear-filters-is-red-and-bold](context_decision.md#clear-filters-is-red-and-bold) · [every-filter-clears-from-its-own-x](context_decision.md#every-filter-clears-from-its-own-x) | the shared `FilterBar`: the search (debounced now, with its × and icon), the warehouse, who raised it, who accepted it, the date. **Hapus filter** puts all of them back, the date type included. The status tab is not a filter and stays |
| [a-one-type-picker-shows-the-name-alone](context_decision.md#a-one-type-picker-shows-the-name-alone) | the warehouse filter shows its pick as the name alone |
| [one-context-per-column-and-never-three-lines](context_decision.md#one-context-per-column-and-never-three-lines) | **Restok**: the number, then *when · by whom* on one line — the author had a third line. **Pemasok**: *+1 pemasok lain* sits after the supplier's name, not under the store. `LineSupplier` gained an `after` slot for it |
| [a-table-row-lights-up](context_decision.md#a-table-row-lights-up) | every cell in `bg.muted` under the pointer; a phone block lights up and gives under a thumb, since it opens the restock |
| [a-phone-reads-each-line-as-a-block](context_decision.md#a-phone-reads-each-line-as-a-block) | a restock is a block: the number, its status, the *missing* badge and its ⋯; when and by whom; the supplier and store; the warehouse; what is in it beside its value. The accepted date, the references and the courier are the detail page's |
| [an-empty-list-shows-a-hint](context_decision.md#an-empty-list-shows-a-hint) | nothing yet: the restock icon, a line on what a restock is, and **Restok Baru**; an empty status tab: which status has none; nothing matches: *Tidak ada restok yang cocok.* and **Hapus Filter** |
| [every-list-pages-with-the-growing-pager](context_decision.md#every-list-pages-with-the-growing-pager) · [the-pager-is-always-on-screen](context_decision.md#the-pager-is-always-on-screen) | `GrowingPager`, 10 / 20 / 50 a page; it starts over when the tab, a filter or the page size changes |
| [motion-is-small-quick-and-shared](context_decision.md#motion-is-small-quick-and-shared) | the page rises in; the first load is a `ListSkeleton`; the rows fade in once |
| [every-page-has-a-mobile-story](context_decision.md#every-page-has-a-mobile-story) · [a-page-story-has-its-shells-gutter](context_decision.md#a-page-story-has-its-shells-gutter) | a **Mobile** story right after Default; the stories lost Storybook's `padded` layout |
| not applied | [a-table-sorts-from-its-headings](context_decision.md#a-table-sorts-from-its-headings) — `RestockRequestListRequest` has no sort, so no heading sorts. ⚠ My reading, not asked: the date range stays on *Semua tanggal*. [the-quick-ranges-are-days-then-months-then-years](context_decision.md#the-quick-ranges-are-days-then-months-then-years) sets *1 bulan terakhir* for the dated reports, and a work list that opened on a window would hide an old restock still in flight |
| unchanged | the columns and their order, the five status tabs and *Semua Status*, the filters in the URL, the row's ⋯ by status, the value as goods plus shipping |
| the stub | Storybook's `OwnerStockStat` gave *Masuk 0* for every team but the figured one, beside a restock in flight. Another team's in-flight figures now come from its ongoing and arrived restocks (`restockInFlight`), so the cards agree with the rows |
| e2e | *Restock requests page renders for root* accepts the table or the empty hint — a fresh database shows the hint now |

## the-restock-list-leads-with-its-references

> Owner, in chat (2026-10-31): *"dimulai dari referensi di mana order id dan resinya copyable, untuk resi kemungkinan bisa
> sangat panjang, jadi harus ada pembatasan tapi juga harus ada cara lihat fullnya, dilanjutkan pemasok, gudang, produk,
> total, pengiriman, status, tgl dibuat, tgl diterima, dan aksi"*.

```
Referensi                    Pemasok    Gudang   Produk   Total   Pengiriman  Status    Dibuat         Diterima        Aksi
Faktur INV/2026/10/1001 ⧉    PT Sumber  Gudang   3 produk  Rp …   [JNE]       Dalam P.  29 Okt 13:05   —               ⋯
Resi   JNE-CGK-2026091… ⧉    [Shopee] … Pusat    SKU …                                  oleh Rina
           └ under the pointer: JNE-CGK-20260911-0000111122-REG
```

| | |
| --- | --- |
| the order | **Referensi · Pemasok · Gudang · Produk · Total · Pengiriman · Status · Dibuat · Diterima · Aksi**, the owner's |
| Referensi | the store's order number (*Faktur*, the restock's `invoice_ref_id`) over the tracking number (*Resi*), each labelled and each a `CopyText` — a click copies it and never opens the restock. A dash when the restock has neither |
| a long reference | cut at **10rem** with an ellipsis; a **tooltip** shows it whole under the pointer or the focus — only while it is cut. The copy is always the whole value. `CopyText` gained the `maxW` that does this, so any screen can cap a long value the same way. ⚠ My reading, not asked: the order number is capped like the tracking number, since both share the cell |
| Gudang | the column was *Tujuan*; it says *Gudang* now. Still the shared `TeamItem` |
| Total | the column was *Nilai*; still goods plus shipping ([the-couriers-charge-stays-out-of-total](../../business/inventory/restock_decision.md#the-couriers-charge-stays-out-of-total)) |
| Dibuat | a column of its own: the date, and *oleh …* under it — as *Diterima* has always been |
| the restock's own #id | ⚠ no longer on the row — the owner's list does not name it. The row opens the restock and the search finds a number. It was the *Restok* column's first line |
| what it replaces | the column order of [the-restock-list-follows-the-screen-rules](#the-restock-list-follows-the-screen-rules), and its *Restok* column (*#501* over *when · by whom*) |
| unchanged | the phone's block — it still leads with *#501* and its status, and carries no reference |
| the fixture | restock 504's tracking number runs long (`JNE-CGK-20260911-0000111122-REG`), so the cut shows in Storybook |

🔄 **2026-12-24** — *Referensi* is two columns now, *Pengiriman* and *Order ID*, after the warehouse; the whole order is
[the-restock-lists-columns](#the-restock-lists-columns). The number is back on the row, first.

## the-restock-statistics-count-transactions-under-the-tabs

> Owner, in chat (2026-10-31): *"untuk statistiknya adalah di bawah tab status … untuk statistik di semua status adalah
> total dan per status, dimana data per cardnya adalah transaksi, compact jumlah stok dan compact nilai stoknya, untuk di
> tab status ada transaksi, jumlah barang, jumlah sku, nilai barang, ongkir cod, nilai transaksi"*; on the transfer /
> ShopeePay split of the old screen, *"sistem baru belum tau akan dibuat seperti apa, saranmu?"*. Then: *"jumlah transaksi
> yang penting"*, *"ongkir cod itu biaya kurir yang dibayar oleh gudang, jadi cuma 1 kartu"*, and on shutting it as the
> order list does, *"kita tutup saja"*.

```
Semua Status · Dalam Perjalanan · Tiba · Diterima · Hilang · Dibatalkan
[📊 Statistik ⌄]                                                       ← shut on every visit

Semua Status                                                                          ⚠ 1
[Total          ] [Dalam Perj.   ] [Tiba           ] [Diterima       ] [Hilang  ] [Dibatalkan]
 48 transaksi      4 transaksi      2 transaksi      39 transaksi
 1,2rb pcs · Rp 24,5jt  …

a status (Diterima)
[Transaksi] [Jumlah barang] [Jumlah SKU] [Nilai barang] [Ongkir COD          ] [Nilai transaksi   Rincian ›]
 39          702 pcs         110           Rp 13.338.000  Rp 104.000             Rp 14.196.000
                             produk yang   ...            dibayar gudang ke      barang + ongkir
                             berbeda                      kurir
                                                                                 └ per akun pembayar
                                                                                   BCA Operasional [BCA]  26 · Rp 9.464.000
                                                                                   ShopeePay Melati [ShopeePay] 13 · Rp 4.732.000
```

| | |
| --- | --- |
| where | under the status tabs, behind a **Statistik** button — the order list's, shut on every visit, page state only ([the-statistics-are-shut-and-read-when-opened](order_list_decision.md#the-statistics-are-shut-and-read-when-opened)). Opened, it follows the tab |
| Semua Status | the **total**, then one card per status with its badge. A card is led by its **transaction count**; the units and the value are under it, compact (*1,2rb pcs · Rp 24,5jt*) |
| a status | six cards, whole figures: **Transaksi**, **Jumlah barang** (pcs), **Jumlah SKU** (different products, not lines), **Nilai barang**, **Ongkir COD**, **Nilai transaksi** |
| Ongkir COD | ONE card: what the warehouse paid the courier at the door. It is outside Nilai transaksi ([the-couriers-charge-stays-out-of-total](../../business/inventory/restock_decision.md#the-couriers-charge-stays-out-of-total)), so its line says who paid it and Nilai transaksi's says *barang + ongkir* |
| transfer or ShopeePay | **Rincian ›** on Nilai transaksi ([a-breakdown-opens-from-rincian](context_decision.md#a-breakdown-opens-from-rincian)) opens the value **per paying account** — the account's name, its provider badge (a bank is a transfer, ShopeePay an e-wallet) and its transaction count. A dialog on a desktop, a bottom sheet on a phone. My recommendation, accepted without objection: every restock already names its paying account, so no new concept is needed |
| a card | controls nothing — the tab above chooses the status |
| ⚠ sample | nothing in the contract counts a team's restocks by status: every figure is a SAMPLE, steady per team, that does not follow the filters (`summarySample.ts`); the accounts in the breakdown are the team's real operational ones, the split over them invented. Two marks, `summary` and `payments` (`pages/restock-selling/pending.ts`) |
| what it replaces | the two in-flight cards of [the-restock-list-follows-the-screen-rules](#the-restock-list-follows-the-screen-rules) — *Masuk* and *Nilai barang masuk*, which were real (`OwnerStockStat`) and followed the warehouse filter alone. Their hook (`useRestockOngoing`) and the stub's in-flight figures went with them; *Dalam Perjalanan* and *Tiba* say the same, split |
| the tab | bold when picked — for every screen, [a-selected-tab-is-bold](context_decision.md#a-selected-tab-is-bold) |
| `formatCountCompact` | new in `lib/money.ts` — a count on the compact rupiah's scale (*1,2rb*), so units and value read alike |

✅ **Built 2026-11-16** — the cards and Rincian are real: `RestockRequestService.RestockSellingStat` counts the team's restocks through the list's own predicate (`restockListScope`, the status cleared on a copy — the tab picks the pile) and the raising side only (`team_id`; no warehouse role), per status and in all — restocks, the pieces ordered, the different products (the total's over every status at once), Nilai barang, the freight, Ongkir COD outside Nilai transaksi — and per status × paying account. Read only while Statistik is open (`useRestockSellingStat`, enabled by it), then following every filter; a tab change reads nothing. Rincian names each account by id (`useFinancialAccountsByIds`), an archived one included, and a restock with no account named is a row of its own (*not asked — the build's default*), so the rows add up to the card. `summarySample.ts` and the `summary` / `payments` marks are gone (the page keeps `export` and `cancelReview`, now its ⚠ 1 and 2). Pinned by `restock_selling_stat_test.go` and the stories `Shut, then counted`, `Per tab`, `Follows a filter`, `Rincian per account` ([rpc.md](../../services/inventory_service/rpc.md#restocksellingstat--the-selling-lists-statistics-built-2026-11-16)).

## the-statistics-button-ends-the-tab-row

> Owner, in chat (2026-10-31): *"apa ada desain lain buka tutup statistik? kurasa banyak ruang kosong"* — offered the
> button at the end of the tab row (A), a one-line summary while shut (B) and the button in the header (C): *"A, tapi
> dimobile akan masalah"*.

```
before                                               now — a desktop
Semua Status · Dalam Perjalanan · …                  Semua Status · Dalam Perjalanan · …          [📊 Statistik ⌄]
[📊 Statistik ⌄]                    ← its own row    ────────────────────────────────────────────────────────────
[cards]                                              [cards]

now — a phone
[⌕ Cari restok, resi, …] [⚙ Filter] [📊]             ← the icon lights in the main tone while open
Semua Status · Dalam Perjalanan · Tiba · Dite→       ← the tabs scroll sideways, as before
[cards]
```

| | |
| --- | --- |
| a desktop | the button — icon, *Statistik*, chevron — at the **right end of the tab row**, level with the tabs. The row's grey rule runs under both; the picked tab's underline still lands on it |
| a phone | an **icon button beside Filter**, in the search row (`FilterBar`'s `actions`) — six tabs already scroll sideways there, and a button pinned to that row would cover them. While open it is drawn in the main tone. My answer to *"dimobile akan masalah"*, not asked back |
| unchanged | shut on every visit, page state only, nothing read until opened; the cards still open under the tab row |
| `aria-expanded` | on the button, both shapes — it opens a region |
| the order list | asked whether it follows: *"samakan"* — it does, and the button is a rule for every list now, [a-statistics-button-ends-the-tab-row](context_decision.md#a-statistics-button-ends-the-tab-row), drawn by the shared `StatsToggle` |

## the-restock-list-exports-and-filters-by-courier

> Owner, in chat (2026-10-31): *"restok ada filter pengiriman dan export"*.

```
Restok                                                  [⬇ Ekspor ⚠1] [+ Restok Baru]
[⌕ Cari …] [Semua gudang ⌄] [Semua kurir ⌄]⚠2 [Siapa saja yang membuat ⌄] [… menerima ⌄] [Dibuat · …]

on a phone
Restok                                                              [⬇] [+]
[⌕ Cari …] [⚙ Filter] [📊]           ← the courier is in the sheet, after the warehouse
```

| | |
| --- | --- |
| Ekspor | an outline button with its icon, left of *Restok Baru* — the order list's pair; on a phone both are their icons ([a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon)). The list as a file, as the order list's ([one-export-is-the-list-as-a-file](warehouse_order_list_decision.md#one-export-is-the-list-as-a-file)) |
| the courier | `ShipmentChannelSelect` — the picker the restock form names a courier with, live couriers, cleared back to any — after the warehouse filter. Kept in the URL (`courier`), counted on the phone's Filter button, taken back by *Hapus filter* |
| ⚠ export | `dropped`: restock has no export RPC (the order list's is `OrderExport`, a server stream ending in a file link). The click says *Ekspor restok belum tersedia.* rather than doing nothing |
| ⚠ courier | `dropped`: `RestockRequestListFilter` has no shipment channel, so the pick is held and the rows do not move; *nothing matches* is not said for it |
| the marks | numbered by where they sit — Ekspor 1, the courier 2, then the statistics 3 and the payments 4 |

✅ **Built 2026-11-16** — the COURIER half: `RestockRequestListFilter.shipment_id` (11) narrows the list on the server (`shipment_id = ?` inside the list's one predicate, `restockListScope`), the page sends the picker's pick, the rows and the pager follow it, *nothing matches* is said for it, and its ⚠ mark is gone — the marks now read Ekspor 1, the statistics 2, the payments 3. A restock that names no courier is listed only under *Semua kurir* (no pick asks for one without). Ekspor stays `dropped`. See [the list's predicate](../../services/inventory_service/rpc.md#restockrequestlist--one-predicate-the-courier-and-each-date-its-own-column-built-2026-11-16).

✅ **Built 2026-11-16** — the EKSPOR half: the button writes the list as a file — `RestockRequestService.RestockRequestExport`, a server stream over the list's own predicate (`restockListScope`) with the filter the rows were asked with (the tab, the courier and every other filter), the restocks this team raised, every page in the list's order, the screen's columns (Order ID · Resi · Pemasok · Gudang · Produk · Total · Kurir · Status · Dibuat · Dibuat oleh · Diterima · Diterima oleh — *not asked, the build's default* within [a-report-export-is-the-whole-view-as-a-file](context_decision.md#a-report-export-is-the-whole-view-as-a-file)), `.xlsx`, ending in an expiring link to a private `TABLE_EXPORT` document; its progress on the button, and the ⚠ mark and its toast gone — the marks now read the cancel check alone, ⚠ 1. Selling roles only, no warehouse role ([the-warehouse-sees-the-cod-it-paid](#the-warehouse-sees-the-cod-it-paid)). ⚠ **It removes a button a monitor saw:** while it was marked, the admin team monitoring the team saw Ekspor; an export stores a file, so its RPC is not a read and the button is now HIDDEN while monitoring, as the order list's — REQUIRED by [monitoring-keeps-what-only-reads](context_decision.md#monitoring-keeps-what-only-reads). See [rpc.md](../../services/inventory_service/rpc.md#restockrequestexport--the-selling-list-as-a-file-built-2026-11-16).

## a-restock-cancel-warns-it-will-be-checked

> Owner, in chat (2026-10-31): *"untuk cancel order kasih warning akan diperiksa katanya"*.

```
┌ Batalkan Restok #501 ─────────────────────────────── × ┐
│ Restok ini masih dalam perjalanan. Setelah dibatalkan, │
│ tidak bisa dibuka lagi.                                │
│ ┌──────────────────────────────────────────────────┐   │
│ │ ⚠ Pembatalan restok akan diperiksa.               │   │  ← warning tone, before the question
│ └──────────────────────────────────────────────────┘   │
│ Apakah uangnya kembali? *   ○ Ya …   ○ Tidak …         │
│                       [Simpan Restok] [Batalkan Restok] │
└─────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the warning | a Chakra `Alert` in the warning tone, at the top of the dialog's body — *Pembatalan restok akan diperiksa.* — before the money question and the confirm |
| where | `CancelRestockDialog` in `SellingRestockActions`, so the list's row menu and the selling detail's header both say it |
| what it does not say | who checks a cancellation, or how — nothing on this screen does that; the sentence only warns |
| pinned by | `CancelFromTheRowAsksAboutTheMoney` reads it |
| ⚠ my reading | *"cancel order"* read as the restock's **Batalkan** — this conversation is on the restock list. The sales order's cancel is unchanged |
| ⚠ marked *(2026-10-31)* | owner: *"taruh di unimplemented juga khusus ini"* — nothing checks a cancellation, so the warning carries a `missing` mark (`cancelReview`): the restock list numbers it 5, after its other four; the selling detail gained a pending list of this one entry, its strip shown only while the restock can still be cancelled. `SellingRestockActions` takes the mark as `cancelReviewMark`, so each screen numbers it in its own list |

🔄 *(2026-12-09)* **A cancel is just a cancel — the warning goes — owner A**, as recommended. Owner (Heri), `revamp_dev`'s desktop chat: *"why it complicated ? who cancel it ? if restock cancel isnt it just cancel"*, then *"cancel is just cancel, not diperiksa"* and *"A"* — to *"5 of 7: what a restock cancel does. **A** (recommended): just cancel — remove the "akan diperiksa" warning and its pending mark, and keep the one question, did the money come back? Yes returns the whole amount to the account, and no returns nothing. **B**: just cancel, and the money always comes back in full, with no question. **C**: just cancel, with no money question."* **The verdict:** reverses this entry's warning and its 2026-10-31 mark. `CancelRestockDialog` says what it always said (*Restok ini masih dalam perjalanan. Setelah dibatalkan, tidak bisa dibuka lagi.*) and asks *Apakah uangnya kembali?* — no *Pembatalan restok akan diperiksa*, no `cancelReview` mark on the restock list or the selling detail; nobody reviews a cancel. A partial or over-refund is not handled (the team answers yes or no). The owner's acceptance note `cancel-restock-is-still-to-be-checked` (`docs/acceptances/inventory/restock.md`) is his to reword — reported, not edited.

✅ **Built 2026-12-09** (#345) — `CancelRestockDialog` (`features/restock/SellingRestockActions.tsx`) draws no warning now: its message and *Apakah uangnya kembali?* only (`restock-cancel-review` is gone); the `cancelReviewMark` prop is gone from `SellingRestockActions`, `SellingRestockRowMenu` and `SellingRestockRowDots`. Both pending lists are empty — `pages/restock-selling/pending.ts` and `pages/restock-selling-detail/pending.ts`, `PendingId = never` as the rack detail's list — so neither page draws a pending strip (the mount stays for the next part built ahead of the system); `restock.cancel.review` and both pages' `pending.cancelReview` keys are gone from en + id. Nothing on the server changed. Pinned by the stories *Cancel* (RestockSelling/Actions), *Cancel, no check warned* (RestockSellingDetail/Actions) and *Shut, then counted* (RestockSelling/Statistics: no strip). The owner's acceptance note `cancel-restock-is-still-to-be-checked` (`docs/acceptances/inventory/restock.md`) still names the warning — his to reword, not edited.

🔄 *(2026-12-10)* **The acceptance note is reworded — owner A.** `docs/acceptances/inventory/restock.md`'s *## Warnings* note is now [cancel-restock-is-yes-or-no](../../acceptances/inventory/restock.md#cancel-restock-is-yes-or-no) (was `cancel-restock-is-still-to-be-checked`): the cancel asks *did the money come back?*, a part or over-refund is not handled, nobody reviews a cancel. Cancel givens 62–66 link to it as *⚠ yes or no only*; their thens are unchanged.

🔄 *(2026-12-21)* **No *will be checked* warning** — the dialog warns that a cancelled restock cannot be brought back, under its identity card ([a-restock-cancel-warns-it-cannot-be-undone](#a-restock-cancel-warns-it-cannot-be-undone)).

## a-phone-restock-is-four-lines

> Owner, in chat (2026-11-02): *"restok mobile terlalu compact dan banyak kurang bagus, ada ide?"* — offered three lines led
> by the supplier, then: *"[referensi] perlu, karena itu adalah yang paling utama"*; and on using it for every list, *"untuk
> semua, tapi lihat di sini dulu mungkin aku berubah pikiran"*.

```
before — seven lines of one weight, tight          now — four lines, one leads
#501 [Dalam Perjalanan]                  ⋯         ┌──────────────────────────────────────────┐
29 Okt 14:43 · oleh Ani Rahayu                     │ Faktur INV/2026/10/1001 ⧉   Rp 2.080.000 │  ← bold
PT Sumber Makmur +1 pemasok lain                   │ Resi JNE0123456789 ⧉              64 pcs │
[Shopee] Sumber Makmur Official                    │ PT Sumber Makmur · Gudang Pusat          │
▣ Gudang Pusat                                     │ [Dalam Perjalanan] 29 Okt 14:43 · Ani  ⋯ │
3 produk · 64 pcs                                  └──────────────────────────────────────────┘
SKU-BERAS-5K +2 lainnya       Rp 2.080.000
```

| line | |
| --- | --- |
| 1 | **the reference leads** — the store's order number, labelled *Faktur*, bold and copyable — and the **value** on the right, bold. No invoice: the restock's own *#501* |
| 2 | *Resi* and the tracking number, copyable — both references cut at 9.5rem with the whole in a tooltip ([the-restock-list-leads-with-its-references](#the-restock-list-leads-with-its-references)); a dash when there is none — and the **pieces** on the right, under the value they make |
| 3 | the supplier (with *+N pemasok lain*) · the warehouse, quiet, one line, cut when long; *Belum terhubung ke pemasok* when the lines name none |
| 4 | the status, a *kurang N* beside it, when it was raised and by whom, and the ⋯ |
| room | 16px inside a block, 8px between lines, 12px between blocks — it was 12, 6 and 8 |
| gone from the block | the store, the SKU line, the warehouse icon, *oleh* — all the detail page's, a tap away |
| ⚠ every list | the owner means it for every phone list, **after looking at it here** — not applied elsewhere yet |

🔄 *(2026-12-21)* **The four lines are gone** — the selling restock is the warehouse's card on a phone ([a-phone-selling-restock-card-mirrors-the-warehouses](#a-phone-selling-restock-card-mirrors-the-warehouses)).

## the-restock-detail-follows-the-screen-rules

> Owner, in chat (2026-11-02): *"sekarang inisiasi restock selling detailnya"* — start the screen from the rules every
> screen follows, before deciding anything about it.

```
a phone                                          the Products tab, a phone
┌──────────────────────────────────────┐        ┌──────────────────────────────────────┐
│ ←  #501  [Dalam Perjalanan]       ⋯  │ sticky │ [img] Beras Pandan Wangi 5kg          │
└──────────────────────────────────────┘        │       SKU-BERAS-5K                    │
Info · Produk · Riwayat                          │ PT Sumber Makmur                      │
Pengiriman                                       │ [Tokopedia] Sumber Makmur Store       │
  Resi  JNE0123456789 ⧉                          │ 10 × Rp 65.000            Rp 650.000  │
Pembayaran                                       │ Datang 9 · Baik 7                     │
  Faktur INV/2026/09/0412 ⧉                      │ Rusak 2 · Rp 132.333 · Karung sobek   │
                                                 │ Hilang 1 · Rp 66.167                  │
                                                 └──────────────────────────────────────┘
```

| rule | applied |
| --- | --- |
| [the-phone-header-is-one-row](context_decision.md#the-phone-header-is-one-row) | the phone header — back, the number, the status, the actions — **stays** while the page scrolls, on an opaque ground. It was one row already, and scrolled away |
| [a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon) | its actions are their icons, past two one ⋯ — ongoing's three fold, arrived's *Ubah Baris* is its pencil. It was a ⋯ for one action too. `SellingRestockActions` gained the `compact` variant, drawn by `CompactActions` |
| [a-phone-reads-each-line-as-a-block](context_decision.md#a-phone-reads-each-line-as-a-block) | on a phone each product line is a block: the product, where it was bought, *10 × Rp 65.000* beside the line's total, *Datang · Baik* once counted, each problem with its worth and note, the line's note in words. It was a nine-column table scrolling sideways |
| [one-context-per-column-and-never-three-lines](context_decision.md#one-context-per-column-and-never-three-lines) | the product cell is two lines — the line's note is an icon at its end, its words in its name and tooltip; a problem cell is two lines — the count, then its worth with the warehouse's note beside it, cut when long. Both were three |
| [a-table-row-lights-up](context_decision.md#a-table-row-lights-up) | a product row lights up under the pointer, every cell |
| references | the invoice and the tracking number are copyable — as on the list ([the-restock-list-leads-with-its-references](#the-restock-list-leads-with-its-references)) — cut to their column, whole in a tooltip |
| [motion-is-small-quick-and-shared](context_decision.md#motion-is-small-quick-and-shared) | the page rises in; a first load is the page's shape (`ListSkeleton`), not a spinner |
| [every-page-has-a-mobile-story](context_decision.md#every-page-has-a-mobile-story) · [a-page-story-has-its-shells-gutter](context_decision.md#a-page-story-has-its-shells-gutter) | a **Default** and a **Mobile** story first; the stories lost Storybook's `padded` layout |
| [nothing-runs-past-a-phones-edge](context_decision.md#nothing-runs-past-a-phones-edge) | the Mobile story and the product blocks are checked at 320px |
| the name | *Restok #501*, *Kembali ke Restok* — the list is *Restok* now ([the-restock-list-follows-the-screen-rules](#the-restock-list-follows-the-screen-rules)); it said *Permintaan Restok* |
| not applied | the order and product pages read as **sections under a nav** (`Section`, `SectionNav`); this page keeps its **vertical tabs** — that is a layout to choose, not a rule. Its desktop header does not stay: only the phone's is a rule |
| unchanged | the three tabs and what each holds, the actions by status, the courier's charge on its own card once accepted, the cancel warning and its mark |

## the-restock-detail-is-the-product-pages-shape

> Owner, in chat (2026-11-02), after [the-restock-detail-follows-the-screen-rules](#the-restock-detail-follows-the-screen-rules):
> *"kalau menggunakan yang sesuai dengan produk detail, untuk restok id tidak penting ditampilkan, kembali cuma icon saja,
> yang utama di restok adalah order id dan resi … halaman jadi 1 dan tidak dipisah berdasarkan tab, di kiri itu cuma jadi
> navigasi saja"*.

```
┌ ▸ Kiriman    ┐   ←  Order ID INV/2026/09/0412 ⧉  [Diterima] [kurang 1]      [✎ Ubah] …
│   Pembayaran │      Resi SCP5544332211 ⧉
│   Ongkir COD │   ┌ 🚚 Kiriman ───────────────────────────────────────────┐
│   Produk     │   │ Tujuan · Kurir · Foto label · Dibuat · Tiba           │
│   Catatan    │   ┌ 👛 Pembayaran ── Dibayar dari · Subtotal · Ongkir · Total
└   Riwayat    ┘   ┌ 🤝 Ongkir COD (once accepted) ┌ 📦 Produk ┌ 📝 Catatan ┌ 🕘 Riwayat
```

| | |
| --- | --- |
| one page | **every section on one page**, in order — Kiriman, Pembayaran, Ongkir COD (only once accepted), Produk, Catatan, Riwayat — each a `Section` card. It was three tabs: Info, Produk, Riwayat |
| the left | only the **navigation** (`SectionNav`): a click scrolls to the section and it blinks ([a-nav-jump-blinks-where-it-lands](context_decision.md#a-nav-jump-blinks-where-it-lands)); the one being read is lit (`useScrollSpy`). On a phone its chips stick at the top |
| the title | **the order id**, copyable, with **the tracking number under it**, copyable — as a product's name over its SKU (`RestockTitleRow`). With no order id the tracking number leads; with neither, *Restok #501* |
| the restock's number | not shown — it was the title, *Restok #501* |
| back | its **icon** alone — it was *← Kembali ke Restok* above the title |
| sticky | once the title scrolls away the same row sticks, small, its actions as icons (`ProductStickyStrip`, `useStickyTitle` — the product page's). The phone's own sticky header of [the-restock-detail-follows-the-screen-rules](#the-restock-detail-follows-the-screen-rules) went with the tabs |
| the facts | the order id and the tracking number are not repeated in the sections — the title holds them; the label's photo stays in Kiriman. The facts are the shared `Fact`. *Biaya kurir di pintu* is titled **Ongkir COD**, the owner's word for it ([the-restock-statistics-count-transactions-under-the-tabs](#the-restock-statistics-count-transactions-under-the-tabs)) |
| unchanged | the product lines (rows that light up, two-line cells, blocks on a phone), the actions by status, the cancel warning and its mark, the timeline |
| e2e | `restock.spec` opens a section from the nav (`section-nav-<key>`), not a tab |

## the-store-reference-is-the-order-id

> Owner, in chat (2026-11-02): *"aku tidak setuju istilah faktur karena tidak familiar di sini"* — and throughout, *"order id
> dan resi"*.

| | |
| --- | --- |
| the word | the store's reference on a restock (`invoice_ref_id`) is **Order ID**, in both languages — what a buyer reads off the marketplace. *Faktur* (en *Invoice*) is gone |
| where | the list's Referensi column and its phone block, the detail's title, the search's placeholder (*Cari restok, resi, order ID, atau SKU*) |
| what it replaces | the label *Faktur* in [the-restock-list-leads-with-its-references](#the-restock-list-leads-with-its-references) and [a-phone-restock-is-four-lines](#a-phone-restock-is-four-lines) |
| not yet | the restock **form** still asks *Nomor invoice atau pesanan* — its pass comes next |

## the-title-is-the-reference-alone

> Owner, in chat (2026-11-02): *"untuk judul ada order ID dan resinya keliatan jelek, karena order id opsional mungkin nanti
> bisa kosong? gimana?"* — answered with this, built for the owner to look at.

```
before                                              now
←  Order ID INV/2026/09/0412 ⧉  [Diterima]          ←  INV/2026/09/0412 ⧉  [Diterima]
   Resi SCP5544332211 ⧉                                Resi SCP5544332211 ⧉

no order id                                         ←  SCP5544332211 ⧉  [Diterima]      ← the tracking number, alone
```

| | |
| --- | --- |
| the title | the reference's **value alone**, large and copyable — no *Order ID* before it, as a product's name has no *Nama* |
| the line under it | *Resi* and the tracking number, labelled, small — only when the title is the order id |
| no order id | it is optional: the **tracking number** heads the row alone, in its monospace face, and there is no second line repeating it. Neither: *Restok #501* |
| what it replaces | the label before the title in [the-restock-detail-is-the-product-pages-shape](#the-restock-detail-is-the-product-pages-shape) |
| pinned by | `OnePageLedByTheOrderId`, `WithNoOrderIdTheTrackingNumberLeads` (the stub's `patchRestock` empties 501's order id) |

🔄 *(2026-12-21)* **The title is the restock's number**; the order id and the resi are pills under it ([a-restocks-title-is-its-number](#a-restocks-title-is-its-number)).

## payment-is-a-receipt-on-the-right

> Owner, in chat (2026-11-02): *"pembayaran terlalu kurang desainnya buat lebih kecil saja taruh kanan"*.

```
a wide screen (xl)
nav │ title                                            │
    │ ┌ Kiriman ───────────────────┐  ┌ Pembayaran ───────┐
    │ ┌ Produk ────────────────────┐  │ Dibayar dari       │
    │ ┌ Catatan ───────────────────┐  │ BCA Operasional    │
    │ ┌ Riwayat ───────────────────┐  │ ────────────────── │
    │                                 │ Barang  Rp 2.060.000│
    │                                 │ Ongkir     Rp 20.000│
    │                                 │ ────────────────── │
    │                                 │ Total   Rp 2.080.000│
    │                                 └────────────────────┘
    │                                 ┌ Ongkir COD (accepted)┐
```

| | |
| --- | --- |
| the card | small, a **receipt**: *Dibayar dari* and the account, a rule, each line with its label left and its figure held right, a rule, the **total** bold. It was a two-column grid of facts and right-aligned *Subtotal: Rp …* lines |
| where | a **20rem column on the right** from `xl`, as the product page's side cards — Pembayaran, and **Ongkir COD** under it once accepted (money beside money; my reading, not asked). Below `xl`, one column in the nav's order |
| the nav | scrolling lights only the main column while the money sits beside it; a click still jumps to Pembayaran |

## the-timeline-is-not-a-card-in-a-card

> Owner, in chat (2026-11-02): *"riwayat jangan card di dalam card, lebur cardnya"*.

| | |
| --- | --- |
| the rule | never a card inside a card — the timeline's section is the card; `RestockTimeline` takes `bare` and draws its steps alone, as `OrderLedgerPanel` does. The warehouse's detail still draws its own card |
| found with it | without its card to clip it, a step ran past a 320px screen — the person's column refused to shrink and the move did not wrap. Both give way now (`nothing-runs-past-a-phones-edge`) |

## the-notes-are-one-per-writer

> Owner, in chat (2026-11-02): *"bagaimana catatan bisa disimpan? cuma 1?"*, then, on the old screen's three — the
> restock's, the warehouse's and the system's — offered this: *"1. boleh"*; on when the warehouse writes, *"harusnya mulai
> dari tiba, tapi aku tidak punya hak untuk memutuskannya, untuk sekarang buat unimplemented saja"*.

```
┌ Catatan ─────────────────────────────────────────┐
│ [Penjual]  Ani Rahayu · 29 Okt 13:05 ⚠2           │   the selling team's — real; who and when derived
│ Urgent, untuk sale 10.10                          │
│ ───────────────────────────────────────────────── │
│ [Gudang] ⚠3                                       │   the warehouse's — no field yet
│ Belum ada catatan dari gudang.                    │
└───────────────────────────────────────────────────┘
┌ Riwayat ⚠4 ──────────────────────────────────────┐   the system's voice
│ Diubah · Ani · 30 Okt      ← should say what changed: "Beras 10 → 12 pcs"
└───────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| one per writer | the **selling team's** note and the **warehouse's** note, each its own block under its team badge — one writer each, so neither replaces the other's |
| the system | **not a third note**: the Riwayat already says every move, who and when — a system note would say it twice. What it lacks is an edit's content: its row should say what changed |
| the selling note | real (`restocks.note`), with **who and when** beside it — ⚠ `derived`: nothing stores the note's own author or time, so it is the restock's last raise or edit, which may have changed only a line |
| the warehouse note | ⚠ `missing`: no field holds it — the block is shown with *Belum ada catatan dari gudang.* When it may be written is **not decided**: the owner leans to *from the box's arrival* (*Tandai Tiba*), and says the call is not theirs to make. Not raised as a business question here |
| the Riwayat | ⚠ `missing`: the server writes an edit's row as *edited* and nothing more. The bare word is no longer shown on the row (the title already says it); when the server says what changed, the row shows it as it does in Storybook's arrived edits |
| the strip | the page's not-implemented strip is now always shown — four parts: the cancel check, the note's author, the warehouse note, an edit's content |
| backend needed | a warehouse note on the restock with its author and time; the selling note's author and time; an edit's trail row naming what changed |

✅ **Built 2026-11-16** — the Riwayat's edit content: the server keeps what an edit changed, field by field
([edits-are-in-the-same-trail](../../business/inventory/restock_decision.md#edits-are-in-the-same-trail)), and the edit's row
draws it under itself, one line per thing — *Kopi Arabika 250g · 10 → 12 pcs · “extra stock”*, *Ditambah Teh Melati
100g × 3 · …*, *Resi A → B* (`features/restock/RestockEditChanges.tsx`). On the warehouse's page without the price, totals,
supplier, store, account, Order ID and shipping ([the-warehouse-reads-the-box-not-the-purchase](#the-warehouse-reads-the-box-not-the-purchase)).
The `trailChanges` mark is gone from both detail pages; an edit written before has nothing stored and shows who and when,
as before.

✅ **Built 2026-11-16** — the selling note's own writer and time: the server keeps who last wrote `restocks.note` and when
(inventory `00050`, `RestockRequest.note_by_user_id` / `note_at_unix` / `note_by_is_override`) — stamped by the raise, and by an
edit or a note set only when it changes the note, never by an edit of a line. The Catatan head reads them on both restock
pages and in the list's dialog (`SellingNoteHead`), with the *by Root team* badge for an override; the `sellingNoteBy` mark
is gone from all three. A note written before has no writer stored: the restock's last raise or edit stands in, as before,
and says so (*perubahan terakhir restok — penulis catatan ini tidak tercatat*, `restock-detail-note-selling-by-fallback`)
— nothing is invented. Spec: [rpc.md](../../services/inventory_service/rpc.md#the-selling-note--its-own-writer-kept-in-any-status-built-2026-11-16).

✅ **Built 2026-11-16** — the warehouse's note on the restock with its author and time: kept by the server
([the-warehouse-writes-its-own-note](#the-warehouse-writes-its-own-note)), and read on the selling team's page and in the
list's Catatan dialog under the warehouse's badge with who and when (`WarehouseNoteBlock`,
`restock-detail-note-warehouse-by`), never written there; the `warehouseNote` marks (`missing`) are gone from both. When it
may be written is still not decided — nothing refuses a status. The selling note's stand-in for an old note never reads the
warehouse's write as the restock's last edit.

🔄 **2026-12-01** — the two blocks become ONE timeline of many notes, each under its team's badge with writer and time, the last added on top; the `note*` / `warehouse_note*` columns leave `restocks` for `restock_notes` ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)).

✅ **Built 2026-12-01 (#210)** — the two one-note blocks are ONE timeline (`RestockNoteTimeline`, [a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)): both teams' notes, the last added on top, each under its team's badge with its writer and time; a note kept before its writer was reads *penulis tidak tercatat* at the raise's time. The stand-in by-line (*perubahan terakhir restok — …*) and the blocks' test ids are gone. Pinned by `TheNotesAreOneTimeline`, `AnOldNotesWriterIsNotRecorded` and the component's *Read ·* stories.

## the-list-opens-the-notes-in-a-dialog

> Owner, in chat (2026-11-02): *"di listnya aku ingin ada modal menampilkan catatannya atau dialog bukan modal di aksi,
> bisa edit juga"*.

```
row ⋯                          ┌ Catatan Restok ─────────────────────────── × ┐
  ✎ Ubah                       │ INV/2026/10/1001                              │
  ⊘ Batalkan                   │ [Penjual]  Ani Rahayu · 29 Okt 13:05 ⚠6       │
  ⊠ Tandai Hilang              │ ┌───────────────────────────────────────────┐ │
  📓 Catatan  ─────────────▶   │ │ Untuk promo 10.10                          │ │
                               │ └───────────────────────────────────────────┘ │
                               │                                       17/1000 │
                               │ ───────────────────────────────────────────── │
                               │ [Gudang] ⚠7  Belum ada catatan dari gudang.   │
                               │                       [Batal] [Simpan Catatan] │
                               └───────────────────────────────────────────────┘
```

| | |
| --- | --- |
| where | the list row's ⋯ — **Catatan**, last, with its icon, in **every status**; so every row has a ⋯ now (it was none on a record). The restock's page does not offer it: its Catatan section is the same notes |
| what opens | a **dialog** (`RestockNotesDialog`, `features/restock`): its title, the restock's reference under it, both notes one per writer ([the-notes-are-one-per-writer](#the-notes-are-one-per-writer)) — the blocks are `RestockNotes`' own, moved to `features/restock` since two screens show them |
| edit | the selling team's note is a textarea **while the restock is on its way** — an example in it (`every-form-field-shows-an-example`), *n/1000* under it (`a-limited-field-shows-its-count`), *Simpan Catatan* until nothing changed. Once arrived the head of a restock is closed, its note with it: read, with the reason under it |
| how it saves | it reads the stored restock (not the list's row) and sends it back **exactly as stored with only the note changed** — the update replaces every field and line, as the edit form sends a locked header. No money moves, so no money event |
| the warehouse's note | read only, marked — nothing stores it ([the-notes-are-one-per-writer](#the-notes-are-one-per-writer)) |
| the marks | the list's pending list gains the two note marks (6, 7), the dialog carrying them |
| what it replaces | *"a record has no menu at all"* — accepted, lost and cancelled rows have Catatan alone |

🔄 **2026-12-01** — the dialog stays on the ⋯ *Catatan*, and now shows the notes' timeline with an add box over it — no edit ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)).

✅ **Built 2026-12-01 (#210)** — the ⋯ *Catatan* dialog shows its title, the restock's reference, the timeline with the add box over it ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)) and *Tutup* alone at its foot; what is typed survives a click outside; an add keeps the dialog open, the box empty and the new note on top; a monitoring team reads it with no box. Pinned by `NotesOpenFromTheRowAndAdd`, `AnEmptyBoxClosesOnAClickOutside`, `MonitoringReadsTheNotes`.

## the-note-is-edited-from-a-button

> Owner, in chat (2026-11-02): *"editnya dimana?"* — the textarea open from the start did not read as the edit; offered a
> button: *"editnya klik tombol aja dulu"*; then *"ubah tidak close modalnya"*.

```
[Penjual]  Ani Rahayu · 29 Okt 13:05 ⚠          [✎ Ubah]        ← only while the restock is on its way
Untuk promo 10.10
                                                  [Tutup]
        ↓ Ubah — in the same dialog
[Penjual]  Ani Rahayu · 29 Okt 13:05 ⚠
┌──────────────────────────────────────┐  ← the focus is in it
│ Untuk promo 10.10                    │
└──────────────────────────────────────┘
                                17/1000
                      [Batal] [Simpan Catatan]
```

| | |
| --- | --- |
| read first | the note is text, and **✎ Ubah** sits at the end of its head line — only while the restock is on its way; otherwise the reason it is closed is said instead |
| Ubah | opens the edit **in the dialog**: the textarea with *n/1000* under it, the foot *Batal · Simpan Catatan*. It never closes the dialog — the textarea is drawn and takes the focus in the same click, so the focus Ubah held is never left outside the dialog, which the dialog read as the reader leaving |
| while editing | a click outside the dialog does **not** close it — the typing is not thrown away; *Batal* leaves the edit (the note as it was), × closes |
| saving | **does not close the dialog** (owner: *"close saat save maksudku"* — the complaint was the save, not Ubah): it goes back to reading, the saved note in place, *Ubah* offered again; *Tutup* or × closes |
| pinned by | `NotesOpenFromTheRowAndSave` — the note read, Ubah, the dialog still open, the focus in the textarea, saved |
| on the page too | owner: *"edit di detailnya?"* — the restock page's Catatan section edits the same way: Ubah, in place, saved and read again. One component, `SellingNote` (`features/restock`), for the dialog and the section; *Batal · Simpan Catatan* sit under the textarea in both, and the dialog's foot is *Tutup* alone. The reason it is closed is said in the dialog only — on the page it would sit under every record. Pinned by `TheNoteIsEditedOnThePage`, `ARecordsNoteHasNoUbah` |

🔄 **2026-12-01** — REVERSED: a note is no longer edited — *Ubah* goes; a note is added from the box over the timeline ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)).

✅ **Built 2026-12-01 (#210)** — no *Ubah* anywhere: `SellingNote` and `NoteEditor` are gone, and a note is added from the box over the timeline, on the restock pages and in the list's dialog alike ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)).

## the-product-lines-open-in-a-dialog

> Owner, in chat (2026-11-02): *"sama tooltipsnya produk dibuat jadi modal saja"*.

```
before                                       now
2 produk · 30 pcs                            2 produk · 30 pcs
SKU-BERAS-5K +1 lainnya ┐                    SKU-BERAS-5K +1 lainnya  ──click──▶  ┌ Produk ─────────────── × ┐
  ┌ popover on the row ─┘                                                        │ SKU · Nama · Jml · …     │
  │ SKU · Nama · Jml …  │                                                        │ Total produk  Rp …       │
  └─────────────────────┘                                                        └──────────────────────────┘
```

| | |
| --- | --- |
| the control | the shared component, renamed **`ProductLinesDialog`** (`components/products`): the *+N lainnya* text opens a **dialog** with the full list — SKU, name, quantity, unit price and line total, the goods total under it. It was a popover hanging off the row |
| a phone | each line a **block**: the name at full width, *SKU · 3 × Rp …* and the line total under it (`a-phone-reads-each-line-as-a-block`) |
| the total | under the last line with no rule of its own — a rule above it doubled the last line's (owner: *"modal produk double line"*) |
| the row | no click inside the dialog reaches the row under it — opening, reading or closing never opens the restock |
| ⚠ wider than restock | the component is shared, so **the warehouse's restock list and both transfer lists** open it as a dialog too — one control, one behaviour |

🔄 *(2026-12-17)* **The warehouse's restock list draws its lines with their pictures**, as the restock's page does ([the-restock-list-product-dialog-shows-pictures](#the-restock-list-product-dialog-shows-pictures)); the other lists keep this table.

## the-open-points-are-settled

> Owner, in chat (2026-11-02), asked which questions were still unanswered, then: *"2. oke · 3. tidak dulu · 4. oke ·
> 5. benar"* (1 is [a-phone-card-shows-no-note](context_decision.md#a-phone-card-shows-no-note)).

| point | answer | so |
| --- | --- | --- |
| Rincian › on Nilai transaksi, per paying account ([the-restock-statistics-count-transactions-under-the-tabs](#the-restock-statistics-count-transactions-under-the-tabs)) | *oke* | stays — still sample figures, marked |
| the four-line phone block for every list ([a-phone-restock-is-four-lines](#a-phone-restock-is-four-lines)) | *tidak dulu* | the restock list's alone, for now |
| the list's date range opening on every date ([the-restock-list-follows-the-screen-rules](#the-restock-list-follows-the-screen-rules)) | *oke* | *Semua tanggal* — no longer only my reading |
| the cancel warning on the restock's Batalkan only ([a-restock-cancel-warns-it-will-be-checked](#a-restock-cancel-warns-it-will-be-checked)) | *benar* | the sales order's cancel is untouched |

✅ **Built 2026-11-16** — Rincian › on Nilai transaksi is no longer a sample: its rows are each restock's paying account as RestockSellingStat counts them, and the cards read every date until a range is picked ([the-restock-statistics-count-transactions-under-the-tabs](#the-restock-statistics-count-transactions-under-the-tabs)).

## the-count-is-one-adjustment-column

> Owner, in chat (2026-11-02): *"di produk ada datang baik rusak dan kurang kepanjangan di tabel, lebih baik jadi penyesuaian
> lalu bisa didetailkan lagi pakai popup atau dialog atau tooltips"*.

```
before — nine columns
Produk · Pemasok · Dipesan · Datang · Baik · Rusak · Kurang · Harga satuan · Total baris

now — six
Produk · Pemasok · Dipesan · Penyesuaian                       · Harga satuan · Total baris
                             —                                  ← not counted yet, nothing to open
                             ✓ Sesuai                           ← as ordered
                             Baik 7 [Rusak 2] [Kurang 1]  ──click──▶  ┌ Penyesuaian ──────── × ┐
                                                                     │ Beras Pandan Wangi · SKU │
                                                                     │ Dipesan            10    │
                                                                     │ Datang              9    │
                                                                     │ Baik                7    │
                                                                     │ ──────────────────────── │
                                                                     │ Rusak               2    │
                                                                     │     senilai Rp 132.333   │
                                                                     │     Karung sobek         │
                                                                     │ Kurang              1    │
                                                                     │     senilai Rp 66.167    │
                                                                     └──────────────────────────┘
```

| | |
| --- | --- |
| the column | **Penyesuaian**, after *Dipesan* — four columns became one |
| the cell | not counted: *—* (*Belum dihitung* on hover), never the 0 the fields hold; as ordered: **✓ Sesuai** in the success tone; otherwise *Baik N* and a badge per problem — *Rusak* red, *Kurang* amber |
| the detail | a counted cell is a button opening a **dialog** — chosen of the owner's three (popup, dialog, tooltip) as the product lines open (the-product-lines-open-in-a-dialog): *Dipesan · Datang · Baik*, then each problem with its worth (the landed price, filled by the system) and the warehouse's note |
| a phone | unchanged — each line's block already reads its counts down the screen |
| tests | the stories and `restock.spec` open the dialog before reading the figures |

## the-note-is-edited-in-any-status

> Owner, in chat (2026-11-02): *"catatan bisa diedit kapanpun"*.

| | |
| --- | --- |
| Ubah | on the selling team's note in **every status** — the list's dialog and the restock page alike. What it replaces: *Ubah only while on its way* of [the-note-is-edited-from-a-button](#the-note-is-edited-from-a-button), and the dialog's *"Catatan hanya bisa diubah selama restok dalam perjalanan."* |
| on its way | saved, as before — the restock sent back whole with the note changed |
| past its way | ⚠ `dropped`: the server closes the head of a restock once the box has arrived, the note with it, and refuses any change there; accepted, lost and cancelled take no update at all. The save is not sent — a toast says *Catatan belum tersimpan …* and the note reads as it was. Ubah carries the mark (`lateNote`) on those statuses |
| backend needed | a note change the server takes in any status — a note-only write, or the update's arrived window and the closed statuses letting `note` through |

✅ **Built 2026-11-16** — a note edited past the restock's way is kept: `RestockRequestNoteSet` takes the selling team's note
alone in every status (arrived, accepted, lost, cancelled — and ongoing), under the restock's lock, with its writer and an
edit's row on the Riwayat saying the note before and after. Ubah saves through it once the restock is past its way; on its
way it still sends the restock back whole, as above. The `lateNote` mark and the *Catatan belum tersimpan* toast are gone
from the list and the restock page. Spec: [rpc.md](../../services/inventory_service/rpc.md#the-selling-note--its-own-writer-kept-in-any-status-built-2026-11-16).

✅ On its way, too, the note is saved alone through `RestockRequestNoteSet` (2026-11-18, #71) — no longer the whole restock
sent back through `RestockRequestUpdate`, so a colleague's line edit made while the list's dialog or the restock page's
note was open is kept. Nothing visible changed: the same Ubah, toast, note and by-line, and the Riwayat's row is the one a
note-only edit wrote (the note before and after). The edit form still saves the whole restock.

🔄 **2026-12-01** — REVERSED for editing (no note is edited any more); the *any status* part stays for ADDING a note ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)).

✅ **Built 2026-12-01 (#210)** — a note is ADDED in every status, cancelled and lost included, from both teams' screens ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)); pinned by the *Accepted · added* stories on both restock pages and the list.

## the-timeline-names-its-people-small

> Owner, in chat (2026-11-02): *"riwayat usernya terlalu besar, gambar kecil dan nama saja"*; and *"Unit baik masuk stok jadi
> stok aman untuk diterima gudang"*.

| | |
| --- | --- |
| a step's person | a **small avatar and the name**, one line — `UserItem` gained `size="xs"` (no username, no role). It was the full item: a larger avatar, the name, the @username under it |
| the products' total line | *Stok aman untuk diterima gudang: 7 / 10* (en *Safe stock taken in by the warehouse*) — it read *Unit baik masuk stok* |

## the-timeline-is-centred-and-lines-up

> Owner, in chat (2026-11-02): *"riwayat iconnya kurang pas, lebih bagus di tengah, lalu untuk ukuran usernya lebih bagus
> kalau sama rata"*.

| | |
| --- | --- |
| a step's icon | **centred on its step's height** — the connector is a column that centres the indicator, less the content's bottom gap so the middle is the line's middle. It sat at the top of the step, level with the person's avatar and above the action text |
| a step's person | **one width down the trail** (`10rem` from `sm` up), the name clamped inside it — so the separator and the action start at the same x on every step. It was as wide as the name, and the action jumped with each person |
| on a phone | the person takes the full width above the action, and the vertical separator is dropped — side by side would leave the action a sliver of a 320px screen |
| the line | **runs icon to icon** (owner: *"garis riwayatnya masih belum ngikut"*) — each step draws two halves meeting at its icon's centre, up to the step before and down to the step after; the first has no upper half, the last no lower one. Chakra's own line spans a step top to bottom and is hidden on the last, which fits a top icon: under a centred one it stuck out above the first icon and stopped short of the last |
| ⚠ the last step's gap | Chakra zeroes it as a bare `0`, which `calc(50% + 0 / 2)` cannot add to a percentage — the last upper half came out invalid and collapsed. The timeline sets it to `0px` |
| pinned by | the story `TheTimelineLinesUp` — every step's person box is the same width, every icon's centre sits within 2px of its content's centre, and the line starts at the first icon's centre, ends at the last's, and has no break between |

🔄 **2026-12-16** — the person column of one width goes, and the phone's row with it: each step is headed by its date with the person right after it (narrow: at the far right), what was done under them ([a-timeline-step-is-headed-by-its-date-and-person](context_decision.md#a-timeline-step-is-headed-by-its-date-and-person)). The centred icon and the line icon to icon stay; `TheTimelineLinesUp` pins the head where it pinned the widths.

## a-phone-edits-the-note-in-a-sheet

> Owner, in chat (2026-11-02): *"edit catatan di mobile tidak bagus"*.

| | |
| --- | --- |
| on the restock page, on a phone | **Ubah opens a bottom sheet** — *Ubah Catatan*, the textarea focused as it opens, the count, and Batal \| Simpan as two equal halves of the width. The page keeps reading the note under it; Simpan shuts the sheet and the saved note is read. It was edited in the page, where the textarea shared a phone's height with the sticky title, the section chips and the keyboard, and Batal / Simpan were two small buttons in a corner |
| in the list's Catatan dialog | **edited where it is**, on a phone too — the dialog is already its own surface, and a sheet stacked on it is one too many. On a phone Batal \| Simpan take the two halves |
| the dialog's Tutup | **hidden while the note is being typed** — Batal / Simpan are the dialog's actions then; Tutup under them was a second row of buttons and a second way out. × still closes |
| a tap outside | does not throw a typed note away — in the sheet as in the dialog; Batal or × do |
| on a desktop | unchanged — the edit in place, the buttons at the end |
| pinned by | `OnAPhoneTheNoteIsEditedInASheet`, `OnAPhoneBatalLeavesTheNote` (the restock page), `OnAPhoneTheDialogEditsInPlace`, and `NotesOpenFromTheRowAndSave` for Tutup (the list) |

🔄 **2026-12-01** — the sheet now ADDS a note (no edit): on a phone the page's add opens it; the popup adds in place ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)).

✅ **Built 2026-12-01 (#210)** — on a phone a restock page's **Tambah Catatan** opens the bottom sheet (*Tambah Catatan*, the textarea focused, its count, *Batal* | *Simpan* as two halves; *Batal* or × throw the words away, a tap outside does not); the list's popup adds in place. Pinned by `OnAPhoneTheAddIsASheet`, `OnAPhoneBatalAddsNothing`, `OnAPhoneThePopupAddsInPlace`.

## the-label-photo-is-foto-resi

> Owner, in chat (2026-11-02): *"foto label itu apa?"* — then, on my recommendation, *"foto resi jadi?"*.

| | |
| --- | --- |
| what it is | `receipt_file` — the photo of the courier's label on the parcel, the tracking number and its barcode on it (the contract: *"A photo of the label"*). Entered on the restock form under Resi, optional; the detail links out to it |
| the word | ***Foto resi*** in Indonesian — the printed label is what people here call *resi* (*cetak resi*), so it reads as the photo of the Resi right above it. It read *Foto label*, which nobody says |
| where | every screen that shows `receipt_file`, so one field never has two names: the restock form, both restock details, the warehouse transfer's ship step, and their pending marks. The order screen already said *Foto resi dari kurir* |
| English | unchanged — *Label photo*: English has no *resi*, and *label* is the word there |

## the-form-is-a-restock-not-a-request

> Owner, in chat (2026-11-02), on the stories: *"namanya bukan request form tapi form aja"*.

| | |
| --- | --- |
| the page | `pages/restock-form/`, `RestockFormPage` — it was `restock-request-form` / `RestockRequestFormPage`. The routes are unchanged (`/inventories/restock/new`, `…/:id/edit`) |
| the stories | *Pages / Inventory / Restock / **RestockForm*** — the 17 stories, create and edit, unchanged in content |
| the titles | ***Restok Baru*** / ***Ubah Restok*** (en *New Restock* / *Edit Restock*), and the no-team line *Pilih tim untuk membuat / mengubah restok* — they read *Permintaan Restok …*, while the list is titled *Restok* |
| not renamed | the contract's `RestockRequest` and its hooks (`useRestockRequest`, `useSaveRestockRequest`) — that is the API's name, not a screen's |

## the-restock-form-follows-the-screen-rules

> Owner, in chat (2026-11-02): *"inisiasi di restock form ini"* — apply the every-screen rules to the restock form.

```mermaid
flowchart LR
  subgraph "Restok Baru · Ubah Restok"
    P["Produk — Pilih Produk · lines as rows, a rule between · none: EmptyHint + the picker"] --> M["Pembayaran dan Paket — Order ID · Kurir · Resi · Foto resi · Ongkos kirim, an example and a count each"]
    M --> N["Catatan Restok — an example, 17/1000"]
    N --> G["Gudang — the name alone"]
    G --> S["Ringkasan · ＋ Buat Restok / 💾 Simpan Perubahan"]
  end
```

| | before | now — and the rule |
| --- | --- | --- |
| the store's reference | *Nomor invoice atau pesanan* | **Order ID**, its help *Order ID dari toko tempat membeli* ([the-store-reference-is-the-order-id](#the-store-reference-is-the-order-id)) |
| the words | *Buat Permintaan*, *Permintaan restok dibuat*, *Kembali ke Permintaan Restok* | **Buat Restok**, *Restok dibuat / diperbarui*, *Kembali ke Restok* ([the-form-is-a-restock-not-a-request](#the-form-is-a-restock-not-a-request)) |
| typed fields | Order ID and Resi blank; the notes *Tambahkan catatan…*, *mis. stok lebih* | an example in each — *Contoh: INV/2026/10/1001*, *Contoh: JNE0123456789*, *Contoh: Untuk promo 10.10*, *Contoh: stok lebih* ([every-form-field-shows-an-example](context_decision.md#every-form-field-shows-an-example)); the money fields keep their 0 |
| limits | silent `maxLength`s | a count at each field's end — Order ID and Resi **x/100**, a line's note **x/200**, the restock's note **x/1000** ([a-limited-field-shows-its-count](context_decision.md#a-limited-field-shows-its-count)) |
| the main button | no icon | **＋ Buat Restok** on a new restock, **💾 Simpan Perubahan** on an edit, as the product form's; **⇄ Ganti** on a line's supplier ([an-action-button-carries-its-icon](context_decision.md#an-action-button-carries-its-icon)) |
| the lines | each a bordered box inside the Produk card | **rows of the card**, a rule between them — never a card inside a card (CLAUDE.md); their field labels on the theme's scale, not shrunk |
| no lines | a grey sentence under the card's button | an `EmptyHint` — *Belum ada produk*, *Pilih produk yang dibawa restok ini.*, and **Pilih Produk** as its action; the title's button returns once a product is picked ([an-empty-list-shows-a-hint](context_decision.md#an-empty-list-shows-a-hint)) |
| the warehouse | its name and a *Gudang* badge | **the name alone** — the picker offers warehouses only ([a-one-type-picker-shows-the-name-alone](context_decision.md#a-one-type-picker-shows-the-name-alone)) |
| loading · arrival | a spinner | the page's shape, and the page rising in ([motion-is-small-quick-and-shared](context_decision.md#motion-is-small-quick-and-shared)) |
| the stories | no Default, no phone, Storybook's padding | **Default** then **Mobile** (and *Mobile Edit*), framed by the shell's gutter ([every-page-has-a-mobile-story](context_decision.md#every-page-has-a-mobile-story), [a-page-story-has-its-shells-gutter](context_decision.md#a-page-story-has-its-shells-gutter)); nothing past a 360px edge ([nothing-runs-past-a-phones-edge](context_decision.md#nothing-runs-past-a-phones-edge)) |
| pinned by | | `Mobile`, `MobileEdit`, `EveryFieldShowsAnExampleAndItsCount`, `NoLinesIsAHintWithThePicker`, `CreateCarriesAPlus`, `SaveCarriesADisk`, `TheLinesAreRowsNotCards` |

Unchanged: the layout (the lines and the payment on the left, the warehouse, the summary and Save on the right), what
each status may change, the missing-parts list under Save. ⚠ On a phone the warehouse comes **last**, after every line,
though the picker shows stock at the picked warehouse — not moved here, since no rule covers it.

## the-restock-form-is-three-columns

> Owner, in chat (2026-11-03): *"paginasi di pilih produk"*, *"halaman tidak penuh, 3 kotak buat memenuhi halaman 2xl"*,
> *"gudang taruh saja di atas catatan restok"*, *"perincian sticky berarti"*.

```
2xl     [ Produk 2fr ] [ Pembayaran dan Paket · Gudang · Catatan Restok 1fr ] [ Rincian · Simpan 22rem, sticky ]
lg      [ Produk                                                 ] [ Rincian · Simpan 22rem, sticky ]
        [ Pembayaran dan Paket ] [ Gudang · Catatan Restok ]
below   Produk · [ Pembayaran dan Paket | Gudang · Catatan Restok ] · Rincian · Simpan — one column on a phone
```

| | |
| --- | --- |
| the width | the form **fills the canvas** — no `maxW`; held to `7xl` it left the right of a wide screen empty, as the product form's did ([the-form-fills-the-canvas-in-three-cards](products_decision.md#the-form-fills-the-canvas-in-three-cards)) |
| three columns | from `2xl`: the lines, then the payment with the warehouse and the note, then the money. At `lg` two — the lines with the payment and the note under them, the money beside. A JS breakpoint read on the first render, so no card exists twice and nothing jumps |
| the warehouse | **over the restock note**, in the payment's column — it was the first card of the money column |
| the money | the summary, Simpan and what is missing — a column of its own, **sticky** 20px from the top from `lg` up, so the total and Simpan stay beside the lines as they scroll. On a phone it ends the page and does not stick |
| a long restock | the summary's line list scrolls inside the card (`40vh`), so a sticky column never pushes Simpan past the window's foot |
| the picker's pager | `GrowingPager`, always on screen — one page reads ‹ [1] › ([every-list-pages-with-the-growing-pager](context_decision.md#every-list-pages-with-the-growing-pager), [the-pager-is-always-on-screen](context_decision.md#the-pager-is-always-on-screen)). It is in `ProductPickerShell`, so **every product picker** takes it — the own, own-stocked, all and all-stocked pickers alike |
| the stories | team 12 sells three products now (Beras, Tepung, Kecap), so a restock of several can be built — `SeveralProductsInOnePick` (owner: *"di halaman ini aku tidak bisa multi produk … maksudku di storynya"*); `ThePickerHasTheAppsPager` |

What it replaces: the *"Unchanged: the layout"* line of
[the-restock-form-follows-the-screen-rules](#the-restock-form-follows-the-screen-rules), and its ⚠ on the warehouse
coming last on a phone — the warehouse now comes before the note.

## one-supplier-for-all-in-two-steps

> Owner, in chat (2026-11-03): *"supplier bisa sama semua bisa pilih tiap produk, atau semua dengan opsi masih bisa
> dicustom beberapa, gimana?"* — and on the proposal: *"supplier semua produk tidak muncul sejak awal, kalau bisa 2
> langkah"*.

```
two open lines →  ① [Samakan Supplier]  →  ② the supplier popup, Connect
                                  ↓
┌ Produk ─────────────────────────────────────────── [Pilih Produk] ┐
│ Supplier semua produk  CV Cahaya Abadi · cahayaabadi.co.id  [Ganti] ✕ │
│ Beras   Dibeli dari  CV Cahaya Abadi [Ikut semua]   [Ganti]            │
│ Kecap   Dibeli dari  Toko Grosir Sinar              [Ganti] [Ikut Semua] │
└──────────────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| not from the start | nothing is on screen until the card holds **two lines whose supplier can change** — one line has its own picker |
| two steps | **Samakan Supplier** opens the supplier popup; Connect makes the pick the supplier for all products — a row under the card's title, with Ganti and ✕ |
| the lines | set the first time, every open line takes it, marked *Ikut semua*; a product picked afterwards follows it too |
| a line of its own | Ganti on a line picks its own and drops the mark. Changing the supplier for all moves only the lines that follow it; **Ikut Semua** takes a line back |
| cleared | ✕ on the row — the lines that followed it are connected to nothing again, a line with its own keeps it, and Samakan Supplier comes back |
| an edit | open lines that all share one supplier open with it as the supplier for all, following it; lines that differ open without one |
| arrived | a stored line's supplier stays closed ([a-line-added-after-arrival-names-its-supplier](../../business/inventory/restock_decision.md#a-line-added-after-arrival-names-its-supplier)), so only lines added in this edit count and follow |
| the data | **none** — a screen convenience. Each line still saves its own supplier and store ([a-line-names-the-channel-it-was-bought-from](../../business/inventory/restock_decision.md#a-line-names-the-channel-it-was-bought-from)); no proto change |
| pinned by | `OneSupplierForAllInTwoSteps`, `ALineKeepsItsOwnSupplierUnderTheOneForAll`, `AnEditFromOneSupplierOpensWithIt`, `AnEditFromSeveralSuppliersOpensWithout` |

What it replaces: picking the same supplier line by line — one popup per product.

## the-supplier-leads-the-produk-card

> Owner, in chat (2026-11-03): *"supplier jadikan semacam div sendiri, 1 section pilih produk dan supplier, supplier di
> atas dan muncul dari awal, masalahnya karena produk belum pilih apa-apa ruang ke bawahnya sangat longgar"*.

```
┌ Produk dan Supplier ──────────────────────────────────────┐
│ ┌ Supplier semua produk ─────────────────────────────────┐ │   its own box, tinted, at the top
│ │ Belum dipilih. Produk ikut supplier ini — …  [Pilih Supplier] │ │   ← from the start
│ └────────────────────────────────────────────────────────┘ │
│   ⬚  Belum ada produk                                       │
│      [Pilih Produk]                                         │
└─────────────────────────────────────────────────────────────┘
        picked ↓
│ │ CV Cahaya Abadi · cahayaabadi.co.id        [Ganti] ✕ │ │
```

| | |
| --- | --- |
| one section | the card is **Produk dan Supplier** — what was bought and where, chosen in one place |
| the box | the supplier for all products is a box of its own (tinted, no border — not a card inside the card) at the **top**, over the products |
| from the start | on screen before any product — an empty card was a hint with a lot of loose space under it, and the supplier is a choice that can be made first |
| two steps | unchanged ([one-supplier-for-all-in-two-steps](#one-supplier-for-all-in-two-steps)) — **Pilih Supplier** opens the supplier popup, Connect sets it; then Ganti and ✕ |
| before any product | allowed — every product picked afterwards follows it |
| cleared | ✕ — the box goes back to *Belum dipilih* and Pilih Supplier |
| arrived | **no box** — the stored lines' suppliers are closed, and a line added while the box is at the door names its own on its row |
| pinned by | `OneSupplierForAllInTwoSteps` (on screen first, above the products), `ArrivedClosesTheHeaderAndKeepsTheLines` (no box) |

What it replaces: from [one-supplier-for-all-in-two-steps](#one-supplier-for-all-in-two-steps) — *not from the start*
(nothing until two lines), the **Samakan Supplier** button in the card's title, and *arrived* counting the added lines.
The rest of that entry holds: lines follow, a line may pick its own and come back with Ikut Semua, an edit from one
supplier opens with it, and nothing new is sent.

## the-card-is-supplier-then-produk

> Owner, in chat (2026-11-03): *"ingat, buat modal heightnya fix kalau bentuknya select, ini supplier tidak fix, tidak
> konsisten"*; *"lalu untuk pilih supplier sendiri kasih judul sub judul tidak hilang keterangan pilih untuk semua atau
> kustomisasi diproduk sendiri, opsional, aku cuma ingin select suppliernya lebih tinggi di section produk dan supplier,
> lalu ada batas yang jelas dengan produk"*; *"jadi pilih produknya juga di bawah pilih supplier"*.

```
┌───────────────────────────────────────────────────────────┐
│ Supplier                                                    │  a title
│ Opsional — pilih satu supplier untuk semua produk, atau     │  a line that STAYS, picked or not
│ atur di tiap produk.                                        │
│ ┌──────────────────────────────────────────────────────┐   │
│ │ Belum dipilih                        [Pilih Supplier] │   │  the choice, a field-like box
│ └──────────────────────────────────────────────────────┘   │
│ ─────────────────────────────────────────────────────────── │  the boundary
│ Produk                                     [Pilih Produk]   │  Pilih Produk under the supplier
│   ⬚ Belum ada produk                                        │
└───────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| two parts, one card | the card has no title of its own: **Supplier** and **Produk** are its two titles, in that order |
| the supplier's line | *Opsional — pilih satu supplier untuk semua produk, atau atur di tiap produk.* — under its title, **picked or not**; it was a hint that vanished on the pick |
| the choice | a field-like box — outlined, as a select's trigger: *Belum dipilih* and **Pilih Supplier**, then the supplier and its store with Ganti and ✕ |
| the boundary | a rule between the supplier's part and the products' |
| Pilih Produk | in the **Produk** title, under the supplier — not in the card's corner. With no product yet, the empty hint carries it, as before |
| arrived | no supplier part, so no rule — the card is Produk alone ([the-supplier-leads-the-produk-card](#the-supplier-leads-the-produk-card)) |
| the popup | `SupplierChannelPicker` keeps one height, `min(88dvh, 48rem)`, and only its lists scroll — each column under a heading that stays on a desktop, one scroller on a phone; its suppliers page with one number. It is [a-picker-dialog-keeps-its-height](context_decision.md#a-picker-dialog-keeps-its-height) and [a-dialog-pager-is-one-number](context_decision.md#a-dialog-pager-is-one-number), which it had missed — it grew and shrank with each search and each supplier's stores |
| pinned by | `OneSupplierForAllInTwoSteps` (the order, the line that stays), `TheDialogKeepsItsHeight` (the supplier picker) |

What it replaces: in [the-supplier-leads-the-produk-card](#the-supplier-leads-the-produk-card) — the card's title
*Produk dan Supplier*, the tinted box, and Pilih Produk in the card's title row.

## the-note-sits-over-buat-restok

> Owner, in chat (2026-11-03): *"buat tingginya sama ketika select dan tidak suppliernya, gudang taruh di atas pembayaran
> dan paket, catatan taruh di atas buat restok"*.

```
2xl   [ Produk dan Supplier 2fr ] [ Gudang · Pembayaran dan Paket 1fr ] [ Rincian · Catatan Restok · Buat Restok 22rem, sticky ]
lg    [ Produk dan Supplier · Gudang · Pembayaran dan Paket        ] [ Rincian · Catatan Restok · Buat Restok 22rem, sticky ]
below   Produk dan Supplier · Gudang · Pembayaran dan Paket · Rincian · Catatan Restok · Buat Restok — one column
```

| | |
| --- | --- |
| the warehouse | **over Pembayaran dan Paket** — where the goods go, then how they were paid and sent. At `lg` and below the two stack under the products; they were side by side |
| the note | in the money column, **between Rincian and Buat Restok** — the last thing written before the restock is raised. Four rows, not eight |
| the sticky column | **capped at the window** (`100dvh` less the page gutter twice) while it sticks: with the note in it the column was 702px, past a 720px laptop window, and Buat Restok went under the fold. Under the cap the summary's **line list gives way** and scrolls (at least two lines' worth); the note and the button never shrink. Measured stuck at 1280×720: Buat Restok's foot 20px above the window's |
| the supplier box | **one height, picked or not** — `h="14"`, the height of a picked supplier's two lines (name, store); it never wraps, the name gives way and the buttons hold their place. A pick or a clear moves nothing under it |
| on a phone | one column, nothing sticks, nothing is capped — the line list never scrolls |
| pinned by | `TheNoteSitsOverBuatRestok` (the order), `OneSupplierForAllInTwoSteps` (the box's height before and after a pick, and the pick inside it) |

What it replaces: in [the-restock-form-is-three-columns](#the-restock-form-is-three-columns) — *the warehouse over the
restock note, in the payment's column*, and the summary's line list held at a fixed `40vh`.

## what-is-missing-is-one-line-over-buat

> Owner, in chat (2026-11-03): *"catatan di bawah buat tidak butuh, atau buat lebih bagus sebelum buat restok, tapi jangan
> makan tempat"*.

```
BEFORE                                   NOW
[ + Buat Restok ]  (off)                 ⓘ Belum diisi: gudang · rekening · produk
Masih dibutuhkan sebelum menyimpan:      [ + Buat Restok ]  (off)
· gudang
· rekening yang membayar
· minimal satu produk
```

| | |
| --- | --- |
| kept, not dropped | a disabled button says nothing about WHY, so the reason stays — the one of the owner's two choices that does not leave a dead button |
| where | **over** Buat Restok, close to it — read on the way to the button, not found after it |
| the shape | one line: an ⓘ, *Belum diisi:*, then each missing part as a word or two joined by · — *gudang*, *rekening*, *produk*, *jumlah tiap produk*, *catatan produk tambahan* |
| the space | 18px — one line in the 22rem column (measured at 1280, 1600 and on a 400px phone, the English wording the longer); it was a title and a line per part, five lines in a fresh form |
| gone | once nothing is missing, as before |
| pinned by | `WhatIsMissingIsOneLineOverBuat` (over the button, one line, nothing under it), `PayingAccountIsRequiredBeforeSubmit` |

What it replaces: the list under the button that [the-note-sits-over-buat-restok](#the-note-sits-over-buat-restok)
left in place, and its long wording (*rekening yang membayar*, *minimal satu produk*, …).

## the-checks-run-products-warehouse-account-resi

> Owner, in chat (2026-11-04): *"untuk urutan validasi restocknya mulai dari produk, gudang, rekening, resi"* — then
> *"maaf, di produk perlu cek semuanya punya supplier dulu"*.

```
1 produk     ⓘ Belum diisi: produk                 none picked
             ⓘ Belum diisi: supplier tiap produk   a product with no supplier
             ⓘ Belum diisi: jumlah tiap produk     a count under 1
             ⓘ Belum diisi: catatan produk tambahan  (arrived) an added product without its note
2 gudang     ⓘ Belum diisi: gudang
3 rekening   ⓘ Belum diisi: rekening
4 resi       ⓘ Belum diisi: resi
             ✓ Siap dibuat
```

| | |
| --- | --- |
| the order | `missingParts` returns the parts in this order, so the line by Buat Restok ([a-save-button-says-what-it-waits-for](context_decision.md#a-save-button-says-what-it-waits-for)) names the first one still open and the rest are behind +N |
| a supplier on every product | 🆕 **required** — every line whose supplier can still be given names one, through the supplier part or its own Ganti. Its *Dibeli dari* carries a red `*`; the supplier part's line now reads *Setiap produk perlu supplier — pilih satu untuk semua, atau atur di tiap produk.* |
| the resi | 🆕 **required** — the field carries its `*` |
| arrived | nothing that cannot be given is asked for: a stored line's supplier, the account and the resi are closed with the parcel, so they are skipped; an added line still needs its supplier and its note |
| the server | **does not enforce either** — it still takes a line with no supplier and a restock with no resi. The rule is this form's |
| pinned by | `TheChecksRunProductsWarehouseAccountResi` (each step, then the ready mark and the save — it replaces `PayingAccountIsRequiredBeforeSubmit`), `WhatIsMissingIsOneLineOverBuat` (*produk* first, +3), e2e *Restock create: tick two products…* (a supplier for all and a resi before the save) |

⚠ **Against the business record** — noted here, not argued in `docs/business/`:

| business decision | says | this form now |
| --- | --- | --- |
| [a-line-names-the-channel-it-was-bought-from](../../business/inventory/restock_decision.md#a-line-names-the-channel-it-was-bought-from), [a-line-may-name-a-supplier-without-a-channel](../../business/inventory/restock_decision.md#a-line-may-name-a-supplier-without-a-channel) | a line's supplier and store are **both optional** | the supplier is required (the store stays optional) |
| [a-restock-carries-its-tracking-number](../../business/inventory/restock_decision.md#a-restock-carries-its-tracking-number) | the marketplace issues the number **a day after the purchase**, so it can be added while the restock is on its way | the resi is required to **raise** the restock |

What it replaces: the old order (warehouse, account, products, counts, note); *Opsional* in the supplier part's line
([the-card-is-supplier-then-produk](#the-card-is-supplier-then-produk)).

🔄 *(2026-11-27)* **A supplier is optional — the owner's later word.** The second check here (*"di produk perlu cek semuanya punya supplier dulu"*, 2026-11-04) is superseded by [the-supplier-popup-points-to-create-supplier-when-none-exists](../../business/inventory/restock_decision.md#the-supplier-popup-points-to-create-supplier-when-none-exists) (owner *"B"*, 2026-11-27, which also turned down *C: make a supplier required on every restock*) and by his acceptance row [restock.md](../../acceptances/inventory/restock.md) given 15, *restock created without a supplier* — the server already took a line with none. The order stands for the rest: products (a count and a total on every one), warehouse, paying account, resi. ✅ Built 2026-11-27 (#144): `missingParts` (`pages/restock-form/draft.ts`) no longer asks for a supplier; the product line's *Dibeli dari* label drops its required mark (test id `restock-line-N-supplier-required` gone with it); the card's help line reads *Opsional — pilih satu supplier untuk semua produk, atau atur di tiap produk.*; pinned by `TheChecksRunProductsWarehouseAccountResi` (no supplier picked, the restock created).

## the-count-and-total-are-required

> Owner, in chat (2026-11-04): *"jumlah dan total produk juga wajib"*.

```
Jumlah *          Total *
[ − 10 + ]        [ Rp 650.000 ]
                  Rp 65.000 / pc
```

| | |
| --- | --- |
| the count | at least 1, as before — now marked `*` |
| the total | **above Rp 0** — a blank total read as Rp 0 and passed as a free sample; it no longer saves |
| the order | inside the products' checks: some products → a supplier on each → a count on each → a **total on each** → an added product's note, then the warehouse ([the-checks-run-products-warehouse-account-resi](#the-checks-run-products-warehouse-account-resi)). *Belum diisi: total tiap produk* |
| the server | takes a total of 0 — the rule is this form's |
| pinned by | `TheChecksRunProductsWarehouseAccountResi` (*total* after the supplier, the `*`), `ArrivedAddsALineOnlyWithANote` (an added product's total) |

⚠ A free sample — goods that cost nothing — can no longer be written on a restock line at Rp 0. Nothing in the business
record settles samples either way; noted here only so the next change knows the case exists.

## a-product-picks-its-supplier-from-the-same-box

> Owner, in chat (2026-11-04): *"hubungkan supplier per produk desainnya kurang"*.

```
BEFORE                                         NOW
Dibeli dari *                                  Dibeli dari *
Belum terhubung ke supplier                    ┌──────────────────────────────────────────┐
[⛓ Hubungkan Kanal Supplier]                   │ Belum dipilih           [⛓ Pilih Supplier] │
                                               └──────────────────────────────────────────┘
                                               ┌──────────────────────────────────────────┐
                                               │ PT Sumber Makmur  [Ikut semua]  [⇄ Ganti] ✕ │
                                               │ Shopee · Sumber Makmur Official            │
                                               └──────────────────────────────────────────┘
```

| | |
| --- | --- |
| one box | [`SupplierBox`](../../../frontend/src/features/restock/SupplierBox.tsx) — the card's supplier part and every product's *Dibeli dari* draw the same field: outlined, `h="14"`, never wrapping |
| empty | *Belum dipilih* and **Pilih Supplier** — the supplier part's words, not *Hubungkan Kanal Supplier* |
| chosen | the supplier, its store under it, **Ganti**; then ✕ (no supplier for all) or **Ikut Semua** (a product with its own); *Ikut semua* beside the name of a product that follows |
| the label | *Dibeli dari* is a field label with its red `*`, as *Catatan baris* beside it |
| closed | a stored product while the box is at the door: the box shaded, no buttons, and an empty one says *Belum terhubung ke supplier* — it is not waiting for a choice |
| a page part | `pages/restock-form/components/` — one page uses it |
| pinned by | `ConnectingASupplierShowsItOnTheLine`, `ALineKeepsItsOwnSupplierUnderTheOneForAll` (*Belum dipilih* on an open product with none) |

What it replaces: the line's own block — the supplier's name as a sentence beside a *Hubungkan Kanal Supplier* button.

🔄 *(2026-12-22, wording)* The empty locked box's words are now *Supplier belum diset* (EN *Supplier not set*): hfrada's da22e44b reworded the key `restock.lineSupplier.none` (also the restock page's line) on the owner's word of 2026-12-21, so the sketch and the *closed* row above that still read *Belum terhubung ke supplier* show the old words; the behaviour is unchanged (seen by the tester in #510).

## a-line-note-is-two-rows

> Owner, in chat (2026-11-04): *"catatan produk jadi textarea tingginya default 2"*.

| | |
| --- | --- |
| the field | *Catatan baris* is a `Textarea`, `rows={2}` — a note on a product is a sentence, not a code |
| beside it | the two rows sit level with the product's supplier box ([a-product-picks-its-supplier-from-the-same-box](#a-product-picks-its-supplier-from-the-same-box)) |
| unchanged | its example, its 200 limit and count, its required mark on a product added after arrival |
| pinned by | `TheLinesAreRowsNotCards` (a `TEXTAREA`, `rows="2"`) |

## an-empty-produk-is-the-full-size-hint

> Owner, in chat (2026-11-04): *"card belum ada produk pilih produk sedikit lebih tinggi heightnya"*.

| | |
| --- | --- |
| the hint | `EmptyHint` at its default size, `md` — the bigger icon and title, more room around them, Pilih Produk in it |
| the height | 186px → 266px, at every width; no new prop on the shared component |
| pinned by | `NoLinesIsAHintWithThePicker` (taller than 240px) |

What it replaces: `size="sm"` on this hint, from [the-restock-form-follows-the-screen-rules](#the-restock-form-follows-the-screen-rules).

## the-summary-folds-its-products

> Owner, in chat (2026-11-04): *"rincian produk di kanan bisa di collapse"*.

```
OPEN                                    FOLDED
Produk ˄                         3      Produk ˅                         3
────────────────────────────────        ────────────────────────────────
Beras Pandan Wangi 5kg  Rp 650.000      Produk         Rp 2.060.000
10 × Rp 65.000 / pc                     Ongkos kirim       Rp 20.000
…                                       Total          Rp 2.080.000
────────────────────────────────
Produk         Rp 2.060.000
```

| | |
| --- | --- |
| the switch | the *Produk · 3* heading itself, with a chevron — Chakra's `Collapsible` |
| to start | **open** |
| folded | the card is the money alone — goods, shipping, total, the courier's note; the count stays on the heading |
| the sticky column | the fold carries the shrink chain on, so an open list still gives way under the window's cap ([the-note-sits-over-buat-restok](#the-note-sits-over-buat-restok)); measured at 1280×720 and 1600×900, Buat Restok stays in the window |
| pinned by | `TheSummaryFoldsItsProducts` |

## the-summary-folds-without-a-scrollbar

> Owner, in chat (2026-11-04): *"collapse muncul scrollbar dan mengganggu"*.

| | |
| --- | --- |
| what it was | the fold animates the list's box from its height to nothing (and back); the list, free to shrink inside it for the window's cap, was squeezed below its rows the whole way and drew a scrollbar for the ~200ms — measured at 1600, 1280 and 400px wide |
| now | the list **cannot scroll while it moves**: its overflow is hidden from the toggle until the animation ends, or 400ms at most — with reduced motion there is no animation, so no end to wait for |
| the gutter | the list is `layerStyle="scrollList"`: its scrollbar's room is kept, so the amounts never jump sideways when a bar comes or goes |
| still a bar | only open and at rest, in a column capped at a short window (1280×720: 93px of the list's 141px show) — the list scrolls there so Buat Restok stays in the window ([the-note-sits-over-buat-restok](#the-note-sits-over-buat-restok)); folding it takes the bar away |
| pinned by | `TheSummaryFoldsItsProducts` (overflow hidden as it unfolds, scrolling again after) |

## an-edit-opens-with-its-one-supplier

> Owner, in chat (2026-11-04): *"di edit supplier, default supplier kalau semua itemnya sama, itu yang dipakai, bisa?"*,
> then, on the dev app: *"aku lihat di dev belum begitu … maksudku untuk supplier paling atas sendiri"*.

| | |
| --- | --- |
| the rule | an edit opens with the **supplier part on top** set to the supplier and store every open product already names, each product marked *Ikut semua* |
| one product | **counts** — its supplier is all of them. The dev restock that showed the gap was one product with a supplier and a store, and it opened with *Belum dipilih* |
| not the same | any open product with another supplier, another store, or none: the part opens empty, each product keeps its own |
| arrived | no supplier part ([the-supplier-leads-the-produk-card](#the-supplier-leads-the-produk-card)) |
| pinned by | `AOneProductEditOpensWithItsSupplier`, `AnEditFromOneSupplierOpensWithIt`, `AnEditFromSeveralSuppliersOpensWithout` |

What it replaces: *"Null below two open lines"* in `sharedSupplier` — the edit row of
[one-supplier-for-all-in-two-steps](#one-supplier-for-all-in-two-steps), written when the part appeared only for two or
more products.

## the-restock-form-returns-where-it-was-opened

> Owner, in chat (2026-11-04): *"untuk navigasi edit bukan ke detail, tapi sesuai halaman sebelumnya, kalau detail ke
> detail, kalau list ke list"*.

| | |
| --- | --- |
| the rule | [a-form-returns-where-it-was-opened](context_decision.md#a-form-returns-where-it-was-opened), applied |
| opened from the list | Simpan and Kembali go back to the list, its filters kept |
| opened from the restock's page | back to that page |
| opened from a product's page (a new restock) | back to that page, as before |
| by a link, or the "cannot be edited" page | the list |

What it replaces: an edit always returning to the restock's page.

## the-warehouse-restock-list-follows-the-screen-rules

> Owner, in chat (2026-11-04): *"list restok warehouse inisiasi"* — start the warehouse's restock list from the rules
> every screen follows, before deciding anything about it.

```
Restok Masuk
Kiriman yang menuju gudang ini — tandai tiba saat paket datang, terima untuk menghitungnya ke rak.
[Restok masuk 3] [Produk 4] [Pcs 131] [Nilai antrean Rp 3.585.000] [Menunggu paling lama 4 hari]
[⌕ Cari restok, resi, order ID, atau SKU] [Dari semua tim ⌄] [Dibuat oleh ⌄│Siapa saja] [Dibuat · 7 hari terakhir]  Hapus filter
Semua Status · Dalam Perjalanan · Tiba · Diterima · Hilang · Dibatalkan
Restok          Dari          Status              Produk                   Pengiriman         Aksi
#501            Toko Melati   [Dalam Perjalanan]  3 produk · 64 pcs        [JNE]              [Tandai Tiba] [Terima]
2 Nov 14:47                                       SKU-BERAS-5K +2 lainnya  JNE0123456789 ⧉
                                                                           ‹ [1] ›
on a phone
[⌕ Cari …]  [Filter]
#501 [Dalam Perjalanan]                              2 Nov 14:47
Toko Melati
[JNE] JNE0123456789 ⧉
3 produk · 64 pcs  SKU-BERAS-5K +2 lainnya
                                       [Tandai Tiba] [Terima]
```

| rule | applied |
| --- | --- |
| [the-desktop-shell-has-no-top-bar](context_decision.md#the-desktop-shell-has-no-top-bar) | the page names itself — **Restok Masuk**, its line under it; still no team badge and no *New Restock* (a warehouse does not order for itself) |
| [a-list-summary-is-the-order-lists-card-strip](context_decision.md#a-list-summary-is-the-order-lists-card-strip) · [a-summary-card-is-grey-with-a-thin-border](context_decision.md#a-summary-card-is-grey-with-a-thin-border) · [a-phone-card-shows-no-note](context_decision.md#a-phone-card-shows-no-note) | the five Chakra `Stat`s are a `SummaryStrip`; **Restok masuk** leads, pale blue — the coarsest count, what a shift is planned by. *Menunggu paling lama* keeps its red at 3 days, and its date as data a phone keeps. Unchanged in meaning: the queue still to do, narrowed by *Dari* and nothing else |
| [a-phone-filters-from-a-sheet](context_decision.md#a-phone-filters-from-a-sheet) · [clear-filters-is-red-and-bold](context_decision.md#clear-filters-is-red-and-bold) · [every-filter-clears-from-its-own-x](context_decision.md#every-filter-clears-from-its-own-x) | the shared `FilterBar`: a **search** (new — the list RPC already takes `q`; debounced, kept in the URL), *Dari*, the person with its role, the date. **Hapus filter** puts them back — the range to its 7 days, the role to *Dibuat oleh*. The 7 days are where the screen starts, so they do not count as a filter |
| [a-one-type-picker-shows-the-name-alone](context_decision.md#a-one-type-picker-shows-the-name-alone) | *Dari* offers selling teams only, so its pick is the name alone |
| [a-table-date-is-short-and-every-time-is-wib](context_decision.md#a-table-date-is-short-and-every-time-is-wib) | the row's date is *2 Nov 14:47* — it was the day alone; several boxes arrive in one morning |
| [a-table-row-lights-up](context_decision.md#a-table-row-lights-up) | every cell in `bg.muted` under the pointer; a phone block lights and gives under a thumb |
| [a-phone-reads-each-line-as-a-block](context_decision.md#a-phone-reads-each-line-as-a-block) | a restock is a block: the number, its status, the *missing* badge and when; from whom; the courier and the tracking number; what is in it; **Tandai Tiba** and **Terima**, named, at its foot |
| [nothing-runs-past-a-phones-edge](context_decision.md#nothing-runs-past-a-phones-edge) | the six tabs scroll in their own row; the table scrolls in its own box |
| [an-empty-list-shows-a-hint](context_decision.md#an-empty-list-shows-a-hint) | nothing matches: *Tidak ada restok yang cocok.* and **Hapus Filter**; an empty tab: which status has none; nothing yet: where restocks come from — no action, a warehouse raises none |
| [every-list-pages-with-the-growing-pager](context_decision.md#every-list-pages-with-the-growing-pager) · [the-pager-is-always-on-screen](context_decision.md#the-pager-is-always-on-screen) | `GrowingPager`, 10 / 20 / 50 a page; it starts over when the tab, a filter or the page size changes |
| [motion-is-small-quick-and-shared](context_decision.md#motion-is-small-quick-and-shared) | the page rises in; the first load is a `ListSkeleton`; the rows fade in once |
| [every-page-has-a-mobile-story](context_decision.md#every-page-has-a-mobile-story) · [a-page-story-has-its-shells-gutter](context_decision.md#a-page-story-has-its-shells-gutter) | a **Mobile** story right after Default; the stories lost Storybook's `padded` layout |
| the tracking number | copyable (`CopyText`) — it is typed into the courier's tracking page; it was plain text |
| not applied | [a-table-sorts-from-its-headings](context_decision.md#a-table-sorts-from-its-headings) — `RestockRequestListRequest` has no sort. [a-statistics-button-ends-the-tab-row](context_decision.md#a-statistics-button-ends-the-tab-row) — this list's figures are not statistics under the tabs but the **queue's headline** (owner), always on screen; ⚠ my reading, not asked |
| unchanged | the columns and their order, the five status tabs and *Semua Status*, the filters in the URL, the 7-day window, the one person filter with its role, the row's named actions by status, money in the headline and never in the rows |
| pinned by | `Mobile`, `TheScreenRules`, `ARowLightsUp`, `NothingMatchesClearsTheFilters`, and the stories already there |

## the-inbound-row-says-who-and-when

> Owner, in chat (2026-11-04): *"tablenya dari itu team besar lalu usernya kecil di bawah, oiya produk more harusnya sama
> teks rata kiri, ada tanggal dibuat dan sampai"*.

```
Restok  Dari          Status        Produk                   Pengiriman        Dibuat        Sampai          Aksi
#502    Toko Melati   [Tiba]        2 produk · 17 pcs        [J&T]             31 Okt 15:10  3 Nov 15:10     [Terima]
        oleh Ani                    SKU-KOPI-250 +1 lainnya  JNT998877… ⧉                    oleh Budi
```

| | |
| --- | --- |
| Dari | the **team**, then **who raised it**, small and quiet under it — one context, two lines ([one-context-per-column-and-never-three-lines](context_decision.md#one-context-per-column-and-never-three-lines)) |
| Restok | the number alone — its date moved to Dibuat |
| Dibuat | when it was raised — short, with the time ([a-table-date-is-short-and-every-time-is-wib](context_decision.md#a-table-date-is-short-and-every-time-is-wib)); who raised it is already under the team |
| Sampai | when the box reached the door, and **who signed for it** small under it; a dash until it is at the door. The list query now resolves `arrived_by_user_id` with the other two people, in the same one read |
| the order | Restok · Dari · Status · Produk · Pengiriman · Dibuat · Sampai · Aksi — the two dates before the acts, as the selling list keeps its dates last |
| on a phone | the block's team line carries *· oleh Ani* after it, small; an arrived restock adds *Sampai 3 Nov 15:10* under it |
| *+N lainnya* | starts at the product line's left edge. It is `ProductLinesDialog`'s trigger, a button that stretched to the cell and centred its label — fixed in the component, so **every list** that shows a product cell (the selling and warehouse restocks, the orders) takes it |
| pinned by | `TheRowSaysWhoAndWhen`, `TheMoreProductsLineStartsAtTheLeft` |

What it replaces: the restock cell's date line, from
[the-warehouse-restock-list-follows-the-screen-rules](#the-warehouse-restock-list-follows-the-screen-rules).

🔄 *(2026-12-17)* **The phone's line is two ends now** — the team at the left, the person at the right, each by its icon, no *oleh* ([the-phones-restock-card-is-held-to-select](#the-phones-restock-card-is-held-to-select)).

## the-warehouse-sees-the-cod-it-paid

> Owner, in chat (2026-11-04): *"gudang tidak perlu tahu nilai restok, tapi nilai cod yang mereka bayarkan mungkin lebih
> baik"*.

```
BEFORE   [Restok masuk 3] [Produk 4] [Pcs 131] [Nilai antrean Rp 3.585.000] [Menunggu paling lama 4 hari]
NOW      [Restok masuk 3] [Produk 4] [Pcs 131] [Menunggu paling lama 4 hari] [Ongkir COD dibayar ⚠  Rp 65.000
                                                                               bulan ini · 3 restok
                                                                               ditagih kembali ke tim penjual]
```

| | |
| --- | --- |
| no restock value | the **Nilai antrean** card is gone — what the goods cost is the selling team's business. The rows already carried no price (`showPrices=false`), and the product dialog still prices nothing |
| the COD it paid | **Ongkir COD dibayar** — the courier's charge the warehouse handed over at the door (`warehouse_additional_cost`, entered at accept — [the-warehouse-cost-is-the-couriers-charge-at-the-door](../../business/inventory/restock_decision.md#the-warehouse-cost-is-the-couriers-charge-at-the-door)) on the restocks it accepted **this month**; the line says how many, the note that it is owed back by the selling teams |
| its place | **last** — the four before it are the queue still to do; this is money already paid, over a month |
| ⚠ a sample | nothing sums the charge: `RestockInboundPreview` counts the queue, the list pages its rows. The figure is invented, steady per warehouse (`codSample.ts`), and marked `sample` — the strip at the top and the ⚠ on the card (`pages/restock-warehouse/pending.ts`). **Backend needed:** the sum of `warehouse_additional_cost` and the count of restocks carrying one, for the restocks a warehouse accepted in a window |
| pinned by | `TheWarehouseSeesOnlyTheCodItPaid` |

What it replaces: *"MONEY IS IN THE HEADLINE, NOT IN THE ROWS"* (owner, 2026-07-30) — the queue's value as a card. The
warehouse now sees no restock money at all; `RestockInboundPreview.amount` is no longer read by this screen.

✅ **Built 2026-11-16** — the card's figure is real: `RestockRequestService.RestockCodPaidStat` sums `warehouse_additional_cost` over the restocks going to this warehouse, accepted in the window with a charge above 0, and counts them; the screen asks for this Jakarta month (00:00 WIB on the 1st through 23:59:59 WIB today). The warehouse's own money only — never the restock's value or the selling team's freight; not narrowed by *Dari*, which restates the queue's question. `codSample.ts` and the `cod` sample mark are gone (the page keeps `arrivalCod`, now its ⚠ 1). Inventory `00051` adds the pure index `restocks_warehouse_accepted_at_idx` (a month 21.7 ms → 0.56 ms at 50 000 restocks into one warehouse). Pinned by `restock_cod_paid_stat_test.go` and the stories `Only the COD it paid` and `COD, this month only` ([rpc.md](../../services/inventory_service/rpc.md#restockcodpaidstat--the-cod-the-warehouse-paid-built-2026-11-16)).

## the-inbound-status-sits-before-its-dates

> Owner, in chat (2026-11-04): *"status sebelum tanggal"*.

```
BEFORE   Restok · Dari · Status · Produk · Pengiriman · Dibuat · Sampai · Aksi
NOW      Restok · Dari · Produk · Pengiriman · Status · Dibuat · Sampai · Aksi
```

| | |
| --- | --- |
| the order | the status sits **right before the dates** — where the restock has got to, then when it got there. The selling list already runs *… Pengiriman · Status · Dibuat · Diterima · Aksi* ([the-restock-list-leads-with-its-references](#the-restock-list-leads-with-its-references)), so the two lists now read alike at their end |
| the cell | unchanged — the status badge with the *missing* badge under it |
| on a phone | unchanged — the block's first line is the number and its status |
| pinned by | `TheRowSaysWhoAndWhen` (the headings in order) |

What it replaces: the column order in [the-inbound-row-says-who-and-when](#the-inbound-row-says-who-and-when).

🔄 **2026-12-24** — the warehouse's order is [the-restock-lists-columns](#the-restock-lists-columns). The status still sits
before the dates, a tag between them.

## thonis-restock-is-weighed-one-feature-at-a-time

> Owner, in chat (2026-11-04), after the two restock designs were compared: *"secara tampilan aku mau handle keduanya
> dengan pertimbanganku nanti, secara branch kita tidak ngikut thoni, secara fitur di thoni ada tapi sekarang belum akan
> dijadikan unimplemented, dimulai perlahan habis ini"*.

```
branch    this one — thoni is read, never merged or followed
screens   ours today  +  a thoni feature when the owner takes it, one at a time
marks     a feature nobody has taken is no ⚠
```

| | |
| --- | --- |
| the branch | the restock design on `thoni` (`docs/business/stock_thoni/` there) is a reference to read, not a branch to follow |
| the screens | the owner handles both designs, one feature at a time, later. Each feature taken becomes its own entry here |
| the marks | **none for now.** A pending mark says a decided screen is ahead of its backend; a feature not yet taken is not that |
| thoni's, not on our screens (2026-11-04) | the COD charge entered at **Tandai Tiba**, with a receipt photo · a broken unit **put on a rack**, with a photo · good + broken + lost **equal** to what was sent · the courier required · a tracking number refused while another running restock holds it |
| ours, not in thoni's | the lost status and the late box · the edit · the notes · Foto resi · the supplier's store |
| conflict with the business docs | `inventory/restock*` and `stock_thoni/*` are two proposals; this entry records no choice between them |

What it replaces: nothing — the first word on the `thoni` branch's restock.

## the-courier-is-required-on-the-form

> Owner, in chat (2026-11-04): *"oke, kurir kita wajib"* — the first feature taken under
> [thonis-restock-is-weighed-one-feature-at-a-time](#thonis-restock-is-weighed-one-feature-at-a-time).

```
Pembayaran dan Paket     Rekening * · Order ID · Kurir * · Nomor resi * · Foto resi · Ongkir
the check order          products → warehouse → account → Order ID → COURIER → resi
```

| | |
| --- | --- |
| the field | **Kurir** carries the red `*`; until one is picked the line by Buat says *Belum diisi: kurir* |
| its place in the checks | after the Order ID, before the resi — the payment card top to bottom |
| while arrived | closed with the parcel, so never asked for — as the account and the resi |
| ⚠ the server | still takes a restock with no courier: `shipment_id` carries no rule. The form is stricter, as it already is for the supplier and the resi |
| pinned by | `TheChecksRunProductsWarehouseAccountResi`, `WhatIsMissingIsOneLineOverBuat`; e2e *Restock create: tick two products* picks JNE |

What it replaces: the courier as an optional field, and the check order in
[the-checks-run-products-warehouse-account-resi](#the-checks-run-products-warehouse-account-resi).

## a-reference-in-use-stops-the-restock-form

> Owner, in chat (2026-11-04): *"ada checker yang belum ada sekarang untuk cek resi dan order id -> danger langsung di
> formnya"*, then *"hasil checkernya jadi validasi juga"*.

```
Nomor resi *  [ jnt9988776655            ]   ← red border
              Resi ini sudah dipakai restok #502  [Sampai]
ⓘ Belum diisi: resi yang belum dipakai restok lain        [ Simpan ]  ← off
```

| | |
| --- | --- |
| what is checked | the **resi** and the **Order ID**, each on its own, against every other restock of this team |
| what holds it | any status but **cancelled** — a cancelled parcel never came. The restock being edited is not its own duplicate |
| the match | exact, letter case and the spaces around it aside: `jnt9988776655` is `JNT9988776655` |
| how it asks | `RestockRequestList` with `filter.q` — its search already reaches the resi and the Order ID — then the exact match picked out of the hits (`useRestockRefInUse`). Asked once typing pauses (400 ms). No proto change |
| on screen | the field in **danger**: a red border and, under it, the holder's number and its status badge. Nothing while free or still being asked — a line that flickers per keystroke is noise |
| as validation | a held value is a missing part (*resi yang belum dipakai restok lain*, *Order ID yang belum dipakai restok lain*) — and so is one **still being checked** (*resi (sedang dicek)*): a check a quick click could outrun is not a check. A failed read says so under the field, in warning, and holds nothing |
| while arrived | not asked — the references are closed |
| ⚠ pending, `derived` | **1 · Cek Order ID** — checked on the screen only; the server does not refuse a repeated one, so two saves at the same moment both pass. **2 · Cek resi** — the same, and over this team's restocks only: a selling team cannot list another team's, so a resi on another team's restock is not caught. `restock-form/pending.ts` |
| pinned by | `AResiInUseIsDangerAndStopsSave`, `AnOrderIdInUseIsDangerToo`, `ACancelledRestockHoldsNothing`, `AnotherTeamsResiIsNotCaughtYet` (the gap), `OnlyTheReferenceChecksAreMarked` |

Conflict with the business docs: none written for restocks. `stock_thoni` refuses a resi on the **server**, across
teams, under a lock, and has no Order ID rule; this is the screen half of it, with an Order ID rule added.

What it replaces: `NothingIsMarkedNotImplemented` — the form carries two marks again.

✅ **Built 2026-11-16** — the SERVER half: inventory `00048` adds two partial unique indexes on `restocks`, `(team_id, lower(btrim(receipt)))` and `(team_id, lower(btrim(invoice_ref_id)))`, each `WHERE status <> 'cancelled' AND btrim(...) <> ''` — each reference on its own, this team's restocks only, any status but cancelled, letter case and the spaces around it aside, an empty one holding nothing, the restock being edited never its own duplicate, an arrived one never asked (its references cannot change). Two saves of one value at the same second: one wins, the other is refused. `RestockRequestCreate` and an ongoing `RestockRequestUpdate` answer **AlreadyExists** with a `RestockReferenceInUse` detail naming each holder's number and status ([rpc.md](../../services/inventory_service/rpc.md#a-reference-in-use--the-resi-and-the-order-id-held-by-one-restock-built-2026-11-16)); the form maps it onto the same danger under the field (`refusalsOf` / `withRefusal`). The migration refuses a database where two restocks of a team already share a reference and lists them. Mark **1 · Cek Order ID** is gone; **Cek resi** stays, re-worded: a resi on ANOTHER team's restock is not caught by either half — undefined by this decision, not built. Pinned by `restock_reference_in_use_test.go`, `restock_reference_in_use_race_test.go` (raceaudit), stories `TheServersRefusalIsDangerToo` and `OnlyTheReferenceChecksAreMarked` (now one mark).

🔄 *(2026-12-09)* **A resi on ANOTHER team's restock warns, and saving still works — owner B** (against the recommendation A). Owner (Heri), `revamp_dev`'s desktop chat: *"B"* — to *"4 of 7: a resi already on ANOTHER team's restock … **A** (recommended): refuse it across all teams — the field turns red with "Resi ini sudah dipakai tim lain", without naming the team or its restock, and the server refuses it too. **B**: warn but allow — the same line in yellow, and saving still works. **C**: leave it per team."* **The verdict:** the per-team check stays as it is (red, holds Simpan, refused by inventory `00048`'s indexes); a resi held by ANOTHER team's restock (any status but cancelled, the same exact match) shows under the field in **warning** — *Resi ini sudah dipakai tim lain* (en *This resi is already used by another team*) — naming neither the team nor its restock, holds nothing, and the save goes through. ⚠ my spec: the screen asks the server through a read that answers only *held by another team or not* (a selling team still cannot list another team's restocks); the Order ID stays per team; the warehouse's scan of a resi two teams hold lists both, as its search does today. The pending mark *Cek resi* (`restock-form/pending.ts`) goes with the build.

✅ **Built 2026-12-09 (backlog #344)** — the 🔄's *warn but allow*: a resi held by ANOTHER team's restock (any status but cancelled, 00048's match — letter case and the spaces around it aside) shows under the field in **warning**, *Resi ini sudah dipakai tim lain* (en *This resi is already used by another team*), with a ⚠ icon, naming neither the team nor its restock; it holds nothing — not while asked, not when yes — and the save goes through. This team's own holder stays the danger it was, and both show together when both hold it. The screen asks `RestockReceiptHeldByOtherTeam` (inventory, a read: the raising roles — RestockRequestCreate's — scoped to the asking team; its answer is one `held` bool, no team, restock id or status — [rpc.md](../../services/inventory_service/rpc.md#a-resi-another-teams-restock-holds--a-warning-built-2026-12-09)), once typing pauses (`useRestockReceiptHeldByOtherTeam`, 400 ms, as `useRestockRefInUse`), while the parcel is open (create, ongoing) — never once arrived. A failed read says nothing *(⚠ my spec — it holds nothing either way; the per-team check's failed line stays)*. The Order ID stays per team. Inventory `00070` adds `restocks_receipt_any_team_idx` on the resi alone under 00048's predicate (the standing *pure index* OK, measured: without it the read is a full scan — 9 ms to 150 ms at 200 000 restocks (144–235 ms re-run on 2026-12-10) — with it 0.03–0.07 ms; the raise, Set Arrived and a cancel timed with and without it within noise). The pending mark *Cek resi* and `restock-form/pending.ts` are gone — the form carries no mark. Pinned by `restock_receipt_held_by_other_team_test.go`, stories `AnotherTeamsResiWarnsAndSaves` (was `AnotherTeamsResiIsNotCaughtYet`), `NoWarningWhileNoOtherTeamHoldsIt`, `ThisTeamsDangerAndAnotherTeamsWarning`, `AnotherTeamsResiWarnsInIndonesian`, `AnotherTeamsResiOnAPhone`, `AnArrivedRestockIsNotAskedAboutAnotherTeam`, `NothingIsMarkedAnyMore` (was `OnlyTheReferenceChecksAreMarked`).

## the-cod-can-be-noted-when-the-box-arrives

> Owner, in chat (2026-11-04): *"ongkir cod bisa keduanya, tiba itu untuk menandai, diterima itu final, status tidak perlu
> ke tiba dan langsung bisa final jika perlu"* — taken from the `thoni` branch's design
> ([thonis-restock-is-weighed-one-feature-at-a-time](#thonis-restock-is-weighed-one-feature-at-a-time)), where the charge is reported when the box arrives.

```
Dalam Perjalanan ──Tandai Tiba──▶ Tiba ──Terima──▶ Diterima (final)
      │             COD + note, optional         COD + note — final
      └────────────────── Terima straight away ──▶ COD + note here only
```

| | |
| --- | --- |
| at Tandai Tiba | the sign dialog carries the accept page's **Biaya kurir di pintu**: *Jumlah* and *Untuk apa*. Optional; once there is an amount the note is required and the sign waits for it, as at Terima. Its hint: it can still be entered or changed at Terima |
| at Terima | unchanged — the amount and the note, final with the count |
| one charge | still one amount and one note per restock ([the-courier-is-paid-once-per-restock](../../business/inventory/restock_decision.md#the-courier-is-paid-once-per-restock)): a figure given at Terima REPLACES the one noted at Tiba, never adds to it |
| one component | `CourierCharge` moved from the accept page to `features/restock/` — two places draw it now. Its story: `Features/Restock/CourierCharge` |
| ⚠ pending, `dropped` | `RestockRequestArrive` takes no charge, so what is typed at Tiba is thrown away. The page's mark sits by the charge's title in the dialog — the warehouse list's **2**, the warehouse detail's **1** (its first strip) — and after the sign a warning toast says *enter it again at Terima*. **Backend needed:** the charge and its note on Arrive, stored on the restock, and the accept page opening with them |
| no photo | the courier's slip is not photographed (the owner's *"foto"* was for broken products — next, on the accept page) |
| pinned by | `SetArrivedNotesTheChargeWithNoNote` (was `SignForBoxNotesTheCourierCharge`, renamed by #146), `SignForBoxWithoutACharge`, `TheNoteIsOptional` (was `ANoteIsRequiredOnceThereIsAnAmount`, renamed by #146), `TheSignDialogMarksItsCourierCharge` (list and detail) |

Conflict with the business docs: [the-warehouse-cost-is-the-couriers-charge-at-the-door](../../business/inventory/restock_decision.md#the-warehouse-cost-is-the-couriers-charge-at-the-door)
has it *entered at accept*. Noting it at Tiba too is this screen's; that rule's text stands until the owner changes it.

What it replaces: the charge entered at Terima only.

🔄 *(2026-11-18)* The conflict above is settled: the owner keeps the charge typed at Tandai Tiba and lets Terima edit it, Terima final — [the-courier-charge-is-noted-at-tiba-and-final-at-terima](../../business/inventory/restock_decision.md#the-courier-charge-is-noted-at-tiba-and-final-at-terima). The `dropped` mark stays until backlog #76 builds it.

✅ Built 2026-11-18 (backlog #76, [the-courier-charge-is-noted-at-tiba-and-final-at-terima](../../business/inventory/restock_decision.md#the-courier-charge-is-noted-at-tiba-and-final-at-terima)): the sign sends the charge, its note and the slip — uploaded as it is picked, under the warehouse, Terima's way; the sign waits only for a slip still uploading — and the restock keeps them. The `dropped` marks are gone — the warehouse list's (its last, so the list's strip and `pending.ts` went with it) and the warehouse detail's (its broken-rack mark is now its **1**) — and so is the after-sign *enter it again at Terima* toast; the accept page's `codFromArrival` (`missing`) mark too: Terima opens with the charge, its note and its slip (the slip shown as a kept photo, *Foto tersimpan*, from its own link). The selling page draws Ongkir COD as a section once a charge is noted, the warehouse page's Kiriman fact reads it, each with a line saying it is noted — final at Terima *(Not asked — the build's default)*. Pinned by `SetArrivedNotesTheChargeWithNoNote` (was `SignForBoxNotesTheCourierCharge`, renamed by #146), `SignForBoxKeepsTheSlip`, `SignForBoxWithoutACharge` (Features/Restock/WarehouseRestockActions), `TheSignDialogKeepsItsCourierCharge` (the list), `TheChargeNotedAtTheDoorIsShown`, `ALateLostBoxTakesTheCharge` (the warehouse detail's SignForBox), `TheChargeNotedAtTibaIsShown` (both detail pages' Payment), `TheChargeOpensWithTheRestocks`, `TibasChargeIsSentAsItCame`, `TibasChargeCanBeChanged`, `TibasSlipOpensKept`, `TibasSlipCanBeRemoved` (RestockAccept/Charge).

🔄 *(2026-11-27, owner)* The note is optional now — an amount no longer holds the sign back: [the-couriers-charge-note-is-optional](../../business/balance/context_decision.md#the-couriers-charge-note-is-optional). The act is called *Set Arrived*: [an-arrival-is-set-arrived](./context_decision.md#an-arrival-is-set-arrived).

## tiba-marks-and-terima-is-final

> Owner, in chat (2026-11-04): *"tiba itu untuk menandai, diterima itu final, status tidak perlu ke tiba dan langsung bisa
> final jika perlu"*, then *"aku cuma tanya istilah yang tepat"* — and *"oke"*, *"terima tetap terima saja deh"*.

```
button          status       means
Tandai Tiba  →  Tiba         the box is at the door — not counted, stock unchanged, still open to change
Terima       →  Diterima     counted in, stock up — final
```

| | |
| --- | --- |
| the words | unchanged: *Tandai* already says it is a mark, *Diterima* that it is done. **Terima stays Terima** |
| skipping Tiba | Terima is offered from Dalam Perjalanan already ([accept-locks-the-restock](../../business/inventory/restock_decision.md#accept-locks-the-restock)) — nothing to change |
| fixed: the sign toast | *"Paket diterima — restok sudah tiba"* said **diterima** of the step that is not final → *"Restok ditandai tiba"* (en *Restock marked as arrived*) |
| fixed: the warehouse list's column | *Sampai*, beside a status called *Tiba* → **Tiba** (en *Arrived*, unchanged) |
| fixed: the sign dialog | it now says stock does not go up until Terima |
| pinned by | `SetArrivedNotesTheChargeWithNoNote` (was `SignForBoxNotesTheCourierCharge`, renamed by #146) (the message and the toast) |

What it replaces: the column's *Sampai* in [the-inbound-row-says-who-and-when](#the-inbound-row-says-who-and-when), and the
sign toast's wording.

## a-broken-product-carries-a-photo

> Owner, in chat (2026-11-04): *"foto oke"*, then *"foto maksudku untuk produk rusak"* — taken from the `thoni` branch's
> design ([thonis-restock-is-weighed-one-feature-at-a-time](#thonis-restock-is-weighed-one-feature-at-a-time)), where a broken row carries its photo.

```
Rusak                                  1   senilai Rp 12.500
[ Bungkus sobek                      ]
[▣] rusak.png  ✕   [📷 Ganti Foto]  ⚠1
```

| | |
| --- | --- |
| where | the accept page's line card, under the broken note — only once the line has a broken unit |
| how many | **one** per line, replaced rather than added to, as the restock's Foto resi is |
| required | no — optional, as the broken note is ([a-broken-reason-is-optional](../../business/inventory/restock_decision.md#a-broken-reason-is-optional)); it never holds Terima up |
| on a phone | the picker opens the camera (`capture="environment"`) — the person is standing over the box |
| on screen | a thumbnail of the picked file, its name, a remove button; the button reads *Tambah Foto*, then *Ganti Foto* |
| ⚠ pending, `dropped` | `RestockRequestReceivedLine` has no photo, so the file is shown and **never uploaded** — an upload nothing points at is a file nobody can find again. The accept page's first mark (its strip is new), beside each line's photo; after Terima a warning toast says the photos were not kept. **Backend needed:** a photo per broken row on the received line, stored with the row, and read back on both detail pages' broken rows |
| not here | the selling and warehouse detail pages show no photo — there is none to show until it is kept |
| pinned by | `ABrokenLineTakesAPhoto`, `AcceptingWithAPhotoSaysItWasNotKept` |

Conflict with the business docs: none — [a-broken-unit-is-thrown-away](../../business/inventory/context_decision.md#a-broken-unit-is-thrown-away) stands; the
photo is evidence of the unit, not a place for it. `stock_thoni` also puts a broken unit on a rack; that is not taken.

What it replaces: a broken row with a count and a note only.

✅ Built 2026-11-16 (backlog #66): the photo is uploaded the moment it is picked, under the receiving warehouse, the label photo's way (`useReceiptUpload`, an order receipt, 15 MB), and Terima sends its document id on the line (`RestockRequestReceivedLine.broken_photo_file`); the accept keeps it on the line's broken row (`restock_problem_items.photo_file`, `00052`, a CHECK keeps it off a missing row). Still optional; Terima waits only for a photo still uploading (*foto masih diunggah · …*), and a refused upload is a toast, the picker as before. The pending mark and Terima's *not kept* words for it are gone. Pinned by `ABrokenLineTakesAPhoto`, `AcceptingKeepsTheDoorsPhotos`, `TerimaWaitsForAPhotoOnItsWay`, `ARefusedPhotoIsSaid`; Go `TestRestockRequestAccept_KeepsTheDoorPhotos`, `_WithoutPhotosIsUnchanged`, `_ASlipWithNoChargeIsNotKept`, `TestRestockProblemItems_AMissingRowHoldsNoPhoto`.

## the-detail-pages-show-the-broken-photo

> Owner, in chat (2026-11-05): *"contoh di detail?"* — where the photo picked at Terima is read back.

```
selling, desktop   Penyesuaian dialog      Rusak 2 · senilai … · Karung sobek
                                           [ photo, the dialog's width ]   Foto barang rusak ⚠2
selling, phone     the line's block        Rusak 2 · … · Karung sobek
                                           [▣] ⚠2   → taps open it whole
warehouse          the Rusak cell          [▣] ⚠2  2   → opens it whole
```

| | |
| --- | --- |
| one component | `features/restock/BrokenPhotoView` — `full` (inside a dialog that is already the look-closer step) or `thumb` (a 40px square that opens a dialog). Both pages draw it the same way |
| only where it applies | a line with no broken unit shows nothing |
| the warehouse cell | the thumbnail sits BESIDE the count, so the cell grows no line |
| ⚠ pending, `sample` | nothing stores a photo, so every broken line shows the same inline drawing (`brokenPhotoSample.ts`, no file, no network). The selling detail's **2** — its marks after it move up one (the notes 3–5, the trail 6) — and the warehouse detail's **2**, after the charge noted at Tiba. Goes the day the received line carries a photo |
| pinned by | `TheBrokenRowShowsItsPhoto`, `OnAPhoneTheBrokenPhotoIsAThumbnail` (selling), `TheBrokenCountShowsItsPhoto` (warehouse) |

What it replaces: *"not here — the selling and warehouse detail pages show no photo"* in [a-broken-product-carries-a-photo](#a-broken-product-carries-a-photo).

✅ Built 2026-11-16 (backlog #66): both pages show the line's OWN photo, read through `RestockDoorPhotos` — either side of the restock (its selling team or its warehouse; a third team reads NotFound), each link signed for the warehouse that uploaded it, asked only when the restock names a photo. A line without one shows none. The sample drawing and the pending mark are gone (the drawing lives on as Storybook's fixture). Pinned by `TheBrokenRowShowsItsPhoto`, `OnAPhoneTheBrokenPhotoIsAThumbnail`, `NoKeptPhotoShowsNone` (selling), `TheBrokenCountShowsItsPhoto`, `NoKeptPhotoShowsNone` (warehouse); Go `TestRestockDoorPhotos_BothSidesOpenThem`, `_AnotherTeamIsRefused`, `_OnlyTheWarehousesOwnUploadOpens`, `_Policy`.

## a-broken-product-may-go-on-a-rack

> Owner, in chat (2026-11-05): *"ditaruh rak itu opsional, jadi ada 2 pilihan"* — taken from the `thoni` branch's design
> ([thonis-restock-is-weighed-one-feature-at-a-time](#thonis-restock-is-weighed-one-feature-at-a-time)), where a broken row names its rack.

```
Rusak 2 · senilai Rp …
[ Bungkus sobek ]   [📷 Tambah Foto]
Barang rusak   (•) Dibuang   ( ) Ditaruh di rak ⚠3
                             └ [ Pilih rak … ]  ← required once chosen
```

| | |
| --- | --- |
| the choice | two radio pills (`RadioPills`) under the broken note and photo: **Dibuang**, the default, or **Ditaruh di rak** |
| the rack | chosen, a placement picker (the good units' own `PlacementSelect`) appears; until one is picked the line is not finished — *Pilih rak untuk barang rusak.* — and Terima waits |
| one rack | all of a line's broken units go to one rack |
| ⚠ pending, `dropped` | the received line places the good units only, so the broken units are recorded as thrown away whatever is chosen. The mark is on the rack choice, the accept page's **3**; Terima's toast lists it as not kept |
| pinned by | `BrokenUnitsCanGoOnARack` |

Conflict with the business docs: [a-broken-unit-is-thrown-away](../../business/inventory/context_decision.md#a-broken-unit-is-thrown-away) says no rack holds
a broken unit. This screen offers the rack as the second choice, as the owner asked; that rule's text stands until the
owner changes it.

What it replaces: *"`stock_thoni` also puts a broken unit on a rack; that is not taken"* in [a-broken-product-carries-a-photo](#a-broken-product-carries-a-photo).

⛔ **Withdrawn 2026-11-18** by the owner — [a-restocks-broken-units-are-just-broken-for-now](../../business/inventory/context_decision.md#a-restocks-broken-units-are-just-broken-for-now): broken is just broken, no rack. The rack choice above is removed from the screen (backlog #77); the text above is history.

✅ **Removed 2026-11-18** (backlog #77, [a-restocks-broken-units-are-just-broken-for-now](../../business/inventory/context_decision.md#a-restocks-broken-units-are-just-broken-for-now)): the accept page's Rusak block no longer offers *Barang rusak (Dibuang) (Ditaruh di rak)* nor its hint *Raknya dipilih di Taruh ke penempatan.* (`accept-broken-to-*`); a line with broken units is finished without a rack — `brokenTo`, `brokenPlace` and `brokenNeedsPlace` are out of the draft, and the ready line never names *rak barang rusak*. The `brokenRack` mark (`dropped`, `conflict: true`) went with its words and Terima's *Belum tersimpan: rak barang rusak.* toast; the page's `pending.ts`, left empty, is deleted. The received line never carried a rack, so the server is unchanged. `BrokenUnitsCanGoOnARack` is replaced by `BrokenUnitsAreJustBroken` (*Broken, no rack*: note and photo, no choice, the line finished without a rack); `AcceptingSaysWhatWasNotKept` (*Nothing left unkept*) now pins that Terima says nothing was not kept.

## the-courier-slip-has-an-optional-photo

> Owner, in chat (2026-11-05): *"kurasa masuk akal kalau opsional"* — the `thoni` branch's photo of the courier's slip.

```
Biaya kurir di pintu
Jumlah [ Rp 15.000 ]   Untuk apa * [ biaya COD ]
Foto nota   [▣] nota.jpg ✕   [📷 Ganti Foto]   ⚠1 (at Terima)
```

| | |
| --- | --- |
| where | `CourierCharge`, under the amount and the note — so at **Tandai Tiba** and at **Terima** alike |
| required | no, at either act — the note still is, once there is an amount |
| the control | `features/restock/PhotoPick` — the broken photo's picker, moved out of the accept page so both use it: one photo, replaced or removed, the camera on a phone |
| ⚠ pending, `dropped` | not uploaded. At Tiba the whole charge is already not kept, so the dialog's one mark covers the photo too (its reason now says so); at Terima the charge is kept and the photo is not — the accept page's **1**. Terima's one toast lists what was not kept: *Belum tersimpan: foto nota, foto barang rusak, rak barang rusak.* |
| pinned by | `TheCouriersSlipTakesAPhoto`, `AcceptingSaysWhatWasNotKept`, `SetArrivedNotesTheChargeWithNoNote` (was `SignForBoxNotesTheCourierCharge`, renamed by #146) |

What it replaces: *"no photo — the courier's slip is not photographed"* in [the-cod-can-be-noted-when-the-box-arrives](#the-cod-can-be-noted-when-the-box-arrives).

✅ Built 2026-11-16 (backlog #66), at **Terima**: the slip is uploaded the moment it is picked, under the receiving warehouse (the label photo's way), and Terima sends its document id with the charge (`warehouse_additional_cost_file`); the accept keeps it on the restock beside the charge, only with a charge above 0 — with none it is dropped. The accept page's mark and Terima's *not kept* words for it are gone; Terima waits only for a slip still uploading (*foto nota masih diunggah*). **Tandai Tiba unchanged**: it keeps no charge yet, so its photo is still not uploaded and the dialog's one mark still covers it. Pinned by `TheCouriersSlipTakesAPhoto`, `AcceptingKeepsTheDoorsPhotos`, `AcceptingSaysWhatWasNotKept` (a slip without a charge is not sent).

🔄 2026-12-24 the control is a drop box, `features/restock/PhotoDrop`: [the-cod-form-is-drawn-after-the-mock](#the-cod-form-is-drawn-after-the-mock).

## the-rest-of-thonis-restock-stays-ours

> Owner, in chat (2026-11-05), on the differences still open: *"1. kita"*, *"3. belum tahu kondisi lapangan, tidak pernah
> ada barang gratis kurasa kecuali pindah gudang"*, *"4. kita"*, *"5. kita"* — and *"catatan, backendnya bukan urusan
> kita"*.

| the `thoni` design | stays ours |
| --- | --- |
| good + broken + lost typed to equal what was sent | *datang* and *rusak* are typed; the rest is **kurang** by arithmetic ([a-short-unit-at-the-door-is-missing](../../business/inventory/restock_decision.md#a-short-unit-at-the-door-is-missing)) |
| a line's total may be 0 | above 0 — no free goods but a warehouse transfer, which is not a restock |
| one product on several lines, one per supplier | one line per product ([a-product-appears-once-per-restock](../../business/inventory/restock_decision.md#a-product-appears-once-per-restock)) |
| returns run through the restock list and its Terima | returns stay apart, in the order flow |
| (already) Terima only after Tiba; no lost status; no edit, notes, Foto resi or store | ours, as built — Terima from Dalam Perjalanan ([the-cod-can-be-noted-when-the-box-arrives](#the-cod-can-be-noted-when-the-box-arrives)) |

The `thoni` branch's **backend** — its storage, tables, events and locks — is not weighed in this screen work.

What it replaces: nothing — the open half of [thonis-restock-is-weighed-one-feature-at-a-time](#thonis-restock-is-weighed-one-feature-at-a-time), closed.

## the-detail-pages-show-the-slip-and-the-broken-rack

> Owner, in chat (2026-11-05), on how the door's new extras read back on the detail pages: *"1. tampilkan 2. tampilkan"*.

```
selling, Ongkir COD     Rp 5.000 · Ongkos bongkar di gudang · [▣] ⚠2 · owed to Gudang Pusat
warehouse, money card   Rp 5.000 · Ongkos bongkar di gudang · [▣] ⚠4 · owed by Toko Melati
warehouse, Tempat       A-01 (5), B-02 (2)
                        Rusak 2 → A-01  ⚠3
```

| | |
| --- | --- |
| the slip | a thumbnail under the charge's note, opening it whole — on both detail pages, wherever the charge is shown |
| the rack | on the **warehouse's** page only, in the Tempat cell under the good units' places: *Rusak 2 → A-01*. The selling page shows no places at all, so none here either |
| one component | `features/restock/PhotoView` (was `BrokenPhotoView`) — the broken photo and the slip alike, given their words |
| ⚠ pending, `sample` | nothing keeps either (`photoSamples.ts`): a restock with a charge shows the same slip drawing; a line with broken units shows its first place as their rack. The selling page's slip is its **2** (its marks after it move up one); the warehouse page's rack is its **3**, the slip its **4** |
| the rack's conflict | it shows a broken unit on a rack, against [a-broken-unit-is-thrown-away](../../business/inventory/context_decision.md#a-broken-unit-is-thrown-away) — `conflict: true`, said in the strip ([a-conflict-with-a-business-decision-is-said-in-its-mark](context_decision.md#a-conflict-with-a-business-decision-is-said-in-its-mark)) |
| pinned by | `TheSlipIsShownWithTheCharge` (both pages), `TheBrokenRackIsUnderThePlaces` |

What it replaces: the slip and the rack shown nowhere after Terima ([the-courier-slip-has-an-optional-photo](#the-courier-slip-has-an-optional-photo), [a-broken-product-may-go-on-a-rack](#a-broken-product-may-go-on-a-rack)).

✅ Built 2026-11-16 (backlog #66), **the slip only**: both pages show the restock's OWN slip under the charge's note, read through `RestockDoorPhotos` (either side of the restock; a third team reads NotFound); a restock without one shows none. Its sample and pending mark are gone — the selling page's marks after it and the warehouse page's rack move up. **The rack is not built**: it waits on [a-broken-product-may-go-on-a-rack](#a-broken-product-may-go-on-a-rack) against [a-broken-unit-is-thrown-away](../../business/inventory/context_decision.md#a-broken-unit-is-thrown-away), so it stays a sample with its `conflict: true` mark. Pinned by `TheSlipIsShownWithTheCharge` (both pages), `NoKeptPhotoShowsNone` (warehouse).

🔄 *(2026-11-18)* The rack half is withdrawn — [a-restocks-broken-units-are-just-broken-for-now](../../business/inventory/context_decision.md#a-restocks-broken-units-are-just-broken-for-now): the warehouse page's *Rusak N → rack* line goes (backlog #77); the slip half stands (built 2026-11-16).

✅ **Removed 2026-11-18** (backlog #77), the rack half: the warehouse page's Tempat cell, and a phone's block, name the good units' places only — the sample *Rusak N → rack* line (`restock-detail-broken-rack-*`, drawn by `photoSamples.ts`'s `brokenRackSample`, the file now deleted) and its `brokenRack` mark (`sample`, `conflict: true`) are gone with their words; the page's `pending.ts`, left empty, is deleted. The slip half stands. `TheBrokenRackIsUnderThePlaces` is replaced by `TheBrokenUnitsHaveNoRack` (*Broken, no rack*).

## terima-starts-from-the-charge-noted-at-tiba

> Owner, in chat (2026-11-05): *"tiba dan diterima bisa mengubah ongkir, kalau sudah diset di tiba, diterima tidak perlu
> set lagi"*.

```
Tandai Tiba   Jumlah [ 15.000 ]  Untuk apa [ biaya COD ]      noted — not final
Terima        Jumlah [ 15.000 ]  Untuk apa [ biaya COD ]      opens with it, may change it — final
```

| | |
| --- | --- |
| both may change it | the charge and its note are typed at Tandai Tiba and again open at Terima ([the-cod-can-be-noted-when-the-box-arrives](#the-cod-can-be-noted-when-the-box-arrives)) |
| Terima opens with it | the accept page's charge and note start from the restock's own — read once per restock, so a refetch never overwrites what is being typed; the hint says *"Kalau sudah dicatat saat Tandai Tiba, sudah terisi di sini — ubah kalau berbeda."* |
| ⚠ pending, `missing` | Tandai Tiba keeps no charge yet, so today the charge opens empty and one noted at Tiba is typed again. The accept page's **1**, on the charge's title; its other marks move up one. The day Tiba keeps it, the page opens with it and the mark comes off |
| pinned by | `TheChargeOpensWithTheRestocks` (502 given a charge by hand) |

What it replaces: Terima always opening with an empty charge.

## the-warehouse-restock-detail-follows-the-screen-rules

> Owner, in chat (2026-11-05): *"inisiasi untuk detail restok warehouse"* — start the warehouse's restock page from the
> rules every screen follows.

```
┌ ▸ Kiriman    ┐   ←  JNE0123456789 ⧉  [Dalam Perjalanan]               [⊡ Tandai Tiba] [✓ Terima]
│   Pembayaran │   ┌ Kiriman ── Dari · Kurir · Foto label · Dibuat · Tiba ┐   ┌ Pembayaran ── Subtotal · Ongkir · Total ┐
│   Ongkir COD │   ┌ Produk ── the count, the places (two-line cells)     ┐   └ Ongkir COD (once accepted) · its slip    ┘
│   Produk     │   ┌ Catatan ── the selling team's, read · this warehouse's ┐
│   Catatan    │   ┌ Riwayat                                               ┐
└   Riwayat    ┘
```

| rule | applied |
| --- | --- |
| the selling page's shape | as [the-restock-detail-is-the-product-pages-shape](#the-restock-detail-is-the-product-pages-shape) — the two sides of one restock read alike: **one page of sections** (Kiriman, Pembayaran, Ongkir COD once accepted, Produk, Catatan, Riwayat) under a **nav** that scrolls and lights ([a-nav-jump-blinks-where-it-lands](context_decision.md#a-nav-jump-blinks-where-it-lands)); the money on the right where there is room ([payment-is-a-receipt-on-the-right](#payment-is-a-receipt-on-the-right)). It was a back button, a heading and five plain cards |
| the title | **the tracking number**, copyable — what finds the box at the door. **Never the order id**: it is the selling team's purchase term, as the account is (`RestockTitleRow withOrderId={false}`). It was *Restok #501* |
| back | its icon alone, in the title row — it was *← Kembali ke Restok* above it |
| sticky | [sticky-sticks-to-the-window](context_decision.md#sticky-sticks-to-the-window) · [a-sticky-bar-waits-for-the-whole-title-row](context_decision.md#a-sticky-bar-waits-for-the-whole-title-row) — the same row sticks, small, once the title scrolls away; on a phone the section chips stick at the top |
| [a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon) | Tandai Tiba, Terima, Cetak Label, Struk are their icons on a phone and in the sticky bar — `WarehouseRestockActions` gained the `compact` variant (`CompactActions`) and `idSuffix`. It was a ⋯ for one or two |
| [one-context-per-column-and-never-three-lines](context_decision.md#one-context-per-column-and-never-three-lines) | the product cell is two lines, its note an icon (`LineNoteIcon`, shared now); a problem cell is the count, then *worth · note* on one line; the Tempat cell the good places, then the broken rack. Each was three |
| [a-table-row-lights-up](context_decision.md#a-table-row-lights-up) | a line lights up under the pointer, every cell |
| [a-phone-reads-each-line-as-a-block](context_decision.md#a-phone-reads-each-line-as-a-block) | on a phone each line is a block — the product, the supplier, *10 × Rp 65.000* beside its total, *Datang · Baik*, each problem with its worth and note, the places. It was a ten-column table scrolling sideways |
| the notes | the selling team's note **read, never changed** here (`RestockNotes readOnly`) — with who and when (⚠ derived) — and this warehouse's own block (⚠ missing): one per writer ([the-notes-are-one-per-writer](#the-notes-are-one-per-writer)). It was the note's text alone |
| [motion-is-small-quick-and-shared](context_decision.md#motion-is-small-quick-and-shared) | the page rises in; a first load is the page's shape (`ListSkeleton`), not a spinner |
| [every-page-has-a-mobile-story](context_decision.md#every-page-has-a-mobile-story) · [a-page-story-has-its-shells-gutter](context_decision.md#a-page-story-has-its-shells-gutter) · [nothing-runs-past-a-phones-edge](context_decision.md#nothing-runs-past-a-phones-edge) | a **Default** and a **Mobile** story lead; the stories lost Storybook's `padded` layout; the Mobile story checks the edge |
| shared now | `RestockTitleRow`, `sections.ts`, `RestockFacts` (`DeliveryFacts` takes its party — *Tujuan* or *Dari*; `PaymentFacts` its account only when given; `CourierChargeFacts` its *owed* line) moved from the selling page to `features/restock/` |
| ⚠ pending | seven, in the page's order: the charge at Tiba (dropped, against a business decision) · the slip (sample) · the broken photo (sample) · the broken rack (sample, against a business decision) · who wrote the selling note (derived) · this warehouse's note (missing) · what an edit changed (missing) |
| pinned by | `Default`, `Mobile`, and every story of the page's folders |

What it replaces: the warehouse page's own layout — *Restok #501* over five cards, a ten-column table on a phone.

🔄 **2026-12-17** — *one page of sections* is the desktop's: on a phone the same sections are tabs, [the-phones-warehouse-restock-is-in-tabs](#the-phones-warehouse-restock-is-in-tabs).

## the-warehouse-reads-the-box-not-the-purchase

> Owner, in chat (2026-11-05), on the warehouse's restock page: *"di warehouse tidak perlu menampilkan pemasok"*, then
> *"harga barang dan totalnya juga tidak perlu, gambar perlu"*.

```
BEFORE  Produk · Pemasok · Dipesan · Datang · Baik · Rusak · Kurang · Tempat · Harga/pcs · Total     + Pembayaran
NOW     [▣] Produk · Dipesan · Datang · Baik · Rusak · Kurang · Tempat                               (no Pembayaran)
```

| | |
| --- | --- |
| the picture | each line leads with the product's picture (`ProductListItem`) — the crew matches a box by it before the SKU. Read with **this warehouse's** team, as the accept page reads its covers |
| no supplier | where it was bought is the selling team's purchase; nothing at the door turns on it. Gone from the table and from a phone's block |
| no price, no total | the goods' price per piece and the line's total are gone from the table; a phone's block says *Dipesan 10*, not *10 × Rp 65.000 … Rp 650.000* |
| no Pembayaran | its section (subtotal, shipping, total) is gone from the page and its nav — as the warehouse's list shows no restock value ([the-warehouse-sees-the-cod-it-paid](#the-warehouse-sees-the-cod-it-paid)). The warehouse's own money is the **Ongkir COD** it paid, on the right once accepted |
| kept | what a broken or missing unit was worth (*senilai Rp …*) beside its count |
| pinned by | `Default` (no Pembayaran, no supplier, no *Rp* in the lines), `Courier's charge owed back` |

What it replaces: the Pembayaran section, the supplier, *Harga/pcs* and *Total* in [the-warehouse-restock-detail-follows-the-screen-rules](#the-warehouse-restock-detail-follows-the-screen-rules); the story
*Deleted store named* on this page (a deleted supplier still shows on the selling team's page).

## the-warehouse-writes-its-own-note

> Owner, in chat (2026-11-05): *"bisa mengubah catatan waehouse"*.

```
[Penjual]  Ani Rahayu · 29 Okt 13:05 ⚠5            ← read, no Ubah
Untuk promo 10.10
──────────────────────────
[Gudang] ⚠6                          [✎ Ubah]     ← written here
Belum ada catatan dari gudang.
```

| | |
| --- | --- |
| each writer its own | on the warehouse's page Ubah sits on **the warehouse's** note, and the selling team's is read; on the selling team's page the reverse ([the-notes-are-one-per-writer](#the-notes-are-one-per-writer)) — `RestockNotes side="warehouse"` |
| the edit | the selling note's own — in place on a desktop, a sheet on a phone, the count, Batal | Simpan (`NoteEditor`, taken out of `SellingNote` so both use it) |
| ⚠ pending, `dropped` | nothing stores the warehouse's note: a save says *"Catatan gudang belum tersimpan"* and the block reads empty again. The page's **6**. On the selling team's page the block stays read and `missing` |
| pinned by | `TheWarehouseWritesItsOwnNote` |

What it replaces: the warehouse's note as a read-only, empty block on its own page.

✅ **Built 2026-11-16** — the warehouse's note is kept: `RestockRequestWarehouseNoteSet` stores it on the restock with its own
writer and time (inventory `00053`, `RestockRequest.warehouse_note` / `warehouse_note_by_user_id` / `warehouse_note_at_unix` /
`warehouse_note_by_is_override`), written by the receiving warehouse's roles only (the selling team that raised it reads
NotFound), and its change is an edit's row on the Riwayat (*Catatan gudang “…”*). The warehouse's Ubah saves it and reads it
back with who and when; the `warehouseNoteKept` mark (`dropped`) is gone. FROM WHEN the warehouse may write it stays
undecided ([the-notes-are-one-per-writer](#the-notes-are-one-per-writer)) — no status rule was picked: the page offers its
Ubah in every status, and the server refuses none. Spec: [rpc.md](../../services/inventory_service/rpc.md#the-warehouses-note--its-own-writer-written-by-the-receiving-warehouse-built-2026-11-16).

🔄 **2026-12-01** — the warehouse ADDS notes to the restock's one timeline (badged *Gudang*) instead of rewriting its own note; `RestockRequestWarehouseNoteSet` gives way to `RestockRequestNoteAdd` ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)).

✅ **Built 2026-12-01 (#210)** — the warehouse's page adds to the restock's one timeline ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)): the server badges the note *Gudang*, it lands on top, and no status refuses one. Its *Ubah*, `WarehouseNoteBlock` and the screen's call of `RestockRequestWarehouseNoteSet` are gone. Pinned by `TheWarehouseAddsAsGudang` (page and component).

## the-charge-is-asked-for-before-it-is-filled

> Owner, in chat (2026-11-05): *"tandai tiba kasih keterangan jelas kalau tidak wajib diisi, catatannya textarea"*, then
> *"gini aja, default formnya ongkir dsb itu disabled, baru enabled saat interaksi tertentu, saran?"* — *"oke"* to a tick
> that reveals the fields; then *"desain kurir meminta ongkir di tandai tiba aku belum suka, ada desain lain?"*, and the
> radio pill picked of three.

```
Ongkir COD dari kurir
(• Tidak ada) (  Ada  )                             the default — nothing to fill, nothing checked, nothing sent
(  Tidak ada) (• Ada  )
  Jumlah *     [ Rp 15.000 ]
  Untuk apa *  [ biaya COD …            ] 9/200    ← a textarea
  Foto nota (opsional)  [📷 Tambah Foto]
```

| | |
| --- | --- |
| the question | two **radio pills**, *Tidak ada* · *Ada*, under the section's title — *Ongkir COD dari kurir*, the owner's word — and its hint; *Tidak ada* by default. A radio pill because every choice in a dialog is one ([a-dialog-choice-is-a-radio-pill](financial_accounts_decision.md#a-dialog-choice-is-a-radio-pill)); that it is optional is said by the question itself, no *Tidak wajib* badge. A tick was tried first and turned down, as was a *+ Tambah* button and a folded section |
| hidden, not disabled | on *Tidak ada* the fields are not drawn: the sign dialog is narrow, and a disabled field still reads as something to fill |
| on *Ada* | the **amount and the note are required** — the person has said there was a charge. The act waits for both; the note's error shows once there is an amount, so a fresh *Ada* is not all red; Terima's line under its button says which is missing. The slip's photo stays *(opsional)* |
| the note | a **textarea**, two rows growing, with its count (*9/200* — `a-limited-field-shows-its-count`) |
| back to *Tidak ada* | the fields go and nothing is sent — what was typed is kept on screen, in case *Ada* comes back |
| at Terima | the same pills; they open on **Ada** when the restock already carries a charge ([terima-starts-from-the-charge-noted-at-tiba](#terima-starts-from-the-charge-noted-at-tiba)) |
| pinned by | `TheChargeIsAskedFirst` (`Features/Restock/CourierCharge`), `SetArrivedNotesTheChargeWithNoNote` (was `SignForBoxNotesTheCourierCharge`, renamed by #146), `ACourierChargeNeedsNoNote` (was `ACourierChargeNeedsANote`, renamed by #146), `TheChargeOpensWithTheRestocks`; e2e *Accept: a delivery is counted…* picks *Ada* |

What it replaces: the amount and the note always open in [the-cod-can-be-noted-when-the-box-arrives](#the-cod-can-be-noted-when-the-box-arrives) and on the accept page, with the note a
one-line input.

🔄 *(2026-11-27, owner)* On *Ada* only the amount is required now; the note is optional: [the-couriers-charge-note-is-optional](../../business/balance/context_decision.md#the-couriers-charge-note-is-optional).

🔄 *(2026-12-16, owner)* Terima no longer asks: its card says the charge and Ubah / Tambah opens a dialog of the form alone — [the-accept-cod-is-its-info-and-a-button](#the-accept-cod-is-its-info-and-a-button). Tandai Tiba keeps the pills.

## the-restock-page-leads-with-the-box

> Owner, in chat (2026-11-05), on the warehouse's restock page: *"karena ini gudang, produk taruh atas, lalu info ada di
> kanan"*, *"di produk kasih statistik"* — then *"kurasa selling juga sama, infonya di atas ongkir berarti"*.

```
┌ ▸ Produk     ┐   ←  title row
│   Kiriman    │   ┌ Produk ─────────────────────────────────────┐   ┌ Kiriman ──── Dari/Tujuan · Kurir · … ┐
│   Pembayaran │   │ [Produk 2] [Datang 29] [Baik 27] [Rusak 2] [Kurang 1] │   ┌ Pembayaran (selling only)            ┐
│   Ongkir COD │   │ the lines …                                  │   └ Ongkir COD (once accepted)           ┘
│   Catatan    │   ┌ Catatan ┐ ┌ Riwayat ┐
└   Riwayat    ┘
```

| | |
| --- | --- |
| the order | **Produk first**, then the info — Kiriman, Pembayaran (the selling team's page only, [the-warehouse-reads-the-box-not-the-purchase](#the-warehouse-reads-the-box-not-the-purchase)), Ongkir COD once accepted — then Catatan and Riwayat. The nav follows that order; the pending marks are numbered by it |
| where there is room (`xl`) | the main column holds Produk, Catatan, Riwayat; a 20rem column on the right holds the info, **Kiriman over the money**. Kiriman's facts take one a row there |
| one column | the nav's order, Produk first |
| the statistics | the Produk section opens with **five cards** (`BoxStats`, shared): *Produk* — how many, and the pieces ordered; *Datang* — of how many ordered; *Baik* — into stock; *Rusak*; *Kurang*. Before the count the four read "—", *belum dihitung*. They replace the *Baik dari dipesan* line under the table |
| no money in them | the cards count pieces only — the warehouse sees no restock value, and the selling page has its money in Pembayaran |
| the marks moved | the warehouse page: the charge at Tiba 1, the broken photo 2, the broken rack 3, the slip 4, then the notes and the trail; the selling page: the cancel check 1, the broken photo 2, the slip 3, then the notes and the trail |
| pinned by | `TheStatisticsLeadTheBox`, `TheStatisticsWaitForTheCount` and `Default` (Produk leads the nav) on the warehouse's page; the selling page's stories at their new marks |

What it replaces: Kiriman first and the money on the right in [the-restock-detail-is-the-product-pages-shape](#the-restock-detail-is-the-product-pages-shape) and [the-warehouse-restock-detail-follows-the-screen-rules](#the-warehouse-restock-detail-follows-the-screen-rules); the
*Baik dari dipesan* line under both pages' tables.

## the-warehouse-sees-the-ongkir-it-paid

> Owner, in chat (2026-11-05): *"di gudang nilai ongkir harusnya juga ditampilkan, di mana saranmu?"* — then, to Kiriman
> after the courier, *"okeee, tapi ongkirnya yang dibayar gudang, beda dengan yang dibayar seller, dibayar selling kita
> tidak perlu tahu"*.

```
┌ Kiriman ─────────────────────────────┐
│ Dari         Toko Melati              │
│ Kurir        [JNE]                    │
│ Ongkir COD   Rp 5.000                 │   ← what THIS warehouse paid at the door
│              Ongkos bongkar di gudang │
│              [▣] ⚠4                   │
│              ditagih ke Toko Melati   │
│ Foto label   Lihat foto ↗             │
│ Dibuat · Tiba                         │
└───────────────────────────────────────┘
```

| | |
| --- | --- |
| which ongkir | the warehouse's own: the **COD charge it paid the courier** (`warehouse_additional_cost`), with its note, its slip and who owes it back. **Not** the selling team's ongkir (`shipment_cost`) — that is its purchase, and nothing at the door turns on it ([the-warehouse-reads-the-box-not-the-purchase](#the-warehouse-reads-the-box-not-the-purchase)) |
| where | a **fact in Kiriman, after the courier** — the courier and what it was paid read together (`DeliveryFacts withCourierCharge`). The Ongkir COD **section** is gone from this page and its nav |
| before the count | the restock carries no charge until Terima (the one noted at Tiba is not kept — [the-cod-can-be-noted-when-the-box-arrives](#the-cod-can-be-noted-when-the-box-arrives)), so the fact reads "—" |
| the selling team's page | unchanged — its Ongkir COD stays a section on the right, under Pembayaran |
| pinned by | `TheCouriersChargeIsOwedBack` (inside Kiriman, no section, no selling ongkir), `BeforeTheCountTheOngkirIsADash` |

What it replaces: the warehouse page's Ongkir COD section on the right in [the-restock-page-leads-with-the-box](#the-restock-page-leads-with-the-box).

## a-door-photo-is-a-thumbnail-that-opens-whole

> Owner, in chat (2026-11-05): *"gambar rusak di selling perkecil saja, nanti bisa preview lagi, soalnya sepertinya yang
> sekarang kepotong"*.

```
BEFORE  Penyesuaian dialog   Rusak 2 · senilai … · Karung sobek
                             [ the photo, the dialog's width, cut to 14rem high ]

NOW                          Rusak 2 · senilai … · Karung sobek
                                                           [▣] ⚠2   → opens the photo whole
```

| | |
| --- | --- |
| everywhere | the broken photo and the courier's slip are the same 40px thumbnail in every place they are read back — the selling page's Penyesuaian dialog, a phone's block, the warehouse page's Rusak cell, the Ongkir COD fact |
| the preview | a click opens the photo **whole**, at the dialog's width with its own height — nothing cut. From the Penyesuaian dialog it opens over it, and Esc shuts the photo first |
| in the dialog | held right, with the row's figures and note |
| one shape | `PhotoView` lost its `full` variant and its caption — it only draws the thumbnail now |
| pinned by | `TheBrokenRowShowsItsPhoto` (the thumbnail at most 48px wide, opened whole, shut in order) |

What it replaces: the photo at the dialog's width in [the-detail-pages-show-the-broken-photo](#the-detail-pages-show-the-broken-photo).

## the-restock-accept-follows-the-screen-rules

> Owner, in chat (2026-11-05): *"sekarang inisiasi restock accept"* — start Terima from the rules every screen follows.

```
desktop   ←  Terima Kiriman  [Tiba]                      12 dari 17 pcs di dalam paket
                                          ⓘ Belum diisi: penempatan · Kopi Arabika 250g  +1 lainnya   [⊡ Terima Kiriman]
phone     ←  Terima Kiriman  [Tiba]                                                                   [⊡]
          12 dari 17 pcs di dalam paket
          ⓘ Belum diisi: jumlah diterima · Kopi Arabika 250g  +1 lainnya
```

| rule | applied |
| --- | --- |
| [a-save-button-says-what-it-waits-for](context_decision.md#a-save-button-says-what-it-waits-for) | the line by Terima is `ReadyLine` — the first thing missing, in the page's order: the charge's amount, its note, then each unfinished line by its product and its first blocker (*jumlah diterima*, *hitungan yang pas*, *rak barang rusak*, *penempatan*); the rest under *+n lainnya*; ✓ *Siap diterima*. It was *2 baris belum selesai*, then the charge's own sentences, one at a time |
| [a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon) | on a phone Terima is its icon on the header's row (`CompactActions`), not a ⋯ holding one item |
| [an-action-button-carries-its-icon](context_decision.md#an-action-button-carries-its-icon) | Terima carries the icon of the act that opens it (`PackageCheck`, as in `WarehouseRestockActions`); *Semua Tiba* and *Buka Restok* carry theirs |
| [a-form-returns-where-it-was-opened](context_decision.md#a-form-returns-where-it-was-opened) | Back and Terima go where the page was opened — the list with its filters, or the restock's page (*"kalau detail ke detail, kalau list ke list"*, said on the restock form). `WarehouseRestockActions` records the opener. **Reached by a link, the restock's page**, not the list: it is what Terima was about, and it was where both went before |
| [every-form-field-shows-an-example](context_decision.md#every-form-field-shows-an-example) · [a-limited-field-shows-its-count](context_decision.md#a-limited-field-shows-its-count) | a problem's note is a labelled field — *Catatan barang rusak (opsional)* — with an example in it (*Contoh: karung sobek, isi tumpah*) and *0/200* under it; a textarea, as the charge's note is. Its label was its placeholder, gone once typed. The charge's example reads *Contoh: …* (it was *mis. …*) |
| counts keep their blank | *Diterima*, *Rusak* and a placement's quantity show no example: a blank count is **not counted yet**, never 0, and a number in the box would read as one |
| [a-date-speaks-the-apps-language](context_decision.md#a-date-speaks-the-apps-language) · [a-table-date-is-short-and-every-time-is-wib](context_decision.md#a-table-date-is-short-and-every-time-is-wib) | *Dibuat* and *Diterima di pintu* in the summary are `formatUnixDate` — the app's language, Jakarta time. They were the browser's |
| [motion-is-small-quick-and-shared](context_decision.md#motion-is-small-quick-and-shared) | the page rises in; a first load is the page's shape (`ListSkeleton`), not a spinner |
| [every-page-has-a-mobile-story](context_decision.md#every-page-has-a-mobile-story) · [nothing-runs-past-a-phones-edge](context_decision.md#nothing-runs-past-a-phones-edge) · [stories-are-grouped-by-the-part-of-the-screen](context_decision.md#stories-are-grouped-by-the-part-of-the-screen) | **Default** and **Mobile** lead; the rest are folders — Accept, Charge, Count, PutAway, States — each story a short name. The Mobile story checks Terima sits on the back arrow's row and the edge |
| kept as it was | the three columns ([a-counted-line-is-three-columns](context_decision.md#a-counted-line-is-three-columns) — this page is where that frame came from); the sticky header ([sticky-sticks-to-the-window](context_decision.md#sticky-sticks-to-the-window)); the summary's cap at the left ([a-narrowed-page-stays-at-the-left](context_decision.md#a-narrowed-page-stays-at-the-left)); the money field's 0 |
| ⚠ pending | unchanged — the charge from Tiba (missing), the slip (dropped), the broken photo (dropped), the broken rack (dropped, against a business decision) |
| pinned by | `Default`, `Mobile`, and every story of the page's folders — `What it waits for`, `From the list · back`, `From the list · Terima`, `Broken note` are new |

What it replaces: the header's *n baris belum selesai* line, the phone's ⋯ for one item, the problem notes' label as their
placeholder, the browser's dates, the spinner, and Back and Terima always landing on the restock's page.

## the-accept-page-puts-the-box-left-and-the-info-right

> Owner, in chat (2026-11-05): *"kemabli ke restok di accept icon saja, produk semua di kiri, info lain di kanan"*.

```
from xl   ←  Terima Kiriman [Tiba]                         12 dari 17 pcs · ⓘ Belum diisi: …   [⊡ Terima Kiriman]
          ┌ Kopi Arabika 250g ─────────────────────────────────┐   ┌ Restok · Tim · Orang ┐
          │ what it is │ what arrived │ where it goes          │   ┌ Paket                ┐
          └────────────────────────────────────────────────────┘   ┌ Nilai                ┐
          ┌ Beras Pandan Wangi 5kg ────────────────────────────┐   ┌ Ongkir COD dari kurir┐
          └────────────────────────────────────────────────────┘        20rem

a line card, by ITS column's width:
  ≥ 52rem   what it is │ what arrived │ where it goes            three, as before
  ≥ 34rem   what it is                                          the typed two side by side under it
            what arrived │ where it goes
  narrower  what it is / what arrived / where it goes           stacked — a phone
```

| | |
| --- | --- |
| the columns | every line in the **main column**; the restock's record (`AcceptSummary`, its three cards one under another) and the courier's charge, now in a card of its own, in a **20rem column on the right** — from `xl`, the warehouse restock page's breakpoint and width ([the-restock-page-leads-with-the-box](#the-restock-page-leads-with-the-box)). A JS branch, so no card exists twice |
| narrower | one column, **the lines first**, then the info — as the warehouse's page leads with the box on a phone. It was the info first, the lines under it |
| a line card | arranges [a-counted-line-is-three-columns](context_decision.md#a-counted-line-is-three-columns)'s three parts by the **width of the lines' column**, not the window's — beside the info column a card is ~650px wide on a 1280px screen with the sidebar, too narrow for three. Between 34rem and 52rem a middle arrangement: what it is on top, what arrived and where it goes side by side under it. The column is measured (`lib/useElementWidth`): the app's stylis passes no `@container` |
| back | **its icon alone** on every width — as on the restock's own page (`RestockTitleRow`); its words are its name and its hover. It was *← Kembali ke Restok* on a desktop |
| what Terima waits for | the ready line follows the new page order: each unfinished line first, then the charge |
| ⚠ pending | renumbered to the page's order: **1** the broken photo, **2** the broken rack, **3** the charge from Tiba, **4** the slip |
| pinned by | `Default` (back has no words; the lines come before the info, the charge in it). The wide columns and the three arrangements are read off screenshots — the story runner's canvas is phone-width |

What it replaces: Terima's info above its lines across the page's width, the courier's charge bare on the page, the line
card's three columns from the window's `xl`, and the labelled back button.

## the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid

> Owner, in chat (2026-11-05), on Terima's info column: *"id restok, tim dan usernya simpel saja, gambarnya kecil"*, then
> *"nilai tidak perlu, kecuali ongkir yang dibayar gudang"*.

```
BEFORE  ┌ Restok                       ┐   ┌ Paket                ┐   ┌ Nilai                        ┐
        │ #502                         │   │ Resi · Kurir         │   │ Barang · Ongkir · Total      │
        │ Tim                          │   │ Order ID · Dibuat    │   │ Biaya kurir — utang penjual  │
        │ [TM] Toko Melati  [Selling]  │   │ Diterima di pintu    │   └──────────────────────────────┘
        │ Orang                        │   └──────────────────────┘
        │ [AR] Ani Rahayu  @ani        │
        └──────────────────────────────┘

NOW     ┌ Restok  #502              ┐   ┌ Paket                       ┐
        │ Tim     ▪ Toko Melati     │   │ Resi · Kurir · Order ID     │
        │ Orang   ● Ani Rahayu      │   │ Dibuat · Diterima di pintu  │
        └───────────────────────────┘   │ ─────────────────────────── │
                                        │ Ongkir COD dibayar gudang   │
                                        │ Rp 5.000                    │
                                        │ Diganti oleh Toko Melati    │
                                        └─────────────────────────────┘
```

| | |
| --- | --- |
| who | one line each — *Restok #502*, *Tim*, *Orang* — labels in a narrow column, values beside; the team and the person at the smallest avatar with their name alone: no type badge, no username. `TeamItem` gained `size="xs"`, as `UserItem` has (story `Small`) |
| no value | the goods, the shipping and the total are gone — the selling team's purchase, as on the warehouse's restock page ([the-warehouse-reads-the-box-not-the-purchase](#the-warehouse-reads-the-box-not-the-purchase)) |
| the ongkir it paid | the one figure of money left: **Ongkir COD dibayar gudang**, *Diganti oleh {team}*, at the foot of the parcel card — live, it follows the charge typed below; as the warehouse page's Kiriman carries it ([the-warehouse-sees-the-ongkir-it-paid](#the-warehouse-sees-the-ongkir-it-paid)) |
| kept | the parcel's facts, the Order ID among them, and the selling team's note |
| pinned by | `Default` (the team and the person by name, no badge, no username), `Ongkir it paid` (no total, the owed line following the charge) |

What it replaces: the Nilai card and the who card's large avatars in
[the-accept-page-puts-the-box-left-and-the-info-right](#the-accept-page-puts-the-box-left-and-the-info-right).

🔄 *(2026-12-16, owner)* *Orang* is *Oleh*, and the charge's card sits above the who card — [the-accept-cod-is-its-info-and-a-button](#the-accept-cod-is-its-info-and-a-button); the who card is titled *Restok #502* with an icon, the parcel card *Paket* — [the-accept-info-cards-are-titled-as-the-order-details](#the-accept-info-cards-are-titled-as-the-order-details).

🔄 **2026-12-16** — the notes leave Paket for a card of their own ([the-accept-notes-are-a-card-of-their-own](#the-accept-notes-are-a-card-of-their-own)).

## the-accept-line-shows-no-price

> Owner, in chat (2026-11-05): *"harga per pcs tidak perlu, kita tidak wajib tahu harga"*.

```
BEFORE  Kopi Arabika 250g · CV Cahaya Abadi · Dipesan 12        NOW   Kopi Arabika 250g · CV Cahaya Abadi · Dipesan 12
        ───────────────
        Harga / pcs        Rp 33.333 / pcs
        Biaya / pcs (HPP)  Rp 34.216 / pcs
                                       …                               …
        Rusak   senilai Rp 34.216   1                                  Rusak   senilai Rp 34.216   1   ← kept
```

| | |
| --- | --- |
| gone | the line's price per piece and its HPP — the warehouse need not know what the selling team paid |
| kept | what a broken or missing unit was worth (*senilai …*), filled by the system from the landed price — as the warehouse's restock page keeps it. The courier's charge still moves it |
| pinned by | `Worth, at the landed price` (no price per piece), `Ongkir it paid` (the worth moves with the charge); the e2e reads the worth for the same |

What it replaces: the two prices per line asked for when the accept page was first built.

## the-box-count-says-its-state-in-colour

> Owner, in chat (2026-11-05): *"keterangan n dari n pcs di atas buat lebih kelihatan secara warna"*.

| the box | the badge |
| --- | --- |
| a line still uncounted | **info** — *0 dari 17 pcs di dalam paket* |
| every line counted, the box whole | **success** |
| every line counted, short | **warning** — the missing units |
| more than ordered | **error** — the selling team edits the line first |

A `Badge` with the box icon, beside Terima on a desktop and under the header on a phone; the ready line stays under it.
Pinned by `Default` (info), `Counts the box in` (warning, 16 of 17), `What it waits for` (success).

What it replaces: the count as plain text.

## a-problem-note-is-a-two-row-textarea

> Owner, in chat (2026-11-05): *"sama catatan pakai textarea"*.

A broken or missing unit's note is a **two-row** textarea that grows, as the courier's charge's note is — it was one row,
which read as an input. Pinned by `Broken note`.

What it replaces: the one-row textarea in [the-restock-accept-follows-the-screen-rules](#the-restock-accept-follows-the-screen-rules).

## one-rack-once-per-line

> Owner, in chat (2026-11-06): *"1 produk penempatan tidak boleh rak sama, disabled yang sudah dipilih"*, then — to a
> *sudah dipilih* beside the taken rack — *"rak sudah dipilih tidak perlu keterangan sudah di pilih, disabled saja"*.

```
Taruh ke penempatan
[ A-01-1 — Aisle A bawah   ⌄ ]  [−][ 6 ][+]
[ Pilih penempatan         ⌄ ]  [−][ 4 ][+]
  ┌──────────────────────────────┐
  │ A-01-1 — Aisle A bawah       │   ← disabled, greyed — no words beside it
  │ A-01-2 — Aisle A tengah      │
  │ B-02-1 — Aisle B bawah       │
  └──────────────────────────────┘
```

| | |
| --- | --- |
| the rule | within one line, a rack is named once: each placement row's picker shows the racks the line's OTHER rows hold **disabled** — greyed and unpickable, with no words beside it; listed, not hidden; freeing the other row frees it |
| a chip | a *Pernah ditaruh di sini* chip for a rack a row already holds is off — it must not make the duplicate the picker refuses |
| the picker | `RackSelect` gained `takenRackIds` (story `TakenRacksAreDisabled`); its own value is never taken from itself |
| kept | the line's `duplicate` check (`draft.ts`) — the accept handler refuses a rack twice too |
| the broken rack | covered too, since it became a row of the same panel ([the-broken-units-rack-is-a-marked-placement](#the-broken-units-rack-is-a-marked-placement)) — the broken units' rack and the good units' racks are disabled for each other |
| pinned by | `Every good unit placed, a rack once` |

What it replaces: a rack picked twice and then flagged *Penempatan dipakai dua kali*.

🔄 *(2026-11-18)* Its *broken rack* row is history: the broken units take no rack ([a-restocks-broken-units-are-just-broken-for-now](../../business/inventory/context_decision.md#a-restocks-broken-units-are-just-broken-for-now)); the rule now holds between the good rows only (backlog #77).

## the-ordered-count-is-highlighted-in-pcs

> Owner, in chat (2026-11-06): *"jumlah di produk kasih pcs, dan highlight biar langsung ketahuan"*.

```
BEFORE  Dipesan 12                      NOW  ┌─────────────────────┐
        Tim penjual: extra stock             │ Dipesan   12 pcs    │   primary.subtle, the number 20px bold
                                             └─────────────────────┘
                                             Tim penjual: extra stock
```

The number the box is checked against, in **pcs**, on a pale primary (indigo) ground with the figure large — found at a
glance down a long delivery. Pinned by `Default`.

What it replaces: *Dipesan 12* as a bold line.

## the-cod-paid-is-said-in-its-own-section

> Owner, in chat (2026-11-06), on Terima's courier charge: *"harusnya tidak perlu set lagi"*, *"kalau sudah paid, tidak
> perlu set lagi"*, then — after two tries — *"bukan, gini, di paket ongkir hilangkan, di section ongkir cod dari kurir kasih
> teks keterangan berapa yang dibayarkan, nanti ada interaksi untuk bisa mengubahnya"*.

```
Paket                                   ← no ongkir here any more
Resi · Kurir · Order ID · Dibuat · Diterima di pintu

Ongkir COD dari kurir ⚠3                                   [✎ Ubah]
Dibayar gudang  Rp 15.000                                  ← the text: what the warehouse paid
Biaya COD · diganti oleh Toko Melati

  — with none —  Tidak ada ongkir COD yang dibayar gudang.

after Ubah:   the charge's form — (Tidak ada) (Ada), Jumlah, Untuk apa, Foto nota — with what is there   [✓ Selesai]
```

| | |
| --- | --- |
| Paket | carries **no ongkir** — the *Ongkir COD dibayar gudang* fact at its foot is gone |
| the section | says, as **text**, what the warehouse paid: *Dibayar gudang* **Rp 15.000**, then *its note · diganti oleh {team}*; with none, *Tidak ada ongkir COD yang dibayar gudang.* — under the title and its mark, with no hint: the text says who paid and who owes it (owner: *"teksnya kepanjangan"*). The form's hint is one short sentence — *Diminta kurir saat paket diserahkan.* (`ChargeSection`, the page's own) |
| Ubah | the one interaction: it turns the text into the charge's form (`CourierCharge` — asked first, then filled) holding what is there, so a charge set at Tiba is never typed again ([terima-starts-from-the-charge-noted-at-tiba](#terima-starts-from-the-charge-noted-at-tiba)). **Selesai** folds it back, once Ada has an amount and its note (or Tidak ada); Terima sends what is in it either way |
| what Terima waits for | the box only while the text shows — a charge in the form still being filled is named in the ready line, as before |
| the stories | under *RestockAccept / Charge*: `Ongkir it paid` (none; Ubah, 5.000 and its note, Selesai — the text says it; the worth moves), `Opens with Tiba's charge` (the page as it opens — the text, no fields), `Tiba's charge, accepted` (counts the box, accepts — 15.000 and *Biaya COD* sent untouched), `Tiba's charge, changed` (Ubah opens Tiba's values; 20.000, Selesai). The e2e presses Ubah before Ada |
| ⚠ still | Tandai Tiba keeps no charge yet, so in the app the text opens on *Tidak ada* — the page's mark **3** (`codFromArrival`, missing) |

What it replaces: the same day's tries, none committed — a ✓ over the filled form, then the charge read behind an Ubah,
then an info box over the filled form; the *Ongkir COD dibayar gudang* fact in Paket of
[the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid](#the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid); the
charge's form always open on the page; and the form's hint sentence *"Kalau sudah dicatat saat Tandai Tiba, sudah terisi di
sini — ubah kalau berbeda"* of [terima-starts-from-the-charge-noted-at-tiba](#terima-starts-from-the-charge-noted-at-tiba).

🔄 *(2026-12-16, owner)* Ubah opens a dialog of the form alone — no pills, no Selesai — and Tambah stands in its place with no charge: [the-accept-cod-is-its-info-and-a-button](#the-accept-cod-is-its-info-and-a-button). The text reads as the owner's mock — *Rp 15.000 · the note · Akan ditagih ke {team}*, on a grey ground: [the-accept-cod-reads-as-the-owners-mock](#the-accept-cod-reads-as-the-owners-mock).

## the-pcs-alone-is-highlighted

> Owner, in chat (2026-11-06): *"pcsnya kebesaran, highlightnya n pcs saja entah di produk dan di atas"*.

```
a line      BEFORE  ┌ Dipesan   12 pcs ┐          NOW  Dipesan [12 pcs]
                    └──────────────────┘ 20px
the header  BEFORE  [▣ 0 dari 17 pcs di dalam paket]         NOW  [0 dari 17 pcs] di dalam paket
```

| | |
| --- | --- |
| the mark | only the count in pcs is highlighted — a small subtle `Badge` at the text's size (`PcsMark`, the page's own) — and the words around it are plain text |
| a line | *Dipesan* in bold, then **[12 pcs]** in the primary tone. It was a 20px figure on a box of its own ([the-ordered-count-is-highlighted-in-pcs](#the-ordered-count-is-highlighted-in-pcs)) |
| the header | **[0 dari 17 pcs]** in the box's tone ([the-box-count-says-its-state-in-colour](#the-box-count-says-its-state-in-colour), unchanged), then *di dalam paket*. It was the whole sentence in a large badge with an icon |
| pinned by | `Default` (the line's pcs badge at most 14px, the header's pcs and its words), `Counts the box in` (16 dari 17 pcs) |

What it replaces: the 20px ordered figure on its box, and the header's whole sentence in a badge.

🔄 **2026-12-16** — the header reads *Diterima [n dari m pcs]*, no *di dalam paket* ([the-header-count-reads-diterima](#the-header-count-reads-diterima)).

## the-line-reads-ordered-then-what-it-came-to

> Owner, in chat (2026-11-06), on a Terima line: *"supplier tidak perlu, keterangan baik, rusak, kurang taruh di bawah
> dipesan pcs produk"*.

```
BEFORE  [▣] Kopi Arabika 250g        │ Yang tiba                         NOW  [▣] Kopi Arabika 250g        │ Yang tiba
            SKU-KOPI-250             │ Diterima * [12]  Rusak [1]                  SKU-KOPI-250             │ Diterima * [11]  Rusak [1]
        CV Cahaya Abadi · Other      │ ───────────                              Dipesan [12 pcs]             │ ▌ Rusak [1 pcs] …
        Dipesan [12 pcs]             │ Baik — masuk stok     11                 Tim penjual: extra stock     │ ▌ Kurang [1 pcs] …
        Tim penjual: extra stock     │ Rusak  senilai …       1                 ───────────
                                     │ Kurang                 0                 Baik — masuk stok      10    ← success
                                                                                 Rusak  senilai …        1    ← error
                                                                                 Kurang senilai …        1    ← warning
```

| | |
| --- | --- |
| no supplier | where it was bought is gone from the line — the selling team's purchase, as on the warehouse's restock page ([the-warehouse-reads-the-box-not-the-purchase](#the-warehouse-reads-the-box-not-the-purchase)). The page no longer reads the suppliers at all |
| what it came to | *Baik — masuk stok*, *Rusak* and *Kurang* — worked out, never typed — sit in the **product's column, under *Dipesan* and the selling team's note**: what was ordered, then what the box came to. Each problem keeps what it was worth; each row takes its tone once it is above 0 (good success, broken error, missing warning) |
| the count column | holds only what is typed: *Diterima*, *Rusak*, and the two problem blocks ([the-broken-and-the-missing-are-blocks-of-their-own](#the-broken-and-the-missing-are-blocks-of-their-own)) |
| pinned by | `Default` (no supplier; the outcome under *Dipesan*, dashes before counting); the e2e checks no supplier on the line |

What it replaces: the supplier on a Terima line, and the worked-out figures at the foot of *Yang tiba*.

🔄 **2026-12-16** — the outcome's figures are pills, the worth a grey *−Rp* badge with a tooltip, *Baik* alone ([the-line-outcomes-are-pills-and-the-loss-a-grey-badge](#the-line-outcomes-are-pills-and-the-loss-a-grey-badge)); the expiry under it ([the-terima-expiry-sits-under-the-detail](#the-terima-expiry-sits-under-the-detail)).

## the-broken-and-the-missing-are-blocks-of-their-own

> Owner, in chat (2026-11-06): *"pembagian rusak dan kurang perjelas, yang sekarang terasa menyatu"*.

```
Yang tiba
Diterima * [−][11][+]   Rusak [−][1][+]
┃ ⊠ Rusak [1 pcs]                          ← an error edge and heading
┃ Catatan barang rusak (opsional) [ … ]
┃ [📷 Tambah Foto] ⚠1
┃ Barang rusak (• Dibuang) ( Ditaruh di rak ⚠2 )

┃ ⊟ Kurang [1 pcs]                         ← a warning edge and heading
┃ Catatan barang kurang (opsional) [ … ]
```

| | |
| --- | --- |
| a block each | broken and missing are each a **bordered block** with a 3px edge and a heading in its tone — *Rusak* error, *Kurang* warning — its icon and its count in pcs (`PcsMark`). Under the heading, only what that problem asks: broken its note, photo and where the units go; missing its note |
| when | a block shows once its problem is there — broken above 0 and not above received; missing above 0 — as the fields under them did |
| why | the broken note, photo and rack choice ran straight into the missing row and its note in one list, so where one ended and the other began was not plain |
| pinned by | `Missing, worked out` (the missing block, in warning, with no broken block beside it); `Broken note`, `Broken photo`, `Broken onto a rack` work inside the broken block |

What it replaces: the broken and missing details as one running list under the worked-out figures.

🔄 *(2026-11-18)* *Broken onto a rack* in its pinned-by is gone with the rack choice ([a-restocks-broken-units-are-just-broken-for-now](../../business/inventory/context_decision.md#a-restocks-broken-units-are-just-broken-for-now), backlog #77); the block keeps its count, note and photo.

🔄 **2026-12-16** — the blocks are info with Tambah / Ubah opening a dialog ([the-problem-notes-are-info-that-opens-a-dialog](#the-problem-notes-are-info-that-opens-a-dialog)).

## putaway-waits-for-the-count

> Owner, in chat (2026-11-06): *"disabled penempatan jika diterima belum di set, masimalnya ikut ke diterima"*.

```
before Diterima       Taruh ke penempatan              [Hitung dulu]
                      [ Pilih penempatan  ⌄ ]  [−][ 0 ][+] 🗑      ← all greyed, nothing pickable
                      [+ Pisah ke Penempatan Lain]

Diterima 12, Rusak 2  [ A-01-1             ⌄ ]  [−][ 10][+]       ← open; a row holds at most 10
```

| | |
| --- | --- |
| locked | until *Diterima* is set the put-away panel is **off** — its pickers, counts, *Pernah ditaruh di sini* chips, Split and the bin; the corner badge says *Hitung dulu*. There is nothing to place before the box is counted |
| the most | once counted, a good units' row holds **at most what Diterima leaves good** — Diterima − Rusak — and a larger number settles back to it as the box is left. Not Diterima itself: the broken units have their own row when they go onto a rack ([the-broken-units-rack-is-a-marked-placement](#the-broken-units-rack-is-a-marked-placement)) |
| pinned by | `Locked until counted` (off before, open after; 20 settles on 10) |

What it replaces: a put-away panel open before anything was counted, and a row's count with no ceiling.

🔄 *(2026-11-18)* The broken units no longer have a row of their own in *Taruh ke penempatan* ([a-restocks-broken-units-are-just-broken-for-now](../../business/inventory/context_decision.md#a-restocks-broken-units-are-just-broken-for-now), backlog #77).

## the-broken-units-rack-is-a-marked-placement

> Owner, in chat (2026-11-06): *"rusak kalau ditaruh di rak kasih ke penempatan dan tanda penempatan rusak"*.

```
Yang tiba                                    Taruh ke penempatan
┃ ⊠ Rusak [1 pcs]                            [ A-01-1             ⌄ ]  [−][ 11][+]
┃ …                                          [+ Pisah ke Penempatan Lain]
┃ Barang rusak (  Dibuang) (• Ditaruh di rak)  ─────────────────────────────
┃ Raknya dipilih di Taruh ke penempatan.     [⊠ Rusak] [1 pcs]  [ Pilih penempatan ⌄ ]
                                             ⚠ Pilih rak untuk barang rusak.
```

| | |
| --- | --- |
| where | *Ditaruh di rak* is still chosen in the Rusak block; the **rack** is picked in *Taruh ke penempatan*, as a row of its own under the good units' rows, **marked Rusak** (an error-tone tag) with all the broken units in pcs — not typed |
| the block | says where to pick it — *Raknya dipilih di Taruh ke penempatan.* |
| one rack once | the broken row's rack and the good rows' racks are disabled for each other ([one-rack-once-per-line](#one-rack-once-per-line)): a rack holds this product's good units or its broken ones, never both |
| required | until a rack is picked the row says *Pilih rak untuk barang rusak.*, the corner badge says *Pilih penempatan*, and the ready line names it — as before |
| ⚠ still | the rack is not kept ([a-broken-product-may-go-on-a-rack](#a-broken-product-may-go-on-a-rack)) — the mark **2** stays on *Ditaruh di rak* |
| pinned by | `Broken onto a rack` (the marked row, 1 pcs, A-01-1 off for it, then B-02-1) |

What it replaces: the broken units' rack picker inside the Rusak block in
[a-broken-product-may-go-on-a-rack](#a-broken-product-may-go-on-a-rack), and the *not covered* row of
[one-rack-once-per-line](#one-rack-once-per-line) — the broken rack now shares the line's one-rack rule.

⛔ **Withdrawn 2026-11-18** by the owner — [a-restocks-broken-units-are-just-broken-for-now](../../business/inventory/context_decision.md#a-restocks-broken-units-are-just-broken-for-now): broken is just broken, no rack. The rack choice above is removed from the screen (backlog #77); the text above is history.

✅ **Removed 2026-11-18** (backlog #77): the Rusak-marked row in *Taruh ke penempatan* is gone — its tag, its pcs, its picker (`accept-placement-broken-*`, `accept-broken-place-*`), *Pilih rak untuk barang rusak.* and the corner badge's *Pilih penempatan* for it. [one-rack-once-per-line](#one-rack-once-per-line) now covers the good rows only (`Every good unit placed, a rack once`, unchanged). `Broken onto a rack` is replaced by `Broken, no rack`.

## broken-waits-for-something-received

> Owner, in chat (2026-11-06): *"rusak disabled kalau diterima 0"*.

```
Diterima *  [−][  0 ][+]   Rusak  [−][  0 ][+]     ← blank or 0 received: Rusak greyed, nothing to type
Diterima *  [−][  3 ][+]   Rusak  [−][  1 ][+]     ← something received: Rusak opens
Diterima *  [−][  0 ][+]   Rusak  [−][  0 ][+]     ← back to 0: Rusak empties and shuts
```

| | |
| --- | --- |
| the rule | *Rusak* is off while *Diterima* is blank or 0 — broken units are among those in the box, so with nothing received nothing can be broken |
| back to 0 | when Diterima goes back to blank or 0, Rusak **empties** as it shuts — a number left in a field nobody can reach would hold the line up as *Rusak lebih dari Diterima* |
| pinned by | `Broken off at 0` |

What it replaces: a Rusak field open before anything was received.

## terima-keeps-the-order-id

> Owner, in chat (2026-11-06), asked whether Terima should drop the store's reference as the warehouse's restock page
> did, or keep it named *Order ID*: *"order id"*.

```
Paket
Nomor resi   JNT9988776655        Kurir     [J&T]
Order ID     INV/2026/10/0987     Dibuat    2 Nov 2026          ← was labelled "Invoice"
Diterima di pintu  5 Nov 2026
```

| | |
| --- | --- |
| kept | Terima's Paket card keeps the store's reference — unlike the warehouse's restock page, which shows none ([the-warehouse-reads-the-box-not-the-purchase](#the-warehouse-reads-the-box-not-the-purchase)). The owner's pick for the counting page |
| its name | **Order ID**, the word every restock page uses ([the-store-reference-is-the-order-id](#the-store-reference-is-the-order-id)) — never *Invoice*. The i18n key is `restock.accept.summary.orderId` |
| pinned by | `Default` (the value under *Order ID*; no *Invoice* in the info) |

What it replaces: the label *Invoice* on Terima, and the open question of whether Terima drops it.

## the-ready-line-jumps-to-what-it-names

> Owner, in chat (2026-11-06), to the suggestion that the ready line's *Belum diisi: …* be clickable on a long delivery:
> *"usulan 1 oke"*.

```
ⓘ Belum diisi: jumlah diterima · Kopi Arabika 250g  +1 lainnya        ← each name a dotted link
                └── click ──► the Kopi card scrolls under the sticky header, and blinks once
                                       +1 lainnya ► popover ► · jumlah diterima · Beras … ← a link too; the popover shuts
```

| | |
| --- | --- |
| the jump | every missing thing the ready line names is a **link**: a line's goes to its card, the courier's charge to its section. The page scrolls it into view **clear of the sticky header** (whose height it publishes as `--accept-header-h`) and the card **blinks** once, as a section nav's jump does ([a-nav-jump-blinks-where-it-lands](context_decision.md#a-nav-jump-blinks-where-it-lands)) |
| the popover | its entries are links too, and it shuts once one is picked |
| shared | `ReadyLine` gained `onSelect` (story `JumpsToWhatItNames`) — left out, its labels stay plain text, so the forms using it are unchanged. `lib/useScrollSpy` exports `jumpTo` and `FLASH_ON_LANDING`, the nav's own scroll-and-blink |
| pinned by | `Jumps to the line` (the rice, from the popover: it blinks, and lands clear of the header) |

What it replaces: a ready line whose names had to be found by scrolling.

## the-confirm-says-the-count

> Owner, in chat (2026-11-06), to the suggestion that Terima's confirm show the figures rather than a general sentence:
> *"2 oke"*.

```
Terima Kiriman Ini
Baik [15 pcs]   Rusak [1 pcs]   Kurang [1 pcs]          ← each in its tone above 0, grey at 0
Ongkir COD dibayar gudang  Rp 5.000                     ← or "Tidak ada ongkir COD yang dibayar gudang."
Barang baik masuk ke penempatan yang Anda pilih, … Ini tidak dapat dibatalkan.     ← the sentence, under them, quieter
                                                                   [Batal] [Terima]
```

| | |
| --- | --- |
| the figures | the whole box's good, broken and missing in pcs — the same tones as a line's own (success, error, warning; grey at 0) — then the COD charge the warehouse paid, or that there is none (`ConfirmSummary`, the page's own) |
| the sentence | what happens to them, under the figures and quieter: the last thing read before a count that cannot be undone is its numbers |
| pinned by | `Confirm says the count` (Baik 16, Rusak grey, Kurang 1, no charge; Escape leaves the page as it was) |

What it replaces: the confirm's general sentence alone.

## the-restock-labels-follow-the-screen-rules

> Owner, in chat (2026-11-06): *"inisiasi labels"* — start Cetak Label from the rules every screen follows.

```
desktop   ←  Label · Restok #503  [Diterima]           27 label · 2 produk   [🖨 Cetak]
phone     ←  Label · Restok #503  [Diterima]                                          [🖨]
          27 label · 2 produk
          satu per pcs
```

| rule | applied |
| --- | --- |
| back | its icon alone, in the title's row — it was *← Kembali ke Restok #503* above it; it returns where the page was opened ([a-form-returns-where-it-was-opened](context_decision.md#a-form-returns-where-it-was-opened)) — the list with its filters, or the restock's page; by a link, the restock's page. `WarehouseRestockActions` records the opener |
| the status | the restock's own `RestockStatusBadge`, not a page-made *Diterima* badge |
| [a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon) · [the-phone-header-is-one-row](context_decision.md#the-phone-header-is-one-row) | on a phone Cetak is its icon on the title's row (`CompactActions`) — the one print button ([cetak-is-the-one-print-button](#cetak-is-the-one-print-button)); how many will print comes down under it |
| the settings | the browser's own size select and the four fixed sizes gave way to the settings in mm ([the-label-is-set-up-in-mm](#the-label-is-set-up-in-mm)) — every one a Chakra field labelled on the type scale ([chakra-first-whenever-it-has-the-component](context_decision.md#chakra-first-whenever-it-has-the-component)); they were small grey capitals |
| [a-date-speaks-the-apps-language](context_decision.md#a-date-speaks-the-apps-language) | the sticker's date, when it is on, is `formatUnixDate` — the app's language and Jakarta time; it was the browser's |
| [motion-is-small-quick-and-shared](context_decision.md#motion-is-small-quick-and-shared) | the page rises in; a first load is a skeleton, not a spinner |
| not printable | an info `Alert` with *Buka Restok*, as Terima says a restock it cannot take — it was a grey sentence; which statuses print is [labels-print-from-arrived](#labels-print-from-arrived) |
| [an-empty-list-shows-a-hint](context_decision.md#an-empty-list-shows-a-hint) | a run with nothing to label is an `EmptyHint` |
| [nothing-runs-past-a-phones-edge](context_decision.md#nothing-runs-past-a-phones-edge) | the preview scales each paper to the column, and a paper wider than a phone scrolls in its own box — a 300px label column ran past a 320px phone |
| [every-page-has-a-mobile-story](context_decision.md#every-page-has-a-mobile-story) · [a-page-story-has-its-shells-gutter](context_decision.md#a-page-story-has-its-shells-gutter) | **Default** and **Mobile** lead; the stories lost Storybook's `padded` layout; every story has a short name; `From the list · back` is new |
| kept | the QR (`sku/batch-id`) — 🔄 now the product code alone, [the-label-qr-is-the-product-code](#the-label-qr-is-the-product-code); *Pcs / Rak* as a segmented control |
| pinned by | `Default`, `Mobile`, `Ongoing, no labels`, `From the list · back` |

What it replaces: the labels page's own layout — a labelled back over the title, the browser's select and date, a
spinner, plain sentences for the empty and not-accepted cases.

## the-label-is-set-up-in-mm

> Owner, in chat (2026-11-06): *"setting yang diperlukan adalah ukuran kertas ukuran dalam mm, default p x l, 35 x 25, 1
> keras bisa ada baris dan kolom dan gapnya, default 1 dan 1 dan 0, padding bisa all bisa custom atas bawah kanan kiri,
> label bold default dan bisa tidak, ada setting rata tengah tapi default tidak, ada setting ukuran font, ada setting gap
> qr dan teksnya, ada setting font condensed, teks yang ada adalah sku utamanya, penempatan, nama produk, tanggal print
> atau hari ini yang defaultnya tidak muncul, setting nama produk ellipsis berapa linenya juga untuk jaga-jaga nama
> panjang, ukuran teks semuanya bisa disesuaikan, lalu kasih setting limit dan halaman"*. Then, of the defaults:
> *"35x15mm defaultnya!!!"* and *"padding 2"*.

```
Pengaturan Label                                    [↺ Kembalikan Default]
Kertas    Lebar [35] mm   Tinggi [25] mm
          Baris [1]  Kolom [1]  Jarak [0] mm         ← one paper holds rows × columns of labels
Padding   (• Semua sisi) ( Per sisi )  [1] mm        ← or Atas · Kanan · Bawah · Kiri
Teks      ☑ SKU            [5.5] pt
          ☑ Penempatan     [7]   pt
          ☑ Nama produk    [5.5] pt   maks [2] baris
          ☐ Tanggal cetak  [5]   pt                  ← today, in the app's language
          ☑ Tebal  ☐ Rata tengah  ☐ Font condensed
          Jarak QR dan teks [1.5] mm
Cetak     Satu label per [Pcs | Rak]
          Limit [100]   Halaman [1] dari 1           ← the run: labels 1–100, then 101–200, …

┌ a paper, 35 × 15 mm ────────────┐
│ ▓▓▓▓▓  SKU-BERAS-5K             │   SKU · penempatan · nama (N baris) · tanggal
│ ▓QR▓▓  A-01-1                   │   each its own size; bold, centred, condensed as set
│ ▓▓▓▓▓  Beras Pandan Wangi 5kg   │
└─────────────────────────────────┘
```

| | |
| --- | --- |
| the paper | **width × height in mm, default 35 × 15**; one paper holds **rows × columns** of labels with a **gap** between them, **default 1 × 1, gap 0**. Each label's box is the paper less the gaps, shared out |
| padding | inside each label, **the same all round** (default **2 mm**) **or each side its own** — top, right, bottom, left |
| what is on it | the **main SKU**, the **placement**, the **product's name**, and **today's date — off by default**; each shown or not, **each its own size in pt** (defaults SKU 5.5, placement 7, name 5.5, date 5 — they fit a 12-character SKU and two lines of name on 35 × 15 with its 11 mm QR). The QR stays (`sku/batch-id`, one batch per line) — 🔄 now the product code alone, [the-label-qr-is-the-product-code](#the-label-qr-is-the-product-code). Gone from the sticker: the restock's reference and date, the HPP, the *1/5* copy number |
| the name | cut after **N lines** (default **2**), so a long name never pushes the rest off |
| how it is set | **bold — on by default**; **centred — off by default**; **condensed font — off**; the **gap between the QR and the text** (default 1.5 mm) |
| the run | *Satu label per* Pcs or Rak, as before; a **limit** of labels per print (default **100**) and the **page** — which hundred — *dari N*; the header says *label 101–200 dari 245 · 100 kertas* |
| the print | every paper of the run, **one paper a page, the page exactly the paper's size** (`@page`), no margin — a run prints pages of the paper's size, checked in Chromium's PDF; the app is dropped whole |
| the preview | each paper at its true proportions, scaled to the column (up to 3×), a dashed edge for the paper; the first 12 papers of the run, *semua akan dicetak* under them |
| bounds | every number is held in a range — paper 10–300 mm, grid 1–20, padding and gaps 0–20 mm, text 3–36 pt, name 1–5 lines, limit 1–1000 — so a typo cannot make a 0 mm paper |
| pinned by | `Default`, `Paper size`, `Rows and columns`, `Padding`, `Text`, `Name lines`, `Limit and page`; the e2e prints 8 then 2 |

What it replaces: the four fixed sticker sizes, the *Ref & tanggal* and *HPP* ticks and the sticker's copy number.

## the-label-settings-are-remembered

> Owner, in chat (2026-11-06), after it was built unasked with the settings: *"35x25 mm, setting auto save di local
> storage"* — the settings save themselves on the device (the paper's default became 35 × 15 mm after, [the-label-is-set-up-in-mm](#the-label-is-set-up-in-mm)). A warehouse prints on
> the same stickers every day; some twenty settings typed again per run would be a tax.

| | |
| --- | --- |
| where | this device's **local storage** (`restock-labels.settings.v3`) — per device, not per account: the printer sits beside one machine |
| when | **on every change**, by itself — there is no Simpan |
| what | **only the settings changed from the defaults** — an untouched page stores nothing, so a setting nobody touched follows the defaults when they change; the run's page is never stored and starts at 1 on each visit. v1 and v2 stored every setting the moment the page opened, which is why a changed default (35 × 15, padding 2) did not reach a device that had opened it once — the key moved to v3 |
| reset | **Kembalikan Default** puts every setting back and forgets the stored ones |
| safe | storage that is missing or refuses leaves the page on the defaults; a stored value out of its bounds is held to them |
| pinned by | `Remembered` (an untouched page stores nothing; 60 mm typed is stored alone; Kembalikan Default back to 35 × 15) |

## the-label-page-is-settings-and-a-preview

> Owner, in chat (2026-11-06), on Cetak Label: *"untuk skunya kurang bagus dilihat dilayar"*, *"maksudnya qrcode
> kesuluruhan"*, then *"bukan, tapi tata letaknya di halaman, qrcode nya tidak masalah"* — the stickers are fine; the
> page they sit on is not.

```
BEFORE  ┌ settings ┐  ▓▓▓▓ SKU…  ┊ ▓▓▓▓ SKU…        ← papers at 3×, two a row, dashed edges touching,
        │ (scrolls │  ▓▓▓▓ A-01 ┊ ▓▓▓▓ A-01          loose on the page; the settings scrolled away
        │  away)   │  ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄
                       ▓▓▓▓ SKU…  ┊ ▓▓▓▓ SKU…

NOW     ┌ Pengaturan Label ┐  ┌ Pratinjau  kertas 35 × 15 mm · 1 × 1 label ──────────┐
        │ (held in view,   │  │ ⚠ 3 unit datang rusak atau kurang …                   │
        │  scrolls in its  │  │ ┌ grey ground ─────────────────────────────────────┐ │
        │  own box)        │  │ │ [▓▓ SKU-…]  [▓▓ SKU-…]  [▓▓ SKU-…]               │ │  ← white stickers, a soft
        │                  │  │ │ [▓▓ SKU-…]  [▓▓ SKU-…]  [▓▓ SKU-…]               │ │    shadow, three a row
        └──────────────────┘  │ └──────────────────────────────────────────────────┘ │
                              │ ⓘ Menampilkan 12 kertas pertama dari 27 …             │
                              └────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the preview | a **card of its own**, *Pratinjau* with the paper's size and grid beside it, what was left out under it; the papers on a **grey ground** as **white stickers** with a soft shadow — no dashed edges |
| the scale | as many papers to a row as fit at 1.6× or more, each then as large as the row allows up to **2×** — three 35 mm papers a row on a desktop; one, at the width, on a phone. It was 3×, two a row |
| the settings | **held in view** beside the preview on a desktop (sticky), scrolling in their own box when taller than the window; above the preview on a phone |
| unchanged | the stickers themselves, and what prints |
| pinned by | `Default` (the papers in the Pratinjau card, its size line) |

What it replaces: the preview at 3× loose on the page beside settings that scrolled away, in
[the-label-is-set-up-in-mm](#the-label-is-set-up-in-mm).

## the-print-list-is-each-label-and-its-count

> Owner, in chat (2026-11-06): *"kasih pratinjau di atas qrcodenya dan jumlahnya, bisa diedit jumlahnya, semua qrcode yang
> sekarang bukan pratinjau jadi yang di print"*.

```
┌ Pratinjau  kertas 35 × 15 mm · 1 × 1 label ─────────────────────┐
│        ┌──────────────────────────────┐                          │   ONE paper, the run's first, as it prints
│        │ ▓▓▓▓  SKU-BERAS-5K           │                          │
│        │ ▓QR▓  A-01-1                 │                          │
│        └──────────────────────────────┘                          │
└──────────────────────────────────────────────────────────────────┘
┌ Yang Dicetak  27 label dari 3 jenis ─────────────────────────────┐
│ ⚠ 3 unit datang rusak atau kurang …                              │
│ ┌ [sticker] ───────┐ ┌ [sticker] ───────┐ ┌ [sticker] ───────┐   │   each label ONCE
│ │ Beras Pandan …   │ │ Beras Pandan …   │ │ Teh Melati 100g  │   │
│ │ A-01-1 · 5 pcs di│ │ B-02-1 · 2 pcs di│ │ A-01-2 · 20 pcs  │   │
│ │ rak    [−][5][+] │ │ rak    [−][2][+] │ │ di rak [−][20][+]│   │   its count, typed over
│ └──────────────────┘ └──────────────────┘ └──────────────────┘   │
└──────────────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| Pratinjau | on top: **one paper**, the run's first, filled as it will print, as large as the card holds (up to 3×) — to see the settings on a sticker, not to count |
| Yang Dicetak | under it: **every label of the restock once** — a product on a placement — its sticker, its name, *A-01-1 · 5 pcs di rak*, and **its count to print**, a `QuantityInput` typed over. *27 label dari 3 jenis* says the whole. A label at 0 is greyed and prints none |
| on a phone | 🔄 2026-12-19: the labels are not cards in the card — one under another, a line across the card between two ([a-phones-card-holds-no-cards](context_decision.md#a-phones-card-holds-no-cards)) |
| the count | starts from *Satu label per*: **Pcs** — the units on that placement; **Rak** — 1. Choosing it again starts every count over from it. Typed counts are this visit's, never stored |
| what prints | exactly the counts — each label that many times — then the limit and page cut the run, and the papers follow (`labels-print-root`) |
| replaces | the wall of every sticker of the run (27 for 503), which was both the preview and the list |
| pinned by | `Edit the count` (5 → 2 on the rice at A-01-1: 24 print; per placement, every count 1, 3 print), `Every label placed`; the e2e checks 2 kinds listed, 8 then 2 printed |

What it replaces: the preview of the first 12 papers of the run in
[the-label-page-is-settings-and-a-preview](#the-label-page-is-settings-and-a-preview).

## ctrl-p-prints-the-labels

> Owner, in chat (2026-11-06): *"detect ctrl+P jadi cetak kita"*.

```
Ctrl+P / ⌘P on Cetak Label  ──►  the page's own print — the same as [🖨 Cetak]
                                  ├ labels in the run   → the browser's print dialog, the run's papers only
                                  └ nothing in the run  → "Tidak ada label untuk dicetak — semua jumlahnya 0."
```

| | |
| --- | --- |
| the shortcut | on Cetak Label, **Ctrl+P — and ⌘P on a Mac — is the page's print**, the very act of *Cetak* ([cetak-is-the-one-print-button](#cetak-is-the-one-print-button)): the browser's own shortcut is stopped and the page's print runs instead |
| nothing to print | when the run has no papers — every count at 0 — it says *Tidak ada label untuk dicetak — semua jumlahnya 0.* and sends nothing, rather than a blank page |
| said | the Cetak button's hover reads *Cetak (Ctrl+P)* |
| only here | the listener lives with the page and leaves with it; elsewhere Ctrl+P is the browser's |
| pinned by | `Ctrl+P prints` (one print; with every count 0, the warning and no print) |

What it replaces: Ctrl+P as the browser's own print — which already printed the run through the page's print styles, but
skipped the page's print and would send a blank page with nothing to print.

## labels-print-from-arrived

> Owner, in chat (2026-11-06): *"halaman ini juga bisa diakses status tiba, tapi tanpa penempatan harusnya"*.

```
status        actions                labels
Dalam Jalan   Tandai Tiba · Terima   none — "Restok #501 belum bisa dilabeli"
Tiba          Terima · Cetak         one per LINE       · count = ordered   · no placement · QR = SKU
Diterima      Cetak · Struk          one per PLACEMENT  · count = put away  · its rack     · QR = SKU (was SKU/batch)
```

| | |
| --- | --- |
| the action | an arrived restock offers **Cetak** — the labels ([print-is-the-labels-action](#print-is-the-labels-action)) — beside Terima — on the list's row, the restock's page and its sticky bar (`warehouseActions(ARRIVED)` is `accept`, `labels`) |
| the labels | one per line of the restock, its count **what was ordered** (*Dipesan 12 pcs* under it, where an accepted label says its rack) — nothing is counted yet, so there is no other number to start from; the count is typed over as on any label ([the-print-list-is-each-label-and-its-count](#the-print-list-is-each-label-and-its-count)) |
| no placement | the sticker has no placement line — the box has not been put away; the rest of the sticker is unchanged |
| the QR | **the SKU alone** — there is no batch until Terima mints one ([one-batch-per-line](../../business/inventory/restock_decision.md#one-batch-per-line)); an accepted label stays `sku/batch` — 🔄 now the SKU alone too, [the-label-qr-is-the-product-code](#the-label-qr-is-the-product-code) |
| said | an info line over Yang Dicetak: *Restok ini baru Tiba — label tanpa penempatan, dan jumlahnya dari yang dipesan. Setelah diterima, labelnya per penempatan.* |
| not printable | before Tiba, the Alert reads *Restok #{{id}} belum bisa dilabeli* — *Label bisa dicetak saat restok sudah Tiba atau Diterima.* (testid `labels-not-printable`) |
| pinned by | `Arrived, no placement` (17 labels of 2 kinds, no placement, *Ordered 12 pcs*) · `Ongoing, no labels` · the Actions and SignForBox stories of the list and the restock's page (502, and 501/504 after signing, now offer Cetak) |

What it replaces: labels only once Diterima — Tiba offered Terima alone, and the labels page turned an arrived restock
away.

✅ **Pinned 2026-12-18 (#475, owner A on the untested-check count)** — two more stories sign for a box on the restock's page and print through the real Cetak Label: SignForBox's `A late lost box · its labels` (504, lost → arrived: 40 labels of Gula, *Ordered 40 pcs*, no placement) and `Courier charge · its labels` (501 signed for with Rp 15.000 at the door: 64 labels of 3 kinds, ordered counts, no placement). They prove [restock.md](../../acceptances/inventory/restock.md#receive)'s *can print barcode* for a lost box and a COD box — its givens 62 and 63, retyped `frontend` out of the `unittest` givens 39 and 40 (RestockRequestLabels serves an accepted restock only, so no Go test could prove them); the later givens moved up by two.

## labels-print-several-restocks

> Owner, in chat (2026-11-06): *"nah sekarang kurang 1, yaitu halaman labels bisa print banyak restock sekaligus"*.

```
←  Label · 2 Restok                         44 label · 3 produk   [🖨 Cetak]

┌ Pengaturan Label ───┐   ┌ Restok · 2 ─────────────────────────────────────┐
│ …                   │   │ #503 [Diterima]  SCP5544332211        27 label ✕ │
│                     │   │ #502 [Tiba]      JNT9988776655        17 label ✕ │
│                     │   │ [ Tambah restok — no., resi, SKU            ⌄ ] │
│                     │   └─────────────────────────────────────────────────┘
│                     │   ┌ Pratinjau ──────────────────────────────────────┐
│                     │   │            one paper                            │
│                     │   └─────────────────────────────────────────────────┘
│                     │   ┌ Yang Dicetak · 44 label dari 5 jenis ───────────┐
│                     │   │ #503 [Diterima] 27 label                        │
│                     │   │   ⚠ 3 unit rusak atau kurang …                   │
│                     │   │   [label 5] [label 2] [label 20]                │
│                     │   │ #502 [Tiba] 17 label                            │
│                     │   │   ⓘ Restok ini baru Tiba …                      │
│                     │   │   [label 12] [label 5]                          │
└─────────────────────┘   └─────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the set | the page holds a LIST of restocks, opened with the one it came from; the run is every label of every restock, in the list's order, each with its own count |
| Restok card | heads the right column, over the Pratinjau — what is printed reads down one column: the restocks, the paper, the labels; first of all on a phone. The settings keep the left column to themselves ([the-label-settings-scroll-inside-their-card](#the-label-settings-scroll-inside-their-card)). A row per restock (its number, status, resi, how many of its labels print) and ✕ to take it off. The last one stays (✕ disabled): a print of nothing is not a page |
| Tambah Restok | a **search select** — a warehouse's restocks grow without end: opened, the newest **Tiba and Diterima** ones (the only ones with labels; ten of each, merged newest first); typed, the server's search over the number, resi, Order ID, a line's SKU or name. One already on the page is there **disabled**, with no word about it. A pick adds the restock and the box empties for the next |
| Yang Dicetak | one group per restock, under its number, status and label count; the *Tiba* note and the broken-or-missing line move into their restock's group. One restock alone has no group heading, as before |
| the title | one restock — *Label · Restok #503* and its status; several — *Label · 2 Restok*, the card naming each |
| a restock that cannot print | among several, its row says so (*belum bisa dilabeli*, or why it could not be read) and it adds no label; alone, the page's Alert as before ([labels-print-from-arrived](#labels-print-from-arrived)) |
| the address | `/inventories/restock/labels?ids=503,502` — one restock or several ([the-labels-have-one-address](#the-labels-have-one-address)); a restock on or off replaces it, the page still mounted, so the counts typed stay; a refresh prints the same set. Back still goes where the page was opened |
| pinned by | `Several restocks` (503 + 502: 44 labels, the groups and their notes; ✕ 502 → 503's page again, ✕ disabled) · `Add a restock` (507/503/502 offered, 503 disabled, 501/504/505/506 not; a pick keeps the typed count; *teh* narrows to 507 and 503) |

What it replaces: one restock a print — the page's address carried one id, and printing a day's deliveries meant
setting up and printing once for each.

## print-is-the-labels-action

> Owner, in chat (2026-11-06): *"cetak label di action, cetak saja"*.

```
Tiba       [Terima] [🖨 Cetak]
Diterima   [🖨 Cetak] [Struk]          ← was [🖨 Cetak Label]
```

| | |
| --- | --- |
| the action | the labels' action reads **Cetak** (`restock.labels.action`) — on the list's row, the restock's page, its sticky bar and a phone's icon label; its icon stays the printer |
| the page | still **Cetak Label** — its title says what it prints; the action beside Terima and Struk needs only the verb |
| pinned by | the warehouse detail's `Mobile` (the action's name is *Print*) |

What it replaces: *Cetak Label* as the action's name — including where
[a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon)'s row here lists it.

## the-list-prints-the-ticked-restocks

> Owner, in chat (2026-11-06): *"listnya ada cekbox dan bisa cetak sekaligus yang dicheck"*.

```
Restok Masuk                                               [🖨 Cetak 2 Restok] [✕]
…
[▣]  Restok  Dari          Produk   Pengiriman   Status        …   Aksi
[ ]  #506    Toko Kenanga  …        …            [Dalam Jln.]      [Tandai Tiba] [Terima]   ← disabled box
[✓]  #502    Toko Melati   …        …            [Tiba]            [Terima] [Cetak]
[✓]  #503    Toko Melati   …        …            [Diterima]        [Cetak] [Struk]
```

| | |
| --- | --- |
| the box | before each row (on a phone, first on the block's first line) — **enabled when the restock has labels**, i.e. Cetak is one of its acts (Tiba, Diterima); the rest are there, disabled, with no word about it. Ticking does not open the restock |
| the head's box | ticks every restock on the page that has labels; all ticked — checked; some — a dash; disabled when the page has none |
| Cetak N Restok | in the title's row while any is ticked (*Cetak 2 Restok*, brand), with ✕ beside it to un-tick all; on a phone both are icons ([a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon)). It opens Cetak Label with every ticked restock, in the order ticked ([labels-print-several-restocks](#labels-print-several-restocks)), and Back there returns to the list as it was |
| held as ids | the ticks outlast a page, a tab or a filter — a morning's deliveries are gathered from Tiba and Diterima alike, and the button's count says how many are held |
| pinned by | `Print / Tick and print` (502, 503, 507 tickable, the rest not; 503 then 502 → `?ids=503,502`) · `Print / Tick all on the page` (3, then a dash, then ✕) · `Print / Tick on a phone` · `Rows / Who and when` (the ticks' column leads) |

What it replaces: one restock a print from the list — each row's Cetak opened its own.

🔄 *(2026-12-17)* **On a phone there is no box on the card** — holding the card selects it; *Tick on a phone* is four stories now ([the-phones-restock-card-is-held-to-select](#the-phones-restock-card-is-held-to-select)).

## the-label-settings-scroll-inside-their-card

> Owner, in chat (2026-11-06): *"scrollbarnya settingnya seperti di product discover, heightnya menyesuaikan"*; then
> *"scrollbar di label settingnya tidak enak"* — sharing the column with the Restok card, the settings had a window of
> ~430px for ~900px of groups.

```
┌ Pengaturan Label   ↺ ┐  ← stays          the column IS the settings card, as Product Discover's IS its
│ Kertas              ▐│                   filter panel: it sticks, and ends a gutter above the window's foot
│ …                   ▐│  ← the groups     wherever it stands — lower at rest, taller once it sticks;
│ Teks                ▐│     scroll; the   re-measured on scroll and resize (~600px of groups at 800px)
│ …                   ▐│     bar on the
└──────────────────────┘     card's edge
```

| | |
| --- | --- |
| the column | from `lg`, the **settings alone** stick beside the page and **end a gutter above the window's foot** — the same measure as Product Discover's filter panel, one shared hook (`lib/useFitToWindow`, FilterPanel moved onto it); the Restok card moved to the right column, over the Pratinjau ([labels-print-several-restocks](#labels-print-several-restocks)) |
| the settings card | its title and *Kembalikan Default* stay, and the **groups scroll inside it**, the bar riding the card's right edge (`scrollList`, pulled out through the card's padding) |
| the page's end | measured never from above the sticky gutter — at the page's end the column is pushed up, and measured from there it grew and lengthened the page (FilterPanel had the same) |
| narrower | below `lg` it all stacks — the Restok card, the settings, the Pratinjau, Yang Dicetak — and the settings are as tall as they are |

What it replaces: the whole column scrolling in a box capped at `100dvh − 2rem`, its bar beside the cards — which, at
rest under the title, still ran past the window's foot; and then the Restok card sharing the sticky column with the
settings.

## labels-a-restock-jumps-to-its-labels

> Owner, in chat (2026-11-06): *"restock navigasi ke labelnya"*.

```
┌ Restok · 2 ───────────────────────────────────┐
│ [#503 [Diterima] SCP5544332211     27 label] ✕ │
│ [#502 [Tiba]     JNT9988776655     17 label] ✕ │ ── click ──┐
└───────────────────────────────────────────────┘            │
┌ Yang Dicetak ─────────────────────────────────┐            │
│ #503 …                                        │            │
│ ░#502 [Tiba] 17 label░  ← scrolled to, blinks ◄────────────┘
│ ░[label 12] [label 5]░                        │
└───────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the jump | a restock's row in the Restok card — its number, status, resi and label count — scrolls Yang Dicetak to that restock's group, which blinks once where it lands ([a-nav-jump-blinks-where-it-lands](context_decision.md#a-nav-jump-blinks-where-it-lands), `jumpTo`, as Terima's ready line jumps to its line) |
| the row | lights up under the pointer, and is a button by the keyboard (Enter, Space), named *Ke label restok #502* |
| ✕ | stands beside the jump, never inside it — a click on ✕ takes the restock off and goes nowhere |
| no labels | a restock still loading, one that cannot print, or one that could not be read has no group, and its row is not a jump |
| pinned by | `Restock jumps to its labels` (502's row → 502's group blinks, 503's does not; 503 by Enter) |

What it replaces: a Restok card that only listed the restocks — finding a restock's labels meant scrolling Yang Dicetak
for its heading.

## the-labels-have-one-address

> Owner, in chat (2026-11-06): *"kalau di restock/id/labels gimana idsnya, kok masih bisa select restock? kalau
> restock/labels?ids=id aman"* — then *"iya, pakai 1 alamat saja"*.

```
row's Cetak · detail's Cetak · sticky bar  ─┐
list's [Cetak N Restok]                     ├──►  /inventories/restock/labels?ids=503[,502…]
Tambah Restok / ✕ on the page               ─┘          ▲
/inventories/restock/503/labels (old link) ── redirect ─┘
```

| | |
| --- | --- |
| the address | **`/inventories/restock/labels?ids=…`** — one restock (`?ids=503`) or several (`?ids=503,502`); the page reads its list from it and nothing else |
| every way in | a restock's *Cetak* — on the list's row, the restock's page, its sticky bar — and the list's *Cetak N Restok* ([the-list-prints-the-ticked-restocks](#the-list-prints-the-ticked-restocks)) all build it with `labelsPath` (`features/restock/labelsPath.ts`) |
| the old address | `/inventories/restock/:id/labels` is a **loader redirect** to `?ids=:id`, as the moved picking and draft addresses are — a bookmark or a pasted link still lands, and no frame of a wrong page shows |
| why | the path named one restock while the page let more be added — and adding one moved the address to the other form, so a page had two addresses and its name said less than it held |
| pinned by | `Old address redirects` (→ `?ids=503`, 503's labels) · the warehouse detail's `Print opens the labels` (→ `?ids=503`) · the e2e accept flow (the old address lands on `?ids=`) |

What it replaces: two addresses for one page — `/:id/labels` for one restock, `/labels?ids=` once a second was added.

## cetak-is-the-one-print-button

> Owner, in chat (2026-11-06): *"unduh pdf dan cetak sama plek ketiplek, tidak perlu unduh pdf"*.

```
before   ←  Label · Restok #503  [Diterima]   27 label · 2 produk   [⬇ Unduh PDF] [🖨 Cetak]
now      ←  Label · Restok #503  [Diterima]   27 label · 2 produk   [🖨 Cetak]
phone    ←  Label · Restok #503  [Diterima]                         [🖨]
```

| | |
| --- | --- |
| one button | the title's row has **Cetak** alone — on a phone its icon alone (`CompactActions`). Ctrl+P is the same act ([ctrl-p-prints-the-labels](#ctrl-p-prints-the-labels)) |
| a PDF | is saved from the print dialog Cetak opens (its *Save as PDF* destination) — the papers at their true size, one a page; a second button that opened the very same dialog was two names for one act |
| pinned by | `Default` and `Mobile` (Cetak, and no *Unduh PDF*) |

What it replaces: *Unduh PDF* beside *Cetak*, both calling the same print.

## the-labels-mark-their-one-by-one-read

> Owner, in chat (2026-11-06): *"restock detail harusnya ada yang dipanggil ids"*, then *"kasih unimplemented"*.

```
per restock                                   5 restocks     50 restocks
  RestockRequestDetail          1             5              50
  RestockRequestLabels          1 if Diterima ≤ 5            ≤ 50
                                              ─────          ──────
                                              5–10 calls     50–100 calls      (a read by ids: 2)
```

| | |
| --- | --- |
| today | no read takes several restocks: `RestockRequestDetail` and `RestockRequestLabels` take one id each, and `RestockRequestList`'s filter has no ids (its `ids` is the answer's order). So `useLabelSets` asks per restock, through `useQueries`, each cached on its own |
| the mark | `restock.labels.pending.byIds`, kind **`interim`** ([an-interim-read-is-marked](context_decision.md#an-interim-read-is-marked)) — *Restok dibaca satu per satu*: ⚠ 1 beside the Restok card's title, and the strip under the page's title |
| when it lands | `labelSets.ts` is the one file that changes; the page reads the same `LabelSet`s |
| pinned by | `One-by-one read, marked` (the strip, *interim read*, and the card's ⚠ 1) |

What it replaces: a page reading one call per restock with nothing on it saying so.

✅ **Built 2026-11-16** — `RestockRequestService.RestockRequestByIds`: every restock on the print in ONE call (1–50 ids, at-most-fifty-restocks-a-print), the restock as the list reads it plus an accepted one's labels from the same builder `RestockRequestLabels` uses; each slice keeps its one-restock read's scope, an id outside it is absent and its row reads *Label tersebut tidak tersedia.* `labelSets.ts` is the one read that changed, as this decision said — one call, not the two it estimated, since the labels travel as the read's second slice. The interim mark `byIds` and `pages/restock-labels/pending.ts` are gone. 50 restocks: 6 queries, ~23 ms, against the old 100 calls' 700 queries, ~366 ms. Pinned by `restock_request_by_ids_test.go` (labels equal Labels' field for field) and the stories `Read in one call` and `Fifty in one call` (replacing `One-by-one read, marked`) ([rpc.md](../../services/inventory_service/rpc.md#restockrequestbyids--several-restocks-in-one-read-built-2026-11-16)).

## the-labels-stories-are-folders-by-part

> Owner, in chat (2026-11-06): *"story labelnya sesuaikan seperti lainnya"*.

```
RestockLabels
  Default
  Mobile
  ▸ Header     Ctrl+P prints · From the list · back
  ▸ Restocks   Several restocks · Add a restock · Restock jumps to its labels · One-by-one read, marked
  ▸ Settings   Paper size · Rows and columns · Padding · Text · Name lines · Limit and page · Remembered
  ▸ States     Ongoing, no labels · Arrived, no placement · Selling team cannot print · Old address redirects
  ▸ ToPrint    Every label placed · Edit the count · Broken and missing, no label
```

| | |
| --- | --- |
| the rule | [stories-are-grouped-by-the-part-of-the-screen](context_decision.md#stories-are-grouped-by-the-part-of-the-screen) — the page had 22 stories in one file |
| the files | `pages/restock-labels/index.stories.tsx` (Default, Mobile, and the list of parts), `stories/<Part>.stories.tsx`, and `stories/kit.tsx` — the routes, the meta bar its title, `sheet`, `printedPaperMm`, `printedLabels`, `typeMeasure` |
| unchanged | every story's name and play(); only the story ids follow the new titles |
| pinned by | the 22 stories, passing in their folders |

What it replaces: one `index.stories.tsx` holding every story of Cetak Label.

## there-is-no-struk

> Owner, in chat (2026-11-07): *"struk tidak ada keputusan untuk dibuat secara resmi, cuma bayanganmu saat melihat teks
> tersebut"*, then *"struk tidak dibutuhkan ternyata"*.

```
status     actions before          actions now
Tiba       Terima · Cetak          Terima · Cetak
Diterima   Cetak · Struk           Cetak

/inventories/restock/503/receipt  ── redirect ──►  /inventories/restock/503
```

| | |
| --- | --- |
| why | the Struk page (`pages/batch-receipt`, #219) was built from an issue's text, never decided; what it held — each line's count, broken, rack, who raised and who accepted — the warehouse's restock page already shows. Not needed |
| gone | the page, its action on the list's row, the restock's page and its sticky bar (`warehouseActions(ACCEPTED)` is `labels`), `useBatchReceipt`, and the `batchReceipt.*` and `restock.table.receipt` copy |
| the old address | `/inventories/restock/:id/receipt` is a **loader redirect** to the restock's page, as the moved picking and draft addresses are |
| not touched | inventory_service's `BatchReceipt` RPC — the screen no longer reads it |
| stale, recorded here | the entries that still name Struk as an action, written before this: [the-warehouse-restock-detail-follows-the-screen-rules](#the-warehouse-restock-detail-follows-the-screen-rules)'s phone-header row (*Tandai Tiba, Terima, Cetak Label, Struk*), [labels-print-from-arrived](#labels-print-from-arrived)'s table (*Diterima — Cetak · Struk*), [print-is-the-labels-action](#print-is-the-labels-action)'s picture and its *the page* row, and [the-list-prints-the-ticked-restocks](#the-list-prints-the-ticked-restocks)'s picture (*[Cetak] [Struk]*); and *batch-receipt* in the date-formatter list of [context_decision.md](context_decision.md). Read them with Struk gone |
| pinned by | the warehouse detail's `Accepted · labels` (Cetak alone) · the e2e accept flow (the receipt's address lands on the restock) |

What it replaces: the Struk action on an accepted restock and the page behind it.

## a-label-count-follows-its-label

> Owner, in chat (2026-11-07): *"oke, no. 1 semuanya"* — the proposals: a count keyed by what the label is, a limit of 50,
> the probe hidden.

```
502 at the door        coffee ·  ·  (no placement)   count typed 3     key 502:71:0:
502 counted in         coffee · batch 5021 · A-01-1  count 12          key 502:71:5021:A-01-1   ← a different label
                                                                        (by index it would have taken the 3)
```

| | |
| --- | --- |
| the key | the restock, the product, the batch and the placement (`labelKeyOf`) — an accepted restock's label is a batch on a placement (one batch per line, a placement named once a line); an arrived one's is a product of the restock (a product once per restock) |
| why | keyed by its index, a count moved to whatever label took that place — a line added to an arrived restock, or the restock counted in while the page was open and read again |
| two alike | which the rules never produce, keep apart by a suffix rather than share one count |
| pinned by | `ToPrint / Count follows its label` (502's coffee typed to 3; 502 counted in and read again; the coffee on A-01-1 starts at its own 12) |

What it replaces: a count keyed by the restock and the label's index ([labels-print-several-restocks](#labels-print-several-restocks)).

## at-most-fifty-restocks-a-print

> Owner, in chat (2026-11-07): *"oke, no. 1 semuanya"*.

```
Cetak Label   ?ids= with 52 restocks  →  the first 50 held      [ Tambah restok … ⌄ ] (off)
                                                                  Maksimal 50 restok sekali cetak — lepas satu untuk menambah.
the list      head ☑ page 1 → 20 · page 2 → 40 · page 3 → +10 = 50   every box not ticked: off
                                                                  Maksimal 50 restok sekali cetak — sisanya tidak bisa dicentang.
```

| | |
| --- | --- |
| why 50 | the list's largest page — one tick of its head fills it; each restock is its own read for now ([the-labels-mark-their-one-by-one-read](#the-labels-mark-their-one-by-one-read)), so 50 is up to 100 calls, and the address stays a sane length |
| one number | `LABELS_MAX_RESTOCKS` in `features/restock/labelsPath.ts`, read by the page and the list |
| Cetak Label | an address naming more holds the first 50; at 50 *Tambah Restok* is off, with the line under it |
| the list | a box past the limit does not tick; the head's box ticks the page up to what fits (a third page of 20 adds 10), and at the limit un-ticks the page's; every box not ticked is off, and a line under the title says why |
| pinned by | `Restocks / At most 50` (52 in the address, 50 held, Tambah off) · the list's `Print / At most 50` (50 more at the door: 20, 40, then 50; 507 and 503 off) |

What it replaces: no limit — the list could hand Cetak Label every restock it held.

## the-labels-address-probe-is-hidden

> Owner, in chat (2026-11-06): *"ada ids di bawah options?"* — then (2026-11-07) *"oke, no. 1 semuanya"*.

| | |
| --- | --- |
| the probe | `LocationProbe` (`.storybook/pageStory.tsx`) takes `hidden` — the address's query stays in the DOM for `toHaveTextContent`, screen-reader only, and off the screen under review. Cetak Label's stories pass it; the other stories' probes are unchanged |
| pinned by | every Cetak Label story that reads the address (`Several restocks`, `Add a restock`, `Old address redirects`) |

What it replaces: `?ids=503,502` printed under the page in those stories, reading as the page's own text.

---

## the-delivery-card-stacks-when-the-page-is-narrow

> Owner (Heri), in chat (2026-11-13): *"A"*, as recommended — to: the restock warehouse page's products table (backlog #48) fits from ~1580 px with the sidebar open, but between ~1280 and ~1580 px it still scrolls inside its card, because the page sets *Kiriman* (20rem) beside the products from the `xl` **viewport** breakpoint, which ignores the sidebar. A: *Kiriman* moves below the products when the page area is too narrow — the stacked layout the page already uses on smaller screens, chosen by the space actually there; B: leave it; C: drop or merge a column.

**The verdict.** The side-by-side layout (products | *Kiriman*) is chosen by the **page area's own width**, not the viewport's: when the area cannot hold the products table's narrowest width (≈ 660 px) **plus** the 20rem *Kiriman* column, *Kiriman* goes **below** the products, exactly as the stacked layout already draws it. No column is dropped; the table never scrolls sideways at a desktop width, sidebar open or closed. Phones unchanged. ⚠ Not built.

✅ Built 2026-11-13 — `features/restock/sideBySide.ts` `useSideBySide(floor)` measures the page's main column (`lib/useElementWidth`, before the first paint; a CSS container query is not passed through by the app's emotion) and stands *Kiriman* beside the products only when it holds the products card's narrowest (the table's 660 px + the card's padding and border = 710) + the gap + 20rem; otherwise the stacked layout, in the nav's order. One tree for both, so the sidebar toggling moves only *Kiriman*. Applied to the **selling** detail page too, which had the same fault (its table's narrowest is 779 px → floor 830; it scrolled at 1440 and 1600 with the sidebar open). Pinned by `RestockWarehouseDetail/Layout` (1440 + sidebar below, 1920 + sidebar beside, 1440 alone, the sidebar closing, phone), `Products / Fits beside the open sidebar` (1600: still beside), and `RestockSellingDetail/Layout`.

✅ Built 2026-11-15 — `useSideBySide` moved to `components/chrome/sideBySide.ts` (both restock detail pages import it from there) so the product page reuses it ([the-product-pages-side-cards-stack-when-narrow](./products_decision.md#the-product-pages-side-cards-stack-when-narrow)); behaviour unchanged, `RestockWarehouseDetail/Layout` and `RestockSellingDetail/Layout` green.

🔄 **2026-12-17** — the warehouse page's table is narrower at its narrowest: ≈532 px. What went wrong with a line left the Rusak / Kurang cells for a row under the line whose cards wrap ([a-lines-problems-are-a-note-row-under-it](#a-lines-problems-are-a-note-row-under-it)). Measured again, as this rule asks: the floor 710 → 582. *Kiriman* stays beside at 1600 with the open sidebar (`Products / Fits beside the open sidebar`) and still goes below at 1440 with it (`Layout / 1440 beside the sidebar · Kiriman below`). (For an hour that day a note badge of 20 characters took it to ≈718 and the floor to 770 — gone with the badge.)

---

## jumlah-barang-counts-the-pieces-ordered

> Owner (Heri), in chat (2026-11-16): *"A"*, as recommended — to: on the restock list's status cards, what does *Jumlah barang* (pcs) count on an accepted restock? A: the pieces ordered on its lines — the *N pcs* each row already shows, the same basis as *Nilai barang* ([all-qty-is-every-unit-ordered](../../business/inventory/restock_decision.md#all-qty-is-every-unit-ordered)); B: on Diterima the good units counted in (received − broken), ordered on every other status; C: Diterima shows both, *Dipesan* and *Masuk*, in one card.

**The verdict.** *Jumlah barang* on the cards of [the-restock-statistics-count-transactions-under-the-tabs](#the-restock-statistics-count-transactions-under-the-tabs) — the Total's, each status's and a status tab's — is the pieces ordered on the restocks' lines, on every status, Diterima included: the sum of the rows' *N pcs*. ⛔ Not built — backlog #72.

✅ **Built 2026-11-16** — `RestockSellingPile.unit_count` sums the lines' ordered `count` on every status, an accepted one included (never `received_count`); pinned by `TestRestockSellingStat_CountsEachStatus` (an accepted pile counted in short still reads what was ordered) and the story `Per tab` (Diterima: 45 pcs ordered, 44 counted in) ([rpc.md](../../services/inventory_service/rpc.md#restocksellingstat--the-selling-lists-statistics-built-2026-11-16)).

---

## the-label-qr-is-the-product-code

> Owner (hfrada), in chat (2026-11-17): *"tidak-tidak, harusnya tidak sku/batch, benarkan keputusan itu juga"* — after
> finding that the QR of a sticker printed from an accepted restock was `sku/batch` (`KH-01/57`), and that
> validating an order's package compares the WHOLE scan with the product code, so every such sticker read *"Not on this
> order"*. The form had never been decided: it was carried as *kept* through
> [the-restock-labels-follow-the-screen-rules](#the-restock-labels-follow-the-screen-rules),
> [the-label-is-set-up-in-mm](#the-label-is-set-up-in-mm) and [labels-print-from-arrived](#labels-print-from-arrived).

**The verdict.** A sticker's QR is the **product code alone**, whether the restock is accepted or arrived. A scan of
the sticker is the product, wherever the product is asked for.

```mermaid
flowchart LR
  S["sticker on a unit - QR KH-01"] --> V["validate package order - expects KH-01"]
  V --> OK["counted - every scanned item correct"]
  B["was - QR KH-01/57"] -.->|"refused - not on this order"| V
```

| | |
| --- | --- |
| the QR | `product_code` — the same text printed under it |
| accepted and arrived | the same QR; an arrived label never had a batch |
| the batch | still minted per line ([one-batch-per-line](../../business/inventory/restock_decision.md#one-batch-per-line)) and still on the label's data (`RestockLabel.batch_id`) — only not in the QR |
| what reads the QR | an order's package validation (`ItemScan`, by product code); nothing read the batch back out of it |

What it replaces: `sku/batch-id` in the QR of an accepted restock's sticker.

✅ Built 2026-11-17 — `LabelPaper` writes `label.productCode` as the QR; comments in `restock-labels/index.tsx` and `labelSets.ts` follow.

---

## the-restock-tags-prototype-is-accepted

> Owner (Heri), in chat (2026-11-18): *"A"*, as recommended — after asking *"tag can be multiple right ?"* (yes on a restock; the drawn Tag filter took one tag) — to: approve, with the Tag filter taking **several tags**, a restock shown when it carries **any** of them; B approve as drawn, one tag at a time; C several tags, a restock shown only when it carries all of them. The design accept of backlog #87 (Storybook `Pages/Inventory/Restock/RestockSelling/Tags`, `…/RestockWarehouse/Tags`, `…/RestockSellingDetail/Tags`, `…/RestockWarehouseDetail/Tags`; screenshots `01_proposed_selling_list_chips_desktop` … `13_proposed_selling_detail_phone`, today's list last as BEFORE). The rules: [a-restock-tag-is-system-or-custom](../../business/inventory/restock_decision.md#a-restock-tag-is-system-or-custom), [custom-tags-are-shared-system-tags-are-the-admins-and-the-apps](../../business/inventory/restock_decision.md#custom-tags-are-shared-system-tags-are-the-admins-and-the-apps), [a-restock-problem-is-a-system-tag](../../business/inventory/restock_decision.md#a-restock-problem-is-a-system-tag).

**The verdict.** The prototype is the design to build, with the filter amended:

| part | as accepted |
| --- | --- |
| lists (both sides) | a **Tag** column after Status — two chips + `+N`, at most two lines; system tags first, purple with a lock, custom grey; on accepted rows *kurang N · rusak N* |
| **Tag filter** | beside the courier filter (seller) / after *Dari* (warehouse); **several tags, a restock shown when it carries any** — *Barang kurang* + *Barang rusak* together is the problem list; kept in the address, cleared by Hapus Filter; the seller's Statistik and Ekspor follow it (`restockListScope`) |
| detail (both sides) | a **Tag** box (own nav item): add from the app-wide list, *Buat tag* for a new name, a name that exists in any case picks that tag (no twin), × on a custom tag; system tags locked for team users |
| problem tags | *Barang kurang* / *Barang rusak* — put on by the app at Terima, locked for everyone, admins included |
| admin (Root / Administrator) | *Buat tag sistem*, × on an admin-made system tag, **Kelola tag**: rename (a taken name refused) and delete (confirm names how many restocks it comes off) |
| a monitor | sees chips and filters; no add, no ×, no Kelola tag |
| phone | a line of chips per block; the box before Catatan |

**What it does NOT settle:** whether a tag goes on / comes off in every status (asked next); the seller's list width with the new column (asked after); when a problem tag comes off and whether a lost restock gets one (the problem's solution, undecided). ⛔ Not built — backlog #87.

🔄 *(2026-11-18)* **Settled in chat — tagging in every status.** Owner: *"A"*, as recommended — to: can a tag be put on or taken off in every status (the rule says *a user who may edit the restock may tag it*, but the seller's editing stops at Terima)? A: yes, in every status, as [the-note-is-edited-in-any-status](#the-note-is-edited-in-any-status) — a box counted short can still get *Retur ke Supplier* after Terima, a lost restock can be tagged; B: only while the restock can still be edited. So **a tag goes on and comes off in every status** — *who may edit the restock* reads as *who may write on it*, not *while its lines are editable*.

🔄 *(2026-11-18)* **Settled in chat — the seller's list width.** Owner: *"A"*, as recommended — to: the Tag column widens the seller's restock list at 1440 px with the sidebar open (en 1,278 → 1,521 px, id 1,324 → 1,515 px, in a 1,141 px box that already scrolls today; the warehouse list still fits, 945 → 1,107 px); A: accept — the table scrolls in its box as today; B: draw the Tag column only while a row on the page carries a tag. So **the Tag column is always drawn** and the seller's table scrolls sideways in its own box.

✅ Built 2026-11-18 — live on both lists and both details (backlog #87). The Storybook gate (`features/restock/restockTagsPrototype.tsx`, `.storybook/restockTagStory.tsx`) is deleted; `features/restock/tagQueries.ts` reads the app-wide list (`RestockTagList`, one large first page — a picker feed) and writes through the real RPCs (inventory rpc.md *Restock tags*). `RestockTagFilter` takes **several tags, any of them** (`?tag=1,2`, counted on the phone's Filter and cleared by Hapus Filter), sent as `RestockRequestListFilter.tag_ids` by the list, Statistik and Ekspor alike — one predicate on the server (`restockListScope`), and the file gains a *Tag* column after Status. The Tag column is drawn on both lists always; the Tag box on both details, in every status. Stories, on the stub's real RPCs (`.storybook/restockTagScenario.ts`): `RestockSelling/Tags` (7, incl. any-of and *Statistik and Ekspor follow*), `RestockWarehouse/Tags` (3), `RestockSellingDetail/Tags` (14, incl. *tag a received / a lost restock*), `RestockWarehouseDetail/Tags` (2); the `Live · …` BEFORE stories went with the gate, and the two lists' column-order stories (`Rows`) gained *Tags*.

✅ Built 2026-11-19 — *on accepted rows kurang N · rusak N* now reaches both lists (backlog #89): `RestockRequestList` fills each line's `problems` with its missing and broken units by ONE grouped statement per page over the page's accepted restocks (`withRestockProblemCounts`, the counts alone — no price, note or photo; the #154 cut stays: no full problem or placement preload). The Storybook stub's list rows carry the same shape (counts only, accepted rows only, no placements), so a list reading more fails in its story. Test `restock_request_list_problems_test.go`; perf `TestPerf_RestockRequestListProblemCounts` (inventory rpc.md, *RestockRequestList — each accepted row's missing and broken counts*).

🔄 *(2026-12-02)* **Restok Masuk: one chip, not two.** On the warehouse's restock list (Restok Masuk) the Tag column is now the first chip + `+N` in a fixed narrow column (*kurang N · rusak N* under it on accepted rows, as before), so a row's step button and its ⋯ stay on one line in Indonesian (owner *"A"*, [a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) 🔄 2026-12-02). The seller's restock list, the details and phones unchanged. ✅ built by #223.

---

## the-restock-resolutions-prototype-is-accepted

> Owner (Heri), in chat (2026-11-20): *"A"*, as recommended — to the design accept of backlog #101, restock resolutions (Storybook: `restock-selling-detail/stories/Resolutions`, `restock-selling/stories/Resolutions`, `restock-warehouse/stories/Inbound`, `restock-reshipping-form`, `custom-shipment-inbound`, `custom-shipments/stories/Inbound`, `custom-shipment-form/stories/Return`; screenshots `01_proposed_problem_restock_resolusi_desktop` … `25_proposed_kirim_paket_list_phone`, today's problem restock detail last as BEFORE): A approve as drawn; B approve with changes. The rules: [a-restock-problem-is-settled-by-resolution-rows](../../business/inventory/restock_decision.md#a-restock-problem-is-settled-by-resolution-rows) and [a-suppliers-reshipping-comes-in-as-a-custom-shipment](../../business/custom_shipments/context_decision.md#a-suppliers-reshipping-comes-in-as-a-custom-shipment), each with its 🔄 lines.

**The verdict.** The prototype is the design to build:

| part | as accepted |
| --- | --- |
| the restock (problem or Hilang) | a **Resolusi** section under Produk with its own nav item — each row's type, note, who and when, a refund's amount and account, the linked parcel with its status; every resolution and the settle also in Riwayat |
| **Catat Resolusi** | **Refund** (amount, account opening on the restock's paying account, note) · **Retur ke Supplier** (opens the existing *Paket Baru* form on *Kirim balik ke supplier* with the restock picked; the parcel becomes the `return` row) · **Kirim Ulang** (the inbound parcel's form: lines product / count / price starting from the problem units, editable, added or removed; courier, optional resi, warehouse opening on the restock's) — a Hilang restock offers no Retur |
| **Tandai Selesai** | a confirm, then *Selesai* and the problem tags off |
| the seller's lists | a resolution count or *Selesai* beside the status (an icon with the count on desktop); a settled Hilang restock leaves the Hilang tab and stays under Semua; *Kirim Paket* lists inbound parcels as *Kiriman ulang dari supplier* |
| the warehouse | inbound parcels at the top of Restok Masuk in their step's tab; **Tandai Tiba** with the courier's charge at the door; **Terima** — good (with a rack) / broken / short; no seller price anywhere |
| the inbound parcel page | both sides; the seller edits the resi until Tiba, the prices until Terima, and marks it Hilang while on its way |
| width | the problem list as wide as today; Semua +8 px (en) / +15 px (id), in a table that already scrolls |

**What it does NOT settle (asked next):** whether a resolution can still be recorded after *Tandai Selesai*; whether a reshipping arriving short or broken after *Selesai* reopens the problem. ⛔ Not built — backlog #101.

🔄 *(2026-11-20)* **Catat Resolusi stays open after Selesai** — owner *"A"* ([a-restock-problem-is-settled-by-resolution-rows](../../business/inventory/restock_decision.md#a-restock-problem-is-settled-by-resolution-rows) 🔄): unlike the prototype, a settled restock still offers *Catat Resolusi*; the restock stays *Selesai*, its tags stay off.

🔄 *(2026-11-20)* **A late shortfall reopens** — owner *"A"*: unlike the prototype, an inbound parcel's Terima with short or broken units puts the matching problem tag back on a settled restock, lifts *Selesai* and returns it to the problem list.

✅ Built (phase 1, backend) 2026-11-20 — the API the prototype assumed, under the build's names: `RestockResolutionCreate` (`reshipping` for the prototype's `inbound`, `resi` for `receipt`), `RestockRequestSettle`, `RestockRequest.resolutions` / `resolution_count` / `settled_at_unix` / `settled_by_user_id`, `RestockRequestListFilter.settled` (the Hilang tab sends LOST + UNSETTLED), events `RestockRefunded` (the prototype's *RestockResolutionRecorded*) and `CustomShipmentReceived`; `CustomShipmentKind.SUPPLIER_RESHIPPING` (the prototype's RESTOCK_RESHIPPING), `direction`, `CustomShipmentResiSet` / `PricesSet` / `MarkLost` / `Arrive` / `Receive`, `CustomShipmentListFilter.direction`. ⛔ The screens are not wired — phase 2 (backlog #101).

🔄 *(2026-11-20)* **The Hilang card counts every lost restock.** Owner: *"A"*, as recommended — to: the Hilang tab hides a settled lost restock, but the Hilang card above the tabs counts every one, so it can read 5 while the tab lists 3. A: the card keeps counting every lost restock — it says what was lost and its value, which a later refund does not undo; the cards still add up to Total; the tab is the to-do list of lost restocks not yet settled; B: the card counts only the unsettled, matching the tab (the cards no longer add up to Total); C: both on the card (*5 · 2 selesai*). So the statistics ([the-restock-statistics-count-transactions-under-the-tabs](#the-restock-statistics-count-transactions-under-the-tabs)) are **unchanged by settling**; only the Hilang **tab** leaves settled ones out.

🔄 *(2026-11-20)* **Riwayat keeps real entries for resolutions, settle and reopen.** Owner: *"A"*, as recommended — to: Riwayat built from the rows and the settled mark loses an earlier *Selesai* when a short reshipping reopens the restock, and never shows the reopen. A: write real Riwayat entries — one per resolution, settle and reopen, with who and when — so the story stays whole (*Selesai → dibuka lagi (kiriman ulang kurang 2) → Selesai*), one more small inventory migration, built with the screens; B: keep building it from the rows and the mark; C: B plus a reopen line read from the inbound parcel's Terima. So the restock's Riwayat gets a **resolution**, a **settle** and a **reopen** entry (the reopen naming the inbound parcel and what was short or broken), written when each happens and never rewritten.

✅ Built (phase 2, screens) 2026-11-20 — the accepted screens on the phase-1 API, the Storybook-only gate deleted (`features/restockResolution/resolutionPrototype.tsx`, `trail.ts`, `.storybook/restockResolutionFixtures.ts` / `restockResolutionStory.tsx`): `features/restockResolution/queries.ts` (RestockResolutionCreate, RestockRequestSettle, CustomShipmentResiSet / PricesSet / MarkLost / Arrive / Receive, the inbound parcel's CustomShipmentDetail and the incoming CustomShipmentList with `direction` INBOUND). The Resolusi section on the selling detail of a problem or lost restock, settled ones included — *Catat Resolusi* stays open after *Selesai* (🔄 A), only *Tandai Selesai* goes; Refund (amount + account, the picker opening on the restock's paying account), Retur ke Supplier (Paket Baru on the restock, CustomShipmentCreate's `resolution` — the row with its parcel in one step), Kirim Ulang (`/inventories/restock/:requestId/reshipping`, RESHIPPING with its `reshipping` parcel, the supplier the server's pick). The list marks from `resolution_count` and the settled mark; the Hilang tab sends LOST + UNSETTLED (list and export); the Hilang card unchanged (🔄 A). The warehouse's Restok Masuk asks the INBOUND parcels for the tab's step and the search, on the list's page (a restock-only filter — From, person, tags, a date window — leaves them out); the seller's Kirim Paket lists them under Semua and as the Kind filter's *Reshipping from supplier* (SUPPLIER_RESHIPPING); one parcel page for both sides, `/inventories/custom-shipments/in/:parcelId` (the warehouse answered no seller price; the rack column the warehouse's only — the seller reads no warehouse racks). A short or broken Terima reopens the restock (the server's; the screens refetch the restock). No nav entry (the prototype placed none). Storybook: `.storybook/restockResolutionScenario.ts` plays the RPCs inside `restockStub.ts` / `customShipmentStub.ts` (empty by default, seeded by `features/restockResolution/storyKit.tsx`); the seven stories run live.

✅ Built (phase 2, Riwayat) 2026-11-20 — the real Riwayat rows (🔄 A): a `restock_logs` row keeping the status, stored word `resolution recorded` / `settled` / `reopened`, written in the transaction of what it records — RestockResolutionCreate and CustomShipmentCreate's `resolution` (one per row), RestockRequestSettle, and CustomShipmentReceive's reopen (when it lifts the mark: the counting member, the parcel, per product what was short and broken). Proto: `RestockLog.kind` (new `RestockLogKind` RESOLUTION / SETTLED / REOPENED), `RestockLogChangeField` RESOLUTION / PARCEL / PARCEL_SHORT / PARCEL_BROKEN; migration inventory `00061_restock_log_settlement_rows` widens `restock_log_changes`' field CHECK and its line CHECK. The timeline reads them (`features/restockResolution/SettlementStep.tsx`; a resolution row names its row, whose money a warehouse reader is not answered); the prototype's lines built from the rows and the mark are gone. Go: `restock_settlement_log_test.go` (each row written once; the reopen row; settle → reopen → settle reads three).

---

## terima-leads-with-the-box-stats

> Owner, in chat (2026-12-10), after Terima Retur got its summary cards on top
> ([the-return-accept-keeps-its-summary-on-top](returns_decision.md#the-return-accept-keeps-its-summary-on-top)):
> *"di restock juga"*, then *"ada summarynya"* — the restock already has its summary: the five cards its own page opens
> Produk with ([the-restock-page-leads-with-the-box](#the-restock-page-leads-with-the-box)).

```
←  Terima Kiriman [Tiba]                          12 dari 17 pcs · ⓘ Belum diisi: …   [⊡ Terima Kiriman]
┌ Produk ─────────┐ ┌ Datang ─────────┐ ┌ Baik ───────┐ ┌ Rusak ──┐ ┌ Kurang ─┐   ← the page's width
│ 2               │ │ 12 pcs          │ │ 11 pcs      │ │ 1 pcs   │ │ 5 pcs   │
│ 17 pcs dipesan  │ │ dari 17 dipesan │ │ masuk stok  │ │         │ │         │
└─────────────────┘ └─────────────────┘ └─────────────┘ └─────────┘ └─────────┘
┌ Kopi Arabika 250g ───────────────────────┐   ┌ Restok · Tim · Orang ┐
│ what it is │ what arrived │ where it goes│   ┌ Paket                ┐
└──────────────────────────────────────────┘   ┌ Ongkir COD dari kurir┐

before anything is counted:  Datang —  Baik —  Rusak —  Kurang —   (Belum dihitung)
```

| | |
| --- | --- |
| what | the restock page's own five cards — `BoxStatCards`, split out of `features/restock/BoxStats.tsx` so both read one component; `BoxStats` (the detail pages) is now that component over a saved restock |
| where | right under the header, **across the page's width**, over the lines and the info column — as Terima Retur's |
| live | the figures follow the drafts as they are typed: *Produk* the lines and the pieces ordered, *Datang* the pieces in the box, *Baik* / *Rusak* / *Kurang* the lines' own split |
| before the count | while no line is counted the four read "—" with *Belum dihitung*, as on the restock page |
| the header kept | the header's *n dari n pcs* badge and its ready line stay — the cards are the box, the badge is the count's state ([the-box-count-says-its-state-in-colour](#the-box-count-says-its-state-in-colour)) |
| words | the cards' own plural: one piece is *1 pc* in English (*1 pcs* in Indonesian, which has one form) — the confirm's figures keep their *n pcs* |
| test ids | `accept-stats`, `accept-stat-products` / `-received` / `-good` / `-broken` / `-missing` (`-value` on each figure); the detail pages keep `restock-detail-stat-*` |
| pinned by | `Default` (Produk 2 · 17 pcs dipesan, Datang "—", *Belum dihitung*, the cards before the lines) and `Accept › Confirm says the count` (Datang 16 pcs of 17, Baik 16, Rusak 0, Kurang 1 pc) |

What it narrows: [the-accept-page-puts-the-box-left-and-the-info-right](#the-accept-page-puts-the-box-left-and-the-info-right)
— the page now opens with the cards above its two columns; and [the-restock-page-leads-with-the-box](#the-restock-page-leads-with-the-box)
— its five cards are read on Terima too.

🔄 *(2026-12-10)* **Terima Retur reads the same five cards** — owner *"samakan seperti restock"*
([the-return-summary-is-the-restocks-five-cards](returns_decision.md#the-return-summary-is-the-restocks-five-cards)).
`BoxStatCards` moved to `features/inventory/BoxStatCards.tsx`, with an optional line for Baik and Rusak and room for a
card after the five; on the restock pages and Terima nothing changes.

```mermaid
flowchart TD
  D["drafts — each line's count, broken, missing"] --> C["BoxStatCards prefix accept"]
  R["a saved restock"] --> B["BoxStats"] --> C2["BoxStatCards prefix restock-detail"]
  C --> T["Terima — five cards across the page"]
  C2 --> P["the restock pages — Produk opens with them"]
  T --> L["the lines and the info under them"]
```

## the-warehouse-restock-search-fills-and-reset-ends-the-strip

> Owner, in chat (2026-12-15), on the warehouse's restock list: *"reset diperlihatkan dari awal, agar filter penuh di
> layar besar, searchnya memenuhi"*.

The list applies [a-list-search-fills-the-strip-and-reset-ends-it](context_decision.md#a-list-search-fills-the-strip-and-reset-ends-it)
— the rule every list takes as it is next worked on.

```
before — the search stops at 24rem; Hapus Filter appears only while filtering
[⌕ Cari restok, resi, order ID, atau SKU] [Dari semua tim ⌄] [Tag ⌄] [Dibuat oleh ⌄│Siapa saja] [📅 7 hari]   (Hapus Filter)

now — the search takes the rest; Reset ends the strip, there from the start
[⌕ Cari restok, resi, order ID, atau SKU           ] [Dari semua tim ⌄] [Tag ⌄] [Dibuat oleh ⌄│Siapa saja] [📅 7 hari] [↺ Reset]
```

| | |
| --- | --- |
| the search | `FilterSearch fill` — all the room the strip leaves |
| Reset | `FilterBar reset` — the strip's last control, outlined red with its icon, disabled while nothing narrows; the 7 days the screen opens on are not a filter, so it stays off on them |
| at 1440 | beside the open sidebar the controls besides the search need more than the strip has, so the date wraps to a second row — as it did before this change — and Reset follows it there. The owner: *"abaikan saja"*; one row from 1920 |
| a phone | unchanged — the search and Filter, Reset at the sheet's foot |
| pinned by | *Pages/Warehouse/Inventories/Restock/List/Filters* — *Search fills · Reset at the end* (1440, the stories' screen — owner: *"default sebelumnya 1440 tidak bisa diganti"*), *Nothing matches* (Reset off once cleared) |

What it widens: the *Hapus filter* of [the-warehouse-restock-list-follows-the-screen-rules](#the-warehouse-restock-list-follows-the-screen-rules)
— now Reset, there from the start; its index row carries a 🔄.

```mermaid
flowchart LR
  R["a-list-search-fills-the-strip-and-reset-ends-it"] -->|"2026-12-15"| W["the warehouse restock list"]
  W --> S["the search — FilterSearch fill"]
  W --> X["Reset — FilterBar reset, off until a filter narrows"]
  W --> P["a phone — unchanged"]
```

## the-warehouse-restock-summary-stays-above-the-filters

> Owner, in chat (2026-12-15): first *"statistik di bawah filter karena di pengaruhi, catat sebagai keputusan"*, then,
> before it was built: *"summarynya tetap di atas untuk restock"*.

The warehouse's restock cards — Restok masuk, Produk, Pcs, Menunggu paling lama, Ongkir COD dibayar — stay **above** the
filter strip, as they were. This settles what [the-warehouse-restock-list-follows-the-screen-rules](#the-warehouse-restock-list-follows-the-screen-rules)
called *"my reading, not asked"*: the cards are the queue's headline, read before any filter is touched.

```
Restok
[Restok sedang dikirim 3] [Produk sedang dikirim 4] [Unit sedang dikirim 74] [Pengiriman terlama 4 hari] [Ongkir COD …]   ← stays here
[⌕ Cari …                                 ] [Dari ⌄] [Tag ⌄] [Dibuat oleh ⌄│…] [📅 7 hari] [↺ Reset]
Semua Status · Dalam Perjalanan · Tiba · Diterima · Hilang · Dibatalkan
```

| | |
| --- | --- |
| what narrows them | *Dari* only — the four queue cards follow it; Ongkir COD dibayar follows nothing. The search, Tag, the person, the dates and the tab do not touch them |
| unlike | the selling team's list, whose figures sit under its tabs ([the-restock-statistics-count-transactions-under-the-tabs](#the-restock-statistics-count-transactions-under-the-tabs)) |
| changed | nothing — the order on screen is the one already built |

```mermaid
flowchart TD
  C["the cards — the queue's headline"] --> F["the filter strip"]
  F --> T["the status tabs"]
  T --> L["the rows"]
  F -.->|"Dari only"| C
```

## the-warehouse-restock-list-is-restok

> Owner, in chat (2026-12-15): *"Restok Masuk jadi restok saja"*, and the line under it: *"Restok ke gudang ini, menunggu
> datang untuk diterima dan ditempatkan ke rak."*

```
before   Restok Masuk
         Kiriman yang menuju gudang ini — tandai tiba saat paket datang, terima untuk menghitungnya ke rak.
now      Restok
         Restok ke gudang ini, menunggu datang untuk diterima dan ditempatkan ke rak.
```

| | |
| --- | --- |
| the title | **Restok** — the menu's word for it; English *Restocks* |
| its line | the owner's sentence; English *Restocks to this warehouse, waiting to arrive to be accepted and put on the shelves.* |
| where | the page's heading, the loading heading with it (`restock.inbound.title`, `restock.inbound.subtitle`) |
| pinned by | *Restock/List/Rows* and *TeamKnownLate* (the heading *Restocks*) |

```mermaid
flowchart LR
  A["Restok Masuk"] -->|"2026-12-15"| B["Restok"]
  B --> L["Restok ke gudang ini, menunggu datang untuk diterima dan ditempatkan ke rak."]
```

## the-warehouse-restock-cards-carry-an-icon-and-a-large-figure

> Owner, in chat (2026-12-15): *"summary kasih icon kecil di kanan atas, buat teks di tengah jadi lebih besar agar mudah
> kelihatan, untuk ongkir cod tidak perlu teks ditagih"*; then the labels: *"Restock menunggu -> Restok sedang dikirim, Produk
> menunggu -> Produk sedang dikirim, Pcs menunggu -> Unit sedang dikirim, Menunggu terlama -> Pengiriman terlama"*.

```
┌ Restok sedang dikirim ▤ ┐ ┌ Produk sedang dikirim ▢ ┐ ┌ Unit sedang dikirim ▦ ┐ ┌ Pengiriman terlama ◷ ┐ ┌ Ongkir COD dibayar ¤ ┐
│ 3                    │ │ 4                  │ │ 74              │ │ 3 hari              │ │ Rp 17.000             │
│ pengiriman di pintu  │ │ jenis barang …     │ │ untuk dihitung… │ │ 12 Des 2026         │ │ bulan ini · 2 restok  │
└──────────────────────┘ └────────────────────┘ └─────────────────┘ └─────────────────────┘ └───────────────────────┘
```

| | |
| --- | --- |
| the icon | a lucide icon, 16px, at the card's top-right on the label's line, quiet (`fg.subtle`; the lead card's blue, a toned card's tone) — *Restok* `ClipboardList` (the menu's restock icon), *Produk* `Package`, *Unit* `Boxes`, *Pengiriman terlama* `Clock`, *Ongkir COD dibayar* `HandCoins` |
| the figure | two sizes up: 20px (`xl`), the lead card 24px (`2xl`) — it was 16px, the lead 18px — and **Lato Black** (900), not the app's one bold (owner, the same day: *"coba value statistik lebih bold"*). ⚠ CLAUDE.md's type scale has bold as the single strong weight; this figure goes past it, on these cards only — 900 is already loaded with Lato |
| the labels | *Restok sedang dikirim*, *Produk sedang dikirim*, *Unit sedang dikirim*, *Pengiriman terlama* — they were *Restock / Produk / Pcs menunggu*, *Menunggu terlama*. English *Restocks / Products / Units ongoing*, *Longest delivery*. ⚠ The first three count what is **on its way and at the door** (ongoing and arrived), as before — *sedang dikirim* names the larger part |
| COD | no note — *ditagih kembali ke tim penjual* is gone; the figure and *bulan ini · n restok* stay |
| how | `SummaryCard`'s new `icon` and `large` props (`features/orders/SummaryCard.tsx`), opt-in — every other strip is unchanged |
| pinned by | *Restock/List/Summary* — *Icons and large figures* |

🔄 **2026-12-16** — *every other strip is unchanged* no longer holds: an icon and the large figure are every summary card's, the box's five cards first (owner: *"kedepannya semua juga begitu"*, [a-summary-card-carries-an-icon-and-a-bold-figure](context_decision.md#a-summary-card-carries-an-icon-and-a-bold-figure)).

What it replaces: the COD card's note in [the-warehouse-sees-the-cod-it-paid](#the-warehouse-sees-the-cod-it-paid) — its
index row carries a 🔄.

```mermaid
flowchart LR
  C["a card"] --> H["label · its icon at the right"]
  C --> F["the figure — 20px, the lead 24px"]
  C --> D["its line · its note"]
  D -.->|"COD"| X["no note"]
```

## the-longest-delivery-is-pale-red-past-three-days

> Owner, in chat (2026-12-15): *"yang menunggu terlama, kalau nilainya ada buat cardnya merah pudar seperti yang
> menunggu"*, then: *"Pengiriman terlama merah kalau lebih dari 3 hari"*.

| | |
| --- | --- |
| more than 3 days | the card in the error tone — a pale red ground, its line, label, figure and icon in red — as *Restok sedang dikirim* is pale blue |
| 3 days or less, or none | the usual grey card; *—* with none |
| what it replaces | the figure alone turning red from 3 days ([the-warehouse-restock-list-follows-the-screen-rules](#the-warehouse-restock-list-follows-the-screen-rules): *"keeps its red at 3 days"*) — the whole card now, and only past 3; its index row carries a 🔄 |
| how | `SummaryCard tone="error"` while the oldest waiting restock is more than 3 days old |
| pinned by | *Restock/List/Summary* — *Longest delivery · pale red past 3 days* (4 days), *· plain at 3 days or less* (1 day), *· plain with none* |

```mermaid
flowchart LR
  O{"the longest delivery"} -->|"more than 3 days"| R["pale red card — n hari, its date"]
  O -->|"3 days or less"| G["grey card"]
  O -->|"none"| N["grey card — —"]
```

## the-warehouse-restock-cards-say-which-filter-narrows-them

> Owner, in chat (2026-12-15): *"kasih keterangan kecil di bawah summary bahwa filter ini akan mempengaruhi statistik"*; then
> its words: *"Filter team mempengaruhi statistik, kecuali bagian Ongkir COD."*, then *"Filter team -> Filter tim"*.

```
[Restok sedang dikirim 3] [Produk sedang dikirim 4] [Unit sedang dikirim 74] [Pengiriman terlama 4 hari] [Ongkir COD dibayar Rp 17.000]
ⓘ Filter tim mempengaruhi statistik, kecuali bagian Ongkir COD.
[⌕ Cari …                                ] [Dari ⌄] [Tag ⌄] [Dibuat oleh ⌄│…] [📅 7 hari] [↺ Reset]
```

| | |
| --- | --- |
| the line | 12px, muted, an `Info` icon before it, right under the cards and over the filter strip |
| its words | the owner's: *Filter tim mempengaruhi statistik, kecuali bagian Ongkir COD.* — the team filter is *Dari*, which narrows the four queue cards; *Ongkir COD dibayar* follows nothing. The search, Tag, the person, the dates and the tab narrow the rows only. English: *The team filter affects these figures, except COD paid.* |
| pinned by | *Restock/List/Summary* — *Icons and large figures* (the line between the cards and the strip) |

```mermaid
flowchart TD
  D["Dari"] --> Q["the four queue cards"]
  S["search · Tag · person · dates · tab"] --> R["the rows only"]
  M["this month"] --> C["Ongkir COD dibayar"]
```

## the-phone-sheets-date-fills-its-row

> Owner, in chat (2026-12-15), on the warehouse's restock list: *"di mobile yang tanggal tidak penuh, buat penuh"*.

On a phone the date button in the filter sheet sat at its 13rem minimum in a full-width row. That is
[a-phone-filters-from-a-sheet](context_decision.md#a-phone-filters-from-a-sheet) — *full-width controls* — not holding:
`FilterField` stretches what it holds, and the date range wraps its button in a box (for its ×), so the box stretched
and the button inside did not.

| | |
| --- | --- |
| the fix | `FilterBar` exports `useInFilterSheet()`; `DateRangePicker` reads it and draws its trigger full width inside the sheet, as its `full` prop does |
| reach | every screen with a date in its filter strip, on a phone — both restock lists, both batch lists, Retur, the warehouse order list, the order settlement, Analytic, the supplier report, a financial account and its report, liability and its payments — not this page alone; the desktop strip is unchanged |
| pinned by | *Restock/List* — *Mobile* (the date as wide as *Dari*, at the same left) |

```mermaid
flowchart LR
  F["FilterField in the sheet — 100%"] --> B["the date's box — 100%"]
  B -->|"before"| N["the button — 13rem"]
  B -->|"now, useInFilterSheet"| W["the button — 100%"]
```

## a-restock-filter-carries-its-icon

> Owner, in chat (2026-12-15): *"filter kasih icon agar bisa dikenali"*, and *"Dari semua tim -> Semua tim"*.

```
[⌕ Cari restok, resi, order ID, atau SKU      ] [🏢 Semua tim ⌄] [🏷 Semua tag ⌄] [👤 Dibuat oleh ⌄│Siapa saja] [📅 7 hari] [↺ Reset]
```

| | |
| --- | --- |
| the team | `Building2` — the menu's icon for teams — at the field's start; the field reads **Semua tim** (English *Every team*), not *Dari semua tim* |
| the tags | `Tags`, before the picks |
| the person | `UserRound`, in the role button (*Dibuat oleh* ▾), the group's start |
| the date, the search | unchanged — they already carried their calendar and magnifier |
| how | `TeamSelect`'s and `RestockTagFilter`'s new `icon` prop, opt-in; the role button is the page's own. Every other screen's pickers are unchanged |
| pinned by | *Restock/List/Filters* — *Every filter its icon* |

```mermaid
flowchart LR
  T["Semua tim"] --- B["Building2"]
  G["Semua tag"] --- A["Tags"]
  P["Dibuat oleh"] --- U["UserRound"]
  D["the date"] --- C["Calendar — already"]
```

🔄 *(2026-12-16)* Owner, in chat: *"icon select tim gambarnya group"* — the team filter's icon is **`Users`** (a group of
people), not `Building2`; the field reads `[👥 Semua tim ⌄]`. The tags, the person and the date are unchanged.

## the-empty-list-says-to-widen-the-dates

> Owner, in chat (2026-12-15): *"di empty tabel kalau filter tanggalnya terlalu rendah dan di statistik ada nilainya, kasih
> keterangan coba perlebar range tanggalnya dan trigger buka tanggalnya kalau bisa"*.

```
[Restok sedang dikirim 3] …                       ← the cards count them, whatever the window
[⌕ …] [🏢 Semua tim] [🏷 Semua tag] [👤 …] [📅 1 Jan 2020 – 2 Jan 2020] [↺ Reset]
                    📅
     Tidak ada restok di rentang tanggal ini
     Statistik mencatat restok yang sedang dikirim di luar rentang ini.
     Coba perlebar rentang tanggalnya.
                [📅 Perlebar Tanggal]              ← opens the date panel
```

| | |
| --- | --- |
| when | the list is empty, the window is bounded (the 7 days it opens on count), the cards count at least one restock, the tab is one the cards count (*Semua Status*, *Dalam Perjalanan*, *Tiba*), and no search, tag or person narrows the rows — then the window is what hides them |
| otherwise | the hints as before — *Tidak ada restok yang cocok* with Hapus Filter, or the empty tab's |
| Perlebar Tanggal | outlined, its calendar icon; opens the date panel in place. On a phone the date sits in the filter sheet, so it opens the sheet and the panel in it |
| how | `DateRangePicker`'s new `open` / `onOpenChange` and `FilterBar`'s `sheetOpen` / `onSheetOpenChange` — both optional, held by the caller here; every other screen's pickers and sheets open as before |
| pinned by | *Restock/List/Filters* — *Too narrow dates · widen*, *· widen, phone*, *· a search keeps the usual hint* |

```mermaid
flowchart TD
  E{"the list is empty"} --> W{"a bounded window, the cards count some, a tab they count, no search, tag or person?"}
  W -->|"yes"| H["Tidak ada restok di rentang tanggal ini — Perlebar Tanggal"]
  W -->|"no"| O["the usual hints"]
  H -->|"desktop"| P["the date panel opens"]
  H -->|"phone"| S["the sheet opens, the panel in it"]
```

## the-warehouse-restock-prints-from-the-bulk-card

> Owner, in chat (2026-12-15): *"checkbox action seperti di order, actionnya bukan di atas"*, then *"sama action cetak
> tidak perlu muncul di awal"*.

```
before                                                  now
Restok                     [🖨 Cetak 2 Restok] [✕]      Restok
…                                                       …
Semua · Dalam Perjalanan · Tiba · …                     Semua · Dalam Perjalanan · Tiba · …
[▣] Restok  Dari  …                                     ╭─────────────────────────────────────────────────────╮
                                                        │ ☑ Pilih restok untuk dicetak sekaligus               │  nothing ticked
                                                        │ Centang restok yang sudah Tiba atau Diterima …       │  no button
                                                        ╰─────────────────────────────────────────────────────╯
                                                        ╭─────────────────────────────────────────────────────╮
                                                        │ (2 dipilih) dari maks. 50  [🖨 Cetak Label]  ✕ Batalkan Pilihan │  a tick
                                                        ╰─────────────────────────────────────────────────────╯
                                                        [▣] Restok  Dari  …
```

| | |
| --- | --- |
| the card | the order list's ([the-bulk-bar-instructs-until-a-tick](warehouse_order_list_decision.md#the-bulk-bar-instructs-until-a-tick)), between the status tabs and the table, on screen from the start — now ONE component, `components/chrome/BulkBar`, which the order list draws too ([a-lists-ticked-rows-act-from-the-bulk-card](context_decision.md#a-lists-ticked-rows-act-from-the-bulk-card)) |
| nothing ticked | **Pilih restok untuk dicetak sekaligus** and **Centang restok yang sudah Tiba atau Diterima untuk mencetak labelnya bersamaan.** — no Cetak, not even a disabled one (owner: *"action cetak tidak perlu muncul di awal"*) |
| a tick | the count as the badge — **n dipilih** — then **dari maks. 50**; **Cetak Label** (brand, solid — the card's one action); **Batalkan Pilihan** at the end, red ghost with ✕ |
| *dari maks. 50*, not *dari N restok* | ⚠ my choice, not the owner's: the order list reads the count against the list's total, but these ticks outlast a tab and a filter ([the-list-prints-the-ticked-restocks](#the-list-prints-the-ticked-restocks)), so *12 dipilih dari 9 restok* could happen. The limit ([at-most-fifty-restocks-a-print](#at-most-fifty-restocks-a-print)) is always true |
| Cetak Label carries no number | the badge holds the count, as the order list's Cetak Resi has none; every ticked restock prints, so nothing is counted apart |
| at the limit | the line *Maksimal 50 restok sekali cetak — sisanya tidak bisa dicentang.* stays, now under the card |
| a phone | the same card, two rows; Cetak Label in words, not a header icon. ⚠ On the narrowest phone (320px) Batalkan Pilihan goes under the count instead of past the card's edge, so the card is a line taller once ticked |
| test ids | `restock-bulk-bar`, `-title`, `-hint`, `-count`, `-of`, `-clear` (was `restock-pick-clear`); `restock-print-picked` and `restock-pick-full` kept |
| pinned by | *Restock / List / Print*: *The card above the table* (no button at the start, between the tabs and the rows, the same height once ticked), *Tick and print*, *Tick all on the page*, *At most 50*, *Tick on a phone*; *Components/Chrome/BulkBar* |

**What it narrows** (HARD RULE 11 — recorded, not only fixed): [the-list-prints-the-ticked-restocks](#the-list-prints-the-ticked-restocks)
says *Cetak N Restok* sits in the title's row with ✕ beside it, icons on a phone — its index row carries a 🔄; the
section keeps its words. [labels-print-from-arrived](#labels-print-from-arrived)'s *every way in* row names *the list's
Cetak N Restok* — it is the card's *Cetak Label* now.

```mermaid
stateDiagram-v2
  [*] --> Instruction
  Instruction: nothing ticked — Pilih restok untuk dicetak sekaligus, the instruction, no button
  Ticked: n dipilih dari maks. 50, Cetak Label, Batalkan Pilihan
  Instruction --> Ticked: a box ticked
  Ticked --> Instruction: Batalkan Pilihan, or the last tick undone
  Ticked --> Labels: Cetak Label
  Labels: Cetak Label, every ticked restock in the order ticked
```

🔄 *(2026-12-17)* **On a phone the card says to hold, not to tick** — *Tahan restok yang sudah Tiba atau Diterima untuk memilihnya …*; its *Tick on a phone* story is *Phone — hold a card to select it* ([the-phones-restock-card-is-held-to-select](#the-phones-restock-card-is-held-to-select)).

## the-warehouse-restock-cards-say-not-finished

> Owner, in chat (2026-12-15): *"unit dikirim ada pcs / Restok sedang dikirim -> Restok belum selesai, lainnya juga
> begitu / dalam perjalanan atau di pintu -> dalam perjalanan atau menunggu ditempatkan, lainnya juga begitu / pengiriman
> terlama itu tanggalnya jadi dari tanggal / ongkir cod bawahnya jadi di bulan ini · dari n restok"*.

```
┌ Restok belum selesai ▤ ┐ ┌ Produk belum selesai ▢ ┐ ┌ Unit belum selesai ▦ ┐ ┌ Pengiriman terlama ◷ ┐ ┌ Ongkir COD dibayar ✋ ┐
│ 3                      │ │ 4                      │ │ 74 pcs               │ │ 4 hari               │ │ Rp 17.000              │
│ dalam perjalanan atau  │ │ dalam perjalanan atau  │ │ dalam perjalanan atau│ │ dari 11 Des 2026     │ │ di bulan ini · dari 2  │
│ menunggu ditempatkan   │ │ menunggu ditempatkan   │ │ menunggu ditempatkan │ │                      │ │ restok                 │
└────────────────────────┘ └────────────────────────┘ └──────────────────────┘ └──────────────────────┘ └────────────────────────┘
```

| | before | now |
| --- | --- | --- |
| the three labels | *Restok / Produk / Unit sedang dikirim* | **Restok belum selesai**, **Produk belum selesai**, **Unit belum selesai** — what they count, Dalam Perjalanan and Tiba, is what is not accepted yet |
| the three notes | *dalam perjalanan atau di pintu* · *jenis barang untuk dirakkan* · *untuk dihitung di pintu* | ONE note under all three: **dalam perjalanan atau menunggu ditempatkan** (`restock.inbound.restocksHint`; the other two keys are gone) |
| the units' figure | *74* | **74 pcs** — *pcs* after the figure, smaller and quieter, through SummaryCard's new `unit`; `restock-stat-units-value` stays the bare number, `-unit` holds *pcs* |
| the longest delivery's line | *11 Des 2026* | **dari 11 Des 2026** (*since …* in English); `restock-stat-oldest-date` still holds the date alone |
| the COD's line | *bulan ini · 2 restok* | **di bulan ini · dari 2 restok** (*this month · from 2 restocks*) |
| the empty list's hint | *… restok yang sedang dikirim di luar rentang ini …* | *… restok yang belum selesai di luar rentang ini …* — ⚠ my own follow-on, so the hint uses the cards' word |
| English | *Restocks / Products / Units ongoing* · *on their way or at the door* | *Restocks / Products / Units not finished* · *on their way or waiting to be put away* |
| pinned by | | *Restock / List / Summary*: *The cards' words* (the one note, pcs after the figure and smaller, *since*, *from n restocks*), *Icons and large figures*, *COD, this month only* |

⚠ **The tester's spec** `restock_warehouse_wants_to_see_the_cod_it_paid.spec.ts` (lines 204, 213, 219) expects
*this month · 2 restocks* — it reads *this month · from 2 restocks* now. Reported, not edited.

**What it narrows** (HARD RULE 11 — recorded, not only fixed): the pictures and the *the labels* / *COD* rows of
[the-warehouse-restock-summary-stays-above-the-filters](#the-warehouse-restock-summary-stays-above-the-filters),
[the-warehouse-restock-cards-carry-an-icon-and-a-large-figure](#the-warehouse-restock-cards-carry-an-icon-and-a-large-figure),
[the-longest-delivery-is-pale-red-past-three-days](#the-longest-delivery-is-pale-red-past-three-days) and
[the-empty-list-says-to-widen-the-dates](#the-empty-list-says-to-widen-the-dates) still say *sedang dikirim*, *di pintu*
and *bulan ini · n restok* — each written with the words it had that morning; read them with these.

```mermaid
flowchart LR
  Q["the queue — Dalam Perjalanan and Tiba"] --> R["Restok belum selesai"]
  Q --> P["Produk belum selesai"]
  Q --> U["Unit belum selesai — n pcs"]
  R --> N["one note: dalam perjalanan atau menunggu ditempatkan"]
  P --> N
  U --> N
  Q --> O["Pengiriman terlama — n hari, dari the date"]
  C["the COD paid this month"] --> L["di bulan ini · dari n restok"]
```

## a-large-strips-figures-are-one-size

> Owner, in chat (2026-12-15): *"yang warnanya beda kayaknya ukuran fontnya beda, samakan saja"* — the pale blue lead
> card, *Restok belum selesai*, drew its figure at 24px beside four at 20px.

```
before                                              now
┌ Restok belum selesai ┐ ┌ Produk belum selesai ┐    ┌ Restok belum selesai ┐ ┌ Produk belum selesai ┐
│ 3        ← 24px      │ │ 4        ← 20px      │    │ 3        ← 20px      │ │ 4        ← 20px      │
```

| | |
| --- | --- |
| the figures | every card of the strip at 20px (`xl`), Lato Black — the lead card included |
| the lead card | still leads by its pale blue ground (`lead.*`) alone; a figure one size up beside it read as a mistake |
| where | SummaryCard's `large` — only the warehouse restock list sets it, so no other strip changes. A strip without `large` keeps the lead card's size up (`lg` over `md`) |
| pinned by | *Restock / List / Summary*: *Icons and large figures* (every figure 20px, weight 900) |

**What it narrows** (HARD RULE 11): [the-warehouse-restock-cards-carry-an-icon-and-a-large-figure](#the-warehouse-restock-cards-carry-an-icon-and-a-large-figure)
says the lead card's figure is `2xl` (24px) — its index row carries a 🔄; the section keeps its words.

```mermaid
flowchart LR
  L["large set — the warehouse restock list"] --> X["every figure xl, 20px, Lato Black"]
  N["large not set — every other strip"] --> E["the lead card lg, the rest md, as before"]
```

## the-tandai-tiba-dialog-asks-the-cod-first

> Owner, in chat (2026-12-15): *"tandai tiba modal / radionya taruh paling atas / pilihan Tanpa Ongkir COD dan Ada Ongkir
> COD / default tanpa di bawahnya ada keterangan / resi ini pengiriman ini akan diubah menjadi <diterima> -> badge status /
> resinya copyable / pastikan bahwa restok sudah sesuai, jika ada kesalahan tim penjual masih bisa memperbaikinya meski
> status sudah diubah menjadi Diterima / yang ada ongkir cuma formnya saja, sama keterangan ada di sebelum form, bahwa
> ongkir cod akan ditagih ke tim penjual"*.

```
Tandai Tiba Restok #501                                         ✕
(• Tanpa Ongkir COD) (  Ada Ongkir COD )                        ← the pills lead the dialog

Tanpa:  Resi [JNE0123456 ⧉] akan diubah menjadi [Tiba]          ← "Pengiriman ini akan diubah menjadi [Tiba]" with no resi
        Pastikan bahwa restok sudah sesuai. Jika ada kesalahan, tim penjual masih bisa
        memperbaikinya meski status sudah diubah menjadi Tiba.

Ada:    ⓘ Ongkir COD akan ditagih ke tim penjual.
        Jumlah *  [ Rp … ]   Untuk apa (opsional) [ … ] 0/200
        Foto nota (opsional)  [📷]
                                                     [Belum] [Tandai Tiba]
```

| | |
| --- | --- |
| the pills | first in the dialog, under its title — **Tanpa Ongkir COD** · **Ada Ongkir COD**, Tanpa the default. No *Ongkir COD dari kurir* title and no hint above them: the pills say it |
| Tanpa | **Resi** + the resi as `CopyText` (mono, its copy button) — or **Pengiriman ini** when the restock has none — **akan diubah menjadi** + the status badge (`RestockStatusBadge`, ARRIVED); then *Pastikan bahwa restok sudah sesuai …* in the muted tone |
| ⚠ *Tiba*, not *Diterima* | the owner wrote *<diterima>* and *diubah menjadi Diterima*; Tandai Tiba moves a restock to **Tiba** — Diterima is Terima's ([tiba-marks-and-terima-is-final](#tiba-marks-and-terima-is-final): *"tiba itu untuk menandai, diterima itu final"*), and the selling team's correction runs until Terima. So the badge and the sentence say **Tiba**. My reading — reported in chat for the owner to overrule |
| a lost box | Tanpa opens with *Restok ini sudah ditandai hilang, dan paketnya ternyata datang.* ([a-late-lost-box-is-signed-for-as-arrived](../../business/inventory/restock_decision.md#a-late-lost-box-is-signed-for-as-arrived)), then the same lines |
| Ada | **the form alone** — the amount (required), *Untuk apa* and the slip's photo (optional) — after one line, ⓘ **Ongkir COD akan ditagih ke tim penjual.** The Tanpa lines are not drawn |
| the parts | `CourierChargeFields` — the fields, split out of `CourierCharge`, which still draws them for Terima and the reshipping inbound's Set Arrived, unchanged |
| words removed | `restock.actions.sign.message`, `.messageLost` (only this dialog read them). `.tracking`, `.noTracking`, `.courierHint` stay: the reshipping inbound's dialog reads them |
| test ids | kept — `sign-courier` (now the dialog's body), `-asked`, `-asked-none`, `-asked-yes`, `-charge`, `-note`, `-photo-*`, so the tester's specs still find them; new: `sign-courier-none`, `sign-becomes`, `sign-receipt`, `sign-becomes-status`, `sign-check-first`, `sign-courier-billed` |
| not here | the reshipping inbound's *Set Arrived — Reshipping* dialog (`features/restockResolution/InboundActions`) keeps the old shape — only the restock's was asked for |
| pinned by | *Features/Restock/WarehouseRestockActions*: *Tandai Tiba — the COD asked first*, *— no resi, this shipment*, *— a lost box says so*, *SetArrivedNotesTheChargeWithNoNote* |

**What it narrows** (HARD RULE 11): [the-charge-is-asked-for-before-it-is-filled](#the-charge-is-asked-for-before-it-is-filled)
draws the pills under a title and its hint (*Ongkir COD dari kurir* · *Tidak ada* · *Ada*) — in this dialog they lead,
titled by their own words; Terima keeps the old shape. Its index row carries a 🔄; the section keeps its words.

```mermaid
stateDiagram-v2
  [*] --> Tanpa
  Tanpa: Tanpa Ongkir COD — the resi becomes Tiba, the selling team can still correct it
  Ada: Ada Ongkir COD — billed to the selling team, then the form
  Tanpa --> Ada: Ada picked
  Ada --> Tanpa: Tanpa picked, what was typed is kept on screen
  Tanpa --> Tiba: Tandai Tiba
  Ada --> Tiba: Tandai Tiba, once the amount is in
  Tiba: the restock is Tiba, the charge kept if any
```

🔄 *(2026-12-16, owner)* The choice is two cards, not radio pills, with no label over them — [the-tandai-tiba-cod-choice-is-two-cards](#the-tandai-tiba-cod-choice-is-two-cards); Ada's form is drawn after the owner's mock — [the-cod-form-is-drawn-after-the-mock](#the-cod-form-is-drawn-after-the-mock); under Tanpa's card, *Status setelah dikonfirmasi [Tiba] Pengiriman akan ditandai tiba.* and a warning box replace *Pengiriman ini akan diubah menjadi [Tiba]* and the sentence under it — [the-tandai-tiba-restock-info-is-drawn-as-the-picture](#the-tandai-tiba-restock-info-is-drawn-as-the-picture).

## the-tandai-tiba-dialog-shows-the-restock

> Owner, in chat (2026-12-15): *"kalau bisa tingginya tanpa sama ada ongkir sama. ditanpa ongkir buat info restoknya
> lebih bagus dan kelihatan, pengirimannya belum ada"*; then, on the card's *Pengiriman* row (courier and resi together):
> *"bedakan kurir dan resinya"*.

```
(• Tanpa Ongkir COD) (  Ada Ongkir COD )            (  Tanpa Ongkir COD) (• Ada Ongkir COD )
╭───────────────────────────────────────────╮       ⓘ Ongkir COD akan ditagih ke tim penjual.
│ Dari        [TM] Toko Melati              │       Jumlah *        Untuk apa (opsional)
│ Kurir       [JNE]                         │       [ Rp …   ]      [ …                  ] 0/200
│ Resi        JNE0123456789 ⧉               │
│ Produk      3 produk · 64 pcs             │       Foto nota (opsional)
│ ───────────────────────────────────────── │       [📷 Tambah Foto]
│ Pengiriman ini akan diubah menjadi [Tiba] │
╰───────────────────────────────────────────╯
Pastikan bahwa restok sudah sesuai. …
                       ← one height: the dialog does not move when the pill changes →
```

| | |
| --- | --- |
| the card | a muted, bordered card of what arrives — **Dari**: the team, `TeamItem size="xs"` ([a-team-of-a-known-type-shows-no-badge](context_decision.md#a-team-of-a-known-type-shows-no-badge)); **Kurir**: the courier's badge (`ShipmentChannelBadge`, its logo); **Resi**: the resi as `CopyText`, or *Tanpa resi* — two rows, not one *Pengiriman* row (owner: *"bedakan kurir dan resinya"*); **Produk**: *n produk · m pcs*, bold — the lines and the pieces ordered |
| the sentence | at the card's foot, under a line: *Pengiriman ini akan diubah menjadi* + the Tiba badge. Always *Pengiriman ini* now — the resi is in the card, so *Resi … akan diubah* would say it twice |
| under it | *Pastikan bahwa restok sudah sesuai …*, as before; a lost box's line still comes first |
| one height | Tanpa and Ada are drawn in ONE grid cell, the one not picked `visibility: hidden` (no tab stop, not read out), so the dialog is as tall as the taller of the two in either state — on a phone too, where the form wraps taller. The hidden copy carries none of the shown one's test ids (`sign-courier-ghost-*` for the form, none for the card) |
| the reads | the team by `useTeamsByIds` and the courier by `useShipmentChannelsByIds` — both name lookups (`referenceQuery`), the list's own reads already cached them |
| words | new: `restock.actions.sign.factFrom`, `factCourier`, `factReceipt`, `noReceipt`, `factProducts`, `productsLine`; removed: `receiptLead` |
| pinned by | *Features/Restock/WarehouseRestockActions*: *Tandai Tiba — the COD asked first* (the card's four rows, the resi under the courier, the sentence inside it, the dialog's height and top unchanged at Ada and back), *— no resi, this shipment* (*No tracking number* in the Resi row) |

**What it narrows** (HARD RULE 11): [the-tandai-tiba-dialog-asks-the-cod-first](#the-tandai-tiba-dialog-asks-the-cod-first)
draws Tanpa as two lines — *Resi [⧉] akan diubah menjadi [Tiba]*, *Pengiriman ini* with no resi — and nothing of the
shipment's courier. Its index row carries a 🔄; the section keeps its words.

```mermaid
flowchart TB
  D["Tandai Tiba dialog"] --> P["the pills — Tanpa or Ada"]
  P --> C["one grid cell"]
  C --> T["Tanpa — the restock card: Dari, Kurir, Resi, Produk, then Pengiriman ini akan diubah menjadi Tiba"]
  C --> A["Ada — billed to the selling team, then the form"]
  T -.->|"hidden under Ada, its height kept"| C
  A -.->|"hidden under Tanpa, its height kept"| C
```

🔄 *(2026-12-16, owner)* The card is drawn as the owner's picture — a grey ground with no border, each value at the right in bold, the team by name alone, the courier's logo and name — and what the act does moved under it: [the-tandai-tiba-restock-info-is-drawn-as-the-picture](#the-tandai-tiba-restock-info-is-drawn-as-the-picture).

## a-cell-with-a-modal-opens-it-not-the-record

> Owner, in chat (2026-12-15), on the warehouse restock list: *"jangan buka detail di kolom aksi dan tag jika punya modal,
> jika tidak buka detail"*.

```
#501  Toko Melati  …  [Dalam Perj.]  [Prioritas +2]  …  [Tandai Tiba] ⋯
└──── a click opens the restock ────┘ └── Tag ──────┘    └──── Aksi ────┘
                                      opens Ubah Tag     a click beside the button
                                      (may tag)          opens nothing (an act is here)
                                      opens the restock  opens the restock
                                      (a monitor)        (no act — no button, no ⋯)
```

| | |
| --- | --- |
| the Tag cell | for whoever may tag (`mayTagRestock` — every role but a monitor) a click anywhere in it opens **Ubah Tag**, the same popup as the ⋯'s item, and not the restock. ⚠ My reading of *"jika punya modal"* for this column: the cell had no modal before — tagging was only in the ⋯ — and the Tag cell's modal is *Ubah Tag*. Reported in chat for the owner to overrule |
| the Aksi cell | while it holds an act (the step button or a ⋯ with items) a click on the cell beside them opens nothing — a near-miss, not a wish to leave the list. The button and the ⋯ open their own as before |
| no modal | a monitor's Tag cell, and an Aksi cell with no act (a monitor's 501), open the restock as the rest of the row does |
| a phone | unchanged — the block's acts already keep their taps; its tags are part of the block, which opens the restock |
| test ids | `restock-tags-cell-<id>` carries `data-opens="tags"` when it opens Ubah Tag; new: `restock-acts-cell-<id>` |
| pinned by | *Restock / List / Actions*: *The Tag cell opens Ubah Tag, not the restock*, *The Aksi cell beside its button opens nothing*, *A monitor — the Tag and Aksi cells open the restock*, *A monitor — an Aksi cell with no act opens the restock* |

```mermaid
flowchart LR
  C["a click in a row"] --> W{"which cell"}
  W -->|"Tag, the reader may tag"| T["Ubah Tag opens"]
  W -->|"Aksi, an act is in it"| N["nothing opens, unless the button or the ⋯ was hit"]
  W -->|"Tag or Aksi with no modal, or any other cell"| R["the restock opens"]
```

🔄 **2026-12-16** — *any other cell* was not true of Produk and Pengiriman: both kept their click to themselves. They open the restock now — [every-cell-but-aksi-and-tag-opens-the-restock](#every-cell-but-aksi-and-tag-opens-the-restock).

## the-ubah-tag-popup-shows-the-restock

> Owner, in chat (2026-12-15), on the restock list's *Ubah Tag*: *"tampilan edit tag kurang, kasih info restoknya, tagnya
> buat lebih besar di modal, tag sistem tidak bisa dibuat oleh selling dan warehouse, tag biasa kasih icon juga"*; then,
> on a first card of five rows: *"infonya tidak perlu selengkap itu"* and *"buat semacam identity card"* — a sketch of a
> tile, a bold *Order #001284* with a name under it and a status badge at the right — *"misal gini, bawahnya itu resi dan
> kurir"*; then *"Restok #id jadi resi saja, bold resinya copyable"* and *"lalu tagsnya masukkan ke dalam card yang punya
> min height biar modalnya sedikit lebih tinggi"*.

```
Tag · #501                                                   ×
╭──────────────────────────────────────────────────────────╮
│ [▤]  JNE0123456789 ⧉                   [Dalam Perjalanan] │   ← the resi, bold, copyable
│      [JNE]                                                │
╰──────────────────────────────────────────────────────────╯
╭──────────────────────────────────────────────────────────╮
│ [🔒 Audit Gudang] [🏷 Prioritas ×] [🏷 Lebaran ×]          │   ← a size up; the card at least 6rem
│                                                          │
╰──────────────────────────────────────────────────────────╯
[ Tambah tag…                                        ]
🔒 Tag sistem tidak bisa dibuat oleh tim penjual dan gudang — di sini hanya tag biasa.
                                                      [Selesai]
```

| | |
| --- | --- |
| the identity card | `RestockIdentityCard` (features/restock), over the box: a muted, bordered card; a 40px tile with the menu's Restok icon (`ClipboardList`); the **resi** as the title — bold, mono, a `CopyText` (cut with "…" and whole in its tooltip when long), or *Tanpa resi* muted when there is none; the courier's badge under it (`ShipmentChannelBadge`, its logo); the status badge at the card's right. No *Restok #501* — the dialog's own title says *Tag · #501* — no team, no products (*"tidak perlu selengkap itu"*). On a phone the badge stays inside the sheet |
| the tags card | in the popup the chips sit in a bordered card of their own, `minH="6rem"` — two rows of chips — so the dialog is a little taller and does not jump while tags come and go; the add box and the note under it. The restock pages' Tag box is unchanged |
| the chips | in this popup a size up from the row's (`RestockTagChip size="lg"`); a custom tag carries a tag icon (`withIcon`), as a system tag carries its lock — the row's narrow chips stay without one, their room is the name's |
| the system note | to whoever may tag: a lock and *Tag sistem tidak bisa dibuat oleh tim penjual dan gudang — di sini hanya tag biasa.* (`restock.tags.systemNote`) — the box offers no *Buat tag sistem* in these teams, Root's included ([a-system-tag-is-not-made-from-a-selling-or-warehouse-team](#a-system-tag-is-not-made-from-a-selling-or-warehouse-team)) |
| ⚠ my choice | *Tanpa resi* for the title when there is none, rather than falling back to *Restok #501* — the dialog's title already carries the reference |
| Tandai Tiba | keeps the full card (`RestockInfoCard`, [the-tandai-tiba-dialog-shows-the-restock](#the-tandai-tiba-dialog-shows-the-restock)) — it acts on the box, and its rows are what is checked against it. The two cards are two components; `RestockInfoCard` lost its `status` row, which only this popup had used |
| test ids | `restock-list-tag-restock-<id>` and its `-tile`, `-title`, `-receipt-value`, `-courier`, `-status`; `restock-tags-card`; a chip's `-icon` |
| pinned by | *Restock / List / TagEdit*: *Ubah Tag shows the restock's identity card, its tags in a card* (the resi the title, bold and a button; the courier under it, the status at its right, no #id, team or products; the tile at the left; the tags card at least 96px holding the chips, the add box after it; the popup chip taller than the row's; the lock and the icon; the note), *phone: the block's ⋯ then Edit Tags opens a sheet* (the status badge inside the sheet); *Features/Restock/RestockIdentityCard*: the resi the title, no resi, a long resi cut at 320px |

🔄 *(2026-12-23)* Every tagged list's popup now leads with its record's card — [every-ubah-tag-opens-with-its-records-card](context_decision.md#every-ubah-tag-opens-with-its-records-card). The paragraph below is the record of the day.

**What it narrows** (HARD RULE 11): [ubah-tag-is-in-every-tagged-lists-row-menu](context_decision.md#ubah-tag-is-in-every-tagged-lists-row-menu)
draws each list's popup as the domain's Tag box alone. The restock lists' popup now leads with the restock's identity
card; the other lists' popups are unchanged — the owner said this of the restock list, and a card for every domain is
theirs to ask.

```mermaid
flowchart TB
  R["a restock row — Tag cell, or ⋯ then Ubah Tag"] --> P["Ubah Tag — a dialog, a sheet on a phone"]
  P --> I["the identity card — tile, the resi bold and copyable, the courier under it, the status at the right"]
  P --> B["the Tag box — the chips in a card of at least 6rem, a size up, a lock or a tag icon on each"]
  B --> A["the add box — Buat tag only"]
  A --> L["the note — no system tag is made by a selling or warehouse team"]
```

## a-system-tag-is-not-made-from-a-selling-or-warehouse-team

> Owner, in chat (2026-12-15): *"tag sistem tidak boleh dibuat oleh selling dan warehouse"* — said again after the first
> pass had only written a note for a team's user, while Root or the Administrator acting inside Toko Melati or Gudang Pusat
> was still offered *Buat tag sistem "…"*.

```
in a SELLING or WAREHOUSE team — Root acting in it included:
  [ Stok Opname|                   ]
  ┌────────────────────────────────┐
  │ + Buat tag “Stok Opname”        │        ← the custom create only
  └────────────────────────────────┘        ✗ Buat tag sistem “Stok Opname”
```

| | |
| --- | --- |
| the rule | the restock tag box (the detail pages' and the list popup's — one `TagAdder`) offers *Buat tag sistem* only when `api.createSystem`: an admin (`admin`, Root / the Administrator) AND the current team is neither SELLING nor WAREHOUSE (`useRestockTags`, `current.teamType`). Every restock tag box is in one of those teams today, so nobody makes a system tag from a screen |
| what an admin keeps | putting a system tag on and taking it off, *Kelola tag* (rename, delete) — the owner's word is *dibuat*, made. The admin's hint drops its *membuat tag sistem* (`restock.tags.adminHint`) |
| the note | the popup's note now says it to everyone who may tag, Root included ([the-ubah-tag-popup-shows-the-restock](#the-ubah-tag-popup-shows-the-restock)) |
| ⚠ scope | the restock tags only — said on the restock list. The order, Kirim Paket and product tag boxes still offer Root *Buat tag sistem* inside a selling or warehouse team |
| the server | unchanged: `RestockTagSystemCreate` still answers Root / the Administrator — the screen no longer asks it |
| pinned by | *Restock / Selling Detail / Tags*: *Admin — take a system tag off, make none from a selling team* (was *make a system tag, take one off*); *Restock / List (selling) / TagEdit*: *Root — × on a system tag, makes none, the app's stay locked* |

**Conflict with a business decision** (recorded here, not in `docs/business`):
[custom-tags-are-shared-system-tags-are-the-admins-and-the-apps](../../business/inventory/restock_decision.md#custom-tags-are-shared-system-tags-are-the-admins-and-the-apps)
says a system tag is the admins' and the app's — *"only they make one"*. With this rule no screen lets an admin make one
any more: the only system tags that can come into being are the app's own (the problem tags). Where an admin makes a system
tag — a root-team screen, or nowhere — is not decided.

**What it narrows** (HARD RULE 11): [the-restock-tags-prototype-is-accepted](#the-restock-tags-prototype-is-accepted)'s
*Root / the Administrator … a second create, Buat tag sistem* no longer holds inside a selling or warehouse team; its
section keeps its words.

```mermaid
flowchart LR
  T["a new name typed in the restock tag box"] --> C["Buat tag — always offered"]
  T --> Q{"an admin, and the team is neither selling nor warehouse"}
  Q -->|"yes — no such restock screen today"| S["Buat tag sistem"]
  Q -->|"no"| N["no system create — the popup's note says so"]
```

## a-line-notes-icon-opens-a-popover

> Owner, in chat (2026-12-16), on the warehouse's restock page: *"catatan di produk klik popover, tooltipsnya tetap ada"*.

```
Beras Pandan Wangi 5kg  💬            hover → [Catatan: tambah stok untuk promo]
SKU-BERAS-5KG                         click → ┌ Catatan ───────────────────┐
                                              │ tambah stok untuk promo    │
                                              └────────────────────────────┘
```

| | |
| --- | --- |
| the icon | `LineNoteIcon` (features/restock) is now a button — the same 💬 at the product's end, muted, rose on hover and while open; its name is still *Catatan: …* |
| hover | the tooltip, as before — *Catatan: …* |
| click | a popover under it (bottom-end): **Catatan** in the label's look, then the words as typed (wrapped, selectable); Esc, a click outside or the icon again closes it. While it is open the tooltip stays shut, so the words are never drawn twice |
| how | ONE trigger for both — the popover and the tooltip share its id (`ids.trigger`), Chakra's way of putting a tooltip on a popover's trigger; the click stops at the icon, so a row's own click never also runs |
| where | both restock pages — the warehouse's Produk (LinesCard) and the selling team's (ProductsPanel) draw the same icon. A phone's block says the note in words, unchanged |
| test ids | `restock-detail-line-note-<product>` (now a button), its tooltip `-text` as before; new: `-popover`, `-popover-text` |
| pinned by | *Restock / Detail (warehouse) / Products*: *Line note — hover a tooltip, click a popover*; the selling page's *Line note* (the tooltip) unchanged |

```mermaid
flowchart LR
  I["the note icon at the product's end"] -->|"hover"| T["the tooltip — Catatan: the words"]
  I -->|"click"| P["the popover — Catatan, then the words, stays open"]
  P -->|"open"| X["the tooltip stays shut"]
  P -->|"Esc, outside, the icon again"| C["closed"]
```

## the-restock-pages-notes-sit-above-the-add-box

> Owner, in chat (2026-12-16), on the warehouse's restock page: *"catatan restok taruh di atas tambah catatannya"*.

```
Catatan
● 16 Desember 2026 09:12  👤 Budi Santoso        ← the notes first (each note: a-note-is-a-grey-card-under-its-date-and-writer)
│ ┌ Dus penyok di sudut ┐
│ └ [Gudang]            ┘
● 15 Desember 2026 13:05  👤 Ani Rahayu
  ┌ Untuk promo 10.10   ┐
  └ [Penjual]           ┘
┌──────────────────────────────────────────┐
│ Contoh: Kardus penyok di sudut, isi aman │     ← the box under them
└──────────────────────────────────────────┘
                                     0/1000
                          [+ Tambah Catatan]
```

(The order of the notes and the pager's place are [the-restock-pages-notes-read-like-a-chat](#the-restock-pages-notes-read-like-a-chat)'s, said the same day.)

| | |
| --- | --- |
| the order | the restock page's Catatan section (`RestockNotes` → `RestockNoteTimeline addBelow`): the timeline, then the add box |
| a phone | the same order: the notes, then the full-width *Tambah Catatan* that opens the sheet ([a-phone-edits-the-note-in-a-sheet](#a-phone-edits-the-note-in-a-sheet)) |
| where | both restock pages — the Catatan section is one component, *the same on the selling team's page and the receiving warehouse's* ([a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)). The list's ⋯ Catatan popup keeps the box on top — ⚠ my scope: the owner spoke of the page |
| unchanged | who may add (a monitor reads, no box), Terima's read-only notes, the words and the counts |
| test ids | `restock-note-timeline` carries `data-add-at="bottom"` on a page, `"top"` in the popup |
| pinned by | *Restock / Detail (warehouse) / Notes*: *Notes above the add box* (the list above the box, and still above it once a note is added) |

**What it narrows** (HARD RULE 11): [a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)'s
drawing — *with the box to add one over it* — holds for the list's popup only; on a restock page the box is under the
notes. Its words are the business doc's and stay as they are; the code's comments say the new order.

```mermaid
flowchart TB
  S["a restock page's Catatan"] --> L["the notes"]
  L --> B["the add box — or on a phone, Tambah Catatan"]
  Q["the list's ⋯ Catatan popup"] --> B2["the add box on top, as before"]
  B2 --> L2["the notes"]
```

## the-restock-pages-notes-read-like-a-chat

> Owner, in chat (2026-12-16), after the notes moved over the box: *"catatannya bisa ascending?"* — then, on the
> recommendation to turn each page over and leave the pages as they are: *"kerjakan"*.

```
Catatan
                                    ‹ 1 2 ›      ← the pager over the list — › goes back to older notes
● 15 Desember 2026 13:05  👤 Ani Rahayu         ← each page OLDEST first
│ ┌ Untuk promo 10.10   ┐                         (each note: a-note-is-a-grey-card-under-its-date-and-writer)
│ └ [Penjual]           ┘
● 16 Desember 2026 09:12  👤 Budi Santoso        ← the newest at the foot, right over the box
  ┌ Dus penyok di sudut ┐
  └ [Gudang]            ┘
┌──────────────────────────────────────────┐
│ Contoh: Kardus penyok di sudut, isi aman │
└──────────────────────────────────────────┘
                          [+ Tambah Catatan]
```

| | |
| --- | --- |
| the order | on a restock page each page of notes is drawn **oldest first**, the newest at the foot, right over the box it was typed in — the way a chat reads |
| the pages | still the server's, **newest first**: page 1 is the newest five (`RESTOCK_NOTES_PAGE`), page 2 the five before them. Only each page is turned over — `RestockRequestNoteListRequest` has no order to ask for, and nothing is asked of the server |
| the pager | **over** the list, so going back in time is going up; still hidden while page 1 holds them all ([a-short-section-hides-its-pager](products_decision.md#a-short-section-hides-its-pager)) |
| a note added | back to page 1, at its foot |
| where | both restock pages' Catatan section (`RestockNoteTimeline addBelow`). ✅ the list's ⋯ Catatan popup and Terima's read-only notes keep the last added on top — owner A, 2026-12-19 (revamp_dev Telegram, #478's ⚠ 1): a popup is a glance at the latest note, so only the pages read like a chat |
| test ids | `restock-note-timeline` carries `data-order="oldest-first"` on a page, `"newest-first"` in the popup and at Terima |
| pinned by | *Features/Restock/RestockNoteTimeline*: *Read · a restock page, like a chat* (12 notes: 8–12, the pager over the list, › 3–7, › 1–2, an added note at page 1's foot); both detail pages' *Notes* stories at the new order |

**Conflict with a business decision** (recorded here, not in `docs/business`):
[a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)
quotes the owner — *"sorted by last inserted"* — and draws the last added on top. On a restock page the last added is
now at the foot of its page. The popup and Terima still follow it.

**What it narrows** (HARD RULE 11): [the-restock-pages-notes-sit-above-the-add-box](#the-restock-pages-notes-sit-above-the-add-box)
(same day, not yet committed) is edited in place: its drawing no longer says *the last added on top* or puts the pager
under the list.

```mermaid
flowchart TB
  R["the server — newest first, five a page"] --> P1["page 1: notes 8–12"]
  R --> P2["page 2: notes 3–7"]
  P1 -->|"a restock page turns it over"| D1["drawn 8, 9, 10, 11, 12 — the newest at the foot"]
  P1 -->|"the popup and Terima"| D2["drawn 12, 11, 10, 9, 8 — as before"]
  D1 --> B["the add box under it"]
  G["the pager, over the list"] -->|"›"| P2
```

🔄 *(2026-12-21)* **Two changes to the order above.** On a restock page the notes read newest first until the section's toggle turns them over — the box stays under them ([a-timeline-reads-newest-first](context_decision.md#a-timeline-reads-newest-first)). The list's ⋯ Catatan popup, which kept the last note on top, now reads oldest first with the box under them ([the-list-notes-dialog-adds-under-its-notes](#the-list-notes-dialog-adds-under-its-notes)). Terima's read-only notes are unchanged.

## an-app-tag-in-kelola-tag-is-oleh-sistem

> Owner, in chat (2026-12-16): *"di Kelola tag — Dipasang aplikasi -> oleh sistem"*.

```
Kelola tag
  [🔒 Barang Hilang]      3 restok    oleh sistem      ← was "Dipasang aplikasi"
  [🔒 Barang Rusak]       1 restok    oleh sistem
  [Audit]                 2 restok    ✎ 🗑               ← any other tag: rename, delete
```

| | |
| --- | --- |
| the words | in the restock *Kelola tag* dialog, an app's tag (no rename, no delete) says **oleh sistem** (en *by the system*) where it said *Dipasang aplikasi* — its own key, `restock.tags.manage.bySystem`, lowercase as the owner wrote it |
| unchanged | the tag picker's note on an app's tag keeps *Dipasang aplikasi* (`restock.tags.byApp`) — ⚠ my scope: the owner named Kelola tag. The product tags' *Kelola tag produk* keeps it too |
| pinned by | *Restock / Selling Detail / Tags*: the app's tags in Kelola tag read *by the system* |

```mermaid
flowchart LR
  A["an app's tag"] --> K["Kelola tag — oleh sistem"]
  A --> P["the tag picker — Dipasang aplikasi, as before"]
```

## every-cell-but-aksi-and-tag-opens-the-restock

> Owner, in chat (2026-12-16), on the warehouse restock list: *"harusnya yang tidak bisa buka detail cuma di aksi dan di
> tags (jika ada modalnya), ini tadi kucoba banyak yang tidak bisa, misal di produk dan pengiriman"*.

```
#501  Toko Melati  2 produk · 17 pcs  JNE           Dalam Perj.  [Prioritas]  …  [Tandai Tiba] ⋯
                   BRS-5KG +1 lainnya JNE0123456789 ⧉
└────────── a click opens the restock — Produk and Pengiriman too ──────────┘ └─ Tag ─┘   └─ Aksi ─┘
                   +1 lainnya → the product list   ⧉ → copies               (as in a-cell-with-a-modal-…)
```

| | |
| --- | --- |
| the rule | on the warehouse restock list a click anywhere in a row opens the restock, **except** the Aksi cell while it holds an act and the Tag cell while it opens *Ubah Tag* ([a-cell-with-a-modal-opens-it-not-the-record](#a-cell-with-a-modal-opens-it-not-the-record)) |
| what was wrong | the Produk and Pengiriman cells stopped every click in them (`stopPropagation` on the cell), so a click beside the products' line or the courier opened nothing |
| their own controls | keep their click: *+n lainnya* opens the product list (`ProductLinesDialog`), the resi's ⧉ copies (`CopyText`) — each stops the row's click itself, so the cell need not |
| the parcels | the reshipping parcels drawn in the same table (`WarehouseInboundRows`): their Pengiriman opens the parcel too |
| a phone | the same — the block's courier and products open the restock; the resi's copy and *+n lainnya* keep theirs |
| the light | the row lights up under the pointer ([a-row-that-opens-its-record-lights-up](context_decision.md#a-row-that-opens-its-record-lights-up)) |
| test ids | new: `restock-items-cell-<id>`, `restock-shipment-cell-<id>` |
| pinned by | *Restock / List / Actions*: *Produk and Pengiriman open the restock* (the resi copies and stays, *+1 lainnya* opens the list and stays, the Pengiriman cell opens 501), *Produk opens the restock*, *Phone · the courier opens the restock* |

```mermaid
flowchart LR
  C["a click in a row"] --> W{"where"}
  W -->|"the resi's ⧉"| K["copies"]
  W -->|"+n lainnya"| D["the product list"]
  W -->|"Tag, may tag"| T["Ubah Tag"]
  W -->|"Aksi, an act in it"| N["nothing"]
  W -->|"anywhere else — Produk and Pengiriman included"| R["the restock opens"]
```

## the-accept-cod-is-its-info-and-a-button

> Owner, in chat (2026-12-16), on Terima: *"ongkir taruh di atas restock #id oleh dan dari"*, *"orang -> oleh"*, *"ongkir
> cod bukan ubah dan ada atau tidak ada, tapi info ongkirnya, lalu button ubah/tambah(jika belum ada), modal isinya cuma
> form saja"*.

```
the info column                                   Ubah's dialog — the form alone
┌ Ongkir COD                     ✎ Ubah ┐         ┌ Ubah Ongkir COD                          × ┐
│ Rp 15.000 …                           │         │ Jumlah *              [ Rp 15.000 ]        │
└───────────────────────────────────────┘         │ Untuk apa (opsional)  [ Biaya COD      ]   │
┌ Restok #502 ──────────────────────────┐         │ Foto nota (opsional)  [📷]                 │
│ Tim   ▪ Toko Melati                   │         │ [🗑 Hapus Ongkir]         [Batal] [Simpan] │
│ Oleh  ● Ani Rahayu                    │         └────────────────────────────────────────────┘
└───────────────────────────────────────┘          with none: + Tambah → Tambah Ongkir COD, no Hapus
┌ Paket … ┐
```

| | |
| --- | --- |
| the place | the charge's card is the first in the info column, above the restock's card and the parcel's, on every width |
| Oleh | the person who raised the restock is labelled *Oleh* (en *By*), not *Orang*. ⚠ *Tim* is kept — I read "dari" as where the team row is, not as its new label |
| the card | says what was paid, as text — no Ada / Tidak ada pills on the page. One button at its far edge: **Ubah** with a charge, **Tambah** with none |
| the dialog | the form alone — Jumlah (required), Untuk apa and Foto nota (optional), `CourierChargeFields` — titled *Tambah Ongkir COD* / *Ubah Ongkir COD* ([a-button-says-its-dialogs-title](context_decision.md#a-button-says-its-dialogs-title)). It edits a copy: **Simpan**, once there is an amount, writes it to the page; **Batal** and × leave the page's as it was; a click outside does not close it. A charge noted at Tiba opens in it ([terima-starts-from-the-charge-noted-at-tiba](#terima-starts-from-the-charge-noted-at-tiba)) |
| ⚠ Hapus Ongkir | my addition, in Ubah's dialog only: it leaves no charge on the page. With no pills it is the only way to say "none" once a charge is set. No confirm — nothing is sent before Terima, which confirms |
| what Terima waits for | the box alone — a charge can no longer be half-filled on the page, so the ready line never names it |
| a slip picked, then Batal | not kept — Terima sends no slip |
| test ids | new `accept-courier-add`, `-dialog`, `-save`, `-cancel`, `-remove`; gone `accept-courier-asked-*`, `accept-courier-done` |
| pinned by | *Accept / Charge*: *Above the restock's card*, *Dialog — the form alone*, *Dialog — Batal keeps the charge*, *Dialog — Hapus Ongkir leaves none*, and the charge stories before them, now through the dialog; *Accept / Accept*: *Nothing left unkept* (a slip picked, then Batal — not sent) |

```mermaid
flowchart LR
  P["the card"] -->|"no charge"| A["Tambah"]
  P -->|"a charge"| U["Ubah"]
  A --> D["the dialog — the form alone"]
  U --> D
  D -->|"Simpan, an amount typed"| W["the page's charge, said on the card"]
  D -->|"Batal or ×"| K["the page's as it was"]
  D -->|"Hapus Ongkir, Ubah only"| N["no charge"]
  W --> T["Terima sends it"]
```

What it replaces: the pills and the form that Ubah unfolded, with its Selesai, of
[the-cod-paid-is-said-in-its-own-section](#the-cod-paid-is-said-in-its-own-section); the pills at Terima of
[the-charge-is-asked-for-before-it-is-filled](#the-charge-is-asked-for-before-it-is-filled) — Tandai Tiba keeps its own;
the charge's card under the parcel; *Orang*.

## the-accept-cod-reads-as-the-owners-mock

> Owner, in chat (2026-12-16), with a mock of the card: *"ganti mirip seperti ini"*, *"diganti oleh tim -> akan ditagih ke
> tim"*; then *"Bayar di Tempat (COD), iconnya normal saja, tanpa bg dan warna"*, *"catatannya kasih icon dan hidden kalau
> tidak ada"*, *"akan di tagih ke tim taruh di bawah catatan"*, *"Total pembayaran kepada kurir -> tidak perlu"*, *"Tidak
> ada ongkir COD yang dibayar gudang -> ukuran teksnya seperti info di bawahnya"*; then *"Bayar di Tempat (COD) -> Ongkir
> COD"*, *"yang di gambar 1 itu kasih card bg abu-abu"*, *"Akan ditagih ke ada iconnya"*; then *"Dibayar di gudang di
> ongkir cod accept restock hapus saja"*.

```
THE MOCK                                  NOW
┌────────────────────────────────────┐    ┌────────────────────────────────────┐
│ [🚚] Bayar di tempat (COD)     Ubah │    │ 🚚 Ongkir COD ⚠3            ✎ Ubah │
│ ────────────────────────────────── │    │ ────────────────────────────────── │
│ Total pembayaran kepada kurir      │    │ ░ Rp 15.000                      ░ │   ← a grey ground, no border
│ Rp 1.233                           │    │ ░ 🗒 Biaya COD           if any  ░ │
│ ▣ Dibayar di gudang                │    │ ░ 🧾 Akan ditagih ke Toko Melati ░ │
│ Diganti oleh Dev Selling           │    └────────────────────────────────────┘
└────────────────────────────────────┘     none:  🚚 Ongkir COD               + Tambah
                                                  ───────────────────────────────────
                                                  Tidak ada ongkir COD yang dibayar gudang.   ← 12px
```

| | |
| --- | --- |
| the head | the truck drawn as the cards under it draw their icon — 16px, muted, no square and no colour of its own (the mock's tinted square, built first, was turned down) — then *Ongkir COD* bold, the ⚠ mark, and at the far edge Ubah / Tambah as a link in the primary tone, keeping its icon ([an-action-button-carries-its-icon](context_decision.md#an-action-button-carries-its-icon)); a rule under it |
| the title | *Ongkir COD* (en *COD Charge*), on this card only (`restock.accept.courier.cardTitle`) — *Bayar di Tempat (COD)* came first and was turned down; Tandai Tiba's form keeps *Ongkir COD dari kurir* |
| a charge | on a **grey ground** (`bg.muted`, no border — not a card inside the card): the figure, 20px bold, with no label over it (the mock's *Total pembayaran kepada kurir* dropped); the note on a line of its own with a note icon, and no line when there is none; *Akan ditagih ke {team}* with a bill's icon, under it (was *diganti oleh*). *Dibayar di gudang*, the mock's green line, was built and then dropped |
| none | *Tidak ada ongkir COD yang dibayar gudang.* at 12px, muted, with no ground (was 14px). ⚠ My reading of "seperti info di bawahnya": the size of the labels in the cards under it (*Tim*, *Oleh*, *Nomor resi*) and of this card's own small lines |
| test ids | new `accept-courier-head`, `-icon`, `-paid-note`, `-billed`; gone `accept-courier-paid-line` |
| pinned by | *Accept / Charge*: *COD as the mock* (the head's order, the icon matching the Restok card's, the rule, Ubah's tone; the figure first, then the note, then the team; no label, no *Paid at the warehouse*; the grey ground holding the three, no border), *Ongkir it paid* (none at 12px, the Restok card's label size), *Charge needs no note* (no note line), *Opens with Tiba's charge* |

```mermaid
flowchart TB
  H["truck icon, Ongkir COD, Ubah or Tambah"] --> C{"a charge?"}
  C -->|"no"| N["Tidak ada ongkir COD yang dibayar gudang. at 12px"]
  C -->|"yes"| G["a grey ground"]
  G --> F["Rp 15.000"]
  F --> Q{"a note?"}
  Q -->|"yes"| O["the note, with its icon"]
  Q -->|"no"| B["Akan ditagih ke the selling team, with its icon"]
  O --> B
```

## the-accept-info-cards-are-titled-as-the-order-details

> Owner, in chat (2026-12-16): *"info restok dan paket kasih icon di judulnya dan judulnya seperti di detail order, bold"*.

```
BEFORE  ┌ Restok  #502          ┐   ┌ Paket   ← 12px, grey     ┐
        │ Tim     ▪ Toko Melati │   │ Nomor resi · Kurir · …   │
        │ Orang   ● Ani Rahayu  │
NOW     ┌ 📋 Restok #502        ┐   ┌ 📦 Paket                 ┐   ← the icon, then the title: 15px, bold
        │ Tim     ▪ Toko Melati │   │ Nomor resi · Kurir · …   │
        │ Oleh    ● Ani Rahayu  │
```

| | |
| --- | --- |
| the cards | drawn by the shared `Section` (`components/chrome/DetailSection.tsx`), as the order detail's sections are: a 16px muted icon, then the title as a section heading, 15px bold |
| Restok | titled *Restok #502* — the number moves up from a row of its own; the menu's icon for restocks (`ClipboardList`) |
| Paket | *Paket* with the parcel's icon (`Package`) — it was a small grey label |
| `Section` | its `title` takes a node as well as words, so the number keeps its own test id (`accept-restock-id`) |
| pinned by | *Accept*: *Default* (each card's icon left of its heading, the heading 15px bold — *Restock #502*, *Parcel*) |

## the-cod-form-is-drawn-after-the-mock

> Owner, in chat (2026-12-16), with a mock of Tandai Tiba's dialog: *"untuk ongkir cod formnya buat seperti gambar 2, secara
> desain sesuaikan saja, cuma dimiripkan tidak perlu diganti semua dan teksnya"*, then *"jumlah di form tidak rata kanan"*.

```
BEFORE                                              NOW
Jumlah *        Untuk apa (opsional)                Jumlah *
[Rp 15.000 ]    [ biaya COD …        ] 9/200        [ Rp 15.000                                      ]
Foto nota (opsional)  [📷 Tambah Foto]              Untuk apa (opsional)
                                                    [ biaya COD …                                    ]
                                                                                                 9/200
                                                    Foto nota (opsional)
                                                    [ 📷 Tambah Foto                                  ]   ← the whole box the button
```

| | |
| --- | --- |
| the rows | one field a row, each as wide as the form — the amount and the note were side by side on a wide screen |
| the amount | as it was, its figure at the left after the *Rp* — right-aligned as the mock was built first and turned down (*"jumlah di form tidak rata kanan"*) |
| the note | unchanged — a textarea, its count under it at the right |
| the slip | a box across the form, the whole box the button — the camera and *Tambah Foto* while empty; once picked, the box frames the photo, its name, ✕ and *Ganti* (`PhotoPick`'s new `box`). The broken units' photo keeps the small button |
| the words | ours, unchanged — the mock's own (*Nominal Ongkir COD*, *Keterangan*, *Unggah foto nota*, *JPG atau PNG · …*) were not taken: *"tidak perlu diganti … teksnya"* |
| where | everywhere the fields are drawn (`CourierChargeFields`): Terima's dialog, Tandai Tiba's Ada, and the inbound parcel's Tiba and Terima, which keep their *Tidak ada / Ada* pills |
| pinned by | *Features/Restock/WarehouseRestockActions*: *Tandai Tiba — the COD choice, two cards* (the three fields stacked, each the form's width, the figure not at the right, the slip a box with the camera and its words) |

```mermaid
flowchart TB
  A["Jumlah, required, the figure left after Rp"] --> N["Untuk apa, optional, its count under it"]
  N --> P["Foto nota, optional, a box across the form"]
  P -->|"empty"| E["the camera and Tambah Foto, the whole box a button"]
  P -->|"picked"| K["the photo, its name, the remove and Ganti, framed"]
```

🔄 2026-12-24 — as understood: the slip takes the drop box the other uploads take, its words *Upload nota* over *Unggah foto
nota dari kurir* ([an-upload-the-owner-names-is-a-drop-box](context_decision.md#an-upload-the-owner-names-is-a-drop-box)). Another
photo dropped or picked replaces it — no *Ganti*. The control is `features/restock/PhotoDrop`; `PhotoPick` keeps the broken units'
photo and a problem note's.

## the-tandai-tiba-cod-choice-is-two-cards

> Owner, in chat (2026-12-16), with a mock of the dialog: *"untuk ongkir cod formnya buat seperti gambar 2"*, *"yang di
> terima kiriman tidak perlu metode ongkir, metoder ongkir cuma di tandai tiba dan tidak perlu label metode ongkir"*.

```
Tandai Tiba Restok #501
┌ ▣                    ✓ ┐  ┌ 🚚                     ┐   ← the picked one tinted, its ✓ at the top-right
│ Tanpa Ongkir COD       │  │ Ada Ongkir COD         │
└────────────────────────┘  └────────────────────────┘
(no "Metode Ongkir" over them)
```

| | |
| --- | --- |
| the choice | two cards side by side, each its icon over its label — *Tanpa Ongkir COD* a wallet, *Ada Ongkir COD* a truck; the picked one tinted in the main tone with a ✓ at its top-right. Chakra's `RadioCard`, so it stays one radio group to a keyboard and a screen reader |
| no label | nothing over the cards — the mock's *Metode Ongkir* was not taken (*"tidak perlu label metode ongkir"*) |
| no description | the mock's lines under each label (*Tidak ada tagihan COD*, *Ditagihkan ke penjual*) were not taken — ⚠ my reading of *"tidak perlu diganti … teksnya"*; Ada's *Ongkir COD akan ditagih ke tim penjual.* still sits over its form |
| only at Tandai Tiba | Terima Kiriman's dialog has no choice — the form alone ([the-accept-cod-is-its-info-and-a-button](#the-accept-cod-is-its-info-and-a-button)); the inbound parcel's Tiba and Terima keep their pills |
| against | [a-dialog-choice-is-a-radio-pill](financial_accounts_decision.md#a-dialog-choice-is-a-radio-pill) — the owner's exception for this dialog, recorded there |
| test ids | unchanged — `sign-courier-asked`, `-asked-none`, `-asked-yes`; new `sign-courier-asked-none-check`, `-asked-yes-check` |
| pinned by | *Features/Restock/WarehouseRestockActions*: *Tandai Tiba — the COD choice, two cards* (first in the body, side by side and one height, the icon over the label, the ✓ and the tint moving with the pick) |

```mermaid
flowchart LR
  T["Tandai Tiba"] --> C{"the two cards"}
  C -->|"Tanpa, the default"| N["the restock's card, its status and the warning"]
  C -->|"Ada"| A["billed to the selling team, then the form"]
  K["Terima Kiriman"] --> F["the form alone, no choice"]
```

## the-tandai-tiba-restock-info-is-drawn-as-the-picture

> Owner, in chat (2026-12-16), with a picture of the restock's info in Tandai Tiba: *"infonya restok di tandai tiba buat
> seperti di gambar"*.

```
BEFORE                                                NOW
╭ Dari        [TM] Toko Melati           ╮            ╭ Dari                       Toko Melati ╮   ← a grey ground, no
│ Kurir       [▣ JNE]                    │            │ Kurir                        [▣] JNE   │     border; each value
│ Resi        JNE0123456789 ⧉            │            │ Resi               JNE0123456789 ⧉    │     at the right, bold
│ Produk      3 produk · 64 pcs          │            │ Produk           3 produk · 64 pcs    │
│ ───────────────────────────────────── │            ╰────────────────────────────────────────╯
│ Pengiriman ini akan diubah menjadi [Tiba]│          Status setelah dikonfirmasi
╰────────────────────────────────────────╯            [Tiba] Pengiriman akan ditandai tiba.
Pastikan bahwa restok sudah sesuai. Jika …            ╭ ⚠ Periksa stok terlebih dahulu                    ╮
                                                      │   Pastikan jumlah stok sudah sesuai. Kesalahan …  │
                                                      ╰──────────────────────────────────────────────────╯
```

| | |
| --- | --- |
| the card | a grey ground with no border; each fact's label at the left, muted, its value at the right — the team by name alone, bold, no picture; the courier's logo then its name; the resi bold and copyable, no longer monospace; the products bold. `RestockInfoCard` — drawn by Tandai Tiba alone — loses its `children` foot |
| the status | under the card: *Status setelah dikonfirmasi*, bold, then the *Tiba* badge and *Pengiriman akan ditandai tiba.* — it replaces *Pengiriman ini akan diubah menjadi [Tiba]* at the card's foot |
| the warning | then a warning box (Chakra's `Alert`, the warning's icon in its tone, on a grey ground): *Periksa stok terlebih dahulu* — *Pastikan jumlah stok sudah sesuai. Kesalahan masih dapat diperbaiki oleh tim penjual setelah status berubah.* — it replaces the sentence under the card |
| the words | the picture's — ⚠ my reading: "seperti di gambar" takes its words with its layout, where the COD form kept ours (en: *Status after confirming*, *The shipment will be marked as arrived.*, *Check the stock first*, *Make sure the stock count is right. A mistake can still be corrected by the selling team after the status changes.*) |
| test ids | `sign-becomes` is now the status block, `sign-becomes-line` its sentence; `sign-check-first` the warning box |
| pinned by | *Features/Restock/WarehouseRestockActions*: *Tandai Tiba — the COD asked first* (the card's ground and no border, the team and the products bold at its right edge, no picture by the team; the status under the card, the warning under it, their words), *Tandai Tiba — no resi, this shipment* |

```mermaid
flowchart TB
  K["the restock's card, a grey ground — Dari, Kurir, Resi, Produk, each value at the right"] --> S["Status setelah dikonfirmasi — the Tiba badge, Pengiriman akan ditandai tiba."]
  S --> W["the warning — Periksa stok terlebih dahulu, then the sentence"]
```

## a-note-is-a-grey-card-under-its-date-and-writer

> Owner, in chat (2026-12-16), with the picture of [a-timeline-step-is-headed-by-its-date-and-person](context_decision.md#a-timeline-step-is-headed-by-its-date-and-person): *"untuk yang catatan ada
> card dengan background abu-abu untuk isi catatannya, di bawah catatannya baru ada keterangan catatan dari
> warehouse/selling"* — then, on the words I drew there (*Catatan dari gudang*): *"yang dicatatan icon dari penjual atau
> gudang bukan teks gitu masih badge seperti sebelumnya dan masuk di dalam card abu-abu catatan"*.

```
WIDE (a restock page)                              NARROW (the ⋯ Catatan popup, Terima, a phone)
● 16 Desember 2026 09:12  👤 Budi Santoso          ● 16 Des 09:12                 👤 Budi Santoso
│ ┌────────────────────────────────────┐           │ ┌──────────────────────────────────┐
│ │ Dus penyok di sudut, isi aman      │           │ │ Dus penyok di sudut, isi aman    │
│ │ [Gudang]                           │           │ │ [Gudang]                         │
│ └────────────────────────────────────┘           │ └──────────────────────────────────┘
```

| | |
| --- | --- |
| the head | the note's date and writer — [a-timeline-step-is-headed-by-its-date-and-person](context_decision.md#a-timeline-step-is-headed-by-its-date-and-person) (*penulis tidak tercatat* for a note kept before writers were, the *by Root team* badge on an override) |
| the card | grey (`bg.muted`), rounded, the words as typed — a line break stays one |
| the team | its badge as before — *Penjual* / *Gudang* (`TeamTypeBadge`) — **inside the card, under the words**. It sat before the writer's name |
| where | every `RestockNoteTimeline`: both restock pages' Catatan, the list's ⋯ Catatan popup, Terima |
| test ids | `restock-note-item-<id>-head` and `-card` are new; `-at`, `-by`, `-text` and `-side` are kept — `-side` holds the badge, inside `-card` |
| pinned by | *Features/Restock/RestockNoteTimeline*: *Read · a note is a grey card* (the head over the card, the card `bg.muted`, the words then the badge inside it), *Read · narrow, the short date*; the detail pages' *Notes* stories, unchanged |

**What it narrows** (HARD RULE 11): [a-restocks-notes-are-a-timeline-added-to-never-edited](../../business/inventory/restock_decision.md#a-restocks-notes-are-a-timeline-added-to-never-edited)'s
⚠ my spec there — *each under its team's badge (Penjual / Gudang) with its writer and time* — the same badge still says
the side, but it now follows the words inside the card, and the time and writer head the note. Its words are the business
doc's and stay as they are.

```mermaid
flowchart TB
  N["a restock note"] --> H["the head — date, then writer"]
  H --> C["a grey card"]
  C --> W["the words as typed"]
  W --> B["the team's badge — Penjual or Gudang"]
```

## a-box-cards-figure-is-coloured-when-there-is-one

> Owner, in chat (2026-12-16): *"warna value statistic rusak merah, baik hijau, kurang kuning, di accept maupun detail"*,
> then *"jika isinya ada saja"*.

```
┌ Produk ─────────┐ ┌ Datang ─────────┐ ┌ Baik ───────┐ ┌ Rusak ──┐ ┌ Kurang ─┐
│ 2               │ │ 29 pcs          │ │ 27 pcs      │ │ 2 pcs   │ │ 1 pc    │
│ 30 pcs dipesan  │ │ dari 30 dipesan │ │ masuk stok  │ │         │ │         │
└─────────────────┘ └─────────────────┘ └─────────────┘ └─────────┘ └─────────┘
  the lead (pale)     plain               green           red         amber        ← the figure alone; the card stays grey

Rusak 0 pcs → plain          not counted ("—") → plain
```

| | |
| --- | --- |
| the tones | **Baik** `success` (green), **Rusak** `error` (red), **Kurang** `warning` (amber — the app's yellow) — written as their role, never a hue |
| what turns | the **figure alone** (`SummaryCard`'s new `valueTone`) — the card keeps its grey ground, its label, its line and its icon. `tone` colours a whole card; that was not asked |
| when | only when there is some: **counted and above 0**. A 0 and the "—" of a box not counted stay plain |
| Produk, Datang | unchanged — Produk the pale lead card, Datang plain |
| where | `BoxStatCards` — Terima Kiriman, both restock pages' Produk (`BoxStats`), and, by [the-return-summary-is-the-restocks-five-cards](returns_decision.md#the-return-summary-is-the-restocks-five-cards)'s *"sama pewarnaan pcs nya"*, Terima Retur and the order page's Retur section — ⚠ my reading: the owner asked on the restock's two screens, and the returns' cards were decided to colour as the restock's |
| test ids | the figure's `<prefix>-stat-<id>-value` carries `data-tone` when toned |
| pinned by | `boxFiguresSayTheirTone` (`features/inventory/boxStatStory.ts`): *Restock / Detail (warehouse) / Products*: *Statistics* (all three) and *Statistics · not counted* (none); Terima's `Default` (none) and *Accept › Confirm says the count* (Baik and Kurang, Rusak 0 plain); Terima Retur's `Default` (Baik) and *Count › Short and broken* (all three) |

**What it narrows** (HARD RULE 11): [the-return-summary-is-the-restocks-five-cards](returns_decision.md#the-return-summary-is-the-restocks-five-cards)'s
*every pcs figure plain* — the three outcomes' figures now carry their tone when above 0 (🔄 there).

```mermaid
flowchart LR
  F["a box card's figure"] --> Q{"counted and above 0?"}
  Q -->|"no"| P["plain"]
  Q -->|"Baik"| G["green — success"]
  Q -->|"Rusak"| R["red — error"]
  Q -->|"Kurang"| A["amber — warning"]
```

## a-terima-line-is-drawn-after-the-owners-picture

> Owner, in chat (2026-12-16), with a picture of *Jumlah ditempatkan* over a box with *− 0 +* in its middle: *"sekarang di
> terima kiriman / di dalam paket di atas hilangkan, di sebelum n dari n pcs kasih diterima / di detail baik, rusak,
> kurang, semua nilainya circle bg lebih pudar dari warna teksnya … tanggal kadaluarsa ada di bawah detail … catatan rusak
> dan hilang jadi semacam info saja di section yang tiba seperti ongkir cod … form diterima / rusak jadi seperti digambar,
> hilang juga ada formnya … ada warning lebih n dari pesanan … tambah penempatan buttonnya full, pernah ditaruh di sini
> buat jadi card yang bgnya lebih gelap"*; then, on what was built: *"+- di form terlalu jauh"*, *"warna pernah di taruh
> di sini kurang bagus"*, *"input dan button di penempatan … ukurannya md saja"*, *"pisahkan catatan dengan paket"*,
> *"edit rusak dan kurang ada hapus juga seperti ongkir cod"*, *"Pernah ditaruh di sini terlalu mencolok"*, *"-+ …
> masih terlalu jauh dari angkanya"*.

```
←  Terima Kiriman  [Tiba]                          Diterima [10 dari 17 pcs]

Kopi Arabika 250g              │ ☑ Yang tiba                          │ ▦ Taruh ke penempatan
Dipesan [12 pcs]               │ Diterima *              ✓✓ Semua Tiba │ ░ ⟲ Pernah ditaruh di sini ░
──────────────────────────     │ [               − 10 +             ] │ ░ [A-01-1 (4)] [B-02-1 (2)] ░
Baik                     (9)   │ Rusak              Kurang             │ [rack ▾          ] [− 9 +] 🗑
Rusak                    (1)   │ [    − 1 +    ]    [    − 2 +    ]    │ [ + Pisah ke Penempatan Lain   ]
                  [−Rp 25.000] │ ▌⊠ Rusak [1 pcs]            ✎ Ubah   │
Kurang                   (2)   │ ▌🗒 Karung sobek                       │
                  [−Rp 50.000] │ ▌⊟ Kurang [2 pcs]         + Tambah   │
──────────────────────────     │ ▌Belum ada catatan.                   │
Tanggal kedaluwarsa (opsional) │                                      │
[📅 29 Nov 2026              ] │                                      │
[20 hari lagi]                 │                                      │
```

| the part | the decision |
| --- | --- |
| the header | [the-header-count-reads-diterima](#the-header-count-reads-diterima) |
| what the line came to | [the-line-outcomes-are-pills-and-the-loss-a-grey-badge](#the-line-outcomes-are-pills-and-the-loss-a-grey-badge) |
| the expiry | [the-terima-expiry-sits-under-the-detail](#the-terima-expiry-sits-under-the-detail) |
| the counts | [a-count-at-the-door-is-a-box-across-the-form](#a-count-at-the-door-is-a-box-across-the-form), [received-and-missing-set-each-other](#received-and-missing-set-each-other), [the-over-count-warns-as-tandai-tiba-does](#the-over-count-warns-as-tandai-tiba-does) |
| the problems' notes | [the-problem-notes-are-info-that-opens-a-dialog](#the-problem-notes-are-info-that-opens-a-dialog), [a-problem-note-is-removed-from-its-dialog](#a-problem-note-is-removed-from-its-dialog) |
| the put-away | [placed-before-is-a-bordered-card](#placed-before-is-a-bordered-card), [the-terima-put-away-row-is-md](#the-terima-put-away-row-is-md) |
| the info column | [the-accept-notes-are-a-card-of-their-own](#the-accept-notes-are-a-card-of-their-own), [an-info-blocks-action-lights-up](#an-info-blocks-action-lights-up) |

## the-header-count-reads-diterima

> Owner, in chat (2026-12-16): *"di dalam paket di atas hilangkan, di sebelum n dari n pcs kasih diterima"*.

```
BEFORE   [0 dari 17 pcs] di dalam paket          NOW   Diterima [0 dari 17 pcs]
```

| | |
| --- | --- |
| the words | *Diterima* before the pcs mark; *di dalam paket* is gone. The mark keeps its tone ([the-box-count-says-its-state-in-colour](#the-box-count-says-its-state-in-colour)) and stays the only thing highlighted |
| pinned by | `Default` (the count reads *Received 0 of 17 pcs*, no *in the box*) |

What it replaces: [the-pcs-alone-is-highlighted](#the-pcs-alone-is-highlighted)'s *[0 dari 17 pcs] di dalam paket* (🔄 there).

## the-line-outcomes-are-pills-and-the-loss-a-grey-badge

> Owner, in chat (2026-12-16): *"di detail baik, rusak, kurang, semua nilainya circle bg lebih pudar dari warna teksnya,
> baik tidak perlu masuk stok, senilai rp... kasih jadi badge abu-abu di bawah nilainya, tidak perlu teks cuma -Rp.. ada
> tooltips kerugian atas rusak/kurang senilai rp..."*.

```
Baik                     (11)     ← a pill: success ink on its paler ground
Rusak                     (1)     ← error
                [−Rp 34.215,69]   ← a grey badge; hovered: "Kerugian atas rusak senilai Rp 34.215,69"
Kurang                    (0)     ← grey at 0, and "—" not counted
```

| | |
| --- | --- |
| the label | *Baik* — no *— masuk stok*. Each label keeps its tone above 0 (⚠ my reading: the owner spoke of the values) |
| the figure | a round subtle `Badge` — its tone once above 0 (Baik success, Rusak error, Kurang warning), grey at 0 or *—* |
| the loss | a grey badge under the problem's pill: *−Rp…* and nothing else; the words — *Kerugian atas rusak senilai Rp…* / *Kerugian atas kurang senilai Rp…* — in its tooltip (`IconHint`), shown only for a problem above 0 |
| test ids | unchanged — the pill carries `data-tone`; the badge `accept-broken-value-<pid>` / `accept-missing-value-<pid>`, its tooltip `…-hint` |
| pinned by | *Count*: `Outcomes · pills and loss`, `Worth, at the landed price`, `Missing, worked out` |

What it replaces: [the-line-reads-ordered-then-what-it-came-to](#the-line-reads-ordered-then-what-it-came-to)'s *Baik — masuk stok* and *senilai …* rows (🔄 there).

## the-terima-expiry-sits-under-the-detail

> Owner, in chat (2026-12-16): *"tanggal kadaluarsa ada di bawah detail dan selectnya penuh, teks hari ini/lewat/n hari
> lagi jadikan badge di bawahnya, defaulnya badge tanpa kadaluarsa"*.

```
Kurang                         (2)
─────────────────────────────────
Tanggal kedaluwarsa (opsional)
[📅 29 Nov 2026               × ]    ← across the column
[20 hari lagi]                       ← its band's badge: amber ≤ 30 days, red once past
Tanggal di kotak berbeda-beda? Pilih yang paling awal.

no date picked  →  [Tanpa kedaluwarsa]   ← a grey badge
```

| | |
| --- | --- |
| where | the product's column, under what the line came to, a rule above it. It was in *Yang tiba* under the counts |
| the picker | across the column |
| how long is left | a badge under the picker (`ExpiryLeft asBadge`); with no date, a grey *Tanpa kedaluwarsa* (`accept-expiry-<pid>-none`) |
| unchanged | optional, one date per line, the hint, × to clear, a past date allowed, what is sent |
| pinned by | *Expiry*: `No date · accepts as today` (the grey badge; after the outcome, before the counts), `Phone` (the badge under the picker, the picker the field's width) |

What it replaces: [the-expiry-prototypes-are-accepted](batches_decision.md#the-expiry-prototypes-are-accepted)'s place in *Yang tiba* and its reading beside the picker (🔄 there).

## a-count-at-the-door-is-a-box-across-the-form

> Owner, in chat (2026-12-16), with a picture: *"form diterima / rusak jadi seperti digambar, hilang juga ada formnya …
> ukuran formnya buat memenuhi section misal diterima full dinananya ada semua tiba, rusak dan hilang full
> bersebelahan"*; then *"+- di form terlalu jauh"*, *"-+ diterima,rusak,kurang masih terlalu jauh dari angkanya"*, and *"-+ input
> diterima dan rusak kurang kalau bisa secara ukuran md saja dan isinya -+ itu cuma gap sedikit dari nilainya"*; then
> *"input -+ gapnya tambah sedikit, di penempatan -+ juga sama seperti itu, entah kenapa icon - dan + nya kelihatan
> kebesaran, ukuran idealnya seperti yang di penempatan"* and *"- + juga ada hover effect bg lingkaran"*.

```
Diterima *                           ✓✓ Semua Tiba
┌───────────────────────────────────────────────┐
│                   −  12  +                    │   one 40px box, the section's width
└───────────────────────────────────────────────┘
Rusak                       Kurang
┌─────────────────────┐     ┌─────────────────────┐
│        − 1 +        │     │        − 0 +        │
└─────────────────────┘     └─────────────────────┘
```

| | |
| --- | --- |
| the box | `QuantityInput`'s new `fill`: ONE box the field's width — kept so over a box sized to *n* (owner's pick, 2026-12-16: *"Tetap selebar section"*); its edge reacts as a field does (`border.fieldHover`, `brand.focusRing`), red when invalid, muted when off |
| − n + | the − and + are ghost buttons drawn as **36px circles** inside the 40px box (*"ukuran md saja"*; *"- + juga ada hover effect bg lingkaran"* — the hover is a circle), their glyph the put-away row's **14px** (*"icon - dan + nya kelihatan kebesaran, ukuran idealnya seperti yang di penempatan"*), **4px off the figure** (*"cuma gap sedikit dari nilainya"*, *"gapnya tambah sedikit"*) — the figure's box exactly its digits wide, so the three grow with *n*. The figure 16px bold |
| on a phone | 🔄 2026-12-19: the − and + sit at the box's two ends, the figure in the middle ([the-steppers-sit-at-the-ends-on-a-phone](context_decision.md#the-steppers-sit-at-the-ends-on-a-phone)) |
| in a row | `boxed` — the same box as wide as what it holds, for a quantity beside other controls: the put-away row's (*"di penempatan -+ juga sama seperti itu"*, [the-terima-put-away-row-is-md](#the-terima-put-away-row-is-md)) |
| ⚠ the cause | Chakra's NumberInput gives its triggers `flex: 1` — made for its stacked chevrons — so the ghost buttons were each stretched across half the box, their glyphs in the middle of that. Tightening the gap could not help; `flex="none"` does |
| Diterima | the section's width; *Semua Tiba* on its label's line (⚠ my placement — the picture had no button) |
| Rusak, Kurang | side by side under it, half each. Kurang is new — [received-and-missing-set-each-other](#received-and-missing-set-each-other) |
| test ids | unchanged (`accept-received-<pid>`, `accept-broken-<pid>`, their `-minus` / `-plus`); Kurang `accept-missing-input-<pid>` |
| pinned by | *Components/Inputs/QuantityInput*: `Across the form (fill)` (the 4px gap, the 36px circles, the 14px glyph), `Boxed (in a row)`; *Count*: `Counts across the form` |

## received-and-missing-set-each-other

> Owner, in chat (2026-12-16): *"hilang juga ada formnya, diterima dan hilang saling mengurangi atau menambah satu sama
> lain"*.

```mermaid
flowchart LR
  D["Diterima typed"] --> K["Kurang shows ordered − Diterima (0 when over)"]
  K2["Kurang typed"] --> D2["Diterima becomes ordered − Kurang"]
  K3["Kurang cleared"] --> B["Diterima and Rusak cleared — not counted"]
  D2 --> Z{"Diterima 0?"}
  Z -->|"yes"| R["Rusak cleared and off"]
```

| | |
| --- | --- |
| the rule | Diterima + Kurang = ordered, always. Kurang is never stored on its own: typing it sets Diterima, and what is sent is still Diterima — missing stays worked out ([a-short-unit-at-the-door-is-missing](../../business/inventory/restock_decision.md#a-short-unit-at-the-door-is-missing) holds) |
| its ceiling | what was ordered — nothing in the box |
| the word | *Kurang*, not *Hilang* — ⚠ my reading: the owner said *hilang*, but every screen names a short unit *Kurang* (the outcome, the cards, the confirm) |
| pinned by | *Count*: `Received ⇄ missing`, `Missing, worked out` (Kurang reads 3 for 9 of 12) |

## the-over-count-warns-as-tandai-tiba-does

> Owner, in chat (2026-12-16): *"ada warning lebih n dari pesanan ... buat desainnya mirip warning di Tandai Tiba Restok"*.

```
┌───────────────────────────────────────────────────┐
│ ⚠  Lebih 1 dari pesanan                           │   the title bold, the icon amber
│    Minta tim penjual menambahkannya ke restok     │   the hint muted
│    dulu.                                          │
└───────────────────────────────────────────────────┘   on a grey ground, as Tandai Tiba's
```

| | |
| --- | --- |
| the warning | Chakra's `Alert`, warning, **`sm`** (owner: *"teks warningnya sepertinya lebih bagus ukuran sm"* — 12px words), on `bg.muted`: *Lebih n dari pesanan* and who adds them. ⚠ my split into a title and a hint |
| unchanged | Terima still waits ([accept-refuses-more-than-the-line-says](../../business/inventory/restock_decision.md#accept-refuses-more-than-the-line-says)); *Rusak* above *Diterima* keeps its red line |
| pinned by | *Count*: `More than ordered` (its words, at 12px) |

## the-problem-notes-are-info-that-opens-a-dialog

> Owner, in chat (2026-12-16): *"catatan rusak dan hilang jadi semacam info saja di section yang tiba seperti ongkir cod,
> tapi bisa diedit dan memunculkan modal"*.

```
Yang tiba (under the counts)                         the dialog
▌ ⊠ Rusak [1 pcs]                    ✎ Ubah    →     Catatan Barang Rusak                        ×
▌ 🗒 Karung sobek, isi tumpah                         Catatan barang rusak (opsional)
▌ [▣]  ← the photo, opens whole                       [ Contoh: karung sobek, isi tumpah     ]
                                                                                       12/200
▌ ⊟ Kurang [2 pcs]                  + Tambah         Foto (opsional)
▌ Belum ada catatan.                                 [        📷 Tambah Foto              ]
                                                     [🗑 Hapus Catatan]       [Batal] [Simpan]
```

| | |
| --- | --- |
| the block | as the COD charge ([the-accept-cod-is-its-info-and-a-button](#the-accept-cod-is-its-info-and-a-button)): a grey ground with the problem's 3px edge; its icon, name and pcs in its tone; **Tambah** / **Ubah** at the far edge in the primary tone; under them what was written and the photo, or *Belum ada catatan.* |
| the dialog | the form alone — the note (2 rows, its count to 200) and, for the broken units, the photo (`PhotoPick box`, uploaded as picked). It edits a copy: **Simpan** writes it to the line, **Batal** and × leave the line's; a click outside does not close it |
| a photo uploading | holds **Simpan** — once the dialog shuts nothing hears the upload finish, so a photo never reaches the line half-kept |
| when | a block shows once its problem is there, as before |
| test ids | `accept-<broken\|missing>-block-<pid>` with `-edit`, `-note`, `-photo`, `-empty`, `-dialog`, `-save`, `-cancel`, `-remove`; inside the dialog the note and photo keep their ids |
| pinned by | *Count*: `Broken note`, `Broken photo`, `Broken, no rack`, `Missing, worked out`; *Accept*: `Counts the box in`, `Keeps the door's photos`, `Waits for a photo on its way`, `A refused photo`; *Renders*: `Note renders only its line` (a key renders the note alone; Simpan its line) |

What it replaces: [the-broken-and-the-missing-are-blocks-of-their-own](#the-broken-and-the-missing-are-blocks-of-their-own)'s fields typed in the block (🔄 there).

## a-problem-note-is-removed-from-its-dialog

> Owner, in chat (2026-12-16): *"edit rusak dan kurang ada hapus juga seperti ongkir cod"*.

```
Ubah's dialog   [🗑 Hapus Catatan]                    [Batal] [Simpan]
                  → the note and the photo go; the count stays; the block says Belum ada catatan.
```

| | |
| --- | --- |
| when | only once something is written — as *Hapus Ongkir* is only in Ubah's dialog |
| what goes | the note and the photo. The units stay broken or short — only what was said about them is gone |
| no confirm | as *Hapus Ongkir*: nothing is sent until Terima, so it edits a draft. ⚠ my reading of [destructive actions always confirm](../../../CLAUDE.md) |
| pinned by | *Count*: `Note · Hapus` |

## placed-before-is-a-bordered-card

> Owner, in chat (2026-12-16): *"pernah ditaruh di sini buat jadi card yang bgnya lebih gelap, lalu opsinya di bawahnya
> tanpa teks di sini, angkanya kasih circle bg juga"*; on a darker grey card: *"warna pernah di taruh di sini kurang
> bagus baik bg atau pilihannya"*; on an indigo card: *"terlalu mencolok"*; on a pale indigo one: *"masih terlalu
> mencolok, ubah saja tanpa bg cuma border untuk cardnya, dan pilihannya lebih gelap dari bg sekarang"*.

```
┌ ▦ Taruh ke penempatan ─────────────── (the panel, grey) ┐
│ ┌ ⟲ Pernah ditaruh di sini ──────────────────────────┐ │  ← a hairline, no ground of its own, the title muted
│ │ [▓A-01-1 (4)▓]  [▓B-02-1 (2)▓]                       │ │  ← grey chips a step darker than the panel,
│ └──────────────────────────────────────────────────────┘ │    the count a light round pill
```

| | |
| --- | --- |
| the four tries | a darker grey ground read as nothing on the panel's grey; indigo on the edge, ink and pills shouted; a pale indigo ground still stood out; now the card is its **border alone** |
| an option | Chakra's grey `subtle` button, `sm` — a step darker than the panel's `bg.muted`, a step darker again under the pointer — its rack code, then what it holds in a **dark** round pill (grey `solid` — owner: *"bg angka di pernah taruh disini gelap saja jangan putih"*); no *di sini*; spoken *A-01-1 · 4 di sini* |
| unchanged | a chip drops the goods on the first empty row, and is off once a row holds its rack |
| pinned by | *PutAway*: `Placed before · the row at md` (the border 1px, no ground, a chip darker than the panel, the round count darker than its chip) |

## the-terima-put-away-row-is-md

> Owner, in chat (2026-12-16): *"tambah penempatan buttonnya full"*, then *"input dan button di penempatan entah kenapa
> terlalu kecil, ukurannya md saja umpama belum md"*; *"di penempatan -+ juga sama seperti itu"*; *"button tambah penempatan teks
> dan border ganti buat berwarna"*.

```
[A-01-1 ▾                       ] [ − 9 + ]  🗑      ← one height: 40px; the quantity Diterima's box, as wide as it holds
[            + Pisah ke Penempatan Lain            ]  ← across the panel, 40px, in the primary tone
```

| | |
| --- | --- |
| the row | the rack picker, the quantity and the bin at `md`. `RackSelect` gains a `size` (the theme's `sm` when left out); `PlacementSelect` passes `md`. The quantity is Diterima's box (`QuantityInput boxed`, [a-count-at-the-door-is-a-box-across-the-form](#a-count-at-the-door-is-a-box-across-the-form)) — as wide as what it holds, no longer the joined `[−][9][+]` |
| on a phone | 🔄 2026-12-19: the quantity fills its line ([the-put-away-quantity-fills-its-row-on-a-phone](#the-put-away-quantity-fills-its-row-on-a-phone)) |
| the split | *Pisah ke Penempatan Lain* `md`, across the panel, its words and edge in the **primary** tone (outline) — ⚠ the tone is my pick: this page's other add actions (Tambah) are primary |
| the chips | `sm`, not `md` — ⚠ my reading: they are suggestions inside the card, not the row's controls |
| pinned by | *PutAway*: `Placed before · the row at md` (one 40px height, the quantity's box under 130px, the split's ink and edge coloured) |

## the-accept-notes-are-a-card-of-their-own

> Owner, in chat (2026-12-16): *"pisahkan catatan dengan paket"*.

```
beside the lines            on its own row (lg)
[Ongkir COD]                [Restok #502] [Paket      ]
[Restok #502]               [Catatan                  ]   ← across both columns
[Paket]
[Catatan]
```

| | |
| --- | --- |
| the card | the shared `Section`, *Catatan* with the restock pages' notes icon (`NotebookText`); the same timeline, read-only, no add box |
| Paket | its facts alone |
| pinned by | `Default` (titled as the other cards); *Notes*: `Read, no box` (not inside Paket, after it) |

What it replaces: the notes under Paket's facts ([the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid](#the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid), 🔄 there).

## an-info-blocks-action-lights-up

> Owner, in chat (2026-12-16): *"button tambah kasih hover effect di note dan ongkir cod"*.

```
Ongkir COD                     + Tambah          under the pointer   ░+ Tambah░   ← a pale primary ground
▌ ⊟ Kurang [2 pcs]             + Tambah                              ░+ Tambah░
```

| | |
| --- | --- |
| the action | Tambah / Ubah on the COD charge and on the broken and missing units' notes — the primary tone's plain link, 28px tall, `primary.subtle` under the pointer |
| one source | `INFO_ACTION` (`features/receiving/infoAction.ts` — 🔄 2026-12-19, shared with the stock transfer's Terima), spread on all three, so the blocks cannot drift |
| pinned by | *Charge*: `Above the restock's card`; *Count*: `Note · Hapus` — driven by `data-hover`, which Chakra's `_hover` also matches (a synthetic hover puts nothing in `:hover`) |

## the-received-count-form-sums-the-change-above-the-restock

> Owner, in chat (2026-12-16), on *Koreksi Jumlah Terima*: *"kasih indentity restok seperti di tag"*, *"keterangan simpel ->
> Mengkoreksi jumlah unit pada bacth yang telah diterima, mungkin karena salah ketik atau salah hitung."*, *"kasih summary
> di atas sendiri, ada unit, unit lebih warna hijau dan unit kurang warna merah"*; then *"Belum ada jumlah yang berubah. /
> Unit yang sudah keluar … teks itu tidak perlu"*, *"summary tidak ke scroll"*.

```
Koreksi Jumlah Terima                                                              ×
Mengoreksi jumlah unit pada batch yang telah diterima, mungkin karena salah ketik atau salah hitung.
┌ Unit diterima   ▢ ┐ ┌ Unit lebih      ▢+ ┐ ┌ Unit kurang     ▢− ┐
│ 27 pcs            │ │ 0 pcs              │ │ −2 pcs             │   ← green / red once there is one
│ sebelumnya 29 pcs │ │ masuk ke batch     │ │ Kurang (koreksi)   │
└───────────────────┘ └────────────────────┘ └────────────────────┘
──────────────────────────────────────────────────────── the header ends: it does not scroll
[▤ SCP5544332211 ⧉ · SiCepat                                           Diterima]   ← RestockIdentityCard
[the lines …]                                                                      ← a-received-count-line-reads-product-batch-then-the-count
```

| | |
| --- | --- |
| the line under the title | *Mengoreksi jumlah unit pada batch yang telah diterima, mungkin karena salah ketik atau salah hitung.* — one sentence in the header, the old two-sentence intro gone. ⚠ Written *Mengoreksi* (the standard form), not the chat's *Mengkoreksi* |
| the summary | in the dialog's HEADER, under the line — it stays while the lines scroll under it (the sheet's header on a phone): three `SummaryCard`s (`large`, an icon each) — **Unit diterima** (what the lines come to, *sebelumnya n pcs* under it), **Unit lebih** (+n, *masuk ke batch*), **Unit kurang** (−n, *Kurang (koreksi)*). ⚠ My reading of *"ada unit"*: the received total after the correction |
| its colours | Unit lebih's figure green, Unit kurang's red — once it is above 0, as the box cards ([a-box-cards-figure-is-coloured-when-there-is-one](#a-box-cards-figure-is-coloured-when-there-is-one)); a 0 stays plain. A count that cannot be saved moves nothing, so it is not in the sums |
| no other notes | no *Belum ada jumlah yang berubah.* (Simpan waits while nothing changed) and no *Unit yang sudah keluar … harga batch tidak berubah.* — both texts are gone |
| the restock | the first thing that scrolls: `RestockIdentityCard`, as Ubah Tag opens with it ([the-ubah-tag-popup-shows-the-restock](#the-ubah-tag-popup-shows-the-restock)) — the resi bold and copyable, the courier, the status |
| a transfer | ⚠ no identity card exists for one: it keeps its words, *Transfer #605*, in the card's place |
| the width | `xl` (it was `lg`) — ⚠ mine: at `lg` a line's figures and its count's box could not share a row |
| the focus | still the first line's count when the form opens (`initialFocusEl`) — the identity card's copy button now comes first in the form |
| pinned by | *Features/ReceivedCount/CorrectReceivedCount*: `Form — the change summed, above the restock` (the summary outside the scrolling body, still after a scroll); `Form — every line, units only` (neither note) |

🔄 **2026-12-17** — the cards a little smaller and closer to what follows them: the three cards `compact` — a new `SummaryCard` prop: the large figure one step down (18px, still Lato Black), the card 8px top and bottom — and 12px from them to the restock's card, where the header's foot and the body's head made 24 (the header `pb="3"`, the body `pt="0"`). Pinned by `Form — the summary small, close to the lines`.

🔄 **2026-12-17** — on a phone each card is two lines and has no line under its figure: [the-received-count-summary-is-two-lines-on-a-phone](#the-received-count-summary-is-two-lines-on-a-phone).

## a-received-count-line-reads-product-batch-then-the-count

> Owner, in chat (2026-12-16): *"produk kasih gambar, sku copyable"*, *"di kanan produk ada batch mana, di bawah batch ada
> badge sisa stok"*, *"di bawahnya produk dan batch tadi ada keterangan dipesan, diterima, dll, angkanya berwarna dengan bg
> circle abu-abu"*, *"dikananya ada baru ada koreksi diterimanya, input +- nya seperti di terima kiriman"*, *"jika nilainya
> tidak valid, misal di atas dipesan atau sudah nol minta dikurangi, border cardnya merah, warningnya di bawah inputnya,
> [tidak] perlu terlalu panjang"*, *"untuk koreksi kurang, buat jadi card di bawah dengan keterangan stok yang dikurangi akan
> diambil dari rak, lalu select racknya"*.

```
┌────────────────────────────────────────────────────────────────────────────────┐
│ [img] Teh Melati 100g                                              Batch #5032 │
│       SKU-TEH-100 ⧉                                              [Sisa stok 17]│
│ Dipesan (20)  Diterima (20)  Rusak (0)  Kurang (0)     Koreksi diterima (− 18 +)│
│ ┌──────────────────────────────────────────────────────────────────────────────┐│
│ │ ⊟ Kurang (koreksi) [2 pcs]                                    [A-01-2 ▾]    ││
│ │ Stok yang dikurangi akan diambil dari rak                                   ││
│ └──────────────────────────────────────────────────────────────────────────────┘│
└────────────────────────────────────────────────────────────────────────────────┘
┌──── red ───────────────────────────────────────────────────────────────────────┐
│ …                                                      Koreksi diterima (− 11 +)│
│                                                 Tidak boleh lebih dari dipesan (10)│
└────────────────────────────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the product | `ProductListItem` with its picture (the product read by id — the detail page's own read, so it is there when the form opens) and `productCodeCopyable` |
| the batch | at the product's right: *Batch #5032* bold, *Sisa stok 17* in a grey badge under it — ⚠ red at 0 (mine: the case that blocks units out); a line with no batch yet says *Belum ada batch* |
| the figures | under the product: **Dipesan** (a transfer: **Dikirim**) · **Diterima** · **Rusak** · **Kurang** (what the line says less what was received), each name then its number on a grey round pill, the number in its tone — Dipesan primary, Diterima green, Rusak red, Kurang amber (as the box cards) — ⚠ a 0 grey |
| the count | at the figures' right: *Koreksi diterima* and Terima's box, `QuantityInput boxed` ([a-count-at-the-door-is-a-box-across-the-form](#a-count-at-the-door-is-a-box-across-the-form)); a phone puts it under the figures, across the line (`fill`) |
| a count that cannot be saved | the line's card edge turns `border.error`; the words under the box, short: *Tidak boleh kurang dari rusak (n)*, *Tidak boleh lebih dari dipesan (n)* / *dikirim*, *Sisa stok n, tidak bisa dikurangi lebih dari itu*, *Sisa stok 0, tidak bisa dikurangi lagi* |
| units out | a card under the line: ⊟ *Kurang (koreksi)* [n pcs] red, *Stok yang dikurangi akan diambil dari rak*, the rack picked in it (the racks holding the product, *berisi n*); more off a rack than it holds: the card's line red, *Rak A-01-2 hanya berisi n* under the rack |
| units in | ⚠ mine, the same card: ⊞ *Masuk ke batch #n* (or *batch baru*) [n pcs] green, *Stok yang ditambah akan ditaruh di rak*, a rack picked — the server refuses units in with no rack ([there-is-no-unplaced-pile](../../business/inventory/restock_decision.md#there-is-no-unplaced-pile)) |
| a rack not picked yet | ⚠ mine: not a mistake — nothing reddens and no words show; Simpan waits for it (it said *Pilih raknya* in red) |
| pinned by | `Form — a line: the product, its batch, the count`, `Form — a wrong count: the card red, the words under the box`; the refusal stories read the new words |

🔄 **2026-12-17** — the counts and the correction's box at `sm`: each figure's name 12px and its pill Chakra's `sm` badge (20px, the number 12px bold), the row as tall as the box beside it; *Koreksi diterima* 12px and its box `QuantityInput boxed size="sm"` — a new size of the one-box look: the box 36px (a field at `sm`), the circles 32px, the glyph 12px, the figure 14px (`md` stays 40px). Pinned by `Form — a line: the product, its batch, the count` and *Components/Inputs/QuantityInput*: `Boxed, sm`.

## the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill

> Owner, 2026-12-17 — as understood: a problem's worth is a badge, the money alone, its words on hover; each rack is a pill, its units on a coloured circle.

```
the worth                         Penempatan
[−Rp 132.333,333]                 (A-01-1 (5))  (B-02-1 (2))
  └ hover: Kerugian atas rusak      └ grey pill, the units in a green circle
    senilai Rp 132.333,333
```

| | |
| --- | --- |
| the worth | a grey badge, *−Rp 132.333,333* alone — no *senilai* — its words in Chakra's tooltip on hover: *Kerugian atas rusak / kurang senilai Rp…*, Terima's own words and badge ([the-line-outcomes-are-pills-and-the-loss-a-grey-badge](#the-line-outcomes-are-pills-and-the-loss-a-grey-badge)). Never cut (backlog #46). It sits in the problem's card now ([a-lines-problems-are-a-note-row-under-it](#a-lines-problems-are-a-note-row-under-it)) |
| a place | a round grey pill per rack, the code bold, its units in a round **green** circle at its end — ⚠ mine: green because they are the good units, *Baik*'s tone; the pills wrap between racks, the table and a phone's block alike |
| the note | the same day it was a grey badge of at most 20 characters, the rest in its tooltip — replaced within the hour by [a-lines-problems-are-a-note-row-under-it](#a-lines-problems-are-a-note-row-under-it), where it is shown whole |
| not here | ⚠ mine: the selling team's page — its Penyesuaian dialog still says *senilai Rp…* and the note in words, and it shows no places; asked about the warehouse's page only |
| what it replaces | *senilai Rp …* in [the-warehouse-reads-the-box-not-the-purchase](#the-warehouse-reads-the-box-not-the-purchase) (still kept, as the badge's tooltip); the places as *A-01-1 (5), B-02-1 (2)* text |
| pinned by | *Pages/Warehouse/Inventories/Restock/Detail/Products*: `Placement · a pill per rack`, `Broken and missing · the worth is never cut`, `Broken and missing · a note row under the line` (the worth's tooltip) |

## the-warehouse-detail-says-its-cod-short

> Owner, 2026-12-17 — as understood: no Ongkir COD says *Tidak ada*, small; one says its figure and, at most, one short line that the selling team is billed.

```
Ongkir COD                     Ongkir COD
Tidak ada            (sm)      Rp 5.000
                               Ongkos bongkar di gudang      ← the charge's own note, kept
                               [slip]                        ← kept
                               Akan ditagih ke tim penjual   ← was: Dibayar oleh gudang ini … berutang kembali — tidak termasuk total.
```

| | |
| --- | --- |
| none | *Tidak ada* at `sm`, at any status — before Tiba with none noted it read "—", counted in with none it read *Tidak ada — kurir tidak meminta apa pun di pintu*. ⚠ `CourierChargeFacts` is shared, so the selling team's Ongkir COD section says *Tidak ada* too |
| one | the figure, then — ⚠ mine, the owner's second choice — ONE short line, *Akan ditagih ke tim penjual*, noted at Tiba or final at Terima alike (it said *dicatat … final saat diterima* before Terima). The charge's own note and its slip stay: they are what was typed at the door, not an explanation |
| not here | ⚠ mine: the selling team's page keeps its own long lines (*Dicatat oleh … timmu berutang ke gudang*); asked about the warehouse's page only |
| pinned by | *Pages/Warehouse/Inventories/Restock/Detail/Payment*: `Ongkir · none yet`, `Ongkir · none at Terima`, `Courier's charge owed back`, `Ongkir · noted at Tiba`; *…/SignForBox* reads the short line |

## a-lines-problems-are-a-note-row-under-it

> Owner, 2026-12-17 — as understood: no badges in the Rusak / Kurang cells; what went wrong is a row under the line, no border between, drawn as a note without date or writer — the photo on the left (an icon when none), the note (*Tidak ada catatan*, muted, when none), and under it the kind and the loss as badges. No border under the table's last row.

```
Produk                      Dipesan Datang Baik Rusak Kurang Penempatan
[▣] Beras Pandan Wangi 5kg     10     9     7     2     1    (A-01-1 5) (B-02-1 2)
       ┌─────────────────────────────────┐ ┌─────────────────────────────────┐   ← no line above
       │ [photo] Karung sobek            │ │ [⊘]  Tidak ada catatan  (muted) │
       │         [Rusak 2] [−Rp 132.333] │ │      [Kurang 1] [−Rp 66.166]    │
       └─────────────────────────────────┘ └─────────────────────────────────┘
───────────────────────────────────────────────────────────────────────────────
[▣] Teh Melati 100g            20    20    20     —     —    (A-01-2 20)
                                                                  ← the last row: no line under it
```

| | |
| --- | --- |
| the cells | Rusak and Kurang are their **counts alone**, red, semibold; none is "—" |
| the row | a line with broken units, missing ones or a received-count correction gets a second row, **no line between** the two; its one cell spans the table and starts under the product's name |
| a card | one per problem, broken first — drawn as a restock's note is (`RestockNoteTimeline`'s grey card) with **no date and no writer**; side by side where there is room, one under the other where there is not |
| on its left | the broken units' photo (opens whole, [the-detail-pages-show-the-broken-photo](#the-detail-pages-show-the-broken-photo)); **no photo — an icon** (`ImageOff`) in a box of the photo's size, *Tidak ada foto* to a screen reader. ⚠ mine: the missing units' card carries the icon too — no photo can be kept of units that did not come |
| the note | the warehouse's note **whole**, wrapping; **none — *Tidak ada catatan*, muted** |
| under it | the kind — *Rusak 2* red, *Kurang 1* amber (*1 + 2 (koreksi)* for a correction) — and the worth, *−Rp…* grey, its words on hover ([the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill](#the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill)). ⚠ mine: the kind's badge carries the count |
| a phone | the same cards at the end of the line's block |
| the last row | no line under it — the table ends with the card, whether that row is a line or its problems |
| the table's narrowest | ≈532px → the page floor 582 ([the-delivery-card-stacks-when-the-page-is-narrow](#the-delivery-card-stacks-when-the-page-is-narrow)) |
| not here | ⚠ mine: the selling team's page — asked about the warehouse's page only |
| pinned by | *Pages/Warehouse/Inventories/Restock/Detail/Products*: `Broken and missing · a note row under the line`, `No photo kept`, `Broken photo`, `Broken and missing · a long note, whole` (1600 beside the sidebar, no sideways scroll) and `… on a phone`, `Last row · no line under it`; *Features/ReceivedCount* `Phone — the foot, then a sheet` reads a correction's *Kurang* in its card |

🔄 **2026-12-17** — the kind is a pill, its count in a circle: [a-problems-count-is-a-pill](#a-problems-count-is-a-pill).

## the-restock-pages-box-cards-say-their-share

> Owner, 2026-12-17 — as understood: under Datang / Baik / Rusak / Kurang, their percentage of what was ordered, and what it is a percentage of.

```
Produk           Datang               Baik               Rusak               Kurang
2                29 pcs               27 pcs             2 pcs               1 pc
30 pcs dipesan   96,7% dari 30 dipesan 90% dari 30 dipesan 6,7% dari 30 dipesan 3,3% dari 30 dipesan
```

| | |
| --- | --- |
| the line | once counted, each of the four says its **share of what was ordered** and what it is a share of — *96,7% dari 30 dipesan*; one decimal, as the app writes a percentage (`formatMarginPct`). It replaces *dari 30 dipesan* (Datang) and *masuk stok* (Baik) |
| not counted | "—" and *Belum dihitung*, as before |
| where | `BoxStatCards`' new `percentLines`, which `BoxStats` sets — so **both** restock pages, the selling team's too (⚠ mine: one shared head). Terima and a return's cards keep their words |
| pinned by | *Pages/Warehouse/Inventories/Restock/Detail/Products*: `Statistics` |

🔄 **2026-12-17** — on a phone the line is *96,7% dari 30*, without *dipesan*: at the phone's larger text ([a-phones-text-is-a-size-up](#a-phones-text-is-a-size-up)) the whole sentence was cut at 320px, and the Produk card over it says *30 pcs dipesan*. A desktop keeps the sentence. Pinned by *… /PhoneTabs* `Products · the cards' share, whole`.

## a-phones-counts-are-pills

> Owner, 2026-12-17 — as understood: on a phone a line's Dipesan / Datang / Baik are pills, the figure on a coloured circle.

```
[▣] Beras Pandan Wangi 5kg
    SKU-BERAS-5K
(Dipesan ⑩) (Datang ⑨) (Baik ⑦)          ← was: Dipesan 10 / Datang 9 · Baik 7
Datang dikoreksi dari 20                  ← a correction's line, xs muted, only when there is one
Penempatan (A-01-1 ⑤) (B-02-1 ②)
```

| | |
| --- | --- |
| a count | a round grey pill — its name, then its figure in a filled circle at its end — drawn as a rack's (`Pill` in LinesCard, the one shape); the name in normal weight, a rack's code bold |
| the circle | ⚠ mine: grey for Dipesan and Datang, **green** for Baik — the good units' tone, the racks' circle |
| before the count | Dipesan alone |
| pinned by | *Pages/Warehouse/Inventories/Restock/Detail/Products*: `Phone · the counts are pills`, `Phone · the counts are pills, not counted` |

🔄 **2026-12-17, later** — the size. The owner found them too small (20px high, 12px words), then, a size up (30px, 14px words), too large. They are now the table's own pill with the phone's small step of text: at most 24px high, its circle 20px, its words 13px — the racks' and the problems' pills alike, one size everywhere (`Pill` has no size of its own any more). Pinned by `Phone · the counts are pills`.

## the-phones-restock-badges-sit-under-the-resi

> Owner, 2026-12-17 — as understood: on a phone no section nav, on every screen from now on; the status badges under the resi, on the sticky bar too.

```
←  SCP5544332211 ⧉                    [🖨]
   [Diterima] [1 kurang]               ← a line of their own, under the resi
```

| | |
| --- | --- |
| the badges | on a phone the status and the marks leave the resi's line for one under it — the page's title and the sticky bar's copy alike (`RestockTitleRow`'s `badgesUnder`). A desktop keeps them beside the title |
| the nav | no section chips on a phone — the rule for every detail page since 2026-11-28, [a-phone-detail-page-has-no-section-chips](context_decision.md#a-phone-detail-page-has-no-section-chips), which this page had not taken yet; the owner said it again here |
| what it changes | [the-phone-header-is-one-row](context_decision.md#the-phone-header-is-one-row) put the status in the header's one row; on this page it is the first line under it |
| not here | ⚠ mine: the selling team's page — asked about the warehouse's page only |
| pinned by | *Pages/Warehouse/Inventories/Restock/Detail*: `Mobile` |
| 🔄 2026-12-19 | the acts left the title's row for the foot, so there is room: the badges are beside the resi again ([a-phone-titles-badges-sit-beside-it](context_decision.md#a-phone-titles-badges-sit-beside-it)) |

## the-restock-tag-cell-offers-a-plus-and-darkens

> Owner, 2026-12-17 — as understood: on the restock list an empty Tag cell shows a round + badge, and under the pointer that cell alone goes darker.

```
Tag              Tag (under the pointer)
 (+)              ▓▓ (+) ▓▓      ← a step darker than the lit row
```

| | |
| --- | --- |
| empty | a round grey **+** badge where the chips would be, *Ubah Tag* to a screen reader |
| hover | the Tag cell alone goes `bg.emphasized` — a step darker than the row's own lighting ([a-row-that-opens-its-record-lights-up](context_decision.md#a-row-that-opens-its-record-lights-up)) |
| where | only where the cell's click opens Ubah Tag ([a-cell-with-a-modal-opens-it-not-the-record](#a-cell-with-a-modal-opens-it-not-the-record)) — the warehouse's list for whoever may tag. ⚠ mine: a monitor's cell opens the restock, so it shows no + and no darker ground; the selling team's list has no popup in its Tag cell |
| pinned by | *Pages/Warehouse/Inventories/Restock/List* (Tags) |

## the-phones-warehouse-restock-is-in-tabs

> Owner, 2026-12-17 — as understood: on a phone this page holds too much to scroll through, so it is split into tabs —
> pills, which may take more than one line.

```
←  SCP5544332211 ⧉                 [🖨]
   [Diterima] [kurang 1]
(▣ Produk) (Kiriman) (Tag)                ← the picked one filled
(Catatan) (Riwayat)                       ← a second row when one is not enough, never scrolled sideways
…the picked section, and nothing else…
```

| | |
| --- | --- |
| the tabs | the page's five sections in its order, each with its icon — `SectionNav compact wrap select`; a pill 36px high |
| which opens first | ⚠ mine: **Produk**, as the page leads with the box ([the-restock-page-leads-with-the-box](#the-restock-page-leads-with-the-box)) |
| the top | the title begins where the page does, 12px under the screen's top. The strip that once held the section chips has no height now, but the page's 16px gap was still counted under it |
| the panel | no title — the lit pill is its name; whether it is in a card: [a-phone-detail-pages-sections-are-not-cards](context_decision.md#a-phone-detail-pages-sections-are-not-cards) |
| the URL | ⚠ mine: the picked tab is not in it — opening the page always starts at Produk |
| a desktop | one page of sections beside its nav, as before |
| **what it changes** (HARD RULE 11) | [the-warehouse-restock-detail-follows-the-screen-rules](#the-warehouse-restock-detail-follows-the-screen-rules) and the shared `Section` both say *one page of sections, never tabs* — for a fact is found by scrolling, not by guessing its drawer. That holds on a desktop. On a phone the same page was five screens tall, and the owner chose the drawers |
| not here | ⚠ mine: the selling team's restock page — asked about the warehouse's only |
| pinned by | *Pages/Warehouse/Inventories/Restock/Detail*: `Mobile`; *… /Layout*: `Phone · one section at a time`; *Components/Chrome/SectionNav*: `SelectChipsWrapped` |

```mermaid
flowchart LR
  W{"the screen"} -->|"a desktop"| P["one page — the nav scrolls to a section"]
  W -->|"a phone"| T["tabs — a pill shows one section, the rest are not on the page"]
```

## the-phones-delivery-facts-are-a-list

> Owner, 2026-12-17 — as understood: Kiriman read small on a phone; make it suit one — an icon, the title, then the value.

```
[🏬]  Dari
      Toko Melati
────────────────────────
[🚚]  Kurir
      (SiCepat)
────────────────────────
[🤲]  Ongkir COD
      Rp 5.000
      Ongkos bongkar di gudang · its slip · Akan ditagih ke tim penjual
```

| | |
| --- | --- |
| a fact | a 40px grey square with its icon, the name muted, the value under it bold (`InfoFact icon`, `DeliveryFacts asList`) — as [a-detail-info-is-label-over-value](context_decision.md#a-detail-info-is-label-over-value), with the icon before it |
| the courier's charge | only its figure is bold; its note, slip and who is billed are not the value |
| the label's photo | *Buka Foto Resi* is an outlined button, a thumb's target |
| a desktop | the grid of facts, as before |
| pinned by | *… /PhoneTabs*: `Delivery · a list, each fact by its icon`; *Components/Chrome/InfoFact*: `WithAnIcon` |

## a-phones-text-is-a-size-up

> Owner, 2026-12-17 — as understood: on a phone every text on this page was too small — then, once enlarged, too large.

| | was | first try (too large) | now |
| --- | --- | --- | --- |
| a SKU, a helper line, a badge | 12px | 14px | **13px** |
| in Produk: a pill, the worth, a problem's note, *Penempatan* | 12–14px | 14px | **13px** |
| a note, a trail's step, a tag's chip | 12–14px | 16px | **14px** |
| a fact's name in Kiriman | 12px | 14px | **13px** |
| a product's name, a fact's value | 16px | 16px | **14px** — a name is told from its SKU by its weight and colour, not by its size |

| | |
| --- | --- |
| how | `layerStyle="phoneText"` on the page's root (theme.ts) moves those steps of the type scale for everything in it, so the shared badges, dates and labels follow without a size prop each |
| the summary | the five cards are small on a phone (`SummaryCard small`): the figure **16px**, still Lato Black, its name and line **12px**, the card at most 80px high — the owner found 20px and 98px too large. It narrows [a-summary-card-carries-an-icon-and-a-bold-figure](context_decision.md#a-summary-card-carries-an-icon-and-a-bold-figure) on this page on a phone only |
| a step's date and person | **12px**, in Catatan and Riwayat both — the quiet line over what was done. `TimelineHead` is 12px on every screen, so the page's larger step does not reach it |
| the box cards' line | 14px cut it at 320px, so on a phone it is shorter: [the-restock-pages-box-cards-say-their-share](#the-restock-pages-box-cards-say-their-share) |
| not moved | the title (20px) and the tabs' pills (14px, 36px high). ⚠ A sheet, a dialog and a popover are drawn outside the page and keep the app's own sizes |
| not here | ⚠ mine: every other page — said of this one |
| pinned by | *… /PhoneTabs*: `Every tab · text 13 to 14px`, `Products · the summary, small`; *Detail*: `Mobile` |

## a-phones-tab-button-sits-at-the-foot

> Owner, 2026-12-17 — as understood: on a phone *Kelola tag* and *Tambah Catatan* sit at the very bottom, over the app's
> tab bar, as long as the content does not fill the page; full width, easy to see and to press.

```
┌ the notes ──────────────┐
└─────────────────────────┘
        (empty page)
[     + Tambah Catatan     ]
▭ ▭ ◯ ▭ ▭                     ← the app's tab bar
```

| | |
| --- | --- |
| short content | the button is at the foot of the screen, 12px over the tab bar |
| content that fills the screen | the button follows it, after the last one — never floating over it |
| the button | the full width, at the app's own button size — 36px high, 14px words. It was 44px with 16px words first, and the owner found it too large. ⚠ mine: the tab's main act is filled in the main tone |
| an admin's Tag tab | two: *Tambah Tag* filled, *Kelola Tag* outlined under it. Whoever is no admin has *Tambah Tag* alone — *Kelola Tag* stays the admins' |
| how | the page marks itself `FILLS_PHONE` (layouts/shell.ts) and the phone shell's gutter then gives it the screen's height |
| pinned by | *… /PhoneTabs*: `Tags · …`, `Notes · …`; *Layouts/Mobile*: `APageMayFillTheScreen` |
| 🔄 2026-12-19 | as understood, from the owner: the other tabs' buttons larger, and no tab bar on this page. The button is 40px and stays at the foot of the screen however long the content is (`PhoneFoot`), the last note scrolling clear of it. *The button follows the content* and *36px* above no longer hold |

No note yet is said with its icon and what a note is for (`EmptyHint`, [an-empty-list-shows-a-hint](context_decision.md#an-empty-list-shows-a-hint)) — wherever the restock's notes are drawn, the selling page, the list's popup and Terima included (⚠ mine: one shared timeline).

## a-phone-adds-a-tag-in-a-sheet

> Owner, 2026-12-17 — as understood: on a phone the trigger to add a tag is at the bottom, and it opens a drawer.

```
┌──────────────────────────────┐
│ Tambah Tag                ✕  │
│ [🔍 Cari atau buat tag     ] │
│ [🏷 Barang Promo]            │ ← a row each, 48px
│ [🏷 Lebaran 2026]            │
│ [🔒 Audit Gudang] Khusus admin ← greyed, and only once it is typed toward
│ + Buat tag "Rak Penuh"       │ ← when no tag has that name
└──────────────────────────────┘
```

| | |
| --- | --- |
| the options | the add box's own — one list for both (`useAddOptions`, RestockTagAdder.tsx): what may be put on, what is greyed and what may be made is decided once |
| a tap | puts the tag on (or makes it, then puts it on) and ⚠ mine: **closes the sheet**, so the chip is seen landing in the card; another tag is another opening |
| the keyboard | ⚠ mine: not raised on opening — it would cover half of the list; it comes when the search is tapped |
| its height | one, whatever is typed — `min(88dvh, 48rem)`, as every picker's; only the rows scroll |
| what it replaces here | the add box inside the Tag section, on a phone. A desktop and a list row's *Ubah Tag* keep it |
| *Kelola Tag* | a sheet of the same height on a phone — the hint, then the tags, each with its restocks, its rename (in place) and its delete, which still asks first in a dialog over the sheet. It was a dialog over the whole screen. ⚠ mine: one component, so an admin on the selling team's restock page on a phone gets the sheet as well. A desktop keeps the dialog |
| not here | ⚠ mine: the selling team's restock page, and the orders', products' and parcels' Tag boxes |
| pinned by | *… /PhoneTabs*: `Tags · Add Tag at the foot, in a sheet`, `Tags · the sheet makes a tag`, `Tags · Manage Tags, in a sheet` |

## a-problems-count-is-a-pill

> Owner, 2026-12-17 — as understood: the Rusak and Kurang badges become pills, the number on a circle.

```
[photo] Karung sobek                      [⊘] Tidak ada catatan
        (Rusak ❷) [−Rp 132.333,333]           (Kurang ❶) [−Rp 66.166,667]
```

| | |
| --- | --- |
| the pill | the racks' own shape (`Pill`, LinesCard) — the name, then the count in a filled circle |
| its colour | ⚠ mine: the whole pill pale red / pale amber and the circle the full tone, so what went wrong still reads by colour beside the grey pills |
| a correction | its words take the circle's place — *1 + 2 (koreksi)* |
| where | the table's row and a phone's block alike — ⚠ mine: one component, so a desktop changes too |
| what it changes | [a-lines-problems-are-a-note-row-under-it](#a-lines-problems-are-a-note-row-under-it)'s *Rusak 2* / *Kurang 1* badges |
| pinned by | *… /Products*: `Broken and missing · a note row under the line` |

## the-received-count-summary-is-two-lines-on-a-phone

> Owner, 2026-12-17 — as understood: on a phone *Koreksi Jumlah Terima*'s summary cards (Unit diterima, Unit lebih, Unit kurang) are two lines each, with no line of explanation under the figure.

```
┌ Unit diterima     ┐ ┌ Unit lebih        ┐ ┌ Unit kurang       ┐
│ 27 pcs         ▢  │ │ 0 pcs         ▢+  │ │ −2 pcs        ▢−  │
└───────────────────┘ └───────────────────┘ └───────────────────┘
   was: the icon beside the name, and sebelumnya 29 pcs / masuk ke batch / Kurang (koreksi) under the figure
```

| | |
| --- | --- |
| the lines | the name, then the figure — no third line on any of the three cards. A desktop keeps *sebelumnya n pcs*, *masuk ke batch* and *Kurang (koreksi)* |
| the icon | ⚠ mine: on the figure's row, at its right end — beside the name, a name wrapped in a third of a phone's width and the card was three lines again. `SummaryCard`'s `compact` does it on a phone (Koreksi is the only `compact` caller) |
| a narrow phone | at 320px a long name (*Units received*) still wraps; two lines hold from about 390px |
| pinned by | *Features/ReceivedCount/CorrectReceivedCount*: `Phone — the summary, two lines a card` (414px: the name one line, the figure the card's last); `Phone — the foot, then a sheet` (no line under any figure, the icon on the figure's row) |

## the-tandai-tiba-dialog-is-a-sheet-on-a-phone

> Owner, 2026-12-17 — as understood: on a phone *Tandai Tiba* is a drawer from the bottom, not a dialog in the middle of the screen.

```
┌──────────────────────────────┐
│  the restock page            │
├──────────────────────────────┤ ← the sheet: the screen's full width, rounded at its top
│ Tandai Tiba               ✕  │
│ [Tanpa Ongkir COD][Ada …]    │
│ …                            │
│ [   Belum   ][ Tandai Tiba ] │ ← the two buttons half the row each
└──────────────────────────────┘
```

| | |
| --- | --- |
| the sheet | `ConfirmDialog sheetOnPhone` — a new opt-in prop: on a phone a `Drawer` from the bottom (still an `alertdialog`, rounded at its top, at most 90% of the screen's height), the same body as the dialog; a desktop keeps the dialog |
| the buttons | ⚠ mine: across the sheet, half each — the way out on the left, the act on the right |
| only here | every other `ConfirmDialog` stays a dialog on a phone until its screen asks |
| pinned by | *Pages/Warehouse/Inventories/Restock/Detail/SignForBox*: `Phone · a bottom sheet` (at the screen's foot, its full width, the halves, the restock moved to Tiba); *Components/Feedback/ConfirmDialog*: `SheetOnAPhone`, `NoSheetWithoutTheFlag` |

## the-restock-rows-step-is-filled

> Owner, 2026-12-17 — as understood: on the warehouse's restock list the row's live act has a colour, so it stands out.

```
was    #501  Dalam Perjalanan   [ Tandai Tiba ] ⋯      ← an outline
now    #501  Dalam Perjalanan   [▌Tandai Tiba▐] ⋯      ← filled, the main tone
```

| | |
| --- | --- |
| which | the one step button at a row's end, whatever the step is; the ⋯ beside it stays quiet |
| the component | `RowStepButton` takes `prominent` |
| only here | ⚠ mine: the other lists keep the outline until their screen asks — asked about this list |
| pinned by | *Pages/Warehouse/Inventories/Restock/List/Rows*: `The step is filled`; *Components/Chrome/RowStepButton*: `Prominent — filled in the main tone` |

## the-restock-number-has-no-heading

> Owner, 2026-12-17 — as understood: on the warehouse's restock list the number's column needs no heading.

| | |
| --- | --- |
| the column | `#501` under an empty heading — the number says what it is |
| a screen reader | ⚠ mine: still hears *Restok* (`aria-label`), or the column would have no name |
| pinned by | *Pages/Warehouse/Inventories/Restock/List/Rows*: `Who and when` |

## the-restock-list-product-dialog-shows-pictures

> Owner, 2026-12-17 — as understood: the products dialog on the warehouse's restock list looks better as the list of products on the restock's own page.

```
was   Kode produk      Nama                  Jml       now   Nama                          Jml
      SKU-KOPI-250     Kopi Arabika 250g      24             [▣] Kopi Arabika 250g          24
                                                                 SKU-KOPI-250 ⧉
```

| | |
| --- | --- |
| a line | the product as it is drawn everywhere (`ProductListItem`): its picture — a click opens it big — its name, its SKU to copy; the quantity at the right |
| a phone | the same items, the quantity at each one's right |
| no price | unchanged: this list shows none |
| when it is read | the pictures are read when the dialog opens, not with the list |
| the component | `ProductLinesDialog` takes `picturesFor`, the team reading the products. ⚠ mine: the selling list and both transfer lists do not pass it and keep the plain table |
| pinned by | *Pages/Warehouse/Inventories/Restock/List/Rows*: `Products dialog — with pictures`; *Components/Products/ProductLinesDialog*: `With Pictures`, `With Pictures On A Phone` |

## the-phones-restock-card-is-held-to-select

> Owner, 2026-12-17 — as understood: on a phone a restock's card carries no box, no act and no product name. Holding it
> selects it, and its colour is the sign. The team and the person sit on one line by their icons; the courier is its logo,
> its name and its tracking number, with how many products and pieces beside it; the tags are one line at the foot.

```
[ ] Pilih semua                 Tahan kartu untuk memilih
╭────────────────────────────────────────╮
│ #502 [Tiba]                31 Okt 15:10 │
│ ⚇ Toko Melati                     ☺ Ani │   the team left, who raised it right — 12px
│ Tiba 3 Nov 15:10                        │   only once it is at the door
│ [J&T] J&T Express            [2 produk] │
│       JNT998877… ⧉             [17 pcs] │
│ (Pecah Belah) (Prioritas) +2 lainnya    │   one line, two tags, the rest counted
╰────────────────────────────────────────╯
   selected: pale rose, a rose edge
```

```mermaid
stateDiagram-v2
  [*] --> Plain
  Plain --> Detail: a tap
  Plain --> Selected: held, and it has labels
  Plain --> Plain: held, and it has none — a toast says which can be selected
  Selected --> Plain: held again
  Selected --> Detail: a tap
  Detail: the restock's page, where its acts are
  Selected: pale rose, counted in the card above the list
```

| | |
| --- | --- |
| a tap | always opens the restock, also while others are selected: only a hold selects (owner, asked whether a tap should select the next ones) |
| the acts | none on the card. *Tandai Tiba*, *Terima*, *Ubah Tag* and *Koreksi Jumlah Terima* are on the restock's page, one tap away |
| a hold | ⚠ mine: 450 ms, as a phone's own long press; a finger that drifts 10px is scrolling. The phone's own long-press menu and text selection are off on the card |
| what can be selected | unchanged: a restock with labels (*Tiba*, *Diterima*), at most 50. ⚠ mine: with no box to be greyed, holding another says why in a toast |
| *Pilih semua* | the one box left, small, over the cards: every restock on the page that has labels. *Tahan kartu untuk memilih* beside it, and the card above the list says to hold instead of to tick |
| the summary line | no product name: how many products, how many pieces, each in a badge |
| the courier | its logo in a tile, its name in bold, the tracking number under it, to copy; one with no logo has a truck |
| not yet | an inbound reshipping parcel (`InboundRows`) is to have the same card — the owner wants it, later. Until then it keeps its own, with its buttons |
| ⚠ not here | the selling team's restock list keeps [its four lines](#a-phone-restock-is-four-lines) |
| **what it changes** (HARD RULE 11) | the phone half of four rules, on this list alone: the block's ⋯ sheet and its step in [a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click); the box that led the block in [the-list-prints-the-ticked-restocks](#the-list-prints-the-ticked-restocks) and [the-warehouse-restock-prints-from-the-bulk-card](#the-warehouse-restock-prints-from-the-bulk-card); *· oleh Ani* after the team in [the-inbound-row-says-who-and-when](#the-inbound-row-says-who-and-when). A desktop row keeps all of them |
| the code | `pages/restock-warehouse/components/RestockPhoneBlock`, `lib/useHold` |
| pinned by | *Pages/Warehouse/Inventories/Restock/List*: `Mobile`; *… /Print*: `Phone — hold a card to select it`, `Phone — a tap opens, a drift selects nothing`, `Phone — hold one without labels`, `Phone — select all`; *… /Actions*: `Phone — no act on the card`; *… /Tags*: `Phone — one line of chips at the card's foot` |

🔄 *(2026-12-21)* **A tap picks the card and a hold opens the restock** — the two swapped; the hint reads *Ketuk kartu untuk memilih, tahan untuk membuka* ([a-phones-selectable-card-is-tapped-to-pick-and-held-to-open](context_decision.md#a-phones-selectable-card-is-tapped-to-pick-and-held-to-open)). The *⚠ not here* row is gone too: the selling list has the warehouse's card ([a-phone-selling-restock-card-mirrors-the-warehouses](#a-phone-selling-restock-card-mirrors-the-warehouses)).

## the-phones-restock-list-is-compact

> Owner, 2026-12-17 — as understood: on a phone the summary is too big; *Restok belum selesai* is the wide one; the status
> tabs are pills that may take several lines, as on the restock's page.

```
┌ Restok belum selesai                 ▤ ┐   the first row, whole
│ 3                                      │
├ Produk belum selesai ▢┐┌ Unit … ▦      ┤   the other four, two by two
├ Pengiriman terlama  ◷ ┐┌ Ongkir COD ¤  ┤
(≡ Semua Status) (🚚 Dalam Perjalanan)       pills with their icons,
(▣ Tiba) (✓ Diterima) (✕ Hilang) …           on as many rows as they need
```

| | |
| --- | --- |
| the cards | `SummaryCard small` — as the restock's page has them on a phone; the lead card `wide`. Small, a figure with its unit sits 2px under its name |
| the statuses | `SectionNav compact wrap select`, as [the-phones-warehouse-restock-is-in-tabs](#the-phones-warehouse-restock-is-in-tabs). Still in the address, still the same test ids (`restock-tab-<status>`) |
| a desktop | unchanged: five cards on a row, the tabs a line |
| pinned by | *Pages/Warehouse/Inventories/Restock/List/Summary*: `Phone — small, the lead card a row of its own`; *… /Filters*: `Phone — the statuses as pills` |

## the-phones-restock-filters-say-what-is-set

> Owner, 2026-12-17 — as understood: on a phone the filters set in the panel show as chips; the list of people was cut
> because the control is split in two, so it takes the whole control's width; the date opens another drawer.

```
[⌕ Cari …                      ] [⚲ Filter 2]
(Dari · Toko Melati ×) (Dibuat · Semua tanggal ×)    ← each taken off from here, the sheet shut

the sheet        [ ☺ Dibuat oleh ⌄ │ Siapa saja      ]
                 [ Ani                               ]   ← the list as wide as the two together
                 [ Budi Santoso                      ]
```

| | |
| --- | --- |
| the chips | `FilterBar applied` — the line Product Discover has ([active-filters-are-a-line-of-chips-under-the-strip](context_decision.md#active-filters-are-a-line-of-chips-under-the-strip)): the team, each tag, the person under their role, the date. ⚠ mine: the search is not one, as it is on screen already; the 7 days the list opens on are not one either |
| a desktop | no chips: the strip shows every filter itself |
| the people | `PersonFilterSelect panelFillsGroup` — the list takes the width of the nearest `data-filter-group` |
| the date | `DateRangePicker sheetOnPhone`: a drawer from the bottom over the filter sheet; a pick closes it and leaves the sheet open |
| **what it changes** (HARD RULE 11) | [a-phone-filter-opens-from-the-bottom](batches_decision.md#a-phone-filter-opens-from-the-bottom) kept the date's drawer out of a filter sheet, so as not to open one over another. The owner asked for exactly that here |
| pinned by | *Pages/Warehouse/Inventories/Restock/List/Filters*: `Phone — the set filters as chips`, `Desktop — no chips, the strip shows them`, `Phone — the people list as wide as the control`, `Phone — the date in a drawer of its own`; *Components/Pickers/PersonFilterSelect*: `The List Fills Its Group` |

## an-accepted-row-has-no-print-button

> Owner, 2026-12-17 — as understood: on the warehouse's restock list, *Cetak* need not stand on an accepted row from the start.

```
                                           was                    now
#506  Dalam Perjalanan          [Tandai Tiba] ⋯        [Tandai Tiba] ⋯
#502  Tiba                           [Terima] ⋯             [Terima] ⋯
#503  Diterima                        [Cetak] ⋯                      ⋯  → Ubah Tag · Cetak · Koreksi Jumlah Terima
```

| | |
| --- | --- |
| the row | *Diterima* has no step button, as *Hilang* has none: the crew's work on it is done. The ⋯ alone; a phone's card holds none ([the-phones-restock-card-is-held-to-select](#the-phones-restock-card-is-held-to-select)) |
| where *Cetak* is | ⚠ mine: in the row's ⋯, as it was beside the button; the restock's page and the ticked rows' *Cetak Label* are untouched |
| whose | everyone who read it before — the crew, and a monitoring team |
| test ids | the ⋯'s item is `restock-action-labels-<id>` (no `-menu` after it: it is no longer the button's twin) |
| **what it changes** (HARD RULE 11) | the restock row of [a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) (*Cetak* on *Diterima*), and *on the list's row* in [print-is-the-labels-action](#print-is-the-labels-action) and [labels-print-from-arrived](#labels-print-from-arrived) — the row's ⋯ now |
| pinned by | *Pages/Warehouse/Inventories/Restock/List/Received Count*: `An accepted row — no button, Print and the correction in the ⋯`, `A monitor — Print, no correction` |

## the-list-corrects-a-received-count-from-its-menu

> Owner, 2026-12-17 — as understood: *Koreksi Jumlah Terima* is in the restock list's ⋯ too, if it can be.

```mermaid
sequenceDiagram
  actor A as the warehouse's Owner or Admin
  participant L as the restock list
  participant S as the server
  A->>L: ⋯ on a Diterima row, Koreksi Jumlah Terima
  L->>A: the form at once — the restock's card, a skeleton for its lines
  L->>S: RestockRequestDetail
  S-->>L: the lines, each with its batch, what it still holds, the racks
  L->>A: the lines, the first count ready to type over
  A->>L: the real counts, a reason, confirm
  L->>S: RestockReceivedCountCorrect
  S-->>L: corrected — the form closes, the list reads again
```

| | |
| --- | --- |
| who and when | as on the restock's page: *Diterima* only; the receiving warehouse's Owner or Admin, and Root. Staff and a monitoring team do not see the item |
| the form | the same one, over the list — nobody leaves it. Its lines need facts only the restock's detail carries, so they are read **when the form opens**, never for every row |
| while they are read | ⚠ mine: the restock's card, a skeleton for the lines, *—* for the units, *Simpan* off, the focus in the dialog. Refused, the server's words stand where the lines would |
| always the newest | the lines are the server's answer since the form opened, never an earlier visit's — a count is corrected against what is true now |
| the transfers | ⚠ mine: not here — asked about the restock list only |
| pinned by | *Pages/Warehouse/Inventories/Restock/List/Received Count*: `The form opens at once, its lines once they are read`, `Corrected from the list`, `The restock cannot be read — said in the form`, `Staff — Print, no correction`, `Desktop — the form gives the focus back to the ⋯`, `Phone — on the restock's page, not the card` |

**Conflict with a business decision** (recorded here, not in `docs/business`):
[the-received-count-prototype-is-accepted](../../business/inventory/adjustment_decision.md#the-received-count-prototype-is-accepted)
says the action sits in the header of the restock's page, *never in list rows*. On the restock list it is now in a row's ⋯ as
well; who may correct, the form, the confirm and the result are that decision's, unchanged.

✅ **Built 2026-12-19 (backlog #479) — the row's *N missing* counts the correction too.** [restock.md given 86](../../acceptances/inventory/restock.md#correct-from-the-list) (*missing items shown on its row*) was red: after 10 → 8 from the ⋯ the list read again but the row showed no missing, since only the detail carried `missing_by_correction`. `RestockRequestList` now fills it on an accepted row's lines — units only, one grouped statement per page ([rpc.md](../../services/inventory_service/rpc.md#restockrequestlist--a-corrected-lines-units-under-the-rows-kurang-built-2026-12-19-backlog-479)) — so the row's *kurang N* adds them to the door's, as [a-wrong-stock-in-is-a-received-count-correction](../../business/inventory/adjustment_decision.md#a-wrong-stock-in-is-a-received-count-correction) puts them under the restock's existing *Kurang*. Pinned by `Corrected from the list` (*1 missing* → *3 missing*) and `TestRestockRequestList_ACorrectedRowCountsTheUnitsUnderKurang`.

## the-put-away-quantity-fills-its-row-on-a-phone

> Owner, 2026-12-18 — as understood: on a phone the put-away's number stretches across its row.

```
[A-01-1 ▾                              ]
[ −               9               + ]  🗑
```

| | |
| --- | --- |
| the row | on a phone the rack picker has a line of its own, and the quantity the one under it: from the picker's left edge to the bin, its − and + at the two ends ([the-steppers-sit-at-the-ends-on-a-phone](context_decision.md#the-steppers-sit-at-the-ends-on-a-phone)) |
| which width | the line card's own (`layout === "stack"`), not the window's — the same switch as its sections ([a-phones-card-holds-no-cards](context_decision.md#a-phones-card-holds-no-cards)) |
| side by side | unchanged: `boxed`, as wide as what it holds ([the-terima-put-away-row-is-md](#the-terima-put-away-row-is-md)) |
| where | Terima of a restock and of a stock transfer, one component (`features/receiving/PlacementPanel`) |
| ⚠ asked, not answered | whether the quantity also fills its row on a desktop; whether *Terima Retur*'s product card takes the phone's sections |
| pinned by | *Pages/Warehouse/Inventories/Restock/Accept/PutAway*: `Phone · the quantity fills its row` |

## the-door-charge-is-a-grey-cod-badge-under-the-status

> Owner, 2026-12-19 — as understood, while the custom shipment list got its freight: on the warehouse's restock list the
> freight shows only when the warehouse paid it — the amount alone, a tooltip saying the warehouse paid — as a grey badge
> named COD.

```
 Status
 [Tiba]
 [COD Rp 5.000]   ← hover: Dibayar oleh gudang
```

| | |
| --- | --- |
| when | the restock's door charge paid by the warehouse is above 0; otherwise no badge, and no "no charge" wording |
| the badge | grey, *COD {amount}* — not *Ongkir COD* — under the status badge, inside `IconHint` |
| where | the warehouse's restock list only |
| pinned by | *Pages/Warehouse/Inventories/Restock/List/Rows*: the door charge under the status |

## the-restock-product-dialog-names-its-restock

> Owner, 2026-12-19 — as understood: the product dialog carries its record's identity, on the restock lists too.

| | |
| --- | --- |
| what | `RestockItemsCell` passes `RestockIdentityCard` as the dialog's `identity` — the selling team's list and the warehouse's |
| the rule | [a-product-dialog-names-its-record](context_decision.md#a-product-dialog-names-its-record) |
| pinned by | *Pages/Warehouse/Inventories/Restock/List/Rows*: `Products dialog — names its restock` |

🔄 *(2026-12-21)* **The title names the restock; the card is gone** ([a-product-dialog-is-titled-by-its-record](context_decision.md#a-product-dialog-is-titled-by-its-record)).

## the-label-page-counts-its-records-in-a-badge

> Owner, 2026-12-19 — as understood: the label page is like the accept page — its act at the foot of the screen, its
> heading sticky — and the number of transactions becomes a badge.

```
 ‹ Label  [3 Restok]                          27 label · 27 kertas  [🖨 Cetak]     ← sticks at the top
```

| | |
| --- | --- |
| several records | the title is *Label*; *3 Restok* / *3 Transfer* is a grey badge. One record keeps its own title, *Label · Restok #503*, and its status |
| the title's row | sticks at the top of the scroll, as Terima's |
| on a phone | Cetak across the foot of the screen, how many will print over it ([a-foot-button-takes-the-tab-bars-place](context_decision.md#a-foot-button-takes-the-tab-bars-place)) |
| ⚠ my reading | *the number of transactions* is the one in the title, not a count on the Cetak button |
| where | the restocks' and the stock transfers' label pages — one body, `features/labels/LabelsView` |
| pinned by | *Pages/Warehouse/Inventories/Restock/Labels*: `Mobile`, `Restocks`; *…/Transfers/Labels* |

## the-selling-restock-list-reads-as-the-warehouses

> Owner, 2026-12-21 — as understood: the selling team's restock list, on a desktop, reworked point by point toward the
> warehouse's list — a subtitle, the number first, the warehouse as a pill, the lesser filters behind the Filter button.

```
Restok                                                          [⇩ Ekspor] [＋ Restok Baru]
Restok yang dibeli tim ini dari supplier, dikirim ke gudang untuk diterima.
[🔍 Cari …                              ] [Gudang ▾] [Pemasok ▾] [⚲ Filter 2]
  (Tag: Barang kurang ×) (Dibuat oleh: Ani ×)                         Reset
      Referensi        Pemasok              Gudang           Produk …      Tag
#503  INV/2026/09/… ⧉  PT Sumber Makmur (+1) (🏭 Gudang Pusat) SKU-… +2     (+)  ← a round + while it has none
```

| | |
| --- | --- |
| under the title | one line on what the list is ([a-phone-subtitle-is-one-short-line](context_decision.md#a-phone-subtitle-is-one-short-line) on a phone) |
| the first column | the restock's number, under an empty heading; the row opens it (`ROW_OPENS`) |
| the warehouse | a [`TeamPill`](../../../frontend/src/components/entity/TeamPill.tsx) — its icon and name; a click opens its card in a popover, never the restock |
| the supplier | the first line's, then the others as a small grey *+n* circle, what it counts in its tooltip; none set reads *Supplier belum diset*; a deleted supplier or store is a warning icon, not a badge |
| the products | the dialog with pictures, titled by the restock ([a-product-dialog-is-titled-by-its-record](context_decision.md#a-product-dialog-is-titled-by-its-record)) |
| behind Filter | Tag, Dibuat oleh, Diterima oleh (`FilterMore`); what is set shows as chips under the strip, and Reset is always there, disabled while nothing narrows |
| the tag filter | the multi-select it was, every tag shown — no *+n*; an empty one dashed and faded |
| pinned by | *Pages/Selling/Inventories/Restock/List/Rows*, `/Filters`, `/Tags` |

## a-restock-pile-card-reads-count-then-badges

> Owner, 2026-12-21 — as understood: in the summary the word *transaksi* is small after the count, and the pieces and the
> value are badges under it.

```
┌ Dalam Perjalanan ───────┐
│ 6 transaksi             │   ← the count large, the word small
│ [▦ 172 pcs] [Rp 4,2 jt] │   ← two badges
└─────────────────────────┘
```

| | |
| --- | --- |
| applied | every pile card of the selling restock list's statistics (`RestockSummary`) |
| pinned by | *…/Restock/List/Statistics* |

## a-phone-selling-restock-card-mirrors-the-warehouses

> Owner, 2026-12-21 — as understood: on a phone the selling team's restock is the warehouse's card with the selling team's
> facts: its number and its status lead, the order id where the status was; actions open by holding.

```
╭────────────────────────────────────────────╮
│ #1001 [Dalam Perjalanan] [kurang 2]  29 Okt │
│ INV/2026/10/1001 ⧉           Rp 2.080.000   │   ← the order id, copyable, no label; the value
│ 🏭 Gudang Pusat                  👤 Ani     │
│ [JNE] JNE Reguler             [1 supplier]  │
│       JNE0123456789 ⧉         [3 produk]    │
│                               [64 pcs]      │
│ (Promo) (Barang kurang) +1 lainnya          │
╰────────────────────────────────────────────╯
👆 Ketuk kartu untuk membuka, tahan untuk aksi     ← at the left, after a finger icon
```

| | |
| --- | --- |
| the code | `pages/restock-selling/components/SellingRestockPhoneBlock` |
| no order id | the value alone on the second line |
| 🔄 replaces | [a-phone-restock-is-four-lines](#a-phone-restock-is-four-lines) |
| pinned by | *…/Restock/List*: `Mobile`; *…/List/Tags*: the phone's chips |

## a-phone-restock-card-opens-its-acts-when-held

> Owner, 2026-12-21 — as understood: on the selling team's phone the actions open by holding the card.

```mermaid
flowchart LR
  C["the selling restock's card"] -->|"a tap"| D["the restock's page"]
  C -->|"held"| S["its acts, a sheet from the bottom"]
```

| | |
| --- | --- |
| the card | no ⋯ on it; the hint over the cards says both |
| the sheet | the ⋯'s items as they were (`SellingRestockRowSheet`, `restock-menu-<id>`), mounted beside the card so a click in it never reaches the card |
| why not the warehouse's tap-to-pick | nothing is picked on this list ([a-phones-selectable-card-is-tapped-to-pick-and-held-to-open](context_decision.md#a-phones-selectable-card-is-tapped-to-pick-and-held-to-open)) |
| pinned by | *…/Restock/List/Actions*: `Phone: a hold opens the same items as a sheet` |

## a-phones-restock-acts-are-drawers

> Owner, 2026-12-21 — as understood: on a phone the notes, the cancel, the mark-lost, the record-resolution and the refund
> open as drawers, and so does any act still left as a dialog.

| | |
| --- | --- |
| a drawer | from the bottom, as tall as its content up to most of the screen; what is typed keeps it open, as the dialog's did |
| which | Catatan (the list's), Batalkan Restok, Tandai Hilang (`ConfirmDialog` `sheetOnPhone`), Catat Resolusi's types, the refund |
| a desktop | unchanged: dialogs and a menu |
| pinned by | *…/Restock/List/Notes*: the phone story; *…/Restock/Detail/Resolutions*: `Phone — its own tab, Record and Settle at the foot` |

## a-restock-cancel-warns-it-cannot-be-undone

> Owner, 2026-12-21 — as understood: the cancel's warning goes under the restock's identity card.

```
┌ Batalkan Restok #501 ───────────────────── × ┐
│ ╭ ▤ JNE0123456789 ⧉        [Dalam Perjalanan] ╮│
│ ┌ ⚠ Restok yang dibatalkan tidak bisa dikembalikan ┐│  ← grey ground, the warning icon
│ │   Pastikan restok ini memang benar-benar batal.  ││
│ Apakah uangnya kembali? *  [💰 Ya] [⏳ Tidak]  │
│ Status berubah  [Dalam Perjalanan] → [Dibatalkan] │
└────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the warning | under the identity card, on a grey ground with the warning icon, as Tandai Tiba's check-first |
| the money | two cards, each its icon; a picked one is tinted and the pointer is a hand |
| the order | the card, the warning, the money, then the status move ([a-status-move-says-from-what-to-what](#a-status-move-says-from-what-to-what)) |
| 🔄 replaces | the *will be checked* warning of [a-restock-cancel-warns-it-will-be-checked](#a-restock-cancel-warns-it-will-be-checked) |
| pinned by | *…/Restock/List/Actions*, *…/Restock/Detail/Actions*: `Cancel, no check warned` |

## a-status-move-says-from-what-to-what

> Owner, 2026-12-21 — as understood: an act that changes the restock's status says from which to which.

| | |
| --- | --- |
| the line | *Status berubah*, the restock's badge now → the badge it will have |
| where | Batalkan Restok and Tandai Hilang, under the identity card |
| pinned by | *…/Restock/Detail/Actions*: `restock-cancel-status-from` / `-to` |

## a-restocks-title-is-its-number

> Owner, 2026-12-21 — as understood: on a desktop the heading is the id too; the order id and the resi are copy pills under
> it, over the products.

```
←  Restok #1001  [Dalam Perjalanan] [kurang 1]                [✎ Ubah] [⊘ Batalkan] …
(🧾 INV/2026/10/1001 ⧉) (▥ JNE0123456789 ⧉)
```

| | |
| --- | --- |
| the title | *Restok #1001* on every width and on both sides' pages (`RestockTitleRow`) |
| the references | [a-detail-shows-its-references-as-pills](context_decision.md#a-detail-shows-its-references-as-pills) |
| 🔄 replaces | [the-title-is-the-reference-alone](#the-title-is-the-reference-alone) |
| pinned by | *…/Restock/Detail/Header*: `Led by its number`, `No order ID, the resi alone` |

## the-paying-account-is-an-identity

> Owner, 2026-12-21 — as understood: the account the payment came from is drawn as an identity.

```
Pembayaran
┌──────────────────────────────────────────┐
│ [🏦]  BCA Operasional                     │
│       [BCA] •••7890                       │
└──────────────────────────────────────────┘
```

| | |
| --- | --- |
| the card | [`AccountCard`](../../../frontend/src/features/financialAccount/AccountCard.tsx): its kind's icon in a tile, the name, the provider and the number's last four |
| its ground | grey on a white section; white inside a grey timeline step |
| pinned by | *Features/FinancialAccount/AccountCard* |

## the-selling-restock-puts-the-payment-over-the-delivery

> Owner, 2026-12-21 — as understood: on the selling team's restock page Pembayaran sits over Kiriman.

```
desktop, the right column        before          now
                                 Kiriman         Pembayaran
                                 Pembayaran      Ongkir COD
                                 Ongkir COD      Kiriman
                                 Tag             Tag
```

| | |
| --- | --- |
| the order | `SELLING_ORDER`: products, resolutions, payment, courier, delivery, tags, note, timeline |
| Ongkir COD | between them ([the-ongkir-cod-sits-over-the-delivery](#the-ongkir-cod-sits-over-the-delivery)) |
| pinned by | *…/Restock/Detail/Layout* |

## the-ongkir-cod-sits-over-the-delivery

> Owner, 2026-12-21 — as understood: on a desktop Ongkir COD sits above Kiriman.

| | |
| --- | --- |
| where | the right column, under Pembayaran and over Kiriman — the selling team's page |
| a phone | [the-phones-ongkir-cod-leads-the-delivery-tab](#the-phones-ongkir-cod-leads-the-delivery-tab) |

## the-phones-payment-is-its-own-tab

> Owner, 2026-12-21 — as understood: on a phone Pembayaran is a tab of its own, its figures bigger; the who-paid line under
> the charge is dropped there.

```
[Produk] [Resolusi] [Pembayaran] [Kiriman] [Tag] [Catatan] [Riwayat]
Pembayaran
  [🏦] BCA Operasional                  ← the-paying-account-is-an-identity
  Produk            Rp 1.950.000         ← a size up
  Ongkir              Rp 130.000
  Total             Rp 2.080.000         ← two sizes up
```

| | |
| --- | --- |
| the tabs | the warehouse page's shape (the-phones-warehouse-restock-is-in-tabs); Resolusi right after Produk, on a problem restock |
| the figures | a size up; the total two |
| dropped on a phone | the line saying who owes the door charge to whom (*Dibayar oleh Gudang Pusat saat paket …*) |
| pinned by | *…/Restock/Detail*: `Mobile`; *…/Detail/Layout*: `Phone · one tab at a time` |

## the-phones-ongkir-cod-leads-the-delivery-tab

> Owner, 2026-12-21 — as understood: on a phone Ongkir COD is formatted as the other facts and comes first.

| | |
| --- | --- |
| where | no tab of its own: Kiriman's FIRST fact, drawn as the others are (`RestockFacts` `courierChargeFirst`) |
| pinned by | *…/Restock/Detail/Layout* |

## the-selling-products-phone-line-is-drawn-as-the-warehouses

> Owner, 2026-12-21 — as understood: on a phone the products card — arrived, good, broken and the rest — looks like the
> warehouse's restock page.

| | |
| --- | --- |
| a line | the product at the top, then the counts as the warehouse's line draws them (`ProductsPanel`, its phone line) |
| pinned by | *…/Restock/Detail/Products* |

## the-resolutions-are-a-timeline-over-their-buttons

> Owner, 2026-12-21 — as understood: the resolutions are listed over the buttons, as a timeline like the notes; the buttons
> are md; Catat Resolusi carries a chevron; its panel is narrower on a desktop; on a phone *Catat* and *Selesai* stick at
> the foot of the screen.

```
desktop                                                      phone
Resolusi                                    [⇣ Terbaru]      [⇣ Terbaru | ⇡ Terlama]
● 21 Des 10:12  👤 Ani                                       ● …
┌ [Kirim Ulang] … ┐                                          ┌ … ┐
● 20 Des 09:02  👤 Ani                                       …
┌ [Refund] … ┐                                              ┌──────────────┬──────────────┐
        [📦 Catat Resolusi ⌄] [✓ Tandai Selesai]             │ 📦 Catat     │ ✓ Selesai    │  ← at the foot
                                                             └──────────────┴──────────────┘
```

| | |
| --- | --- |
| a step | its type's icon, its date and who recorded it (`TimelineHead`), then a grey card — the type, the note, what it moved ([a-timelines-transaction-is-an-identity-card-under-its-note](context_decision.md#a-timelines-transaction-is-an-identity-card-under-its-note)) |
| the order | [a-timeline-reads-newest-first](context_decision.md#a-timeline-reads-newest-first) — the toggle shows once there are two |
| the buttons | under the list, `md`; Catat Resolusi a menu with a chevron, as narrow as its words (18rem), each hint wrapping under its name |
| a phone | *Catat* and *Selesai* split the foot of the screen; Catat opens its types as a drawer |
| pinned by | *…/Restock/Detail/Resolutions* |

## the-settled-mark-is-one-line

> Owner, 2026-12-21 — as understood: the settled alert, simpler.

```
✓ Selesai  oleh Ani Rahayu · 21 Des 22:05        ← one line; what settling did is its hover
```

| | |
| --- | --- |
| the line | the check and *Selesai* in the success tone, who and when after them |
| pinned by | *…/Restock/Detail/Resolutions*: `Mark settled — the problem tags come off, Catat Resolusi stays` |

## the-settle-dialog-says-what-it-does

> Owner, 2026-12-21 — as understood: a new design for Tandai Selesai.

```
Tandai Restok #503 Selesai?
╭ ▤ SCP5544332211 ⧉                          [Diterima] ╮
Resolusi tercatat
┌ [Refund] ×1 · Rp 65.000 ┐
└ [Kirim Ulang] ×1        ┘
Yang terjadi
🏷 Tag dilepas  [🔒 Barang kurang] [🔒 Barang rusak]
☰ Restok keluar dari daftar masalah
＋ Resolusi berikutnya masih bisa dicatat
⚠ 1 kiriman ulang masih dalam perjalanan · Gudang tetap menerimanya saat tiba.
```

| | |
| --- | --- |
| the parts | the restock's card; what was recorded, per type with its count (a refund's sum); what settling does, a line per effect with its icon |
| the warnings | grey, as the cancel's: nothing recorded — *settled with none*; a reshipping still on its way |
| a lost restock | *keluar dari tab Hilang* instead of the problem list |
| pinned by | *…/Restock/Detail/Resolutions*: `Mark settled …`, `Settle with none` |

## the-list-notes-dialog-adds-under-its-notes

> Owner, 2026-12-21 — as understood: the list's notes dialog reads as the restock pages' Catatan — the box to add a note
> under the notes — with no Tutup button.

```
┌ Catatan Restok ───────────────────────── × ┐
│ ● 29 Nov 13:05  Ani Rahayu                   │   ← oldest first
│   [ Untuk promo 10.10 · Penjual ]            │
│ ● 30 Nov 09:12  Budi Santoso                 │
│   [ Kardus penyok … · Gudang ]               │
│ ┌──────────────────────────────────────────┐ │
│ │ Contoh: Kardus penyok di sudut, isi aman │ │   ← the box under them
│ └──────────────────────────────────────────┘ │
│                         [+ Tambah Catatan]   │
└──────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the dialog | `RestockNoteTimeline addBelow`: oldest first, the box under them; the × closes it, no Tutup |
| a phone | a drawer ([a-phones-restock-acts-are-drawers](#a-phones-restock-acts-are-drawers)) |
| 🔄 changes | the popup that kept the last note on top, in [the-restock-pages-notes-read-like-a-chat](#the-restock-pages-notes-read-like-a-chat) (2026-12-19) |
| pinned by | *…/Restock/List/Notes* |

## the-warehouse-list-opens-the-notes-too

> Owner, 2026-12-21 — as understood: the warehouse's restock list opens a restock's notes from its row as the selling one
> does.

| | |
| --- | --- |
| the item | *Catatan* in the row's ⋯, after Ubah Tag, in every status and for a monitor too — notes are there to read |
| a consequence | a row with no other act now has a ⋯ holding *Catatan* alone |
| pinned by | *Pages/Warehouse/Inventories/Restock/List/Actions*, `/TagEdit` |

## the-product-popup-adds-a-count-and-shows-what-is-picked

> Owner, 2026-12-22 — as understood, on the restock form's product popup: the search has its icon; a pager over a known
> total numbers its pages; *Masuk* reads *Ongoing*; the SKU copies; the confirm reads *Tambahkan n*, the number in a circle;
> nothing found is the empty hint with its icon; *Kosongkan* becomes *Lihat n Dipilih*, opening the ticked products without
> search or pager, sized to them, with Reset and Ubah (something unticked) or OK (nothing changed).

```
┌ Pilih Produk ─────────────────────────────────────────────── × ┐
│ [⌕ Cari produk                                              ]  │
│     Produk                             Ongoing   Siap          │
│ ☑ [img] Beras 5kg   SKU-01 ⧉                6      3           │
│                                         ‹ 1 [2] 3 … 9 ›        │
│ [ Lihat 2 Dipilih ]                     [Batal] [Tambahkan ②]  │
└────────────────────────────────────────────────────────────────┘
 Lihat 2 Dipilih →  ┌ Produk Dipilih ─ × ┐   the ticked rows, no search, no pager
                    │ ☑ Beras 5kg …      │
                    │ [Reset]    [Ubah]  │   Ubah once one is unticked, else OK
```

| | |
| --- | --- |
| the pager | [a-pager-with-a-total-numbers-every-page](context_decision.md#a-pager-with-a-total-numbers-every-page) |
| Lihat n Dipilih | on the foot's left, away from the other two; off with nothing ticked. Its window's Reset sits left of OK on a desktop; on a phone both share the width, outlined |
| a phone | a list, a tap picks, no Batal ([a-phones-pickers-are-drawers](context_decision.md#a-phones-pickers-are-drawers)); *Lihat n Dipilih* and *Tambahkan n* half the foot each |
| where | `ProductPickerShell` — one shell, so every product popup has it |
| pinned by | *Components/Products/ProductPickerShell*, *…/OwnProductPicker*; *…/Restock/Form/Products* |

## the-supplier-popup-picks-a-supplier-then-its-store

> Owner, 2026-12-22 — as understood, on the restock form's supplier popup: its tabs become chips; its pager only ‹ ›; a pick
> is a tick; it is wider; the stores are a badge on a supplier; each side its own ground; the search belongs to the
> suppliers; the picked supplier heads its stores as an identity; a store is an identity — its marketplace's logo (an icon
> when there is none, another for bought directly), its name, its marketplace as a badge; *Hubungkan* reads *Gunakan
> Supplier*. Then: the store side not blue — greys only; the popup titled *Supplier Default*; the picked border even.

```
┌ Supplier Default ─────────────────────────────────────────────────────── × ┐
│ [Supplier Saya 4] [Supplier Lain 13]          ┌ [🏪] Toko Cahaya        ┐  │
│ [⌕ Cari supplier                       ]      │      Tim Ani            │  │
│ ┌ (✓) Toko Cahaya  Tim Ani     [2 toko] ┐    │ (✓) [S] Cahaya Official │  │  stores, a shade lighter
│ └───────────────────────────────────────┘    │         [Shopee]        │  │
│ ( ) Toko Banyak  Tim Budi      [1 toko]       │ ( ) [⌂] Dibeli langsung │  │
│                                   ‹ ›         └─────────────────────────┘  │
│                                           [Batal] [Gunakan Supplier]       │
└────────────────────────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the grounds | two greys, never a hue: the suppliers a shade darker, the stores lighter |
| the pick's line | drawn inside the card, so a picked card's border has the same thickness on every side |
| the pager | the arrows alone ([a-pager-with-a-total-numbers-every-page](context_decision.md#a-pager-with-a-total-numbers-every-page)); a new search or tab starts it over |
| a phone | two steps in a drawer ([a-phones-pickers-are-drawers](context_decision.md#a-phones-pickers-are-drawers)) |
| where | `SupplierChannelPicker` — every supplier popup |
| pinned by | *Components/Pickers/SupplierChannelPicker*, *…/SupplierChannelPickerTabs* |

## the-top-supplier-is-every-products-default

> Owner, 2026-12-22 — as understood: the badge *Ikut semua supplier* and its button become *Default* — the supplier picked
> at the top is the default for every product, said there; the supplier boxes' borders all one colour; the rules run the
> card's full width, the products on a grey ground, each product lighting up under the pointer. Then: *Default ke semua
> produk* is *Default* alone, and so is *Pakai default*.

| | |
| --- | --- |
| the top | the Produk card's supplier box carries a *Default* badge; each line that follows it is marked *Default* |
| the boxes | one border, the fields' own (`border`) — they had three greys |
| the lines | on grey, edge to edge; a line lights up under the pointer — asked for here, though a line opens no record ([a-row-that-opens-its-record-lights-up](context_decision.md#a-row-that-opens-its-record-lights-up)) |
| pinned by | *…/Restock/Form/Supplier*, `/Products` |

## a-line-shows-its-total-and-a-note-on-request

> Owner, 2026-12-22 — as understood: the *Rp* of a line's total was not visible; the SKU copies; the count is drawn as
> Terima's; *Rp n / pcs* under the total goes; a line's note sits under *Dibeli dari*, labelled *Catatan produk*, its box
> not there from the start but opened by a text button — and it can be added and removed.

```
 [img] Beras 5kg  SKU-01 ⧉                      [ −    10    + ]    Rp 650.000
 Dibeli dari  [ Toko Cahaya · Shopee      ⌄ ]  Default
 + Catatan produk                               ← a text button; opened:
 Catatan produk                        Hapus
 [ Contoh: stok lebih                        ]
```

| | |
| --- | --- |
| the count | one box, − and + inside it at its two ends ([a-count-at-the-door-is-a-box-across-the-form](#a-count-at-the-door-is-a-box-across-the-form)) |
| the note | open from the start only when it holds something or must (a product added after the box arrived); *Hapus* at the label's end empties and shuts it |
| pinned by | *…/Restock/Form/Products*, `/Payment`, `/Edit` |

## the-resi-is-a-drop-field

> Owner, 2026-12-22 — as understood: the resi can be dragged and dropped — a field across the form at a set height, a cloud
> icon, *Upload resi* and *Unggah file resi* under it; once uploaded, the file's name inside the field in place of those
> words, never a card of its own; its × inside too; a preview in the field, opening the file in another tab. Then: the box
> answers the pointer and a file dragged over it. This will go to other upload forms, but not all of them.

```
┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐      ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
            ☁                            [img] resi-jne.jpg           ✕
       Upload resi                             Buka di tab baru ↗
     Unggah file resi
└ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘      └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
```

| | |
| --- | --- |
| how | [`FileDropField`](../../../frontend/src/components/inputs/FileDropField.tsx), through `ReceiptDropField` (`ReceiptUpload`); one height in both states; a pointer over it darkens the ground a step, a file dragged over it turns the box the main tone |
| refused | [a-file-is-refused-on-the-field](context_decision.md#a-file-is-refused-on-the-field) |
| 📝 note | other upload forms take it later — the owner names which; not every upload becomes one · 🔄 2026-12-23: which ones so far, [an-upload-the-owner-names-is-a-drop-box](context_decision.md#an-upload-the-owner-names-is-a-drop-box) |
| pinned by | *Components/Inputs/FileDropField*; *…/Restock/Form/Helpers*, `/Edit` |

## the-restock-note-grows-as-it-is-written

> Owner, 2026-12-22 — as understood: the restock's note is too small, with no answer of the owner's; and the courier
> field's text a little bigger.

| | |
| --- | --- |
| the note | six rows to start, growing with what is written to a cap, then it scrolls — the agent's answer, accepted with the form |
| the courier | its field's text a size up |
| pinned by | *…/Restock/Form/Payment* |

## the-restock-form-on-a-phone-keeps-buat-at-the-foot

> Owner, 2026-12-22 — as understood, on the restock form's phone: the supplier popup, the product popup and every other
> select become drawers; Buat Restok and what it waits for stay at the bottom; the supplier is a card apart from the
> products.

| | |
| --- | --- |
| the cards | the supplier its own card over the products, which keep theirs |
| the foot | Buat Restok and its ready line at the screen's foot, wherever the page is scrolled ([a-phone-pages-main-act-is-the-big-button-at-the-foot](context_decision.md#a-phone-pages-main-act-is-the-big-button-at-the-foot)) |
| the pickers | [a-phones-pickers-are-drawers](context_decision.md#a-phones-pickers-are-drawers) |
| pinned by | *…/Restock/Form*: `Mobile` |

## kirim-ulang-is-the-restock-forms-shape

> Owner, 2026-12-22 — as understood, on the reshipping form: three parts, as the restock form; the title *Kirim Ulang*;
> under it the restock as a badge and *Barang bermasalah diselesaikan dengan kirim ulang dan akan dicatat sebagai resolusi
> di detail restok*; the opening line becomes *Barang bermasalah di restok dicatat secara default dan bisa disesuaikan*; a
> line's total under its price; a problem badge only on the line that had the problem; the warehouse select that could
> not close is fixed; the note bigger, the summary over it as the restock's without the shipping. On a phone the title and
> its line take the width, Pilih Produk under them.

```
 ← Kirim Ulang
   [Restok #503]  Barang bermasalah diselesaikan dengan kirim ulang …
┌ Produk ─────────────── [+ Pilih Produk] ┐ ┌ Kiriman ──────┐ ┌ Ringkasan ─────┐
│ [img] Beras 5kg  [rusak 2]              │ │ Gudang        │ │ 2 produk · 5 pcs│
│   [ − 2 + ]  Rp 65.000                  │ │ Kurir · Resi  │ │ Catatan         │
│              Rp 130.000                 │ └───────────────┘ │ [ Catat ]       │
└─────────────────────────────────────────┘                   └────────────────┘
```

| | |
| --- | --- |
| the lines | added from the product picker, several at once, as the restock form's — on grey, edge to edge |
| a phone | Catat and its ready line at the screen's foot |
| pinned by | *…/Restock/Reshipping Form*: `Default`, `Mobile`, `/Lines`, `/States`, `/Record` |

## kirim-ulang-has-one-main-supplier

> Owner, 2026-12-22 — as understood: a reshipping carries one supplier, so the form asks for one *Supplier Utama*, its
> choices only the suppliers on the restock, and only their stores. The store the server does not save: the backend is to
> be asked why — it should count in the statistics and show on the detail — and told that, though the server could decide
> it, the screen takes the default, lets it be changed, and holds it to the restock's suppliers. If the store turns out
> unused, it leaves the form.

| | |
| --- | --- |
| the choices | `SupplierChannelPicker only` — the restock's suppliers, each with only the stores its lines name |
| the opening | the supplier every line names, with its store; lines that differ open it empty |
| the save | `supplierId` from the main supplier |
| ⚠ open | the store is sent nowhere the server keeps; until the backend answers, the step stays |
| pinned by | *…/Restock/Reshipping Form/Record*: `From the restock and back`; `/States` |

## a-reshipping-is-treated-as-a-restock

> Owner, 2026-12-23 — as understood: a supplier's reshipping is, for the people at the shelf, a restock: it is in the
> restock list, so Tandai Tiba, Terima, the tick box and the labels work on it as they do on a restock; the older dialogs
> it had follow.

```mermaid
flowchart LR
  R["a restock"] --> L["Restok Masuk — one table, the tab of its step"]
  S["a supplier's reshipping"] --> L
  L -->|"tick, Cetak"| P["one run of labels, both on it"]
  L -->|"Tandai Tiba"| T["ArriveBoxDialog — one dialog"]
  L -->|"Terima"| A["the restock's accept body"]
```

| | |
| --- | --- |
| Tandai Tiba | `ArriveBoxDialog`, the restock's own: the two cards for COD, the box to be checked, the status it will have. The slip's photo is shown and not kept — marked `arrivePhoto` (`dropped`) |
| the tick box | `restock-pick-in-<id>`; one still on its way has no labels, so its box is off |
| the labels | `?ids=502,in-902` — the restocks are one read, a reshipping its own call, marked `oneByOne` (`interim`) while one is on the print |
| on a phone | its card is the restock's (`BoxPhoneBlock`): a tap picks it, a hold opens it |
| its restock | the line under it reads *Restok #503*, without *untuk* |
| what it is in the data | still a custom shipment coming in, not a restock row: it has no price for the warehouse, no note, and its own number series |
| the words | *Kiriman ulang dari supplier* reads **Dikirim Ulang**; the code's *inbound* page is `pages/reshipping-detail` |
| 🔄 replaces | the reshipping's own dialogs and row of [the-tandai-tiba-dialog-shows-the-restock](#the-tandai-tiba-dialog-shows-the-restock)'s *not here* line |
| pinned by | *…/Restock/List/Reshipping*, `/Print` |

## a-reshippings-number-carries-its-kind

> Owner, 2026-12-23 — as understood, over four passes: a *Dikirim ulang* badge under the status reads poorly; the number
> keeps its #, the kind's icon follows it on the kind's colour, and a tooltip says *Dikirim ulang*.

```
 #506          a restock
 [#902 ↷]      a reshipping — hover: Dikirim Ulang
```

| | |
| --- | --- |
| spoken | *Dikirim ulang 902*, so the icon is not the only word for it |
| on a phone | the same pill on its card |
| in the selling team's parcels | the kind has a column there, so it is a badge like the other two |
| pinned by | *…/Restock/List/Reshipping*: `Incoming list — the reshipping parcels` |

## a-reshippings-page-is-its-readers-own

> Owner, 2026-12-23 — as understood: the page's name is reshipping, not inbound, and it follows the detail pages of the
> list it is opened from — the warehouse's restock page, the selling team's custom shipment page.

```
 the warehouse       ←  Kiriman Ulang #902 [Tiba]                       [✓ Terima] [🖨 Cetak]
                        (▥ JNT4455667788 ⧉)
                        Produk · Kiriman (from, for, courier, COD) · Tag · Riwayat
 the selling team    ←  Paket #901 [Dalam Perjalanan] [Dikirim Ulang]   [Ubah Resi] [Ubah Harga] …
                        Barang, priced · Ongkir · Paket · Tag · Riwayat
```

| | |
| --- | --- |
| the warehouse | sees no price, and Ongkir COD is a fact in Kiriman |
| the selling team | the parcel's page, its Ongkir a section ([the-parcels-page-puts-the-freight-in-a-section](custom_shipment_selling_decision.md#the-parcels-page-puts-the-freight-in-a-section)) |
| no Catatan | a reshipping keeps no note |
| on a phone | tabs; the acts at the foot of the goods |
| the address | unchanged: `/inventories/custom-shipments/in/:id` |
| pinned by | *Pages/Warehouse/Inventories/Restock/Detail/Reshipping*; *Pages/Selling/Inventories/Custom Shipments/Detail/Reshipping*, `/Tags` |

## the-restock-lists-columns

> Owner, 2026-12-24 — as understood, over several passes on the selling team's list: the parcel is a column of its own, the
> courier over its resi; the order id beside it; the warehouse before both and the supplier after the goods; the supplier's
> store name goes. Then the warehouse's list in the same order.

```
 selling    #    Gudang        Pengiriman     Order ID      Produk          Pemasok     Total  Status  Tag  Dibuat  Diterima  Aksi
            501  Gudang Pusat  [JNE]          INV/2026/… ⧉  2 produk · 15   PT Sumber …
                 [WH-01]       JNE0123… ⧉                   SKU-… +1

 warehouse  ☐ #  Dari          Pengiriman     Order ID      Produk                             Status  Tag  Dibuat  Tiba      Aksi
                 Toko Melati                                                                                 24 Des 09:12
                 [SL-01]                                                                                     oleh Rina
```

| column | holds |
| --- | --- |
| Gudang · Dari | [a-lists-team-is-its-name-over-its-code](context_decision.md#a-lists-team-is-its-name-over-its-code) |
| Pengiriman | the courier's badge, its resi under it, which copies |
| Order ID | alone, at the size of the row's text, and it copies |
| Pemasok | the supplier's name alone — its store was a second name for the same supplier. The warehouse's list has no supplier |
| Dibuat | the date, *oleh …* under it on the warehouse's list |

| | |
| --- | --- |
| why this order | the row is read as a parcel is handled: whose it is, what it came in, what it was ordered as, then what is in it |
| the same order | the transfers' ([the-transfer-lists-columns](warehouse_transfer_decision.md#the-transfer-lists-columns)), the custom shipments' ([the-warehouses-parcel-columns](custom_shipment_warehouse_decision.md#the-warehouses-parcel-columns)) and the returns' ([the-retur-lists-columns](returns_decision.md#the-retur-lists-columns)) |
| a phone | unchanged |
| pinned by | *Pages/Selling/Inventories/Restock/List/Rows*, *Pages/Warehouse/Inventories/Restock/List/Rows* |

## rincian-stands-beside-the-sum

> Owner, 2027-01-02 — as understood: *Rincian ›* moves from the card's name to beside what the value adds up.

```
before  ┌ Nilai transaksi  Rincian › ┐     now  ┌ Nilai transaksi ───────────┐
        │ Rp 1.175.000               │          │ Rp 1.175.000 ⧉             │
        │ barang + ongkir            │          │ barang + ongkir  Rincian › │
        └────────────────────────────┘          └────────────────────────────┘
```

| | |
| --- | --- |
| why | it opens how the sum is made, and that line is what names the sum |
| a phone | alone on that line, under the figure: two cards to a row leave no room for both |
| the other cards with a breakdown | unchanged — [a-breakdown-opens-from-rincian](context_decision.md#a-breakdown-opens-from-rincian) still puts it at the end of the card's name |
| pinned by | *Pages/Selling/Inventories/Restock/List/Statistics* |
