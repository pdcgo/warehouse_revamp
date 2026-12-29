# Decisions — Laporan Keuangan (financial report)

The owner's decisions about the **financial report** — *Laporan Keuangan*: a team's **Laba Rugi** (income statement)
and **Neraca** (balance sheet). **Append-only** (RULE 12).

| decision | what it decided |
| --- | --- |
| [the-financial-report-is-laba-rugi-and-neraca](#the-financial-report-is-laba-rugi-and-neraca) | a **Laporan Keuangan** page: Laba Rugi and Neraca in SAK EMKM's layout, each line read from the service that owns it (no central book); Laporan Akun stays the cash-flow view — mock first |
| [a-neraca-that-does-not-balance-shows-its-selisih](#a-neraca-that-does-not-balance-shows-its-selisih) | a Neraca that does not balance is shown with a **Selisih** line under Ekuitas — never hidden in Modal, never withheld |
| [the-financial-report-prototype-is-accepted](#the-financial-report-prototype-is-accepted) | the #449 prototype is the live page's spec as pictured (01–18) and its README's *As drawn* 1–20; the not-drawn points are ⚠ my spec |
| [the-financial-report-has-a-harian-tab](#the-financial-report-has-a-harian-tab) | 🔄 REVERSED by harian-is-a-period-beside-bulanan-and-tahunan — was: a third tab **Harian** — one row per day of the month, the Laba Rugi's subtotals as columns, both team types; the selling team's daily report is back and the warehouse's old Laporan moves into it — mock first |
| [harian-is-a-period-beside-bulanan-and-tahunan](#harian-is-a-period-beside-bulanan-and-tahunan) | **Harian** is a period beside Bulanan and Tahunan — one day's Laba Rugi and Neraca beside the day before; tabs stay Laba Rugi · Neraca; no table of days; the warehouse's Laporan stays. Reverses the Harian tab |

---

## the-financial-report-is-laba-rugi-and-neraca

> Owner, in chat (2026-12-14): *"lets discuss about financial report"* · *"we create mock first"* · *"i dont know
> the name, its related about neraca, laporan laba rugi in indonesia, what is it ?"* — then *"A"* to *"Which statements
> should the mock cover? A (recommended): Laba Rugi and Neraca on one Laporan Keuangan page, following SAK EMKM's
> layout, with Laporan Akun linked as the cash flow view · B: Laba Rugi only for now, Neraca after its mock is
> accepted · C: the full SAK set — Laba Rugi, Neraca, Perubahan Modal and Arus Kas."* As recommended.

**The verdict.** A team gets a **Laporan Keuangan** (financial statements) page holding its **Laba Rugi** (income
statement) and its **Neraca** (balance sheet), under the headings of **SAK EMKM** — the Indonesian accounting standard
for micro, small and medium businesses (*SAK* = *Standar Akuntansi Keuangan*, set by IAI). Perubahan Modal and Arus Kas
are not part of it: the existing **Laporan Akun** ([acceptance](../../acceptances/financial_account/report.md)) stays
the cash-flow view, and the page links to it. **Mock first** — a Storybook prototype for his accept before any server
read or live screen.

⚠ **My spec — not asked; the prototype draws it and he can change any row.**

| point | my spec | drawn from |
| --- | --- | --- |
| name, place | *Laporan Keuangan*, one page with two tabs, Laba Rugi · Neraca; one new line in the sidebar's **Keuangan** section | [the-sidebar-stays-short](../../technical/frontend/context_decision.md#the-sidebar-stays-short) — one line, not a group |
| who reads it | a selling or warehouse team's **managers** — the Biaya audience, since the statement shows the team's costs; the root team's Root and Administrator for their own money, and a team picked as on the other reports | [a-warehouse-records-its-expenses](../financial_account/context_decision.md#a-warehouse-records-its-expenses) · [the-root-team-manages-its-own-and-every-teams-money](../financial_account/context_decision.md#the-root-team-manages-its-own-and-every-teams-money) |
| the lines — Laba Rugi | Pendapatan (sales, other income) − HPP = **Laba Kotor**; − Beban (marketplace fees, ads, shipping, warehouse fee, operating costs by their groups) = **Laba Bersih** | SAK EMKM; the app's own types |
| the lines — Neraca | **Aset** (Kas & Bank, saldo marketplace, piutang, persediaan) = **Kewajiban** (utang) + **Ekuitas** (modal, laba ditahan, laba periode ini) | SAK EMKM |
| a warehouse team | its own lines — it earns warehouse fees and holds no goods of its own; the mock draws both team types | — |
| where each figure comes from | read from the service that owns it — there is no central book, and the page keeps no copy | [ledger-is-retired-as-a-context](../project/member_decision.md#ledger-is-retired-as-a-context) · [revenue-stays-in-settlement](../financial_account/context_decision.md#revenue-stays-in-settlement) |
| a line with no source yet | drawn, marked *belum ada sumber*, and listed for the owner — never left out silently | — |
| period | Laba Rugi over a period (Bulanan / Tahunan, this month first); Neraca at that period's last day; each beside the period before (SAK shows two periods) | — |
| a line opens its rows | each line links to the page that lists them (Laporan Akun, Biaya, Penyelesaian, Kewajiban, Inventori) | — |
| export | the view as an xlsx | [a-report-export-is-the-whole-view-as-a-file](../../technical/frontend/context_decision.md#a-report-export-is-the-whole-view-as-a-file) |
| ⏸ HELD — a Neraca that does not balance | figures from separate services need not add up; the mock draws a **Selisih** line under Ekuitas showing the gap — asked with pictures (show the gap / hide it / draw no Neraca until it balances) | — |

**Things to know.**
- Two older records touch this and stay as they are: [balance clarify #17](../balance/context_clarify.md) — no screen
  answers *"what did order 1 actually make"* — and [the-daily-report-is-deferred](../balance/context_decision.md#the-daily-report-is-deferred),
  the selling team's daily report, parked.
- SAK, IFRS and SAK EMKM were explained in the same chat; option A carries the SAK EMKM layout.

⛔ Not built — backlog #449 (the prototype), #450 (the server read), #451 (the live page).

🔄 *(2026-12-14)* The mock is accepted as drawn — [the-financial-report-prototype-is-accepted](#the-financial-report-prototype-is-accepted); its ⏸ HELD row is answered by [a-neraca-that-does-not-balance-shows-its-selisih](#a-neraca-that-does-not-balance-shows-its-selisih).

✅ **Built 2026-12-14 (backlog #450 — the server read; the live page is #451).** A new `financial_report_service`, owning no table, answers `FinancialReportIncomeStatement` (Laba Rugi) and `FinancialReportBalanceSheet` (Neraca) for a team, a Bulanan / Tahunan period and the period before. Every line is read live, in-process, from the service that owns it — settlement, expense, liability, selling, inventory, financial_account, team — no central book and no copy. The line-by-line source map and its timing: [the source map](../../services/financial_report_service/rpc.md#the-source-map). Who reads it, as the *who reads it* row: a selling or warehouse team's owner and admin, the root team's Root and Administrator (their own team and any team), the admin team's monitor (read-only, in a selling or warehouse team); every other role is refused — a role × team-type matrix test pins it. The three *belum ada sumber* lines (Admin & komisi, Saldo marketplace, Utang pemasok & luar) are sent marked `no_source` and counted 0.

✅ **Built 2026-12-15 (backlog #451 — the live page).** Laporan Keuangan is live at `/financial-report`, the first line of the sidebar's Keuangan (above Kewajiban, live since #448) and of the phone's More sheet, for the Biaya audience — a selling or warehouse team's managers, the root team's Root and Administrator (and the admin team's monitor, whom `isTeamManager` counts and the read admits); a member sees no line. The page is #449's accepted view, unchanged in look, fed by #450's read: only the OPEN tab's statement is read (the Neraca, the heavy read, only on its tab), the figures as the server sent them, totals included. The tab and the period live in the address (`?tab=` `?grain=` `?range=`). Each line links to its rows' page; Unduh writes the open tab as an xlsx in the browser. Under the root team it is one of the money family's screens (RootTeamScope, `ROOT_MONEY_SCOPE`): its own statement by default, a picked team's after a pick. The live build's defaults: [the-financial-report-prototype-is-accepted](#the-financial-report-prototype-is-accepted).

🔄 *(2026-12-15)* A third tab, **Harian** (one row per day), joins Laba Rugi and Neraca — [the-financial-report-has-a-harian-tab](#the-financial-report-has-a-harian-tab).

🔄 *(2026-12-15, later)* Not a tab: **Harian** is a period beside Bulanan and Tahunan — [harian-is-a-period-beside-bulanan-and-tahunan](#harian-is-a-period-beside-bulanan-and-tahunan).

🔄 *(2026-12-21, #504)* **Biaya marketplace takes the order-create deductions.** Owner **"A"**: for an order pushed with the marketplace's breakdown, Penjualan counts its subtotal and Biaya marketplace the deductions the marketplace named, so its profit is what it pays out (Order C: 100.000 − 12.000 = 88.000) — [an-order-carries-its-marketplace-deductions](../settlement/context_decision.md#an-order-carries-its-marketplace-deductions). This widens the Laba Rugi's *marketplace fees* above (Beban). ✅ Built 2026-12-21 (the tester tests it next): settlement's `SettlementDeductionTotal`, read beside its metric, added into `BIAYA_MARKETPLACE` ([the source map](../../services/financial_report_service/rpc.md#laba-rugi--over-the-periods-window)).

---

## a-neraca-that-does-not-balance-shows-its-selisih

> Owner, in chat (2026-12-14): *"A"* — to *"What should the page do when the Neraca doesn't balance? A (recommended),
> picture 06: show the gap as an amber Selisih line under Ekuitas, with a one-line reason · B, picture 07: hide it — Modal
> absorbs the gap, so the Neraca always balances, but the check is lost · C, picture 08: show no Neraca until it
> balances."* As recommended. Answers the ⏸ HELD row of
> [the-financial-report-is-laba-rugi-and-neraca](#the-financial-report-is-laba-rugi-and-neraca).

**The verdict.** When Aset ≠ Kewajiban + Ekuitas, the Neraca is still shown, with a **Selisih** line under Ekuitas
carrying the difference and one line saying why (figures from separate services do not meet yet — e.g. the
marketplace balance and its admin fees are not recorded). Jumlah Kewajiban dan Ekuitas equals Jumlah Aset only with it.
Modal is never stretched to hide the gap, and the Neraca is never withheld for it.

| | |
| --- | --- |
| the line | *Selisih*, last under EKUITAS, amber ground, its figure in both columns; absent when the two sides meet |
| its sign | Aset − (Kewajiban + Ekuitas): positive when Aset is over, negative written as the app writes one |
| Modal | read, never derived: setoran modal − prive + the accounts' opening balances (#449's README default 15, part of the mock's accept) |
| the export | the Selisih line is a row of the xlsx like any other |
| why it matters | the gap is the check: on a real team it is mostly the opening balances, the unread marketplace wallet, restocks in flight and reconcile adjustments (listed in #449's source map; #450 restates it in the repo) |

As drawn: [#449](../../development_state/backlog.md) picture 06. ⛔ Not built — backlog #450 (the read computes it), #451 (the page).

✅ **Built 2026-12-14 (backlog #450 — the read computes it; #451 draws it).** Every Neraca carries `SELISIH` = Jumlah Aset − (Jumlah Kewajiban + Jumlah Ekuitas) — 0 when the sides meet — and Jumlah Kewajiban dan Ekuitas includes it; Modal is read (setoran − prive + the accounts' opening balances), never stretched. The causes, restated in the repo: [why a Neraca can show a Selisih](../../services/financial_report_service/rpc.md#why-a-neraca-can-show-a-selisih).

🔄 *(2026-12-14, #450)* The *why it matters* row's *"mostly the opening balances"* does not hold: this entry's own Modal row puts the accounts' opening balances INTO Modal, so they open no gap. What remains is listed at the link above — among them the unread marketplace wallet, restocks in flight, reconcile adjustments, and goods sold for another team (the owning team's markup reaches its Piutang antar tim but no Laba Rugi line).

✅ **Built 2026-12-15 (backlog #451 — the page draws it).** The Selisih line is drawn last under Ekuitas, amber, its figure in both columns and its one line of why, whenever either column has a gap, and is a row of the Unduh file like any other; a balanced Neraca draws none. Options B and C of the prototype are gone from the code.

🔄 *(2026-12-28)* **Modal also holds the created batches** — [the-selling-owner-creates-a-batch](../inventory/batch_decision.md#the-selling-owner-creates-a-batch) (point 3): setoran modal − prive + the accounts' opening balances + every created batch's value at its *Terima*. ⛔ Not built.

✅ **Built 2026-12-29 — backlog #560** ([the-selling-owner-creates-a-batch](../inventory/batch_decision.md#the-selling-owner-creates-a-batch), point 3): Modal = setoran − prive + the accounts' opening balances + `InventoryAnalyticService.CreatedBatchValueAsOf` — every created batch's minted value at its *Terima*, corrected by its Koreksi Jumlah Terima (⚠ my spec); a unit its *Terima* claimed for an open loss returns through Piutang antar tim instead. Selisih stays 0 on a created batch (`financial_report_created_batch_acceptance_test.go`).

---

## the-financial-report-prototype-is-accepted

> Owner, in chat (2026-12-14): *"A"* — to *"(#449) accept the rest of the mock? [the table of defaults: menu · who sees it
> · period · layout · warehouse · missing data · Modal · Laba ditahan · each line · Unduh · states] A (recommended):
> accept as drawn — #450 (the server side) starts, then #451 (the live page) · B: change something first — name the
> picture or row · C: more pictures first (e.g. the root team's statement, which isn't drawn)."* As recommended.

**The verdict.** The #449 Storybook prototype is the spec of the live Laporan Keuangan, exactly as pictured in
`D:/hermes/profiles/revamp_dev/accepts/449/` (01–18 AFTER, 90 BEFORE) and its README's *As drawn* list (1–20), with
[a-neraca-that-does-not-balance-shows-its-selisih](#a-neraca-that-does-not-balance-shows-its-selisih) (picture 06).

**As drawn**

| | | picture |
| --- | --- | --- |
| menu | *Laporan Keuangan* (en *Financial Statements*), one flat line FIRST in KEUANGAN, icon `FileChartColumn`; route `/financial-report`; on a phone a flat row of the More sheet right before AKUN KEUANGAN | 10 · 11 · 18 |
| who sees it | a selling or warehouse team's managers (`isTeamManager`) and the root team's Root and Administrator; a member sees no line | — (pinned in `nav.test.ts`) |
| header | the account report's: title, team badge, one line; **Unduh** (xlsx of the open tab, one sheet, both periods; a no-source line an empty cell) on the right; an *Arus kas → Laporan Akun* link | 01 |
| period | Bulanan · Tahunan (the account report's `PeriodGrainPicker`, narrowed) + the app's calendar at its month / year grid; nothing after this month; opens on this month; `?tab=` `?grain=` `?range=` in the address, defaults left out | 14 · 15 |
| two columns | the period and the one before; the Neraca at each one's last day; the earlier column muted; a period before the team existed reads `—` | 01 · 02 · 15 |
| the table | SAK EMKM: muted caps headings, indented lines, bold subtotals with a rule above, the bottom line on a grey ground with a heavy rule above and a double rule below, no row lines; *Nilai dalam Rupiah (Rp)* once; a negative as `−4.621.000` in red | 01–04 |
| selling Laba Rugi | Penjualan · Pendapatan lain-lain − HPP = Laba Kotor − Biaya marketplace (Admin & komisi under it) · Iklan · Ongkos kirim · Biaya gudang · Gaji · Operasional · Lainnya = Laba Bersih; footnote: Penjualan, HPP and Biaya gudang count when the order is placed, Kas when the money moved | 01 |
| warehouse Laba Rugi | Jasa gudang · Pendapatan lain-lain − Gaji · Operasional · Lainnya · Stok hilang/rusak = Laba Bersih; no HPP, no Laba Kotor; courier fees billed back are not income | 03 |
| selling Neraca | Kas & Bank · Saldo marketplace · Piutang (antar tim, marketplace) · Persediaan = Utang (antar tim, pemasok & luar) + Modal + Laba ditahan + Laba periode ini (+ Selisih) | 02 |
| warehouse Neraca | Kas & Bank · Piutang antar tim = Utang antar tim + Modal + Laba ditahan + Laba periode ini (+ Selisih); no Persediaan, footnoted | 04 |
| no source yet | Saldo marketplace, Admin & komisi, Utang pemasok & luar: marked *belum ada sumber* in both columns with an explanation on hover, counted as 0, no link | 05 |
| Modal | setoran modal − prive + the accounts' opening balances | 02 |
| Laba ditahan | every earlier period's Laba Bersih, summed | 02 |
| a line opens its rows | the whole line, its name a real link, hint *Buka <page> — <period>* (*posisi hari ini* for a page holding a position); targets as README 14's table | 09 |
| loading · empty | `ListSkeleton` rows under ready period controls · `EmptyHint` *Belum ada catatan keuangan* on both tabs, never zeros; Unduh off | 12 · 13 |
| phone 390 | each line a block, the period's figure right with the earlier one small under it | 16 · 17 |

⚠ **Not drawn — my spec for the live build (he can change any row).**

| | |
| --- | --- |
| the root team's statement | the warehouse's lines without Jasa gudang (README 3); no picture |
| a past day's Piutang · Utang · Piutang marketplace | current-only today: #450 reads them as of the period's last day (the last `balance_after` per pair before it; the marketplace's unpaid sales at it) — the prototype just drew figures |
| Laba ditahan | computed by #450's read (every Laba Rugi line from the team's first day to the period's start), not summed by the page |
| Lainnya | from `by_type` without Prive/Setoran (those are Modal) |
| Ongkos kirim | includes the shipping that posts only on an account (a transfer's, a *Kami bayar* parcel's) with no Biaya record |
| Tahunan on a link to Biaya | Biaya has no year: a year opens its December |
| the shared files | `nav.ts`, `Sidebar.tsx`, `MenuSheet.tsx` and the locales also carry #448's optional prop; #451 merges the two shapes into one `MenuOptions` |

**The files** — 19, in no snapshot yet: worktree `D:/pdcgo/warehouse_revamp_cards/449` and the durable copy
`D:/hermes/profiles/revamp_dev/accepts/449/prototype_files/` (repo paths): `frontend/src/pages/financial-report/**` (FinancialReportView,
components/StatementTable + PeriodPicker, sample.ts with `statementTotals`, period.ts, export.ts, stories/prototype/ —
26 stories) and the optional `financialReport` prop in `layouts/nav.ts` (+ `nav.test.ts`), `layouts/desktop/Sidebar.tsx`,
`layouts/mobile/MenuSheet.tsx`, `i18n/locales/{en,id}.json`.

⛔ Not built — backlog #450 (the server read), #451 (the live page).

✅ **Built 2026-12-14 (backlog #450 — the server half; #451 wires the page to it).** The answer feeds `FinancialReportView` as drawn: the team's type, the two periods (`from`, `to`, `recorded` — `false` draws `—`) and every row of that team type's statement in the drawn order, each `{line, amount, no_source}`; every total comes from ONE function mirroring `statementTotals`.

⚠ **My spec — the build's defaults (not asked; he can change any row).**

| | built |
| --- | --- |
| HPP | the GOODS cost only: Σ the frozen `goods_cost` of the orders placed − cancelled − return-arrived in the period (selling's new `OrderGoodsCostTotal`, on the order metrics' own move rule). The warehouse fee is Biaya gudang alone, counted once — the #449 source map read the orders' `total_cost`, which holds the fee too, so it would have been counted twice |
| Ongkos kirim | the shipping posted only on an account (`FinancialAccountShippingTotal`) + the courier fees the team owes for returns, transfers and *Gudang bayar* parcels. A restock's courier ask is NOT counted: it already sits in the goods' landed price ([the-couriers-ask-is-in-the-unit-price](../product/context_decision.md#the-couriers-ask-is-in-the-unit-price)) |
| Lainnya | the Lainnya group's spending — its net less Prive, Setoran modal and the money-in types; rows recorded before the types existed stay in |
| a past day's Piutang · Utang · Piutang marketplace | as of the END of the period's last day: liability `LiabilityPositionAsOf`, settlement `OrderSettlementAwaitingAsOf` |
| Laba ditahan | every Laba Rugi line from the books' start (`BooksStart`, 2020-01-01) to the day before the period, computed by the read |
| Penjualan's day | settlement's `posted_on` — the order's day in practice; an order imported later counts on its import day |
| the root team | the warehouse's rows without Jasa gudang |
| a team that does not exist | NotFound |
| a burst of readers | each read runs at most 4 source reads at once (`sourcesInFlight`), so readers cannot exhaust the database's connections |

⚠ **Measured heavy — for the owner, nothing built:** a busy selling team's Laba Rugi 0.2 s a month / 2.2 s a year, its Neraca 5–7 s on this machine, mostly cold pages; the fixes (a goods column in the order metrics' daily rows, a dated *Belum cair*, the app-wide connection cap) are in [FinancialReportIncomeStatement.md](../../../audits/services/financial_report_service/performances/FinancialReportIncomeStatement.md) and [FinancialReportBalanceSheet.md](../../../audits/services/financial_report_service/performances/FinancialReportBalanceSheet.md).

✅ **Built 2026-12-15 (backlog #451 — the live page, on #449's files and #450's read).** `frontend/src/pages/financial-report/`: `index.tsx` (the page: the address and the read), `FinancialReportView.tsx` (the accepted view, now fed one statement), `queries.ts` (`useFinancialStatement` — one hook per statement), `statement.ts` (the rows, `statementTotals`, the root team's rows, and `LINE_KEY`, the read's lines → the rows, pinned 1:1 by `statement.test.ts`), `sample.ts` (the made-up book, now only Storybook's: `.storybook/financialReportStub.ts` answers the read from it). The menu line is live in `nav.ts` — #448 went live with no option of its own, so the optional prop is simply gone (no `MenuOptions` at all). Stories: *Pages/Every Team/Financial Report* — the accepted pictures' plays (01–18 but the BEFORE and the HELD B/C) on the live page over the stubbed read, plus the first load answering, only the open tab read, a failed read, and the root team (own statement, a pick).

🔄 *(2026-12-15, #451)* The *shared files* row above (*"#451 merges the two shapes into one `MenuOptions`"*) no longer applies: #448 landed live without its optional prop, so the live line needed no option either.

⚠ **My spec — the live build's defaults (#451; not asked, he can change any row).**

| | built |
| --- | --- |
| the root team's links | read through the root team (its own statement, or a picked team's), a line links only to a page of the money family — Akun, Laporan Akun, Biaya, this page — and carries the pick (`?team=`); Penjualan, Biaya marketplace, HPP, Biaya gudang, Piutang/Utang antar tim, Belum cair, Persediaan and Jasa gudang are drawn WITHOUT a link there, since those pages would read the root team itself |
| the root team's footnotes | its Laba Rugi none (it bills no courier fees); its Neraca only *each column is the balance at its period's last day* |
| a pick on this page | opens this page for the picked team (`ROOT_MONEY_SCOPE`'s home), as Biaya and Laporan Akun do |
| a period change | the figures on screen stay, dimmed by the RefreshOverlay, until the new period answers (`listQuery`, CLAUDE.md rule 10) |
| a read that fails | its reason in red under the period, no statement, no zeros, Unduh off |
| Unduh | written in the browser by `lib/xlsxFile.ts`, as drawn — it stores nothing, so a monitoring reader keeps it |
| the BEFORE picture and HELD B/C | not carried into the live stories; the decision picked A |

🔄 *(2026-12-21, #505)* The *a past day's … Piutang marketplace* rows above: for an order not paid out that carries the marketplace's breakdown, *Piutang marketplace* is what the marketplace will pay — the subtotal + its signed deductions (Order C Rp 88.000, not Rp 100.000), read as settlement `OrderSettlementAwaitingAsOf`'s `total_initial_total + total_deduction_total`; an order without the breakdown counts its sale as before — owner *"A"*, [an-order-carries-its-marketplace-deductions](../settlement/context_decision.md#an-order-carries-its-marketplace-deductions).

---

## the-financial-report-has-a-harian-tab

> Owner, in chat (2026-12-15): *"in financial statements, we also have daily"* — then *"A"* to *"How should
> 'daily' fit into Laporan Keuangan? A (recommended): add a third tab, Harian, with one row per day (Pendapatan, HPP,
> Beban, Laba Bersih) for the chosen month. It covers both team types. A selling team gets its daily report back,
> built on #450's figures. The warehouse's separate Laporan moves into this tab, so there's one place for both · B: add
> Harian as a period beside Bulanan and Tahunan — one day's Laba Rugi beside the day before, and the Neraca at that
> day's end; the warehouse keeps its Laporan as it is · C: both."* As recommended.

**The verdict.** Laporan Keuangan gets a third tab, **Harian**: one row per day of the chosen month, with the Laba Rugi's
subtotals as columns, for a selling and a warehouse team alike. It is the **daily report** — a selling team gets back the
one parked in [the-daily-report-is-deferred](../balance/context_decision.md#the-daily-report-is-deferred), read from the
same owning services as the Laba Rugi; a warehouse's separate *Laporan* (`/statement`) moves into it and is retired, so
a team's money statements are in one place. The periods stay **Bulanan · Tahunan** (option B's one-day period is not
built). **Mock first.**

⚠ **My spec — not asked; the prototype draws it and he can change any row.**

| point | my spec | drawn from |
| --- | --- | --- |
| tabs | Laba Rugi · Neraca · **Harian**, `?tab=harian` | the page's tabs ([the-financial-report-prototype-is-accepted](#the-financial-report-prototype-is-accepted)) |
| its period | a month (the page's Bulanan picker); on Tahunan the tab reads the year's last month that has passed — the prototype draws how the picker acts on the tab | — |
| selling columns | Tanggal · Pendapatan · HPP · Laba Kotor · Beban · Laba Bersih | the Laba Rugi's subtotals |
| warehouse columns | Tanggal · Pendapatan (Biaya pesanan + lain-lain) · Beban · Stok hilang/rusak · Laba Bersih, with **Ongkir COD** shown and not counted — every column today's *Laporan* shows keeps a place | [the-warehouse-statement-says-ongkir-cod](../balance/context_decision.md#the-warehouse-statement-says-ongkir-cod) |
| the total | a **Jumlah** row under the days, equal to the Laba Rugi tab's Bulanan figures for that month — the same lines, summed by day | — |
| a day row | opens to that day's lines (the Laba Rugi's lines, for one day) | — |
| a day with nothing | a row of `0`, not hidden; days after today not drawn; today marked *hari ini (berjalan)* | — |
| who reads it | Laporan Keuangan's audience: a selling or warehouse team's managers, the root team's Root and Administrator — the same managers who read the warehouse's Laporan today | [the-financial-report-is-laba-rugi-and-neraca](#the-financial-report-is-laba-rugi-and-neraca) |
| the old *Laporan* | its menu line removed; `/statement` leads to `/financial-report?tab=harian` on the same month; the page and its `!test` stories deleted in the live card | — |
| export | the tab's view as an xlsx, Jumlah row included | [a-report-export-is-the-whole-view-as-a-file](../../technical/frontend/context_decision.md#a-report-export-is-the-whole-view-as-a-file) |
| still deferred | the daily report's half of the 80% credit warning (technical Q9) — not part of this tab | [the-daily-report-is-deferred](../balance/context_decision.md#the-daily-report-is-deferred) |

⛔ Not built — backlog #454 (the prototype), #455 (the day rows' read), #456 (the live tab; the old Laporan retired).

🔄 *(2026-12-15)* **Reversed the same day** — at the #454 prototype's look the owner: *"no, i mean harian is in group bulanan and tahunan, not tab"*, then *"A"*: Harian is a **period** beside Bulanan and Tahunan (one day's Laba Rugi and Neraca beside the day before), not a tab; no table of days; the warehouse's Laporan **stays** — [harian-is-a-period-beside-bulanan-and-tahunan](#harian-is-a-period-beside-bulanan-and-tahunan). Nothing of this entry was built beyond the #454 prototype, which is redrawn.

---

## harian-is-a-period-beside-bulanan-and-tahunan

> Owner (Heri), in revamp_dev's desktop chat (2026-12-15), shown the #454 prototype (a third tab *Harian*, a row per
> day): *"no, i mean harian is in group bulanan and tahunan, not tab"* — then **"A"** (as recommended) to *"When Harian
> is picked, what does the page show? A (recommended): one day's statement, the same as its siblings — the calendar
> picks a day (never after today; today marked berjalan); Laba Rugi = that day beside the day before, in the Bulanan
> layout; Neraca = the balances at that day's end beside the day before; no table of days; the warehouse keeps its
> Laporan menu as it is (that is where its day-by-day table lives); server: #450's read gains a day period · B: the same
> Harian period, but the warehouse's old Laporan is still removed · C: Harian in the period buttons but still the table
> of days (the calendar picks a month), Neraca without a Harian view"*.

**The verdict.** **Harian** is a **period**, the first of three — **Harian · Bulanan · Tahunan** — not a tab. The tabs
stay **Laba Rugi · Neraca**. On Harian the page is one day's statement: the Laba Rugi of that day beside the day before,
the Neraca at that day's end beside the day before. There is **no table of days** in Laporan Keuangan, and the
warehouse's **Laporan** (`/statement`) **stays** as it is.

```
[ Laba Rugi | Neraca ]
[ Harian | Bulanan | Tahunan ]   [ 📅 15 Des 2026 ]
```

| point | rule |
| --- | --- |
| reverses | [the-financial-report-has-a-harian-tab](#the-financial-report-has-a-harian-tab) — its third tab, its day rows and the old Laporan's retirement |
| the periods | (owner) Harian · Bulanan · Tahunan, Harian first (the shortest, as the account report's `PeriodGrainPicker` orders its grains); ⚠ my spec: the page still opens on Bulanan, this month |
| the day | (owner, A) the calendar at its day grid; nothing after today; today marked *berjalan*; ⚠ my spec: `?grain=day` and `?range=` a day in the address, as the other grains |
| Laba Rugi | (owner, A) the day beside the day before — the Bulanan layout, the same lines, each read for one Jakarta day ([the-liability-day-is-the-jakarta-day](../balance/context_decision.md#the-liability-day-is-the-jakarta-day)) |
| Neraca | (owner, A) at the END of that day, beside the end of the day before — the as-of reads #450 already uses for a period's last day (`LiabilityPositionAsOf`, `OrderSettlementAwaitingAsOf`) |
| the warehouse's Laporan | (owner, A) unchanged — its menu line, `/statement` and its day-by-day table stay |
| the server | ⚠ my spec: #450's `FinancialReportIncomeStatement` / `FinancialReportBalanceSheet` take a DAY grain with the day before as the comparison period — no new read |
| a link to another page | ⚠ my spec: a line's link (Akun, Laporan Akun, Biaya) on Harian opens that page on the same day where it reads days, else on that day's month — the Tahunan rule's sibling |
| the grain picker | ⚠ my spec: the account report's `PeriodGrainPicker` with its `day` grain back (#451 narrowed it to month · year) |
| export | unchanged — the view as an xlsx, the day's two columns |

⛔ Not built — #454 redraws the prototype, #455 the day period on #450's read, #456 the live period.

✅ *(2026-12-15)* **Accepted as drawn** — owner A in revamp_dev's Telegram chat (*"1 a"*), on the #454 redraw: pictures 01–07 in `accepts/454/` and its README *As drawn* 1–17, including the point he was shown — on a day, the Neraca's *Laba periode ini* is that day's own profit. The ⚠ rows above stand as drawn. #455 (the day period on #450's read) and #456 (the live period) build on it.

✅ *(2026-12-15)* **Built — #455, the server's day.** `FinancialReportIncomeStatement` and `FinancialReportBalanceSheet` take `group_by` **DAILY** beside MONTHLY · YEARLY ([`financial_report.proto`](../../../proto/warehouse/financial_report/v1/financial_report.proto) `in: [2, 4, 5]`, [`period.go`](../../../backend/services/financial_report_service/financial_report_v1/period.go)): `from` is the day itself, the comparison the day before (across a month or year boundary); a day after today (Jakarta) is refused InvalidArgument and today is answered as it stands so far; unset stays refused. Every source answers a day as #454's source map said — the Laba Rugi's windows `d..d` / `d−1..d−1`, the Neraca's as-of reads at the end of `d` / `d−1`, Laba ditahan `BooksStart..d−2`: no new RPC, no new source query, the policy unchanged. Proven on #450's seed ([`financial_report_day_acceptance_test.go`](../../../backend/cmd/app_development/financial_report_day_acceptance_test.go)): every line for today, the days of a month summing line by line to its Bulanan figure and the last day's Neraca equal to the month's, an empty day standing as the day before, 1 January beside 31 December, tomorrow refused; the access matrix by month and by day. A day costs what a month does — a busy selling team's Laba Rugi 225–259 ms, its Neraca 6.4 s (the long Laba ditahan window; [`FinancialReportBalanceSheet.md`](../../../audits/services/financial_report_service/performances/FinancialReportBalanceSheet.md), its fixes stay the owner's). The page's Harian period is #456.

🔄 *(2026-12-15, #456)* **On a day, Biaya's lines open Biaya on that same day.** *As drawn* 10 drew them on the day's month because Biaya then read only a month (`?month=`). Since #460 Biaya's period is the order list's date range in `?range=` ([`pages/expenses/index.tsx`](../../../frontend/src/pages/expenses/index.tsx), *THE PERIOD*), so it reads a day, and this entry's own *a link to another page* rule — the same day where the page reads days — applies: `/expenses?range=<day>..<day>&kind=<group>`, the hint *Buka Biaya — 12 Des 2026*. Bulanan's and Tahunan's Biaya links keep #451's `?month=` (Tahunan still opens December) — not #456's to change.

✅ *(2026-12-15)* **Built — #456, the live Harian period** (the tester tests it next). Laporan Keuangan's period buttons read **Harian · Bulanan · Tahunan** for every reader — #454's prototype made the page's own, no `days` option left: [`period.ts`](../../../frontend/src/pages/financial-report/period.ts) `REPORT_GRAINS`, [`PeriodPicker.tsx`](../../../frontend/src/pages/financial-report/components/PeriodPicker.tsx), the page passing today in Jakarta ([`index.tsx`](../../../frontend/src/pages/financial-report/index.tsx)). The page still opens on Bulanan, this month; `?grain=day&range=<day>..<day>` opens a day, and a day it cannot read or one after today opens today. The calendar's day grid stops at today; today is underlined and named *berjalan* under the grid, on the date button and on its column. The Laba Rugi and the Neraca of a day stand beside the day before, read by #455's DAILY ([`queries.ts`](../../../frontend/src/pages/financial-report/queries.ts)). A line's link opens its page on the same day — Biaya too (the 🔄 line above); Kewajiban, Produk, Akun Keuangan and Belum cair stay *posisi hari ini*. Unduh writes the view's two columns, `laporan-keuangan-<tab>-<day>.xlsx`. The warehouse's Laporan (`/statement`) and its menu line are untouched. Stories: *Pages / Every Team / Financial Report / Harian* (12 — #454's plays, plus an address naming tomorrow), *Phone* (+ Harian today), *Root team* (+ a picked team on a day).
