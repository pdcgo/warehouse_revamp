# Decisions — the warehouse order list

The owner's decisions about the **warehouse's order list** — the other end of `/orders`, a preview hidden in Storybook (`Pages/Warehouse/PickQueueNextPage`) until it is routed. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). These were recorded in
[technical/order/design_decision.md](../order/design_decision.md) first and moved here on 2026-10-02;
each old heading there now points here.

| decision | what it settles |
| --- | --- |
| [the-two-ends-are-two-screens](#the-two-ends-are-two-screens) | the warehouse keeps its old list — almost nothing on the seller's row is a fact a picker acts on — 🔄 the old list retired since, its screen is `/warehouse-orders` ([the-old-warehouse-list-is-retired](#the-old-warehouse-list-is-retired)) |
| [the-warehouse-row-is-the-old-systems-columns](#the-warehouse-row-is-the-old-systems-columns) | the warehouse list's row: created by, marketplace shop, AWB, qty, status, date, MP date — the deadline replaces the MP date's "ago" when there is one — 🔄 2026-12-04: the order's #id right of its box, Qty headed *Barang*, the shop its logo and name, no tag a dash ([the-order-id-is-right-of-the-box](#the-order-id-is-right-of-the-box), [the-quantity-column-is-barang](#the-quantity-column-is-barang), [a-shop-cell-is-its-logo-and-its-name](#a-shop-cell-is-its-logo-and-its-name), [no-tag-is-a-dash](#no-tag-is-a-dash)) — 🔄 2026-12-29: the columns are laid out as the restock list's — [the-warehouse-list-is-laid-out-as-the-restock-list](#the-warehouse-list-is-laid-out-as-the-restock-list) |
| [the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps) | the warehouse's tabs are Perlu konfirmasi, the four steps of Diproses and Semua — not the order's statuses; a row's badge says its tab's word — 🔄 a switched-off *Selesai dikemas* tab since ([the-packed-step-is-shown-ahead-of-its-status](#the-packed-step-is-shown-ahead-of-its-status)) — 🔄 2026-12-29: a Dibatalkan tab stands before Semua — [dibatalkan-is-a-tab-to-look-at](#dibatalkan-is-a-tab-to-look-at) — 🔄 2026-12-30: The tabs are Perlu konfirmasi, Pengambilan, Pengemasan, Selesai dikemas, Sudah diserahkan, Dibatalkan and Semua — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed) |
| [the-confirmed-step-reads-dikonfirmasi](#the-confirmed-step-reads-dikonfirmasi) | the CONFIRMED step is named "Dikonfirmasi", not "Perlu konfirmasi" |
| [the-warehouse-filters-by-team-marketplace-and-courier](#the-warehouse-filters-by-team-marketplace-and-courier) | search, date, seller team, marketplace, courier — and the shipment state only where parcels have been handed over |
| [a-warehouse-step-moves-by-the-old-systems-table](#a-warehouse-step-moves-by-the-old-systems-table) | the old system's transition table: skips forward allowed, back only to Dikonfirmasi and with a reason |
| [scanning-is-the-crews-hands](#scanning-is-the-crews-hands) | three scans — handover, find a parcel, validate the items — plus selection, bulk actions, labels and export — 🔄 2026-12-04: the handover scan has no *Ambil massal* switch, it always collects and hands over with one button ([the-handover-scan-is-always-a-mass](#the-handover-scan-is-always-a-mass)) — 🔄 2026-12-29: finding a parcel has no field, and the sounds are the warehouse's own files — [find-parcel-listens-to-the-scanner-alone](#find-parcel-listens-to-the-scanner-alone), [each-scan-answers-with-its-own-sound](#each-scan-answers-with-its-own-sound) |
| [the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen) | the action bar shows from the start; tick-only actions are off until a tick, and Export takes the filtered list when nothing is ticked (🔄 2026-12-02: Export is in the header's actions again, not the bar — [export-is-a-header-action](#export-is-a-header-action)) (2026-12-03: held — tried over the table's header and dropped, [the-bulk-actions-stay-above-the-table](#the-bulk-actions-stay-above-the-table)) (🔄 2026-12-03: no disabled buttons — with nothing ticked the bar is an instruction, [the-bulk-bar-instructs-until-a-tick](#the-bulk-bar-instructs-until-a-tick)) (🔄 2026-12-04: Export takes the filtered list ticked or not — [export-takes-every-row-the-filter-holds](#export-takes-every-row-the-filter-holds)) |
| [the-warehouse-row-fills-from-shop-and-user-by-ids](#the-warehouse-row-fills-from-shop-and-user-by-ids) | the row's shop and marketplace come from a new unscoped `ShopByIds`, its creator from `UserByIDs`, and `item_quantity` from the list |
| [the-filter-gains-seller-marketplace-and-courier](#the-filter-gains-seller-marketplace-and-courier) | `OrderListFilter` gains seller team, marketplace and courier; the shipment-state switch is dropped for the status tabs |
| [one-status-change-for-every-plain-move](#one-status-change-for-every-plain-move) | one `OrderStatusChange(order_ids, to, note)` for every plain move, many orders at once; cancel and return accept keep their own RPCs |
| [a-warehouse-prints-the-labels-of-orders-it-ships](#a-warehouse-prints-the-labels-of-orders-it-ships) | `OrderLabels(team_id, order_ids)` merges the labels of orders this warehouse ships into one PDF; access follows the order, nothing is shared — 🔄 the print page no longer opens the merged PDF: it reads each order's file with one id and records the print ([the-labels-print-through-the-browser](#the-labels-print-through-the-browser)) |
| [a-batch-move-saves-in-one-transaction](#a-batch-move-saves-in-one-transaction) | a batch status move saves in one transaction of four statements; refusals stay per order, a database failure moves nothing |
| [one-export-is-the-list-as-a-file](#one-export-is-the-list-as-a-file) | one `OrderExport(team_id, filter)` for both lists: the list's rows, the reader's columns, .xlsx, streamed with progress |
| [a-download-keeps-its-files-name](#a-download-keeps-its-files-name) | every private document downloads under its own name — the link carries it, the storage answers inline with it |
| [the-warehouse-order-list-is-accepted](#the-warehouse-order-list-is-accepted) | the new warehouse order list (PickQueueNextPage) is the design, with the scan gaps closed per the decisions | owner, as recommended | — |
| [scan-label-opens-the-pick-page](#scan-label-opens-the-pick-page) | a Scan Label button in the list header opens the scanned order's pick page | owner, as recommended | — — 🔄 it opens the one pick page with that order, at `/warehouse-orders/:id` ([the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders)) — 🔄 *Pindai Resi* in Indonesian since 2026-12-02 ([the-courier-label-is-resi](context_decision.md#the-courier-label-is-resi)) — 🔄 2026-12-29: it opens the pick as a dialog over the list — [ambil-pesanan-is-a-dialog-and-its-page-stays](warehouse_order_pick_decision.md#ambil-pesanan-is-a-dialog-and-its-page-stays) |
| [the-warehouse-list-has-a-returns-tab](#the-warehouse-list-has-a-returns-tab) | the new warehouse list carries a Returns tab after Handed Over | owner, as recommended | — 🔄 2026-12-05: no Retur tab any more — the returns are Retur's in Barang Masuk ([returns-are-handled-by-retur-not-the-order-list](#returns-are-handled-by-retur-not-the-order-list)) |
| [scan-label-stays-an-icon-on-a-phone](#scan-label-stays-an-icon-on-a-phone) | on a phone, Scan Label stays a one-tap icon; the other header actions fold behind ⋯ | owner, as recommended | — 🔄 2026-12-05: Receive a Return is no longer among them ([returns-are-handled-by-retur-not-the-order-list](#returns-are-handled-by-retur-not-the-order-list)) |
| [the-bulk-pick-list-prototype-is-accepted](#the-bulk-pick-list-prototype-is-accepted) | the bulk pick list from the Dikonfirmasi bar is accepted as drawn: Per Produk first, Per Pesanan, no status move, no print — 🔄 folded into the one pick page, which marks its orders picked by their boxes ([the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders), [checked-orders-are-marked-picked](warehouse_order_pick_decision.md#checked-orders-are-marked-picked)) |
| [the-print-page-and-the-courier-count-prototype-is-accepted](#the-print-page-and-the-courier-count-prototype-is-accepted) | the print page (Cetak Resi → chosen orders, confirm after printing ON each time) and the handover's count per courier are accepted as drawn — 🔄 the page shows each label, not a list ([the-print-page-previews-each-label](#the-print-page-previews-each-label)) |
| [the-unboxing-warning-is-one-sentence-on-each-label](#the-unboxing-warning-is-one-sentence-on-each-label) | the unboxing switch prints one fixed sentence — *Wajib video unboxing saat membuka paket* (🔄 A) on every label page; the switch is remembered on the device — 🔄 replaced by the owner's box, drawn by the page ([the-warning-box-prints-at-the-labels-foot](#the-warning-box-prints-at-the-labels-foot)) |
| [a-rows-print-label-opens-the-print-page](#a-rows-print-label-opens-the-print-page) | a list row's Print Label opens the print page with that one order (printing confirms it); the order page's label card only views the file |
| [the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted) | Pindai Label becomes Ambil Pesanan — a pick station dialog: scan a label, the order inside with racks, scan items; every line exact → Diambil by itself, next label at once; Paksa Diambil, Lewati, the session's count and list — 🔄 2026-12-04: labels put orders on a TABLE, a product fills the first order still short, no Lewati ([the-pick-station-packs-a-table-of-orders](#the-pick-station-packs-a-table-of-orders)) — 🔄 2026-12-04, later: the station only LISTS the orders, the pick page picks them ([the-pick-scan-lists-orders-for-the-pick-page](#the-pick-scan-lists-orders-for-the-pick-page)) |
| [a-row-status-popup-offers-picked-two-ways](#a-row-status-popup-offers-picked-two-ways) | a writer clicks a row's Status badge → a status popup with the order's allowed moves; for a confirmed order Picked two ways: Ambil dengan scan (the station with this order) and Paksa Diambil (no scan); the ⋯ menu stays (🔄 2026-12-03: a move asks first — [a-move-confirms-first-and-a-bulk-one-lists-its-orders](#a-move-confirms-first-and-a-bulk-one-lists-its-orders)) — 🔄 2026-12-29: the popup is boxes, the scan way reads Ambil & Kemas and opens the pick, and going back is a dialog — [ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts) — 🔄 2026-12-30: the scan way reads *Daftar Ambil* — [pick-is-one-act](#pick-is-one-act) |
| [the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas) | the picked status reads Dikemas (en Packed) on every screen — the crew packs right after the scan; the status inside, its moves and the server unchanged; the pick station's words follow (Paksa Dikemas) |
| [the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted) | the #182 Storybook prototype is accepted — Kemas Pesanan, one table, Set Dikemas in the footer, the forced mark stored on the move, the session count per tab, the smaller points as recommended; live after #183 — 🔄 2026-12-03: the door is *Pindai untuk Kemas* ([both-scans-listen-with-a-pulse-under-the-manual-field](#both-scans-listen-with-a-pulse-under-the-manual-field)) — 🔄 2026-12-04: a table of orders instead of one inside; *Paksa* and *Lepas dari Meja* in each order's ⋯, no footer, no *Lewati* ([the-pick-station-packs-a-table-of-orders](#the-pick-station-packs-a-table-of-orders)) — 🔄 2026-12-04, later: no item scan, no Paksa and no session count in the station — a list for the pick page ([the-pick-scan-lists-orders-for-the-pick-page](#the-pick-scan-lists-orders-for-the-pick-page)) |
| [the-reprint-label-prototype-is-accepted](#the-reprint-label-prototype-is-accepted) | the Cetak ulang label design is accepted, with the filter and on Daftar Ambil — 🔄 it reads *Cetak ulang resi* in Indonesian since 2026-12-02 ([the-courier-label-is-resi](context_decision.md#the-courier-label-is-resi)) |
| [the-warehouse-order-pages-share-one-folder](#the-warehouse-order-pages-share-one-folder) | every warehouse order screen but the returns' is one Storybook folder, `Pages/Warehouse Order` — List, Detail, Print Labels, Bulk Pick, Pick — 🔄 Bulk Pick is gone from it: List, Detail, Print Labels, Pick ([the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders)) |
| [the-old-warehouse-list-is-retired](#the-old-warehouse-list-is-retired) | the old warehouse list at `/orders` is deleted; a warehouse team on `/orders` lands on `/warehouse-orders` — 🔄 the paths are `/outbound/orders` and `/outbound/warehouse-orders` since [an-order-and-a-warehouses-product-follow-their-group-too](context_decision.md#an-order-and-a-warehouses-product-follow-their-group-too) — 🔄 2026-12-11 `/orders` and `/warehouse-orders` again, [the-routes-are-back-under-inventories](context_decision.md#the-routes-are-back-under-inventories) |
| [the-list-stories-are-in-folders-by-part](#the-list-stories-are-in-folders-by-part) | the warehouse list's stories are split by the part of the screen — each dialog its own folder |
| [the-packed-step-is-shown-ahead-of-its-status](#the-packed-step-is-shown-ahead-of-its-status) | a **Selesai dikemas** tab stands between Sudah diambil and Sudah diserahkan, switched off with a ⚠ — no status holds it yet, and the business status diagram has none |
| [the-steps-read-dikemas-then-selesai-dikemas](#the-steps-read-dikemas-then-selesai-dikemas) | `processed` reads **Dikemas** (the step after confirming), `packed` reads **Selesai dikemas**; the switched-off Selesai dikemas tab goes — words only — 🔄 2026-12-30: `processed` reads *Pengambilan*, and *Pengemasan* is the new `picked` after it; *Selesai dikemas* stays — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed) |
| [the-print-page-previews-each-label](#the-print-page-previews-each-label) | Cetak Resi is a PREVIEW of every label as it will print — not a list of orders: each the seller's file on its paper, under its AWB marker; the orders by AWB beside it; a zoom |
| [a-resi-prints-on-100-by-150-by-default](#a-resi-prints-on-100-by-150-by-default) | the paper is set in mm, 100 × 150 by default, remembered on the device; the preview and the print follow it |
| [the-sku-list-prints-under-the-label](#the-sku-list-prints-under-the-label) | *Cetak SKU* prints the order's lines — SKU, name, quantity — under the label; off until switched on |
| [the-warning-box-prints-at-the-labels-foot](#the-warning-box-prints-at-the-labels-foot) | the unboxing warning is the owner's box — WARNING !!!, two sentences, the warning sign and a broken glass, both solid — edge to edge on the very foot of every label page, no margin, no rounded corner; *Balik warna* turns it white with black words |
| [the-labels-print-through-the-browser](#the-labels-print-through-the-browser) | Print is the browser's print of the preview, one paper a page at its true size; OrderLabels records the print of the labels the page drew — the build's way, not asked |
| [the-print-page-is-nav-preview-settings](#the-print-page-is-nav-preview-settings) | the summary across the top (Total and the three groups); under it three columns where there is room — the AWB list, the labels centred, the settings with Print at their foot under a line; two, then one, as the room narrows |
| [an-awb-row-is-its-resi-status-and-label](#an-awb-row-is-its-resi-status-and-label) | each AWB row: its tick, then its number — a muted *1.* — before the resi, its status, its label as an icon, a green check once printed — no id; the label's words and the Order ID on the preview; the label in view rings its row and itself |
| [the-awb-list-ticks-by-group](#the-awb-list-ticks-by-group) | over the rows, a tick per group — *Belum dicetak* (ticked as the page opens), *Sudah dicetak*, *Tidak valid* — then *Pilih semua*, then a line; beside the title, a badge of how many print |
| [a-tick-chooses-what-prints](#a-tick-chooses-what-prints) | a tick per order — on its row and in its label's corner — the ones not printed yet ticked as the page opens, replaces ✕; an unticked label stays on the preview, dimmed, and does not print |
| [a-label-is-invalid-by-three-simple-checks](#a-label-is-invalid-by-three-simple-checks) | a label is *Tidak valid* when none is attached, it is not a PDF or a picture, or the resi holds anything but letters, digits, - and \|; it opens unticked, and only one whose file is drawn prints |
| [the-print-is-answered-in-toasts](#the-print-is-answered-in-toasts) | what a print did is a toast — how many went to the printer, which did not and why, the move; no alert over the page |
| [a-printed-label-is-remembered-for-a-day](#a-printed-label-is-remembered-for-a-day) | a printed label is kept 24 hours on the device: a green check, unticked as the page opens, ticked again by *Sudah dicetak* |
| [export-is-a-header-action](#export-is-a-header-action) | Export is one of the header's actions — a line of the ⋯ on a writer's desktop, a button after Pindai Resi for a monitor — the ticked rows when there are any, else every row the filters show; off the bulk bar — 🔄 2026-12-04: every row the filters show, always ([export-takes-every-row-the-filter-holds](#export-takes-every-row-the-filter-holds)) |
| [a-tabs-count-is-in-the-main-tone](#a-tabs-count-is-in-the-main-tone) | each step tab's count is a badge in the main tone — the number red — on a tab chosen or not — 🔄 2026-12-29: the tabs carry no count, the cards over the list do — [the-warehouse-list-is-laid-out-as-the-restock-list](#the-warehouse-list-is-laid-out-as-the-restock-list) |
| [the-two-scans-stay-on-the-desktop-header](#the-two-scans-stay-on-the-desktop-header) | the header's four actions on a desktop: Pindai Resi and Pindai Serah Kurir stay buttons, Ekspor and Terima Retur are lines of the ⋯ — 🔄 2026-12-03: they read *Pindai untuk Kemas* and *Pindai untuk Diserahkan* ([both-scans-listen-with-a-pulse-under-the-manual-field](#both-scans-listen-with-a-pulse-under-the-manual-field)) — 🔄 2026-12-04: *Cari di Tumpukan* joins the ⋯, after Terima Retur ([find-in-the-pile-is-a-list-of-resi](#find-in-the-pile-is-a-list-of-resi)) — 🔄 2026-12-30: Three scans now: *Pindai untuk Kemas* marks packed parcels by their label and stays a button with *Diserahkan*, *Pindai untuk Ambil* is a line of the ⋯, pinned on a phone — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed) |
| [the-warehouse-filters-fold-behind-one-button](#the-warehouse-filters-fold-behind-one-button) | on a desktop the strip is the search, the date, the team and one Filter button; marketplace, courier, tag and Cetak ulang are its panel of chips — a draft, applied by Terapkan, emptied by Reset; the button counts what is applied — 🔄 the foot has Terapkan and Reset both on the right ([a-filter-panels-buttons-sit-on-the-right](context_decision.md#a-filter-panels-buttons-sit-on-the-right)); what the panel holds is named under the strip ([active-filters-are-a-line-of-chips-under-the-strip](context_decision.md#active-filters-are-a-line-of-chips-under-the-strip)) — 🔄 2026-12-30: the ship-by deadline is the panel's first group — [the-warehouse-list-filters-by-ship-by-deadline](#the-warehouse-list-filters-by-ship-by-deadline) |
| [the-search-fills-the-strip](#the-search-fills-the-strip) | on a desktop the search takes all the room the strip leaves — no cap, no gap after Reset — 🔄 every list's since, [a-list-search-fills-the-strip-and-reset-ends-it](context_decision.md#a-list-search-fills-the-strip-and-reset-ends-it) |
| [the-bulk-actions-stay-above-the-table](#the-bulk-actions-stay-above-the-table) | the bulk actions stay in the bar above the table from the start — tried over the table's header for a day and dropped |
| [the-bulk-bar-instructs-until-a-tick](#the-bulk-bar-instructs-until-a-tick) | the bulk bar is a card: with nothing ticked an instruction and no buttons; with a tick *n dipilih dari N order*, Ubah Status (solid), Ambil Order, Cetak Resi, Serahkan ke Kurir behind ⋯, Batalkan Pilihan; one line on a wide screen — 🔄 each action only when it takes a ticked order, counted when not all; Ambil Pesanan; no ⋯ ([a-bulk-action-counts-the-orders-it-takes](#a-bulk-action-counts-the-orders-it-takes)); the handover a line of Ubah Status ([hand-over-is-a-line-of-ubah-status](#hand-over-is-a-line-of-ubah-status)); 🔄 2026-12-03: no *0 dipilih* while nothing is ticked ([the-empty-bulk-bar-counts-nothing](#the-empty-bulk-bar-counts-nothing)) — 🔄 2026-12-29: its buttons are Ubah Status and Cetak Resi, its instruction names Shift too — [ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts), [a-press-of-shift-ticks-a-range](#a-press-of-shift-ticks-a-range) |
| [a-bulk-action-counts-the-orders-it-takes](#a-bulk-action-counts-the-orders-it-takes) | a bulk action is on the card only when it takes one of the ticked orders, with a number when it takes fewer than all — Ubah Status (each line of its menu too, Paksa Selesai Dikemas among them), Ambil Pesanan (Dikemas), Serahkan ke Kurir (Selesai dikemas, out of the ⋯, which is gone); Cetak Resi takes them all; Batalkan Pilihan carries an ✕ — 🔄 2026-12-03: no Serahkan ke Kurir button, the handover is a line of Ubah Status ([hand-over-is-a-line-of-ubah-status](#hand-over-is-a-line-of-ubah-status)) — 🔄 2026-12-29: the menu is a popup of boxes, Ambil Pesanan one of them, and Cetak Resi counts too — [ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts) |
| [a-move-confirms-first-and-a-bulk-one-lists-its-orders](#a-move-confirms-first-and-a-bulk-one-lists-its-orders) | every action on the list that changes an order asks first — a row's step, a ⋯ or status-popup move, a line of the bulk Ubah Status — its title and yes the act's own words, from → to as badges; one order named, several listed (AWB and Order ID copyable, the courier) with who is left out; going back and Paksa list theirs too; what reads, opens a page or scans does not ask — 🔄 2026-12-29: going back asks in one dialog from every door, the status popup included — [ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts) |
| [hand-over-is-a-line-of-ubah-status](#hand-over-is-a-line-of-ubah-status) | the bar's *Serahkan ke Kurir* was the same move as Ubah Status's *Pindah ke Sudah diserahkan* — the button is gone, the handover is that line; it carries the courier's truck wherever it is offered (the bar, a row's ⋯ and step button, the status popup); its confirm reads *Pindah ke Sudah diserahkan* and says what it skips before it runs, the toast after it gone — 🔄 2026-12-29: it is a box of Ubah Status, Maju ke Sudah diserahkan, and no row has a step button — [ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts) — 🔄 2026-12-30: The bulk one is a table with a box per order, its warning on top — [a-bulk-dialog-lists-its-orders-with-a-box-each](#a-bulk-dialog-lists-its-orders-with-a-box-each) |
| [both-scans-listen-with-a-pulse-under-the-manual-field](#both-scans-listen-with-a-pulse-under-the-manual-field) | the header's two scans are *Pindai untuk Kemas* and *Pindai untuk Diserahkan*, their dialogs titled so; each hears the scanner without a field (a button focused included) under a big pulsing scan icon with its words under it (`ScanHint` `stage`, the pick page's, now shared), the manual field on top as *Input manual* — 🔄 2026-12-04: the icon only while nothing is listed ([the-scan-icon-shows-only-before-a-list](#the-scan-icon-shows-only-before-a-list)) — 🔄 2026-12-29: no field is there from the start, Input Manual is a button — [a-scanned-code-is-a-row-with-its-answer](#a-scanned-code-is-a-row-with-its-answer) |
| [the-empty-bulk-bar-counts-nothing](#the-empty-bulk-bar-counts-nothing) | with nothing ticked the bulk card shows its title and instruction only — no *0 dipilih* |
| [the-pick-station-packs-a-table-of-orders](#the-pick-station-packs-a-table-of-orders) | *Pindai untuk Kemas* packs MANY at once — resi first: each label puts its order on a table; then the products, into the same field: each to the first order still short of it, saying which; an order whose products are all exact moves to Selesai dikemas by itself, alone; Buka, Paksa and *Lepas dari Meja* in its ⋯ — 🔄 2026-12-04, the same day: replaced — the station only lists, the pick page picks ([the-pick-scan-lists-orders-for-the-pick-page](#the-pick-scan-lists-orders-for-the-pick-page)) |
| [the-handover-scan-is-always-a-mass](#the-handover-scan-is-always-a-mass) | *Pindai untuk Diserahkan* has no *Ambil massal* switch: every good scan is *Siap* in the list and *Serahkan n Paket* hands them over together — 🔄 2026-12-29: every scan is a row, the button takes the valid ones — [a-scanned-code-is-a-row-with-its-answer](#a-scanned-code-is-a-row-with-its-answer) |
| [export-takes-every-row-the-filter-holds](#export-takes-every-row-the-filter-holds) | *Ekspor Semua* writes every row the filters and the tab hold — a tick never narrows it |
| [the-scan-icon-shows-only-before-a-list](#the-scan-icon-shows-only-before-a-list) | the two scan dialogs' big pulsing icon shows only while their list is empty — the station's listed orders, the handover's scanned parcels — 🔄 2026-12-04: *Terima Retur* has it too, until its first search ([receive-a-return-says-what-a-scan-finds](#receive-a-return-says-what-a-scan-finds)) |
| [the-pick-scan-lists-orders-for-the-pick-page](#the-pick-scan-lists-orders-for-the-pick-page) | *Pindai untuk Kemas* is a scan or a typed resi and nothing more: each Dikemas order goes into a list (the AWB, the Order ID, the courier, ✕), and *Ambil Pesanan n* opens the pick page with all of them — its goods are scanned there; the station moves nothing — 🔄 2026-12-29: it lists every code it hears, valid or not, and Ambil Pesanan opens the pick over the list — [a-scanned-code-is-a-row-with-its-answer](#a-scanned-code-is-a-row-with-its-answer) — 🔄 2026-12-30: It is *Pindai untuk Ambil*, and takes orders at Perlu konfirmasi, Pengambilan and Pengemasan — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed) |
| [the-confirm-is-asked-before-printing](#the-confirm-is-asked-before-printing) | Print first asks *Konfirmasi Pesanan* when a To confirm order is among what prints — *Batal* prints nothing, *Hanya Cetak* prints, *Ubah Status* prints and moves them to Dikonfirmasi; its statuses are badges, its orders a list — the AWB and the Order ID copyable, the courier |
| [the-rows-button-is-its-steps-main-action](#the-rows-button-is-its-steps-main-action) | a row's one button beside its ⋯ is its step's MAIN action: Perlu konfirmasi *Cetak Resi*, Dikemas *Ambil*, Selesai dikemas *Serahkan*, Sudah diserahkan nothing but the ⋯ — 🔄 2026-12-04, later: only from 1440 wide ([a-rows-button-shows-only-from-1440](#a-rows-button-shows-only-from-1440)) — 🔄 2026-12-29: no row has a step button, every act is in the ⋯ — [a-rows-acts-are-all-in-its-menu-by-status](#a-rows-acts-are-all-in-its-menu-by-status) |
| [a-rows-button-shows-only-from-1440](#a-rows-button-shows-only-from-1440) | under a 1440px screen a row has only its ⋯ — the step button takes too much room; a phone's block too — 🔄 2026-12-29: it shows at no width — [a-rows-acts-are-all-in-its-menu-by-status](#a-rows-acts-are-all-in-its-menu-by-status) |
| [the-order-id-is-right-of-the-box](#the-order-id-is-right-of-the-box) | the order's `#id` sits right of its checkbox — a column of its own on a desktop, after the box on a phone's block |
| [the-quantity-column-is-barang](#the-quantity-column-is-barang) | the units column reads *Barang* (EN *Items*), not *Jumlah* |
| [a-shop-cell-is-its-logo-and-its-name](#a-shop-cell-is-its-logo-and-its-name) | a row's shop is the marketplace's logo and the shop's name — no marketplace name; the Retur list's shared cell too |
| [no-tag-is-a-dash](#no-tag-is-a-dash) | a row with no tag says `—` in its Tag cell, as every empty cell of the table — 🔄 2026-12-29: a round grey + that opens Ubah Tag — [the-warehouse-list-is-laid-out-as-the-restock-list](#the-warehouse-list-is-laid-out-as-the-restock-list) |
| [receive-a-return-says-what-a-scan-finds](#receive-a-return-says-what-a-scan-finds) | *Terima Retur* before its first search: the scan dialogs' pulsing icon, then what a scan can find — in return, shipped, never left — each with what follows; the scanner is heard without the field — 🔄 2026-12-05: the dialog is Retur's only, no longer on the order list's header ([returns-are-handled-by-retur-not-the-order-list](#returns-are-handled-by-retur-not-the-order-list)) — 🔄 2026-12-31: no field from the start, Input Manual is a button — [terima-retur-answers-with-one-card](returns_decision.md#terima-retur-answers-with-one-card) |
| [the-list-story-is-live](#the-list-story-is-live) | Storybook's *List* Default and Mobile mount the real pages the list opens and keep every move, so *Selesai dikemas* fills as it does live |
| [returns-are-handled-by-retur-not-the-order-list](#returns-are-handled-by-retur-not-the-order-list) | the warehouse order list has no Retur tab and no *Terima Retur*: every return is handled by Retur in Barang Masuk — its list, its *Terima Retur*, and the accept page at `/inbound/returns/:orderId/accept`; an order in return is still found under *Semua*; the order's own page keeps its *Terima Retur* — 🔄 2026-12-11 Retur is in Inventaris, its accept page `/inventories/returns/:orderId/accept`, [the-routes-are-back-under-inventories](context_decision.md#the-routes-are-back-under-inventories) |
| [find-in-the-pile-is-a-list-of-resi](#find-in-the-pile-is-a-list-of-resi) | *Cari di Tumpukan* in the header's ⋯: a tall text of resi, one per line, counted valid / not valid; Shift+Enter or *Cari* lists them; the gun marks each found — no field, no request; the summary Total · Ditemukan (green) · Belum ditemukan (amber) — 🔄 2026-12-29: each resi has its courier's logo, read once per resi, and only its buttons close it — [a-scanned-code-is-a-row-with-its-answer](#a-scanned-code-is-a-row-with-its-answer) |
| [the-warehouse-list-is-laid-out-as-the-restock-list](#the-warehouse-list-is-laid-out-as-the-restock-list) | four cards of what has not left, tabs with no counts, the restock list's columns and, on a phone, its card; *Resi* instead of *AWB* in Indonesian — 🔄 2026-12-30: Five cards: *Perlu diproses* and one per step before the handover — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed) |
| [a-click-on-a-row-ticks-it-and-its-id-opens-it](#a-click-on-a-row-ticks-it-and-its-id-opens-it) | a click on a row ticks it; its #id and *Lihat Detail* open the order, the Status and Tag cells their popups; the row whose ⋯ was opened last keeps a blue outline until a click outside it |
| [a-press-of-shift-ticks-a-range](#a-press-of-shift-ticks-a-range) | Shift pressed on a row, not held, then pulled to another ticks the rows between, and only those |
| [ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts) | the status popup is boxes, two a row; the bulk *Ubah Status* opens the same with each status's count, *Ambil & Kemas* among them; going back is one dialog from every door; *Cetak Resi* counts what it prints — 🔄 2026-12-30: The acts per status are the ones of [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed), *Validasi* among one order's; the bulk popup neither counts nor names an order with no act, and its dialogs are a table — [a-bulk-dialog-lists-its-orders-with-a-box-each](#a-bulk-dialog-lists-its-orders-with-a-box-each) — 🔄 2026-12-30: *Ambil* and *Ambil & Kemas* are one box, *Daftar Ambil* — [pick-is-one-act](#pick-is-one-act) |
| [a-rows-acts-are-all-in-its-menu-by-status](#a-rows-acts-are-all-in-its-menu-by-status) | no button beside the ⋯; the menu holds what the order's status has, in two groups — this list's exception to the general rule — 🔄 2026-12-30: What each status has is in [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed), *Validasi* added — [validasi-scans-one-orders-products](#validasi-scans-one-orders-products) — 🔄 2026-12-30: one pick in it, *Daftar Ambil* — [pick-is-one-act](#pick-is-one-act) |
| [dibatalkan-is-a-tab-to-look-at](#dibatalkan-is-a-tab-to-look-at) | a *Dibatalkan* tab before *Semua*; it and *Sudah diserahkan* have no bulk card and no ticks |
| [a-scanned-code-is-a-row-with-its-answer](#a-scanned-code-is-a-row-with-its-answer) | both scan dialogs are one big table: every code a row, valid or not, a summary, tabs, the couriers; typing is *Input Manual*, many at once; only their own buttons close them, and closing empties the list; *Cari di Tumpukan* closes the same way and shows the couriers' logos — 🔄 2026-12-30: Three dialogs share it: *Pindai untuk Kemas* is new, and moves its valid rows itself with *Kemas n Paket* — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed) — 🔄 2026-12-30: on a phone the scan drawers are the whole screen and list a line per label |
| [the-handover-list-exports-as-a-csv](#the-handover-list-exports-as-a-csv) | *Pindai untuk Diserahkan* has *Ekspor* instead of *Tutup*: every scanned row with its products, a CSV the browser writes |
| [each-scan-answers-with-its-own-sound](#each-scan-answers-with-its-own-sound) | seven sound files of the warehouse's, each for one answer, in place of the two browser tones — 🔄 2026-12-30: Validasi and a resi scanned on the list answer with the same files — [validasi-scans-one-orders-products](#validasi-scans-one-orders-products) |
| [find-parcel-listens-to-the-scanner-alone](#find-parcel-listens-to-the-scanner-alone) | *Cari Paket* has no field: looking, wrong or found, and two cards of what to look for on the label |
| [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed) | a status of its own for goods off the racks and not packed: `processed` reads **Pengambilan**, `picked` **Pengemasan**; an order may go past the confirm, confirmed on the way; three scans; a move is refused when somebody moved the order since — 🔄 2026-12-30: *Ambil* and *Ambil & Kemas* are one act, *Daftar Ambil* — [pick-is-one-act](#pick-is-one-act) |
| [validasi-scans-one-orders-products](#validasi-scans-one-orders-products) | *Validasi*: one order's products scanned, then *Selesai dikemas* by itself; a resi scanned on the list opens it |
| [a-bulk-dialog-lists-its-orders-with-a-box-each](#a-bulk-dialog-lists-its-orders-with-a-box-each) | the dialogs that move several orders: a warning on top, pills, how many of them and the new status, then a table with a box each, all ticked — 🔄 2026-12-30: a phone's is shorter: the count and *menjadi*, then a line per order |
| [pick-is-one-act](#pick-is-one-act) | *Ambil* and *Ambil & Kemas* opened the same pick, so they are one act, **Daftar Ambil**; how far the order goes is chosen at the pick's foot |
| [the-warehouse-lists-date-has-a-type-per-status](#the-warehouse-lists-date-has-a-type-per-status) | the date filter's type: when the order was created, or the day it entered one of the warehouse's statuses ⚠ two of them wait for the server |
| [the-warehouse-list-filters-by-ship-by-deadline](#the-warehouse-list-filters-by-ship-by-deadline) | *Batas kirim* in the Filter panel: Semua, Terlewat, Hari ini, Besok & seterusnya — chips on a desktop, a select on a phone ⚠ not on the server yet |

## the-two-ends-are-two-screens

> Owner, in chat (2026-09-29): *"warehouse order list page kembalikan, aku belum mau menyentuh itu,
> konteksnya beda soalnya"*.

`/orders` is read from both ends (#151) and was one screen with a few columns swapped. It is now two,
chosen by team type in `pages/orders/index.tsx`.

```mermaid
flowchart LR
  R["/orders"] --> P{"team type"}
  P -->|WAREHOUSE| W["WarehouseOrders — the old list, untouched"]
  P -->|SELLING, ROOT, ADMIN| S["SellerOrders — rebuilt around the money"]
```

**And the context really is different**, which is why this is a split and not a flag:

| the seller's row | the warehouse's job |
| --- | --- |
| ID Order · Tgl MP · Total MP · Beli · Margin | what to pick, from which shelf, by when |
| what a shop is owed and what it earned | what a crew is holding |

⚠ **A WAREHOUSE SHOWING ANOTHER TEAM'S MARGIN IS SHOWING IT SOMEBODY ELSE'S BUSINESS.** The list already
spans sellers — a building sees orders from every team that ships through it — so the money columns are
not merely unhelpful there, they are a disclosure.

⚠ **IT IS A JS BRANCH, NOT CSS.** Same rule as the app shell (`layouts/Layout.tsx`): rendering both and
hiding one would mount two tables, two sets of queries and two of every `data-testid` the e2e reach for.

⚠ **THE TEAM TYPE, NOT A ROLE.** Who you are inside a team does not change which list this is — a
warehouse admin and a warehouse picker both read the building's queue. Root and admin fall through to
the seller's screen, which is where the Tim column lives.

⚠ **THE WAREHOUSE'S SCREEN IS NOT DESIGNED YET, only preserved.** It still carries the old stat row and
the old three columns; nothing on this page has been asked of it.

## the-warehouse-row-is-the-old-systems-columns

> Owner, in chat (2026-10-01): *"di sistem gudang lama header ada created by dengan user + team, toko mp + nama +
> orderid, awb isinya kurir + resi, buyer mungkin tidak perlu sekarang, qty, status, tanggal + ago, tanggal mp + ago"* —
> then *"dibuat tetap saja"*, shop, AWB and the rest as proposed, and the deadline *"jika ada"*.

The warehouse's order list (`/warehouse-orders`, the pick queue) carries the old system's row. Preview:
`Pages/Warehouse/PickQueueNextPage` (`pages/pick-queue-next/`), not routed yet. No money on the warehouse side.

```mermaid
flowchart LR
  R["one row"] --> A["Dibuat oleh: person / team"]
  R --> B["Toko MP: marketplace + shop / MP order id"]
  R --> C["AWB: courier / resi"]
  R --> D["Qty · Status"]
  R --> E["Tanggal: date / ago"]
  R --> F["Tanggal MP: date / deadline when there is one, else ago"]
```

| column | line 1 / line 2 | real? |
| --- | --- | --- |
| Dibuat oleh | person / team (the owner's order) | team real · person ⚠ `creator` |
| Toko MP | `[marketplace]` shop / MP order id, copyable | order id real · shop ⚠ `shop` — `ShopList` is scoped to the seller |
| AWB | courier / resi, copyable | courier real · resi ⚠ `receiptCode` |
| Qty | units | ⚠ `quantity` — a list carries no items |
| Status | the step badge | real |
| Tanggal | date / "2 days ago" | real |
| Tanggal MP | date / the **deadline** when the order has one (until shipped), else "ago" | ⚠ `mpDate`, `deadline` |

- The deadline reads as on the seller's list: quiet beyond 24 hours, amber under 24, solid amber under 6, solid red
  when late — and a late order tints its whole row.
- Buyer is left out for now. Ordering is left as it is for now.
- The tabs stay the pick queue's steps and gain counts; search and a date range filter; on a phone each order is a
  block, every invented fact keeping its ⚠ there.

🔄 *(2026-12-29)* The columns are laid out as the restock list's — [the-warehouse-list-is-laid-out-as-the-restock-list](#the-warehouse-list-is-laid-out-as-the-restock-list).

## the-warehouse-tabs-are-the-processed-steps

> Owner, in chat (2026-10-01): *"di gudang tidak pakai status order itu, tapi pakai steps di status processed"* —
> then: a **Perlu konfirmasi** tab in front for orders waiting on the warehouse, and a **Semua** tab at the end.

The warehouse does not read the order's statuses (Menunggu, Diproses, Dikirim, …) — those are the seller's and the
buyer's. Inside the building an order is one of the steps of `processed`
([the-warehouse-steps-are-not-order-statuses](../../business/order/context_decision.md#the-warehouse-steps-are-not-order-statuses)).

```mermaid
flowchart LR
  A["Perlu konfirmasi — PLACED, default"] --> B["Dikonfirmasi — CONFIRMED"]
  B --> C["Diambil — PICKING"]
  C --> D["Dikemas — PACKED"]
  D --> E["Sudah diserahkan — no status yet ⚠, disabled"]
  S["Semua — no narrowing, to look an old order up"]
```

| | rule |
| --- | --- |
| the tabs | Perlu konfirmasi · Dikonfirmasi · Diambil · Dikemas · Sudah diserahkan · Semua |
| the four middle names | `PROCESSED_STEPS` — the same names as the seller's step filter under Diproses, so both ends say the same word for a step |
| Perlu konfirmasi | PLACED: the job the warehouse must accept first, so the screen opens on it |
| Sudah diserahkan | the warehouse's last step has no status in the contract — the tab is disabled and carries the ⚠, rather than narrowing nothing |
| Semua | not a status — every order, including shipped and cancelled, for looking one up |
| counts | each tab with a status carries its count; Semua counts every status |
| a row's status | the badge says the tab's word — "Perlu konfirmasi", not "Dibuat" — and an order the warehouse is done with keeps its order status's name (Dikirim, Batal). The colour stays the status's (`OrderStatusBadge` gained a `label`) |

- Replaces the pick queue's own tab names, and the last line of
  [the-warehouse-row-is-the-old-systems-columns](#the-warehouse-row-is-the-old-systems-columns), which said the
  tabs stay the pick queue's steps.
- Tried and reverted in the same pass: the seller's whole stage strip with the step filter under it. The owner's
  correction is that the warehouse does not use the order's statuses at all.

🔄 *(2026-10-21)* **The steps ARE statuses now** (00015): Perlu konfirmasi = pending, Dikonfirmasi = processed, Sudah
diambil = picked, Sudah diserahkan = shipping — every tab narrows and is counted. *Sedang diambil* and *Dikemas* went with
the statuses that held them ([one-status-change-for-every-plain-move](#one-status-change-for-every-plain-move)).

🔄 *(2026-12-29)* A Dibatalkan tab stands before Semua — [dibatalkan-is-a-tab-to-look-at](#dibatalkan-is-a-tab-to-look-at).

🔄 *(2026-12-30)* The tabs are Perlu konfirmasi, Pengambilan, Pengemasan, Selesai dikemas, Sudah diserahkan, Dibatalkan and Semua — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed).

## the-confirmed-step-reads-dikonfirmasi

> Owner, in chat (2026-10-01): picked *"Ganti jadi 'Dikonfirmasi'"*.

The step for `CONFIRMED` was labelled **"Perlu konfirmasi"** ("To confirm") in the seller's step filter. A
CONFIRMED order has already been accepted by the warehouse; the order that needs confirming is PLACED. It reads
**"Dikonfirmasi"** (EN **"Confirmed"**) now — on the seller's step filter and on the warehouse's tab alike, since
both read `orders.step.confirm`.

```mermaid
flowchart LR
  P["PLACED — Menunggu (seller) · Perlu konfirmasi (warehouse)"] -->|"the warehouse accepts"| C["CONFIRMED — Dikonfirmasi"]
```

🔄 *(2026-12-02)* The `processed` step reads **Dikemas** now — owner *"Dikemas is step after confirming order"*: [the-steps-read-dikemas-then-selesai-dikemas](#the-steps-read-dikemas-then-selesai-dikemas).

## the-warehouse-filters-by-team-marketplace-and-courier

> Owner, in chat (2026-10-01): *"filter yang ada adalah cari, filter type, status (bukan status order), status
> pengiriman (dalam perjalanan atau belum jalan), tanggal, team, marketplace dan jasa kirim"* — then *"oke"* to the
> recommendation below.

```mermaid
flowchart LR
  F["filter strip"] --> S["cari — real"]
  F --> D["tanggal dibuat — real"]
  F --> T["team (seller) ⚠"]
  F --> M["marketplace ⚠"]
  F --> C["jasa kirim ⚠"]
  F -->|"only on Semua / Sudah diserahkan"| P["status pengiriman: semua · belum jalan · dalam perjalanan ⚠"]
```

| filter | rule |
| --- | --- |
| cari | one box, looks everywhere — so no "filter type" choosing which field it searches. ⚠ It does not reach the MP order id or the resi yet ([design_clarify.md](../order/design_clarify.md#question)) |
| status | not built: the warehouse's steps are already the tabs ([the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps)) |
| tanggal | the date the order was written down — the marketplace date has no field |
| team · marketplace · jasa kirim | search selects (team, courier) and the marketplace list, each with a ⚠: `OrderListFilter` has none of the three, so they narrow nothing yet (`dropped`). 🔄 *(2026-10-19)* **Decided:** all three join the filter ([the-filter-gains-seller-marketplace-and-courier](#the-filter-gains-seller-marketplace-and-courier)), not built |
| status pengiriman | a three-way switch shown only on the tabs a handed-over parcel can be listed under; leaving those tabs clears it. ⚠ It belongs to a shipment record that does not exist. 🔄 *(2026-10-19)* **Dropped:** the order status is that state now, and the status tabs filter it ([the-filter-gains-seller-marketplace-and-courier](#the-filter-gains-seller-marketplace-and-courier)) |

- On a phone everything but the search sits in the Filter sheet, as on the seller's list.
- **Assumed, not asked back:** "filter type" meant choosing the searched field, and "status (bukan status order)"
  meant the warehouse step. If either meant something else, it is a new filter, not a change to these.

✅ **Built 2026-10-21** (verified in code 2026-11-05) — `OrderListFilter.seller_team_id` / `marketplace` / `shipping_code` (`proto/warehouse/selling/v1/order.proto` 8–10), applied in `scopedOrders`; recorded under [the-filter-gains-seller-marketplace-and-courier](#the-filter-gains-seller-marketplace-and-courier).

## a-warehouse-step-moves-by-the-old-systems-table

> Owner, in chat (2026-10-01): the old system's table — *waiting: picking, picked, packing_completed · picking:
> picked, waiting, packing_completed · picked: packing_completed, waiting · packing_completed: completed, waiting ·
> completed: —* — then *"kalau belum ada bisa ditambahkan"* (the picked step) and *"warning cukup, tetapi pakai alasan
> terdengar masuk akal"* (moving back).

```mermaid
stateDiagram-v2
  [*] --> PerluKonfirmasi
  PerluKonfirmasi --> Dikonfirmasi
  Dikonfirmasi --> SedangDiambil
  Dikonfirmasi --> SudahDiambil
  Dikonfirmasi --> Dikemas
  SedangDiambil --> SudahDiambil
  SedangDiambil --> Dikemas
  SudahDiambil --> Dikemas
  Dikemas --> SudahDiserahkan
  SedangDiambil --> Dikonfirmasi: back with a reason
  SudahDiambil --> Dikonfirmasi: back with a reason
  Dikemas --> Dikonfirmasi: back with a reason
  SudahDiserahkan --> [*]
```

| old system | warehouse step | status in the build |
| --- | --- | --- |
| waiting | Dikonfirmasi | CONFIRMED |
| picking | Sedang diambil | PICKING |
| picked | **Sudah diambil** (new — [picked-is-a-warehouse-step](../../business/order/context_decision.md#picked-is-a-warehouse-step)) | none ⚠ |
| packing_completed | Dikemas | PACKED |
| completed | Sudah diserahkan | none — the build records it as SHIPPED |

- A skip forward is allowed (picked and packed in one go). Going back is only ever to Dikonfirmasi, behind a warning
  with a **required reason**; stock does not move, because the goods were counted out when the order was placed.
- The row menu and the bulk "Change Step" offer only allowed moves; the bulk one offers what EVERY selected order allows.
- ⚠ `stepMove`: the RPCs move one step forward each (confirm, pick, pack, ship). A skip, a move back or a move into
  Sudah diambil does nothing yet but say so. The table belongs on the server.
- The label "Diambil" became **"Sedang diambil"** and the new step is **"Sudah diambil"** — on the seller's step filter
  too, since both screens read `PROCESSED_STEPS`.

🔄 *(2026-10-21)* **Superseded in part by the owner's status diagram**
([the-status-move-is-the-only-journey](../../business/order/context_decision.md#the-status-move-is-the-only-journey)): the
moves are pending → processed → picked → shipping, a move back goes to **pending** (not Dikonfirmasi) with a note, and the
skips went with the folded steps. The menu reads [steps.ts](../../../frontend/src/pages/pick-queue/steps.ts); the
server's table is `orderMoves`.

## scanning-is-the-crews-hands

> Owner, in chat (2026-10-01): the old page's features — change step, a validation scan while picking, a handover
> scan (only `packing_completed` → `completed`, with a mass option), finding a parcel by scan with no API, printing
> labels in bulk, export — then: a handheld **scanner**; the handover needs no proof; and the find-parcel purpose:
> *"paket yang sudah dikemas biasanya langsung masuk karung … buka dialog ini untuk order yang dicari, lalu scan paket
> di tumpukan sampai ada yang berbunyi cocok"*.

```mermaid
flowchart TB
  L["warehouse order list"] --> H["header: Scan Handover · Export ⚠"]
  L --> B["bulk bar while rows are selected: Change Step · Print Labels ⚠ · Hand Over · Export ⚠"]
  L --> R["row menu: allowed moves · Scan to Validate · Find Parcel · Print Label · Open Pick List"]
  H --> HD["handover dialog"]
  R --> VD["validation dialog"]
  R --> FD["find-parcel dialog"]
```

| scan | rules |
| --- | --- |
| **handover** | only a Dikemas parcel; another step is an error with the wrong sound; the same label twice is not added twice, only the fulfilled sound; *Ambil massal* off hands each good scan over at once, on collects them and one button — off while nothing is ready — hands them over; the end state is Sudah diserahkan; no manifest. ⚠ `resiLookup` (looks in the orders the screen loaded), `bulkHandover` (one call per parcel) |
| **find parcel** | opened for ONE order; every scan is compared with that order's resi, MP order id and id, on screen, with no API; a match is the fulfilled sound and a green answer, anything else the wrong sound |
| **validation** | for an order being picked: each item scan counts its line up to the ordered quantity; an unknown item or one too many is an error with the wrong sound; the step moves on only when every line is exact. ⚠ `barcode` — products have no barcode, so the SKU is matched |

- The scanner types the code and presses Enter; the field keeps focus and empties itself for the next one.
- Two sounds made by the browser — a short high "fulfilled" and a low "wrong" — failing silent where audio is unavailable.
- Labels: one prints through the receipt's signed URL; several at once need a merge (⚠ `printMerge`). 🔄 *(2026-10-19)* Both go through `OrderLabels` ([a-warehouse-prints-the-labels-of-orders-it-ships](#a-warehouse-prints-the-labels-of-orders-it-ships)): the signed-URL read is refused today, because the label is the seller's. Export ⚠ `exportFile`. 🔄 *(2026-10-19)* Export is [one-export-is-the-list-as-a-file](#one-export-is-the-list-as-a-file).
- Built in the preview `Pages/Warehouse/PickQueueNextPage`.

🔄 *(2026-10-16)* **Amended by [a-label-scan-reads-the-ref-or-the-receipt](../../business/inventory/order_decision.md#a-label-scan-reads-the-ref-or-the-receipt)**:
a scan of the label finds the order by `order_external_ref_id` **or** `receipt`. The handover's `resiLookup` looks by the
resi alone and must take the ref too. Find-parcel already compares with both. When a code matches several orders, all are shown and people decide:
[two-orders-on-one-label-are-shown-not-chosen](../../business/inventory/order_decision.md#two-orders-on-one-label-are-shown-not-chosen).

✅ **Built 2026-11-09 — `printMerge`.** The bulk bar's *Print Labels* merges the ticked rows' labels into one PDF through `OrderLabels` ([a-warehouse-prints-the-labels-of-orders-it-ships](#a-warehouse-prints-the-labels-of-orders-it-ships)); the mark is removed from `pages/pick-queue-next/pending.ts`.

🔄 *(2026-12-29)* Finding a parcel has no field, and the sounds are the warehouse's own files — [find-parcel-listens-to-the-scanner-alone](#find-parcel-listens-to-the-scanner-alone), [each-scan-answers-with-its-own-sound](#each-scan-answers-with-its-own-sound).

## the-bulk-actions-are-always-on-screen

> Owner, in chat (2026-10-01): *"aksi yang perlu centang apa tidak bisa muncul dari awal saja?"*

The warehouse list's action bar is on screen from the start, not only once a row is ticked.

```mermaid
flowchart LR
  N["nothing ticked"] --> H["Tick orders for bulk actions — Change Step, Print Labels, Hand Over off · Export All on"]
  T["one or more ticked"] --> A["n selected — every action on · Export n · Clear Selection"]
```

- An action that needs a selection is disabled, and the bar says why beside it rather than leaving a grey button
  to be guessed at.
- **Export never waits**: the selection when there is one, else every order the filters show. It moved off the
  header into the bar, so there is one Export, not two.
- Replaces the line in [scanning-is-the-crews-hands](#scanning-is-the-crews-hands) that had the bar appear only
  while rows are selected.

---

## the-warehouse-row-fills-from-shop-and-user-by-ids

> Owner, in chat (2026-10-19): *"we can have rpc that allow get basic info on shop data that can access all team, like
> GetShopByIds"*, then **"yes"** to recording it — on [technical order Q16](../order/design_clarify.md#question), *"how does
> a warehouse's order list show the seller's shop, marketplace and unit count?"*. The owner's proposal, replacing both of
> mine (copy onto the order, or join in the list query).

**The verdict.** The warehouse row ([the-warehouse-row-is-the-old-systems-columns](#the-warehouse-row-is-the-old-systems-columns))
is filled by two bulk lookups per page. **`ShopByIds`** gives the shop's name and marketplace, and **`UserByIDs`** gives
who created the order. The unit count is the one thing the list itself adds: `item_quantity`, the sum of the order's lines.
Nothing is copied onto the order, and it works wherever shops live.

```mermaid
sequenceDiagram
  participant W as warehouse screen
  participant O as OrderList
  participant S as ShopByIds
  participant U as UserByIDs
  W->>O: Gudang A, page 1
  O-->>W: 20 orders - shop_id, created_by_user_id, item_quantity
  W->>S: shop ids 57, 61
  S-->>W: 57 Toko Melati, Shopee - 61 Toko B, TikTok
  W->>U: user ids 12, 15
  U-->>W: 12 ani - 15 budi
```

**The spec.**

| | |
| --- | --- |
| `ShopByIds` | new, on the shop RPCs. `allow_only_authenticated: true`, unscoped, the same as `TeamByIds` and `UserByIDs`: a cross-team bulk lookup |
| what it returns | basic fields only: id, name, marketplace, owning team. Never members, grants or settings. The guideline ByIds shape ([guidelines/](../../../guidelines/)) |
| the creator | `created_by_user_id` is already on `Order` → `UserByIDs` |
| `item_quantity` | new on the list row: the sum of the order's line quantities, computed by the list query. Orders and their lines live together |
| per page | one `OrderList`, one `ShopByIds`, one `UserByIDs`, never a call per row |
| a renamed shop | old orders show its current name |
| ✅ built *(2026-10-21)* | `ShopByIds` on ShopService — unscoped, basic fields, a deleted shop still named ([shop_by_ids.go](../../../backend/services/selling_service/selling_v1/shop_by_ids.go)); `Order.item_quantity`, a correlated sum per row (0.002 ms a row on `order_items_order_idx`). The warehouse list names each row's shop with one `ShopByIds` per page and counts its units from the row; its `shop` and `quantity` marks are gone |

---

## the-filter-gains-seller-marketplace-and-courier

> Owner, in chat (2026-10-19): *"yes, i follow your recomendation"* — on [technical order Q17](../order/design_clarify.md#question),
> *"what can a warehouse filter its order list by?"*. As recommended.

**The verdict.** `OrderListFilter` gains the three filters the warehouse strip offers
([the-warehouse-filters-by-team-marketplace-and-courier](#the-warehouse-filters-by-team-marketplace-and-courier)): **seller
team, marketplace, courier**. The separate shipment-state switch is dropped, because the order status is that state now
(`shipping`, `shipped`, `problem`, `return`, `lost`) and the status tabs already filter it. The search reaches the tracking
number once the order stores one.

```mermaid
flowchart LR
  F["warehouse filter strip"] --> T["seller_team_id - orders.team_id"]
  F --> M["marketplace - the order's shop is on it"]
  F --> C["shipping_code - orders.shipping_code"]
  F --> S["search - customer, phone, MP ref, id, and the tracking number"]
  F -.->|"dropped"| P["shipment state - the status tabs are it"]
```

**The spec.**

| | |
| --- | --- |
| `seller_team_id` | new: the order's `team_id`. Named apart from the request's `team_id`, which is the warehouse's scope |
| `marketplace` | new: orders whose shop is on that marketplace, a subquery on shops in the same database. A shop's marketplace never changes ([a-shops-marketplace-and-team-are-fixed](../../business/shop/context_decision.md#a-shops-marketplace-and-team-are-fixed)) |
| `shipping_code` | new: the courier, already a column on the order |
| the shipment state | dropped. The order status carries it, and the status tabs filter it |
| the search | today: customer name, phone, MP order ref, order id. Plus the tracking number once `orders.receipt` is built ([a-label-scan-reads-the-ref-or-the-receipt](../../business/inventory/order_decision.md#a-label-scan-reads-the-ref-or-the-receipt)) |
| the stat | the same filter feeds `OrderStat` through `scopedOrders`, so the counts match the rows |
| ✅ built *(2026-10-21)* | `seller_team_id`, `marketplace`, `shipping_code` on `OrderListFilter` **and** `OrderStatFilter`, applied in `scopedOrders`. The warehouse list's three filters and the seller list's marketplace filter now narrow the rows; their marks are gone. The tracking-number search waits on `orders.receipt` |
| ✅ the tracking number, built *(2026-10-22)* | `orders.receipt` (selling `00018`), `Order.receipt_code` on the wire, written at create. The search matches it beside the name, phone, ref and id; the row's AWB cell, Find Parcel and the handover scan read it, and the `receiptCode` mark is gone from this list. ⚠ The handover scan still matches only the 200 orders it loaded (`resiLookup`), and the search's ILIKE reads every order in scope — [OrderList.md](../../../audits/services/selling_service/performances/OrderList.md) |

---

## one-status-change-for-every-plain-move

> Owner, in chat (2026-10-19): *"yes, i follow your recomendation"* — on [technical order Q18](../order/design_clarify.md#question),
> *"one RPC for every move, or one per move?"*. As recommended.

**The verdict.** Every move in the status diagram that only changes the status goes through **one RPC,
`OrderStatusChange(order_ids, to, note)`**, for the warehouse, customer service and the selling team alike. The server holds
the table of who may make which move ([the-status-move-is-the-only-journey](../../business/order/context_decision.md#the-status-move-is-the-only-journey)).
It takes many orders, so a handover scan of 30 parcels is one call. The two moves that do more keep their own RPCs:
**cancel** and **return accept**.

```mermaid
flowchart LR
  P["plain moves - confirm, pick, hand over, back to pending, shipped, completed, problem, lost, forced return"] --> SC["OrderStatusChange - many ids, a result each"]
  C["pending to cancel - refund the fee, stock back"] --> OC["OrderCancel"]
  A["return to return_completed - warehouse, relabel, stock back"] --> RA["return accept"]
```

**The spec.**

| | |
| --- | --- |
| the RPC | `OrderStatusChange(team_id, order_ids, to, note)`. `team_id` is the caller's scope: the warehouse, or the selling team for its customer service |
| the table | from → to → who, on the server, taken from the status diagram. A move the caller's side may not make is refused |
| many orders | a result per order, moved or refused with the reason. One refusal never blocks the rest: 30 scanned, 28 moved, 2 *"not picked yet"* |
| a note | required for a move back (`processed → pending`, `picked → pending`). Written with the move to `order_timeline_logs` |
| its own RPCs | `OrderCancel` (refunds the warehouse fee, returns the stock) and the return accept (records the warehouse, relabels borrowed units, returns the stock) |
| folded in | `OrderPick` and `OrderShip` become `OrderStatusChange` calls |
| the handover | the bulk handover is this RPC with `to: shipping` |
| the save | 🔄 *(2026-10-21)* one transaction for the whole batch — [a-batch-move-saves-in-one-transaction](#a-batch-move-saves-in-one-transaction) |
| ✅ built *(2026-10-21)* | [order_status_change.go](../../../backend/services/selling_service/selling_v1/order_status_change.go), its table `orderMoves` in order_transition.go; `OrderConfirm`, `OrderPick`, `OrderPack` and `OrderShip` are removed. Pinned by `order_status_change_test.go`. The warehouse list, the pick page, the handover scan and the order menus call it, and a hand-back's note reaches the history |

---

## a-warehouse-prints-the-labels-of-orders-it-ships

> Owner, in chat (2026-10-19): *"yes, i follow your recomendation"* — on [technical order Q18](../order/design_clarify.md#question),
> *"how does the warehouse get the labels it prints, one or fifty at once?"*. As recommended.

**The verdict.** Reading a label follows the order: **a warehouse reads the labels of the orders it ships.** One RPC in
the order service, **`OrderLabels(team_id, order_ids)`**, checks that each order ships from the caller's warehouse, merges
their labels into **one PDF** and returns one download link. One label is the same call with one id. No label is
shared document by document.

```mermaid
sequenceDiagram
  participant W as Gudang A - 50 ticked
  participant O as order service
  participant D as document store
  W->>O: OrderLabels - Gudang A, 50 order ids
  O->>O: each order ships from Gudang A? - 50 yes
  O->>D: read the 48 label files - as the order service
  D-->>O: 48 PDFs
  O-->>W: one PDF, 48 pages, a link - 2 refused, no label uploaded
```

**The spec.**

| | |
| --- | --- |
| the RPC | `OrderLabels(team_id, order_ids)`, in the order service. `team_id` is the warehouse, the scope |
| the check | each order's `warehouse_id` is the caller's team. The order service checks this itself |
| reading the files | the order service reads them under its own service identity, after its check. The warehouse's team never meets the document's owner check |
| the answer | one merged PDF behind an expiring link, plus a result per order: included, or refused with the reason (*no label uploaded*, *the file can't be read*) |
| page order | the order of the ids sent, which is the list's order |
| a broken file | refused for that order, and the rest still merge. A hostile PDF must not crash the service |
| no sharing | no `document_shares` rows for labels, and nothing to re-share when customer service replaces one |
| ⛔ today | the warehouse screen reads a label with `GetDownloadUrl` under its own team, and the label belongs to the seller, so it comes back *not found*. Print Label fails on every order |

✅ **Built 2026-11-09 — several labels, one PDF.** `OrderLabels` takes 1 to 50 ids (the list's largest page): one id still links that order's own file; several are read under the order service's identity, merged in the order sent — a PDF label adds its pages, a label photo one page — and stored as a private `order_labels` document of the warehouse (document `00011`) behind one expiring link, with a result per order: included, or *not shipped here*, *no label uploaded*, *the file can't be read* (`UNREADABLE`, new). A broken or hostile file is refused for its order alone (pure-Go pdfcpu, each file read on its own, a library panic recovered per file). [order_labels.go](../../../backend/services/selling_service/selling_v1/order_labels.go), [san_pdf_merge](../../../backend/pkgs/san_pdf_merge/merge.go); flow in [rpc.md](../../services/selling_service/rpc.md#the-labels-a-warehouse-prints--orderlabels). The preview's bulk bar *Print Labels* sends the ticked rows and toasts each order left out; its `printMerge` mark is gone. ⚠ The preview itself is still unrouted, so no live screen prints several yet.

---

## one-export-is-the-list-as-a-file

> Owner, in chat (2026-10-19): *"yes, i follow your recomendation"* — on [technical order Q18](../order/design_clarify.md#question),
> *"what does Export produce, and is it one export for both lists?"*. As recommended.

**The verdict.** One **`OrderExport(team_id, filter)`** serves both the seller's list and the warehouse's. It takes the list's
own filter, so the file holds exactly the rows the list holds, every page of them. The columns are the reader's own row, and the
file is **.xlsx**. It runs as a server stream that reports progress and ends with a download link.

```mermaid
sequenceDiagram
  participant W as Gudang A - Shopee, J and T, shipping
  participant O as OrderExport
  W->>O: Gudang A, the list's filter
  O-->>W: 1.200 of 3.400 rows
  O-->>W: 3.400 of 3.400 rows
  O-->>W: orders-2026-10-19.xlsx - a link
```

**The spec.**

| | |
| --- | --- |
| the RPC | `OrderExport(team_id, filter)`, a server stream ([code-implementation-guideline.md](../../../guidelines/code-implementation-guideline.md)): progress messages, then the link |
| the rows | the list's `OrderListFilter` through `scopedOrders`, the same set as the list and `OrderStat`, all pages |
| the columns | the reader's side, as on screen: a warehouse gets its row ([the-warehouse-row-is-the-old-systems-columns](#the-warehouse-row-is-the-old-systems-columns)), and a selling team gets its own |
| the file | .xlsx. Phone numbers and ids are written as text, so `0812…` keeps its 0 and a long marketplace id never becomes `5.78E+17` |
| one for both | the seller's Export and the warehouse's Export call the same RPC |
| the link | expiring, like any other document link |
| ✅ built *(2026-10-21)* | `OrderExport` ([order_export.go](../../../backend/services/selling_service/selling_v1/order_export.go)), a server stream of 200-row steps; the file is a private `order_export` document (document `00008`) stored as the caller. Both lists' Export buttons run it, with their progress on the button. Two things the spec did not say, built so: **only real data** — the tracking number, the marketplace date and the deadline are invented on screen behind a ⚠, which a spreadsheet cannot carry, so they join the file when their fields exist; and **`order_ids`**, so the warehouse bar exports the ticked rows ([the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen)). Flow: [rpc.md](../../services/selling_service/rpc.md#the-list-as-a-file--orderexport) |
| ✅ two columns joined the file *(2026-10-22)* | **Tracking number** in both views and **Warehouse fee** in the seller's, as their fields landed. A fee never priced is an empty cell, never 0 |
| ✅ and two more *(2026-10-22)* | **Marketplace date** and **Ship-by** at the end of both views, in WIB, empty when the order has none. With them nothing on either list is left out of the file for being invented |

---

## a-batch-move-saves-in-one-transaction

> Owner, in chat (2026-10-21): *"okay, i follow you recomendation"* — to *"when a crew moves many orders at once, should
> each order save on its own, or all together?"*, raised by the performance audit
> ([OrderStatusChange.md](../../../audits/services/selling_service/performances/OrderStatusChange.md)). As recommended. A new
> question: [one-status-change-for-every-plain-move](#one-status-change-for-every-plain-move) settled what the person sees, not
> how the server saves it.

**The verdict.** `OrderStatusChange` saves the whole batch in **one transaction of four statements**, whatever its size. Each
order still gets its own result, and a refusal still touches only its own order, because it is decided from the locked row
before anything is written. Only a failure of the database itself fails the batch, and then nothing moves.

```mermaid
sequenceDiagram
    participant C as crew - 200 parcels scanned
    participant S as OrderStatusChange
    participant DB as orders, order_events
    C->>S: order_ids, to shipping
    S->>DB: lock every order of the batch, in id order
    S->>S: per order - an edge, the caller's end, a note if back
    S->>DB: one UPDATE of the orders that may move
    S->>DB: one INSERT of their history rows
    S-->>C: a result per order - 198 moved, 2 not picked yet
```

**The spec.**

| | |
| --- | --- |
| the statements | lock (`SELECT … WHERE id IN … ORDER BY id FOR UPDATE`) · one `UPDATE` · one multi-row history `INSERT` — four with the transaction, for 1 order or 200 |
| a refusal | per order, as before: decided in Go from the locked row, so 28 move and 2 are told why |
| a database failure | the batch rolls back. Every order answers *"could not be saved — try again"*, and the crew rescans |
| two crews, the same parcels | locked in **id order**, never scan order, so two batches queue instead of deadlocking. The second reads what the first wrote and is told *"already shipping"* |
| an id sent twice | refused by the proto; a direct caller's second copy reads *"already …"* |
| measured | 200 orders: 248 ms and 800 queries before, **11 ms and 4 queries** after. 20 orders: 22 ms → 2.4 ms |
| ✅ built *(2026-10-21)* | `moveOrders` in [order_status_change.go](../../../backend/services/selling_service/selling_v1/order_status_change.go) and `setOrdersStatus` in order_transition.go — every status write, cancel's included, goes through it. The race tests pass 80/80 at `-count=20` ([lock-order](../../../audits/services/selling_service/concurrency/lock-order.md)) |

---

## a-download-keeps-its-files-name

> Owner, in chat (2026-10-21): *"go ahead"* — to *"every document download arrives named after its storage key
> (`77b07e61….xlsx`), because the link is on another site and document_service never sends a name. Should
> document_service send each file's own name with its download link, for every file type?"*. As recommended. Found while
> building [one-export-is-the-list-as-a-file](#one-export-is-the-list-as-a-file); it applies to **every** document.

**The verdict.** A private document's download link carries the document's own name, and the storage answers with
`Content-Disposition: inline; filename=…`. An export downloads as `orders-2026-10-21-150207.xlsx`, a receipt as the name it
was uploaded with.

```mermaid
sequenceDiagram
    participant B as the browser
    participant D as document_service
    participant S as the storage
    B->>D: GetDownloadUrl - the document id
    D-->>B: the signed link, carrying the document's filename
    B->>S: GET the link
    S-->>B: the bytes, Content-Disposition inline with the filename
```

**The spec.**

| | |
| --- | --- |
| where | `Signer.SignedGetURL(key, filename)`; `GetDownloadUrl` passes the document's stored `filename` |
| inline, not attachment | a receipt PDF or an image still previews where a page shows it; a file the browser cannot show (an .xlsx) downloads under the name |
| why the page cannot do it | the link is on another origin, and a browser ignores an anchor's `download` name there — only the storage's header names the file |
| a non-ASCII name | encoded as `filename*` (RFC 2231), so an Indonesian or accented name survives |
| public files | unchanged — avatars and product images are shown, never downloaded, at their stable URL |
| a cloud store | the day one replaces the local backend, its signer passes the same name as the provider's response-disposition parameter |
| ✅ built *(2026-10-21)* | [docstore](../../../backend/services/document_service/docstore/local.go) and [get_download_url.go](../../../backend/services/document_service/document_v1/get_download_url.go); pinned by `TestUploadFlow_PrivateDocument` and the orders e2e's Export, which now expects `orders-….xlsx` |

---

## the-warehouse-order-list-is-accepted

> In chat *(owner, 2026-11-09)* — *"A"*, as recommended, replying to the Storybook screenshots `warehouse_list_review/01b…11` (the list with the old system's columns and the tabs, a row's menu, the item scan wrong and exact, the handover scan, the bulk bar's merged labels with the left-out toast, the phone list and scan), asked with the gaps the decisions already settle.

**The verdict.** `Pages/Warehouse/PickQueueNextPage` is the design of the warehouse's order list — [the-warehouse-row-is-the-old-systems-columns](#the-warehouse-row-is-the-old-systems-columns), [the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps), the filters, the bulk bar ([the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen)), [a-warehouse-prints-the-labels-of-orders-it-ships](#a-warehouse-prints-the-labels-of-orders-it-ships), [one-export-is-the-list-as-a-file](#one-export-is-the-list-as-a-file), the phone layout — **with these gaps closed before it is routed**, each by a decision already made:

| gap in the preview | closed by |
| --- | --- |
| *Picked* reachable from the row menu and Change Step with no scan | [the-item-scans-live-on-the-page](../../business/inventory/order_decision.md#the-item-scans-live-on-the-page) — *Set Picked* only after every line is scanned exact |
| the item scan in a dialog on the list | [the-pick-page-opens-first-by-the-label](../../business/inventory/order_decision.md#the-pick-page-opens-first-by-the-label) — scanning the label opens the order's one page (racks for the walk, then the item scans, then *Set Picked*) |
| write actions shown to a monitoring team | the live page's rule (`canWrite`) |
| the handover matches only loaded orders and keeps one per code | `resiLookup` on the server, and [two-orders-on-one-label-are-shown-not-chosen](../../business/inventory/order_decision.md#two-orders-on-one-label-are-shown-not-chosen) — every match shown, none chosen, cancelled ones skipped |

**Still to ask:** where the crew scans a label to open its page; whether the list carries the live page's *Returns* tab beside *Receive a Return* (the pick queue's action, [the-return-receiving-screens-are-accepted](../../business/order/context_decision.md#the-return-receiving-screens-are-accepted)). Product barcodes stay parked (design_clarify Q18). ⚠ Not routed.

✅ **Built 2026-11-09 — the list is live.** `/warehouse-orders` is this list (`pages/pick-queue`, Storybook `Pages/Warehouse/PickQueuePage`); the old pick queue is retired, its *Receive a Return* kept. The gaps: *Set Picked* only on the pick page once every line is scanned exact — no row menu, Change Step or plain *Mark Picked* offers it (`pages/pick-queue/steps.ts`, `pages/pick-order/components/ItemScan.tsx`); the item scan moved off the list onto that page, under the racks; a monitoring team gets no write (`canWrite`: no move, Change Step, Hand Over, Scan Handover or Receive a Return — Scan Label, Print Labels and Export read, so they stay); the handover asks the server per scan, every live match shown and none handed over when several, `cancel` skipped (`features/picking/labelLookup.ts`, the `resiLookup` mark gone). The barcode stays parked: the item scan matches the product code, its ⚠ on the pick page. e2e `the_warehouse_list.spec.ts`; Print Labels clicked from the bar in `the_labels_print_together.spec.ts`.

---

## scan-label-opens-the-pick-page

> In chat *(owner, 2026-11-09)* — *"A"*, as recommended, to: where does the crew scan a label to open its pick page? ([the-pick-page-opens-first-by-the-label](../../business/inventory/order_decision.md#the-pick-page-opens-first-by-the-label) says the scan opens the page, not where.)

**The verdict.** **Scan Label** sits in the warehouse list's header beside *Scan Handover* — an icon on a phone ([a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon)). It opens a scan field; the code is looked up on the server among **this warehouse's** orders (resi, marketplace ref, order id — `resiLookup`):

| the scan finds | then |
| --- | --- |
| one live order | its pick page opens — racks for the walk, then the item scans, then *Set Picked* |
| several | they are listed and **none is opened** ([two-orders-on-one-label-are-shown-not-chosen](../../business/inventory/order_decision.md#two-orders-on-one-label-are-shown-not-chosen)); the crew picks one |
| none, or only cancelled ones | the wrong sound and a message; nothing opens |

The list's search box stays a search, not a scan field. ⚠ Not built.

✅ **Built 2026-11-09.** *Scan Label* in the header (`pages/pick-queue/components/ScanLabelDialog.tsx`); on a phone it joins Scan Handover and Receive a Return in the ⋯ (three actions fold, [a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon)) and is a monitor's one icon. The lookup is OrderList's own `q` as this warehouse, keeping the rows whose tracking number, ref or id EQUALS the code in any case (an all-digit id pushed off the 100-row page is asked by `OrderDetail`): one live order → its pick page; several → listed with shop, status, date and units under the warning, none opened, each with its own *Open*; none or only cancelled → the wrong sound and a sentence.

🔄 *(2026-11-30)* **Amended by [the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted)** — owner *"A"*: *Pindai Label* becomes *Ambil Pesanan*, a pick station that picks order after order in a dialog; the pick page opens from its *Buka*. A monitoring team keeps *Pindai Label*.

✅ Built 2026-12-01 (backlog #182): a writer's header opens the pick station (*Kemas Pesanan*) — [the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted); *Scan Label* is a monitoring team's door, unchanged (`ScanLabelDialog`).

🔄 *(2026-12-29)* It opens the pick as a dialog over the list — [ambil-pesanan-is-a-dialog-and-its-page-stays](warehouse_order_pick_decision.md#ambil-pesanan-is-a-dialog-and-its-page-stays).

---

## the-warehouse-list-has-a-returns-tab

> In chat *(owner, 2026-11-09)* — *"A"*, as recommended, to: does the new warehouse list carry the live page's *Returns* tab? ([the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps) predates returns; *Receive a Return* is the list's action, [the-return-receiving-screens-are-accepted](../../business/order/context_decision.md#the-return-receiving-screens-are-accepted).)

**The verdict.** The tabs are *To Confirm · Confirmed · Picked · Handed Over · **Returns** · All*. **Returns** lists the returns addressed to this warehouse — the orders in `return` (on their way back) and `return_completed` (accepted), as the live page's tab reads them — counted like the other tabs and kept in the URL. **Receive a Return** stays in the header. Amends [the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps). ⚠ Not built.

✅ **Built 2026-11-09.** *Retur* after *Sudah diserahkan* (`pages/pick-queue/tabs.ts`), read through the new `OrderListFilter.statuses` (field 15 — `return` + `return_completed`; OrderExport takes it too, so the tab's file is its rows), counted as the two statuses together and kept in the URL (`?step=return`). *Receive a Return* is in the header for the warehouse's writers.

---

## scan-label-stays-an-icon-on-a-phone

> In chat *(owner, 2026-11-09)* — *"A"*, as recommended, to: a crew member's phone header has three actions (Scan Label, Scan Handover, Receive a Return), and [a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon) folds more than two behind ⋯ — should Scan Label be an exception?

**The verdict.** An exception to the fold, for this list only: on a phone **Scan Label is always its own icon** beside ⋯, and the rest of the header's actions (Scan Handover, Receive a Return) fold behind ⋯. It is the crew's action on almost every order, so it stays one tap. A monitor, who has only Scan Label, sees just its icon. Amends [scan-label-opens-the-pick-page](#scan-label-opens-the-pick-page)'s *"an icon on a phone"*. ⚠ Not built.

✅ Built 2026-11-09 — `CompactAction.pinned` in `components/chrome/CompactActions.tsx` (past two, a pinned action keeps its icon and only the others fold; story `APinnedActionStaysAnIcon`); the warehouse list's Scan Label is pinned (`pages/pick-queue/index.tsx`, story `Phone`).

🔄 *(2026-11-30)* The pinned icon is **Ambil Pesanan** once [the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted) is built (a monitor's stays *Pindai Label*).

✅ Built 2026-12-01 (backlog #182): the pinned icon is *Kemas Pesanan* for a writer (`warehouse-orders-pick-station`, story `Phone`), *Pindai Label* for a monitor.

---

## the-bulk-pick-list-prototype-is-accepted

> Owner (Heri), in chat (2026-11-18): *"A"*, as recommended — to the design accept of backlog #80, the bulk pick list (Storybook prototype `Pages/Warehouse/BulkPick`, screenshots `01_proposed_entry_bar_desktop` … `06_proposed_entry_bar_phone`, today's Dikonfirmasi tab last as BEFORE): A accept as drawn — it opens on *Per Produk*, so the crew walks past each rack once, and has no print button (the printed paper is the shipping label, `docs/business/inventory/order_clarify.md`); B accept with changes. From his checklist, [inventory/order.md](../../acceptances/inventory/order.md):166–168 (*bulk pick order — each product shown with total quantity and its racks · order stays processed · each order shown with its products and racks*).

**The verdict.** The prototype is the design to build:

| part | as accepted |
| --- | --- |
| the door | **Daftar Ambil** on the Dikonfirmasi tab's bulk bar, always on screen, disabled until a tick ([the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen)); orders not Dikonfirmasi are skipped with a toast, as Hand Over does |
| the page | two line tabs, **Per Produk** first: each product's total and each rack's quantity, in walk order (by first rack), unplaced / unrecorded units said in words; **Per Pesanan**: each order's products with the racks its own take used, *Buka* opens its pick page |
| status | none moves — the orders stay Dikonfirmasi; each parcel is still scanned on its pick page |
| print | none |
| phone | one block per product / per order |

**The backend step:** `StockPickLocations` takes many transaction ids (one query, scoped to the caller's warehouse) and names each location's transaction; the orders' lines read for many orders at once; the route `/warehouse-orders/bulk-pick`; the prototype gate removed and its stories folded into the page's own.

**What it does NOT settle:** nothing open. ⛔ Not built — backlog #80.

✅ **Built 2026-11-18.** Backend: `InventoryService.StockPickLocations` takes `transaction_ids` (4; 1–50, unique — exactly one of it or `transaction_id`, message CEL) in the SAME one statement scoped to the caller's warehouse, and each location names its take (`StockPickLocation.transaction_id`, 6); the single pick page's call is unchanged. The orders' lines: no warehouse read gave lines for a set of ids, so `OrderService.OrderPickLines` (selling, `order_pick_lines.go`) answers 1–50 ids that ship FROM the warehouse, in the asked order, with take, shop, ref, courier, resi and lines — no money. Cap 50 = the list's largest page. Perf: 1 statement, 50 takes ≈1.3 ms over 500 000 placement log rows; OrderPickLines 2 statements, 50 ids ≈1.7 ms over 50 000 orders — no index added. Tests `stock_pick_locations_test.go` (+3), `order_pick_lines_test.go` (5), `TestPerf_StockPickLocationsManyTakes`, `TestPerf_OrderPickLines`, mutation-checked. Frontend: route `/warehouse-orders/bulk-pick` (`pages/bulk-pick`, `useBulkPick` in `features/picking/queries.ts`), the Dikonfirmasi bar's *Daftar Ambil* live (`pages/pick-queue`), the gate `bulkPickPrototype.tsx` deleted, its stories folded into `Pages/Warehouse/BulkPick` with stubs answering the real RPCs (`.storybook/bulkPickStub.ts`, new `Reads` stories). [inventory rpc.md](../../services/inventory_service/rpc.md#many-takes-at-once--the-bulk-pick-list-built-2026-11-18), [selling rpc.md](../../services/selling_service/rpc.md#the-bulk-pick-lists-orders--orderpicklines).

---

## the-print-page-and-the-courier-count-prototype-is-accepted

> Owner (Heri), in chat (2026-11-18): *"A"*, as recommended — to the design accept of backlog #79 + #83, the print page and the handover's count per courier (Storybook `Pages/Warehouse/PrintReceipts` and `Pages/Warehouse/PickQueuePage/PrototypePrintAndHandover`; screenshots `01_print_page_desktop` … `06_handover_counts_phone`, today's two screens last as BEFORE): A accept as drawn — *Konfirmasi setelah dicetak* ON every time the page opens, not remembered; B accept with changes. From his flow ([docs/business/inventory/order.md](../../business/inventory/order.md):113–124, *print, then Order set Processed*) and his checklist ([inventory/order.md](../../acceptances/inventory/order.md):133–142, 207).

**The verdict.** The prototype is the design to build:

| part | as accepted |
| --- | --- |
| the door | **Cetak Resi** on the list's bulk bar opens the print page with the ticked orders, in the list's order |
| the page | each chosen order listed; one with no label is named **before** printing; ✕ takes an order off; Back returns where it was opened |
| **Konfirmasi setelah dicetak** | ON each time the page opens (not remembered); after the one merged PDF is made, the *Perlu konfirmasi* orders in it move to *Dikonfirmasi* in one status change; a reprint keeps its step; an order left out (no label) keeps its step; printing again moves nothing |
| a monitor | prints (a read) but moves nothing — the switch off and locked ([the-admin-team-monitors-read-only](../../business/user/context_decision.md#the-admin-team-monitors-read-only)) |
| the unboxing switch | drawn as a placeholder that prints nothing — its wording and place are asked next |
| **Per kurir** (#83) | in *Serah ke Kurir*: parcels counted per courier over the scans that are ready or handed over, most first, with the total; wrong-step / not-found scans not counted; on screen only — nothing printed or stored |
| phone | one header row, settings above, each order a block |

**The backend step:** one read for the chosen orders (the page reads them one by one in the prototype — ⚠ interim, as the restock labels did before [the-labels-mark-their-one-by-one-read](restock_decision.md#the-labels-mark-their-one-by-one-read)); the route; the status change after the PDF through the existing status change; the gates removed and the stories folded into the pages' own.

**What it does NOT settle:** the unboxing warning's text and place; whether a single order's *Print Label* (the row's ⋯ menu) opens this page too — until answered the row menu prints at once as today. ⛔ Not built — backlog #79, #83.

✅ **Built 2026-11-18 — the print page and Per kurir are live.** `/warehouse-orders/print` is the page (`pages/print-receipts`, Storybook `Pages/Warehouse/PrintReceipts`); the list bar's *Cetak Resi* opens it with the ticked orders in the list's order, and a row's ⋯ *Print Label* with its one order ([a-rows-print-label-opens-the-print-page](#a-rows-print-label-opens-the-print-page)). The chosen orders are read in ONE call — the new selling read `OrderPrintByIds` (1–50 ids, OrderLabels' ships-from check, each order's step, shop, ref, courier, resi and `has_label`, no money; one primary-key statement, 0.5–0.9 ms for 50 among 50 000 orders) — so the prototype's one `OrderDetail` per order and its `interim` mark are gone; with the unboxing switch built ([the-unboxing-warning-is-one-sentence-on-each-label](#the-unboxing-warning-is-one-sentence-on-each-label)) `pages/print-receipts/pending.ts` is deleted. *Konfirmasi setelah dicetak* is ON at every open: after `OrderLabels` makes the PDF, the *Perlu konfirmasi* orders in it move to *Dikonfirmasi* in ONE `OrderStatusChange`; a reprint, an order left out and a second print move nothing; a monitor's switch is off and locked. *Per kurir* draws in *Serah ke Kurir* (`CourierCounts`). Both gates (`print-receipts/prototype.tsx`, `pick-queue/components/handoverCountsPrototype.tsx`) are deleted and `PrototypePrintAndHandover` is folded into `Pages/Warehouse/PickQueuePage` (`CetakResiOpensThePrintPage`, `PrintLabelOpensThePrintPageWithItsOrder`, `HandoverCounts…`). Tests `order_print_by_ids_test.go` and its perf probe; flow in [rpc.md](../../services/selling_service/rpc.md#the-print-pages-orders--orderprintbyids).

🔄 *(2026-12-02)* **The page shows each label, not a list of orders** — [the-print-page-previews-each-label](#the-print-page-previews-each-label). *The page* row above (each chosen order listed) and *after the one merged PDF is made* no longer describe it: each label is drawn under its AWB marker, and Print is the browser's print of them ([the-labels-print-through-the-browser](#the-labels-print-through-the-browser)). The door, Konfirmasi setelah dicetak, the monitor and Per kurir are unchanged.

---

## the-unboxing-warning-is-one-sentence-on-each-label

> Owner (Heri), in chat (2026-11-18): *"A"*, as recommended — to: what should the unboxing-video warning say, and where does it print? (his checklist, [inventory/order.md](../../acceptances/inventory/order.md):133–137 — *print receipts (unboxing warning on / off) … unboxing video warning printed*). A: one fixed sentence, printed on each label page when the switch is on — the wording his (the agent's *"Wajib video unboxing saat membuka paket"* was only an example; asked *"is … from toni?"*, it is in no doc), the switch remembered on the device as [the-label-settings-are-remembered](restock_decision.md#the-label-settings-are-remembered); B: each selling team's own text from its settings; C: a separate warning sheet after each label.

**The verdict.** The print page's **unboxing switch** prints **one fixed sentence on every label page** of the PDF when it is on; off, the labels print as they are. The switch is **remembered on the device**. Follows [the-print-page-and-the-courier-count-prototype-is-accepted](#the-print-page-and-the-courier-count-prototype-is-accepted).

*(Not decided yet: the sentence itself — the owner's wording, asked next. Not asked — the build's default: the server stamps it in the page's margin, in Indonesian whatever the screen's language.)* ⛔ Not built — backlog #79.

🔄 *(2026-11-18)* **Settled in chat — the sentence.** Owner: *"A"* — to: what exactly should it say? A: *"Wajib video unboxing saat membuka paket"* (the agent's example); B: his own words. So every label page prints **Wajib video unboxing saat membuka paket** when the switch is on.

✅ **Built 2026-11-18.** `OrderLabels` gains `unboxing_warning` (field 3): on, the one constant `unboxingWarning` in `order_labels.go` — *Wajib video unboxing saat membuka paket*, in Indonesian whatever the screen's language — is stamped along the bottom margin of EVERY page of the PDF, a photo's page too, by `san_pdf_merge.StampEveryPage` (pdfcpu, the merge's own library: centred 4 pt above the edge, 75 % of the page's width), and one order asked with it is merged and stored too, since its own file has no such line; off, the labels print as they are. A stamp that cannot be drawn fails the print. The print page's switch is remembered on the device (`print-receipts.unboxing.v1`, only *on* stored, as [the-label-settings-are-remembered](restock_decision.md#the-label-settings-are-remembered)) and sent with Print; the result says every label page carries it. No pending mark is left. +38 ms on a 50-label merge. Tests `TestOrderLabels_TheUnboxingWarningIsOnEveryPage` / `TestOrderLabels_NoUnboxingWarningStampsNone`, `TestMerge_TheStampIsOnEveryPage` / `TestMerge_NoStampStampsNone`; stories `The unboxing warning prints`, `The unboxing switch is remembered` ([rpc.md](../../services/selling_service/rpc.md#the-labels-a-warehouse-prints--orderlabels)).

🔄 *(2026-12-02)* **Replaced by the owner's box** — [the-warning-box-prints-at-the-labels-foot](#the-warning-box-prints-at-the-labels-foot): the warning is the box he drew, with his words, drawn by the page at the paper's foot, its colours invertible. The print page no longer asks OrderLabels for `unboxing_warning`; a device that had this switch on opens with the box on.

---

## a-rows-print-label-opens-the-print-page

> Owner (Heri), in chat (2026-11-18): *"A"*, as recommended — to: the *Print Label* in a single order's ⋯ menu (today it opens that order's label file at once, no status move; the accepted print page opens only from the bulk bar — [the-print-page-and-the-courier-count-prototype-is-accepted](#the-print-page-and-the-courier-count-prototype-is-accepted)). A: the row's *Print Label* opens the print page with that one order, so printing one *Perlu konfirmasi* order also confirms it, as in his flow (print, then processed); the order page's label card keeps opening the file just to look, with no move; B: only the bulk bar opens the page, the row menu prints at once and a single order needs *Ubah Langkah*; C: every place that opens a label (the row menu and the order page) goes through the page.

**The verdict.** The list row's ⋯ **Print Label** opens the **print page with that one order** — the same page, switches and rules as the bulk bar's *Cetak Resi* (confirm after printing ON; a reprint keeps its step). The **order page's label card** stays a viewer: it opens the file and moves nothing. ⛔ Not built — backlog #79.

✅ **Built 2026-11-18.** The list row's ⋯ *Print Label* (`pick-queue-print-<id>`, still off for an order with no label attached) opens `/warehouse-orders/print?ids=<that id>` with the way back to the list, where Print runs the bar's rules; the order page's label card (`ReceiptCard`, `useOrderLabels().openLabel`) is unchanged — it opens the file and moves nothing. Story `PrintLabelOpensThePrintPageWithItsOrder` (Pages/Warehouse/PickQueuePage).

---

## the-reprint-label-prototype-is-accepted

> Owner (Heri), in chat (2026-11-20): *"A"*, as recommended — the second and last question of the #98 prototype's accept (pictures `D:/hermes/profiles/revamp_dev/accepts/accept98/` 01–14, README there): *"Should the warehouse list get a Perlu cetak ulang filter? **A** add the filter, so the crew can tick every marked order and print them all with one Cetak Resi — the design is approved as drawn, and the badge also goes on the Daftar Ambil (bulk pick) list; **B** no filter, badge only — the rest approved as drawn; **C** change something first."* The message listed what *as drawn* means (below). The first question: [a-parcel-marked-for-reprint-is-not-handed-over](../../business/inventory/order_decision.md#a-parcel-marked-for-reprint-is-not-handed-over).

**The verdict.** The *Cetak ulang label* design ([a-changed-label-asks-the-warehouse-to-reprint](../../business/inventory/order_decision.md#a-changed-label-asks-the-warehouse-to-reprint)) is accepted as drawn, with:
- the warehouse list (`/warehouse-orders`, `pages/pick-queue`): the badge beside the status (desktop row; a line of its own in the phone block), and a **Perlu cetak ulang** filter (server-side, in the URL; the tab counts follow it);
- the **Daftar Ambil** (bulk pick, `/warehouse-orders/bulk-pick`) order blocks carry the badge too;
- the pick page: a line under the title — the badge, why, and **Cetak Resi** opening the print page with that one order;
- the print page (#79): the badge under the order's label and *N perlu cetak ulang* on the list line; its Print clears the badge everywhere;
- the seller's Edit Resi: one line when the label was already printed (*saving asks the warehouse to print again*).

*(As drawn — listed to the owner in the accept message:)*

| | |
| --- | --- |
| when it shows | pending, processed, picked (where Edit Resi is offered); nothing from shipping on |
| what counts as a print | only the print page's Print, for each order the PDF included; viewing the label on the order page does not count |
| the seller | one line in Edit Resi; nothing on the seller's list or order page; no notification |
| a label file removed | the badge stays until a new file is attached (the print page names it *No label*) |
| a change after the reprint | marks it again; a change before any print shows nothing |
| a reprint | writes no timeline row; keeps the order's step |

Wording: README's table (en / id) — *Cetak ulang label* is the decision's own words; the rest is the prototype's.

⚠ Not built — go-live is backlog #98.

✅ **Built 2026-11-20 (backlog #98) — live, the prototype deleted.** The pieces are [ReprintLabel.tsx](../../../frontend/src/features/orders/ReprintLabel.tsx), each drawing the server's `reprint_label` only:

| where | how | testid |
| --- | --- | --- |
| warehouse list, desktop row | the badge beside the status, one line (`StatusWithReprint`) | `order-reprint-label-<id>` |
| warehouse list, phone block | a line of its own under the first (`ReprintLabelBlockLine`) | `order-reprint-label-<id>` |
| *Perlu cetak ulang* | a checkbox in its own FilterField; `?reprint=1`; sent as `OrderListFilter.reprint_label` / `OrderStatFilter.reprint_label`, so the tab counts follow | `warehouse-orders-reprint-filter`, `-field` |
| Daftar Ambil (Per pesanan) | the badge in the order's head (desktop), its own line (phone); `OrderPick.reprint_label` | `bulk-pick-reprint-label-<id>` |
| pick page | the line under the title: badge, why, *Cetak Resi* → the print page with this order | `pick-reprint-label-line`, `pick-reprint-label`, `pick-reprint-label-print` |
| print page | the badge under the label, *N to reprint* on the list line (🔄 2026-12-02: the badge on the order's AWB row, the count line gone — [the-print-page-is-nav-preview-settings](#the-print-page-is-nav-preview-settings); 🔄 again the same day: the printer ICON on the row's status line and its resi highlighted yellow, no badge, and *Cetak ulang* counted in the summary in yellow — [an-awb-row-is-its-resi-status-and-label](#an-awb-row-is-its-resi-status-and-label)); Print sends `record_print: true` and re-reads every order query | `print-receipts-reprint-<id>` |
| handover scan | *Cetak ulang label dulu*, the wrong sound, no move asked | `handover-entry-<resi>` `data-state="reprint"`, `handover-reprint-<resi>` |
| seller's Edit Resi | one line when `label_printed_at_unix` > 0 | `edit-receipt-reprint-hint` |

Stories (the prototype's, folded live): `Pages/Warehouse/PickQueuePage/ReprintLabel`, `Pages/Order/PickOrderPage/ReprintLabel`, `Pages/Warehouse/PrintReceipts/ReprintLabel`, `Features/Orders/EditReceiptDialog/ReprintLabel`, and new `Pages/Warehouse/BulkPick/ReprintLabel` (Daftar Ambil); the stub keeps the two stamps and the rule in `.storybook/reprintLabelScenario.ts`.

---

## the-warehouse-order-pages-share-one-folder

> Owner, in chat (2026-11-30) — asked which warehouse order pages were missing, the agent recommended gathering the
> scattered stories into one folder; *"yaps, selain return …"*, then, seeing only the new order page moved:
> *"cuma detail aja? halaman lainnya mana? aku mau semua order warehouse atau warehouse order, lalu di dalamnya ada
> detail dan halaman-halaman lain"*.

**Why.** The warehouse's order screens sat in three Storybook folders under four names — the list in
`Pages/Warehouse/PickQueuePage`, the pick page in `Pages/Order/PickOrderPage` beside the SELLER's screens, the print and
bulk pick pages in `Pages/Warehouse` with the returns' — so the folder did not say which screens make up the warehouse's
order work, and the pick page read as a seller's screen.

```mermaid
flowchart TB
  F["Pages / Warehouse Order"] --> L["List — /warehouse-orders"]
  F --> D["Detail — /warehouse-orders/:id/detail"]
  F --> P["Print Labels — /warehouse-orders/print"]
  F --> B["Bulk Pick — /warehouse-orders/bulk-pick"]
  F --> K["Pick — /warehouse-orders/:id"]
  W["Pages / Warehouse"] --> R1["OrderReturnAccept"]
  W --> R2["ReturnsPage"]
```

| | |
| --- | --- |
| the folder | `Pages/Warehouse Order` — the owner's words |
| inside it | **List** (`pages/pick-queue`), **Detail** (`pages/warehouse-order-detail`), **Print Labels** (`pages/print-receipts`), **Bulk Pick** (`pages/bulk-pick`), **Pick** (`pages/pick-order`) — each page's own sub-folders under it (*List/Tags*, *Detail/Header*, …) |
| the order | the crew's: the list, one order's page, then print, pick for many, pick one — `storySort` in `.storybook/preview.tsx`; the folder leads *Pages* |
| not in it | the returns' screens (*"selain return"*) — `Pages/Warehouse/OrderReturnAccept`, `Pages/Warehouse/ReturnsPage`. The OLD warehouse list (`Pages/Order/WarehouseOrderListPage`) is retired, not moved ([the-old-warehouse-list-is-retired](#the-old-warehouse-list-is-retired)) |
| the List's stories | in folders by the part of the screen, like Detail's ([the-list-stories-are-in-folders-by-part](#the-list-stories-are-in-folders-by-part)) |
| unchanged | the code's folders and routes; only the stories' `title`s moved. Older entries in this file and in the development state name the old titles as they were then |

---

## the-old-warehouse-list-is-retired

> Owner, in chat (2026-11-30): *"ya, pensiunkan yang lama"* — to the agent's recommendation: send a warehouse team on
> `/orders` to `/warehouse-orders`, and delete the old list and its stories.

**Why.** [the-two-ends-are-two-screens](#the-two-ends-are-two-screens) kept the warehouse's old list at `/orders` until
its own was designed. Its own went live on 2026-11-09 ([the-warehouse-order-list-is-accepted](#the-warehouse-order-list-is-accepted));
the warehouse's menu leads there, and the old one was reachable only by typing `/orders` — a second list nobody
maintained, opening the old tabbed detail.

```mermaid
flowchart LR
  O["/orders"] --> T{"team type"}
  T -->|"WAREHOUSE"| W["/warehouse-orders — replace, no history entry"]
  T -->|"SELLING, ROOT, ADMIN"| S["SellerOrders — unchanged"]
```

| | |
| --- | --- |
| `/orders` for a warehouse | a `<Navigate replace>` to `/warehouse-orders` (`pages/orders/index.tsx`) — a component, not a loader redirect, because which list is the team's type, read from the team context |
| deleted | `pages/orders/WarehouseOrders.tsx`, its story `Pages/Order/WarehouseOrderListPage`, and `components/OrderStatRow.tsx` (it had no other reader) |
| pinned | `AWarehouseOnOrdersLandsOnItsList` (`Pages/Order/SellerOrderListPage`) |
| NOT retired | the old tabbed warehouse detail at `/orders/:orderId` (`pages/order-detail/WarehouseOrderDetail.tsx`) — acceptance e2e specs read its timeline; it goes when the owner retires it, with those specs ([the-warehouse-order-has-its-own-page](warehouse_order_detail_decision.md#the-warehouse-order-has-its-own-page)) |
| e2e | none reads the old list as a warehouse — every `/orders` visit in `frontend/e2e` runs as a seller or Root |

---

## the-list-stories-are-in-folders-by-part

> Owner, in chat (2026-11-30): *"lalu pecah story list"* — to the agent's note that the list's 40-odd stories, its dialogs
> among them, sat in one file.

**The verdict.** `Pages/Warehouse Order/List` follows
[stories-are-grouped-by-the-part-of-the-screen](context_decision.md#stories-are-grouped-by-the-part-of-the-screen):
`index.stories.tsx` holds Default and Mobile; `stories/<Part>.stories.tsx` one part each, every dialog its own;
`stories/kit.tsx` what they share. The parts and their stories are listed in `index.stories.tsx`'s head.

---

## the-packed-step-is-shown-ahead-of-its-status

> Owner, in chat (2026-12-01) — recalling the old steps *"menunggu diproses ke diambil ke siap dikemas ke selesai dikemas
> ke diserahkan ke kurir"*, then: *"perlu 1 status untuk dikemas, kasih saja sebagai warning — selesai dikemas"*.

**Why.** Since 2026-10-21 the warehouse's steps are statuses, and *Dikemas* went with the status that held it
([the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps)'s 🔄): a parcel picked and a
parcel boxed and labelled, waiting for the courier, are both *Sudah diambil*. The crew needs the second one told apart.
No status holds it, so the screen shows the step AHEAD of it, said with a ⚠ — as *Sudah diserahkan* was shown, switched
off, before `shipping` existed.

```mermaid
flowchart LR
  A["Perlu konfirmasi"] --> B["Dikonfirmasi"] --> C["Sudah diambil"]
  C -.->|"⚠ no status"| P["Selesai dikemas — off"]
  P -.-> D["Sudah diserahkan"]
  C -->|"today: the handover scan"| D
```

| | |
| --- | --- |
| where | the warehouse list's tab row, between **Sudah diambil** and **Sudah diserahkan** — *Selesai dikemas* / *Packed* |
| how | switched off (`disabled`), no count, the ⚠ **1** beside its name; a click moves nothing and it is no value of the `step` URL state |
| the strip | the list's one pending row (`pages/pick-queue/pending.ts`, kind `missing`): a packed parcel is still counted under Sudah diambil, and nothing moves an order into this step |
| ⚠ against a business decision | `conflict: true` ([a-conflict-with-a-business-decision-is-said-in-its-mark](context_decision.md#a-conflict-with-a-business-decision-is-said-in-its-mark)): the business status diagram ([order/context.md](../../business/order/context.md), [the-status-move-is-the-only-journey](../../business/order/context_decision.md#the-status-move-is-the-only-journey)) has eleven statuses and no packed one — packing happens ([inventory/order.md](../../business/inventory/order.md)'s *Packing Process*), but the order goes from `picked` straight to `shipping`. The tab says so in its mark; the status itself waits on the business record |
| unchanged | every real tab, its count and the URL; the handover scan still takes Sudah diambil parcels; no row, badge, menu item or page action names the step yet |
| pinned | `Pages/Warehouse Order/List/Tabs` *Packed ahead of its status*; *Only the packed step is marked* (Rows); the Retur story's tab order |

**What it does NOT settle:** whether the step gets its move on screen too — a *Tandai Selesai Dikemas* on the pick page
and the row menu, the handover scan taking only packed parcels — each would be one more ⚠ until the status exists.

🔄 *(2026-12-02)* **Ended:** *Selesai dikemas* is the real `packed` status, the tab after Dikemas; the switched-off tab and its ⚠ go — owner *"selesai dikemas is packed"*: [the-steps-read-dikemas-then-selesai-dikemas](#the-steps-read-dikemas-then-selesai-dikemas).

---

## the-pick-station-design-is-accepted

> Owner (Heri), in `revamp_dev`'s Telegram chat (2026-11-30), on picking many orders fast: *"in order page have one button open picker dialog, it search order and scan pick, so repetitive set pick on there, give your design to me first"*. Shown the design as MOCKS drawn over today's `Pages/Warehouse/PickQueuePage` stories (`D:/hermes/profiles/revamp_dev/accepts/q_pick_station/`, 01–02 BEFORE, 02–07 MOCK, `mock.js`) and asked: A (recommended) yes as drawn — the order turns Diambil by itself when every item matches, *Ambil Pesanan* replaces *Pindai Label*; B yes, but the crew presses *Set Diambil* themselves; C yes, but keep *Pindai Label* and add *Ambil Pesanan* beside it. Answer: *"A"*, **as recommended**.

**The verdict.** The warehouse list's **Pindai Label** becomes **Ambil Pesanan**: one button opens a **pick station** — a dialog (full screen on a phone) where the crew picks order after order without leaving it.

```mermaid
flowchart LR
  B["Ambil Pesanan"] --> L["scan a label - or type a resi / order no. + Enter"]
  L --> O["the order inside: tags, note, lines with racks, scanned x of n"]
  O --> S["scan each item - wrong or one too many refused with the sound"]
  S -->|"every line exact"| D["Diambil by itself - green line, counted"]
  D --> L
  O -->|"Paksa Diambil - one confirm"| D
  O -->|"Lewati"| L
```

| | |
| --- | --- |
| the button | **Ambil Pesanan** in the list's header in place of *Pindai Label*; on a phone the pinned icon ([scan-label-stays-an-icon-on-a-phone](#scan-label-stays-an-icon-on-a-phone)) |
| opens on | a focused label field — *Pindai label pesanan*: a resi, marketplace ref or order id, looked up as today ([scan-label-opens-the-pick-page](#scan-label-opens-the-pick-page)); typed + Enter works too |
| the header | *Ambil Pesanan* and **✓ N diambil sesi ini** (this session's count) |
| an order found | shown INSIDE the station: the ref, shop, customer, courier, its status, tags and notes; each line — product, code, quantity, its racks, **Dipindai x / n** (green ✓ when exact) — then the focused *Pindai barang* field |
| item scans | as the pick page ([the-item-scans-live-on-the-page](../../business/inventory/order_decision.md#the-item-scans-live-on-the-page)): counted in the station only; an unknown good or one too many refused with the wrong sound |
| every line exact | the order turns **Sudah diambil BY ITSELF** (one `OrderStatusChange` to picked) — a green line *✓ <ref> diambil — semua barang cocok*, the count +1, the label field focused for the next order |
| Set Diambil | a button too (off until every line is exact) — the same move by hand |
| Paksa Diambil | the forced move ([a-warehouse-may-force-an-order-to-picked-without-scanning](../../business/inventory/order_decision.md#a-warehouse-may-force-an-order-to-picked-without-scanning)): one confirm, the history marks *dipaksa, tanpa scan* with who |
| Lewati | clears the order unchanged; the label field is ready again |
| Baru saja diambil | the session's picked orders, newest first — ref, shop · courier, time, *dipaksa, tanpa scan* when forced, and **Buka** (its pick page) |

⚠ My readings (the build follows them unless the owner says otherwise): a label matching **several** live orders lists them and opens none, as today ([two-orders-on-one-label-are-shown-not-chosen](../../business/inventory/order_decision.md#two-orders-on-one-label-are-shown-not-chosen)) — the crew picks one; an order that is **not Dikonfirmasi** is shown with its status and *Buka*, with nothing to scan; a **missing good** goes back through the pick page (*Buka*), where the way back to pending lives; **a team that only monitors** keeps today's *Pindai Label* (it opens the pick page to read); the session's count and list live in that browser only; the pick page keeps its own *Set Picked* by hand.

It amends [scan-label-opens-the-pick-page](#scan-label-opens-the-pick-page) (the scan now picks in the station; the pick page opens from *Buka*) and [the-item-scans-live-on-the-page](../../business/inventory/order_decision.md#the-item-scans-live-on-the-page) (in the station, every line exact moves the order by itself).

⛔ Not built — backlog #182: the Storybook prototype and its accept first ([design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)), then live.

🔄 *(2026-11-30)* A list row ALSO gets a status popup with Picked two ways — [a-row-status-popup-offers-picked-two-ways](#a-row-status-popup-offers-picked-two-ways); its *Ambil dengan scan* opens this station with the order already in it.

🔄 *(2026-11-30)* **Words** — the status reads **Dikemas** ([the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas)): *Diambil* here becomes *Dikemas* (*Paksa Dikemas*, *Set Dikemas*, *Kemas dengan scan*, *N dikemas sesi ini*).

🔄 *(2026-11-30)* **Prototype built** (backlog #182, Storybook only — [design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)): `Pages/Warehouse/PickQueuePage/PickStationPrototype` on stubs — *Ambil Pesanan* in *Pindai Label*'s place for a writer (the pinned icon on a phone; a monitor keeps *Pindai Label*), the station with the real label lookup, the order inside (ref, shop, customer, courier, status, tags, notes, each line's racks), the pick page's own item scan, every line exact → one `OrderStatusChange` to picked by itself, *Paksa Dikemas* with its one confirm, *Lewati*, *Baru saja dikemas* with *Buka*, several / not Dikonfirmasi / none, full screen on a phone — its own words already say *Dikemas* ([the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas)). No proto, migration or live change: the header rides `usePickStationDoor` in `pages/pick-queue/pickStationPrototype.tsx` (*Scan Label* unchanged in the app). It waits on the owner's design accept; the ⛔ line above stands.

🔄 *(2026-12-01)* **Prototype accept, point 1 — one table** — the Storybook prototype (`D:/hermes/profiles/revamp_dev/accepts/182/`, 04) listed each line twice (the racks table, then the reused item scan's list) with the hand button inside the scan card; asked A (recommended) one table *Produk · Jml · Rak · Dipindai* as the mock, *Set Dikemas* in the footer beside *Paksa Dikemas* and *Lewati*, the pick page unchanged; B keep two lists; C one table on the pick page too. Owner: *"A"*. The live build gives the item scan an optional racks slot so the station draws ONE table; the pick page stays as it is.

🔄 *(2026-12-01)* **Prototype accept, point 2 — the forced mark is stored** — the prototype showed *dipaksa, tanpa scan* only in the session list (07); asked A (recommended) a real mark on that status move — the history reads *Dikemas · dipaksa, tanpa scan · oleh <who>*, forced moves can be counted and filtered later; B a note line only, never countable; C the mark plus a *Dipaksa* tag on the list until handover. Owner: *"A"*. Live: `OrderStatusChange` takes a `forced` flag, allowed only for a warehouse writer's `processed → packed` (refused elsewhere), stored on that move's timeline row (a selling migration); the history line and every door that forces (the station, the row popup, *Ubah Langkah*) send it.

🔄 *(2026-12-01)* **Prototype accept, point 3 — the button is Kemas Pesanan** — after the status became *Dikemas* ([the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas)), asked A (recommended) **Kemas Pesanan**, matching the window's result and the row popup's *Kemas dengan scan*; B keep *Ambil Pesanan*; C *Pindai Kemas*. Owner: *"A"*. The header button, the phone's pinned icon and the station's title read *Kemas Pesanan* (en *Pack Orders*); *Ambil Pesanan* above is replaced.

🔄 *(2026-12-01)* **The prototype is accepted** — [the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted).

✅ Built 2026-12-01 (backlog #182) as accepted — [the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted)'s ✅ line: *Kemas Pesanan* in *Pindai Label*'s place for a writer, every line exact moves the order to Dikemas by itself, *Paksa Dikemas* sends `forced` and the history keeps *dipaksa, tanpa scan* with who.

---

## a-row-status-popup-offers-picked-two-ways

> Owner (Heri), in `revamp_dev`'s Telegram chat (2026-11-30), asked whether a list row still needs a status popup now that the pick station exists ([the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted)) — A (recommended) no new popup, the row's ⋯ gains *Paksa Diambil*; B add the Status badge popup as well; C move every status change from ⋯ into the badge popup: *"Still needed, two way, set picked without scan good and normal"* — B, with Picked offered two ways.

**The verdict.** Each row of the warehouse list gets a **status popup**, opened from its **Status** badge, as the owner first asked (*"Warehouse order page need change status online with popup"*). For a confirmed order it offers **Picked two ways**:

| | |
| --- | --- |
| opened by | a click on the row's Status badge (desktop row and phone block); a writer only — a monitoring team's badge stays a plain badge |
| lists | the moves this order may make today ([a-warehouse-step-moves-by-the-old-systems-table](#a-warehouse-step-moves-by-the-old-systems-table), the server's table) — a move back asks its note in the popup, as the step-back dialog does |
| Picked, normal | **Ambil dengan scan** — the pick station opens with THIS order already in it, the item field focused (⚠ my reading of *"normal"*: the station, not the pick page) |
| Picked, without scanning | **Paksa Diambil** — one confirm, the history marks *dipaksa, tanpa scan* with who ([a-warehouse-may-force-an-order-to-picked-without-scanning](../../business/inventory/order_decision.md#a-warehouse-may-force-an-order-to-picked-without-scanning)) |
| the row after a move | updates in place, the list stays where it was |
| the ⋯ menu | stays as today (find the parcel, print, open, its moves) — ⚠ my reading: B adds the popup, it takes nothing away |

⛔ Not built — backlog #182, in the same Storybook prototype as the station and its accept.

🔄 *(2026-11-30)* **Words** — the status reads **Dikemas** ([the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas)): *Diambil* here becomes *Dikemas* (*Paksa Dikemas*, *Set Dikemas*, *Kemas dengan scan*, *N dikemas sesi ini*).

🔄 *(2026-11-30)* **Prototype built** (backlog #182, with the pick station, Storybook only — [design-accept-blocks](../../development_lifecycle_decision.md#design-accept-blocks)): `Pages/Warehouse/PickQueuePage/StatusPopupPrototype` — a writer's Status badge (desktop row and phone block) opens the popup: the ⋯ menu's moves (`STEP_MOVES`), a move back asking its note inside, and for a Dikonfirmasi order *Kemas dengan scan* (the station with that order in it) and *Paksa Dikemas* (the station's confirm); a monitor's badge stays plain, the ⋯ menu is unchanged. The badge rides `RowStatusPopup`, which is the plain badge in the app. It waits on the owner's design accept; the ⛔ line above stands.

🔄 *(2026-12-01)* **The prototype is accepted** — [the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted).

✅ Built 2026-12-01 (backlog #182, live): a writer's Status badge on the desktop row and the phone block (`pick-queue-status-<id>`) opens the popup (`pages/pick-queue/components/RowStatusPopup.tsx`) — the order's moves from `STEP_MOVES`, a move back with its required note inside, and for a Dikonfirmasi order *Kemas dengan scan* (the station with that order inside) and *Paksa Dikemas* (one confirm, the move sent `forced`); after a move the list re-reads, as the ⋯ menu's moves. A monitor's badge and an order with no move left stay the plain badge; the ⋯ menu is unchanged.

🔄 *(2026-12-29)* The popup is boxes, the scan way reads Ambil & Kemas and opens the pick, and going back is a dialog — [ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts).

🔄 *(2026-12-30)* The scan way reads *Daftar Ambil* — [pick-is-one-act](#pick-is-one-act).

---

## the-picked-step-reads-dikemas

> Owner (Heri), in `revamp_dev`'s Telegram chat (2026-11-30): *"Is we have packed ?"* — told packing has no status ([picked-and-shipping-are-order-statuses](../../business/order/context_decision.md#picked-and-shipping-are-order-statuses)) — then *"Is packed more suitable than picked ?"*. Asked: A (recommended when the one who scans packs right away) rename *Sudah diambil* to **Dikemas** everywhere, the status unchanged inside; B keep *Sudah diambil*; C two steps, *Diambil* then *Dikemas*. Answer: *"Because after scan, it's packed directly"* — **A**.

**The verdict.** The `picked` status is **named Dikemas** (en **Packed**) on every screen: after the item scan the crew packs the parcel at once, so an order in that status is a packed parcel waiting for the courier. Only the words change.

| | |
| --- | --- |
| the status inside | unchanged — `ORDER_STATUS_PICKED`, `processed → picked`, `picked → shipping`; no proto, migration or server change |
| renamed | every place the status is shown: the warehouse list's tab and badges, *Ubah Langkah*, the row menu and popup, the pick page, the seller's step filter and order badges (they read the same step labels), counts and exports' status text, the order's history line |
| the pick station | its words follow: *✓ <ref> dikemas — semua barang cocok*, **N dikemas sesi ini**, *Set Dikemas*, **Paksa Dikemas** (*dipaksa, tanpa scan* unchanged), and the row popup's *Kemas dengan scan* — ⚠ my reading: the button keeps the accepted name *Ambil Pesanan* (asked with the prototype) |
| packing | is no longer a step after the status — it happens with it, at the table |
| tests | the e2e tester updates the texts its specs read; acceptance rows speak of the status by its new name from now on |

It amends [picked-is-a-warehouse-step](../../business/order/context_decision.md#picked-is-a-warehouse-step) (*"Picked … not yet packed"*: in this warehouse the scan and the packing are one moment) and the words of [the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted) and [a-row-status-popup-offers-picked-two-ways](#a-row-status-popup-offers-picked-two-ways).

⛔ Not built — backlog #183 (words only).

🔄 *(2026-11-30)* **The status inside is renamed too** — owner *"B"*, *"We don't go production, so it's safe"*: [the-picked-status-is-renamed-packed-inside-too](../../business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too). The *status inside — unchanged* row above no longer holds; the words stand.

✅ Built 2026-12-01 (backlog #183, with [the-picked-status-is-renamed-packed-inside-too](../../business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too)). The status reads **Dikemas** / **Packed** on the warehouse list's tab and badges, *Ubah Langkah*, the row menu, the order page's stepper and history line (*Dikemas*), the seller's step filter, badges and date pill, and the Order status moves count; the pick page's button is **Tandai Dikemas** / **Mark Packed** (its help line and toast *Ditandai dikemas* / *Marked packed* follow); a not-yet-packed order reads **Belum dikemas** / **Not packed yet** (the handover's wrong step, the bar's skip toast). The pick station prototype's own words already said Dikemas; it now moves to `packed`. The custom shipment's pick page shares the item scan and keeps its own *Tandai Sudah Diambil* (its `picked` is not the order's).

🔄 *(2026-12-02)* The `packed` status reads **Selesai dikemas** now, and *Dikemas* names the step before it (`processed`) — owner *"selesai dikemas is packed"*: [the-steps-read-dikemas-then-selesai-dikemas](#the-steps-read-dikemas-then-selesai-dikemas).

---

## the-pick-station-prototype-is-accepted

> Owner (Heri), in `revamp_dev`'s Telegram chat (2026-12-01), shown the Storybook prototype of #182 (`D:/hermes/profiles/revamp_dev/accepts/182/`, 21 pictures, `frontend/src/pages/pick-queue/pickStationPrototype.tsx`) and asked its points one at a time: one table (*"A"*), the forced mark stored (*"A"*), the button *Kemas Pesanan* (*"A"*), then the whole prototype with the smaller points as recommended — A (recommended) accept, live after #183; B accept but change a point; C more pictures first. Answer: *"A"*.

**The verdict.** The pick station and the row's status popup are accepted as the prototype draws them ([the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted), [a-row-status-popup-offers-picked-two-ways](#a-row-status-popup-offers-picked-two-ways)), words per [the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas), with:

| | |
| --- | --- |
| the button | **Kemas Pesanan** (en *Pack Orders*) — the header, the phone's pinned icon, the station's title |
| the order inside | ONE table *Produk · Jml · Rak · Dipindai* (the item scan takes the racks); *Set Dikemas* in the footer beside *Paksa Dikemas* and *Lewati*; the pick page unchanged |
| the forced mark | stored: a `forced` flag on `OrderStatusChange`, only a warehouse writer's `processed → packed`, kept on that move's timeline row; the history reads *dikemas · dipaksa, tanpa scan · oleh <who>*; the station, the row popup and *Ubah Langkah* send it |
| *N dikemas sesi ini* | counts until the browser tab closes (kept through a reload) |
| an order open in the station | the label field locked; *Lewati* frees it |
| a label on several live orders | each listed with *Buka*, none opened |
| an order not Dikonfirmasi | its status and *Buka*, nothing to scan |
| a missing good | the pick page, through *Buka* |
| an order with no move left | its Status badge stays plain — no popup |
| after a popup move | the row re-reads like the ⋯ menu's moves: it leaves its step tab, *Semua* shows its new badge |
| a monitoring team | keeps *Pindai Label* (read only); its badge stays plain |
| the forced confirm | the shared confirm dialog's colour |

Live build: the prototype seam becomes the live list (no provider), `RackLine` moves to `features/picking` (two pages use it), the server takes the forced flag + its migration, the e2e tester gets the prototype's test ids.

⛔ Not built live — backlog #182, after #183 (the status rename) is built.

✅ Built 2026-12-01 (backlog #182, live). The prototype's seam is gone: `/warehouse-orders` draws the station and the popup itself (`pages/pick-queue/components/PickStation.tsx`, `RowStatusPopup.tsx`, `ForceConfirm.tsx`). **Kemas Pesanan** / *Pack Orders* is a writer's header door and the phone's pinned icon (`warehouse-orders-pick-station`), the station's title too; a monitor keeps *Pindai Label*. ONE table *Produk · Jml · Rak · Dipindai* — the item scan's new `racks` slot (`features/picking/ItemScan.tsx`, the pick page and the custom shipment's pick page unchanged), `RackLine` moved to `features/picking`; *Tandai Dikemas* in the footer beside *Paksa Dikemas* and *Lewati* (`pick-station-set`). The forced mark is stored: `OrderStatusChange.forced`, selling `00058` (`order_timeline_logs.forced`), sent by the station, the row popup and *Ubah Langkah* (`pick-queue-bulk-force`), read back on the order's history. *N dikemas sesi ini* and *Baru saja dikemas* are the browser tab's sessionStorage (`pages/pick-queue/pickSession.ts`, kept through a reload). Stories `Pages/Warehouse/PickQueuePage/PickStation`, `…/StatusPopup`, `…/BulkForce` keep the prototype's test ids.

---

## the-steps-read-dikemas-then-selesai-dikemas

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-02), asked after the merge of hfrada's push put his switched-off
> *Selesai dikemas* tab beside our real *Dikemas* (A: Dikemas is that step, drop the off tab · B: Selesai dikemas is a later
> step, a new status): *"Dikemas is step after confirming order"* — *"and selesai dikemas is packed"*.

**The verdict.** The warehouse's steps read, in order:

| status | step (id) | step (en) | was |
| --- | --- | --- | --- |
| `pending` | Perlu konfirmasi | To Confirm | unchanged |
| `processed` | **Dikemas** | **Packing** ⚠ | Dikonfirmasi / Confirmed |
| `packed` | **Selesai dikemas** | **Packed** | Dikemas / Packed |
| `shipping` | Sudah diserahkan | Handed over | unchanged |

- Confirming an order puts it in **Dikemas** — the crew picks and packs it; the pick page's move puts it in **Selesai
  dikemas**, a packed parcel waiting for the courier.
- The switched-off *Selesai dikemas* tab ([the-packed-step-is-shown-ahead-of-its-status](#the-packed-step-is-shown-ahead-of-its-status))
  goes with its ⚠ and its pending entry: its step is the real `packed` status now, the tab after Dikemas.
- No status, proto, migration or server change — words only.
- ⚠ my readings: the en word for `processed` is *Packing*; the step words follow everywhere the STEP is named (the
  warehouse list's tabs and row badges, *Ubah Langkah*, the row menu and popup, the pick page and pick station, the
  warehouse order page, the seller's step filter, counts and exports' step text, the order's history line); a move button
  names the step it moves to (*Tandai N Pesanan Selesai Dikemas*, *Set Selesai Dikemas*, *Paksa Selesai Dikemas*); the
  seller's own order-status names (*Diproses* for `processed`) stay unless they read the step words.

It amends [the-confirmed-step-reads-dikonfirmasi](#the-confirmed-step-reads-dikonfirmasi) and
[the-picked-step-reads-dikemas](#the-picked-step-reads-dikemas), and ends
[the-packed-step-is-shown-ahead-of-its-status](#the-packed-step-is-shown-ahead-of-its-status)'s switched-off tab.

⛔ Not built — backlog #239 (words only).

✅ Built 2026-12-02 (backlog #239, words only). `processed` reads **Dikemas** / **Packing** and `packed` **Selesai dikemas** / **Packed** on the warehouse list's tabs and row badges, *Ubah Langkah* and the row menu and popup (*Pindah ke Dikemas*, *Paksa Selesai Dikemas*), the pick page (*Tandai N Pesanan Selesai Dikemas*, its help line and toast), the pick station (*Tandai Selesai Dikemas*, *Paksa Selesai Dikemas*, *<ref> selesai dikemas*, *N selesai dikemas sesi ini*, *Baru saja selesai dikemas*), the handover's *Belum selesai dikemas*, the bulk pick list, Cetak Resi's move (*pindah ke Dikemas*), the seller's step filter, badges, stepper and date pill (`orders.stage.packed`), the history line (*Selesai dikemas*) and the Order status moves count (*Dikemas* / *Selesai dikemas*). The switched-off tab (`pick-tab-packedDone`), its ⚠, `pages/pick-queue/pending.ts` and the `warehouseOrders.tab.packed` / `warehouseOrders.pending.packed` keys are gone — the list carries no ⚠. Kept: the seller's own *Diproses* (`orders.stage.processed`) and the acts *Konfirmasi*, *Pesanan dikonfirmasi*, *Kemas Pesanan*, *Kemas dengan scan*. Pinned: `Pages/Warehouse Order/List/Tabs` *Dikemas, then Selesai dikemas*, *No mark is left* (Rows), the Retur story's tab order.

🔄 *(2026-12-30)* `processed` reads *Pengambilan*, and *Pengemasan* is the new `picked` after it; *Selesai dikemas* stays — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed).

---

## the-print-page-previews-each-label

> Owner, in chat (2026-12-02), with a picture of a label carrying the warning box and five label files: *"cetak resi
> memberikan preview resi bukan list ordernya, … ada navigasi transaksi berdasarkan awb, dan resinya ada penanda awbnya,
> ada pengaturan seperti print sku, defaultnya adalah 100mm x 150mm, bisa di zoom, bisa menambahkan warning seperti di
> gambar, di bawah sendiri dari resi, warnanya bisa dibalik"*.

**The verdict.** Cetak Resi is a **preview of every label as it will print**, not a list of orders. Each order's label is
the seller's own file drawn on a paper of the set size, with what the page adds to it; each carries its **AWB marker**;
the orders are listed **by their AWB** beside the preview, a click taking the preview to that label; the preview
**zooms**.

```
lg                                                        base (a phone)
┌ Pengaturan Cetak ┐ ┌ Pratinjau ─────── − 100% + ⤢ ┐    Pengaturan Cetak
│ Kertas 100 × 150 │ │ AJ0954283990 #110 [J&T] [..] ✕│    AWB (a few rows, scrolling)
│ ◉ Cetak SKU      │ │ ┌──────────┐ ┌──────────┐     │    Pratinjau — each paper fitted
│ ◉ Peringatan     │ │ │ label p1 │ │ label p2 │     │      to the screen
│   ◉ Balik warna  │ │ │ SKU list │ │          │     │
│ ◉ Konfirmasi …   │ │ │ WARNING  │ │ WARNING  │     │
├ AWB ─────────────┤ │ └──────────┘ └──────────┘     │
│ AJ0954… #110     │ │ SPX0893… #103 [JNE] [..]     ✕│
│ JP0884… #102 ⚠   │ │ ┌ no label — ask the seller ┐ │
└──────────────────┘ └──────────────────────────────┘
```

| | |
| --- | --- |
| a label | the seller's file through OrderLabels with that ONE order — the viewer's read, nothing recorded — drawn in the browser by pdf.js (`pdfjs-dist` 6.5.438, its own chunk, loaded by this page only); a photo as it is. Each page at 10 px a mm; what is under its last inked row is blank paper and is cut |
| on its paper | as wide as the paper, or smaller and centred when the SKU list and the warning would not fit under it; a label of two pages is two papers, *Halaman 1 dari 2* |
| the AWB marker | over each label: its number, the resi as a PILL in the main tone (copies — owner: *"awb di previewnya buat lebih kelihatan, jadikan pill mungkin?"*, *"pill awb pratinjau kasih warna"*), its courier, its status, a green check once printed; under them its **Order ID** (the marketplace's, copies — owner: *"kasih order id di preview"*) and its label in words — *Resi*, *Resi · 2 halaman*, *Tanpa resi*, or, in red, why it is invalid (owner: *"label dan tanpa label kasih saja keterangannya di preview"*); its tick in the card's corner (owner: *"checkbox preview kasih saja di pojok"*) — the screen's alone, never printed |
| an invalid label | with nothing to print, said in the paper's place — *Tanpa resi — minta penjual melampirkannya*, *File ini bukan PDF atau gambar*; a resi outside the pattern is drawn, and said in red ([a-label-is-invalid-by-three-simple-checks](#a-label-is-invalid-by-three-simple-checks)) |
| the nav | every order by its resi — [an-awb-row-is-its-resi-status-and-label](#an-awb-row-is-its-resi-status-and-label); a click jumps there and blinks ([a-nav-jump-blinks-where-it-lands](context_decision.md#a-nav-jump-blinks-where-it-lands)); where it stands: [the-print-page-is-nav-preview-settings](#the-print-page-is-nav-preview-settings) |
| the zoom | − and + through 50 · 75 · 100 · 125 · 150 · 200 %; ⤢ fits the preview again, where every visit starts (never past the paper's true size). The screen's alone — the print is the paper's true size |
| the interim read | one OrderLabels per order, three at a time — there is no read of many orders' files ([an-interim-read-is-marked](context_decision.md#an-interim-read-is-marked)); the page's one pending mark |
| unchanged | the door, Konfirmasi setelah dicetak (ON at every open, not remembered — asked since: [the-confirm-is-asked-before-printing](#the-confirm-is-asked-before-printing)), the monitor, Back, OrderPrintByIds as the one read of the orders. ✕ became a tick ([a-tick-chooses-what-prints](#a-tick-chooses-what-prints)) |
| test ids | `print-receipts-row-<id>` is now an order's marker and papers; `-awb-<id>`, `-paper-<id>-<n>`, `-missing-<id>`, `-unreadable-<id>`, `-nav-<id>`, `-check-<id>`, `-check-<group>`, `-check-all`, `-paper-check-<id>`, `-printed-<id>`, `-step-<id>`, `-nav-<id>` (`data-group`), `-number-<id>`, `-summary-*`, `-move-dialog`, `-zoom-*`; `-label-<id>` (the row's label line), `-print` kept; `-awb-pill-<id>`; `-table`, `-block-<id>`, `-remove-<id>`, `-step-<id>`, `-result*`, `-list-line` and `-open-pdf` are gone |
| built | `pages/print-receipts` (`labelFile.ts`, `components/`); stories `Pages/Warehouse Order/Print Labels` — Default, Mobile, and the folders Preview, Settings, Nav, Ticks, Print, States, ReprintLabel — on synthetic label files (`.storybook/labelFiles/`, invented names only: the real ones carry real buyers) |

🔄 2026-12-12 (#390, ⚠ my spec — speed, nothing on the screen changes): **the page's labels share ONE pdf.js worker, started beside pdf.js itself.** pdf.js started a worker of its own for every label, and that start was 1.4 s of a 2.8 s cold label — 2.8–7.7 s on a busy PC (#386). Now `labelFile.ts` keeps one per print page: started with the page's first label READ (never at app start — pdf.js stays out of the first paint), its script loading as a Web Worker handed to pdf.js (`PDFWorker({ port })`) BESIDE pdf.js's own import, so the two cold starts overlap; every document is given it and closed after its draw, as before; it ends once the page is closed (`holdLabelWorker`, held by `index.tsx`) and its last PDF is closed. A worker whose script fails leaves its label *unreadable* instead of waiting, and the next label starts afresh; a page that may not start a worker (its CSP) gets pdf.js's own. Measured, old and new interleaved on the story probe under the load loop: 20 labels — 20 workers → 1, all drawn 14.4–32.5 s → 12.2–15.0 s; 3 labels 1.2–3.2 s → 1.1–2.0 s; a story run's first pdf.js user, its first label 8.5–14.1 s → 6.0–6.7 s.

✅ **Built 2026-12-12 — #390** (*built, e2e pending* — the tester tests it next). `labelFile.test.ts` (11 tests; 13 mutants killed — a worker per label, a document given none, the page's hold ignored, the worker ended under a running draw or never, a document never closed, the worker started after pdf.js's import or not at the read, a failed worker waited on or kept, no fallback for a page that may not start one); the print stories' label wait 8 → 10 s (`stories/kit.tsx` `drawn()`, sized from those figures and the 15 s story cap); and the story run's module cache is back ON — `.storybook/runCachePlugin.ts` read `pickerBadges.test.ts`'s `vi.mock` (a Node unit test, never served to the browser) as a story's mock and kept it OFF in every run since 2026-12-02, which is what made the first pdf.js user's import 6–24 s. Test ids unchanged.

✅ **Built 2026-12-12 — #400** (⚠ my spec, the stories only — *built, e2e pending*: the tester tests it next): **the print page's story files start pdf.js before their first story's clock.** `.storybook/warmPdfjs.ts`, a setup file of the story run (`vitest.config.ts` `setupFiles`), runs once per `pages/print-receipts/**` story file before its first story and does nothing for any other file: the page's own `labelFile.ts` draws one synthetic label with the page's worker held (`holdLabelWorker`) until the file's last story has run — so pdf.js's import and its worker's start fall outside every story's 15 s, and each story's page draws on that worker as a page does for all its labels (the card asked for the module and the worker script warmed; holding the started worker as well is what the load loop below showed is needed). A fault in it never fails a file (after 45 s the stories run anyway). The worker's start and end with a page stay pinned by `labelFile.test.ts`. Measured on the load loop (the 8 print files beside 5 heavy story files, 6 workers, 8 busy cores): without it, 12 runs — the 8 files all green in 5, Print's first story a median 11.5 s and up to the 15 s cap (Print red 7 times, Ticks twice); with pdf.js's module warmed only, 20 runs — 18 of 20, 4 stories still past their 10 s label wait under the heaviest load; as built, 20 runs — 20 of 20, every print story ≤ 4.5 s, Print's first a median 3.4 s. `stories/kit.tsx` `drawn()` keeps its 10 s wait. Test ids unchanged.

✅ **Built 2026-12-13 — #426** (the stories only — *built, e2e pending*: the tester tests it next): **the print page's story files read every label file before their first story, and wait for pdf.js up to 120 s.** `.storybook/warmPdfjs.ts` now reads all four synthetic label files (`.storybook/labelFiles`) at once, each to its end, beside the one label it draws — the run keeps them in the tab's cache (`runCachePlugin.ts`), so every story's label read is a cache hit — and its limit is 45 → 120 s. Measured first (a timeline probe of every worker, label read and drawn page; 149 print-file runs of the old warm-up under load): the worker's cold start up to 50 s and the warm-up twice past its 45 s (46.4 s, 50.8 s), so the stories started on a worker still starting (#418's Settings' first story drew at 6.0 s of its 10 s label wait); a label file's first read in the iframe up to 8.3 s from the server (a first story drew at 8.6 s) — #418's red: Settings' first two stories missed the 10 s wait while their warm-up had ended normally. After (20 runs, 160 print-file runs, 8–16 busy cores): 20/20 green; 2,148 of 2,148 story label reads from the cache; every label drawn in ≤ 2.9 s (a first story's ≤ 1.2 s), so `drawn()`'s 10 s stays.

✅ **Built 2026-12-13 — #434** (the stories only — *built, e2e pending*: the tester tests it next): **the story run serves pdf.js's worker as the file it is.** The run's server answered the worker's script (`pdfjs-dist/build/pdf.worker.min.mjs`, 1,271,915 bytes) as a module Vite transformed: an import of `/@vite/client` in front and a 5.6 MB inline source map behind — 6,852,475 bytes, never from the test browser's cache (every print file of a tab fetched it again). `.storybook/pdfWorkerPlugin.ts`, listed in `vitest.config.ts` only, answers the worker's request (its bare path) with the file's own bytes; the page's `?url` import that names the path stays Vite's. Measured with #426's timeline probe, the old serving and the new interleaved run by run (the old one as a same-named no-op, so the dependency cache stayed warm in both), the 8 print files + 5 heavy story files, 6 workers, 8 busy cores, 10 runs each: the worker's transfer 6,852,475 bytes in 80 of 80 file runs → 1,272,215 (the file and its headers) in 50 and the tab's cache in 30; its cold start (`new Worker` → its first message) p50 0.66 → 0.27 s, p90 3.4 → 1.1 s, max 29.2 → 12.7 s; the print warm-up p50 0.83 → 0.45 s, max 29.5 → 16.4 s; once pdf.js's own module had come, the worker spoke within 0.8 s (before: up to 7.7 s). Quiet, the 8 print files alone, 3 runs each: cold start max 6.7 → 2.6 s. The new serving 20/20 green under that load (191/191 each, the 8 print files 40/40). What still sets the max: pdf.js's own module (`pdfjs-dist.js`, 1.04 MB pre-bundled, served 5.39 MB with its inline map), whose first byte took up to 14.3 s at a run's start — in each of the 10 slowest file runs the worker's request started only after it. The app's build is unchanged: `vite build` emits `pdf.worker.min-CIqJB0yW.mjs` byte-identical to the file in node_modules.

✅ **Built 2026-12-13 — #439** (the stories only — *built, e2e pending*: the tester tests it next): **the story run serves pdf.js's own module without the source map Vitest inlined into it.** pdf.js's pre-bundled module (`pdfjs-dist.js`, 1,039,216 bytes) has dynamic imports, so Vitest's browser plugin `vitest:browser:esm-injector` wraps them and hands back a map of its edit — a segment at every word boundary and the whole module again, pointing at the pre-bundled file itself, not at pdf.js's sources — which Vite re-encoded as base64 into every answer: 5,394,179 bytes on the wire in each tab of a run. `.storybook/pdfjsModulePlugin.ts`, listed in `vitest.config.ts` only, gives that one module the last transform's “no map” (`{ mappings: "" }`): the served code is the same byte for byte apart from the map (the wrapped imports and the file's own `sourceMappingURL` comment stay), and every other module keeps its map (Storybook's preview runtime is still 8.3 MB on the wire, react-router-dom 2.5 MB). Measured with #426's timeline probe, the map kept (the plugin as a same-named no-op, so the dependency cache stayed warm in both) and dropped, interleaved run by run, the 8 print files + 5 heavy story files, 6 workers, 8 busy cores, 10 runs each: the module's transfer 5,394,479 → 1,039,740 bytes (50 server answers a side, the tab's cache in 30); its download (first byte to last) p50 71 → 6 ms, max 1.18 → 0.27 s; a tab's answer once the module was transformed, first byte p50 43 → 6 ms; the worker's cold start p50 0.30 → 0.24 s, the print warm-up p50 0.48 → 0.43 s. **The tail did not move:** the cold start's max 7.0 → 9.3 s and the warm-up's 7.2 → 9.6 s follow the module's FIRST answer of a run (up to 6.8 → 8.9 s, noise), which waits on the server's one transform of the module (0.4–1.0 s on a quiet machine, the injector's parse and map about half of it), not on the map. Dropped, 20/20 green under that load (191/191 each). `print-receipts/**` + `pick-queue/**`, 29 files / 169 stories, green on the plain config. The app's build is unchanged: `vite build` with and without the card's two files emits the same 308 files, name and sha256.

✅ **Built 2026-12-13 — #440** (the stories only — *built, e2e pending*: the tester tests it next): **the story run transforms pdf.js's module as its server starts, and serves every pre-bundled dependency without the map Vitest inlined into it.** Measured first, each change as a same-named no-op vs on (the dependency cache warm in both), interleaved run by run with the order alternating, #426's timeline probe plus a server probe, the 8 print files + 5 heavy story files, 6 workers, 8 busy cores, 10 runs a side. (1) `.storybook/pdfjsModulePlugin.ts` now hands pdf.js's module — by the URL a page imports it by, `…/pdfjs-dist.js?v=<browser hash>` — to Vite's `warmupRequest` once the server listens: it was transformed 1.4 s (p50; max 2.9 s) after the server listened and always ≥ 6.8 s before the run's first request for it (before: done 1.3 s p50, up to 3.4 s, after that request); the module's first byte (server answers) p90 1,282 → 85 ms, max 3.8 → 0.8 s; the worker's cold start p90 1.16 → 0.73 s; the print warm-up p90 1.39 → 1.12 s. Not the max: the slowest cold start stayed ~4.5 s (4.4 → 4.6 s), with pdf.js's module already in the tab — load, not this module. (2) #439's map rule moved to `.storybook/depsMapPlugin.ts` and covers every pre-bundled dependency, not pdf.js's alone — no list of names: the largest mapped modules are the optimizer's shared chunks (`chunk-<hash>.js`), renamed at every re-optimisation. Fetched the way a page imports them, 19 dependencies answer the same code byte for byte apart from the map: the 12 that carried one (Vitest's injector's, or Vite's own fallback for a file naming no map, e.g. `@storybook/addon-vitest`'s global setup 1.25 → 0.22 MB) lose it, the 7 that had none are unchanged. A tab's dependencies 17.3 → 8.5 MB (113 → 60 MB a run); from a tab's first dependency request to its last dependency's end p90 10.9 → 8.1 s, max 23.5 → 8.8 s; the two largest mapped answers max 1.6 → 0.7 s; a file's first story p50 1.97 → 1.80 s, max 5.5 → 4.9 s; the run (Vitest's Duration) a median 3.5 s shorter, in 6 of 10 rounds — within a loaded machine's noise. Storybook's preview runtime, #439's 8.3 MB example, is never requested by these story files (0 answers in 30 runs). No story slower: the sum of the 191 stories' medians −1.5 % (1) and +0.3 % (2); the 1 and 2 stories more than 20 % and 100 ms above the other side's median sit inside their own run-to-run spread. Both on: 20/20 green under that load (191/191 each); the plain config over `print-receipts/**`, `pick-queue/**` and `components/**` — 125 files, 971 stories — green on a cold and on a warm dependency cache. The app's build is unchanged: `vite build` with the card's three files and with them as in the base emits the same 308 files, name and sha256.

## a-resi-prints-on-100-by-150-by-default

> Owner, in chat (2026-12-02): *"defaultnya adalah 100mm x 150mm"*.

**The verdict.** The paper is set in mm — **100 × 150 by default** — and every paper on the preview and in the print
follows it. Remembered on this device, as [the-label-settings-are-remembered](restock_decision.md#the-label-settings-are-remembered).

| | |
| --- | --- |
| the fields | Lebar, Tinggi — 50 to 300 mm, the shared `MeasureInput` (moved to `features/labels/` from Cetak Label's page); a number outside the bounds stays typed until the box is left, so *75* is never snapped to *50* on its first digit |
| remembered | `print-receipts.settings.v1`, only what differs from the defaults; *Kembalikan Default* puts back the paper and what is added to the label |

## the-sku-list-prints-under-the-label

> Owner, in chat (2026-12-02): *"ada pengaturan seperti print sku"*.

**The verdict.** **Cetak SKU** prints the order's lines under its label — a row a line: the SKU in bold, the name cut to
one line, ×quantity. The marketplaces print a product table with an **empty SKU column**; this is the code the racks
and the scans know.

```
│ … the label's last row …               │
├────────────────────────────────────────┤
│ KPH-M   Kaos Polos Hitam — M        ×2 │
│ KPP-L   Kaos Polos Putih — L        ×1 │
│ TOP-01  Topi Rajut                  ×1 │
```

| | |
| --- | --- |
| the lines | OrderPickLines, the pick page's read of many orders at once — read only while the switch is on |
| where | on the label's first page, under its ink; past 8 lines the rest are counted on one row (*+3 barang lainnya*), so the warning keeps its place |
| default | **off** — not said; the build's default, so a label prints as the seller made it until somebody asks for more |

## the-warning-box-prints-at-the-labels-foot

> Owner, in chat (2026-12-02): *"bisa menambahkan warning seperti di gambar, di bawah sendiri dari resi, warnanya bisa
> dibalik"* — the picture: a black box at the label's foot, a warning sign on its left, a broken glass on its right.

**The verdict.** The unboxing warning is **the owner's box**, at the **very foot of every label page**; **Balik warna**
turns it white with a black rule and black words.

```
┌──────────────────────────────────────────────────────────┐
│  /!                 WARNING !!!                    🍷   │   default: black, white words
│     Rekam proses pembukaan paket dari awal sampai semua   │   inverted: white, black words
│              isi paket terlihat dengan jelas.             │
│   TANPA VIDEO UNBOXING, KOMPLAIN KERUSAKAN / KEKURANGAN   │
│                     TIDAK DITERIMA                        │
└──────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the words | as in his picture, Indonesian in every language of the app — they are read by the buyer who opens the parcel |
| where | 21 mm tall, EDGE TO EDGE on the paper's very foot — no margin, no padding from the paper, no rounded corner, a rule along its top (owner: *"warning memenuhi kertas tanpa margin atau padding dari kertas dan tidak rounded"*); on EVERY page of every label — a two-page label's second page too |
| the switches | *Peringatan unboxing*, and under it *Balik warna*; both off by default, both remembered. A device that had the old sentence's switch on opens with the box on |
| the icons | a warning triangle and a BROKEN glass — the parcel trade's *fragile* — both SOLID (owner: *"icon gelasnya tidak ada yang gelas pecah?"*, then *"2 iconnya kalau bisa yang fill"*), the "!" and the crack cut out so the box's ground shows through. Drawn by the page (`WarningIcons.tsx`), not lucide: lucide draws outlines only, and these are printed on a parcel, not shown in the app's UI |
| drawn by | the page (`UnboxingWarning`) — OrderLabels' `unboxing_warning` is no longer asked |

## the-labels-print-through-the-browser

> Not asked — the build's way, so that what prints is what the preview shows: the paper's size, the SKU list and the
> warning box exist on the screen, and the merged PDF knows none of them.

**The verdict.** **Print is the browser's print of the preview** — one paper a page, the page exactly the paper's size —
as Cetak Label prints ([cetak-is-the-one-print-button](restock_decision.md#cetak-is-the-one-print-button)). Before the
dialog, **OrderLabels is asked with `record_print` for the ticked labels the page drew** — the server's record of the print,
which clears Cetak ulang label, and its word on which of them may go.

```mermaid
sequenceDiagram
  participant P as print page
  participant S as OrderLabels
  participant B as browser print
  participant C as OrderStatusChange
  P->>S: each order alone, record_print off — the preview's read
  S-->>P: that order's file — drawn by pdf.js
  Note over P: Print — only the ticked labels the page drew
  P->>S: the drawn orders, record_print on
  S-->>P: a result per order — included or why not
  P->>B: the included labels, one paper a page
  Note over P: remembered on the device for a day, then asked about the move
  P->>C: the To confirm orders that printed, once the dialog is agreed
```

| | |
| --- | --- |
| left out by the page | an unticked label and an invalid one — never sent to OrderLabels, so never recorded as printed; an invalid one is named in the toast with its reason |
| the result | a toast — [the-print-is-answered-in-toasts](#the-print-is-answered-in-toasts) |
| Ctrl+P | the page's Print ([ctrl-p-prints-the-labels](restock_decision.md#ctrl-p-prints-the-labels)) — never the page as it looks |
| what no longer happens | the merged PDF is not opened (*Buka PDF* is gone); the server's one sentence is not asked for |

## the-print-page-is-nav-preview-settings

> Owner, in chat (2026-12-02): *"setting di kanan"*, *"untuk pratinjau tengahkan"*, *"kembalikan ke default jadi default
> saja"*; then *"summary di atas saja"*, *"cetak di setting paling bawah"*, *"list awb terlalu kecil, ada saran desain yang
> lebih baik?"* — the agent's: a wider list, two lines a row, the resi whole on the first.

**The verdict.** The **summary across the top**; under it, where there is room, **three columns**: the AWB list on the
left, the labels **centred** in the middle, the settings on the right with **Print at their foot**.

```
┌ Total ┐ ┌ Belum dicetak ┐ ┌ Sudah dicetak ┐ ┌ Cetak ulang ┐ ┌ Tidak valid ┐        the summary, across the top
┌ AWB ─────────────────┐ ┌ Pratinjau ─── − 100% + ⤢ ┐ ┌ Pengaturan Cetak ──┐
│ ☑ Pilih semua         │ │ ☑   (1) AJ0954… #110     │ │ Kertas · SKU ·     │
│ ☑ (1) AJ0954283990    │ │        ┌───────┐         │ │ peringatan · …     │
│       #110 Label [Belum]│ │        │ label │         │ │                    │
│ ☐ (3) JP0884881518    │ │        └───────┘         │ │ [🖨 Cetak 3 Resi]  │
│       #102 Tanpa resi  [Tidak valid]                 │ └────────────────────┘
└──────────────────────┘ └──────────────────────────┘
two: the labels, and a 20rem column of the settings over the AWB list · one (a phone): the settings, the list, the labels
```

| | |
| --- | --- |
| the room decides | the columns are chosen by the width the page has, not the screen's — the app's sidebar comes out of it first: three where it holds 20rem + a 100 mm paper at nine-tenths + 20rem, two where it holds the paper and 20rem, else one. As [the-delivery-card-stacks-when-the-page-is-narrow](restock_decision.md#the-delivery-card-stacks-when-the-page-is-narrow) |
| the summary | the pick page's strip (`SummaryStrip`), across the page: *Total* (the lead), *Belum dicetak*, *Sudah dicetak*, *Tidak valid* — the AWB list's three groups, adding up to the total — and *Cetak ulang* before *Tidak valid*, its number yellow: the orders whose label changed after its print, the ones whose resi the AWB list highlights; not a fourth group (owner: *"di summary atas setelah atau sebelum tidak valid kasih cetak ulang yang angkanya kuning"*). No *Akan dicetak* (owner: *"akan dicetak di atas tidak perlu"*): Print says how many it sends |
| the AWB list | 20rem — wide enough for the resi whole on its own line ([an-awb-row-is-its-resi-status-and-label](#an-awb-row-is-its-resi-status-and-label)) |
| Print | at the foot of the settings under a line (owner: *"tombol cetak ada line di atasnya"*), full width, saying how many it sends — *Cetak 3 Resi*, the ticked ones with something to print; off while a label is still being drawn or nothing is; no Print in the title's row, on a phone either |
| sticky | the list's column and the settings' column stick and end a gutter above the window's foot; what is past it scrolls inside |
| centred | each label's marker and papers stand in the middle of the preview |
| *Default* | the settings' reset button says *Default* |
| no count line | the preview's *4 order · 2 perlu konfirmasi · 2 perlu cetak ulang* is gone (owner: *"4 order 2 dll, itu tidak perlu"*) — the summary and the AWB list count, *Cetak ulang resi* is on its row |
| the rules | the settings' rules and the AWB list's have a little room above and below (owner: *"linenya baik di awb dan setting kasih gap atas bawah sedikit"*) |
| the move's line | *Perlu konfirmasi → Dikonfirmasi* stands flush with the switch, not set in under it (owner: *"yang perubahan status di gambar tidak perlu gap atau tab"*), and nothing under it — *Hanya langkah ini yang berubah* is gone (owner: *"hapus"*); the switch's line reads *Order yang statusnya Perlu konfirmasi ketika dicetak, sekaligus diubah statusnya menjadi Dikonfirmasi* |
| over Print | *Kertas dan yang ditambahkan ke resi diingat di perangkat ini.* stands under the rule, right over Print (owner: *"taruh di atas button cetak"*) |
| the summary's notes | *order pada sesi ini*, *AWB valid dan belum dicetak*, *sudah dicetak dalam jangka waktu 24 jam* (owner, word for word) |
| the preview's line | *Gambaran AWB yang akan dicetak nantinya · kertas 100 × 150 mm* under its title (owner: *"sub judul pratinjau"*) |
| the title | *Cetak Resi* alone, no count (owner: *"jangan lupa hilangkan n order di header"*) — the summary counts the orders |
| built | `index.tsx` (`layoutOf`), `components/PrintSummary.tsx`, `components/ResiSettingsCard.tsx`; stories *Default* (three, at 1200), *Mobile* (one) |

## an-awb-row-is-its-resi-status-and-label

> Owner, in chat (2026-12-02): *"navigasi awb ada active ring dan di pratinjaunya ada tanda untuk yang active (maksudnya
> yang fokus dilihat pada monitor), … setiap preview ada pembatas terlihat, setiap awb navigasi dan pratinjaunya ada
> nomor"*; *"Ada label -> label, Belum ada label -> tanpa label"*; then *"sudah dicetak di list awb jadikan centang bg hijau
> saja"*, *"id ganti jadi status, di preview ada status"*, *"awb checkbox di bawah angka?"*; then *"angka di atas checkbox
> tidak usah, kasih di sebelah list fullnya, dia masuk ke paddingnya card"*, *"label dan tanpa label kasih saja keterangannya
> di preview, di awb jadikan icon saja"*; then *"angkanya taruh sebelum resi awb, warnanya muted cuma angka saja pakai dot
> tanpa bg"*; then *"yang cetak ulang resi tidak perlu badge di bawah, kasih icon saja dan kasih highlight kuning di
> awbnya"*, *"tooltip icon pakai chakra"*.

**The verdict.** Each AWB row is its **tick**, its **number** — a muted *1.*, no ground — before the **resi**, the order's
**status** — not its id — its **label as an icon**, a **printer icon** with its **resi highlighted yellow** when the label
prints again, and a **green check** once printed; every icon's words in Chakra's tooltip. The row whose label is **in view** carries the **active
ring**, and so does that label; a **visible rule** stands between two labels.

```
┌──────────────────────────────┐            ╭────────────────────────────────────────────╮
│ ☑ 1. AJ0954283990            │ ◀ ring     │ ☑   1. AJ0954283990 [J&T] [Perlu konfirmasi] │ ◀ the same ring
│      [Perlu konfirmasi] 📄   │            │      Order ID SP-2410-1002 · 📄 Resi          │ ◀ the words here
└──────────────────────────────┘            │          ┌──────────┐                        │
  ☐ 2. SPX0893556827                        │          │  resi    │                        │
       [Dikonfirmasi] 📄  ✓                 ╰────────────────────────────────────────────╯
  ☐ 3. JP0884881518                         ────────────────────────────────────────────── ◀ a visible rule
       [Perlu konfirmasi] 📄✕
       ↑ the number, muted, before the resi
```

| | |
| --- | --- |
| a row | the tick, then the number — *1.*, muted, no ground — and the resi whole; under the resi the status (the warehouse list's words), the label as an ICON (`LabelIcon` — a file ticked, muted; crossed out, warning; with a "!", red; the warning sign, red, for a resi outside the pattern or another building's order — its words on hover and as its name), and a green check (`PrintedCheck`, *Sudah dicetak* and when on hover) once printed on this device in the last day |
| a reprint | its label changed after a print: the printer icon (`ReprintLabelIcon`, warning tone) on the status's line and the resi on a yellow ground (`warning.muted`) — no *Cetak ulang resi* badge under the row; *Cetak ulang resi* and why, on hover |
| on hover | each icon's words in Chakra's tooltip (`IconHint`), never the browser's `title` ([an-icons-words-are-chakras-tooltip](context_decision.md#an-icons-words-are-chakras-tooltip)); the order's id is the row's title |
| in view | the label under the screen's reading line, 40% down — the one being looked at; a 2 px ring in the brand tone on its row and on its label, its number filled |
| the marker | the number, the resi, the courier, the status, the green check; under them the Order ID and the label in words (*Resi*, *Resi · 2 halaman*, *Tanpa resi* — [the-courier-label-is-resi](context_decision.md#the-courier-label-is-resi)) — the tick in the card's corner; its number a muted *1.* too |
| the rule | `border.emphasized` between two labels, on the preview's grey ground |
| built | `components/AwbNav.tsx`, `components/OrderMarks.tsx`, `components/ResiCard.tsx`; stories *Each order by its AWB*, *Status and label a row* (Nav) |

## the-awb-list-ticks-by-group

> Owner, in chat (2026-12-02): *"di atas pilih semua ada checkbox belum dicetak, default dicentang, di bawahnya checkbox
> sudah dicetak, bawahnya lagi checkbox tidak valid, baru pilih semua, di bawah pilih semua ada line"*.

**The verdict.** Over the rows, a **tick per group** — **Belum dicetak**, **Sudah dicetak**, **Cetak ulang**, **Tidak
valid**, each with its count — then **Pilih semua**, then a **line**. A group's tick ticks or unticks every label of it at
once.

```
AWB                     [3 akan dicetak]  a badge of what Print sends (owner: *"n dari n dicentang ganti jadi badge n akan dicetak"*)
☑ Belum dicetak (3)     ticked as the page opens — every label not printed yet is
☐ Sudah dicetak (0)     off while the group is empty
☑ Cetak ulang (2)       the labels that print AGAIN (owner: *"di atas checkbox tidak valid ada checkbox cetak ulang"*)
☐ Tidak valid (1)
▣ Pilih semua           a dash: some ticked
──────────────────────
```

| | |
| --- | --- |
| the groups | *Tidak valid* first ([a-label-is-invalid-by-three-simple-checks](#a-label-is-invalid-by-three-simple-checks)); then *Sudah dicetak* — printed on this device in the last day, its label unchanged since; else *Belum dicetak* (a label that changed after its print is one: the label it has now was never printed) |
| a group's tick | checked when all its labels are ticked, a dash when some are, off when none; off and locked while the group is empty |
| *Cetak ulang* | every order whose label changed after its print (the server's `reprint_label`) — not a fourth group: they are among *Belum dicetak*, so they open ticked, and this tick is the one click that takes them out or back |
| *Pilih semua* | every label, the invalid ones too; all ticked, none |
| as the page opens | only *Belum dicetak*'s labels are ticked — so the printed and the invalid ones open unticked, and *Sudah dicetak* is the one click that ticks every printed label ([a-printed-label-is-remembered-for-a-day](#a-printed-label-is-remembered-for-a-day)) |
| built | `components/AwbNav.tsx`, `printGroupOf` (`components/OrderMarks.tsx`); stories *Group ticks*, *Invalid group*, *Select all* (Ticks), *The Cetak ulang tick* (ReprintLabel) |

## a-tick-chooses-what-prints

> Owner, in chat (2026-12-02): *"alih-alih dibuat pakai closeable buat checkbox mana saja yang di print defaultnya centang
> semua dari awal"*; then *"checkbox preview kasih saja di pojok"*.

**The verdict.** What prints is what is **ticked** — a tick on each AWB row, the same tick in its label's corner — **every
label not printed yet ticked as the page opens**; ✕ is gone, so every chosen order stays on the page.

| | |
| --- | --- |
| unticked | the label stays on the preview, dimmed; it is not sent to OrderLabels, not printed; *Akan dicetak*, *Cetak n Resi* and *n dari m dicentang* count it out |
| opens unticked | an invalid label ([a-label-is-invalid-by-three-simple-checks](#a-label-is-invalid-by-three-simple-checks)), and an order this device printed in the last day ([a-printed-label-is-remembered-for-a-day](#a-printed-label-is-remembered-for-a-day)); a group's tick ticks them ([the-awb-list-ticks-by-group](#the-awb-list-ticks-by-group)) |
| nothing ticked | Print is off |
| after a print | every tick stays as it was — a print never re-ticks the page under the person's eyes |
| the address | still every chosen order (`?ids=`); a tick is the page's alone |
| built | stories *Unticked, not printed*, *One tick, two places* (Ticks) |

## a-printed-label-is-remembered-for-a-day

> Owner, in chat (2026-12-02): *"simpan resi yang sudah klik cetak saranmu 1 hari localstorage atau 1 sesi saja? kasih
> keterangan disimpan berapa lama, resi yang disimpan nantinya digunakan untuk menandai bahwa resi ini sudah pernah
> dicetak, yang pernah dicetak secara default tidak centang saat masuk halaman print, ada cara untuk mencentang semua yang
> sudah diprint sekaligus"* — asked for a recommendation; the agent's: **a day, on the device**. A session ends when the
> tab closes, and the page is opened in a new tab from the list several times a shift, so it would forget an hour-old
> print; a day covers a shift and the night after, and by the next day those orders have moved on.

**The verdict.** Every label sent to the printer is **remembered on this device for 24 hours**: it is marked **Sudah
dicetak** with a green check, it opens **unticked**, and the **Sudah dicetak** tick ticks them all at once. The page says
how long.

| | |
| --- | --- |
| stored | browser storage, `print-receipts.printed.v1` — per warehouse, each order with the time it went to the printer; a print older than 24 hours is let go. Missing or refused storage marks nothing and ticks everything |
| what counts | an order whose label went to the browser's print — the browser cannot tell whether the dialog was cancelled |
| the marks | a green check on its row and its label (*Sudah dicetak* and the time on hover); *Sudah dicetak* counts them, in the summary and on its group's tick |
| a changed label | an order printed here whose label changed since (Cetak ulang label) opens **ticked** — it must print again |
| said | *Tanda sudah dicetak disimpan 24 jam di perangkat ini.* under the line, once anything is marked |
| built | `printedStore.ts`; stories *Printed in the last day*, *A print is remembered* (Ticks), *A changed label is ticked* (ReprintLabel) |

## the-confirm-is-asked-before-printing

> Owner, in chat (2026-12-02): *"konfirmasi setelah cetak perlu confirm modal"*, *"kasih keterangan status yang dirubah
> cuma perlu konfirmasi ke dikonfirmasi"*; then *"Pindahkan ke Dikonfirmasi muncul sebelum melakukan print, jangan
> bebarengan, print baru dijalankan saat dikonfirmasi"*, *"Pindahkan ke Dikonfirmasi -> Konfirmasi Pesanan"*, the two
> sentences word for word, *"status <> di text atas pakai badge"*, *"yang di confrim #id jadikan pill resi saja"*,
> *"actionnya -> batal, hanya cetak, ubah status"*; then *"kasih gap atas bawah dari div pill awb"*; then *"buat pill awbnya
> jadi list saja, ada awb dan order id bisa copyable, dan kurir"*, *"buat modal konfirmasi pesanan sedikit lebih tinggi kalau
> itemnya dikit"*.

**The verdict.** With **Konfirmasi setelah dicetak** on and a **To confirm** order among what prints, Print **asks first**
— *Konfirmasi Pesanan* — and nothing prints until it is answered: **Batal** prints nothing, **Hanya Cetak** prints and
moves nothing, **Ubah Status** prints and moves those orders to Confirmed. The statuses it names are their **badges**; the
orders a **list** — the AWB and the Order ID, each copyable, and the courier — never so short that the dialog is squat.

```
┌ Konfirmasi Pesanan ─────────────────────────────────────────────────┐
│ 2 order yang statusnya [Perlu konfirmasi] akan sekaligus diubah       │
│ menjadi [Dikonfirmasi] bersama dengan proses print.                   │
│ ┌ AWB              Order ID          Kurir ┐                          │ ← room above, a list, not #ids
│ │ AJ0954283990 ⧉   SP-2410-1002 ⧉    [J&T] │                          │ ← the AWB and the Order ID copy
│ │ AJ0876206209 ⧉   SP-2409-8841 ⧉    [JNE] │                          │
│ │                                          │                          │ ← at least 10rem high
│ └──────────────────────────────────────────┘                          │ ← and room below
│ Yang diubah hanya status yang [Perlu konfirmasi], di luar ini         │
│ statusnya tidak berubah.             [Batal] [Hanya Cetak] [Ubah Status]
└───────────────────────────────────────────────────────────────────────┘
```

```mermaid
flowchart LR
  P["Print, or Ctrl+P"] --> Q{"switch on, and a To confirm order prints?"}
  Q -- no --> PR["print"]
  Q -- yes --> D["Konfirmasi Pesanan"]
  D -- Batal --> N["nothing printed, nothing moved"]
  D -- Hanya Cetak --> PR
  D -- Ubah Status --> PM["print, then ONE OrderStatusChange for those the server let print"]
```

| | |
| --- | --- |
| asked | only when an order still To confirm is among what prints; a reprint, a print with the switch off, or a monitor's print asks nothing and prints at once |
| Batal | and the dialog's ✕ and Esc — nothing is sent to OrderLabels, nothing printed or remembered, nothing moves |
| Hanya Cetak | the print as Ubah Status makes it; every order keeps its step |
| Ubah Status | the dialog closes, the labels print, then ONE OrderStatusChange for the asked orders the server let print; a toast says how many moved, and why any did not |
| the words | *n order yang statusnya [Perlu konfirmasi] akan sekaligus diubah menjadi [Dikonfirmasi] bersama dengan proses print.* and *Yang diubah hanya status yang [Perlu konfirmasi], di luar ini statusnya tidak berubah.* — the owner's, each bracketed status drawn as its badge (`[[from]]` / `[[to]]` in the catalogue); the buttons *Batal*, *Hanya Cetak*, *Ubah Status* |
| the orders | a list with a header — *AWB*, *Order ID*, *Kurir*: each order's resi (bold, mono) and the marketplace's Order ID, each a `CopyText`, and its courier's badge; the `#id` only for an order with no resi. Room above and below it; at least **10rem** high, so one or two orders do not leave the dialog squat; past `min(40dvh, 20rem)` it scrolls, its header staying. (Round one had them as resi pills — the owner's own *"jadikan pill resi saja"*, then *"jadi list saja"*) |
| ⚠ a cancelled print still moves | agreed BEFORE the print, the move follows the print whether or not the browser's own print dialog was cancelled — the browser does not tell the page (the blind spot [a-printed-label-is-remembered-for-a-day](#a-printed-label-is-remembered-for-a-day) has too) |
| built | `components/ConfirmOrdersDialog.tsx` on `ConfirmDialog`'s new `extraAction` (a third button between the two); stories *Asked, then printed and confirmed*, *Cancelled, nothing prints*, *Print only, nothing moves*, *Ctrl+P prints* (Print); `ConfirmDialog` *A Third Way Out* |

## a-label-is-invalid-by-three-simple-checks

> Owner, in chat (2026-12-02): *"resi tidak valid checknya sesimpel dia tidak ada, tidak pdf atau gambar, atau awbnya
> tidak memenuhi regex /^[a-zA-Z0-9-|]$/g"*; then a *Tidak valid* tick over the AWB list
> ([the-awb-list-ticks-by-group](#the-awb-list-ticks-by-group)).

**The verdict.** A label is **Tidak valid** — said in red on its row, in its group, and in the summary — when:

| | |
| --- | --- |
| *Tanpa resi* | no file is attached — nothing to print, said in the paper's place |
| *Bukan PDF atau gambar* | the file is neither — it cannot be drawn, nothing to print, said in the paper's place |
| *AWB tidak valid* | the resi is empty or holds anything but letters, digits, `-` and `\|` — `^[A-Za-z0-9\|-]+$`. ⚠ Read as meant: written `/^[a-zA-Z0-9-\|]$/g` it matches a resi of exactly ONE character, so every real resi would fail; and without `g`, which makes a regex keep its place between tests. Its file is drawn, said in red under its marker |
| *Bukan dari gudang ini* | the order is not this warehouse's (absent from the read) |
| ticked | never as the page opens; its group's tick or its own ticks it. Ticked, one whose file is drawn (a resi outside the pattern) prints; one with nothing to print does not — Print does not count it, and the toast names it |
| built | `validity.ts`; stories *No label, said in place*, *Not a PDF or picture*, *AWB outside the pattern* (Preview), *Invalid group* (Ticks) |

## the-print-is-answered-in-toasts

> Owner, in chat (2026-12-02): *"alert di atas tidak perlu"*.

**The verdict.** What a print did is said in **toasts**, not an alert over the page: *3 resi dikirim ke printer*, with
*Tidak dicetak: #102 tanpa resi* when a chosen order was left out (the acceptance's *message names order without label*);
the move, when *Ubah Status* was chosen, *2 order dipindah ke Dikonfirmasi*, or the ones that were not and why. The rows' states and the
summary already say what is printed.

| | |
| --- | --- |
| nothing printable | Print is off while nothing ticked has a label to print; a print the server refuses whole says *Tidak ada resi yang bisa dicetak* in a toast |
| gone | the result alert, its *Baru dipindah* on a row, *Buka PDF* |
| built | `index.tsx`; stories *Asked, then printed and confirmed*, *A reprint keeps its step* (Print) |

## a-tabs-count-is-in-the-main-tone

> Owner, in chat (2026-12-02), on the warehouse order list: *"angka di tab buat merah"*.

```
before                                              now
Perlu konfirmasi (12)  Dikonfirmasi (4)  …          Perlu konfirmasi (12)  Dikonfirmasi (4)  …
                 └ grey                                              └ rose ground, the number red
```

| | |
| --- | --- |
| the count | the tab's badge `colorPalette="brand"`, `subtle` — the number in `brand.fg` on a light rose ground; the same on the chosen tab and the others |
| applied | the warehouse order list's step tabs (`pages/pick-queue`) |
| not yet | the seller's order tabs (`features/orders/OrderTabs.tsx`) and the returns' tabs (`pages/returns`) keep their grey count — this page only, as [a-page-button-is-the-default-size](context_decision.md#a-page-button-is-the-default-size) (*"halaman ini saja dulu"*); said on a second screen, it becomes a rule for every screen |
| pinned by | `Pages/Warehouse Order/List` *The Tabs Are the Warehouse's Steps* — each count red |

🔄 *(2026-12-29)* The tabs carry no count, the cards over the list do — [the-warehouse-list-is-laid-out-as-the-restock-list](#the-warehouse-list-is-laid-out-as-the-restock-list).

## export-is-a-header-action

> Owner, in chat (2026-12-02), on the warehouse order list: *"export masuk action di atas"*.

```
before                                                         now
Pesanan [Gudang Pusat]   [Pindai Resi] [Serah Terima] [Retur]  Pesanan [Gudang Pusat]  [⤓ Ekspor Semua] [Pindai Resi] [Serah Terima] [Retur]
[Pilih order…] [Ubah Langkah] [Daftar Ambil] [Cetak Resi]      [Pilih order…] [Ubah Langkah] [Daftar Ambil] [Cetak Resi]
               [Serahkan] [⤓ Ekspor Semua]                                    [Serahkan]
```

| | |
| --- | --- |
| where | the header's actions, grey outline — as the seller's list has its Ekspor ([one-export-is-the-list-as-a-file](#one-export-is-the-list-as-a-file)). On a writer's desktop the header has four, so it is the ⋯'s first line; a monitor's is a button after Pindai Resi ([the-two-scans-stay-on-the-desktop-header](#the-two-scans-stay-on-the-desktop-header)) |
| what it takes | unchanged — the ticked rows when there are any (*Ekspor 3*), else every row the filters show (*Ekspor Semua*); never off; its progress on its button or its line |
| a monitor | has it — it reads ([monitoring-keeps-what-only-reads](context_decision.md#monitoring-keeps-what-only-reads)) |
| a phone | one of the header's actions ([a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon)): beside the pinned Pindai Resi it folds behind ⋯ with Pindai Serah Terima and Terima Retur; a monitor's two (Pindai Resi, Ekspor) stay icons. While it runs, its line says the progress and is off |
| the bar | Ubah Langkah, Daftar Ambil, Cetak Resi, Serahkan, Hapus pilihan — the actions on the ticked rows |
| its test id | `pick-queue-bulk-export`, kept from the bar — the tester's specs reach for it by that name |
| built | `pages/pick-queue/index.tsx`; stories *The Actions Are There from the Start* (in the header, not the bar; *Export All* → *Export 1*), *Export Takes the Ticked Rows* (BulkBar), *Mobile* (the ⋯) |

## the-two-scans-stay-on-the-desktop-header

> Owner, in chat (2026-12-02): *"desktop action di atas maksimal 3, … kalau lebih dari 3 yang ditampilkan adalah 2 yang
> penting, sisanya di ellipsis"* ([a-desktop-header-shows-three-actions](context_decision.md#a-desktop-header-shows-three-actions)).
> Which two is the agent's pick — the owner may swap it.

```
before
Pesanan [Gudang Pusat]   [⤓ Ekspor Semua] [Pindai Resi] [Pindai Serah Kurir] [Terima Retur]

now
Pesanan [Gudang Pusat]                    [Pindai Resi] [Pindai Serah Kurir] [⋯]
                                                                             ├ ⤓ Ekspor Semua
                                                                             └ ↩ Terima Retur
```

| | |
| --- | --- |
| kept | **Pindai Resi** and **Pindai Serah Kurir** — the two scans the crew makes all day: a label to open an order ([scan-label-opens-the-pick-page](#scan-label-opens-the-pick-page)), the courier's parcels at the handover |
| behind ⋯ | **Ekspor** (a report, now and then) and **Terima Retur** (a parcel back at the door — fewer than the orders going out); in the menu Terima Retur is a line like the others, without its brand fill |
| a monitor | two — Pindai Resi and Ekspor — both buttons, no ⋯ |
| a phone | unchanged — Pindai Resi pinned, the rest behind ⋯ ([scan-label-stays-an-icon-on-a-phone](#scan-label-stays-an-icon-on-a-phone)) |
| order | Pindai Resi first on both shells — one list now (`HeaderActions`); Ekspor, the desktop's first button since [export-is-a-header-action](#export-is-a-header-action), is the ⋯'s first line, and second for a monitor |
| test ids | unchanged; a line of the ⋯ carries its button's |
| ⚠ the tester's specs | `the_warehouse_list.spec.ts` (Terima Retur and Ekspor *visible*), `order_wants_to_return.spec.ts` and `order_warehouse_wants_to_accept_return.spec.ts` (click `pick-queue-receive`), `order_wants_to_export.spec.ts` and `the_order_tags.spec.ts` (click `pick-queue-bulk-export`) reach for them as buttons — on a desktop they now open the ⋯ first. Reported, not edited |
| built | `pages/pick-queue/index.tsx` (`HeaderActions`, `important` on the two scans); stories *Header* (the two, the ⋯'s lines, a line opens Terima Retur), *Bulk Bar* (Ekspor in the ⋯), *Tags*, *Mobile* |

🔄 *(2026-12-30)* Three scans now: *Pindai untuk Kemas* marks packed parcels by their label and stays a button with *Diserahkan*, *Pindai untuk Ambil* is a line of the ⋯, pinned on a phone — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed).

## the-warehouse-filters-fold-behind-one-button

> Owner, in chat (2026-12-02): *"sekarang kita compact filternya, filter penting adalah search dan tanggal, sisanya
> dijadikan 1 pada 1 trigger"*; then, on the first drawing, *"tim keluar dari filter, yang lainnya jadi bukan select,
> tapi tinggal klik di filter, lalu tidak otomatis terapkan, ada button di panel filter, ada terapkan dan reset"*.

```
before — seven controls, two rows
[⌕ Cari …        ] [📅 Semua tanggal] [Semua tim ⌄] [Semua marketplace ⌄] [Semua jasa kirim ⌄]
[Semua tag ⌄] ☐ Perlu cetak ulang

now — one row, and a panel of chips
[⌕ Cari …        ] [📅 Semua tanggal] [Semua tim ⌄] [⚙ Filter 1]  Hapus Filter
                                                    ╭────────────────────────────────────╮
                                                    │ Marketplace                        │
                                                    │ (Semua) (Shopee) (Tokopedia) …     │
                                                    │ Jasa kirim                         │
                                                    │ (Semua) (JNE) (J&T) (SiCepat)      │
                                                    │ Tag                                │
                                                    │ (Semua) (Audit Admin) (VIP) …      │
                                                    │ Cetak ulang                        │
                                                    │ (Semua) (Perlu cetak ulang)        │
                                                    ├────────────────────────────────────┤
                                                    │ Reset                  [Terapkan]  │
                                                    ╰────────────────────────────────────╯
```

| | |
| --- | --- |
| in the strip | **the search**, **the date** — the two the owner named important — and **the team** (*"tim keluar dari filter"*), then **Filter**, then *Hapus Filter* while anything narrows |
| behind Filter | a panel under the button (28rem): **Marketplace**, **Jasa kirim**, **Tag**, **Cetak ulang** — each a labelled group of chips (`FilterGroup` + `FilterChips`), no select. Marketplace, Jasa kirim and Cetak ulang choose one (*Semua* first); Tag chooses several (`FilterChipSet`), an order shown when it carries any |
| not applied as clicked | a chip changes the panel's **draft** only — the list, the address and the button's number stay. **Terapkan** applies the whole panel at once and closes it; **Reset** sets every group back to *Semua* in the panel and applies nothing until Terapkan; closing it any other way (a click outside, Esc) throws the draft away — reopened, it shows what is applied |
| the number | on the button, the panel's filters that are APPLIED; none, no number |
| Hapus Filter | unchanged — in the strip, clearing every filter, the panel's with it |
| a phone | unchanged — the search in the row, everything else (the date and the team too) in the bottom sheet behind Filter, the pickers applied as they change ([a-phone-filters-from-a-sheet](context_decision.md#a-phone-filters-from-a-sheet)) |
| the components | `FilterMore` (`components/chrome/FilterBar.tsx`) — the button and the panel; `onOpen` / `onApply` / `onReset` make it a draft with the foot, without them it applies as it changes. In the phone's sheet it is nothing. `FilterChipSet` (`FilterChips.tsx`) — the chips choosing several |
| test ids | the button, the panel and the number carry the bar's `-open`, `-sheet`, `-count`, as the phone's do; the foot `-reset`, `-apply`; the groups keep the old filters' ids (`warehouse-orders-marketplace-filter` …); the chips are `warehouse-orders-<group>-chip-<value>` — the All chip `-0` for marketplace and courier, `-all` for tag and Cetak ulang |
| ⚠ the tester's specs | `the_changed_label_is_reprinted.spec.ts` (ticks `warehouse-orders-reprint-filter`) and `the_order_tags.spec.ts` (types into the tag filter's combobox) — on a desktop it is now a chip in the panel and Terapkan. Reported, not edited |
| built | `pages/pick-queue/index.tsx` (the draft, `NO_FOLDED`); stories *Filters* (*Desktop — the panel's chips apply on Terapkan*, *Desktop — closing without Terapkan throws the draft away*, the seller in the strip), *Tags* (two tag chips, Terapkan), *Reprint Label*; `Components/Chrome/FilterBar` *Lesser Filters Fold behind One Button*, `Components/Chrome/FilterChips` *Several at Once* |

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Draft: Filter — the draft copies what is applied
  Draft --> Draft: a chip — the list does not move
  Draft --> Draft: Reset — every group back to Semua
  Draft --> Closed: Terapkan — the draft is applied
  Draft --> Closed: a click outside or Esc — the draft is thrown away
```

## the-search-fills-the-strip

> Owner, in chat (2026-12-03), on the warehouse order list: *"search full"*.

```
before — the search stops at 24rem, and the strip ends in a gap
[⌕ Cari …          ] [📅 Semua tanggal ⌄] [Semua tim ⌄] [⚙ Filter] [↺ Reset]

now — the search takes the rest
[⌕ Cari …                                ] [📅 Semua tanggal ⌄] [Semua tim ⌄] [⚙ Filter] [↺ Reset]
```

| | |
| --- | --- |
| the rule | on a desktop the search grows into **all the room the strip leaves**, with no width cap; the strip ends at Reset |
| the component | `FilterSearch`'s `fill` — no `sm` cap, and the strip then draws no Spacer, so a page's actions would still sit at its end |
| a phone | unchanged — the search already fills its row |
| applied | the warehouse order list only; every other list keeps its search up to `sm` |
| pinned by | *Filters* — *Desktop — the active filters are a line of chips* (the search meets the date, Reset meets the strip's end) |

## the-bulk-actions-stay-above-the-table

> Owner, in chat (2026-12-03), on the warehouse order list: *"action checkbox taruh di header, menutupi dibuat oleh sampai
> tanggal mp, ada teks untuk memberitahu bahwa centang digunakan untuk aksi order secara massal"*; three rounds on the
> drawing; then *"jelek sih ternyata, bulk actionnya muncul dari awal saja, tidak di header lagi, ada keterangan centang
> order untuk melakukan aksi masal"*.

```
tried and dropped — the actions over the table's header once a row is ticked
▣ │ 2 dipilih [→ Ubah Langkah] [Daftar Ambil] [Cetak Resi] [Serah Kurir]                     │

kept — the bar above the table, from the start
╭────────────────────────────────────────────────────────────────────────────────────────╮
│ Centang order untuk melakukan aksi secara massal  [→ Ubah Langkah] [Daftar Ambil] [Cetak Resi] [Serah Kurir] │
╰────────────────────────────────────────────────────────────────────────────────────────╯
☐ │ Dibuat oleh │ Toko MP │ AWB │ Jumlah │ Status │ Tag │ Tanggal │ Tanggal MP │   │
```

| | |
| --- | --- |
| the verdict | the bulk actions stay in **the bar above the table, on screen from the start** — [the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen) holds, on both shells |
| the bar's words | 🔄 the same day the bar became a card with its own words — [the-bulk-bar-instructs-until-a-tick](#the-bulk-bar-instructs-until-a-tick) |
| what was tried | for a day the actions lay over the table's header once a row was ticked — from Dibuat oleh to the table's end, a 44px header with 32px buttons, the tick-all box letting go in place of Batal Pilih — and a line of its own said what the ticks were for, drawn four places. The owner's verdict on it: *"jelek"*. Do not bring the actions into the header again |
| what went back | the header is its titles at its own height; the tick-all box is plain again (no dash); the line of its own is gone — the bar says it |
| test ids | unchanged — `pick-queue-bulk-bar`, `pick-queue-bulk-hint`, `pick-queue-bulk-clear` |
| pinned by | *Bulk Bar* — *The Card Instructs Until A Tick* (the card above the table and not in it) |

```mermaid
flowchart LR
  A["the-bulk-actions-are-always-on-screen — the bar from the start"] --> T["2026-12-03 — tried: the actions over the header once ticked"]
  T -->|the owner: jelek| K["the-bulk-actions-stay-above-the-table — the bar again"]
  K --> C["the-bulk-bar-instructs-until-a-tick — the bar as a card, drawn by the owner"]
```

## the-bulk-bar-instructs-until-a-tick

> Owner, in chat (2026-12-03), with a drawing of two states — *"Kondisi A — Belum ada pesanan dipilih … Tidak perlu
> menampilkan empat tombol disabled. Cukup berikan instruksi."* and *"Kondisi B — Satu atau beberapa pesanan dipilih"*:
> *"bulk action jadi seperti ini, mungkin kalau layar lebar bisa jadi 1 line — ubah langkah -> ubah status, daftar ambil
> -> ambil order, serah kurir -> serahkan ke kurir"*.

```
A — nothing ticked: an instruction, no buttons
╭─────────────────────────────────────────────────────────────────────╮
│ ☑ Pilih order untuk aksi massal                           0 dipilih │
│─────────────────────────────────────────────────────────────────────│
│ Centang order yang ingin diproses secara bersamaan.                 │
╰─────────────────────────────────────────────────────────────────────╯

B — a row ticked: the count of the list's total, and the actions
╭─────────────────────────────────────────────────────────────────────╮
│ (3 dipilih) dari 9 order                           Batalkan Pilihan │
│─────────────────────────────────────────────────────────────────────│
│ [→ Ubah Status] [▤ Ambil Order] [⎙ Cetak Resi] [⋯]                  │
╰─────────────────────────────────────────────────────────────────────╯
                                                   └ 🚚 Serahkan ke Kurir

a wide screen (xl and up) — each state one line
│ ☑ Pilih order untuk aksi massal  Centang order yang ingin diproses …           0 dipilih │
│ (3 dipilih) dari 9 order  [→ Ubah Status] [Ambil Order] [Cetak Resi] [⋯]  Batalkan Pilihan │
```

| | |
| --- | --- |
| the card | above the table, on screen from the start ([the-bulk-actions-stay-above-the-table](#the-bulk-actions-stay-above-the-table)) — a bordered card, no fill; two rows split by a line, or one line from `xl` up |
| nothing ticked | the ☑ icon and **Pilih order untuk aksi massal** in bold, **0 dipilih** at the end, and under the line **Centang order yang ingin diproses secara bersamaan.** — **no buttons**, not even disabled ones |
| a tick | the count as a badge (`primary`, the drawing's blue) — **n dipilih** — then **dari N order**, N the orders the list holds under its filters and tab; **Batalkan Pilihan** at the end, a red ghost button with an ✕ (owner, the same day: *"batalkan pilihan ada icon"*) |
| the actions | **Ubah Status** — the one solid, in the main tone, the moves every ticked order allows (off when they share none); **Ambil Order** and **Cetak Resi** outlined; **Serahkan ke Kurir** behind **⋯**, as drawn. A monitor: Ambil Order and Cetak Resi only, no ⋯ |
| the height | each row is 36px in both states, so the list under the card does not move when the first row is ticked. A phone's narrower card wraps its buttons to a second line |
| the words | *pesanan* in the drawing is *order* here — the owner's own word in this list (*"ambil order"*, *"centang order"*) |
| renamed | Ubah Langkah → **Ubah Status**; the bar's Daftar Ambil → **Ambil Order** (the pick page keeps its title, *Daftar Ambil*); Serah Kurir → **Serahkan ke Kurir**; Batal Pilih → **Batalkan Pilihan** (a button, Title Case). English: Change Status, Pick Orders, Hand Over to Courier, Clear Selection |
| test ids | kept — `pick-queue-bulk-bar`, `-count` (the badge alone, so *"3 selected"* is still its whole text), `-hint`, `-move`, `-pick-list`, `-print`, `-handover` (now a line of the ⋯), `-clear`; new: `-title`, `-of`, `-more` (the ⋯) |
| ⚠ the tester's specs | `the_warehouse_list.spec.ts` (*Monitor*: `pick-queue-bulk-print` visible **before** a tick — there are no buttons until one); `order_warehouse_wants_to_hand_over.spec.ts` and `the_changed_label_is_reprinted.spec.ts` (click `pick-queue-bulk-handover` straight away — it is behind `pick-queue-bulk-more` now). Reported, not edited |
| built | `pages/pick-queue/index.tsx` (`BulkBar`); stories *Bulk Bar* (*The Card Instructs Until A Tick*, the handover through ⋯), *Access*, *Reprint Label*, *Change Step* |

**What it narrows** (HARD RULE 11 — recorded, not only fixed): [the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen)
— *"An action that needs a selection is disabled, and the bar says why beside it"*. The bar is still on screen from the
start; it no longer shows disabled actions — the instruction is the whole of it until a tick. The same sentence stands in
[the-bulk-pick-list-prototype-is-accepted](#the-bulk-pick-list-prototype-is-accepted)'s door row (*"always on screen,
disabled until a tick"*). Both are append-only and keep their words; the first's index row carries a 🔄. The renamed
buttons keep their old names in the older sections of this file (Ubah Langkah, Daftar Ambil, Serah Kurir) — each is
recorded with the words it had that day.

```mermaid
stateDiagram-v2
  [*] --> Instruction
  Instruction: nothing ticked — Pilih order untuk aksi massal, 0 dipilih, the instruction, no buttons
  Actions: ticked — n dipilih dari N order, Ubah Status, Ambil Order, Cetak Resi, ⋯ Serahkan ke Kurir, Batalkan Pilihan
  Instruction --> Actions: a row ticked
  Actions --> Instruction: Batalkan Pilihan, or the last tick undone
```

🔄 *(2026-12-29)* Its buttons are Ubah Status and Cetak Resi, its instruction names Shift too — [ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts), [a-press-of-shift-ticks-a-range](#a-press-of-shift-ticks-a-range).

## a-bulk-action-counts-the-orders-it-takes

> Owner, in chat (2026-12-03): *"ambil order -> ambil pesanan / keluarkan juga action yang relevan dengan statusnya, di
> button yang tidak bisa mengubah semua line kasih jumlahnya, misal di ambil order hanya status dikonfirmasi ke bawah,
> jadi numnya sesuai itu"* — and, a moment later, *"sama ellipsisnya tidak perlu"*.

```
5 ticked on Semua — 1 Perlu konfirmasi · 2 Dikemas · 1 Selesai dikemas · 1 Sudah diserahkan
╭───────────────────────────────────────────────────────────────────────────────╮
│ (5 dipilih) dari 9 order                                     Batalkan Pilihan │
│───────────────────────────────────────────────────────────────────────────────│
│ [→ Ubah Status (4)] [▤ Ambil Pesanan (2)] [⎙ Cetak Resi] [🚚 Serahkan ke Kurir (1)] │
╰───────────────────────────────────────────────────────────────────────────────╯
        └ ⚡ Paksa Selesai Dikemas         (2)
          → Pindah ke Dikemas              (1)
          → Pindah ke Sudah diserahkan     (1)
          ↶ Kembalikan ke Perlu konfirmasi (3)

1 ticked, Perlu konfirmasi — what takes it, and no numbers
│ [→ Ubah Status] [⎙ Cetak Resi]                                                 │
```

| action | there when | its number | runs on |
| --- | --- | --- | --- |
| **Ubah Status** (solid) | a writer, and a ticked order can move at all (Sudah diserahkan cannot) | the ticked orders that can move | — its menu: **every move ONE ticked order allows**, not only the ones they all share, each line with its own number; the plain Selesai dikemas never ([the-item-scans-live-on-the-page](../../business/inventory/order_decision.md#the-item-scans-live-on-the-page)) |
| a line of its menu | that move is allowed to one ticked order | the ticked orders it is allowed to | those orders only; going back still asks a reason |
| ↳ **Paksa Selesai Dikemas** | a ticked order is Dikemas | the Dikemas ones | those only, after its one confirm, sent `forced` — no longer only when EVERY ticked order is Dikemas |
| **Ambil Pesanan** | a ticked order is Dikemas (`processed`) — a monitor too, it reads | the Dikemas ones | those — the pick page packs only a Dikemas order |
| **Cetak Resi** | always, on a tick | none — it takes every ticked order | all of them; the print page sorts a label that cannot print into *Tidak valid* |
| **Serahkan ke Kurir** | a writer, and a ticked order is Selesai dikemas (`packed`) | the Selesai dikemas ones | those — **out on the card**, the ⋯ gone |

| | |
| --- | --- |
| the number | a small round number after the label, **only when the action does not take every ticked order** — three ticked, all Dikemas: *Ambil Pesanan*; one of them Perlu konfirmasi: *Ambil Pesanan 2*. Lighter on the solid button, `bg.emphasized` on an outlined one, at the end of a menu line |
| an action that takes none | not on the card at all — never a disabled button, as the card already does before a tick ([the-bulk-bar-instructs-until-a-tick](#the-bulk-bar-instructs-until-a-tick)) |
| *"dikonfirmasi ke bawah"* | read as **the confirmed step only** — `processed`, which the steps call *Dikemas* since [the-picked-status-is-renamed-packed-inside-too](../../business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too): the pick page packs only that one, so a Perlu konfirmasi order on it would be goods walked for nothing. If the owner meant Perlu konfirmasi too, Ambil Pesanan's number widens and nothing else changes |
| the toasts | kept — *n bukan Dikemas — dilewati* and *n belum selesai dikemas — dilewati*; the number already said it, but an acceptance names the second (*processed orders skipped with warning*) |
| renamed | the bar's Ambil Order → **Ambil Pesanan**, the row menu's word; English stays *Pick Orders*. The card's own title and hint keep *order* |
| Batalkan Pilihan | an ✕ before its words (owner, the same day: *"batalkan pilihan ada icon"*) |
| test ids | new: `pick-queue-bulk-move-count`, `-pick-list-count`, `-handover-count`, `-move-<step>-count`, `-force-count`; `pick-queue-bulk-handover` is a button on the card again; `-more` gone |
| ⚠ the tester's specs | `order_warehouse_wants_to_hand_over.spec.ts` and `the_changed_label_is_reprinted.spec.ts` click `pick-queue-bulk-handover` straight away — they match again. `the_warehouse_list.spec.ts` (*Monitor*) still expects `pick-queue-bulk-print` before a tick. Reported, not edited |
| built | `pages/pick-queue/index.tsx` (`BulkBar`, `TakesCount`), `steps.ts` (`bulkMoves`, `allowsMove`, `hasMove` — `commonMoves` gone); stories *Bulk Bar* (*Every Action Counts What It Takes*, *Hand Over Skips What Is Not Picked* on Semua), *BulkForce* (*A mix forces the Dikemas one only*), *Access*, *Reprint Label*. A row's step button keeps its short *Serah Kurir* (`row.handoverShort`) while the card's reads *Serahkan ke Kurir* |

**What it narrows** (HARD RULE 11 — recorded, not only fixed): [the-bulk-bar-instructs-until-a-tick](#the-bulk-bar-instructs-until-a-tick),
written the same morning — *"Ubah Status … the moves every ticked order allows (off when they share none); Ambil Order and
Cetak Resi outlined; Serahkan ke Kurir behind ⋯"* and its test-id row (*"`-handover` (now a line of the ⋯)"*, *"`-more`
(the ⋯)"*). The menu is the union now, Ambil Order is Ambil Pesanan and shows only for a Dikonfirmasi order, and there
is no ⋯. Its index row carries a 🔄. And the list's *Paksa Dikemas* line (built 2026-12-01 under
[a-warehouse-may-force-an-order-to-picked-without-scanning](../../business/inventory/order_decision.md#a-warehouse-may-force-an-order-to-picked-without-scanning))
was offered only when every ticked order was Dikemas — a mix offered nothing (the *BulkForce* story *A mix is not
forced*). It is offered for the Dikemas ones now, counted; the business decision's words — *"Ubah Langkah for ticked
Dikonfirmasi orders"* — still hold, and that story is renamed *A mix forces the Dikemas one only*. [the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen)'s
*"Hand Over … skips what is not picked"* still holds — the skip is now counted on the button before it runs.

```mermaid
flowchart LR
  T[the ticked orders] --> S{each one's status}
  S -->|Perlu konfirmasi| M1[Ubah Status: Pindah ke Dikemas]
  S -->|Dikemas| P[Ambil Pesanan]
  S -->|Dikemas| F[Ubah Status: Paksa Selesai Dikemas]
  S -->|Dikemas| M2[Ubah Status: Kembalikan ke Perlu konfirmasi]
  S -->|Selesai dikemas| H[Serahkan ke Kurir]
  S -->|Selesai dikemas| M2
  S -->|Selesai dikemas| M3[Ubah Status: Pindah ke Sudah diserahkan]
  S -->|any| C[Cetak Resi, no number]
  P --> N[a number when it takes fewer than all]
  F --> N
  H --> N
  M1 --> N
  M2 --> N
  M3 --> N
```

🔄 *(2026-12-29)* The menu is a popup of boxes, Ambil Pesanan one of them, and Cetak Resi counts too — [ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts).

## a-move-confirms-first-and-a-bulk-one-lists-its-orders

> Owner, in chat (2026-12-03): *"action yang call api butuh cofirm dialog dulu, yang bulk kasih list ordernya"*.

```
one order — a row's step button, a line of its ⋯, its status popup
╭──────────────────────────────────────────────────────────────────╮
│ Pindah ke Dikemas                                              ✕ │
│ Order SP-2409-8841 yang statusnya [Perlu konfirmasi] akan diubah │
│ menjadi [Dikemas].                                               │
│                                   [Batal] [Pindah ke Dikemas]    │
╰──────────────────────────────────────────────────────────────────╯

several — a line of the bulk Ubah Status
╭──────────────────────────────────────────────────────────────────╮
│ Pindah ke Sudah diserahkan                                     ✕ │
│ 3 order yang statusnya [Selesai dikemas] akan diubah menjadi     │
│ [Sudah diserahkan].                                              │
│ ┌ AWB             Order ID         Kurir ┐                       │
│ │ JP0962959299 ⧉  SP-2409-8841 ⧉   [JNE] │                       │
│ │ …                                      │                       │
│ └────────────────────────────────────────┘                       │
│ 2 order lain yang dicentang tidak ikut — statusnya bukan         │
│ [Selesai dikemas].                                               │
│                          [Batal] [Pindah ke Sudah diserahkan]    │
╰──────────────────────────────────────────────────────────────────╯
```

| | |
| --- | --- |
| what asks | every action on the list that **changes an order**: a row's step button (*Konfirmasi*, *Serah Kurir*), a move in its ⋯, a move in its status popup, a line of the bulk *Ubah Status* — the handover among them ([hand-over-is-a-line-of-ubah-status](#hand-over-is-a-line-of-ubah-status)) |
| the confirm | the shared `ConfirmDialog`, main tone (a move is not destructive): its title and its yes are the act's own words — *Pindah ke Dikemas*, *Pindah ke Sudah diserahkan*; the sentence names the statuses as their **badges**, from → to |
| one order | the sentence names it — its Order ID, or `#id` |
| several | how many, then the **list** — the AWB and the Order ID copyable, the courier — as the print page's *Konfirmasi Pesanan* draws it (now one component, `features/orders/OrderConfirmList`); and, when the ticks held others, *n order lain yang dicentang tidak ikut* |
| going back | already asked its reason (`StepBackDialog`) — that is its confirm; from the bar it now lists the orders above the reason |
| Paksa Selesai Dikemas | already one confirm (`ForceConfirm`); from the bar it now lists the orders under the sentence |
| what does NOT ask | what only reads or opens a page — Ambil Pesanan, Cetak Resi, Cari Paket, Ekspor, a row's click; and the scanning flows (Pindai untuk Kemas, Pindai untuk Diserahkan), where every scan is the deliberate act and a dialog per scan would stop the scanner. *Ubah Tag* is its own editor |
| after yes | as before: one call for the list, each order moved or refused with its reason; what it left out the confirm said before it ran |
| test ids | `pick-queue-move-confirm` (the body), `-message`, `-skipped`, `-orders`, `-order-<id>`, `-awb-<id>`, `-ref-<id>`, `-courier-<id>`; the buttons are `ConfirmDialog`'s `confirm-action` / `confirm-dismiss`; the back list `step-back-orders`, the force list `pick-queue-force-orders`. The print page's `print-receipts-confirm-…` ids are unchanged |
| ⚠ the tester's specs | every spec that moves an order from the list now meets a confirm first — a row's step or ⋯ move, the status popup's move, a line of the bulk move (`order_warehouse_wants_to_confirm`, `order_warehouse_wants_to_hand_over`, `the_changed_label_is_reprinted`, `the_warehouse_list` and any other that clicks `pick-queue-step-*`, `pick-queue-move-*`, `pick-queue-status-move-*` or `pick-queue-bulk-move-*` — and `pick-queue-bulk-handover` is gone, [hand-over-is-a-line-of-ubah-status](#hand-over-is-a-line-of-ubah-status)). Reported, not edited |
| built | `pages/pick-queue/components/MoveConfirm.tsx`; `features/orders/OrderConfirmList.tsx` (with `withStatusBadges`, the print page's confirm moved onto it); `StepBackDialog` and `ForceConfirm` take `orders`; stories *Bulk Bar* (*A bulk move lists its orders and waits*, *A bulk move back lists its orders*), *Change Step*, *Row Actions*, *Status Popup*, *Reprint Label*, *BulkForce*, *Features/Orders/OrderConfirmList* |

**What it narrows** (HARD RULE 11 — recorded, not only fixed): a row's step button *acts* —
[a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click)
and the *Row Actions* story *"THE BUTTON ACTS AND NEVER OPENS THE ORDER"*; the status popup's move ran on its click
([a-row-status-popup-offers-picked-two-ways](#a-row-status-popup-offers-picked-two-ways)); and the bulk moves ran on
theirs. Each still acts and still never opens the order — after a yes. CLAUDE.md's *"Destructive actions always
confirm"* is unchanged and stays the rule for every other screen; on this list a move confirms too.

```mermaid
flowchart LR
  A[a move on the list] --> B{going back?}
  B -->|yes| C[StepBackDialog: the reason, and the list from the bar]
  B -->|no| D{Paksa Selesai Dikemas?}
  D -->|yes| E[ForceConfirm, and the list from the bar]
  D -->|no| F[MoveConfirm: from and to as badges]
  F --> G{one order?}
  G -->|yes| H[the sentence names it]
  G -->|no| I[how many, the list, and who is left out]
  C --> J[one call for the list]
  E --> J
  H --> J
  I --> J
```

🔄 *(2026-12-29)* Going back asks in one dialog from every door, the status popup included — [ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts).

🔄 *(2026-12-30)* Several orders are a table with a box each, no sentence, and what is left out is said on top — [a-bulk-dialog-lists-its-orders-with-a-box-each](#a-bulk-dialog-lists-its-orders-with-a-box-each).

## hand-over-is-a-line-of-ubah-status

> Owner, in chat (2026-12-03): *"searahkan ke kurir itu sama dengan pindah ke sudah diserahkan? kalau iya yang pindah ke
> Sudah diserahkan tapi iconnya ganti"*. They were — both packed → shipping, one status change for the list.

```
before — the same move twice                      now — one line, its own icon
[→ Ubah Status 4] [▤ Ambil Pesanan 2]             [→ Ubah Status 4] [▤ Ambil Pesanan 2] [⎙ Cetak Resi]
[⎙ Cetak Resi] [🚚 Serahkan ke Kurir 1]             ⚡ Paksa Selesai Dikemas            2
  → Pindah ke Sudah diserahkan     1                 → Pindah ke Dikemas                1
                                                     🚚 Pindah ke Sudah diserahkan       1
                                                     ↶ Kembalikan ke Perlu konfirmasi   3
```

| | |
| --- | --- |
| the bar | no *Serahkan ke Kurir* button — handing over is Ubah Status's *Pindah ke Sudah diserahkan*, counted like every line ([a-bulk-action-counts-the-orders-it-takes](#a-bulk-action-counts-the-orders-it-takes)) |
| the icon | 🚚 `Truck` on the handover **wherever it is offered** — the bar's line, a row's ⋯ line, its *Serah Kurir* step button, its status popup; → any other move forward, ↶ back. One place: `steps.ts` `moveIcon` |
| the confirm | titled and answered *Pindah ke Sudah diserahkan*, the words of the line that opened it ([a-move-confirms-first-and-a-bulk-one-lists-its-orders](#a-move-confirms-first-and-a-bulk-one-lists-its-orders)); its *n order lain yang dicentang tidak ikut* line says what it leaves out BEFORE it runs, so the toast after it (*n belum selesai dikemas — dilewati*) is gone, with its words |
| unchanged | a row's step button keeps its short *Serah Kurir* (its tooltip already *Pindah ke Sudah diserahkan*); the header's *Pindai Serah Kurir* — the scanning flow |
| test ids | `pick-queue-bulk-handover` and `-handover-count` gone; the line is `pick-queue-bulk-move-handover` (`-count`) |
| ⚠ the tester's specs | `order_warehouse_wants_to_hand_over.spec.ts` (line 310) and `order_warehouse_wants_to_reprint_a_changed_label.spec.ts` (line 542) click `pick-queue-bulk-handover` — now Ubah Status → `pick-queue-bulk-move-handover`, then the confirm. `order_warehouse_wants_to_work_the_order_list.spec.ts` (line 353) expects it absent — still true. Reported, not edited |
| built | `pages/pick-queue/index.tsx` (`BulkBar` without `handable` / `onHandover`), `steps.ts` (`moveIcon`), `RowActions`, `RowStatusPopup`, `MoveConfirm`; i18n `warehouseOrders.bulk.handover` and `.skipped` gone; stories *Bulk Bar* (*Every action counts what it takes* — the truck; *Hand Over Skips What Is Not Packed* through the line), *Reprint Label* (*The bar's handover refuses a marked parcel*), *Row Actions* (the step button's truck) |

**What it narrows** (HARD RULE 11): [a-bulk-action-counts-the-orders-it-takes](#a-bulk-action-counts-the-orders-it-takes)
put *Serahkan ke Kurir* out on the card as its own button (🔄 on its row). The warning for what a handover skips is kept —
it moved from a toast after the move into the confirm before it.

```mermaid
flowchart LR
  T[ticked orders] --> U[Ubah Status]
  U --> L[Pindah ke Sudah diserahkan, the truck]
  L --> C[MoveConfirm: the list and who is left out]
  C -->|Ya| M[one move, packed to shipping]
  X[Serahkan ke Kurir button] -.->|gone, the same move| L
```

🔄 *(2026-12-29)* It is a box of Ubah Status, Maju ke Sudah diserahkan, and no row has a step button — [ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts).

🔄 *(2026-12-30)* The bulk one is a table with a box per order, its warning on top — [a-bulk-dialog-lists-its-orders-with-a-box-each](#a-bulk-dialog-lists-its-orders-with-a-box-each).

## both-scans-listen-with-a-pulse-under-the-manual-field

> Owner, in chat (2026-12-03): *"kemas pesanan -> Pindai untuk Kemas / pindai serah kurir -> pindai untuk diserahkan /
> kedua pindai ini ada icon scan dengan pulse, auto detect transaksi dari scan resi / input manual masih ada di atas"* —
> then *"scan di sana jangan alert kecil, icon yang cukup besar bisa kelihatan, lalu deskripsinya di bawahnya"*.

```
Pindai untuk Kemas                      12 selesai dikemas ✕    Pindai untuk Diserahkan                       ✕
Input manual                                                    Input manual
[ Ketik nomor resi atau kode barang …          ]                [ Ketik nomor resi lalu tekan Enter           ]
Hanya pesanan Dikemas gudang ini …

                  (((  ▣  )))                                                     (((  ▣  )))
     Scan resi untuk menaruh pesanannya di meja,                     Scan resi — paketnya terdeteksi
       lalu scan barangnya — …                                         otomatis, tanpa perlu klik apa pun.

Pesanan di meja …  Baru saja selesai dikemas                    Per kurir …   the scanned parcels …
```

| | |
| --- | --- |
| the names | the header's doors and their dialogs' titles: *Kemas Pesanan* → **Pindai untuk Kemas** (en *Scan to Pack*); *Pindai Serah Kurir* / *Serah ke Kurir* → **Pindai untuk Diserahkan** (en *Scan to Hand Over*). The status popup's *Kemas dengan scan* hint names the new door. A row's *Serah Kurir* step button is unchanged |
| the scanner | heard WITHOUT a field in both — `useScannerEvents`, the pick page's own: a burst of keys and an Enter is a scan whatever is focused, a button included (a checkbox, a switch or a button is an input nobody types into, so it no longer swallows a scan — fixed in the hook, the pick page has it too). The station takes labels and products alike ([the-pick-station-packs-a-table-of-orders](#the-pick-station-packs-a-table-of-orders)) |
| the pulse | `ScanHint` — the pick page's hint (the scan icon on a round ground whose ring pulses, the info tone), moved to `features/picking/` now that three screens use it; each says its own line. In the two dialogs it is **not a small alert** but `size="stage"`: no box, the icon **40px on an 80px ground**, centred, big enough to see from the shelf, **its words under it**. The pick page keeps its `line` box. The ring stops where the device asks for less motion ([motion-is-small-quick-and-shared](context_decision.md#motion-is-small-quick-and-shared)) |
| the manual field | **on top**, labelled *Input manual*, its placeholder *Ketik nomor resi lalu tekan Enter* (the station's *Ketik nomor resi atau kode barang lalu tekan Enter* — a product goes there too) — still focused on opening, so a scanner typing into it works as before |
| what goes | the handover's *Scan resi paket untuk mulai.* — the hint says it |
| test ids | unchanged doors and fields; new `pick-station-scan-hint` and `handover-scan-hint` (`data-size="stage"`), each with `-pulse`. The pick page keeps `pick-scan-hint` (`data-size="line"`) |
| ⚠ the tester's specs | `order_warehouse_wants_to_pack_at_the_station.spec.ts` lines 403 and 406 expect the text *Pack Orders* — now *Scan to Pack*. The rest reach for test ids and still match. Reported, not edited |
| built | `features/picking/ScanHint.tsx` (`line` · `stage`; + stories *Features/Picking/ScanHint* — *It says what a scan does*, *On a scan dialog's stage*; `pages/warehouse-order-pick/components/PickScanHint.tsx` gone), `useScannerEvents` (untyped inputs), `ScanInput` (`placeholder`), `PickStation`, `HandoverScanDialog`; stories *PickStation* (*The station opens*, new *A scan needs no field*), *Handover* (new *The scanner is heard without the field*), *Header*, the list's *Mobile* |

**What it narrows** (HARD RULE 11): [the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted) and
[the-two-scans-stay-on-the-desktop-header](#the-two-scans-stay-on-the-desktop-header) name the doors by their old words
(🔄 on both rows), as does [a-desktop-header-shows-three-actions](context_decision.md#a-desktop-header-shows-three-actions)'s
drawing; [the-scan-hint-pulses-under-the-products-line](warehouse_order_pick_decision.md#the-scan-hint-pulses-under-the-products-line)
built `PickScanHint`, now the shared `ScanHint` (🔄 on its row).

```mermaid
flowchart LR
  G[the scanner, anything focused] --> L[lookupLabel]
  M[Input manual, Enter] --> L
  L --> K{which door}
  K -->|Pindai untuk Kemas| O[the order on the table, its products counted]
  K -->|Pindai untuk Diserahkan| P[a parcel ready, handed over together]
```

🔄 *(2026-12-29)* No field is there from the start, Input Manual is a button — [a-scanned-code-is-a-row-with-its-answer](#a-scanned-code-is-a-row-with-its-answer).

## the-empty-bulk-bar-counts-nothing

> Owner, in chat (2026-12-03): *"0 dipilih tidak perlu"*.

```
before                                                  now
☑ Pilih order untuk aksi massal          0 dipilih      ☑ Pilih order untuk aksi massal
Centang order yang ingin diproses …                     Centang order yang ingin diproses …
```

| | |
| --- | --- |
| nothing ticked | the card's title and its instruction — no count at its end |
| a tick | unchanged: *n dipilih dari N order* and Batalkan Pilihan |
| built | `BulkBar`'s `end` is nothing while none is ticked; story *Bulk Bar* (*The card instructs until a tick*) |

## the-pick-station-packs-a-table-of-orders

> Owner, in chat (2026-12-03): *"pindai kemas cuma 1?"*, then *"bulk, diserahkan juga langsung bulk tanpa opsi"*. Asked how
> a bulk pack goes — A (recommended) resi first, then the products of all of them; B one order at a time from a queue of
> scanned labels; C products first, the orders found from them. Answer: *"Resi dulu, lalu barang semua"*.

```
Pindai untuk Kemas                                                 2 selesai dikemas  ✕
Input manual
[ Ketik nomor resi atau kode barang lalu tekan Enter              ]
                           (((  ▣  )))
     Scan resi untuk menaruh pesanannya di meja, lalu scan barangnya —
        pesanan yang barangnya cocok semua otomatis Selesai dikemas.
→ Kaos Polos Hitam — M → masukkan ke SP-2409-8841

Pesanan di meja (2)
Produk                          Jml   Rak                 Dipindai
SP-2409-8841  Toko Melati · Bu Ani      [JNE] [Dikemas] [2 / 4]   ⋯
  Kaos Polos Hitam — M  KPH-M    2    A-01-1 · A-01-2     [2 / 2]   ← lit: the last scan went here
  Kaos Polos Putih — L  KPP-L    1    belum ditempatkan   [0 / 1]
  Topi                  TOP-01   1    —                   [0 / 1]
SP-2409-8852  Toko Melati · Ibu Citra   [JNE] [Dikemas] [0 / 1]   ⋯
  Kaos Polos Hitam — M  KPH-M    1    B-02-1              [0 / 1]

Baru saja selesai dikemas …
```

| | |
| --- | --- |
| a label | puts its order ON THE TABLE, after the ones already there — once (its label again is the same order). Several live orders, another step, none, only cancelled: answered as before, nothing put on |
| a product | into the SAME field, or heard without it: counted to the **first order on the table still short of it**, and the line under the field names the box — *Kaos Polos Hitam — M → masukkan ke SP-2409-8841*; its row lit in the info tone. A code that is no label and no product here: *… bukan resi pesanan gudang ini dan bukan barang pesanan di meja*, the wrong sound; one past every order's need: refused, as before |
| the table | ONE table *Produk · Jml · Rak · Dipindai*, each order a group headed by its ref, shop · customer, courier, status, **scanned of all** (*2 / 4*), tags and notes; a phone stacks each order as a block |
| an order's products all exact | THAT order → Selesai dikemas BY ITSELF (one `OrderStatusChange`, as before), off the table, on top of *Baru saja selesai dikemas*; the others stay |
| an order's ⋯ | *Buka* (its pick page), *Paksa Selesai Dikemas* (one confirm, sent `forced`), **Lepas dari Meja** (off the table, unmoved, its count forgotten). The footer's *Tandai* / *Paksa* / *Lewati* are gone |
| a refused move | the order stays, its reason under its head, and *Tandai Selesai Dikemas* to try again |
| *Kemas dengan scan* | the row popup opens the station with that order already on the table |
| the count | one `usePickCounts` for the whole table — the pick page's, moved to `features/picking/` (`names`, `scan` answering the order × product it filled, `forget`) |
| ⚠ my readings | the field takes the focus as the station opens and after a move; an order on the table no longer Dikemas (moved elsewhere meanwhile) shows its status and is not counted; a reload starts an empty table — the counts were always the screen's ([the-item-scans-live-on-the-page](../../business/inventory/order_decision.md#the-item-scans-live-on-the-page)) |
| test ids | `pick-station-table`, `pick-station-lines`; per order `pick-station-order-<id>` (`data-order-id`), `-order-ref-<id>`, `-order-who-<id>`, `-progress-<id>`, `-order-tags-<id>`, `-order-note-<id>`, `-problem-<id>`, `-set-<id>`; its ⋯ `pick-station-actions-<id>` → `pick-station-menu-<id>` with `pick-station-order-open-<id>`, `pick-station-force-<id>`, `pick-station-take-off-<id>`; a product `pick-station-line-<order>-<product>` (`data-exact`, `data-placed`), its racks `pick-station-racks-<order>-<product>-<rack>`; `pick-station-placed`. Gone: `pick-station-order`, `-order-card`, `-label-locked`, `-set`, `-skip`, `-force`, `-order-open`, and the station's `pick-scan-input` / `pick-scan-line-<n>` (the pick page and the custom shipment's keep theirs) |
| ⚠ the tester's specs | `order_warehouse_wants_to_pack_at_the_station.spec.ts` reaches for the gone ids (the locked label, the item field, `pick-scan-line-*`, `pick-station-set`, `-skip`, `-force`, `-order-open`) and expects the order *inside*; any spec opening the station from the row popup expects `pick-station-order`. Reported, not edited |
| built | `PickStation.tsx` (rewritten — the table, one `pickOrderQuery` per order through `useQueries`), `features/picking/usePickCounts.ts` (moved from the pick page), `features/picking/queries.ts` (`pickOrderQuery`), `ItemScan.tsx` (the station's table mode gone; the card the pick pages use stays); stories *PickStation* (*An order goes on the table*, *A scan fills the first order still short*, *Lepas dari Meja moves nothing*, *Buka on the table opens its pick page*, the rest re-aimed), *Status Popup*, *AcceptanceOrder* 68 · 69 · 73 |

**What it narrows** (HARD RULE 11): [the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted) and
[the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted) packed ONE order inside the station —
its label locked, *Lewati*, *Set Dikemas* in the footer (🔄 on both rows);
[both-scans-listen-with-a-pulse-under-the-manual-field](#both-scans-listen-with-a-pulse-under-the-manual-field) said the
item scan took the scanner once an order was inside and labelled the locked field — amended in place, the same
uncommitted pass; [a-row-status-popup-offers-picked-two-ways](#a-row-status-popup-offers-picked-two-ways)'s *Kemas dengan
scan* now puts the order on the table — the same act, its row unchanged.

```mermaid
flowchart TD
  S[a scan, field or not] --> N{a product of an order on the table?}
  N -->|yes| F[the first order still short gets one, the line names it]
  F --> X{every product of that order exact?}
  X -->|yes| M[that order to Selesai dikemas by itself, off the table]
  X -->|no| S
  N -->|no| L[lookupLabel]
  L -->|one live Dikemas| T[on the table, once]
  L -->|anything else| A[its answer, nothing put on]
  T --> S
```

## the-handover-scan-is-always-a-mass

> Owner, in chat (2026-12-03): *"bulk, diserahkan juga langsung bulk tanpa opsi"*.

```
before                                              now
(●) Ambil massal  Setiap scan yang valid …          Input manual
Input manual                                        [ Ketik nomor resi lalu tekan Enter ]
[ … ]                                                       (((  ▣  )))
off: each good scan handed over at once             JP0962959299   Siap
on:  collected, then one button                     TK-88120388    Siap
                                                    Per kurir   JNE 2 · 2 paket
                                                                     [Serahkan 2 Paket]
```

| | |
| --- | --- |
| the switch | gone — every good scan is **Siap** in the list, and the one button *Serahkan n Paket* hands them over together (off while none is ready) |
| unchanged | another step, a parcel to reprint, several live orders, none: each its row and the wrong sound; the same label twice once; *Per kurir*; the label asked of the server |
| ⚠ my reading | the button asks no confirm — the dialog already IS the list of what it hands over, and [a-move-confirms-first-and-a-bulk-one-lists-its-orders](#a-move-confirms-first-and-a-bulk-one-lists-its-orders) keeps the scanning flows out |
| test ids | `handover-mass` gone; `handover-submit` always drawn |
| ⚠ the tester's specs | `order_warehouse_wants_to_hand_over.spec.ts` flips the switch, and expects a scan handed over at once with it off — every scan now waits for `handover-submit`; `order_warehouse_wants_to_reprint_a_changed_label.spec.ts` likewise where it scans the unmarked parcel. Reported, not edited |
| built | `HandoverScanDialog.tsx` (no `mass`), i18n `warehouseOrders.handover.mass` / `massOn` / `massOff` / `empty` gone; stories *Handover* (*The scanner is heard without the field*, *Handover scan collects and checks* — now pinning the server lookup *Handover one by one* did —, *Handover skips a cancelled twin*; *Handover counts one by one* gone), *Reprint Label* (*Handover scan refuses a marked parcel*), *AcceptanceOrder* 81 · 86 · 88 |

**What it narrows** (HARD RULE 11): [scanning-is-the-crews-hands](#scanning-is-the-crews-hands)'s handover row —
*Ambil massal off hands each good scan over at once* (🔄 on its row);
[both-scans-listen-with-a-pulse-under-the-manual-field](#both-scans-listen-with-a-pulse-under-the-manual-field)'s drawing
and its *switch focused* — amended in place, the same uncommitted pass.

```mermaid
flowchart LR
  S[a scan] --> L[lookupLabel]
  L -->|one live Selesai dikemas| R[Siap, counted per courier]
  L -->|anything else| E[its row and the wrong sound]
  R --> B[Serahkan n Paket]
  B --> M[one move, packed to shipping]
```

🔄 *(2026-12-29)* Every scan is a row, the button takes the valid ones — [a-scanned-code-is-a-row-with-its-answer](#a-scanned-code-is-a-row-with-its-answer).

## export-takes-every-row-the-filter-holds

> Owner, in chat (2026-12-04): *"export itu semuanya sesuai filter"*.

```
before                                         now
nothing ticked  ⤓ Ekspor Semua  → the filter   nothing ticked  ⤓ Ekspor Semua  → the filter
3 ticked        ⤓ Ekspor 3      → the 3        3 ticked        ⤓ Ekspor Semua  → the filter
```

| | |
| --- | --- |
| what it writes | every row the filters and the step tab hold — `OrderExport` with no `order_ids`; the ticks are for the bulk card's moves, never for the file |
| its words | always *Ekspor Semua* (en *Export All*); *Ekspor n* (`warehouseOrders.bulk.exportSelected`) gone |
| unchanged | in the header's actions ([export-is-a-header-action](#export-is-a-header-action)), never off, a monitor has it, its progress on its line, test id `pick-queue-bulk-export` |
| ⚠ the tester's specs | any spec that ticks rows and expects the file to hold only them, or the line to read *Ekspor n* — reported, not edited |
| built | `pages/pick-queue/index.tsx`; stories *Bulk Bar* (*The card instructs until a tick* — *Export All* after a tick too; *Export takes every row the filter holds*, which replaced *Export takes the ticked rows*) |

**What it narrows** (HARD RULE 11): [the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen) and
[export-is-a-header-action](#export-is-a-header-action) — *the ticked rows when there are any* (🔄 on both rows). The
seller's list keeps its own Export as it is; this record is the warehouse list's.

```mermaid
flowchart LR
  F[the filters and the tab] --> E[Ekspor Semua]
  T[ticked rows] -.->|never| E
  E --> X[OrderExport, every row]
```

## the-scan-icon-shows-only-before-a-list

> Owner, in chat (2026-12-04): *"yang scan ada icon fulsenya hilangkan kalau udah ada listnya, muncul hanya jika belum ada
> input"*.

```
nothing listed yet                          a list
Input manual                                Input manual
[ Ketik nomor resi …            ]           [ Ketik nomor resi …            ]
            (((  ▣  )))                     Pesanan dipindai (2)
   Scan resi — …                            AWB · Order ID · Kurir · ✕ …
```

| | |
| --- | --- |
| Pindai untuk Kemas | the icon while its LIST is empty; gone once an order is in it; back when the last one is taken out with its ✕ ([the-pick-scan-lists-orders-for-the-pick-page](#the-pick-scan-lists-orders-for-the-pick-page)) |
| Pindai untuk Diserahkan | the icon until the first scan lands in the list — a wrong one too, since its row is the list; the scanned rows stay after a handover, so it does not come back in that opening |
| unchanged | the scanner is heard without a field either way (`useScannerEvents`) — the icon only says so; the manual field stays on top; the pick page's `line` hint is its own ([the-scan-hint-pulses-under-the-products-line](warehouse_order_pick_decision.md#the-scan-hint-pulses-under-the-products-line)) |
| built | `PickStation.tsx`, `HandoverScanDialog.tsx`; stories *PickStation* (*A scan needs no field* — gone; *✕ takes an order out* — back), *Handover* (*The scanner is heard without the field* — gone after the first parcel) |

**What it narrows** (HARD RULE 11): [both-scans-listen-with-a-pulse-under-the-manual-field](#both-scans-listen-with-a-pulse-under-the-manual-field)
drew the icon under the manual field always (🔄 on its row).

```mermaid
flowchart LR
  O[the dialog opens] --> I[the icon]
  I -->|an order or a parcel in the list| L[the list, no icon]
  L -->|the station's list emptied by its ✕| I
```

## the-pick-scan-lists-orders-for-the-pick-page

> Owner, in chat (2026-12-04): *"pindai sesimpel scan atau isi manual, kasih gambaran list dan nanti listnya akan masuk ke
> daftar ambil"* — then *"sekarang tidak kulihat seperti itu"*.

```
Pindai untuk Kemas                                              ✕
Input manual
[ Ketik nomor resi lalu tekan Enter                         ]
Hanya pesanan Dikemas gudang ini yang masuk daftar. …
Pesanan dipindai (2)
┌ AWB             Order ID         Kurir          ┐
│ JP0962959311 ⧉  SP-2409-8852 ⧉   [JNE]        ✕ │   ← newest on top
│ JP0962959299 ⧉  SP-2409-8841 ⧉   [JNE]        ✕ │
└─────────────────────────────────────────────────┘
                            [Batal] [▤ Ambil Pesanan 2]  → /warehouse-orders/pick?ids=101,103
```

| | |
| --- | --- |
| a scan | the gun, or the manual field and Enter — a resi, a marketplace ref or an id, looked up on the server as before |
| one live Dikemas order | INTO THE LIST, newest on top, once (its label again is the same order); the fulfilled sound |
| anything else | answered as before, nothing listed: another step with its status and *Buka*; several, each with *Buka*; none or only cancelled, the wrong sound and a sentence |
| the list | the confirm's own list (`OrderConfirmList`): the AWB and the Order ID copyable, the courier's badge — and a ✕ per row (*Hapus dari daftar*); *Pesanan dipindai (n)* over it |
| Ambil Pesanan n | the footer's one action, off while the list is empty: the pick page with these orders in the order they were scanned (`pickPath`), Back returning to the list — the bar's *Ambil Pesanan*, the same page. The goods are scanned THERE and the orders marked Selesai dikemas there ([the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders)) |
| gone from the station | the item scan and its table, the move by itself, *Paksa Selesai Dikemas* (still in a row's popup and the bulk *Ubah Status*), *Lepas dari Meja* (now the ✕), *N selesai dikemas sesi ini* and *Baru saja selesai dikemas* (`pickSession.ts` deleted) |
| *Kemas dengan scan* | a row's popup opens the station with that order already listed — one more scan, or straight to *Ambil Pesanan 1* |
| ⚠ my readings | nothing is kept: closing the dialog drops the list; the list is not capped here — the pick page reads at most 50 (`BULK_PICK_MAX`) |
| test ids | `pick-station-list`, `pick-station-orders`, per order `pick-station-order-<id>`, `-awb-<id>`, `-ref-<id>`, `-courier-<id>`, `-remove-<id>`; `pick-station-pick`, `pick-station-cancel`. Gone: the table's ids ([the-pick-station-packs-a-table-of-orders](#the-pick-station-packs-a-table-of-orders)), `pick-station-count`, `pick-station-done`, `pick-station-recent-*` |
| ⚠ the tester's specs | `order_warehouse_wants_to_pack_at_the_station.spec.ts` packs inside the station (item scans, the auto move, Paksa, the session count) — that is the pick page's now. Reported, not edited |
| built | `PickStation.tsx` (rewritten — a list), `OrderConfirmList` (`remove`), `usePickCounts` (`names` / `forget` gone — the pick page and the item scan's card share it), i18n `pickStation.list` / `remove` / `pick` (the table's and the session's words gone); stories *PickStation* (*A label goes into the list*, *✕ takes an order out*, *Ambil Pesanan opens the pick list*, the rest re-aimed), *Status Popup*, *AcceptanceOrder* 68 · 69 now on the pick page the list opens, 73 |

**What it narrows** (HARD RULE 11): it replaces [the-pick-station-packs-a-table-of-orders](#the-pick-station-packs-a-table-of-orders),
written the same day (🔄 on its row), and takes the packing out of
[the-pick-station-design-is-accepted](#the-pick-station-design-is-accepted) and
[the-pick-station-prototype-is-accepted](#the-pick-station-prototype-is-accepted) — the item scan inside, *Set* / *Paksa*
in the station, the session count (🔄 on both rows). The forced mark itself stays: the popup and *Ubah Status* send it.

```mermaid
flowchart LR
  S[a scan or a typed resi] --> L[lookupLabel]
  L -->|one live Dikemas| A[into the list, newest on top]
  L -->|anything else| X[its answer, nothing listed]
  A --> P[Ambil Pesanan n]
  P --> G[the pick page, these orders - the goods scanned there]
```

🔄 *(2026-12-29)* It lists every code it hears, valid or not, and Ambil Pesanan opens the pick over the list — [a-scanned-code-is-a-row-with-its-answer](#a-scanned-code-is-a-row-with-its-answer).

🔄 *(2026-12-30)* It is *Pindai untuk Ambil*, and takes orders at Perlu konfirmasi, Pengambilan and Pengemasan — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed).

## the-rows-button-is-its-steps-main-action

> Owner, in chat (2026-12-04): *"di dekstop 1 action yang muncul di sebelah ellipsis adalah action utama untuk statusnya
> -> perlu konfirmasi actnya cetak resi, dikemas actnya ambil, selesai dikemas actnya serahkan, sudah diserahkan tidak ada
> selain ellipsisnya"*.

```
step               the row's end                  does
Perlu konfirmasi   [🖨 Cetak Resi] [⋯]            the print page with this order (its confirm-after-printing, as the bar's)
Dikemas            [▤ Ambil] [⋯]                  the pick page with this order (the ⋯'s Ambil Pesanan)
Selesai dikemas    [🚚 Serahkan] [⋯]              asks, then moves it to Sudah diserahkan
Sudah diserahkan   [⋯]                            —
```

| | |
| --- | --- |
| replaced | *Konfirmasi* on Perlu konfirmasi (the move stays in the ⋯, *Pindah ke Dikemas*), *Cetak Resi* on Dikemas (in its ⋯), *Serah Kurir* renamed *Serahkan* (EN *Hand Over*, unchanged) |
| ⚠ my readings | Perlu konfirmasi with no label file has no button — its main action cannot run; the ⋯'s greyed *Tidak Ada File Resi* says why. Dikemas keeps *Ambil* without a file — picking needs none. A monitor keeps *Cetak Resi* (a read); *Ambil* and *Serahkan* are the crew's. 🔄 only from 1440 wide, and never on a phone's block ([a-rows-button-shows-only-from-1440](#a-rows-button-shows-only-from-1440)) |
| tooltips | *Cetak Resi* · *Ambil Pesanan* · *Pindah ke Sudah diserahkan* |
| ⚠ the tester's specs | `order_warehouse_wants_to_take_the_next_step_from_the_row.spec.ts` presses *Confirm* on a Perlu konfirmasi row; `order_wants_to_tag.spec.ts` (≈ line 824) reads a row's step button — reported, not edited |
| built | `RowActions.tsx` (`stepOf`: print · pick · handover), i18n `warehouseOrders.row.pickShort` (*Ambil* / *Pick*), `handoverShort` *Serahkan*, `confirmShort` gone; stories *RowActions* (*one button, the step's main action*, *Pick opens the pick page*, *Hand Over moves it*, *Print Label opens the print page*, the monitor's, the phone's), *Tags* (1440: 101 labelled, so its *Cetak Resi* is the widest), *Access* |

**What it narrows** (HARD RULE 11): the button column of the Order Gudang row in
[context_decision.md](context_decision.md)'s #208 table (*Konfirmasi · Cetak Resi · Serah Kurir*) — 🔄 noted there.

```mermaid
flowchart LR
  P[Perlu konfirmasi] -->|Cetak Resi| PR[the print page]
  D[Dikemas] -->|Ambil| PK[the pick page]
  S[Selesai dikemas] -->|Serahkan| H[Sudah diserahkan]
  H2[Sudah diserahkan] --> N[only the dots]
```

🔄 *(2026-12-29)* No row has a step button, every act is in the ⋯ — [a-rows-acts-are-all-in-its-menu-by-status](#a-rows-acts-are-all-in-its-menu-by-status).

## a-rows-button-shows-only-from-1440

> Owner, in chat (2026-12-04): *"di layar bawah 1440 actionnya cuma ellipsis yang 1 per status itu tidak ada karena
> memakan tempat"*.

```
≥ 1440px                                   < 1440px (a desktop at 1280, a laptop, a phone)
… │ 2 jam lalu │ [▤ Ambil] [⋯]             … │ 2 jam lalu │ [⋯]
```

| | |
| --- | --- |
| the line | the SCREEN's width, 1440px (90em) — `useIsWide` in `layouts/shell.ts`, a JS breakpoint as `useIsMobile`, beside it; at exactly 1440 the button shows |
| below | the row's last cell is its ⋯ alone; the ⋯ still holds every move under its full name, the print, Ambil Pesanan |
| ⚠ my readings | the WINDOW's width, not the table's — the sidebar open or closed does not move it. A phone's block is under 1440, so it has only its ⋯ too (the button it had is gone). This list only — Pesanan, Restok Masuk, the transfer lists and Stok Ditemukan still show their row button below 1440; it becomes every list's rule when the owner says so ([context_decision.md](context_decision.md)) |
| ⚠ the tester's specs | Playwright opens at 1280 by default, so any spec pressing `pick-queue-step-<id>` on this list finds no button — `order_warehouse_wants_to_take_the_next_step_from_the_row.spec.ts`, `order_wants_to_tag.spec.ts` (≈ line 824). Reported, not edited |
| built | `shell.ts` (`useIsWide`, one `useMatches` under both hooks), `pages/pick-queue/index.tsx` (`wide && acts.step`; the block's actions the ⋯ alone); stories *RowActions › Desktop below 1440 — only the ⋯* (a 1280 viewport), *Phone — only the ⋯, its sheet* |

```mermaid
flowchart LR
  W{screen at least 1440px} -->|yes| B[the step button, then the dots]
  W -->|no| D[the dots alone]
```

🔄 *(2026-12-29)* It shows at no width — [a-rows-acts-are-all-in-its-menu-by-status](#a-rows-acts-are-all-in-its-menu-by-status).

## the-order-id-is-right-of-the-box

> Owner, in chat (2026-12-04): *"#id ada di kanan checkbox"*.

`☐ | #101 | Dibuat oleh | Toko MP | …` — a column of its own headed *ID*, its left padding dropped so it reads with the box;
a click on it opens the order, as the row. On a phone: `☐ #101 [status] …`, the block's first line. Test id
`pick-queue-id-<id>`; story *Rows › The #id, the shop's logo and name, no tag a dash*.

## the-quantity-column-is-barang

> Owner, in chat (2026-12-04): *"Jumlah -> Barang"*.

The units column (`item_quantity`) is headed *Barang* (EN *Items*); a phone's block reads *Barang 4*. Its own key,
`warehouseOrders.col.items` — `orders.qty` (*Jumlah*) is shared with other screens and stays. Story *Rows › The row names
its shop and counts its units*.

## a-shop-cell-is-its-logo-and-its-name

> Owner, in chat (2026-12-04): *"toko cuma perlu gambar dan nama toko, nama marketplace di tabel tidak perlu"*.

```
before                                   after
[S Shopee] Melati Official               (S) Melati Official        ← the logo; hover names the marketplace
SP-2409-8841 ⧉                           SP-2409-8841 ⧉
```

The marketplace badge (logo + name) gives way to `BrandLogo` alone, its `title` the marketplace's name; a marketplace
with no logo (Lainnya) shows the shop's name only. ⚠ **My reading:** `ShopRefCell` is shared, so the Retur list
(`pages/returns`) reads the same — one cell, one look. The phone's block does the same. The filter chips keep their
labels.

## no-tag-is-a-dash

> Owner, in chat (2026-12-04): *"tag terlalu kosong kalau tidak ada"*.

A row with no tag shows `—` (`order-tags-<id>-none`), the table's one "nothing" mark (`Nothing`, now exported from
`OrderRowCells`) — as an AWB with no resi or a shop not found. ⚠ **My reading:** a dash, not a word or a `+ Tag` — every
other empty cell of the table is a dash, and *Ubah Tag* stays in the ⋯. The phone's block still shows no tag line.
Stories *Tags › Chips on every row*, *TagEdit › add from the row*.

🔄 *(2026-12-29)* A round grey + that opens Ubah Tag — [the-warehouse-list-is-laid-out-as-the-restock-list](#the-warehouse-list-is-laid-out-as-the-restock-list).

## receive-a-return-says-what-a-scan-finds

> Owner, in chat (2026-12-04): *"terima return kasih sedikit keterangan atau ornamen saat belum ada ordernya biar tidak
> terlalu sepi"*.

```
Terima Retur                                                         ✕
Scan resi pada paket, atau ketik nomor pesanan atau resinya …
[ Nomor pesanan atau resi                                   ] [🔍]
                              (((  ▣  )))
         Scan resi paket yang kembali — pesanannya dicari di gudang ini, …
──────────────────────────────────────────────────────────────────────
Yang bisa ditemukan
(✓) Status Retur — Terima Retur: hitung barangnya, lalu taruh di rak
(↶) Sudah dikirim, selesai atau bermasalah — Paksa Retur dulu, lalu Terima Retur
(⊘) Belum keluar gudang, batal atau lost — tidak bisa diterima, alasannya ditampilkan
```

| | |
| --- | --- |
| the ornament | `ScanHint` stage — the icon the other two scan dialogs show ([the-scan-icon-shows-only-before-a-list](#the-scan-icon-shows-only-before-a-list)) — under the field |
| the words | the three things a search can find, in the tones of what follows (success, warning, gray), each with its next step — the dialog's own rule (`FoundOrder`) said before the first scan |
| gone | once something was searched — the results take the place; a new opening starts empty again |
| ⚠ my reading | the scanner is heard WITHOUT the field too (`useScannerEvents`), as in the other two scan dialogs — the pulsing icon says so; a scan in the field stays the field's |
| where | `ReceiveReturnDialog` (features/orders) — the list's header and Inventaris › Retur alike |
| built | i18n `picking.receive.scanHint`, `picking.receive.finds.*`; stories *Receive Return › Before the first scan*, *A scan needs no field* |

🔄 **2026-12-31** — the field is opened by *Input Manual*, and a found parcel is one card with its one act
([terima-retur-answers-with-one-card](returns_decision.md#terima-retur-answers-with-one-card)). The words before the first scan stand.

## the-list-story-is-live

> Owner, in chat (2026-12-04): *"apa selesai dikemas sudah ada statusnya dan berfungsi? kulihat tidak bekerja"*.

The status is there and works end to end — the tab, the pick page's *Tandai Selesai Dikemas*, the backend move
(`processed → packed`, selling 00057). Two things made it look dead:

| where | why | fixed |
| --- | --- | --- |
| the running app | the dev database was 9 migrations behind the code — selling 00057 (`picked` → `packed`) and 00058 among them | `san migrate up-all` on the LOCAL database; the API that was started before the pull needs a restart (`san dev run`) |
| Storybook | *List*'s Default and Mobile answered every move and forgot it, and the pick page behind them was a marker | Default and Mobile mount the real pick, print, detail and accept pages, and keep every move (`LIVE` in `stories/kit.tsx`) |

The part files keep their markers — they check where a click LANDS and that a move was SENT. Story *PickStation › The
whole way to Selesai dikemas* walks it: a resi into the list, *Ambil Pesanan*, KPH-M scanned, ticked, marked, Back — 103
in Selesai dikemas, out of Dikemas.

## find-in-the-pile-is-a-list-of-resi

> Owner, in chat (2026-12-04): *"satu action lagi di ellipsis atas, namanya Cari di Tumpukan — awalnya teks area yang
> tinggi, diisi resi yang dipisah by breakline, ada total line valid atau resi valid, resi tidak valid, cuma yang ada
> isinya saja yang dihitung — shift enter atau cari, lalu munculkan list resinya saja … tanpa request api apapun — di atas
> ada summary total, ditemukan dan belum ditemukan — list sesimpel nama dan status ditemukannya itu"*; then *"kasih
> keterangan pakai scan, pakai alert scan yang ada pulse, lalu ketika scan sesuai, maka status ditemukan, summarynya kasih
> warna yang sesuai"*; then *"input manualnya hilangkan saja"*.

```
the text                                         the list
Resi yang dicari                                 [Total 3]  [Ditemukan 1]  [Belum ditemukan 2]   gray · green · amber
┌───────────────────────────────────────┐        ((▣)) Scan resi setiap paket di tumpukan — …    the pulsing alert
│ JP0962959299                           │        ✓ Ditemukan: JP0962959299
│ SPX-1|2                                │        JP0962959299                 [Ditemukan]
│ resi salah!                            │        SPX-1|2                      [Belum ditemukan]
└───────────────────────────────────────┘        TK-88120388                  [Belum ditemukan]
[Resi valid 2] [Tidak valid 1]
                        [Batal] [🔍 Cari]                              [Ubah Daftar] [Tutup]
```

| | |
| --- | --- |
| the door | a line of the header's ⋯ (after *Terima Retur*), icon `ScanSearch`; a phone's ⋯ the same |
| the text | a tall textarea, one resi per line; a gun scanning into it types each resi and a new line. Under it the counts — *Resi valid n*, *Tidak valid m* — of the lines with something in them; an empty line is not counted |
| valid | the print page's rule — letters, digits, `-` and `|` ([a-label-is-invalid-by-three-simple-checks](#a-label-is-invalid-by-three-simple-checks)), now `features/orders/awb.ts` for both |
| Cari | the button or Shift+Enter (a plain Enter is a new line); off while nothing is valid |
| the list | the valid resi only, in the order written — each its resi and a badge, *Ditemukan* (success) or *Belum ditemukan* (warning); only the rows scroll |
| the summary | Total (plain), Ditemukan (success), Belum ditemukan (warning) — `SummaryCard`'s new `tone` |
| found | a SCAN: the gun, heard from the window with no field (`useScannerEvents`), the pick page's pulsing alert (`ScanHint` line) saying so; a resi on the list → its row Ditemukan, the good sound, *Ditemukan: …*; again → *Sudah ditemukan: …*; not on it → the wrong sound, *Tidak ada di daftar: …* |
| no request | nothing is read from or written to the server — the list matches only what was written |
| ⚠ my readings | a resi written twice is one (*n baris ganda dihitung sekali*); case aside (`jp…` is `JP…`); a not-valid line is counted, then left out of the list; the list and its marks stay while the page is open — closing the dialog keeps them, *Ubah Daftar* goes back to the text and keeps the marks of what is still on it, a reload starts again; for the crew only — a monitor gets no such line (its header keeps no ⋯) |
| test ids | `warehouse-orders-pile`; `pile-search` (`data-phase` text / list), `-text`, `-valid` / `-invalid` (`data-count`), `-repeated`, `-search`, `-cancel`; `-summary`, `-total` / `-found` / `-not-found` (`-value`, `data-tone`), `-scan-hint`, `-answer` (`data-state`), `-list`, `-item-<resi>` (`data-found`), `-status-<resi>`, `-edit`, `-close` |
| built | `pages/pick-queue/components/PileSearchDialog.tsx`, `features/orders/awb.ts` (moved out of `print-receipts/validity.ts`), `SummaryCard` `tone`, i18n `warehouseOrders.pile.*`; stories *Pile Search* (five) |

```mermaid
flowchart LR
  T[a text of resi] -->|Shift+Enter or Cari| L[the list, every row Belum ditemukan]
  L --> S{a scan}
  S -->|on the list| F[its row Ditemukan, the counts move]
  S -->|not on it| W[the wrong sound, nothing marked]
  L -->|Ubah Daftar| T
```

🔄 *(2026-12-29)* Each resi has its courier's logo, read once per resi, and only its buttons close it — [a-scanned-code-is-a-row-with-its-answer](#a-scanned-code-is-a-row-with-its-answer).

## returns-are-handled-by-retur-not-the-order-list

> Owner, in chat (2026-12-05): *"sekarang ke return, return di order warehouse tidak ditangani oleh pesanan tapi oleh
> retur di barang masuk"*.

```
before                                              now
Barang Keluar › Pesanan                             Barang Keluar › Pesanan
  tabs … Sudah diserahkan · Retur · Semua             tabs … Sudah diserahkan · Semua
  ⋯ Ekspor · Terima Retur · Cari di Tumpukan          ⋯ Ekspor · Cari di Tumpukan
  accept: /outbound/warehouse-orders/:id/accept-return
                                                    Barang Masuk › Retur
Barang Masuk › Retur                                  list · Terima Retur
  list · Terima Retur                                 accept: /inbound/returns/:id/accept
```

| | |
| --- | --- |
| the order list | no **Retur** tab, no **Terima Retur** in its header (nor in a phone's ⋯) — an old `?step=return` opens the first tab |
| a return on the list | still listed under **Semua**, its row as before (Cetak Resi) — a lookup, not where a return is worked |
| Retur | its list, its **Terima Retur** (`ReceiveReturnDialog`, unchanged) and its rows' accept — the one place a return is handled |
| the accept page | `/inbound/returns/:orderId/accept` — Retur's path, so the menu lights Barang Masuk › Retur on it; `/outbound/warehouse-orders/:orderId/accept-return` redirects there, its search kept; Back still returns to the screen that opened it |
| the order's own page | keeps its **Terima Retur** (`warehouse-order-accept-return`, `order-accept-return`) — someone already looking at the order; it opens Retur's accept page |
| i18n | `picking.tab.return` removed; `picking.action.receiveReturn` and `warehouseOrders.emptyReturns` stay (Retur reads them) |
| stories | *Receive Return* moved to `Pages/Warehouse/ReturnsPage/Receive Return`, opened from Retur's header; the list's *Tabs* pins no Retur tab and a return under Semua (`NoReturTabAReturnIsFoundUnderSemua`, `AtOldReturnsTab`) |

**What it narrows.** [the-warehouse-list-has-a-returns-tab](#the-warehouse-list-has-a-returns-tab) (the tab is gone),
[receive-a-return-says-what-a-scan-finds](#receive-a-return-says-what-a-scan-finds) (its *where* was "the list's header
and Inventaris › Retur alike" — now Retur only), [scan-label-stays-an-icon-on-a-phone](#scan-label-stays-an-icon-on-a-phone)
(Receive a Return no longer folds behind the list's ⋯), and the accept page's address in
[an-order-and-a-warehouses-product-follow-their-group-too](context_decision.md#an-order-and-a-warehouses-product-follow-their-group-too).
Against the business record: see [the-order-list-received-returns](#the-order-list-received-returns).

```mermaid
flowchart LR
  P["a returned parcel at the door"] --> R["Barang Masuk › Retur"]
  R --> T["Terima Retur — scan, force if needed"]
  R --> L["a waiting row"]
  T --> A["/inbound/returns/:id/accept"]
  L --> A
  O["the order's own page — Terima Retur"] --> A
  Q["Barang Keluar › Pesanan"] -.->|"Semua lists it, nothing more"| X["the order in return"]
  OLD["/outbound/warehouse-orders/:id/accept-return"] -.->|"redirects"| A
```

## the-warehouse-list-is-laid-out-as-the-restock-list

> Owner, 2026-12-29 — as understood: this list gets the look the restock, transfer and custom shipment lists already have,
> and its tabs carry no numbers any more.

```
Pesanan                                                  [Pindai untuk Kemas] [Pindai untuk Diserahkan] [⋯]
[Perlu diproses 7] [Perlu konfirmasi 4] [Dikemas 2] [Selesai dikemas 1]
ⓘ Filter tim mempengaruhi statistik.
[⌕ search ……………………………] [team] [date] [Filter] [Reset]
Perlu konfirmasi · Dikemas · Selesai dikemas · Sudah diserahkan · Dibatalkan · Semua        ← no counts
☐ #110  Toko Kenanga  [S] Kenanga Official  [JNE]            1 pcs  [Perlu konfirmasi]  ⊕  27 Des 14:55   27 Des 13:35    ⋯
        [KNG]         SP-2410-1002 ⧉        AJ0954283990 ⧉          [Cetak ulang resi]     oleh Ani       [⏱ Telat 10 jam]
```

| | |
| --- | --- |
| the cards | what has not left yet: the sum first, tall at the left on a phone, then the three steps — only their figures are coloured ([a-list-counts-the-statuses-still-open](context_decision.md#a-list-counts-the-statuses-still-open)). They follow the Team filter alone, and the line under them says so |
| the columns | the tick · #id · Penjual, its code under it ([a-lists-team-is-its-name-over-its-code](context_decision.md#a-lists-team-is-its-name-over-its-code)) · Toko MP over its order id · Resi under its courier · Barang · Status, *Cetak ulang resi* under it · Tag · Dibuat, who typed it under · Tanggal MP, the deadline under · Aksi |
| a late one | its whole row is pale red |
| the search | marks what it matched ([a-search-marks-what-it-found](context_decision.md#a-search-marks-what-it-found)); a buyer's name or phone, which no column holds, shows under the id |
| no tag | a round grey + ([a-tag-cell-offers-a-plus-and-opens-its-editor](context_decision.md#a-tag-cell-offers-a-plus-and-opens-its-editor)), no longer a dash |
| a phone | a card per order, the same facts, no ⋯. A tap picks it for the bar at the foot, a hold opens it ([a-phones-selectable-card-is-tapped-to-pick-and-held-to-open](context_decision.md#a-phones-selectable-card-is-tapped-to-pick-and-held-to-open)) |
| the word | the courier's number reads *Resi*, not *AWB*, on every Indonesian screen of the warehouse's orders; English keeps *AWB* |
| built | `pages/pick-queue/index.tsx`, `components/OrderRow.tsx` |

**What it replaces.** The counts of [a-tabs-count-is-in-the-main-tone](#a-tabs-count-is-in-the-main-tone), the columns of
[the-warehouse-row-is-the-old-systems-columns](#the-warehouse-row-is-the-old-systems-columns), and
[no-tag-is-a-dash](#no-tag-is-a-dash).

```mermaid
flowchart LR
  T["the Team filter"] --> C["the four cards"]
  T --> R["the rows"]
  F["search, dates, Filter, a tab"] --> R
  F -.->|"change nothing on"| C
```

🔄 *(2026-12-30)* Five cards: *Perlu diproses* and one per step before the handover — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed).

## a-click-on-a-row-ticks-it-and-its-id-opens-it

> Owner, 2026-12-29 — as understood: a click on a row ticks it; its #id and *Lihat Detail* open the order; the Status cell
> opens its popup wherever it is clicked, as the Tag cell does. The row last acted on keeps a blue outline until a click
> outside it.

```mermaid
flowchart LR
  R["a click on a row"] --> W{"where"}
  W -->|"its #id"| P["the order's page"]
  W -->|"Status"| S["Ubah status"]
  W -->|"Tag"| T["Ubah Tag"]
  W -->|"its ⋯"| M["its menu, the row outlined in blue"]
  W -->|"anywhere else"| C["ticked, or let go"]
```

| | |
| --- | --- |
| why a tick | on this list several orders are worked at once far more often than one is read |
| a cell with a popup | a step darker than its row under the pointer, so it says the click does something else |
| selecting text | off while anything is ticked, so a run of clicks does not paint the table |
| the active line | the row whose ⋯ was opened last, in a rounded blue outline. It stays when the menu or its dialog closes, so the eye finds the row again, and goes with a click outside the row |
| two tabs without ticks | a click there does nothing ([dibatalkan-is-a-tab-to-look-at](#dibatalkan-is-a-tab-to-look-at)) |
| this list's exception | elsewhere a click on a row opens its record ([a-row-that-opens-its-record-lights-up](context_decision.md#a-row-that-opens-its-record-lights-up)). Here the row lights up because the click ticks it |
| built | `useActiveRow.ts`, `ACTIVE_ROW` in `OrderRow.tsx`, `RowStatusPopup.tsx` |

**What it replaces.** The row that opened the order's page, in
[the-pick-page-takes-any-number-of-orders](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders).

## a-press-of-shift-ticks-a-range

> Owner, 2026-12-29 — as understood: a range of rows is ticked by pressing Shift on a row and pulling to another. Shift is
> not held, because a browser does not scroll a page while it is. Only the range stays ticked.

```
     ☐ #108
   ╭ ☑ #107 ╮   Shift pressed here
   │ ☑ #106 │   the pointer passes, the page scrolls freely
   ╰ ☑ #105 ╯   a click, or Shift again, ends it
     ☐ #104     was ticked before — not any more
```

| | |
| --- | --- |
| starts | Shift pressed with the pointer on a row; that row is ticked at once |
| grows, shrinks | with the pointer, up or down, and with a scroll under it |
| ends | a click, a second press, or any key that does not scroll. Held and pulled all the same, it ends when Shift is let go |
| Shift + click | the range at once, from the topmost ticked row to the row clicked |
| what stays | the range alone: ticks from before are gone. The rose outline round it goes, the ticks stay |
| not a range | Shift while typing a capital, a shortcut, a scanner's burst |
| said where | the bulk card's own line, *Shift* drawn as a key |
| built | `useShiftRange.ts`, `rangeRow` in `OrderRow.tsx` |

```mermaid
stateDiagram-v2
  [*] --> Free
  Free --> Range: Shift pressed on a row
  Range --> Range: the pointer reaches another row
  Range --> Free: a click, Shift again, another key
```

## ubah-status-is-boxes-with-their-counts

> Owner, 2026-12-29 — as understood: the status popup is boxes, two a row, its title the act and the order's number. The
> bulk card's *Ubah Status* opens the same popup for the ticked orders, each status a pill with how many it is about, so
> the card needs no *Ambil Pesanan* of its own.

```
Ubah status #110          dari [Dikemas]        Status 3 order    dari ([Perlu konfirmasi] ①) ([Dikemas] ②)
┌ [Selesai dikemas] ┐ ┌ [Selesai dikemas]     ┐    ┌ ([Selesai dikemas] ②) ┐ ┌ ([Selesai dikemas] ②)   ┐
│ ▤ Ambil & Kemas   │ │ ⚡ Paksa Selesai Dik… │    │ ▤ Ambil & Kemas       │ │ ⚡ Paksa Selesai Dikemas │
└───────────────────┘ └───────────────────────┘    └───────────────────────┘ └─────────────────────────┘
┌ [Perlu konfirmasi]┐ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    ┌ ([Dikemas] ①)         ┐ ┌ ([Perlu konfirmasi] ②)  ┐
│ ↶ Mundur ke …     │                              │ → Maju ke Dikemas     │ │ ↶ Mundur ke …           │
└───────────────────┘ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    └───────────────────────┘ └─────────────────────────┘
```

| | |
| --- | --- |
| a box | the status it leads to, and the act under it. An odd last one has an empty dashed box beside it |
| the words | *Maju ke …* and *Mundur ke …*; *Ambil & Kemas* was *Kemas dengan scan*, and opens the pick at once ([ambil-pesanan-is-a-dialog-and-its-page-stays](warehouse_order_pick_decision.md#ambil-pesanan-is-a-dialog-and-its-page-stays)) |
| the bulk card | *Ubah Status* and *Cetak Resi* only. Nothing to do for the ticked ones: *Tidak ada aksi untuk order yang dipilih* |
| Cetak Resi | counts and prints the ones that can still print; one handed over or cancelled is left out |
| a pill | in its status's own colour; the number is a rose circle in it |
| going back | from the popup, the ⋯ and the bulk card alike: one dialog, *Kembalikan ke Perlu Konfirmasi* — the order's card, from → to, the warning, a required reason. No longer a note inside the popup |
| a phone | the popup is a drawer from the bar at the foot, the dialog a drawer too |
| built | `MoveBox.tsx`, `RowStatusPopup.tsx`, `BulkStatusPopup.tsx`, `StepBackDialog.tsx` |

**What it narrows.** [a-bulk-action-counts-the-orders-it-takes](#a-bulk-action-counts-the-orders-it-takes) keeps its rule,
an act runs on the ones it takes and says how many, but its menu is this popup and its *Ambil Pesanan* button a box of it.

```mermaid
flowchart LR
  B["Ubah Status, or a Status cell"] --> X["the boxes"]
  X -->|"Ambil & Kemas"| P["the pick, over the list"]
  X -->|"Paksa Selesai Dikemas"| F["one confirm"]
  X -->|"Maju ke …"| C["its confirm"]
  X -->|"Mundur ke …"| K["the dialog asking why"]
```

🔄 *(2026-12-30)* The acts per status are the ones of [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed), *Validasi* among one order's; the bulk popup neither counts nor names an order with no act, and its dialogs are a table — [a-bulk-dialog-lists-its-orders-with-a-box-each](#a-bulk-dialog-lists-its-orders-with-a-box-each).

🔄 *(2026-12-30)* The popup has one pick, *Daftar Ambil*, on one order and in bulk alike — [pick-is-one-act](#pick-is-one-act).

## a-rows-acts-are-all-in-its-menu-by-status

> Owner, 2026-12-29 — as understood: the button beside the ⋯ goes into the ⋯, and the menu holds only what the order's
> status has.

| status | what does not change it | what does |
| --- | --- | --- |
| Perlu konfirmasi | Lihat Detail · Cetak Resi · Ubah Tag | Maju ke Dikemas |
| Dikemas | Lihat Detail · Cetak Resi · Ubah Tag | Ambil & Kemas · Paksa Selesai Dikemas · Mundur ke Perlu konfirmasi |
| Selesai dikemas | Lihat Detail · Cetak Resi · Ubah Tag | Maju ke Sudah diserahkan · Mundur ke Perlu konfirmasi |
| Sudah diserahkan | Lihat Detail · Cari Paket · Ubah Tag | — |
| any other | Lihat Detail · Ubah Tag | — |

| | |
| --- | --- |
| the two groups | a line between them; the way back last and red, in its own group |
| no label file | *Tidak Ada File Resi*, off |
| Cari Paket | only once handed over: before that the parcel is on the packing table, not in a pile |
| a monitor | the first group, without Ubah Tag; at Dikemas also *Ambil Pesanan*, to read it |
| this list's exception | the general rule keeps a row's next step as a button ([a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click)). Here the steps are worked in bulk and by scan, so a button per row only took width |
| built | `RowActions.tsx`; `RowMenu`'s items gained `startsGroup` (a line over the item) and `keepsGroup` (a risky one stays in its group) |

**What it replaces.** [the-rows-button-is-its-steps-main-action](#the-rows-button-is-its-steps-main-action) and
[a-rows-button-shows-only-from-1440](#a-rows-button-shows-only-from-1440): no width has the button.

```mermaid
flowchart LR
  M["a row's ⋯"] --> A["read, print or find, tag"]
  M --> S{"its status has a move"}
  S -->|"yes"| B["a line, then Ubah status's acts"]
  S -->|"no"| N["nothing more"]
```

🔄 *(2026-12-30)* What each status has is in [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed), *Validasi* added — [validasi-scans-one-orders-products](#validasi-scans-one-orders-products).

🔄 *(2026-12-30)* *Ambil* and *Ambil & Kemas* are one line, *Daftar Ambil*, a monitor's too — [pick-is-one-act](#pick-is-one-act).

🔄 *(2026-12-31, owner A in revamp_dev's Telegram chat)* **Cari Paket stays at Sudah diserahkan only; the three acceptance givens follow it.** #574's tester found inventory/order.md givens 91, 93 and 94 (hfrada 2026-11-17, find a parcel at *picked* — the old word for Selesai dikemas) against this row: no door opens Cari Paket for a packed order. Asked A (recommended) keep this decision and reword the three givens to *status: shipping* · B Cari Paket at Selesai dikemas too, built — he answered A. The givens now read *status: shipping*; the tester drops their test.fail marks (report e2e_report/tester/20261231-0653-574-merge-hfrada-61b116a7.md).

## dibatalkan-is-a-tab-to-look-at

> Owner, 2026-12-29 — as understood: cancelled orders get a tab of their own, before *Semua*. On it, and on *Sudah
> diserahkan*, nothing is done to several orders at once.

```mermaid
flowchart LR
  A["Perlu konfirmasi, Dikemas, Selesai dikemas, Semua"] --> W["the bulk card, ticks, a row's click ticks"]
  B["Sudah diserahkan, Dibatalkan"] --> L["the list alone: no bulk card, no ticks, a row does not light up"]
```

| | |
| --- | --- |
| to open an order there | its #id or the ⋯; on a phone a tap on the card, since there is nothing to pick |
| its cells | the Tag cell still opens Ubah Tag; the Status badge opens nothing, no move is left |
| the address | `?step=cancelled` |
| built | `tabs.ts`, `ticks` in `index.tsx` |

**What it narrows.** [the-warehouse-tabs-are-the-processed-steps](#the-warehouse-tabs-are-the-processed-steps): one tab more.

## a-scanned-code-is-a-row-with-its-answer

> Owner, 2026-12-29 — as understood: the two scan dialogs are a big table of everything scanned, each row saying whether it
> is taken, with a small summary and tabs over it. Typing is behind a button and takes many at once. They close only by
> their own buttons, and closing empties the list.

```
Pindai untuk Diserahkan                                                                                  ✕
[Total 5] [Valid 3] [Tidak valid 1] [Tidak ditemukan 1]
✓ Valid jika status pesanannya [Selesai dikemas]
(Semua) (●Valid) (Tidak valid) (Tidak ditemukan)      [JNE] 2  [SPX] 1                    [⌨ Input Manual]
#110   [JNE]             SP-2410-1002 ⧉   [Selesai dikemas]   [Valid]            ↻
       AJ0954283990 ⧉
                                                                       [⭳ Ekspor]  [🚚 Serahkan 3 Paket]
```

| | |
| --- | --- |
| every code is a row | scanned or typed, newest on top. None is turned away; the row says why it is not taken |
| Valid | *Pindai untuk Kemas*: one live order at Dikemas. *Pindai untuk Diserahkan*: one at Selesai dikemas with no label waiting for a reprint |
| Tidak valid | another status, several orders on one label, a cancelled one, a label to reprint |
| the tab it opens on | set by the first scan or the first typed batch: Valid when that holds a valid one, else Semua. After that only a person moves it |
| the couriers | those of the chosen tab, a badge and its count |
| ↻ | asks for the order again, its icon turning once |
| Input Manual | its own dialog, one resi or order ID per line, Shift + Enter adds them; a phone's is a sheet |
| the size | small while it only listens, under its big pulsing icon; nearly the whole screen once it lists something |
| closing | ✕ or its button, never Esc or a click outside |
| the foot | *Pindai untuk Kemas*: Batal and *Ambil Pesanan n*, which opens the pick of the valid ones, with ✕ on a row to take it off. *Pindai untuk Diserahkan*: Ekspor and *Serahkan n Paket*, whose rows stay at their new status |
| Cari di Tumpukan | the same height at most, the same closing. Each resi has its courier's logo before it, asked once per resi, a plain icon until known; the scans still ask nothing |
| no interim mark | *(2026-12-30)* the lookups that go one by one (Input Manual's lines, the couriers' logos in Cari di Tumpukan) carry no ⚠: the owner does not want one here, a parcel in the pile being found by the scanner alone. An exception to [an-interim-read-is-marked](context_decision.md#an-interim-read-is-marked) for these dialogs only |
| built | `scanRows.tsx` (shared), `PickStation.tsx`, `HandoverScanDialog.tsx`, `ManualLabelsDialog.tsx`, `PileSearchDialog.tsx` |

**What it replaces.** The field on top of both dialogs in
[both-scans-listen-with-a-pulse-under-the-manual-field](#both-scans-listen-with-a-pulse-under-the-manual-field), and the
station that listed only what it could take in
[the-pick-scan-lists-orders-for-the-pick-page](#the-pick-scan-lists-orders-for-the-pick-page).

```mermaid
flowchart LR
  S["a scan"] --> R["a row, asked at once"]
  I["Input Manual, many lines"] --> R
  R --> V{"one live order at the right status"}
  V -->|"yes"| A["Valid — the button takes it"]
  V -->|"found, but not that"| B["Tidak valid"]
  V -->|"not this warehouse's"| C["Tidak ditemukan"]
```

🔄 *(2026-12-30)* Three dialogs share it: *Pindai untuk Kemas* is new, and moves its valid rows itself with *Kemas n Paket* — [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed).

🔄 *(2026-12-30)* **On a phone** — as understood: a drawer that lists what is scanned takes the whole screen, and the table
is a list there.

```
┌────────────────────────────────────────────┐
│ [▦] AJ0876206209              [Pengambilan] │
│                                   [Valid] ⟳ │
│ [▦] SPX0893556827         [Selesai dikemas] │
│                             [Tidak valid] ⟳ │
├ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┤
│               ⌨ Input Manual                │
└ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
```

| | |
| --- | --- |
| a line | the courier's picture and the resi; at its right the status, under it the answer, and the reload |
| Input Manual | after the last line, the whole width, dashed; it scrolls with the list |
| taking one off the list | a desktop's ✕ only. A phone has none for now |
| full screen | *Pindai untuk Ambil*, *Kemas*, *Diserahkan*, the pick, and *Cari di Tumpukan* once it lists (`useSheetFrame({ full: true })`) |

## the-handover-list-exports-as-a-csv

> Owner, 2026-12-29 — as understood: *Pindai untuk Diserahkan* has *Ekspor* where *Tutup* was, a CSV made without a new
> package.

| | |
| --- | --- |
| what it holds | every scanned row, whatever tab is open, a line per order: Resi · Order ID · Kode produk · Nama produk · Jenis produk · Total stok · Status order · Status scan |
| a code that is no order | its resi and its scan status alone |
| the name | `serah-kurir-<date>-<hhmm>.csv`, the time in Jakarta |
| safe in a spreadsheet | a long resi keeps every digit and a leading 0; a text that starts as a formula is not run |
| closing | the ✕ alone, on this dialog |
| not the list's Ekspor | that one stays the .xlsx the server writes ([one-export-is-the-list-as-a-file](#one-export-is-the-list-as-a-file)) |
| built | `handoverExport.ts`, `lib/csvFile.ts` |

```mermaid
flowchart LR
  E["Ekspor"] --> P["the products of the rows' orders are read"]
  P --> F["the browser writes the .csv"]
```

## each-scan-answers-with-its-own-sound

> Owner, 2026-12-29 — as understood: the scans use the warehouse's own sound files, each on the answer the crew already
> knows it for, in place of the two tones the browser made.

| sound | when |
| --- | --- |
| `correct` | the scan did what was asked: a valid order, an item counted, the parcel found, a whole batch handed over |
| `fulfilled` | already there: the same label again, a product already full |
| `wrong` | not found, or not this one; a cancelled order at the handover; any order *Pindai untuk Kemas* does not take |
| `check-error` | found, but to be looked at: several orders on one label, a reprint waiting, a batch not handed over whole |
| `belum-selesai-packing` | at the handover, an order still at Perlu konfirmasi or Dikemas |
| `on-the-way` | at the handover, one the courier already has |
| `order-return` | at the handover, one coming back |

A typed batch plays each sound it earned once, one after the other. Where there is no audio there is no sound, never an
error. Built in `lib/beep.ts` and `assets/sounds/`; the stock transfer's scan answers with the same three first ones.

```mermaid
flowchart LR
  S["a label at the handover"] --> Q{"its order"}
  Q -->|"Selesai dikemas"| A["correct"]
  Q -->|"not packed yet"| B["belum-selesai-packing"]
  Q -->|"already gone"| C["on-the-way"]
  Q -->|"a return"| D["order-return"]
  Q -->|"several, or a reprint"| E["check-error"]
  Q -->|"none, or cancelled"| F["wrong"]
```

🔄 *(2026-12-30)* Validasi and a resi scanned on the list answer with the same files — [validasi-scans-one-orders-products](#validasi-scans-one-orders-products).

## find-parcel-listens-to-the-scanner-alone

> Owner, 2026-12-29 — as understood: *Cari Paket* only hears the scanner. It says in one place whether it is looking, the
> parcel is wrong, or it is found, and shows what to look for on the label.

```
     looking                  not this one                 found
    ((( ▣ )))                  ((( ▣ )))                   ( ✓ )
 Mencari paket ini          Bukan paket ini             Paket ketemu
      blue               red, still listening              green

┌ [JNE]  AJ0954283990 ⧉        ┐      the two things a label shows, each as wide as the dialog
│        JNE                   │
└──────────────────────────────┘
┌ [ S ]  SP-2410-1002 ⧉        ┐
│        Kenanga Official      │
└──────────────────────────────┘
```

| | |
| --- | --- |
| a scan | compared on screen with the order's resi, its marketplace order id and our id; nothing is asked. The last scan decides |
| without a scanner | a number pasted with the dialog open counts as one scan, to try it |
| the scanned text | shown under the answer, its line reserved so nothing moves |
| opened from | a row's ⋯ at Sudah diserahkan, and the order's own page — a phone's way in ([a-handed-over-order-offers-cari-paket](warehouse_order_detail_decision.md#a-handed-over-order-offers-cari-paket)) |
| built | `features/picking/FindParcelDialog.tsx`; the pulsing mark is `ScanMark` in `ScanHint.tsx`, the logos `BrandLogo` at `lg` |

**What it replaces.** The typed field of *find parcel* in [scanning-is-the-crews-hands](#scanning-is-the-crews-hands).

```mermaid
stateDiagram-v2
  [*] --> Looking
  Looking --> Wrong: another parcel's label
  Looking --> Found: this parcel's label
  Wrong --> Found: this parcel's label
  Found --> Wrong: another parcel's label
```

## picked-stands-between-confirmed-and-packed

> Owner, 2026-12-30 — as understood: an order whose goods are off the racks but not packed yet gets a status of its own,
> on the server too, between the confirm and *Selesai dikemas*. The confirm's step reads **Pengambilan**, the new one
> **Pengemasan**. Work may also run ahead of the steps: an order not confirmed yet can go straight on, as far as packed, and
> whoever does that is the one who confirmed it.

```mermaid
flowchart LR
  P["Perlu konfirmasi — pending"] -->|"confirm"| A["Pengambilan — processed"]
  A -->|"Ambil"| K["Pengemasan — picked"]
  K -->|"Kemas"| S["Selesai dikemas — packed"]
  S -->|"handover"| H["Sudah diserahkan — shipping"]
  A -->|"Ambil & Kemas, Validasi, Paksa"| S
  P -.->|"confirmed on the way"| K
  P -.->|"confirmed on the way"| S
  A & K & S -->|"back, with a reason"| P
```

| status | step (id) | step (en) | was |
| --- | --- | --- | --- |
| `pending` | Perlu konfirmasi | To confirm | unchanged |
| `processed` | **Pengambilan** | **Picking** | Dikemas / Packing |
| `picked`, new | **Pengemasan** | **Packing** | — |
| `packed` | Selesai dikemas | Packed | unchanged |
| `shipping` | Sudah diserahkan | Handed over | unchanged |

**What each status can do** — one table, `steps.ts`, read by the ⋯, the Status cell's popup and the bulk *Ubah Status*:

| status | its acts, the normal next one first |
| --- | --- |
| Perlu konfirmasi | Maju ke Pengambilan · Ambil · Ambil & Kemas · Paksa Selesai Dikemas |
| Pengambilan | Ambil · Ambil & Kemas · Validasi · Paksa Selesai Dikemas · Mundur ke Perlu konfirmasi |
| Pengemasan | Maju ke Selesai dikemas · Validasi · Ambil & Kemas · Mundur ke Perlu konfirmasi |
| Selesai dikemas | Maju ke Sudah diserahkan · Mundur ke Perlu konfirmasi |

| | |
| --- | --- |
| Ambil, Ambil & Kemas | the same pick over the list; its orders are marked *Sudah Diambil* or *Selesai Dikemas*, the act's own button first and solid. One already Pengemasan is only packed |
| goods not taken yet | never move forward by a plain move: by the pick, Validasi or Paksa. From Pengemasan on they were scanned already, so packing is a plain move |
| past the confirm | the server writes the confirm on the history first, by the same person, in the same save. Who confirmed an order is who is in charge of it, so that name is never missing |
| two people, one order | a move says the status its screen read the order at (`seen_statuses`). An order somebody moved since is refused, and the screen says where it is now; the rest of the batch goes through |
| the three scans | **Pindai untuk Ambil** gathers orders for one pick (valid: any still to pick) · **Pindai untuk Kemas** marks the packed parcels by their label alone (valid: Pengemasan) · **Pindai untuk Diserahkan** as before |
| the header | a desktop keeps *Kemas* and *Diserahkan* as buttons, *Ambil* is the ⋯'s first line; a phone pins *Ambil*, the scan made at the racks |
| the cards | one per step, *Perlu diproses* summing the four |
| Cetak Resi | its *Ubah Status* moves to Pengambilan |
| the seller | reads the same steps on the order's page and list, *Diproses* for `processed` as before; the journey has seven steps, and on a phone their names take turns on two rows |
| the server | `ORDER_STATUS_PICKED = 13`, a new number and never the old 5; migration `00066` moves no stored order; [the flow](../../services/selling_service/rpc.md) |
| not counted yet | how many orders reached Pengemasan per day has no metric. The history keeps each move, so it can be counted later |
| release | the server before the screens: an older server refuses the new status |
| built | `steps.ts`, `tabs.ts`, `PickStation.tsx`, `PackScanDialog.tsx` over `ScanMoveDialog.tsx` (shared with the handover), `features/picking/pickable.ts`, `features/orders/seenStatus.ts` |

**What it replaces.** The words of [the-steps-read-dikemas-then-selesai-dikemas](#the-steps-read-dikemas-then-selesai-dikemas)
for `processed`; *Pindai untuk Kemas* as the name of the scan that gathers orders for a pick
([the-pick-scan-lists-orders-for-the-pick-page](#the-pick-scan-lists-orders-for-the-pick-page)), which is *Pindai untuk Ambil*
now.

⚠ **Beside the business records**, which are the owner's to word: the status diagram
([the-status-move-is-the-only-journey](../../business/order/context_decision.md#the-status-move-is-the-only-journey)) has
eleven statuses and no way past the confirm;
[the-picked-status-is-renamed-packed-inside-too](../../business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too)
gave the name `picked` up, and it is back with another meaning; and
[a-warehouse-may-force-an-order-to-picked-without-scanning](../../business/inventory/order_decision.md#a-warehouse-may-force-an-order-to-picked-without-scanning)
forces a confirmed order only, where one not confirmed may be forced too now.

🔄 *(2026-12-30)* *Ambil* and *Ambil & Kemas* are one act, *Daftar Ambil*: the acts per status are the table of
[pick-is-one-act](#pick-is-one-act).

🔄 *(2026-12-31)* **The server part is this branch's now** — owner, revamp_dev Telegram, *"A"* (as recommended) to *the Pengemasan status's server part?*: after #574 a builder card brings frada's a114e8ed server part here, adapted to our rules, so the status works and the generated code matches again; the two filters ([the-warehouse-lists-date-has-a-type-per-status](#the-warehouse-lists-date-has-a-type-per-status), [the-warehouse-list-filters-by-ship-by-deadline](#the-warehouse-list-filters-by-ship-by-deadline)) follow as a card of their own. (B: leave them marked not ready and wait for hfrada · C: write it here from scratch.)

✅ **Built 2026-12-31** (backlog #575). frada's a114e8ed `proto/`, `backend/` and the rows of [rpc.md](../../services/selling_service/rpc.md) and [database-schema.md](../../database-schema.md) taken whole: `ORDER_STATUS_PICKED = 13`; `OrderStatusChange` moves processed → picked → packed, confirms on the way a pending order sent to picked or packed (the confirm's own row and event first, by the same person), refuses an order whose status is no longer its `seen_statuses` entry while the rest of the batch goes through, and forces a pending or processed order into packed; selling `00066_order_status_picked` moves no stored order and recreates `orders_reprint_label_idx` with `picked` (its Down puts picked back to processed). Nothing needed adapting: the move's refusals stay per-order words (`refused_reason`), it raises no new error, and its tests open the database through `san_testdb` (TimeZone=Asia/Jakarta). `buf generate` reproduces `frontend/src/gen` byte for byte as hfrada's 61b116a7 drew it. The screen's `picked` mark (`pages/pick-queue/pending.ts`) and its words are gone.

## validasi-scans-one-orders-products

> Owner, 2026-12-30 — as understood: Pengambilan and Pengemasan get one more act, for one order at a time: its products are
> scanned until each count is right, and the order is then *Selesai dikemas* by itself. A resi scanned on the list opens it.

```
Validasi #103                                                          ✕
ⓘ Setelah semua produk tervalidasi, status … dari [Pengambilan] menjadi [Selesai dikemas].
┌ [🛒] SPX0893556827 ⧉                                  [Pengambilan] ┐
Proses validasi                                    2 / 3 item [Sebagian]
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░
Produk
((▣)) Scan QR code pada setiap produk sampai jumlahnya sesuai.
┌ [img] Kaos Polos Hitam — M        [Diminta 2][Dipindai 1] [Sebagian] ┐
```

| | |
| --- | --- |
| opened from | the Status cell's popup, the ⋯, and a resi scanned on the page with nothing open over it. Never the bulk *Ubah Status* |
| counted by | the scanner alone: no − +, no *Penuhi* |
| the move | sent once, as the last product is counted. Refused, the reason stands where the scan's hint was, with *Coba Lagi*; the count stays |
| closing | its ✕ only. What was counted lives in the dialog |
| a resi on the page | one live order at Pengambilan or Pengemasan opens; any other status, several orders or none is a sound and the reason, and nothing opens. What is open over the list keeps the scanner to itself; a team that only reads has no page scan |
| not there | a scan of the resi inside the dialog only answers *already there*; the order's own page has no Validasi |
| built | `ValidateDialog.tsx`, `usePageScan.ts`; the progress and the product cards are the pick's (`features/picking`) |

```mermaid
flowchart LR
  S["a resi scanned on the list"] --> Q{"one order, Pengambilan or Pengemasan"}
  Q -->|"yes"| V["Validasi"]
  Q -->|"no"| N["its sound, and why"]
  R["the ⋯ or the Status cell"] --> V
  V -->|"every product counted"| D["Selesai dikemas, by itself"]
  V -->|"refused"| T["the reason, Coba Lagi"]
  T --> D
```

**What it adds to.** [the-item-scans-live-on-the-page](../../business/inventory/order_decision.md#the-item-scans-live-on-the-page):
the pick is no longer the only place an order's products are scanned.

## a-bulk-dialog-lists-its-orders-with-a-box-each

> Owner, 2026-12-30 — as understood: a dialog that only changes the status of several orders is a table of them, each with a
> box, all ticked. The statuses and their counts are pills over it, how many are taken stands on one line with the status
> they get, a warning is alone at the top, and nothing follows the table but the reason a move back needs. Orders with
> nothing left to do are not spoken of in the popup.

```
Maju ke Sudah diserahkan                                                     ✕
⚠ 2 order lain yang dicentang tidak ikut — statusnya bukan Selesai dikemas.
[Selesai dikemas ③]
[2 dipilih] dari 3 order                 Status diubah menjadi [Sudah diserahkan]
┌ ☑  Pengiriman  Resi              Order ID          Status            ┐
│ ☑  [JNE]       JP0962959299 ⧉    SP-2410-1002 ⧉    [Selesai dikemas] │
│ ☐  [SPX]       SPX0893556827 ⧉   SP-2409-8852 ⧉    [Selesai dikemas] │
└──────────────────────────────────────────────────────────────────────┘
                                         [Batal] [Maju ke Sudah diserahkan]
```

| | |
| --- | --- |
| the three | *Maju ke …*, *Paksa Selesai Dikemas* and *Kembalikan ke Perlu Konfirmasi*, one component |
| a box | an order that should wait is unticked there; a click anywhere on its row does it too, the head's box takes them all or none. Only the ticked ones move; none ticked, the button is off |
| the pills | the statuses the listed orders are at now, whatever is ticked |
| top to bottom | the warning · the pills · the count and the new status · the table. The move back's reason comes last, and is still required |
| the width | 46rem: the table's columns and no more. A phone's is a drawer with a block per order |
| one order alone | keeps the small dialog, its identity card and *Status berubah* |
| the popup's figures | *Status n order* and its pills leave out an order with no act, one handed over or cancelled |
| the ids | `<dialog>-from-<status>`, `-count`, `-to`, `-take-all`, `-take-<id>`; `pick-queue-move-confirm-count` reads *2 selected of 2 orders* and `-status` is one order's only, which the tester's bulk specs read |
| built | `MoveTable.tsx`, in `MoveConfirm.tsx`, `ForceConfirm.tsx` and `StepBackDialog.tsx`; `ConfirmDialog` and `DialogSheet` take a `maxW` |

**What it replaces.** The sentence, the narrow list and the left-out line under it in
[a-move-confirms-first-and-a-bulk-one-lists-its-orders](#a-move-confirms-first-and-a-bulk-one-lists-its-orders).

```mermaid
flowchart LR
  B["Ubah Status over the ticked orders"] --> D["the table, every box ticked"]
  D -->|"a box unticked"| D
  D -->|"yes"| M["one move, the ticked ones"]
  D -->|"Batal"| N["nothing moves, the list keeps its ticks"]
```

🔄 *(2026-12-30)* **On a phone** — as understood: a drawer that says in one line how many orders become what, and a list
with only what tells them apart.

```
☑ [4 dipilih] dari 5 order menjadi [Selesai dikemas]
┌ ☑ [▦] JP0962959299 ⧉              [Pengambilan] ┐
│ ☐ [▦] SPX0893556827 ⧉        [Perlu konfirmasi] │
└──────────────────────────────────────────────────┘
[ Batal ]                        [ Selesai Dikemas ]
```

| | |
| --- | --- |
| the line over the list | the box that takes all, the count, *menjadi* and the new status. *Status diubah menjadi* and the pills of the present statuses are a desktop's |
| an order | its box in the middle of the line, the courier's picture, the resi to copy, its status |
| the button | the status alone, with no *Maju ke* or *Mundur ke*, as the popup's boxes on a phone |

## pick-is-one-act

> Owner, 2026-12-30 — as understood: *Ambil* and *Ambil & Kemas* open the same thing, so they are one act, named after what
> opens: *Daftar Ambil*.

**Why.** The two differed only in which button at the pick's foot came first. Whether an order is packed at the rack or
carried to the table is known when its last product is scanned, not before the pick is opened, so the question is asked there
and nowhere else.

```
the ⋯ · Ubah status · the bulk boxes              the pick's foot, once every line is right
  ▤ Daftar Ambil                          →        [ Sudah Diambil ①  ]   → Pengemasan
                                                   ( Selesai Dikemas ① )   → Selesai dikemas
```

| status | its acts, the normal next one first |
| --- | --- |
| Perlu konfirmasi | Maju ke Pengambilan · **Daftar Ambil** · Paksa Selesai Dikemas |
| Pengambilan | **Daftar Ambil** · Validasi · Paksa Selesai Dikemas · Mundur ke Perlu konfirmasi |
| Pengemasan | Maju ke Selesai dikemas · Validasi · **Daftar Ambil** · Mundur ke Perlu konfirmasi |
| Selesai dikemas | Maju ke Sudah diserahkan · Mundur ke Perlu konfirmasi |

| | |
| --- | --- |
| the words | *Daftar Ambil*, en *Pick List* (`warehouseOrders.pickStation.statusPopup.pick`), on the ⋯, the Status popup, the bulk *Ubah Status*, the order's page and a monitor's line; *Pindai untuk Ambil*'s button counts them, *Daftar Ambil n* |
| the pick's foot | *Sudah Diambil* first and solid, *Selesai Dikemas* under it. When every order there is Pengemasan already, *Selesai Dikemas* alone |
| the box's status | what the act leads to at least: Pengemasan, or Selesai dikemas for orders already Pengemasan (`stepOfAct`) |
| test ids | kept: `pick-queue-open-<id>`, `pick-queue-status-pick-<id>`, `pick-queue-bulk-pick`, `warehouse-order-open-pick`. The *Ambil & Kemas* ones (`…-pick-pack…`) are gone |
| built | `features/picking/steps.ts`, `OrderPick.tsx`, `PickSourceList.tsx` |

⚠ **On this branch the screens have the status `picked` and the server does not** (`pages/pick-queue/pending.ts`, `picked`):
*Sudah Diambil* is refused, and so are *Selesai Dikemas* and *Paksa* straight from Perlu konfirmasi. The screen's strip says
so.

**What it replaces.** The two acts of
[picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed) and
[ubah-status-is-boxes-with-their-counts](#ubah-status-is-boxes-with-their-counts), and the name *Ambil Pesanan*
([ambil-pesanan-opens-the-pick-page](warehouse_order_detail_decision.md#ambil-pesanan-opens-the-pick-page)). *Kemas dengan
scan* and *Ambil & Kemas* in older sections are this act.

```mermaid
flowchart LR
  A["Daftar Ambil — one order or the ticked ones"] --> P["the pick"]
  S["Pindai untuk Ambil"] --> P
  P -->|"Sudah Diambil"| K["Pengemasan"]
  P -->|"Selesai Dikemas"| D["Selesai dikemas"]
  K -->|"Maju, Validasi or Daftar Ambil"| D
```

🔄 *(2026-12-31)* The ⚠ above is settled: the server knows `picked` (backlog #575, [picked-stands-between-confirmed-and-packed](#picked-stands-between-confirmed-and-packed)) — *Sudah Diambil*, and *Selesai Dikemas* or *Paksa* straight from Perlu konfirmasi, go through; the strip no longer names it.

## the-warehouse-lists-date-has-a-type-per-status

> Owner, 2026-12-30 — as understood: the date filter says which date it means, one for each status; a date the server cannot
> read yet is asked for later.

```
[ Tanggal dibuat ▾ ][ 1 Des – 30 Des ▾ ]
  Tanggal dibuat · Pengambilan · Pengemasan ⚠ · Selesai dikemas · Sudah diserahkan · Dibatalkan ⚠
```

| | |
| --- | --- |
| the types | when the order was created, then the day it entered each status, in the tabs' order and words. *Perlu konfirmasi* has none of its own: an order enters it by being created |
| the address | `?date=`, a status's being its tab's id |
| ⚠ waiting for the server | *Pengemasan* and *Dibatalkan* have no `OrderDateField`. Picked, the window is not sent, so the list is never narrowed by another date instead, and the ⚠ (`dateType`) stands beside the filter |
| built | `pages/pick-queue/dateTypes.ts` |

```mermaid
flowchart LR
  T["the type"] --> Q{"the server reads this date"}
  Q -->|"created, Pengambilan, Selesai dikemas, Sudah diserahkan"| N["the window narrows the list"]
  Q -->|"Pengemasan, Dibatalkan"| W["no window sent, marked"]
```

✅ **Built 2026-12-31 — #576** (*built, e2e pending*: the tester tests it next): **Pengemasan and Dibatalkan reach the server.** `OrderDateField` gains `ENTERED_PICKED = 8` and `ENTERED_CANCEL = 9` — the first time the order entered `picked` / `cancel`, read off the timeline as the other five (`dateFieldStatuses`, `dateEnteredWindow`): the row carries that date (`date_entered_at_unix`) and the stat counts the same set. `dateTypes.ts` maps both, so every type sends its window; the ⚠ (`dateType`) and its words are gone. (`ENTERED_PICKED` was number 4's name before [the-picked-status-is-renamed-packed-inside-too](../../business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too); 4 stays `ENTERED_PACKED`.) At volume — a warehouse shipping 51 400 of 60 000 orders, ~185 000 timeline rows, one week (`TestPerf_OrderList_DateEnteredPickedCancel`): list 73 / 62 ms, stat 47 / 31 ms (Pengemasan / Dibatalkan) — the plan the five already have, a seq scan of the timeline ([OrderList audit, finding 5](../../../audits/services/selling_service/performances/OrderList.md#5-a-status-date-window-seq-scans-the-timeline-)). Its `(status, created_at)` index would make them 5.8 / 9.1 ms and 5.8 / 1.1 ms; not added here — it is that finding's open question, for all seven dates.

✅ **Built 2026-12-31 — #579** (*built, e2e pending*: the tester tests it next): **that index is in** — selling `00067`,
`order_timeline_logs_status_created_idx (status, created_at)` (the owner's A, its write cost measured first). Pengemasan
and Dibatalkan, one week as warehouse 900 over 60 000 orders / 160 000 timeline rows: list 54.8 / 52.9 → 8.1 / 8.3 ms,
stat 34.5 / 25.1 → 1.1 / 1.1 ms; the other five dates the same way. The 100-order batch move pays +1.6 µs a timeline
row (~1 %). Nothing on the screen changes
([Measured with the index](../../../audits/services/selling_service/performances/OrderList.md#measured-with-the-index-2026-12-31)).

## the-warehouse-list-filters-by-ship-by-deadline

> Owner, 2026-12-30 — as understood: the filter panel has the ship-by deadline as pills: all, passed, today, tomorrow and
> after. On a phone it is a select. What the server does not have yet is asked for.

```
the panel (desktop)                                          a phone's sheet
Batas kirim ⚠                                                [ Batas kirim · Terlewat        ▾ ] ⚠
(● Semua) (Terlewat) (Hari ini) (Besok & seterusnya)          ☐ Perlu cetak ulang   ← in a select's box
```

| | |
| --- | --- |
| *Terlewat* | the deadline has passed and the parcel is still in the building |
| *Hari ini* | the rest of today, Asia/Jakarta |
| *Besok & seterusnya* | from tomorrow on |
| no deadline | an order without one is under none of the three, only under *Semua* |
| on a desktop | the panel's first group, chips; applied by *Terapkan* as its other groups, then a chip of its own under the strip with its × |
| on a phone | a select as the others in the sheet, its choice read after its name (`ChoiceFilter`'s `name`). *Perlu cetak ulang* is boxed like them |
| the address | `?deadline=overdue`, `today` or `later` |
| ⚠ waiting for the server | `OrderListFilter` has no deadline: picking one narrows nothing yet, said by its ⚠ (`deadline`) |

**On a phone's card**, as understood: an order past its deadline has a red border, drawn as a select's box is, and no red
ground.

```mermaid
flowchart LR
  D["an order's ship-by"] --> L{"when"}
  L -->|"past now"| A["Terlewat"]
  L -->|"the rest of today"| B["Hari ini"]
  L -->|"from tomorrow"| C["Besok & seterusnya"]
  L -->|"none"| N["Semua only"]
```

# Contradiction

✅ **Built 2026-12-31 — #576** (*built, e2e pending*: the tester tests it next): **Batas kirim narrows on the server.** `OrderListFilter.shipment_deadline` (18) and its mirror `OrderStatFilter.shipment_deadline` (16), an `OrderDeadlineWindow`: OVERDUE (`platform_shipment_deadline` before now), TODAY (from now to tomorrow 00:00 WIB), LATER (from tomorrow 00:00 WIB on) — only among pending, processed, picked and packed orders, the twin of `orderDeadline`, and never an order with no deadline. It sits in `scopedOrders` (`shipmentDeadlineWindow`), so the rows, the list's count, the stat and Ekspor read it alike; "now" is read once per request (`orderClock`), so an export's count and every batch judge against the same moment. The page sends the applied pick (`DEADLINE_WINDOW` in `pages/pick-queue/index.tsx`); the ⚠ (`deadline`) on the panel's group and beside the phone's select is gone, and `pending.ts` is empty. ⚠ my spec: a deadline due at this very second is *Hari ini*, not *Terlewat*; midnight belongs to tomorrow. No index: as the warehouse shipping 51 400 of 60 000 orders (`TestPerf_OrderList_ShipByDeadline`), the list 13–16 ms and the stat 18–23 ms per window, against 16 ms for the same warehouse's Pengambilan tab with no window — one more filter on the rows the scope already reads; a partial `(platform_shipment_deadline) WHERE status IN (the four)` index measured slower (list 14–20 ms, stat 14–29 ms), so the plan does not need one.

## the-print-page-left-three-decisions-behind

The owner's new print page (2026-12-02) — a preview of every label, printed through the browser, the warning his box —
left three decisions of this record asserting the page as it was.

| site | it said | now |
| --- | --- | --- |
| [the-print-page-and-the-courier-count-prototype-is-accepted](#the-print-page-and-the-courier-count-prototype-is-accepted) | *the page: each chosen order listed*; *after the one merged PDF is made* | each label drawn under its marker; the browser prints |
| [the-unboxing-warning-is-one-sentence-on-each-label](#the-unboxing-warning-is-one-sentence-on-each-label) | one sentence, *Wajib video unboxing saat membuka paket*, stamped by the server | the owner's box and words, drawn by the page |
| [a-warehouse-prints-the-labels-of-orders-it-ships](#a-warehouse-prints-the-labels-of-orders-it-ships) | the print page prints OrderLabels' merged PDF | it reads each order's file with one id and records the print |
| [the-print-page-and-the-courier-count-prototype-is-accepted](#the-print-page-and-the-courier-count-prototype-is-accepted) | *✕ takes an order off* | a tick per order ([a-tick-chooses-what-prints](#a-tick-chooses-what-prints)) |
| the same | Konfirmasi setelah dicetak moves the To confirm orders *after the one merged PDF is made*, unasked | asked first, before the print ([the-confirm-is-asked-before-printing](#the-confirm-is-asked-before-printing)) |
| the same | after a print *each row and the result say what the server did* | the rows' print states and a toast ([the-print-is-answered-in-toasts](#the-print-is-answered-in-toasts)) |

**→ Recommend:** the later word holds — each carries a 🔄 to the decision that replaced it. Outside this record, the
tester's specs still read the old page: `order_warehouse_wants_to_print_receipt.spec.ts` (the table, the merged PDF in a
new tab, the server's stamped sentence), `the_labels_print_together.spec.ts`, `the_changed_label_is_reprinted.spec.ts` —
reported, not edited. The acceptance *unboxing video warning printed* (order.md:141) still reads true of the page.

```mermaid
flowchart LR
  N["the owner's print page, 2026-12-02"] --> A["prototype accepted: a list of orders, one merged PDF"]
  N --> B["one sentence stamped by the server"]
  N --> C["OrderLabels' merged PDF printed"]
  N --> T["the tester's print specs"]
```

## the-invalid-label-was-untickable-for-a-round

Today's own record reversed itself within the day — written down so the next reader sees why the name changed.

| it said | now |
| --- | --- |
| *an-invalid-label-cannot-be-ticked*: an invalid label's tick is off and locked, *Pilih semua* passes it by | the owner's *Tidak valid* tick ticks them ([the-awb-list-ticks-by-group](#the-awb-list-ticks-by-group)); renamed [a-label-is-invalid-by-three-simple-checks](#a-label-is-invalid-by-three-simple-checks), every reference with it |
| *the-awb-list-shows-each-labels-print-state*: ONE state badge a row, no status | a green check for printed, the status back in place of the id; renamed [an-awb-row-is-its-resi-status-and-label](#an-awb-row-is-its-resi-status-and-label) |
| *the-move-after-printing-asks-first*: the dialog asks AFTER the labels are sent — the agent's reading of *"konfirmasi setelah cetak perlu confirm modal"* | asked BEFORE, the print run on its answer (owner: *"jangan bebarengan, print baru dijalankan saat dikonfirmasi"*); renamed [the-confirm-is-asked-before-printing](#the-confirm-is-asked-before-printing), every reference with it |

**→ Recommend:** the untickable rule was the agent's, not the owner's — the owner had named the checks, not what an
invalid label may do. A rule the owner did not say is marked *the build's way* where it is first written, as
[the-labels-print-through-the-browser](#the-labels-print-through-the-browser) is, so it reads as open to his word.

```mermaid
flowchart LR
  A["agent: invalid cannot be ticked"] --> B["owner: a Tidak valid tick"]
  B --> C["renamed: a-label-is-invalid-by-three-simple-checks"]
  D["agent: the move asked after the print"] --> E["owner: asked before, the print on its answer"]
  E --> F["renamed: the-confirm-is-asked-before-printing"]
```

## export-went-to-the-bar-and-back

[the-bulk-actions-are-always-on-screen](#the-bulk-actions-are-always-on-screen) (2026-10-01) said, of Export: *"It moved off
the header into the bar, so there is one Export, not two."* The owner's *"export masuk action di atas"* (2026-12-02) puts it
back in the header — still ONE Export, so the reason it gave (no second button) holds; only its place reverses.

| it said | now |
| --- | --- |
| Export on the bulk bar, beside the actions on the ticked rows | Export first in the header's actions ([export-is-a-header-action](#export-is-a-header-action)); the bar holds only what acts on the ticked rows |

**→ Recommend:** the later word holds — the earlier row carries a 🔄. The move to the bar was the agent's, written as a
consequence of the owner's *"aksi yang perlu centang apa tidak bisa muncul dari awal saja?"*, not something he asked for;
a placement the owner did not say is marked *the build's way* where it is written, so it reads as open to his word. The
tester's specs (`order_wants_to_export`, `the_order_tags`, `the_warehouse_list`) still find it — its test id is kept.

```mermaid
flowchart LR
  A["2026-10-01: Export moved off the header into the bar"] --> B["2026-12-02 owner: export masuk action di atas"]
  B --> C["Export first in the header, one Export still"]
```

## the-filter-strip-held-every-filter

[the-warehouse-filters-by-team-marketplace-and-courier](#the-warehouse-filters-by-team-marketplace-and-courier) draws
the team, marketplace and courier filters in the **filter strip**; since
[the-warehouse-filters-fold-behind-one-button](#the-warehouse-filters-fold-behind-one-button) the marketplace and the
courier — with the tag filter and *Perlu cetak ulang* — are chips in a panel behind one Filter button on a desktop, applied
on Terapkan. The team stays in the strip. The section is append-only and keeps its diagram; what each filter narrows is
unchanged.

| site | it said | now |
| --- | --- | --- |
| [the-warehouse-filters-by-team-marketplace-and-courier](#the-warehouse-filters-by-team-marketplace-and-courier) | marketplace and courier in the strip, a search select and a list | chips in the panel, on Terapkan |
| [order_list_decision.md](order_list_decision.md#the-order-tags-prototype-is-accepted) | *the Tag filter beside the courier filter* | still after the courier's — chips in the panel, several at once |
| *Perlu cetak ulang*, a checkbox in its own FilterField ([the-reprint-label-prototype-is-accepted](#the-reprint-label-prototype-is-accepted)) | a ticked box in the strip | the panel's *Cetak ulang* group, *Semua* / *Perlu cetak ulang*; the box stays on a phone |
| CLAUDE.md — *a picker over data that GROWS is a SEARCH SELECT*; `TeamSelect`, `ShopSelect`… | tags (each team adds its own) and couriers grow, so a search select | every option a chip, on the owner's word for this panel |

**→ Recommend:** the later word holds here. The one to watch is the tags: chips have no search, and a team's tag list grows
— the panel already scrolls inside (60dvh), but past ~20 tags a *Tag* group of chips becomes the scroll the search-select
rule exists to avoid. Then fold it (*+12 lagi*) or put a search above its chips; the courier list is bounded enough.

```mermaid
flowchart LR
  O["the strip — every filter a picker"] -->|"moved by"| N["the-warehouse-filters-fold-behind-one-button — chips, Terapkan"]
  N --> M["marketplace, courier"]
  N --> G["tag — several"]
  N --> R["Perlu cetak ulang"]
  N -.->|"against"| S["CLAUDE.md — a growing picker is a search select"]
```

## the-order-list-received-returns

[returns-are-handled-by-retur-not-the-order-list](#returns-are-handled-by-retur-not-the-order-list) moves every return off
the warehouse order list onto Retur. Several records still put them on the list, or at its old address — the technical ones
carry a 🔄 on their index row; the business ones are not ours to edit (the owner's tree) and are listed here:

| site | it said | now |
| --- | --- | --- |
| [the-warehouse-list-has-a-returns-tab](#the-warehouse-list-has-a-returns-tab) | a Retur tab after Sudah diserahkan | no tab — Retur in Barang Masuk; a return still under Semua |
| [receive-a-return-says-what-a-scan-finds](#receive-a-return-says-what-a-scan-finds) | *where:* the list's header and Inventaris › Retur alike | Retur's header only |
| [scan-label-stays-an-icon-on-a-phone](#scan-label-stays-an-icon-on-a-phone) | Scan Handover and Receive a Return fold behind ⋯ | Receive a Return is not on the list |
| [an-order-and-a-warehouses-product-follow-their-group-too](context_decision.md#an-order-and-a-warehouses-product-follow-their-group-too) | `/outbound/warehouse-orders/…` (… `:id/accept-return`) | `/inbound/returns/:id/accept`; the old address redirects |
| business — [a-return-is-received-by-search-then-forced](../../business/order/context_decision.md#a-return-is-received-by-search-then-forced) | *Receive a Return* **on the pick queue** | on Retur — the search, the force and the accept are unchanged |
| business — [the-return-accept-page-is-accepted](../../business/inventory/return_decision.md#the-return-accept-page-is-accepted) | the page at `/warehouse-orders/:orderId/accept-return` | `/inbound/returns/:orderId/accept` |

**→ Recommend:** the owner's later word holds. Only WHERE the receive sits moved — who receives, the search, the force and
the accept are as the business decisions say — so the business rows read as a place, not a rule; the owner may want to
re-word them in their own tree. The tester's specs that click `pick-tab-return` / `pick-queue-receive` or expect
`/warehouse-orders/:id/accept-return` are the tester's to update — reported, not edited.

```mermaid
flowchart LR
  D["2026-12-05: returns-are-handled-by-retur-not-the-order-list"] --> T1["the-warehouse-list-has-a-returns-tab — 🔄"]
  D --> T2["receive-a-return-says-what-a-scan-finds — 🔄"]
  D --> T3["scan-label-stays-an-icon-on-a-phone — 🔄"]
  D --> T4["an-order-and-a-warehouses-product-follow-their-group-too — 🔄"]
  D -.->|"reported"| B1["business: a-return-is-received-by-search-then-forced"]
  D -.->|"reported"| B2["business: the-return-accept-page-is-accepted"]
  D -.->|"reported"| E["the tester's e2e specs"]
