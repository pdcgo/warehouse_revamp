# Progress — Heri

For the **product manager**. One entry per finished slice, newest first
([a-report-fires-per-slice](../business/project/member_decision.md#a-report-fires-per-slice)).
Scope: [member.md](../business/project/member.md) — Order, Order Settlements, Team Balance,
Users & Role System, Documents, region, shipping, expense.

---

## 2026-12-09 · a steadier going-back check on the warehouse's order list · the warehouse's order page opens sooner · the pick list opens sooner · one call fewer on a confirmed order's page · the pick list's speed yardstick measured again

| What shipped | What it means for a person |
| --- | --- |
| **The pick list's speed yardstick describes today's page (#330)** | Every change to a screen is checked against a stored speed reading of that screen — how many calls it makes, how many wait on each other, how soon it is ready. The pick list's stored reading was taken in November on the old page, before it moved under Barang Keluar and was rebuilt, so the check compared the new page with calls it no longer makes and could not judge it. It was measured again on today's page: 3 calls, two of them one after the other, ready in about 0.29 s (0.80 s on a first visit). Nothing in the app changed; Tested. |
| **The warehouse's order page asks one call fewer (#329)** | When the warehouse crew opened a confirmed (Dikonfirmasi) order's own page, the page also fetched every product's scan codes — left over from when that page had its own item scan, which has since moved to the pick list. Nothing on the page used them. It no longer asks: one call fewer each time a confirmed order's page is opened, while the pick list, where the goods are scanned, still reads them. Nothing on the page looks different; Tested. |
| **The pick list opens sooner (#328)** | When the warehouse crew opens the pick list for one order or several, the page used to ask for the products' pictures — and for the shops' names, which the list does not even show — only after it knew which racks each line was taken from. Now the pictures are asked the moment the orders arrive, at the same time as the racks, and the unused shop lookup is gone: one call fewer, and the list is ready in about 0.28 s instead of 0.33 s (0.76 s instead of 0.85 s on a first visit). Nothing on the page looks different; Tested. |
| **The order list's going-back check no longer fails on a busy computer (#327)** | One automatic check opens an order's ⋯ menu on the warehouse's order list and picks *Back to To Confirm*, to see that going back asks for a reason. On a busy computer the pick sometimes never reached the menu, so the check waited for the reason dialog in vain and failed although the screen was right — and one such false failure turns a whole test run red and holds the commit. It now picks again while the menu is still open (and opens the menu again if it closed), never once the dialog has shown, and it still fails if going back ever stops asking for a reason. Nothing on the screen changes; Tested. |
| **The warehouse's order page opens sooner (#325)** | When the warehouse crew opens an order's own page, the page looks up the names around the order — the shop, the seller's team, who typed it in, the people on its timeline — and the products' pictures. It used to wait until it also knew which racks each line was taken from before asking for any of them, although the names need only the order itself. Now they are asked the moment the order arrives, at the same time as the racks: the page is ready in about 0.39 s instead of 0.48 s (0.88 s instead of 1.08 s on a first visit), with the same number of calls. Nothing on the page looks different; Tested. |

## 2026-12-08 · Shopee sync in plain words · ads top-up · Entri Toko by hand

| What shipped | What it means for a person |
| --- | --- |
| **Tested: a synced Shopee row reads in Shopee's own words, and the ads top-up is found on 501, 502 and 503 (#295 · #296)** | Entri Toko's Reference for a synced row now reads like the side panel ("Adjustment for Affiliate Free Sample Shipping Fee · Free Sample Order ID: …") instead of Shopee's raw JSON, and an *Isi Ulang Saldo Iklan* payment is booked as an ads fee whichever of the three types Shopee uses. |
| **Tested: Tambah Entri on Entri Toko — a shop entry added by hand (#297)** | A person who can reverse a shop entry can now also add one by hand — pick the shop, the kind (fee, withdrawal, adjustment…), money in or taken, the day and a note; it shows as *Manual*, moves the Saldo, and can be reversed. |
| **Tested: Bank lain and Dompet lain on New Account (#306)** | A bank outside BCA, BNI and Jago (Mandiri, BRI…) is now opened as a bank account under *Bank lain*, and a wallet other than ShopeePay (GoPay, OVO…) as a digital wallet under *Dompet lain* — the account's name says which. They work like any bank or wallet account (reconcile, pay, receive transfers), Tentukan Rekening offers them too, and the report groups them as their own providers. Before, such an account had to be opened as type Lainnya. |
| **Tested: the side panel knows a TikTok Shop tab (#312)** | Opened on a TikTok Shop Seller Center page, the extension's side panel now titles itself *TikTok Shop* and says on both tabs that TikTok Shop support is being prepared — it reads nothing there, and Shopee pages work exactly as before. This is the frame the TikTok reading (the shop, orders, Kirim, status, settlement) slots into once the owner has a TikTok account to look at. |
| **Tested: the drafts list shows each draft's resi (#304)** | Pesanan ▸ Draf now has a Resi column after the reference, as the order list does: the tracking number the extension read off Shopee (or a person typed), copyable, with the courier's tracking ↗ when the courier has one, and a dash for a draft with no resi yet. Before, the list had no resi at all, so a person had to open each draft to see it. |
| **Tested: an order's courier tracking on the order pages (#229)** | Once the server has a Biteship key, the seller's and the warehouse's order pages show where the parcel is: a chip beside the resi (*Dalam perjalanan · 2 Des 10.14*, green *Terkirim* when delivered) and the courier's own history under Pengiriman — on the warehouse's page as a *Jejak pengiriman* field under RESI. A courier Biteship cannot track, a resi it does not know yet, or a lookup that failed each say so in one line. Root sets each courier's Biteship code on *Channel Pengiriman* (a new *Kode pelacakan* column and field). The made-up 4-row trail every *Dikirim* order showed is gone; with no key the pages look exactly as before. |
| **Tested: a Shopee draft with a kode pos but no desa opens with its desa picked (#305)** | When the kode pos Shopee gave names exactly one desa in the kecamatan the draft matched, that desa is now picked for the person; when it names several (or none), the desa stays empty for them to choose, as before. |
| **Tested: Hendra's menu move — every screen's address follows its menu group (#313)** | A selling team's menu is now Produk · Pemasok · Toko, then Barang Masuk (Restok · Transfer Stok) and Barang Keluar (Pesanan · Draf Pesanan · Kirim Paket); a warehouse's is grouped the same way. Each screen's address starts with its group's (for example /inbound/restock, /outbound/orders), and an old bookmark or link still lands on the new page. The full test run passed (1283 browser tests). |
| **Tested: the Tambah / Ubah Aplikasi dialog fits a laptop screen (#258)** | On a short window (a 1366 × 768 laptop) the app form — with its icon and its Cara pakai guide — no longer runs off the bottom of the screen: its title stays at the top and the Tambah Aplikasi / Simpan button at the foot, and only the form between them scrolls. A refusal (a name already used) scrolls into view if the person had scrolled down. On a phone nothing changes. |
| **Tested: the speed audit measures a real drafts list (#314)** | The speed check that times each screen used to open Pesanan ▸ Draf on an empty list, because its test drafts were made under another login and a draft shows only to the person who wrote it. They are now made as the seller who opens the screen, each with a resi, so the check times the 25 rows the way a person sees them — the Resi column and the courier's tracking link included. Nothing in the app changed. |
| **Tested: a new edition of Indonesia's regions ships as a small migration (#315)** | When the government publishes a new list of provinsi, kabupaten, kecamatan and desa, `san region build-seed` now writes one new migration holding only what changed — new places added, renamed ones updated, removed ones deleted — and undoing it puts the previous list back exactly. Before, the command refused a new list. Nothing a person sees in the app changed; every database (dev, staging, production) gets the new list with its next `migrate up-all`. |
| **Tested: an account's statement row says how it came, where from and who (#316)** | Every row of an account's Mutasi now starts with how it came, in bold — *Manual* for a row a person typed, *Otomatis* for one that came from elsewhere — then, for a withdrawal, where it came from and who: *Otomatis · Ekstensi Chrome · Ani Rahayu* when Ani synced it from the side panel, *Otomatis · Impor file · Ani Rahayu* when she uploaded the statement file, and *Manual · Ani Rahayu* when it was typed on Entri Toko. Rows from before today, and the ones Biaya or a team payment posts, keep *Otomatis — dari tempat kejadiannya*. The same line shows in a row's detail on a phone. |
| **Tested: a category that still holds products cannot be deleted (#317)** | On Kategori, a category's ⋯ › Hapus is now off while products are still filed on it, with *Masih ada N produk di kategori ini* under it — move the products to another category first, as a category with sub-categories already asks you to delete those first (when it has both, that sub-category hint shows). Archived products do not count. The server refuses too: if somebody files a product there after the page was opened, Hapus answers with a message and the page then shows it off with the reason. One gap is written up for later: a product saved at the very same moment as the delete, or from a product form opened before it, can still land on the deleted category. |
| **Tested: a product cannot be filed on a deleted category (#318)** | The gap #317 left is closed. Saving a product on a category that was deleted meanwhile — the form was opened before the delete, or saved at the same moment — is now refused: the form says *Kategori ini sudah dihapus — pilih kategori lain* under Kategori, keeps Simpan off until another category is picked, and the deleted category drops out of the picker. A delete and a product save at the same second can no longer both go through: one waits for the other. Editing a product that keeps its own category still saves as before. |
| **Tested: a sub-category cannot be added under a deleted category (#319)** | The last gap around deleting a category is closed. Adding a sub-category under a category — or moving one under it — at the same moment somebody deletes that category no longer leaves the new one hanging under a deleted category: either the delete is refused (the category now has a sub-category), or the add is refused with *the parent category was deleted — pick another*. The same refusal meets a person whose Kategori page was opened before the delete, and the page then reads the tree again so the deleted category disappears from it. |
| **Tested: the speed check's reference figures for eight screens are re-taken (#320)** | The automatic speed check compares each screen with reference figures taken on 21 November. Eight screens — Produk, a product's page, an order's page, a restock's page on both sides, the accept page, the warehouse's Produk and Inventaris — have since gained one read each for features you decided (tags, a product's derived list and log, courier tracking, restock notes), so the check kept calling them slower. Their figures are re-taken with those reads in, so it flags only new slowness again; order create is left as it is — its longer wait gets its own fix (#321). Nothing on any screen changes. |
| **Measured: the new-order form's wait is back at its reference length — nothing to fix (#321)** | The speed check once read the new-order form as waiting on four calls in a row instead of two. That reading came from a busy computer — a full test run was going beside it. Measured again tonight, and in three other runs today, the form waits exactly as its reference figures say: two deep (the warehouse list, then whether that warehouse is open). Nothing in the app changed and nothing on the screen changes. |
| **Tested: the speed check has reference figures for the warehouse's order page (#322)** | The automatic speed check had no reference figures for an order's own page as the warehouse crew opens it (put in the check on 5 December), so a change to that page was never compared with anything. It has them now, measured on a quiet computer: 9 calls to the server when it opens, none asked twice, usable in about half a second, 4 calls after a note is saved. Nothing on the screen changed. |
| **Tested: the speed check no longer reads a busy computer as a slow screen (#323)** | The automatic speed check counts how many calls a screen makes one after another. Run on a busy computer, it could read every call as waiting on the one held back — a two-step screen (the new-order form) once read as four steps and a fix was filed for nothing. It now notices a load that was slow as a whole, measures it again, and leaves out what it cannot have measured; its summary says when it did. Nothing a person uses in the app changes. |
| **Tested: the restock summary's fold check no longer fails on a busy computer (#326)** | One automatic check watches the restock form's product list unfold without a scrollbar flashing through it. On a busy computer it sometimes failed although the screen was right: it looked a moment too late, after the unfold had already finished, and one such false failure turns a whole test run red and holds the commit. It now looks at the very moment the list starts to unfold, so a busy computer cannot fail it, and it still fails if a scrollbar ever shows during the unfold. Nothing on the screen changes. |

## 2026-12-07 · Shopee wallet sync in settlement · Entri Toko

| What shipped | What it means for a person |
| --- | --- |
| **The extension's synced Shopee rows are tested: their own Ekstensi badge, a sync-state error that says so, and Shopee's own type groups (#283 · #284 · #285)** | A row synced from the side panel shows *Ekstensi* instead of *Impor*; if the panel cannot read what is already synced it says so with Coba lagi instead of hiding the button; and adjustments such as the affiliate sample shipping fee (464) now sync instead of staying *Belum dipetakan*. |
| **Tested: Entri Toko search, and Shopee rows booked under their own kind (#286 · #287)** | Entri Toko gets a search over its Reference column (Shopee's description, a note, or the order ref of a row that matched no order). A Shopee affiliate fee, ads charge, lost-parcel payment or Shopee compensation is now booked as that kind, so the kind filter finds it — from the extension sync and from the file alike. |
| **Tested: every settlement row keeps an order balance and a shop balance, and Entri Toko shows the shop's Saldo (#288 · #289)** | Each order still shows its own gap (what the buyer paid minus what reached us); each shop now also has a running Saldo — the money that really moved in it (payouts, withdrawals, fees, adjustments; the sale estimate left out). Entri Toko shows it per row and as a card: one shop, or every shop summed when none is picked. |

## 2026-12-05 · Hendra's pick-scan list · focus · open bugs

| What shipped | What it means for a person |
| --- | --- |
| **Hendra's new warehouse order list is merged and tested (#266)** | Pindai untuk Kemas now builds a list of scanned orders for the pick page, each row shows one button for its next step on a wide screen, and Cari di Tumpukan finds parcels in a pile by their resi. Tested; one missing text it brought (a refused move read as a code) is fixed and waits for the next commit. |
| **The pick page's Back keeps the order list's tab (#265) — tested** | Opening Pick Order from the Dikemas tab and pressing Back returns to Dikemas with its filters again, even when the computer is busy (before, it sometimes jumped back to the first tab). |
| **After closing a dialog the keyboard is back where you were (#245 · #246) — tested** | Closing a dialog or popup opened from a ⋯ menu, the phone's row sheet, a scan dialog (Find Parcel, Handover, Scan label, the station, Cari di Tumpukan) or Change Lock / Ubah Toko puts the focus back on the button you came from — keyboard and scanner users no longer land at the top of the page. |
| **Tested overnight: a new product under its minimum shows Locked at stock 0, bundles ordered alone work, one upload hook, faster test runs (#267 #268 #269 #270 #244 #271 #255 #220)** | The tester’s full run at 08:04 passed everything (1268 browser tests, 4342 stories, the Go tests). A new product under its minimum stock now shows Locked from day one, ordering a bundle on its own puts the right goods on the order, and every upload screen uses the same upload code. Committed and pushed today. |

## 2026-12-04 · Aplikasi (Apps) menu

| What shipped | What it means for a person |
| --- | --- |
| **Aplikasi — the apps menu (#241 · #242), tested** | A new last menu line, **Aplikasi**: Root adds an app (first the San Warehouse Extension), ticks who sees it (Root, Selling, Warehouse) and uploads its versions (a zip up to 50 MB, with a progress bar); every member of a ticked team sees it with **Unduh** and **Riwayat**, and Root can delete an old version. Built and checked; Tested; it waits for your commit go. |
| **Closing a dialog opened from a row ⋯ menu puts the focus back on that ⋯ (#240), on every list — tested** | After you pick an action from a row’s ⋯ menu and close its dialog, the keyboard focus is back on that row’s ⋯ instead of lost at the top of the page — on the computer layout of every list. The phone layout follows later (#245). Waiting for the tester. |
| **Any active account pays (#247) · a shop's withdrawal account set from the shop side (#249)** | A restock, a Biaya or a payment can be paid from any active account of the team — nobody has to mark an account *operational* first, and the mark, its badge and its filter are gone. From the Shops list (*Atur Akun Penarikan*) or the shop page (*Hubungkan Akun* / *Ganti Akun*) an owner or admin picks the account a shop withdraws into. Tested. |
| **The shop's account is called Akun Toko (#254)** | The shop page's card, its nav line, the Shops menu item and the dialog now say **Akun Toko** instead of *Akun Penarikan*. Tested. |
| **Retur, batch and found links open the order's page again (#252)** | Since hfrada's new pick page took the order's old address, three links (a Retur row, a return batch's order line, a found item's order) opened the pick page instead of the order. They open the order's own page again; Tested. |
| **Aplikasi detail — each app's page, icon and Cara pakai guide (#250 · #251)** | Clicking an app opens its own page: icon, description, the newest version with Unduh, a **Cara pakai** guide written with headings, lists, tables and links, and the version history. Root adds an icon (a letter tile when none) and writes the guide with a preview. Built and checked; Tested; it waits for your commit go. |
| **Moving an order to Dikirim, Selesai, Bermasalah or closing a dispute asks first (#260 · #262) — tested** | Jadikan Dikirim, Selesaikan Order, Tandai Bermasalah and Selesaikan Sengketa — from the Pesanan row, its ⋯ menu, the phone sheet or the order page — now open a confirm naming the order and its status from → to; nothing moves until you press yes. |
| **San Warehouse Extension reads Shopee orders for CS (#243 · #253 · #256 · #257 · #259 · #261 · #263 · #264) — tested** | In the extension's side panel a CS sees the Shopee order open in Seller Centre (buyer, address, items, total, courier, the resi and its newest tracking line), the whole Seller Centre order list, and on each order whether it is already in our system (its status) or still a Draft; Kirim pushes it as a draft. Developer tools come with it (the dev copy talks to San Remote, a page client per service, the shop's Shopee username). |

## 2026-12-02 · shop fix · settlement list

| What shipped | What it means for a person |
| --- | --- |
| **#204 · #211 · #217 — an order's shop is fixed from the list, in every status** | Ubah Toko is in the Pesanan row's ⋯ menu and on the order page for every order, Batal included; a cancelled order's count moves to the new shop on the fix's day, and its settlement closes under the new shop whichever event arrives first. Tester green, not committed yet. |
| **The settlement list has tabs — Semua · Belum cair · Penyesuaian minus · Penyesuaian plus · Tanpa harga jual (#212)** | An order still waiting for its marketplace payout no longer reads as a loss: it sits in *Belum cair*, and *Penyesuaian minus* lists only the orders really paid short. The cards follow the tab. On a phone each order is a block that opens the order. Waiting on the tester. |
| **Pesanan and Restok Masuk fit at 1440 again (#223)** | the Tag column shows one tag + "+N" (the rest on hover), so the shop name, "oleh …" and margin on Pesanan are no longer cut, and on Restok Masuk the button and ⋯ stay on one line. Built, waiting on the tester |
| **Order Gudang fits at 1440 too (#231)** | its Tag column shows one tag + "+N" like Pesanan, so no shop or person name is cut. Built, waiting on the tester |
| **No table row lights up under the pointer; the rose band only on Analytic (#215, #225)** | Tables are calm again: no row changes colour when the mouse passes over it (a clickable row still shows the hand), and only the Analytic page keeps its banded rows. Tested. |
| **A shop fix that comes before the order’s account exists is kept (#222)** | When the shop of an order is fixed before its settlement account is opened, the account now opens under the fixed shop instead of the old one, so the money lands on the right shop. Tested. |
| **Tested today: one tag chip on Order Gudang, Ubah Tag as a popup and from the order lists’ row menu, restock notes 5 a page, the settlement list’s order ref and shop, recount shortfalls in Lost stock (#231 #230 #233 #236 #232 #226 #218 #228)** | The tester’s full run passed on all of them: tags are changed from the row ⋯ on Pesanan and Order Gudang, a restock’s notes page 5 at a time, the settlement list names each order and shop, and a recount that finds less stock records it as lost. Tested. |
| **Apps (Aplikasi) — the backend, waiting on the tester** | Root will publish apps (first the San Warehouse Extension) for Root, Selling or Warehouse teams and upload versions of up to 50 MB; members of a ticked team list and download them, every version stays in the history until Root deletes it. The screens are drawn (prototype, awaiting your accept) — nothing is on the menu yet. |

## 2026-12-01 · root team orders and money, warehouse expenses, settings — tested

| What shipped | What it means for a person |
| --- | --- |
| **Root manages any selling team's orders from its own team** | from the root team's Pesanan list and order page, Root and the Administrator cancel, ship, complete, edit the resi, change the shop, add notes and tags on any selling team's order, without switching; New Order and Import ask which selling team first; every write shows *by Root team* (#180, pickers accepted) |
| **The root team keeps its own accounts and expenses** | head office opens its own financial accounts and records its own costs (Gaji, Operasional, Lainnya) on Akun and Biaya, like a warehouse; no ads or capital types (#176) |
| **A warehouse records its costs, with five new expense types** | a warehouse's owner and admin record expenses on Biaya; new types Sewa tempat, Bahan packing, Transport · bensin · parkir, Perbaikan · perawatan, Upah harian · lembur; *Listrik* reads *Listrik · air* (#174, #175) |
| **Ads with no shop count, shown as *Tanpa toko*** | an Iklan Marketplace expense may be recorded without a shop; Biaya and the Analytic Ads figure show it as *Tanpa toko*, and the headline adds up to its rows (#173, #178) |
| **Settings at full width, in sections that fold** | every Settings card is a full-width section with its icon that folds and stays folded across reloads; Foto Tim and Nama Tim are one *Profil tim* section (#181) |
| **Staging reads a YAML config; account rules are Go tests** | the stable build is configured by one YAML file instead of environment variables (#172); 30 financial-account givens are proven by Go tests through the real access check (#171) |
| **Analytic opens on the team's default report and remembers the last one** | a seller opening Analytic lands straight on its usual report (Orders created, by shop, last 30 days), and the report last viewed on that device opens again next time |
| **Root's order page shows the real settlement** | from the root team, a settled order of any selling team shows its settlement instead of *Not settled yet*, and settling from there posts as that team |
| **Analytic opens where each team looks first** | a warehouse opens Analytic grouped by seller; the root team opens on daily orders created across every team |
| **Profile looks like Settings** | the page uses the whole width, in three sections that fold — Data diri (photo beside name, email and phone), Kata sandi, Agen AI; a folded one stays folded in that browser. Waiting on the tester |
| **Eleven slices passed the tester (#179, #182, #183, #190–#194, #198, #199, #201)** | the pick station and status popup, Picked becoming Packed, custom shipment tags, the shop tabs and primary CS, the supplier popup tabs, root picking a selling team on Produk and Restok, and the warehouse order page without a Settlement tab are tested green on the full run (0 app bugs); their e2e specs are in the repo |
| **Row actions: one step button, the rest in ⋯ — on every list (#207, #208)** | on every list a row shows at most one short button for its next step (Konfirmasi, Cetak Resi, Serah Kurir, Tandai Tiba, Terima, Kirim, Selesai, Setujui), then a ⋯ with everything else; no ✎ inside cells (tags, shop, Kunci are ⋯ items); right-click shows the browser's menu; a phone's ⋯ opens a sheet. Built, waiting on the tester; Akun Keuangan follows (#216) |
| **Akun Keuangan joins the row rule (#216)** | Transfer and Cocokkan Saldo stay on each account row; the rest moved into its ⋯, where Arsipkan still reads *hanya saat nol* until the balance is zero. Built, waiting on the tester |
| **#162 — the e2e tests sit in feature folders** | Nothing changes on a screen. The tester's 2,308 tests are now grouped like the acceptance checklist (inventory, settlement, …), one naming style; all passed after the move. |

**Next:** the two full-run reds on the date (#185) and root's order Settlement read (#186) are being fixed; then one full run; the commit waits on your go.

## 2026-11-28 · team code and product tags tested

| What shipped | What it means for a person |
| --- | --- |
| **Team code and product tags are tested** | the tester ran everything from #144 and #147–#152 green: a selling team can change its code, its products follow, each warehouse holding them reprints the labels, an old sticker still scans, and products carry tags; the restock form points to what is missing |
| **Stock and placement history read right; CS sees no supplier buttons it cannot use** | on the warehouse product page the Batch filter names a batch by the same number as its column, and Placement History lists the stock received onto a rack as well as the moves between racks; on the Suppliers page a CS no longer sees New, Edit or Delete, which the server refuses them anyway |
| **The supplier page offers a CS no edit it cannot make** | a CS still reads a supplier's details, stores, figures and statistics, but no longer sees Edit, Delete or the store buttons the server refuses them; an empty store list tells only those who can add a store to add one |

**Next:** **Next:** the warehouse product page's two history bugs the tester found (#157, #158); the commit waits on your go.

## 2026-11-27 · produk turunan, commit

| What shipped | What it means for a person |
| --- | --- |
| **Produk Turunan shows real products** | on a product's page and on another team's product in Discover, *Produk Turunan* now lists the real links a return made: the product it came back as at another team, and every team's own product made from it, with team, SKU and ready stock — no more sample rows |
| **A warehouse with no hours set no longer reads closed** | orders to a warehouse whose receiving hours were never entered (every staging warehouse) no longer warn *closed*; a holiday closure still warns. The warehouse's owner and admin can now set its hours, holidays and location on their own Settings page, with a reminder until the hours are set |
| **A warehouse product's Stock History names the batch and the real kind** | each movement now says which batch it came from (a dash only where the records cannot be sure, as for some moves between racks); a cancelled order reads as a cancel, a damaged unit as broken, a found one as found, and price corrections are listed. The page also opens about twice as fast |
| **Set Arrived instead of Sign for Box; the courier's note is optional** | a delivery's arrival is now called Set Arrived (Tandai Tiba) everywhere — restocks, transfers and reshipping — and the courier's charge can be saved without writing what it was for, at every arrival and accept |
| **Product tags, the backend** | products can now carry tags on the server — the team's own tags and the app's locked `need_reprint_code` — and both Products lists can be filtered by tag; nobody sees it on screen yet, the screens come next (#148) |
| **A team code can change — the server side** | the server can now change a selling team's code: every product of the team takes the new code at once, each keeps its old code in its history, products sitting on a shelf get the `need_reprint_code` tag, and a code once used is never given to another team; the screens come next (#150) |
| **Product tags are on screen** | a product page now has a Tag card (the app's `need_reprint_code` locked, the team's own tags added and removed there), the warehouse sees a product's tags read-only, and both Products lists have a Tag column and a Tag filter; admins rename and delete tags in *Kelola tag produk* |
| **A team code can be changed on screen** | a selling team's owner or admin changes the team code in Settings (root in Edit Team): before saving, the confirm says how many products take the new code, with an example, and which warehouses must reprint; a code another team uses or once used is refused with that team's name; each product's page shows its old → new code in a Riwayat Produk card |
| **The reprint clears the tag** | after a team code change each warehouse holding the products sees *Cetak ulang kode (N)* on its Products list; its page prints one label per shelf spot with the new code, and once every warehouse holding stock has printed, `need_reprint_code` comes off by itself; a transfer into another warehouse adds that warehouse to the reprint, and a restock's Cetak Label now always prints the current code |
| **An old sticker still scans** | after a team code change the pick pages accept a product's old code as well as its new one, so picking never stops before the reprint, and the Products lists' search finds a product by its old code; Settings' team picture words are in Indonesian too |

## 2026-11-26 · supplier statistics year limit, order create typing

| What shipped | What it means for a person |
| --- | --- |
| **The supplier Statistics tab says *a year at most*** | picking more than a year on a supplier's Statistics tab (or opening such a link) says so and shows no figures, as the other reports already do — before, it asked the server and got an error |
| **Typing on the new-order form does less work** | each key now redraws only the box being typed in (about 480 parts of the page instead of 3,800–4,200), so the form stays quicker on slower phones; nothing on the screen changed |
| **Seven lists stop asking the server the same thing twice** | the orders, shops and both restock lists, a user's page, a batch and a warehouse product each send one request fewer when they open (the names of people, a product's racks); the rows, names and filters still appear together |
| **Detail pages ask for their data at once instead of one piece after another** | a batch's page went from seven rounds of waiting to three, a warehouse product's from five to two, and found stock, a count, a warehouse order, Analytic and a shop from three to two; the pages look the same |
| **A rack's shelf asks for the owners' names sooner** | on a rack's page the goods' owners are asked for as soon as the product names are in, so the owners' names land about 90 ms sooner; the batch list and a batch's page were already as quick as the browser allows |
| **The warehouse's product list opens without a stray request** | while it worked out which team is signed in, the product list briefly drew the selling teams' catalogue and asked the server for a list it never showed; it now waits that moment out, and looks the same |

## 2026-11-22 · a range over a year

| What shipped | What it means for a person |
| --- | --- |
| **A range longer than a year shows no stale figures** | on the Settlement report, Analytic, the account report and the Supplier Report, picking more than a year says *a year at most* and clears the figures, instead of leaving the previous range's numbers on screen |

## 2026-11-21 · tracking link, phone order page, expense types, racks

| What shipped | What it means for a person |
| --- | --- |
| **An order's resi links to the courier's tracking page** | on the seller's and the warehouse's order page (and the seller's order list) the resi has a ↗ that opens the courier's own tracking page; root keeps each courier's tracking link on the couriers screen |
| **The warehouse's order page works on a phone** | its tabs sit in one row at the top so cards use the full width, items read as one block each, and the header is one row with an icon action; the seller's status journey no longer overlaps on a small phone |
| **Analytic › Expenses shows each expense type** | the 18 expense types each have their own figure, and the total matches Biaya's month total |
| **Racks: value, recipients and the Retur list** | a warehouse reads a rack's value again; a sample's recipient shows in the rack's history and in the owning team's own stock history; Inventaris › Retur lists the real returns |
| **san_ops_pipeline — our own CI/CD, first version** | a pipeline is now a YAML file (jobs, steps that are shell commands, one file importing another) that a Go library runs one job at a time: a failing step skips what needs it, every run leaves its logs and a summary in `.san_ops_pipeline_cache/`, and cmd shows a live view of the run. Revamp does not use it yet — `san pipeline run` comes next |
| **The product page's supplier tab, daily in/out and category counts are real** | Pemasok lists each supplier and store the product came from (deliveries, units, the last delivery); Keluar Masuk Harian shows the last 14 days' moves in and out; the category page counts a category's whole branch; Penjualan can be re-processed for a date range |
| **A manual ledger entry names who added it** | an entry added by hand on an order's settlement shows the person's name, not a user number |
| **A big supplier's product tab opens fast** | a database index serves the supplier's goods lookup that took about a second |
| **The built app no longer opens on a blank page** | the production build crashed on load (two code bundles waited on each other); it now draws the sign-in page — the test runs never used that build, so nothing had caught it |
| **Each screen's speed is measured** | a tool opens a screen in a browser and counts its requests, repeated requests, calls that wait on each other, the time until it is usable and what one save re-reads; the first 10 screens have a baseline, and every slice that changes a screen is checked against it |
| **The rack page refreshes once after a change** | after moving goods or recording a sample the page re-reads each part once (9 requests became 5), and another rack never flashes the previous one's rows |

## 2026-11-20 · disputes resolved, reprint label, expense types

| What shipped | What it means for a person |
| --- | --- |
| **Disputes resolved has its own count** | Analytic › Order status moves now shows *Sengketa selesai* — an order whose dispute was resolved, on that day; Completed still counts it as before |
| **A changed label tells the warehouse to reprint** | after a seller changes an order's resi or label once it was printed, the warehouse list, the pick page and the print page show *Cetak ulang label* until it is printed again, and the parcel cannot be handed over before that |
| **Costs have types, and capital can be recorded from the account page** | Biaya asks for a type (Iklan, Gaji, Operasional, Lainnya and their 18 kinds); money coming in shows as *Uang masuk* on the account and in its report; Setor / Tarik Modal on a team's account page writes one row on Biaya |
| **Orders have tags** | orders get their own tag list (apart from restocks'): the selling team and the shipping warehouse tag an order in any status, and the order lists filter by tag |
| **A restock problem is settled by its resolutions** | a restock with missing or broken goods records how each part was settled — a refund (money back to the account), a resend from the supplier coming in as a parcel — and stays a problem restock until the team marks it settled |

## 2026-11-19 · analytic order moves, restock and sign-in fixes, the import page

| What shipped | What it means for a person |
| --- | --- |
| **Order status moves in Analytic** | Analytic › Order has a new metric that counts each order's moves per day — confirmed, back to pending, picked, handed over, shipped, problem, completed — by shop, creator, warehouse or seller; a warehouse sees the orders it ships |
| **Restock lists show missing and broken again** | both restock lists show *kurang N · rusak N* on an accepted restock with problems — it had stopped showing |
| **A blocked action names who is counting** | when a stock count blocks an action (e.g. cancelling an order), the message names the person who started the count instead of *user #25* |
| **A borrowed unit's label can be printed at a return** | after accepting a return with a borrowed unit, the page lists the labels to print and stick over the lender's code |
| **A slow or interrupted page no longer signs you out** | only the server saying the login is expired or suspended signs you out; a dropped or interrupted check keeps you signed in |
| **The import page shows every row** | a statement import's page now also lists the rows posted to their order (with the order linked) and the rows already imported before — each tab matches its total |
| **Restocks are counted before the warehouse accepts them** | Analytic › Restock now also shows units and value ordered (on the day the restock is made or edited, taken back if cancelled), lost on the way (taken back if the box turns up) and the courier COD — the warehouse sees units and the COD it paid, never values |
| **Custom shipments (Kirim Paket)** | a team can send a sample from stock or send a restock's broken units back to the supplier as a parcel: the warehouse picks it, hands it to the courier and types the cost; *Kami bayar* is an expense on the team's account, *Gudang bayar* a Team Balance debt; cancel only while requested; if goods can't be found the warehouse notes *Barang Tidak Ketemu* and the team decides |
| **The import page reads well on a phone** | a statement import's page shows its totals, sliding tabs and one block per row on a phone; on the desktop it pages and loads like every other list |
| **No answer from the server no longer shows Sign in** | when the login check gets no answer at all, the app keeps loading and retries, then shows *Try Again* — only the server rejecting the login signs you out |

## 2026-11-18 · partition library: linked tables

| What shipped | What it means for a person |
| --- | --- |
| **Partitioning also works for tables other tables point at** | A history table that other tables link to (like orders pointing at a user) can now be split by month too; the links keep being checked and the app needs no change. Also fixed: tidying up rows that arrived while the nightly job was missed could have deleted linked rows — it now keeps them. Nothing in the app uses it yet. |
| **Restock fixes; the credit refusal names the creditor** | the courier's charge noted at Tandai Tiba is now kept (Terima can still change it); saving a restock's note no longer overwrites a colleague's edit; the broken-units rack choice is gone (broken is just broken); an order refused at the credit limit names the creditor team |
| **Settlement and expenses check the shop belongs to the team** | a team can no longer post settlement or expense money on another team's shop (it reads "shop #N is not one of this team's shops"); closed shops still take money |
| **A payment can be cancelled before it is confirmed** | the selling team that sent a payment can cancel it while the warehouse hasn't confirmed it yet; it stays in the history as cancelled |
| **A lost parcel that turns up names its order** | when the warehouse finds goods from an order that was marked lost, the found record names that order and the stock goes back into the same batches at their price |
| **Printing labels, picking in bulk, fixing an order's shop** | the warehouse prints the chosen orders' labels from one print page (pending orders move to processed after printing, unless switched off), sees one pick list for many orders by product or by order, and sees parcels per courier at handover; a seller can move an order recorded in the wrong shop so its marketplace payout imports |
| **Restock tags** | restocks can carry tags (your own, or the system's *Barang kurang* / *Barang rusak*, put on automatically at Terima), and both restock lists filter by tag |

## 2026-11-16 · 

| What shipped | What it means for a person |
| --- | --- |
| **The restock list is complete; Discover shows the whole product** | the restock list filters by courier (and the Tiba/Hilang dates now filter by their own day), its statistics and per-account breakdown are real, and Ekspor downloads it; on Discover another team's product shows its gallery and stock history |

## 2026-11-17 · partition manager library

| What shipped | What it means for a person |
| --- | --- |
| **Partition manager library (`san_pgpartition`)** | Big history tables (logs) can later be split by month, so screens reading recent data stay fast as years of data pile up. Nothing in the app uses it yet — no screen changes. |

## 2026-11-16 · test fixes, a tester bot, restock references

| What shipped | What it means for a person |
| --- | --- |
| **Fewer false alarms in the full test run** | nine screen tests could read a half-typed search when the machine was busy and fail for no real reason — they now enter the whole word at once |
| **A second bot now tests each finished piece** | a tester bot checks every piece of work the moment it is finished, on its own copy and its own test database, while development goes straight on — only work it reports green goes into a commit, and it asks you before the long full test run |
| **A restock's resi and Order ID can't be used twice** | the system itself now refuses a second restock with a resi or Order ID your team already uses (unless the first was cancelled) — before, only the form warned, so two people saving at the same moment could both get through |
| **A restock's history says what was edited** | when a restock is edited, its history now lists each change with before and after (resi, courier, counts, added and removed lines); the warehouse sees only the box side, never prices or payments |
| **Restock notes name who wrote them, and can be edited any time** | the seller's note on a restock now shows who wrote it and when, and it can be changed after the box has arrived or been accepted — before, a late edit was silently lost |
| **Product picking and the batch list are quicker to use** | the warehouse's product picker shows its products as soon as it opens (no need to type 2 letters first), and the batch list can be filtered by team |
| **Rack and COD figures are real, labels load at once** | the rack list's figures now count every rack (not just the page shown), the warehouse's monthly COD card shows the real total it paid, and Cetak Label loads all chosen restocks in one go |
| **Broken-unit and courier slip photos are kept** | the photos the warehouse takes at Terima (broken units, the courier's slip) are now saved and shown on both restock detail pages, to the seller and the warehouse only |
| **A return's batch opens its order; the warehouse keeps its own note** | a batch made by a return now says which order it came from and opens it; on a restock the warehouse writes its own note, saved with its name and time, which the seller reads |

## 2026-11-15 · statistics grouped on the server

| What shipped | What it means for a person |
| --- | --- |
| **Monthly and yearly figures come from the server** | the Expenses and Team Balance statistics now get their monthly and yearly rows straight from the server, always the exact sum of the days and a bit faster |
| **The supplier Sold filter is faster** | filtering suppliers by Sold now reads the daily sold record instead of every order line — the same suppliers, about 40% faster at a million orders |
| **The statement shows several years** | the daily statement's Monthly view can cover up to 5 years and Yearly up to 20; picking Yearly opens this year and the 4 before it, Monthly the last 12 months |
| **Searching orders is instant** | searching the order list (by tracking number, receipt, customer or phone) now answers in a few milliseconds instead of ~75 ms — the same orders |
| **Goods in transit are counted per product** | the system now counts, per product, the units on their way between your warehouses (and their value) — ready for the product screens once you've picked where it shows |
| **Products show goods in transit** | the product screens show the units on their way between your warehouses — a Dalam transfer tile, a line on the phone and on the product page, and a list column while anything is on its way |
| **The expiring-batches count ignores empty batches** | the warehouse batch list's "expiring within 30 days" now counts only batches that still have units; and the old supplier tables are gone |
| **A warehouse's product links name their owner** | each record of which products a warehouse handles now names the team that owns the product — nothing visible changes |
| **Expiry dates are recorded and shown** | the warehouse can type the expiry date off the box when accepting a restock; the batch list's "expiring within 30 days" then shows those batches with their racks, and your product page shows each batch's expiry ("20 hari lagi") |

## 2026-11-14 · a faster full test run, transfers on a phone, product filters

| What shipped | What it means for a person |
| --- | --- |
| **The long test run is about twice as fast** | the full browser test run now uses three workers, each with its own copy of the test database — about 16 minutes instead of 35 |
| **Transfers read well on a phone** | both transfer lists show one card per transfer on a phone, the tabs slide instead of piling up, and the warehouse can Process / Ship / Accept from the card; the warehouse table now says who opened each transfer |
| **The product list filters by lock and stock age** | the Lock filter (open, minimum set, always locked, locked now) and the Stock age filter (30, 60, 90+ days) on Products now really narrow the list — they used to keep the pick and show everything |
| **Discover shows real stock and prices** | another team's cards on Discover now show their real ready stock, stock on its way and cross price (no more samples), the lock badge says Terkunci when stock is under the minimum, and the Kunci filter (Terbuka / Terkunci) really narrows |
| **Every Discover filter works** | Discover's warehouse, ready-stock, cross-price and category filters now really narrow the products (picking a warehouse also shows that warehouse's stock and price on the cards), and a product's Discover page shows the same real figures as its card |
| **The supplier list filters by warehouse** | picking a warehouse on Suppliers (and Discover › Suppliers) now keeps only the suppliers whose goods were received there; their sold and ready figures stay their whole totals |
| **A restock from several suppliers counts for each** | a restock whose lines come from different suppliers now counts each line for its own supplier — before, it counted for none — and every supplier now remembers which products it delivered (shown on its Produk tab next) |
| **A supplier's Products tab is real** | a supplier's Products tab (on My Supplier and Discover) now lists the products it really delivered — with the store, last bought, sold and ready — and Export gives that list as a file |
| **A supplier's warehouse chip narrows its tabs** | on a supplier's page, picking a warehouse chip now narrows the Stores and Products tabs (and their exports) to what was received at that warehouse, with that warehouse's sold and ready; only the Statistics tab doesn't narrow yet |
| **A supplier's Statistics narrow by warehouse too** | the Statistics tab on a supplier's page now follows the warehouse chip like the other tabs — every supplier page control is now real, with no ⚠ left |
| **The Supplier Report downloads faster** | exporting a year's Supplier Report for 2,000 suppliers takes about 0.3 s instead of 1.2 s; the file is the same |

## 2026-11-13 · wrong stock-in correction, batch history racks

| What shipped | What it means for a person |
| --- | --- |
| **A miscounted box can be corrected** | the receiving warehouse's Owner or Admin uses *Koreksi Jumlah Terima* on an accepted restock or transfer: the real count and a reason; units out become missing at the door (the seller bears them, at the batch price), units in go into the same batch; Analytic and the supplier figures move on that day |
| **Batch history names the rack** | a batch's history says which rack each movement used instead of *Unplaced*; the restock page's products table no longer scrolls sideways on a wide screen |
| **The restock pages fit any desktop** | with the sidebar open or closed, the products table never scrolls sideways — the delivery card moves below it when there is no room beside |
| **Testing is measured** | `san test measure` says what changed since the last green full run and whether the long tests are due; small changes run only the affected tests and a 1½-minute smoke set; the 35-minute full run waits for your yes and runs on a copy so work goes on |
| **Tests no longer trip over each other** | four test files that counted every team's orders, accounts, expenses and debts now count only their own, so a new test can no longer break them by running first |
| **The draft tests keep to their own team** | the order-draft test no longer counts or deletes other tests' drafts |

## 2026-11-12 · Root badge in lists, Recorded by, Koreksi Harga, inventory metrics, shelves in units, refold

| What shipped | What it means for a person |
| --- | --- |
| **Root's restocks and transfers are marked in the lists too** | a restock or transfer Root opened inside a team shows *by Root team* beside its creator on the lists, not only on its timeline |
| **Team Balance names who recorded each line** | the ledger and payments show *Recorded by* (a line on phones), with *by Root team* when Root paid or accepted from outside the team |
| **A wrong batch price can be corrected** | the owning team's Owner or Admin uses *Koreksi Harga* on a product's batch: new price above Rp 0, a reason, what changes shown first; the warehouse sees *Harga dikoreksi* in the batch history; units already sold, lost or moved keep their price; a big product's stock history went from 12.5 s to 19 ms |
| **Analytic reads the stock** | four new Inventory metrics — *Restock*, *Transfer* (sent, received, in transit), *Returned stock*, *Ready stock* (on hand at each day's end) — with Lost stock's filters; a warehouse sees units only on the first three; switching a grouping no longer crashes the page |
| **A shelf shows the warehouse units only** | on a rack page a warehouse's staff see what sits there and how many — no price per piece, no value; root still sees both |
| **Small fixes** | the rack page no longer flashes back to loading after a sample or move; the daily statement says *Order fees* instead of *Handling fees*, and *Ongkir COD* for the courier's money |
| **A wrong report day can be rebuilt** | when a day on Analytic's order figures or a supplier's restock / sales figures is short because an event was lost, an operator rebuilds that one day from the history with `san report refold` — dry run first, safe to run twice |

## 2026-11-11 · the return warehouse rule, download cleanup, the Root team badge

| What shipped | What it means for a person |
| --- | --- |
| **No order without a return warehouse** | a team must set its return warehouse before it can create an order (form or draft); the form says which team and where to set it; dev teams 14 and 91 return to Dev Warehouse, 89 to Jakarta Warehouse |
| **Old downloads clean themselves up** | merged label PDFs and exports are deleted after 7 days by a daily sweep (uploads never); a phone photo of a label prints the right way up; the order page reads *Platform total* instead of a raw key; an unused warehouse product list is gone |
| **A team sees what Root did inside it** | wherever a screen says who did something — orders, timelines, stock history, expenses, settlement entries, imports, the member and limit logs — Root or the System Administrator acting inside a team shows by name with a green *by Root team* badge; Expenses gained a *Recorded by* column |

## 2026-11-09 · Jakarta days, the warehouse order list, returns

| What shipped | What it means for a person |
| --- | --- |
| **Every date range is the Jakarta day** | lists, reports, Analytic and the date picker cut days at Jakarta's midnight, wherever the reader is |
| **The new warehouse order list is live** | the old system's columns and a *Returns* tab; *Scan Label* opens the order's pick page, and *Set Picked* only comes after every item is scanned; labels print together as one PDF from the bulk bar |
| **Returns go back on the shelf** | the team's return warehouse accepts a returned parcel on a page: racks for the sound units, broken and missing counted with a note — those are the seller's, named for customer service to claim; stock comes back at its original price and expiry |

## 2026-11-07 · Team Balance accepted, supplier figures, shop entries, exports

| What shipped | What it means for a person |
| --- | --- |
| **Team Balance passed your review** | desktop and phone accepted; the pair page opens on **All** — the whole running ledger; only the team that owes can record a payment |
| **Team Balance filters search everything** | the list's search finds a team by name or code past the first page; the pair's date range and tabs read the whole history, not only what was loaded |
| **Supplier figures are real** | *Terjual* and *Siap* with their last order and restock dates, per store and per warehouse, on the supplier pages and Discover — every selling team's goods; a cancel takes its sale back. *Penjualan* is the real selling value on the order's day, and the Terjual / Siap pills filter the list |
| **A shop's own settlement rows have a page** | *Entri Toko* lists withdrawals, adjustments, shop fees and lines that found no order, each with the statement it came from; a wrong one is reversed in place. The report's shop rows open it |
| **Ekspor gives a real file** | the supplier Toko and Statistik tabs, the Supplier Report and the Account Report download an .xlsx of everything the screen shows as filtered — every page, exact money |

## 2026-11-06 · closed shops, the courier and addresses, drafts, expense figures

| What shipped | What it means for a person |
| --- | --- |
| **A shop is closed, never deleted** | **Close** and **Reopen** replace Delete; a closed shop takes no new orders, keeps importing statements, settlement, accounts and expenses, and its access stays editable; its code is freed, and reopening is refused while another open shop holds it. Report filters still offer it, badged *Closed* |
| **Every order names its courier** | the courier is a real link to the catalogue; the form marks it required and holds **Create** until one is picked |
| **Addresses are names, and drafts open ready to check** | an order's and a draft's address are kept as names; a draft opens with the marketplace's address shown, the regions pre-filled when they match exactly one place, everything editable |
| **Drafts are Ready without mapping** | a draft keeps no product mapping (lines are mapped at Create); *Ready* means shop, warehouse, customer, address and courier are filled |
| **Expense figures name their people** | Analytic's *Created by* lists who typed or corrected an expense; a stock loss lands on the Jakarta day |

## 2026-11-05 · stock never stuck, accounts checked, Analytic figures, shop access

| What shipped | What it means for a person |
| --- | --- |
| **A failed order never keeps the stock** | every Create carries its own key; if the order isn't saved the stock goes back, and a cancel returns it by event even behind a running count |
| **The order form waits safely** | while Create waits the form locks; a dropped connection shows *No answer* with **Try Again**, which first checks whether the first try landed |
| **A ref used before is warned** | the form names the order or draft that already has it — a colleague's draft without a link |
| **The right account pays** | restocks and expenses only from the team's active operational accounts; a transfer from any active one; *stock loss* can't be typed by hand |
| **Analytic gained real figures** | **Warehouse fee** (a cancel takes it back on its day; a warehouse sees what it earned), a **Finance** category (account changes and change types, filtered by account, a year in 11 ms instead of 1.5 s), **Lost stock** (count shortages and adjustments, at batch price); product and supplier filters search real items |
| **Only the shops you were given** | placing or pushing an order checks the person's shop grant; a closed shop still imports its old statements. `san shop grant-current-cs` gives today's CS their team's shops — **run it at release** |
| **Sorting by Total works** | *Total* is what the order cost the seller; *Platform total* sorts what the buyer paid |
| **A transfer's label photo opens for every side** | the sending warehouse, the receiving one and the seller |
| **A stuck stock release is replayed** | `san pubsub releases list / replay` finds a dead-lettered release and gives the stock back, safely twice |
| **Orders missing a settlement account can be found** | each order records when its account opened; the order list shows a *No settlement account* badge and a *Settlement not opened* filter |
| **Dialogs fit the desktop** | seven dialogs stop filling the screen |
| **Two imports racing one key get a clear answer** | the loser reads *this key belongs to another account*, never a server error |

**Next:** an expense report on Analytic, returns back onto the shelf (waits on `return.md`).

## 2026-11-04 · table mirroring — finding what changed in the old system

| What shipped | What it means for a person |
| --- | --- |
| **A package that finds every changed row in the old system's database** | the migration job can ask *"what is new, edited or deleted in `users` since last time?"* and copy only that into the new system, on a schedule. Nothing uses it yet — the job that copies is the next step |
| **It refuses to wipe the copy by accident** | if a run finds more than 50 rows AND more than 10% of a table gone at once (a table caught half-empty during maintenance), it sends nothing and says so; an operator lets a real purge through by raising the limit once |
| **Two jobs can't run over each other** | a run that starts while the previous one is still going skips that table and says *still running* |

**Next:** the scheduled job that copies the old system's tables into the new one.

## 2026-11-04 (afternoon) · the backlog's bugs, money into accounts, expenses, returns

| What shipped | What it means for a person |
| --- | --- |
| **Saving your profile keeps your email and phone** | it used to blank them, which broke the phone password reset |
| **Shop access goes only to active team members** | a non-member, a suspended or an erased person is refused, and the picker no longer offers them |
| **The admin team's Admin can no longer look up any account** | the exact search stays with the people who manage members |
| **A warehouse opens the labels it needs** | an order's label from the order page, and a restock's label photo at its door — checked against the warehouse, nothing shared |
| **Statement money never lands on a guessed order** | two live orders on one marketplace ref post to the shop, marked "several orders" with both ids |
| **Analytic's "Created by" works for everyone who reads it** | it lists the people on the figures, not a system-wide search |
| **Money reaches the accounts** | restock payments, a transfer's shipping and every expense leave the account that paid; edits post the difference, cancels give it back; a transfer's courier fee is owed in the team balance |
| **Expenses name the account that paid** | *Paid from* is required; only Ads names a shop, and must; corrections follow the original's account; a phone layout; dates in WIB |
| **A warehouse receives a return by scanning** | *Receive a Return* finds the order by ref or tracking number, forces it to return if needed, then accepts it |
| **Every allowed order move has a button** | Mark as Problem, Mark as Lost, Return Goods where the rules allow them |
| **Smaller fixes** | shop filters work; the drafts Ready count covers every page; erased people read "Former user #57"; errors read as sentences; stale "not built" marks removed |
| **One ranked backlog** | [backlog.md](backlog.md), re-ranked after each slice |

**Next:** the backlog's Tier 3 — a duplicate-ref warning on the order form, then stock that stays taken when an order fails.

## 2026-11-04 · inventory — the count locks, found stock, a warehouse's Products; the backlog

| What shipped | What it means for a person |
| --- | --- |
| **A count stops sales, cancels and moves on what it counts** | while a rack is counted, an order or transfer cannot take from it, and a cancel or rollback says *"being counted in count #12"*; the order stays pending until the count ends. A rack a count holds cannot be deleted |
| **Found stock waits for the Owner or Admin** | staff report extra units they found; an Owner or Admin who is not the reporter approves or rejects it under *Inventories ▸ Found Stock*. The reporter can withdraw it, and a finished count settles what it counted |
| **A warehouse picks only what it has held** | the product pickers on warehouse screens offer the products that have stock history in that building, archived ones labelled |
| **A warehouse's Products is what it holds** | the Products menu of a warehouse lists what is on its shelves, and the product page opens for warehouse staff |
| **One ranked list of what is incomplete** | [backlog.md](backlog.md) ranks every unfinished feature, screen, API, event and statistic, and is re-ranked after each slice. Top of it now: six bugs, starting with *saving your profile wipes your email and phone* |

**Next:** the backlog's Tier 1 bugs.

## 2026-11-02 · every decided item built

| What shipped | What it means for a person |
| --- | --- |
| **An expense can be corrected** | a wrong expense gets an adjustment beside it instead of being edited away; the day's total shows the net |
| **Reports refuse more than a year, and say how fresh they are** | the Analytic, settlement and supplier reports stop a range over a year, and read *"As of 14:05 WIB"* |
| **A product is archived, or deleted only if nothing used it** | a used product moves to the Archived tab; one that was never sold or stocked can be deleted |
| **Product codes come from the team's code** | every code reads `<team code>-<part>` |
| **A warehouse records its holidays** | the warehouse page takes closures; the order form warns *"Closed for Idul Fitri — handled from 7 Apr"*, and the order is still created |
| **A recount that finds fewer units charges like a lost unit** | the warehouse's loss is booked and it owes the seller the cost — recording it as a recount no longer avoids that |
| **A creditor can ask to be paid** | *Request Payment* on the pair detail; the debtor sees *"Gudang Bekasi asks you to pay Rp 700.000"*. Nothing moves until they pay |
| **ChatGPT and Claude can read the business** | a person connects an AI agent by URL, picks one team and names it; the agent only reads, for 90 days, and is revoked from Profile. The owner decides whether CS and staff may connect, and sees every connection |
| **The platform's writes inside a team are marked** | when Root or the Administrator acts in a team they are not in, the record says so — orders, stock, expenses, balances, documents |
| **The admin team can watch any team, read-only** | it picks a team under *All teams*, sees its screens under a *Monitoring — read-only* strip, and every write is hidden and refused |
| **A returned parcel is accepted** | the warehouse holding it accepts the return, enters what the courier asked at the door (owed back by the seller), notes missing units, and gets the labels to print for borrowed lines. ⚠ The units do not go back on the shelf until the return's stock design exists |
| **The real stock count** | a count session over all racks, a team, a product or a rack: staff count blind, then see the difference and give reasons; a second person finalizes; losses go to a register the warehouse owes the seller for, and a later surplus claims them back. The old one-rack count is gone |

**Open:** four stock-count questions the build raised ([biggest_question.md](../biggest_question.md)).

 · order — drafts, tracking number, warehouse fee

**The order context has no open question left**, apart from the product barcode you parked.

| What shipped | What it means for a person |
| --- | --- |
| **Promote places a draft exactly like the order form** | a draft becomes an order through the same create, with the same checks. Promote sends what is on screen, so an unsaved edit is not lost, and the receipt, tracking number and note now reach the order. A draft can only be promoted once |
| **The marketplace order number is required** | on the form, on the draft page and on the server. The form no longer has Save as Draft; drafts arrive from the marketplace app |
| **Every time is Jakarta time** | dates show in WIB wherever they are read, and table cells use the short form (`29 Okt 13:05`) |
| **Edit Resi works** | the selling team changes the tracking number, the label file or both until the parcel is handed to the courier. Each change is a note on the order naming the old and the new |
| **The warehouse fee is what gets charged** | the balance now charges each order the fee the warehouse priced it at, not the old flat fee from Credit Terms |
| **The order figures are on the Analytic screen** | Analytic is in the menu now. Orders created, cancelled, returned, arrived back and lost — counted on the day each happened, by shop, seller, warehouse, person or period. A warehouse sees the counts of the orders it ships, never the seller's money. The other metrics on that screen are still sample figures, and say so |
| **Credit Terms is the limit only** | the old flat fee field is gone from Credit Terms and from the pair's terms tab — the warehouse fee rollout is finished. Past changes to the flat fee stay in the change log |

**Checked:** unit tests, two people editing at once and an edit racing the handover (one result each time), 1 545 of
1 546 component stories (the one is a known slow-machine flake), and the orders e2e.

**Next:** both of your questions on the order figures are answered — the metric ids stay, and the orders placed before the figures existed are not filled in, since this is still development. Up next: settlement on the Analytic screen. Its figures are already counted; it needs its two reads.
The order import waits on one export file from each marketplace you use.
<sub>agent detail: [order/context.md](order/context.md) · [teams/warehouse/context.md](teams/warehouse/context.md)</sub>

## 2026-10-21 · order lifecycle

**Orders now move through the eleven statuses the business uses**, from *pending* to *completed*, *problem*, *lost* or
*return*, instead of the old six. Every plain move is one action for any number of orders: a crew scanning 30 parcels
at the van moves the 28 that are ready and is told why the other two did not move.

| What shipped | What it means for a person |
| --- | --- |
| **One status move** for the warehouse and customer service | confirm, pick, hand over, hand back with a reason, shipped, completed, problem, lost and forced return are all one action. Each order says whether it moved and, if not, why |
| **One tab per status** on the order lists | an order is found under the status it is actually in |
| **Root sees every team's orders** | the platform owner can look across all teams without switching |
| **Settlement opens from the order event** | an order's settlement account appears a moment after the order. The order no longer waits on settlement to be created |
| **Return warehouse setting** (Settings → Return Warehouse) | a selling team names where its returns are received. Nothing requires it yet |

**Checked:** unit tests, all 1 405 component stories, and the orders, statement and settlement e2e. Two people moving
the same order at once was tested: exactly one move lands.

**Waiting on you:**
1. ✅ *Decided and built the same day:* moving many orders now saves them together — 200 orders in 11 ms instead of
   a quarter of a second ([audit](../../audits/services/selling_service/performances/OrderStatusChange.md)).
2. ✅ *Decided the same day:* picked is sky, shipping cyan, return red, and return completed takes your pink of *Retur Diterima*.
3. ✅ *Decided the same day:* every selling team sets its own return warehouse on Settings — nothing is filled in for
   them. Orders start requiring one once every team has set it, and the Teams list badges the teams still missing one.

**Later the same day:** the order lists lost six of their 'not implemented' marks.

| What shipped | What it means for a person |
| --- | --- |
| **Export** on both order lists | the list downloads as a spreadsheet, exactly the rows on screen (or the ticked ones on the warehouse list) |
| **Marketplace, seller and courier filters** | they now narrow the list. They were on screen before but did nothing |
| **The warehouse row's shop and unit count** | real now; before they were sample values |
| **Each timeline step says which side did it** | Warehouse or Seller, on every row of an order's timeline |

The seller list has 10 parts still waiting and the warehouse list 6; each needs a decision or a bigger piece (the fee).

**And then:** files download under their real names (an export is `orders-….xlsx`, not a storage code), and the **warehouse fee** got its first of five steps — each warehouse can now set what it charges per order (a percent with a floor and an optional cap) on its Settings. Nothing charges from it yet; orders keep paying the old flat fee until step 4. Detail: [teams/warehouse/context.md](teams/warehouse/context.md).

**2026-10-22:** six more marks gone from the seller's order list — it is down to 4.

| What shipped | What it means for a person |
| --- | --- |
| **The tracking number is kept** | the number typed on the order form is saved, shows on both order lists, the order page and the export, and the search finds an order by it |
| **The warehouse filter works** | picking a warehouse on the seller list narrows the rows and the counts |
| **The status date is real** | under a status tab, each row says when the order got there |
| **The warehouse fee is real** | each new order is priced by its warehouse and keeps that fee; the order form shows it before you save. A warehouse that never set its fee cannot take orders, and the form says so |
| **The summary's figures are real** | items, units per order, purchase value and margin come from the server |

Behind it, steps 2 and 3 of the warehouse fee: each warehouse's old flat fee became its rate (the same amount), and orders now freeze the fee. The ledger still charges the old flat fee until step 4. ⚠ In the dev database only Dev Warehouse had a flat fee, so the other warehouses there refuse orders until they set one.

Still waiting on the seller list: the import's file, the marketplace's order date and the ship-by deadline (you added both fields today), and the withdrawal figure.

**Later the same day:** the marketplace's two dates are real, so the seller list is down to **2** marks — the import (Q19) and the withdrawal (Q20), both waiting on your answer.

| What shipped | What it means for a person |
| --- | --- |
| **The marketplace order date** | every new order must have it — the order form will not create without it, and a draft cannot be promoted without it. It shows on both lists, the order page and the export |
| **The ship-by deadline** | the marketplace's own "kirim sebelum", optional. When set it colours the row: overdue, under 6 hours, under 24 hours |
| **The date filter switch** | the order list's date filter reads either *Dibuat* (the default) or *Tgl MP* |

Orders placed before today have neither date, so they show nothing there and never match a *Tgl MP* filter.

Detail: [order/context.md](order/context.md).

---

## 2026-08-31 · baseline

**The first entry is a baseline, not a slice.** Scopes were assigned today, and the work predates
them — **all 389 commits in this repository are from this machine**, so everything below was built
here, including the parts now assigned to Toni. This entry states where the whole system stands;
every entry after it covers one finished slice.

### Where each area stands

| Area | State | What a person can do with it today |
| --- | --- | --- |
| **Team Balance** | ✅ **accepted 2026-11-07** (desktop and phone) | Two teams can owe each other and settle up: every pair has two mirrored balances, six kinds of event move them, and a debt above the limit stops the debtor ordering. A payment carries **proof the creditor can open**; only the team that owes records it, and the creditor accepts (final) or rejects. Credit limits have a change log — who moved a limit, when, and why |
| **Order Settlement** | ✅ **done, design accepted** | What a marketplace order *actually* paid out — the fees, the deductions, the next-day adjustments — recorded per order, typed in by hand or posted by an external service |
| **Orders** | ⚠ built, never design-reviewed | Record an order, keep it as a draft and promote it, then confirm → pick → pack → ship. Shops and shop members are managed |
| **Users & Roles** | ⚠ built, never design-reviewed | Log in, reset a password by OTP, hold a different role in each team. The permission rule for every screen is declared on the request itself, so it cannot drift from the code |
| **Support** — documents, regions, courier catalogue, expenses | ⚠ built, never design-reviewed | Upload and share a document, resolve an address or postcode, pick a courier, record a cost like electricity or ads |

```mermaid
flowchart LR
  s["Order Settlement"] -->|"✅ accepted"| done["done"]
  b["Team Balance"] -->|"✅ accepted 2026-11-07"| done
  o["Orders · Users · Support"] -->|"⚠ built before it was designed"| gate2["no design pass yet"]
```

### ✅ The balance screens are reviewed

You accepted the Team Balance screens on 2026-11-07 — desktop
([the-team-balance-screens-are-accepted](../technical/balance/team_balance_design_decision.md#the-team-balance-screens-are-accepted))
and phone ([the-team-balance-phone-layout-is-accepted](../technical/balance/team_balance_design_decision.md#the-team-balance-phone-layout-is-accepted)).
The `design_accept` gate is passed. Still open there: the warehouse daily statement's old words (#35).

### What is honest about the rest

**Most of this was built before it was designed** — that is recorded, not hidden, in
[the balance state report](balance/context.md). It is why *Orders* carries **13 open questions**, the
most of any area, and why the top of [biggest_question.md](../biggest_question.md) is about orders and
money rather than about screens.

### Evidence

The last recorded run had the **e2e suite green** (`6ae4d55`, 2026-08-31), with unit, integration and
end-to-end passing together for the first time. Two concurrency audits are written up in
[audits/](../../audits/). Detail per area is in the context files beside this one —
[balance](balance/context.md), [settlement](settlement/context.md).

### Next

1. ~~Get the balance screens previewed~~ — ✅ accepted 2026-11-07.
2. ~~Wire settlement into order creation~~ — ✅ done: settlement opens and cancels each sale from `OrderPlaced` / `OrderCancelled` ([settlement/context.md](settlement/context.md)).
3. ~~Decide who owns the ledger~~ — ✅ yours ([heri-owns-the-ledger-area](../business/project/member_decision.md#heri-owns-the-ledger-area)); there is still no central book ([ledger-is-retired-as-a-context](../business/project/member_decision.md#ledger-is-retired-as-a-context)).
