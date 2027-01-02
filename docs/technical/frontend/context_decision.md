# Decisions — the frontend, every screen

The owner's decisions about how ALL screens behave — the rules a new screen starts from. **Append-only** (RULE 12).
A decision about one screen goes in that screen's own file beside this one (`<page>_decision.md`), and links here
when it applies one of these.

| decision | what it decided | first applied |
| --- | --- | --- |
| [a-list-summary-is-the-order-lists-card-strip](#a-list-summary-is-the-order-lists-card-strip) | a list's figures are the order list's `SummaryStrip` of `SummaryCard`s | [settlement](order_settlement_decision.md#the-settlement-list-summary-is-the-order-lists-cards) |
| [a-date-range-filter-is-the-order-lists-picker](#a-date-range-filter-is-the-order-lists-picker) | a date filter is the order list's `DateRangePicker`, naming which date it filters | [settlement](order_settlement_decision.md#the-settlement-list-filters-what-the-contract-can) |
| [a-table-sorts-from-its-headings](#a-table-sorts-from-its-headings) | a sortable column sorts from its heading — largest first, then flips; two states | [settlement](order_settlement_decision.md#the-settlement-list-sorts-by-its-headings) |
| [the-pager-is-always-on-screen](#the-pager-is-always-on-screen) | the pager stays on screen on one page and on none, per page beside it — 🔄 a PAGE's list only since; a section card's list steps aside while it fits, [a-section-cards-pager-steps-aside-when-it-fits](#a-section-cards-pager-steps-aside-when-it-fits) | [settlement](order_settlement_decision.md#the-settlement-list-always-shows-its-pager) |
| [one-context-per-column-and-never-three-lines](#one-context-per-column-and-never-three-lines) | pairing is only for one fact read twice — it REPLACES the six-paired-cells decision | order screens |
| [the-phone-header-is-one-row](#the-phone-header-is-one-row) | on a phone the sticky block is the number, the stage and `⋯` — plus the section chips | order screens |
| [a-phone-reads-each-line-as-a-block](#a-phone-reads-each-line-as-a-block) | the item table becomes one block per line below `md` | order screens |
| [a-phone-filters-from-a-sheet](#a-phone-filters-from-a-sheet) | on a phone the search stays in the row; every other filter is in a bottom sheet behind a counted Filter button | order screens |
| [a-summary-card-is-at-most-a-fifth](#a-summary-card-is-at-most-a-fifth) | cards fill the row but never exceed 1/5 of it on a large screen — 1/4, 1/3, 1/2 as it narrows | order screens |
| [a-badge-stacks-under-its-text-when-the-table-is-cramped](#a-badge-stacks-under-its-text-when-the-table-is-cramped) | a badge column (an entry's source) sits under its text (the type) when the table would scroll, and on a phone; its own column when there is room | [settlement ledger](order_settlement_decision.md#the-ledger-reads-tanggal-and-its-balance-is-full-strength) |
| [a-summary-card-is-grey-with-a-thin-border](#a-summary-card-is-grey-with-a-thin-border) | every summary card sits on a grey ground with a thin line; one card per strip may lead, in pale blue | [settlement ledger](order_settlement_decision.md#the-ledger-margin-leads-and-says-where-it-comes-from) |
| [a-negative-amount-puts-its-minus-before-rp](#a-negative-amount-puts-its-minus-before-rp) | every negative amount reads **−Rp 10.000**, never *Rp -10.000*; a change or a running balance carries its + too | [settlement ledger](order_settlement_decision.md#the-ledger-reads-tanggal-and-its-balance-is-full-strength) |
| [a-chosen-option-is-in-the-main-tone](#a-chosen-option-is-in-the-main-tone) | a chosen radio and the calendar's chosen day are drawn in the main tone, rose — the form's button colour, never the default near-black | [settlement add entry](order_settlement_decision.md#the-add-entry-form-picks-with-chakra-controls) |
| [chakra-first-whenever-it-has-the-component](#chakra-first-whenever-it-has-the-component) | when Chakra has the component, the screen uses it — its full one, not a native element dressed up | [settlement add entry](order_settlement_decision.md#the-add-entry-form-picks-with-chakra-controls) |
| [a-money-field-shows-0-until-typed](#a-money-field-shows-0-until-typed) | every money field shows a **0** placeholder until something is typed — the placeholder, never the value | every `CurrencyInput` |
| [clear-filters-is-red-and-bold](#clear-filters-is-red-and-bold) | **Hapus filter** is red and bold — on every list, in the row and in the phone's sheet — 🔄 on a list with the active-filters line it is Reset, outlined with its icon, in the strip after Filter, there from the start and disabled while nothing narrows ([active-filters-are-a-line-of-chips-under-the-strip](#active-filters-are-a-line-of-chips-under-the-strip)) — 🔄 and on a list with no panel once it is reworked, at the strip's right end ([a-list-search-fills-the-strip-and-reset-ends-it](#a-list-search-fills-the-strip-and-reset-ends-it)) | [financial accounts](financial_accounts_decision.md#the-accounts-list-has-every-filter-the-contract-has) |
| [a-selected-tab-is-in-the-main-tone](#a-selected-tab-is-in-the-main-tone) | the picked tab's text and underline are rose, on every tab row | [financial accounts](financial_accounts_decision.md#the-accounts-type-is-a-tab-row) |
| [a-search-select-reopens-whole](#a-search-select-reopens-whole) | a search select searches only what is typed — opened again after a pick, it shows every option | every search select |
| [a-checked-box-is-in-the-main-tone](#a-checked-box-is-in-the-main-tone) | a ticked checkbox is rose, as a chosen radio is — on every screen; 🔄 a switch that is on too | [financial accounts](financial_accounts_decision.md#a-dialog-choice-is-a-radio-pill) |
| [a-segmented-choice-is-in-the-main-tone](#a-segmented-choice-is-in-the-main-tone) | a segmented control is drawn like a field, the chosen segment pale rose with a rose label; the grain picker carries an icon per grain | [financial account report](financial_accounts_decision.md#the-report-is-five-cards-and-one-table) |
| [a-date-speaks-the-apps-language](#a-date-speaks-the-apps-language) | a formatted date and a relative time follow the language picked in the app, not the browser's — *kemarin*, *7 Okt 2026* | every screen through `lib/datetime` |
| [the-desktop-shell-has-no-top-bar](#the-desktop-shell-has-no-top-bar) | the desktop shell has no top bar — no breadcrumb, search or bell; the page starts at the top beside the sidebar · 🔄 2026-12-09: the bell returns in the sidebar's logo row ([the-bell-is-a-teams-notification-feed](../../business/notification/context_decision.md#the-bell-is-a-teams-notification-feed)) | every desktop screen |
| [the-sidebar-is-in-sections](#the-sidebar-is-in-sections) | the desktop menu is in sections — Operasional, Keuangan, Tim; Kewajiban counts the payments awaiting confirmation; Profile is in the user card — 🔄 a warehouse's Operasional is Inventaris ▸ · Barang Masuk ▸ · Barang Keluar ▸ · Penyesuaian & Audit ▸ since [the-warehouse-menu-is-three-groups](#the-warehouse-menu-is-three-groups) and [opname-and-found-stock-are-adjustment-and-audit](#opname-and-found-stock-are-adjustment-and-audit); a selling team's is Produk ▸ · Pemasok ▸ · Toko · Barang Masuk ▸ · Barang Keluar ▸ since [the-selling-menu-has-barang-masuk-and-barang-keluar](#the-selling-menu-has-barang-masuk-and-barang-keluar) — 🔄 2026-12-11 the menu is back to its Inventaris and Pesanan groups, [the-menu-is-back-to-inventaris-and-pesanan](#the-menu-is-back-to-inventaris-and-pesanan) | every desktop screen |
| [a-submenu-item-has-no-icon](#a-submenu-item-has-no-icon) | ⚠ provisional — a sub-menu item has no icon; the group header and the top-level items keep theirs | the desktop sidebar |
| [the-sidebar-collapses-to-its-icons](#the-sidebar-collapses-to-its-icons) | the desktop sidebar collapses to its icons by « or Ctrl+B, remembered, never automatically; a group opens a flyout on click | the desktop sidebar |
| [superseded-the-workspace-opens-under-its-card](#superseded-the-workspace-opens-under-its-card) | ⛔ reversed — see [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle) · the team switcher (the workspace) opens as a panel straight under its card — beside the avatar when collapsed; the phone keeps the dialog | the desktop sidebar |
| [the-workspace-searches-one-section](#the-workspace-searches-one-section) | ⛔ the search row reversed 2026-12-30 by [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle) · the workspace panel has no search box over both lists — each section heading carries a search icon and searches that section alone; no *Bukan anggota* badge | the workspace panel |
| [superseded-the-workspace-search-goes-back-by-a-chevron](#superseded-the-workspace-search-goes-back-by-a-chevron) | ⛔ reversed — see [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle) · the section search is an input with its search icon, left by a ‹ chevron on its left; the list rides the panel's right edge | the workspace panel |
| [the-workspace-search-follows-access](#the-workspace-search-follows-access) | ⛔ the Root row reversed 2026-12-30 by [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle) · a member has one list with the search at its top; the sections and their search icons are Root's and the Administrator's | the workspace panel |
| [superseded-the-workspace-search-opens-under-its-heading](#superseded-the-workspace-search-opens-under-its-heading) | ⛔ reversed — see [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle) · each section's search opens under its heading, which stays; the icon becomes a ^ that shuts it — for a member and for Root alike | the workspace panel |
| [the-phone-has-no-bell](#the-phone-has-no-bell) | the phone top bar has no notifications bell · 🔄 2026-12-09: notifications return as a dot on ☰ and the More sheet's *Notifikasi* line ([the-bell-is-a-teams-notification-feed](../../business/notification/context_decision.md#the-bell-is-a-teams-notification-feed)) | the phone shell |
| [the-phone-opens-its-panels-from-the-bottom](#the-phone-opens-its-panels-from-the-bottom) | on a phone the workspace and the More menu open as drawers from the bottom, never the whole screen | the phone shell |
| [the-more-sheet-starts-with-the-account](#the-more-sheet-starts-with-the-account) | the More sheet is headed by the signed-in account; the workspace is not in it | the phone shell |
| [the-phone-team-chip-is-the-whole-box](#the-phone-team-chip-is-the-whole-box) | the phone top bar is one team selector — avatar, team, screen and ⇅ — and a tap anywhere on it opens the workspace | the phone shell |
| [the-more-sheet-switches-theme-and-language](#the-more-sheet-switches-theme-and-language) | in the More sheet, Tema is a sun/moon switch and Bahasa an ID/EN switch | the phone shell |
| [the-switch-is-a-step-past-lg](#the-switch-is-a-step-past-lg) | a `lg` switch is 56×28 — a step past Chakra's 48×24; the More sheet's two switches | the phone shell |
| [the-account-menu-switches-theme-and-language](#the-account-menu-switches-theme-and-language) | the desktop account menu draws Tema and Bahasa as the phone's switches — ☀/☾ and ID/EN — each a row that toggles and keeps the menu open | the desktop sidebar |
| [the-workspace-is-the-tab-bars-centre](#the-workspace-is-the-tab-bars-centre) | on a phone the workspace is a round bubble raised out of the tab bar's centre, the team's name under it; the top bar names the screen only | the phone shell |
| [the-phone-workspace-keeps-its-size](#the-phone-workspace-keeps-its-size) | the phone's workspace drawer is always 75% of the screen, whatever a search leaves in it; a long team name is cut to one line | the phone shell |
| [every-list-pages-with-the-growing-pager](#every-list-pages-with-the-growing-pager) | every paged list uses `GrowingPager`; a screen still on `Pagination` moves when it is next touched | the supplier page's tabs |
| [a-table-row-lights-up](#a-table-row-lights-up) | 🔄 reversed 2026-12-01: no table row lights up under the pointer (the bands carry the row); a phone block keeps its press tone ~~every table row lights up under the pointer~~ — 🔄 2026-12-11 the batch list's rows light up again, [a-batch-row-lights-up](batches_decision.md#a-batch-row-lights-up); every plain table? asked in that file's # Contradiction — 🔄 2026-12-16: a row that opens its record lights up, [a-row-that-opens-its-record-lights-up](#a-row-that-opens-its-record-lights-up) | [the settlement ledger](order_settlement_decision.md#the-ledger-margin-leads-and-says-where-it-comes-from) |
| [every-form-field-shows-an-example](#every-form-field-shows-an-example) | every typed field in a form shows an example as its placeholder — *Contoh: …* | [the account dialogs](financial_accounts_decision.md#an-account-note-is-a-textarea) |
| [an-action-button-carries-its-icon](#an-action-button-carries-its-icon) | a page's and a row's action buttons carry a leading icon, as a menu item does | the order list's header actions |
| [a-breakdown-opens-from-rincian](#a-breakdown-opens-from-rincian) | a card with a breakdown opens it from **Rincian ›** at the end of its label — a dialog, a bottom sheet on a phone — 🔄 2027-01-02: on the restock list's *Nilai transaksi* it stands beside what adds up, [rincian-stands-beside-the-sum](restock_decision.md#rincian-stands-beside-the-sum) | [the settlement margin](order_settlement_decision.md#the-margin-breakdown-opens-from-rincian) |
| [every-page-has-a-mobile-story](#every-page-has-a-mobile-story) | every page's stories include one named **Mobile**, right after Default | the order screens |
| [a-page-story-has-its-shells-gutter](#a-page-story-has-its-shells-gutter) | a page story is framed by its shell's gutter — 12px on a phone, 20px from `md` — never Storybook's padding on top | every page story |
| [a-phone-pager-is-centred-without-a-page-size](#a-phone-pager-is-centred-without-a-page-size) | on a phone the pager's buttons are centred and it draws no per-page selector | `GrowingPager`, every list |
| [the-phone-shell-has-no-top-bar](#the-phone-shell-has-no-top-bar) | the phone shell has no top bar — the page starts at the top under its own title; the lit tab says where you are | the phone shell |
| [the-phone-page-clears-the-bubble](#the-phone-page-clears-the-bubble) | a phone page's end scrolls clear of the workspace bubble — the shell's bottom padding is the bubble's rise plus a gap | the phone shell |
| [a-page-picks-its-view-over-its-filters](#a-page-picks-its-view-over-its-filters) | a page with two ways to read its data puts them as line tabs **over** its filter strip — the view decides which filters there are | the supplier statistics, the account report |
| [settlement-is-one-sub-menu](#settlement-is-one-sub-menu) | the selling team's Penyelesaian, Laporan Penyelesaian and Impor Penyelesaian are one sub-menu — **Penyelesaian ▸ Daftar · Laporan · Impor**; a CS who only imports gets that one link flat | the sidebar |
| [the-accounts-hold-what-moves-them](#the-accounts-hold-what-moves-them) | 🔄 Biaya left — see [biaya-is-a-menu-of-its-own](#biaya-is-a-menu-of-its-own) · **Akun Keuangan ▸ Daftar Akun · Laporan Akun · Biaya · Kewajiban** — the accounts and the two flows that move them, one group; a shut group carries its children's count | the sidebar |
| [orders-and-drafts-are-one-sub-menu](order_draft_decision.md#the-drafts-are-a-list-of-their-own) | **Pesanan ▸ Daftar · Draf** — the drafts, a list of their own now, sit in the Orders group; the phone's Orders tab lights on them too — 🔄 **Pesanan · Draf Pesanan** are children of Barang Keluar since [the-selling-menu-has-barang-masuk-and-barang-keluar](#the-selling-menu-has-barang-masuk-and-barang-keluar) — 🔄 2026-12-11 **Pesanan ▸ Daftar · Draf** again, [the-menu-is-back-to-inventaris-and-pesanan](#the-menu-is-back-to-inventaris-and-pesanan) | the sidebar |
| [the-sidebar-stays-short](#the-sidebar-stays-short) | the sidebar must not grow long — related screens become one sub-menu, a child names only its screen, a section holds a few entries | the sidebar, every new screen |
| [the-more-sheet-is-a-menu-and-a-profile](#the-more-sheet-is-a-menu-and-a-profile) | the phone's menu sheet is two views switched at its foot — the **menu** with a search, and the **profile** with Edit Profil, Tema, Bahasa and Keluar; Profil is no longer a menu line | the phone shell |
| [an-empty-list-shows-a-hint](#an-empty-list-shows-a-hint) | an empty table or list shows `EmptyHint` — an icon, the title, a line on why or what next, and the action that fills it or clears the filter — not a bare grey line | every list |
| [every-filter-clears-from-its-own-x](#every-filter-clears-from-its-own-x) | a filter with a value carries an × that clears it — a select's at its end, a panel trigger's attached to it, the search's inside it beside its search icon — besides the strip's Hapus Filter — 🔄 a folded filter's × is its chip in the active-filters line ([active-filters-are-a-line-of-chips-under-the-strip](#active-filters-are-a-line-of-chips-under-the-strip)) | the supplier screens first; the search on every list |
| [the-quick-ranges-are-days-then-months-then-years](#the-quick-ranges-are-days-then-months-then-years) | a date range's quick picks are Today, 7 and 14 days, then 1, 3 and 6 months and 1 year — counted on the calendar; a dated screen opens on the last month | every `DateRangePicker` |
| [a-lists-filters-live-in-the-url](#a-lists-filters-live-in-the-url) | a list's filters, its sort and a tab that narrows it are kept in the URL — a refresh, Back, or a pasted link opens the same narrowed list | every list with filters |
| [a-phone-header-action-is-an-icon](#a-phone-header-action-is-an-icon) | on a phone a header's actions are their icons; past two they all fold into ⋯ — it REPLACES "every action into ⋯, even one" of [the-phone-header-is-one-row](#the-phone-header-is-one-row) | every phone header |
| [a-one-type-picker-shows-the-name-alone](#a-one-type-picker-shows-the-name-alone) | a team filter that offers ONE type (warehouses, selling teams) shows its pick as the name alone — no type badge | the supplier screens, the seller's orders |
| [a-filter-answers-as-it-changes](#a-filter-answers-as-it-changes) | an × and Hapus Filter fade in as they appear, the phone's Filter count pops when it changes, a chip's pick turns in 120ms — the results never fade — 🔄 Reset, on a list with the active-filters line, does not appear: it is there from the start and turns on ([active-filters-are-a-line-of-chips-under-the-strip](#active-filters-are-a-line-of-chips-under-the-strip)) — 🔄 nor on a reworked list with no panel ([a-list-search-fills-the-strip-and-reset-ends-it](#a-list-search-fills-the-strip-and-reset-ends-it)) | every `FilterBar` |
| [motion-is-small-quick-and-shared](#motion-is-small-quick-and-shared) | motion is pure CSS from the theme: a page rises and fades in, a swap fades in place, a first load is a skeleton, one tab underline slides, a hover answers in 120ms — and a refresh moves nothing | the supplier screens first |
| [a-picker-dialog-keeps-its-height](#a-picker-dialog-keeps-its-height) | a picker dialog has a FIXED height — `min(88dvh, 48rem)`, on a desktop and a phone alike — and only its list scrolls | the product picker, then the bundle picker |
| [a-counted-line-is-three-columns](#a-counted-line-is-three-columns) | a screen that counts line by line gives each line Accept Delivery's frame — what it is · what you type · what it means — in a fixed shape, under a sticky header | Accept Delivery, then the stock count's Count page |
| [a-chart-is-chakras-chart](#a-chart-is-chakras-chart) | every chart is Chakra's `@chakra-ui/charts` (Recharts underneath), through a shared component in `components/charts/` — never a hand-drawn SVG | [the Analytic graph](../../business/analytic/rpc_provide_decision.md#the-graph-draws-the-table) |
| [a-table-date-is-short-and-every-time-is-wib](#a-table-date-is-short-and-every-time-is-wib) | a table cell's date is `29 Okt 13:05`; 🔄 2026-12-12: the year only when it is more than 6 months from today, and then without the time (`14 Jun 2026`); every date and time on every screen is Jakarta time | the order screens |
| [a-date-type-is-picked-inside-the-range-panel](#a-date-type-is-picked-inside-the-range-panel) | a date filter that can mean several dates picks WHICH date as radio pills at the top of its own panel, and the trigger names it — *Sudah diserahkan · 1 bulan terakhir*; it REPLACES the field segment of [a-date-range-filter-is-the-order-lists-picker](#a-date-range-filter-is-the-order-lists-picker) | [the order list](order_list_decision.md#the-order-list-filters-by-seven-dates), then every `DateRangePicker` with `fields` |
| [a-limited-field-shows-its-count](#a-limited-field-shows-its-count) | a text field with a limit shows how much is used — **5/64** under it, at its end — and stops at the limit | [the product form](products_decision.md#a-taken-sku-is-said-under-the-sku), then every limited field as its screen is next touched |
| [a-narrowed-page-stays-at-the-left](#a-narrowed-page-stays-at-the-left) | a page held narrower than the canvas — a form, a detail — stays at the canvas's LEFT edge; centring it was tried on the product form and withdrawn | every narrowed page |
| [sticky-sticks-to-the-window](#sticky-sticks-to-the-window) | the desktop shell lets the window scroll, so `<main>` is `overflowX="clip"`, never `overflow="auto"` — anything else made every sticky header inside a page never stick | every desktop page |
| [a-nav-jump-blinks-where-it-lands](#a-nav-jump-blinks-where-it-lands) | a detail page's section nav scrolls to the clicked section and that card BLINKS — a pale tint of the main tone, once, no ring or border | the product page and the order detail, every page on the shared `SectionNav` |
| [a-selected-tab-is-bold](#a-selected-tab-is-bold) | the picked tab is **bold** as well as rose — on every tab row, set once in the theme | [the restock list](restock_decision.md#the-restock-statistics-count-transactions-under-the-tabs) |
| [a-statistics-button-ends-the-tab-row](#a-statistics-button-ends-the-tab-row) | a list's **Statistik** button ends its status-tab row on a desktop and is an icon beside Filter on a phone — never a row of its own; `StatsToggle` — 🔄 2027-01-02: the tab it starts from reads *Semua*, [the-all-tab-reads-semua](#the-all-tab-reads-semua) | [the restock list](restock_decision.md#the-statistics-button-ends-the-tab-row), then the order list |
| [a-date-range-panel-fits-a-phone](#a-date-range-panel-fits-a-phone) | on a phone the date range panel is the screen's width, stacked — the date types wrap, the quick ranges a wrapped row over the calendar — and scrolls inside rather than off the screen | every `DateRangePicker`, found on the restock list |
| [nothing-runs-past-a-phones-edge](#nothing-runs-past-a-phones-edge) | on a phone — down to 320px — nothing runs past the screen's edge: a panel is capped at the screen, a row of tabs or a table scrolls inside its own box, a row of controls lets its search give way | every screen; swept on every Mobile story |
| [a-phone-card-shows-no-note](#a-phone-card-shows-no-note) | on a phone a summary card drops its NOTE — how the figure is made — and keeps its label, figure and data line; `SummaryCard` does it on every screen | [the supplier figures](suppliers_decision.md#a-phone-card-shows-no-note), then every card |
| [a-sticky-bar-waits-for-the-whole-title-row](#a-sticky-bar-waits-for-the-whole-title-row) | a detail page's sticky title bar shows once its WHOLE title row has gone behind it — the heading, what wrapped beside it, the reference line under it — never while part of the row still shows below; `useStickyTitle` | the restock page on a phone, then every detail page with a sticky title |
| [a-dialog-pages-simply](#a-dialog-pages-simply) | a list inside a dialog pages with `Pagination` — ‹ 1 of 3 › — never the page's numbered `GrowingPager` | every product picker, from the restock form |
| [a-dialog-pager-is-one-number](#a-dialog-pager-is-one-number) | a dialog's pager is `GrowingPager compact` — ‹ [2] ›, the current page alone in the app's pager boxes; it REPLACES the ‹ 1 of 3 › of [a-dialog-pages-simply](#a-dialog-pages-simply) | every product picker |
| [a-save-button-says-what-it-waits-for](#a-save-button-says-what-it-waits-for) | a form's save button has ONE line by it — the first thing still missing, the rest on asking, or a green ✓ *Siap dibuat* once nothing is; `ReadyLine` | [the restock form](restock_decision.md#what-is-missing-is-one-line-over-buat), then the bundle and product forms |
| [a-form-returns-where-it-was-opened](#a-form-returns-where-it-was-opened) | every way out of a form — save, Back, the top arrow — goes to the screen that opened it: a record's page, or a list with its filters; reached by a link, the list | [the product form](products_decision.md#the-form-returns-where-it-was-opened), then the restock form |
| [every-combobox-reopens-whole](#every-combobox-reopens-whole) | EVERY combobox, opened again after a pick, shows its whole list — the person filter and the product search were the two that did not; the product search opens on its catalogue's first page | every combobox; swept 2026-11-04 |
| [a-conflict-with-a-business-decision-is-said-in-its-mark](#a-conflict-with-a-business-decision-is-said-in-its-mark) | a part of a screen that does what the owner asked AGAINST a written business decision says so in its pending mark — `conflict: true`, and the decision in plain words in the strip's row and on the badge's hover | every pending list; restock's three, 2026-11-05 |
| [stories-are-grouped-by-the-part-of-the-screen](#stories-are-grouped-by-the-part-of-the-screen) | a big page's stories are folders by the part of the screen they are about, each story with a short name; Default and Mobile lead, straight under the page | every page over 15 stories — 24 pages, 2026-11-05 |
| [a-phone-card-is-padded-less](#a-phone-card-is-padded-less) | on a phone a card pads 16px a side — Chakra's `sm` — not its `md` 24px; from `md` up nothing changes; set once in the theme | every card, from Terima's Mobile story, 2026-11-05 |
| [a-quantity-field-shows-its-minimum-until-typed](#a-quantity-field-shows-its-minimum-until-typed) | an empty quantity box shows its minimum — **0**, or 1 where 1 is the least — as the placeholder, never the value; `QuantityInput` does it on every screen | every `QuantityInput`, from Terima, 2026-11-06 |
| [every-phone-title-is-20px](#every-phone-title-is-20px) | on a phone every page title is 20px — the page title (`Heading md`, 22 from `md`) and a detail page's larger one (`lg`, 26 from `md`) alike; a title row's gaps are 8px | every screen, from a restock's title row, 2026-11-05 |
| [a-sticky-side-column-ends-above-the-windows-foot](#a-sticky-side-column-ends-above-the-windows-foot) | a column sticking beside a page ends a gutter above the window's foot wherever it stands — its title stays, the rest scrolls inside its card, the bar on the card's edge; one hook, `useFitToWindow` | every sticky side column — Product Discover, Cetak Label, 2026-11-06 |
| [an-interim-read-is-marked](#an-interim-read-is-marked) | a part that works and is true but reads one call per row, where one call for all should be, carries a pending mark of a fifth kind, `interim` — *pembacaan sementara* | every pending list — from Cetak Label, 2026-11-06 |
| [a-day-without-a-time-is-shown-alone](#a-day-without-a-time-is-shown-alone) | a date that is a day with no clock — an expiry — is the day alone, `27 Nov`; beside a moment it is the same size; a limit coming up may say how long is left under it | every table — from the batch list, 2026-11-09 |
| [a-team-of-a-known-type-shows-no-badge](#a-team-of-a-known-type-shows-no-badge) | where the screen already says what type a team is — a batch's owner, a restock's team — it is the small avatar and the name, `TeamItem size="xs"`; no type badge | the batch screens, Terima — 2026-11-09 |
| [the-phone-menu-carries-no-count-for-now](#the-phone-menu-carries-no-count-for-now) | the phone shell shows no waiting count — not on a menu item, not on More — for Kewajiban or Found Stock; the counts stay the desktop sidebar's, for now | the phone shell |
| [a-report-export-is-the-whole-view-as-a-file](#a-report-export-is-the-whole-view-as-a-file) | a report's Ekspor holds everything the report shows as filtered, every page, the screen's columns | the Supplier Report and the Financial Account Report, 2026-11-07 |
| [monitoring-keeps-what-only-reads](#monitoring-keeps-what-only-reads) | while the admin team monitors a team, an action that only READS stays — Catatan (read, no Ubah), Cetak label; every write goes | the restock lists and pages, 2026-11-09 |
| [a-product-picker-needs-no-two-letters](#a-product-picker-needs-no-two-letters) | a product picker has no two-letter minimum — opened, it lists its first page; one letter is a search. ⚠ A warehouse's picker still needs two (its server refuses fewer): it says so, marked | every `ProductSelect` — from Temuan, 2026-11-09 |
| [a-product-option-shows-its-picture](#a-product-option-shows-its-picture) | every option of the product picker shows the product's picture beside its code and name — the package placeholder when it has none | every `ProductSelect` — from Temuan, 2026-11-09 |
| [every-screen-says-product-code](#every-screen-says-product-code) | no screen says "SKU" — it is *Kode produk* / *Product code*, on the product screens and every other | the product form, restock statistics, Cetak Label, the product picker — 2026-11-09 |
| [the-yearly-statement-opens-on-five-years](#the-yearly-statement-opens-on-five-years) | picking Tahunan on the daily statement opens this year and the 4 before it | owner, as recommended, 2026-11-15 |
| [no-global-store-every-read-is-a-query-hook](#no-global-store-every-read-is-a-query-hook) | no Redux or Zustand — server data in TanStack, sign-in and team in two contexts, filters in the address; every read a query hook, a many-field form one reducer | owner, as recommended, 2026-11-21 |
| [every-page-is-on-one-canvas](#every-page-is-on-one-canvas) | no page has a background of its own — both shells leave the content area unpainted; the batch page's grey canvas, chosen by route, is gone | the batch page, 2026-11-27 |
| [a-small-picture-opens-its-preview](#a-small-picture-opens-its-preview) | from now on a small picture — a product's cover, a team's avatar — opens big on a click, in `ImagePreview`; initials and the placeholder open nothing | a batch's product card, 2026-11-27 |
| [an-arrival-is-set-arrived](#an-arrival-is-set-arrived) | a delivery's arrival is *Set Arrived* on every screen, never *Sign for Box*; the transfer's Indonesian *Terima Paket* becomes *Tandai Tiba* | owner, as recommended, 2026-11-27 |
| [a-detail-leads-with-its-subject-card](#a-detail-leads-with-its-subject-card) | a detail page's subject is ONE full-width card under its title — picture, name, code; a second party (its owner) at the same size beside it, a thin line between; under it on a phone | a batch's page, 2026-11-28 |
| [the-figure-sought-leads-and-each-says-what-it-counts](#the-figure-sought-leads-and-each-says-what-it-counts) | in a detail page's figure strip the figure somebody comes for is the first card, and every card carries a note — what its number counts, up to two lines; its small line one fact | a batch's page, 2026-11-28 |
| [a-long-section-title-is-one-word-and-a-line](#a-long-section-title-is-one-word-and-a-line) | a section title that runs long becomes ONE word, and what it means a line under it | a batch's page, 2026-11-28 |
| [a-section-cards-filter-spans-the-card](#a-section-cards-filter-spans-the-card) | a filter INSIDE a section card spans the card; two share the row, the main one wider — never a page's own filter strip | a batch's page, 2026-11-28 |
| [a-rack-is-its-code-with-its-name-under](#a-rack-is-its-code-with-its-name-under) | wherever a rack is listed it is its code, bold, with its NAME under it when it has one — and a search finds it by either — 🔄 a batch's page draws it as the rack's pill, the name beside the code, since [the-batch-pages-racks-are-pills](batches_decision.md#the-batch-pages-racks-are-pills) | a batch's page, 2026-11-28 |
| [last-opname-is-a-badge](#last-opname-is-a-badge) | a rack's *Opname terakhir* is a badge — the date in green within two weeks, amber past them, *Belum pernah* grey | a batch's page, 2026-11-28 |
| [a-stock-ledgers-kind-is-a-badge](#a-stock-ledgers-kind-is-a-badge) | in every stock ledger the kind is a badge in its colour — in green, out orange, a move blue, a correction grey — to be seen and told apart | a batch's Riwayat, 2026-11-28 |
| [a-stock-ledger-filters-by-one-kind](#a-stock-ledger-filters-by-one-kind) | a stock ledger filters by ONE kind, from a search select of the kinds' badges; an optional filter that can be cleared has its × — the date range's too | a batch's Riwayat, 2026-11-28 |
| [a-detail-info-is-label-over-value](#a-detail-info-is-label-over-value) | a detail page's Info is a quiet label over its value in bold, a thin line between facts (`InfoFact`) | a batch's page, 2026-11-28 |
| [info-is-the-last-section](#info-is-the-last-section) | a detail page's Info — the record's own facts — is the lowest priority: the last section on a narrow screen and in the nav | a batch's page, 2026-11-28 |
| [time-left-is-a-badge-beside-its-day](#time-left-is-a-badge-beside-its-day) | in a detail's facts, how long is left is a BADGE beside its day — amber soon, red past, grey later — the day at the facts' own size | a batch's Info, 2026-11-28 |
| [every-page-arrives-in-order](#every-page-arrives-in-order) | EVERY page arrives block by block, 50ms apart, each with the page's own light `enter` (`enterStep`) — the root no longer rises as one | a batch's page, 2026-11-28 |
| [what-a-thing-is-is-said-on-its-list](#what-a-thing-is-is-said-on-its-list) | *Apa itu X?* — what a kind of record is — is said on its LIST, never on one record's page | a batch's page, 2026-11-28 |
| [a-button-says-its-dialogs-title](#a-button-says-its-dialogs-title) | an action's button is the word its dialog's title opens with — *Sesuaikan* opens *Sesuaikan Stok*, never *Koreksi* | a batch's page, 2026-11-28 |
| [a-dialog-from-a-record-is-about-that-record](#a-dialog-from-a-record-is-about-that-record) | a dialog opened from one record takes it — never asks for it again — says it at the top with its figures, and offers only the choices that belong to it | Sesuaikan Stok from a batch, 2026-11-28 |
| [a-count-change-previews-as-a-receipt](#a-count-change-previews-as-a-receipt) | a dialog that changes a count previews it as a receipt at the form's right — before · the reason's units · the difference with a Berkurang / Bertambah badge · the total; under the form on a phone | Sesuaikan Stok, 2026-11-28 |
| [a-phone-detail-page-has-no-section-chips](#a-phone-detail-page-has-no-section-chips) | on a phone a detail page has no section chips — its sections are read by scrolling, and only its title bar sticks, at the top | a batch's page, 2026-11-28 |
| [a-detail-heading-starts-at-the-gutter](#a-detail-heading-starts-at-the-gutter) | a detail page's heading starts at the shell's gutter — no gap over it for a sticky strip that is 0 tall | a batch's page, 2026-11-28 |
| [a-section-cards-filter-opens-from-the-bottom](#a-section-cards-filter-opens-from-the-bottom) | on a phone a filter inside a section card opens as a drawer from the bottom — a date's panel stacked in it, a kind's badges as 44px rows | a batch's Riwayat, 2026-11-28 |
| [a-phone-sticks-at-the-screens-top](#a-phone-sticks-at-the-screens-top) | on a phone what sticks sticks at the screen's very top — the shell's gutter is on a box INSIDE the scrolling `<main>`, never on `<main>` | a batch's title bar, 2026-11-28 |
| [a-section-cards-pager-steps-aside-when-it-fits](#a-section-cards-pager-steps-aside-when-it-fits) | a list inside a section CARD hides its pager on page 1 while it fits the smallest page size, and ends with no line under its last row; a page's own list keeps its pager always | a batch's Penempatan and Riwayat, 2026-11-28 |
| [a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) | a row's actions are two groups: ONE short-labelled step button at its right end, the rest in a ⋯ beside it (🔄 2026-12-01: not right-click — right-click opens nothing of ours) — no ✎ in a cell (🔄 2026-12-03, the warehouse order list: a step that changes the order asks first — [a-move-confirms-first-and-a-bulk-one-lists-its-orders](warehouse_order_list_decision.md#a-move-confirms-first-and-a-bulk-one-lists-its-orders)) — 🔄 2026-12-29: the warehouse's order list is an exception, its rows have the ⋯ alone — [a-rows-acts-are-all-in-its-menu-by-status](warehouse_order_list_decision.md#a-rows-acts-are-all-in-its-menu-by-status) — 🔄 2027-01-02: the selling order list has no step button, [an-order-rows-acts-are-all-behind-its-dots](order_list_decision.md#an-order-rows-acts-are-all-behind-its-dots) | owner, 2026-12-01 |
| [a-statistic-table-is-banded-and-its-headings-bold](#a-statistic-table-is-banded-and-its-headings-bold) | every heading is bold and the sorted one rose; 🔄 2026-12-02: only the Analytic page bands every second row in the palest rose (for now) ~~every table bands~~ | Analytic and the statistic reports, 2026-12-01 |
| [a-lit-section-nav-item-is-a-left-line-only](#a-lit-section-nav-item-is-a-left-line-only) | the lit item of a page's left section nav is marked by a brand line on its left edge only (with the muted tint and bold) — no box round it; every page with `SectionNav` | owner, 2026-12-02 |
| [a-product-line-shows-its-picture](#a-product-line-shows-its-picture) | wherever a screen lists the products of an order or a pick, each shows its product's picture — read in one batched ProductByIds, the placeholder when there is none — and the picture opens big | the warehouse's pick page and order page, 2026-12-01 |
| [a-table-with-no-pager-ends-bare](#a-table-with-no-pager-ends-bare) | a table with no pager under it — every row shown, or its pager stepped aside — has no line under its last row (`ENDS_BARE`) | a batch's tables 2026-11-28; the warehouse order's Barang 2026-12-01 |
| [a-rack-is-a-pill-with-the-rack-icon](#a-rack-is-a-pill-with-the-rack-icon) | a rack listed beside a line it is taken for — a pick's cards, an order's Barang — is a pill: the racks menu's icon, the code bold, the name beside it, ×units; the unplaced pile and a line with no recorded rack are warning pills; 🔄 on a phone the code alone; 🔄 the batch list's Rak too, its codes with no units ([the-batch-lists-racks-are-pills](batches_decision.md#the-batch-lists-racks-are-pills)), and a batch's Penempatan and Riwayat, the name kept on a phone ([the-batch-pages-racks-are-pills](batches_decision.md#the-batch-pages-racks-are-pills)); 🔄 2026-12-18: its units in a filled circle, not ×units — blue where they are taken from it, green where they were put on it; the pill is `RackPill` | the pick page and the warehouse order's Barang, 2026-12-01; a transfer's racks, 2026-12-18 |
| [ubah-tag-is-in-every-tagged-lists-row-menu](#ubah-tag-is-in-every-tagged-lists-row-menu) | every list that shows tags puts *Ubah Tag* in its row ⋯, opening a popup (a dialog; a sheet on a phone) with that list's own Tag box — as the custom-shipment lists | owner, as recommended, 2026-12-02 |
| [a-default-story-fills-the-canvas](#a-default-story-fills-the-canvas) | a page's Default story pins no viewport — it fills Storybook's canvas; the test run draws it at 1200 × 900; a pin is for a story about a width | the print page's Default, 2026-12-02 |
| [a-dialog-opens-in-the-middle](#a-dialog-opens-in-the-middle) | every dialog opens in the middle of the screen — the theme's default (`placement: "center"`), never a prop on each; a drawer keeps its edge | the print page's Konfirmasi Pesanan, 2026-12-02 |
| [an-icons-words-are-chakras-tooltip](#an-icons-words-are-chakras-tooltip) | an icon that says something on hover says it in Chakra's tooltip (`IconHint`), never the browser's `title`; its `aria-label` stays for a screen reader | the print page's AWB row, 2026-12-02 |
| [a-page-button-is-the-default-size](#a-page-button-is-the-default-size) | a page's buttons — its header, a bulk bar, an empty list's — take the theme's size (`sm`, 36px); `xs` is a table row's action alone | the warehouse order list, 2026-12-02 |
| [the-courier-label-is-resi](#the-courier-label-is-resi) | in Indonesian the courier's printed label is *resi* on every screen — *Resi*, *Tanpa resi*, *Cetak ulang resi*, *Pindai Resi*; a product's sticker stays *label*; English keeps *label* — 🔄 2026-12-29: so does the number on it, in Indonesian: the warehouse's order screens said AWB and say Resi, English keeps AWB — [the-warehouse-list-is-laid-out-as-the-restock-list](warehouse_order_list_decision.md#the-warehouse-list-is-laid-out-as-the-restock-list) | [restock](restock_decision.md#the-label-photo-is-foto-resi), the print page, 2026-12-02 |
| [a-desktop-header-shows-three-actions](#a-desktop-header-shows-three-actions) | a desktop header shows three actions at most; past three, the two the page marks important stay labelled buttons and the rest fold behind one ⋯ — `HeaderActions`, one list for both shells | the warehouse order list, 2026-12-02 — 🔄 2026-12-03: the warehouse list's two scans read *Pindai untuk Kemas* and *Pindai untuk Diserahkan* ([both-scans-listen-with-a-pulse-under-the-manual-field](warehouse_order_list_decision.md#both-scans-listen-with-a-pulse-under-the-manual-field)) |
| [a-marketplace-and-a-courier-carry-their-logo](#a-marketplace-and-a-courier-carry-their-logo) | a marketplace and a courier carry their logo before their name in every badge, filter chip and the couriers' own list — every seeded courier has one; square, or a wordmark for JNE, J&T, J&T Cargo, TIKI, NCS, Grab and LEX; `BrandLogo`, a decorative picture on a white plate in dark mode; a courier's badge is gray, its logo its only colour | the warehouse order list's Filter panel, 2026-12-03 |
| [a-filter-panels-buttons-sit-on-the-right](#a-filter-panels-buttons-sit-on-the-right) | a filter panel's foot has both buttons on the right — Reset, then Terapkan at the end — `FilterMore` | the warehouse order list's Filter panel, 2026-12-03 |
| [active-filters-are-a-line-of-chips-under-the-strip](#active-filters-are-a-line-of-chips-under-the-strip) | while the Filter panel narrows a list, a small line under the strip names each of its filters as a chip with its own × — not the search, the date or the team; Reset — an outlined red button with its icon, in place of the red word — sits in the strip after Filter, there from the start and disabled while nothing narrows; on a phone the line scrolls and Reset stays in the sheet — `FilterBar`'s `applied` | the warehouse order list, 2026-12-03 |
| [the-warehouse-menu-parts-things-from-work](#the-warehouse-menu-parts-things-from-work) | a warehouse's menu: **Inventaris** — Produk · Rak · Batch — then **Operasional** — Pesanan · Restok · Barang Masuk ▸ · Barang Keluar ▸ · Stok Opname; no Inventaris group — 🔄 folded into three groups the same day, [the-warehouse-menu-is-three-groups](#the-warehouse-menu-is-three-groups) — 🔄 2026-12-11 reversed, [the-menu-is-back-to-inventaris-and-pesanan](#the-menu-is-back-to-inventaris-and-pesanan) | the warehouse sidebar and More sheet, 2026-12-04 |
| [a-warehouses-incoming-transfers-are-their-own-line](#a-warehouses-incoming-transfers-are-their-own-line) | a warehouse's transfers are two lines — **Transfer Stok** (outgoing) in Barang Keluar, **Kiriman Transfer** (incoming) in Barang Masuk; the page's Keluar/Masuk switch is gone — 🔄 named **Transfer Keluar** and **Transfer Masuk** since [a-warehouses-transfers-are-transfer-keluar-and-transfer-masuk](#a-warehouses-transfers-are-transfer-keluar-and-transfer-masuk); at `/outbound/transfer` and `/inbound/transfer`, a transfer's own page under its side's, since [a-route-follows-its-menu-group](#a-route-follows-its-menu-group) — 🔄 2026-12-11 one line again, the two directions tabs on the page, [the-warehouses-transfers-are-one-line-with-two-tabs](#the-warehouses-transfers-are-one-line-with-two-tabs), at `/inventories/transfer` again ([the-routes-are-back-under-inventories](#the-routes-are-back-under-inventories)) | the warehouse transfer list, 2026-12-04 |
| [the-warehouse-menu-is-three-groups](#the-warehouse-menu-is-three-groups) | a warehouse's Operasional is **Inventaris ▸** Produk · Batch · Rak, **Barang Masuk ▸** Restok · Retur · Kiriman Transfer · Stok Ditemukan, **Barang Keluar ▸** Pesanan · Transfer Stok · Kirim Paket, then **Stok Opname** — 🔄 the transfers renamed, [a-warehouses-transfers-are-transfer-keluar-and-transfer-masuk](#a-warehouses-transfers-are-transfer-keluar-and-transfer-masuk); Stok Opname and Stok Ditemukan a fourth group, [opname-and-found-stock-are-adjustment-and-audit](#opname-and-found-stock-are-adjustment-and-audit) — 🔄 2026-12-11 reversed, [the-menu-is-back-to-inventaris-and-pesanan](#the-menu-is-back-to-inventaris-and-pesanan) | the warehouse sidebar and More sheet, 2026-12-04 |
| [a-warehouses-transfers-are-transfer-keluar-and-transfer-masuk](#a-warehouses-transfers-are-transfer-keluar-and-transfer-masuk) | a warehouse's two transfer lines are **Transfer Keluar** and **Transfer Masuk** (EN Outgoing Transfer · Incoming Transfer) — 🔄 2026-12-11 one line, **Transfer Stok**, with the tabs **Keluar · Masuk**, [the-warehouses-transfers-are-one-line-with-two-tabs](#the-warehouses-transfers-are-one-line-with-two-tabs) | the warehouse sidebar and transfer list, 2026-12-04 |
| [opname-and-found-stock-are-adjustment-and-audit](#opname-and-found-stock-are-adjustment-and-audit) | a warehouse's Stok Opname and Stok Ditemukan are one group, **Penyesuaian & Audit ▸ Stok Opname · Stok Ditemukan**, the last of Operasional — 🔄 2026-12-11 reversed — both back in Inventaris, Stok Ditemukan right after Stok Opname, [the-menu-is-back-to-inventaris-and-pesanan](#the-menu-is-back-to-inventaris-and-pesanan) | the warehouse sidebar and More sheet, 2026-12-04 |
| [the-selling-menu-has-barang-masuk-and-barang-keluar](#the-selling-menu-has-barang-masuk-and-barang-keluar) | a selling team's Operasional takes the warehouse's shape — **Produk ▸ · Pemasok ▸ · Toko**, then **Barang Masuk ▸** Restok · Transfer Stok and **Barang Keluar ▸** Pesanan · Draf Pesanan · Kirim Paket; no Inventaris group, no Pesanan group — 🔄 2026-12-11 reversed, [the-menu-is-back-to-inventaris-and-pesanan](#the-menu-is-back-to-inventaris-and-pesanan) | the selling sidebar and More sheet, 2026-12-05 |
| [a-route-follows-its-menu-group](#a-route-follows-its-menu-group) | a screen's path starts with its menu group's — `/inbound` (Barang Masuk), `/outbound` (Barang Keluar), `/adjustment` (Penyesuaian & Audit), `/suppliers` (Pemasok), `/inventories` (Inventaris); an order and a product keep their own paths; every old address redirects — 🔄 the orders and a warehouse's Produk follow their groups too since [an-order-and-a-warehouses-product-follow-their-group-too](#an-order-and-a-warehouses-product-follow-their-group-too) — 🔄 2026-12-11 reversed with the menu — every path is back, [the-routes-are-back-under-inventories](#the-routes-are-back-under-inventories) | every screen in those groups, both team types, 2026-12-05 |
| [an-order-and-a-warehouses-product-follow-their-group-too](#an-order-and-a-warehouses-product-follow-their-group-too) | the orders are under Barang Keluar's path — `/outbound/orders`, `/outbound/order-drafts`, `/outbound/warehouse-orders`, two names kept — and a warehouse's Produk under Inventaris's, `/inventories/products`; a selling team's Produk stays `/products`, its own group's path; every old address redirects — 🔄 2026-12-05: the return accept page is Retur's, `/inbound/returns/:orderId/accept` ([returns-are-handled-by-retur-not-the-order-list](warehouse_order_list_decision.md#returns-are-handled-by-retur-not-the-order-list)) — 🔄 2026-12-11 reversed — `/orders`, `/order-drafts`, `/warehouse-orders` and `/products` again, the return accept page `/inventories/returns/:orderId/accept`, [the-routes-are-back-under-inventories](#the-routes-are-back-under-inventories) | the selling and warehouse orders, a warehouse's Produk, 2026-12-05 |
| [a-file-picker-says-it-is-reading-the-file](#a-file-picker-says-it-is-reading-the-file) | ⛔ withdrawn by the owner (his antivirus was the cause) · a picker on the shared receipt upload shows *Membaca file…* from the file dialog closing until Chrome hands the file over (owner B against A, 2026-12-11) — the wait is Chrome's, made visible, not shorter | owner, against my recommendation, 2026-12-11 |
| [the-browser-tab-names-the-page-and-its-record](#the-browser-tab-names-the-page-and-its-record) | the browser tab reads `<section> · PDC Warehouse`, and on a detail page `<section> <record> · PDC Warehouse` once it loads — the record by its code or name, never a buyer's (owner B against A, 2026-12-11) | owner, against my recommendation, 2026-12-11 |
| [a-list-search-fills-the-strip-and-reset-ends-it](#a-list-search-fills-the-strip-and-reset-ends-it) | on a desktop a list's search takes all the room the strip leaves, and Reset — outlined with its icon, there from the start, off while nothing narrows — ends the strip alone at its right — 🔄 2026-12-26: not where the search stands alone — [a-search-alone-has-no-reset](#a-search-alone-has-no-reset) | the warehouse order list, 2026-12-03; the batch list, 2026-12-11; the warehouse restock list, 2026-12-15 — every other list as it is next worked on |
| [the-menu-is-back-to-inventaris-and-pesanan](#the-menu-is-back-to-inventaris-and-pesanan) | the menu is as it was before Barang Masuk and Barang Keluar — a warehouse's Operasional **Produk · Pesanan · Inventaris ▸** (every stock job, Stok Opname and Stok Ditemukan last), a selling team's **Produk ▸ · Inventaris ▸ Restok · Transfer Stok · Kirim Paket · Pemasok ▸ · Toko · Pesanan ▸ Daftar · Draf**; the paths went back too, [the-routes-are-back-under-inventories](#the-routes-are-back-under-inventories) | the desktop sidebar and the More sheet, 2026-12-11 |
| [the-warehouses-transfers-are-one-line-with-two-tabs](#the-warehouses-transfers-are-one-line-with-two-tabs) | a warehouse's transfers are ONE menu line, **Transfer Stok**, and its two directions are tabs at the top of the page — **Keluar** · **Masuk**, both at `/inventories/transfer`, Masuk with `?direction=incoming`; the line is lit on both | the warehouse transfer list, 2026-12-11 |
| [the-routes-are-back-under-inventories](#the-routes-are-back-under-inventories) | every path is back where it was before 2026-12-05 — the stock jobs under `/inventories` (restock, transfer, custom-shipments, returns, opname, found-stock, suppliers), the orders at `/orders`, `/order-drafts`, `/warehouse-orders`, every team's Produk at `/products`; a transfer has one path whichever side reads it; every address of 12-05 … 12-11 redirects | every screen of the menu, 2026-12-11 |
| [a-lists-ticked-rows-act-from-the-bulk-card](#a-lists-ticked-rows-act-from-the-bulk-card) | a list whose rows tick acts on them from ONE card above its table — the order list's: an instruction and no button until a tick, then the count, the actions and Batalkan Pilihan; never an action in the title's row. `components/chrome/BulkBar` · 🔄 2026-12-23: on a phone it is at the foot — [a-phones-bulk-bar-is-at-the-foot](#a-phones-bulk-bar-is-at-the-foot) — 🔄 2026-12-24: on a desktop the title and its icon stay, the count takes the instruction's line, the acts are at the right and there is no Batalkan Pilihan | the warehouse order list, 2026-12-03; the warehouse restock list, 2026-12-15 |
| [biaya-is-a-menu-of-its-own](#biaya-is-a-menu-of-its-own) | Biaya is a top-level line in Keuangan, right after Akun Keuangan, no longer its child (owner, his own instruction, 2026-12-15) | owner, his own instruction, 2026-12-15 |
| [a-summary-card-carries-an-icon-and-a-bold-figure](#a-summary-card-carries-an-icon-and-a-bold-figure) | every summary card carries an icon at its top-right and the large figure — 20px, Lato Black — on every card of its strip; a strip drawn before takes it when its screen is reworked | the restock pages and Terima, 2026-12-16 |
| [a-row-that-opens-its-record-lights-up](#a-row-that-opens-its-record-lights-up) | a table row that opens its record lights up under the pointer — every cell in `bg.muted` (`ROW_OPENS`, `lib/motion.ts`); a row that opens nothing does not; a table drawn before takes it when its screen is reworked — 🔄 2026-12-26: a record drawn over several rows lights up whole (`ROWS_OPEN` on its `Table.Body`) — 🔄 2026-12-29: on the warehouse's order list a click ticks the row, and the row lights up for that — [a-click-on-a-row-ticks-it-and-its-id-opens-it](warehouse_order_list_decision.md#a-click-on-a-row-ticks-it-and-its-id-opens-it) | the warehouse restock list, 2026-12-16 |
| [a-timeline-step-is-headed-by-its-date-and-person](#a-timeline-step-is-headed-by-its-date-and-person) | a timeline step is headed by its date and who did it — wide: *16 Desember 2026 11:11* and the person right after it; narrow (a phone, a side column, a popup): *16 Des 11:11* and the person at the far right — an icon and the name, cut with an ellipsis, their card in a popover; what was done under them, then a small note. `components/chrome/TimelineHead` | the restock's Riwayat and Catatan, 2026-12-16 |
| [a-phone-detail-pages-sections-are-not-cards](#a-phone-detail-pages-sections-are-not-cards) | on a phone a detail page's sections lie on the page, with no card around them; what has a shape of its own inside one — a product line — keeps its card, and **Tag, Catatan and Riwayat** keep theirs. A page drawn before takes it when it is next worked on | the warehouse's restock page, 2026-12-17 |
| [a-sku-copies-on-a-click](#a-sku-copies-on-a-click) | a product's SKU copies on a click wherever a list or a detail page shows it (`ProductListItem productCodeCopyable`), without opening the row; a screen drawn before takes it when it is next worked on | products, batches, Koreksi Jumlah Terima; the warehouse's restock page, 2026-12-17 |
| [a-toast-can-be-closed](#a-toast-can-be-closed) | every toast carries an × that closes it — set once in the toast host, never per call; a loading toast has none | [warehouse transfer list](../../../frontend/src/pages/warehouse-transfer-warehouse/components/WarehouseTransferBlock.tsx) |
| [every-tab-answers-the-pointer](#every-tab-answers-the-pointer) | a tab under the pointer shows it — an underlined tab a pale underline, a segmented one a ground; set once in the theme | every `Tabs`, from the warehouse's [transfer list](../../../frontend/src/pages/warehouse-transfer-warehouse/) |
| [a-phones-card-holds-no-cards](#a-phones-card-holds-no-cards) | on a phone the parts of a card are not cards in it: a line from one edge of the card to the other parts them; a part with a ground of its own keeps it, edge to edge | Terima's product card (restock and stock transfer), *Yang Dicetak* on both label pages, 2026-12-19 |
| [the-steppers-sit-at-the-ends-on-a-phone](#the-steppers-sit-at-the-ends-on-a-phone) | a quantity box across its field keeps its − and + beside the figure on a desktop; on a phone they sit at the box's two ends — `QuantityInput fill` does it everywhere | Terima's counts, 2026-12-19 |
| [a-list-counts-the-statuses-still-open](#a-list-counts-the-statuses-still-open) | a list over statuses carries summary cards for the statuses that are not final — what is still owed — and their sum first — 🔄 2026-12-26: the custom shipments' cards read *Diminta* and *Diambil*, and the sum stands tall on a phone | the warehouse's custom shipment list, 2026-12-19 |
| [a-strip-filter-carries-its-icon](#a-strip-filter-carries-its-icon) | every filter on a strip but the search carries a small icon at its start — the restock list's rule, for every list | the warehouse's custom shipment list, 2026-12-19 |
| [a-kind-filter-is-drawn-as-its-badge](#a-kind-filter-is-drawn-as-its-badge) | a filter over a kind that the rows draw as a badge shows that badge — in its list of choices and, picked, in the field | the warehouse's custom shipment list, 2026-12-19 |
| [the-id-column-has-no-heading](#the-id-column-has-no-heading) | a table's number column has no visible heading; it is named for a screen reader | the warehouse's custom shipment list, 2026-12-19 |
| [a-from-cell-opens-the-team-and-the-person](#a-from-cell-opens-the-team-and-the-person) | a list's *Dari* — the team, who made it under it — opens a popover with the team's card and the person's, never the record — `FromCell` — 🔄 2026-12-24 REVERSED: no popover — [a-lists-team-is-its-name-over-its-code](#a-lists-team-is-its-name-over-its-code) | the warehouse's custom shipment list, 2026-12-19 |
| [a-list-product-cell-is-the-restock-lists](#a-list-product-cell-is-the-restock-lists) | a list row's products read as the restock lists' — how many and how many pieces, the first SKU, *+N lainnya* opening them all in `ProductLinesDialog` | the warehouse's custom shipment list, 2026-12-19 |
| [a-product-dialog-names-its-record](#a-product-dialog-names-its-record) | the product dialog opened from a list is headed by its record's identity card · 🔄 2026-12-21: the title names the record instead — [a-product-dialog-is-titled-by-its-record](#a-product-dialog-is-titled-by-its-record) | the restock lists and the warehouse's custom shipment list, 2026-12-19 |
| [a-tag-cell-offers-a-plus-and-opens-its-editor](#a-tag-cell-offers-a-plus-and-opens-its-editor) | for whoever may tag, a list's tag cell opens Ubah Tag and not the record; a round grey + while it holds none; that cell alone a step darker under the pointer — the restock list's rule, for every tagged list | the warehouse's custom shipment list, 2026-12-19 |
| [a-default-story-pins-no-viewport](#a-default-story-pins-no-viewport) | a page's Default story — and its file's meta — sets no viewport; only Mobile and a story that measures a width set their own | the custom shipment accept page, 2026-12-19 |
| [a-foot-button-takes-the-tab-bars-place](#a-foot-button-takes-the-tab-bars-place) | on a phone, a page that keeps its act floating at the foot of the screen shows no tab bar under it — `PhoneFoot` | the three accept pages, 2026-12-19 |
| [a-phones-dialog-is-a-drawer](#a-phones-dialog-is-a-drawer) | from now on a phone opens a drawer from the bottom where a desktop opens a dialog — starting with the accept pages' confirm | the three accept pages, 2026-12-19 |
| [a-button-says-its-act-and-counts-in-a-circle](#a-button-says-its-act-and-counts-in-a-circle) | a button acting on several things says the act alone — no *Tandai*, no noun — and how many in a circle after it — `ButtonCount` | the three pick lists, 2026-12-19 |
| [a-phone-pages-main-act-is-the-big-button-at-the-foot](#a-phone-pages-main-act-is-the-big-button-at-the-foot) | on a phone a detail page's acts are at the foot of the screen: the main one (or the only one) the big button, a second its icon, the rest behind ⋯ in a drawer — on the tab they belong to — `FootActions` — 🔄 2026-12-24: bordered, not filled, on a page that is read | the warehouse's restock, transfer and custom shipment pages, 2026-12-19 |
| [a-phone-detail-page-has-no-tab-bar](#a-phone-detail-page-has-no-tab-bar) | a detail page whose acts are at the foot shows no tab bar on any of its tabs | the same three pages, 2026-12-19 |
| [a-phone-titles-badges-sit-beside-it](#a-phone-titles-badges-sit-beside-it) | with the acts gone from a phone's title row, one or two badges sit beside the title where there is room | the same three pages, 2026-12-19 |
| [a-single-note-is-a-grey-alert-over-the-lines](#a-single-note-is-a-grey-alert-over-the-lines) | on a phone, a note that is one and cannot be added to has no tab: it is a grey alert on the products tab, under the summary and over the lines — `NoteAlert` | the warehouse's transfer and custom shipment pages, 2026-12-19 |
| [every-history-is-drawn-as-the-restocks](#every-history-is-drawn-as-the-restocks) | every Riwayat is drawn as the restock's: the icon centred on its step, the line icon to icon, the date and the person first, then what was done with its status badges, then one small quiet line of why · 🔄 2026-12-21: newest first by default — [a-timeline-reads-newest-first](#a-timeline-reads-newest-first) | the custom shipment's Riwayat, 2026-12-19 |
| [a-phones-selectable-card-is-tapped-to-pick-and-held-to-open](#a-phones-selectable-card-is-tapped-to-pick-and-held-to-open) | on a phone a card that can be picked is picked by a tap, and held it opens its record — it replaces the hold that picked | the warehouse's restock, transfer and custom shipment lists, 2026-12-21 |
| [a-timeline-reads-newest-first](#a-timeline-reads-newest-first) | every timeline on a detail page reads newest first until a toggle turns it over — a button at the title's right on a desktop, a full-width segmented pair over the card on a phone | the restock, transfer and custom shipment pages, 2026-12-21 |
| [a-timelines-transaction-is-an-identity-card-under-its-note](#a-timelines-transaction-is-an-identity-card-under-its-note) | a timeline step that moved money or a parcel shows it as an identity card under its note, in the step's grey card; one that links opens on a click anywhere and lifts | a restock's Resolusi, 2026-12-21 |
| [a-detail-shows-its-references-as-pills](#a-detail-shows-its-references-as-pills) | a detail page's order id and resi are outlined copy pills under its title, a size up on a phone | the restock, transfer and custom shipment pages, 2026-12-21 |
| [a-product-dialog-is-titled-by-its-record](#a-product-dialog-is-titled-by-its-record) | the product dialog's title names the record — *Produk Restok #501* — and carries no identity card; two badges say how much | the restock, transfer and custom shipment lists, 2026-12-21 |
| [a-phone-subtitle-is-one-short-line](#a-phone-subtitle-is-one-short-line) | on a phone the line under a page's title is a shorter sentence on one line | the selling restock list, 2026-12-21 |
| [a-picker-option-leads-with-its-kind](#a-picker-option-leads-with-its-kind) | an account or a warehouse option is an identity: its kind's icon in a tile, the name on its own line, and under it the account's provider and last four, or the warehouse's code as a badge; the account picker is a search select — 🔄 2027-01-02: a shop by its marketplace's logo and a person by their picture too, the code or the username as the badge | the restock form, 2026-12-22 |
| [a-phones-pickers-are-drawers](#a-phones-pickers-are-drawers) | on a phone every picker of a form opens a drawer from the bottom — a select's field opens its options there (`SelectSheet`), the product and supplier popups rise as drawers (`DialogSheet`); the product picker is a list a tap picks — 🔄 2026-12-26: a rack's and a product's select take `sheetTitle`, so the drawer says what is being picked | the restock form, 2026-12-22 |
| [a-pager-with-a-total-numbers-every-page](#a-pager-with-a-total-numbers-every-page) | a pager whose list gives its total numbers every page at once, 1 2 3 … n; a short list in a popup that is only stepped through has the arrows alone | the restock form's popups, 2026-12-22 |
| [own-pickers-carry-no-team-badge](#own-pickers-carry-no-team-badge) | a product picker that lists only the caller's own products draws no team badge on its rows | the restock and transfer forms, 2026-12-22 |
| [an-act-names-its-record-and-its-status-move](#an-act-names-its-record-and-its-status-move) | a dialog acting on one record carries its identity card at the top and, when the act moves a status, *Status berubah* from → to | the restock list, then the transfer list, 2026-12-22 |
| [a-file-is-refused-on-the-field](#a-file-is-refused-on-the-field) | an upload checks the file's size and kind on its field, before anything is sent, and says which on a red field | the restock form, 2026-12-22 |
| [a-problem-card-leads-with-its-icon](#a-problem-card-leads-with-its-icon) | a broken or missing card under a line carries its kind's icon at its start — none where a photo leads it | the transfer page, 2026-12-22 |
| [a-phones-bulk-bar-is-at-the-foot](#a-phones-bulk-bar-is-at-the-foot) | on a phone no bulk card stands over the list: from the first pick on, the count, *Batalkan Pilihan* and the acts are at the screen's foot, in the tab bar's place, and *Pilih semua* takes the hint's line | the warehouse's restock, transfer and custom shipment lists, its order list, 2026-12-23 |
| [an-upload-the-owner-names-is-a-drop-box](#an-upload-the-owner-names-is-a-drop-box) | an upload the owner names is the drop box across its form — one file or several, one not sent yet with its size; the others stay as they are | orders, transfers, payments, the settlement import, 2026-12-23 |
| [the-tag-filter-stays-on-one-line](#the-tag-filter-stays-on-one-line) | a tag filter shows its first pick and *+N*, never a second line; open, the picks leave the field to the search | every tagged list, 2026-12-23 |
| [every-ubah-tag-opens-with-its-records-card](#every-ubah-tag-opens-with-its-records-card) | every *Ubah Tag* popup leads with its record's identity card — an order's, a product's, a parcel's, as the restock's | every tagged list, 2026-12-23 |
| [who-pays-the-courier-reads-dibayar](#who-pays-the-courier-reads-dibayar) | who pays a courier is *Dibayar gudang* or *Dibayar tim* on every screen, never *Gudang bayar* / *Kami bayar* | custom shipments, transfers, 2026-12-23 |
| [a-search-marks-what-it-found](#a-search-marks-what-it-found) | on a searched list the matched text is marked yellow — only in what that list's search really reads; a phone card says the match it does not draw — 🔄 2026-12-26: the racks too (code and name), and a count's racks and rows | restocks, transfers, custom shipments, returns, batches, 2026-12-24 |
| [a-phones-date-filter-is-a-drawer](#a-phones-date-filter-is-a-drawer) | on a phone a date filter opens its panel as a drawer from the bottom, never a panel hanging from the field — a list page's too, over the filter sheet | every Inventaris list and page with a date filter, 2026-12-24 |
| [a-lists-team-is-its-name-over-its-code](#a-lists-team-is-its-name-over-its-code) | a list's team or warehouse is its name in the row's own type over a small badge of its code — no icon, no picture, nothing to click or copy; who made the record is under its date | the restock, transfer, custom shipment, return and batch lists, 2026-12-24 |
| [a-picker-of-one-kind-of-team-shows-its-code](#a-picker-of-one-kind-of-team-shows-its-code) | a team filter that offers one kind of team shows a small round picture, the name and the code — not the kind on every row | the warehouse's Inventaris lists, 2026-12-24 |
| [an-odd-strip-stands-its-lead-tall](#an-odd-strip-stands-its-lead-tall) | on a phone a summary of an odd number of cards stands its lead at the left over two rows; an even number pairs up two by two | the warehouse's restock list, 2026-12-26 |
| [a-phone-card-with-acts-is-held-for-them](#a-phone-card-with-acts-is-held-for-them) | a phone card draws no ⋯ — a tap opens its record, a hold its acts, and a line over the list says so | the selling restocks, 2026-12-26 |
| [a-movement-names-and-opens-its-record](#a-movement-names-and-opens-its-record) | a stock history's line names the record behind it — *Restok #503* — and opens it | a rack's page, 2026-12-26 |
| [a-search-alone-has-no-reset](#a-search-alone-has-no-reset) | a strip that is its search alone has no Reset — the search's own × empties it | the rack list, 2026-12-26 |
| [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle) | the team card opens a *Ganti Tim* window in the middle — a search box on top, type chips with counts, the teams used last, every team by type A–Z three to a row; Root's *Semua tim* is a second tab; Ctrl K; the phone keeps its drawer | — |
| [a-phones-statuses-are-pills-on-many-rows](#a-phones-statuses-are-pills-on-many-rows) | on a phone a list's statuses are pills with their icons on as many rows as they need — never a row that scrolls sideways | the warehouse's restock list, then every list with statuses, 2027-01-02 |
| [the-all-tab-reads-semua](#the-all-tab-reads-semua) | the tab that narrows nothing is *Semua*, not *Semua Status* | orders, restocks, transfers, 2027-01-02 |
| [a-status-tabs-figures-copy-as-bare-numbers](#a-status-tabs-figures-copy-as-bare-numbers) | under one status every figure of the statistics copies, as the number alone — *1175000*, never *Rp 1.175.000* | orders, restocks, transfers, 2027-01-02 |

## a-list-summary-is-the-order-lists-card-strip

> Owner, in chat (2026-10-02): *"aku ingin statistik designnya seperti di order list"*.

```mermaid
flowchart LR
  L["any list screen"] --> S["SummaryStrip"]
  S --> C1["SummaryCard — label · figure · quiet line"]
  S --> C2["SummaryCard"]
  S --> C3["…"]
```

| | |
| --- | --- |
| component | `SummaryStrip` + `SummaryCard` (`features/orders/SummaryCard.tsx`) — never a screen's own stat box |
| a card | a label, ONE figure, one quiet line under it |
| width | the strip fills the row, no card wider than its share (1/5 on a large screen) |
| scope | the figures describe what the list's filters select — never just the page on screen |
| a figure that cannot be computed | not shown — a card is removed rather than filled from the page or left as a dash |

## a-date-range-filter-is-the-order-lists-picker

> Owner, in chat (2026-10-02): *"rentang tanggal gunakan seperti order list"*.

| | |
| --- | --- |
| component | `DateRangePicker` (quick ranges + a calendar), inside the shared `FilterBar` |
| which date | when the list's date is not the obvious one, the picker's field segment NAMES it (e.g. *Last moved*), so it is never read as the order date |
| on a phone | in the filter sheet, full width |
| any change | back to page 1 |

## a-table-sorts-from-its-headings

> Owner, in chat (2026-10-02): *"sort akan lebih baik jika bisa tiap heading"* — and *"cukup bolak-balik"*.

```mermaid
stateDiagram-v2
  [*] --> Opening: the list's own question
  Opening --> Desc: click a heading
  Desc --> Asc: click it again
  Asc --> Desc: click it again
```

| | |
| --- | --- |
| a click | a new heading starts at **largest first**; the active heading flips — **two states**, never a third back to the default |
| shown | an arrow on the active heading, ⇅ on the others that sort |
| not sortable | a column whose order would mean nothing (a name the server does not hold) |
| who sorts | the server, over the whole set — a page is never re-sorted on the client |
| on a phone | no headings to tap, so the filter sheet carries a *Sort* control with each heading's two directions |

## the-pager-is-always-on-screen

> Owner, in chat (2026-10-02): *"tampilkan saja, selalu"* on the settlement list, then *"+paging selalu tampil"* —
> for every list.

```mermaid
flowchart LR
  L["any paged list"] --> P{"how many pages?"}
  P -->|"many"| A["page X of N"]
  P -->|"one"| B["1 of 1, both arrows off"]
  P -->|"none"| C["1 of 1, both arrows off"]
```

| | |
| --- | --- |
| control | the shared `Pagination` — it no longer hides itself; the opt-in `alwaysShow` it briefly had is gone |
| empty list | reads as one page, never *1 of 0* |
| per page | wherever a list offers sizes, the selector sits beside it on one page too |
| first load | a page may still hold the pager back while its first rows load — that is a spinner, not a list |

It widens [the-settlement-list-always-shows-its-pager](order_settlement_decision.md#the-settlement-list-always-shows-its-pager)
from one list to all of them. A list used to lose its pager when everything fitted, so a short list and a broken
one looked alike — and the per-page choice vanished exactly when somebody wanted fewer rows.

## one-context-per-column-and-never-three-lines

> Owner, in chat (2026-09-28): *"1 line lebih dari 2 baris"* · *"konteks berbeda di satukan (toko dan
> gudang), beli.margin tidak masalah"* · *"tanggal bedakan saja columnnya, status belum kamu bedakan
> jadi tidak lurus kebawah"*.

⚠ **This REPLACES `the-row-is-six-cells-not-twelve-columns`.** That decision paired twelve facts into
six cells and treated pairing as the way to fit a wide table. Two rules replace it:

| | |
| --- | --- |
| **1. No cell is more than two lines** | one row of the table is one row of reading |
| **2. One context per cell** | pairing is for ONE FACT READ TWICE, never for two questions |

**What was wrong with the old pairing** is not that it was dense — it is that it answered two questions
in one place. Toko and Gudang are not one fact; somebody scanning for *which warehouse* had to read past
a shop name to get there.

```mermaid
flowchart TB
  subgraph before["six paired cells"]
    A["Toko + Gudang"]
    B["#id + ref + status + resi"]
    C["dibuat + MP date + status date"]
    D["Beli + margin"]
  end
  subgraph after["one context per column"]
    A1["Toko + its badge"] --- A2["Gudang dropped"]
    B1["#id alone"] --- B2["ref + status"] --- B3["Resi"]
    C1["dibuat + oleh"] --- C2["Tgl MP + deadline"] --- C3["Tgl status"]
    D1["Beli"] --- D2["Total MP + margin"]
  end
  A --> A1
  B --> B1
  C --> C1
  D --> D1
```

⚠ **THE RULE IS THE TEST, NOT THE PAIRS.** Which facts count as one took several rounds, and every
pairing below had to earn its second line by being the SAME fact read twice — the marketplace's name for
the order and where that order stands; the storefront's order time and the deadline it starts. A pair
that merely had room is what the rule rejects.

**The columns, in order** — nine, and only four carry a second line:

| | column | line 1 | line 2 |
| --- | --- | --- | --- |
| 1 | ID Order | the marketplace's reference, **copyable** | the status badge |
| 2 | Resi | the tracking number, **copyable** | |
| 3 | Toko *or* Tim | the shop's name | its marketplace badge |
| 4 | Dipesan | our date | `oleh <nama>` |
| 5 | Tgl MP | the storefront's order date | **the ship-by deadline** |
| 6 | Tgl `<status>` | **only while a status is filtered** | |
| 7 | Beli | total beli | |
| 8 | Total MP | what the platform paid | **the margin · %** |
| 9 | Aksi | the kebab | |

**What came OFF the row, and why.** Both answer *tell me about this order* rather than *which order do
I want* — which is the test a column has to pass:

| dropped | |
| --- | --- |
| **Penerima** (owner) | the search box already reaches the customer's name, so finding one never needed a column to look at |
| **Gudang** (owner) | a seller's orders nearly all ship from the same building, and the crew reading its own queue would see its own name twenty times |
| **`#id`** (owner) | nothing reads it. The marketplace reference is what a buyer, a shop and a courier all quote; our number survives as the row's link target and its testid, not as a column |

**Where each pair landed, and why it is ONE fact rather than two:**

| pair | why they belong together |
| --- | --- |
| ID Order / status | the marketplace's name for the order, and where that order has got to |
| Toko / marketplace badge | two storefronts often share a name — the pair IS the identifier |
| Tgl MP / deadline | **causal**: the ship-by window runs FROM the storefront's order time |
| Total MP / margin | the margin is `harga MP − total beli`, measured against the figure above it |
| Dipesan / `oleh` | one event: when we wrote it down, and who did |

⚠ **THE STATUS MOVED TWICE, and the second move is not a reversal of the first.** It began on the second
line of the `#id` cell, where the badges did not line up down the page. A column of its own fixed that;
under the marketplace reference it is line 2 on *every* row, so they line up there too — and it costs no
column.

⚠ **THE TWO COPYABLE FIELDS ARE THE TWO THAT LEAVE THE APP.** The marketplace reference is pasted into
the platform's dashboard and the resi into a courier's tracking page or a reply to a buyer. Our `#id` is
quoted across a room, not pasted, so it is not copyable. Both stop the row's navigate — without that,
copying a number would also leave the page and nobody would see it happen.

⚠ **THE DEADLINE SAT UNDER THE RESI FOR ONE ROUND, and moved because the premise was wrong.** The pairing
there assumed a resi appears only at handover, so the two would never coexist — but *"resi pasti ada"*
(owner): the marketplace prints the label at confirmation, which is exactly why the action table offers
*Edit Resi* on `created` and `process`. The resi answers *which parcel*, the deadline *when it has to go*.

⚠ **The price is a wider table, and that is accepted.** The page still never scrolls sideways — the table
scrolls inside its own box (measured at 400px). Five of the nine columns are a single line.

⚠ **One column appears and disappears**: the status date only exists under the tab that asks for it,
because a permanently blank column is one people learn to skip.

🔄 *(2026-12-01, owner)* Column 9 *Aksi — the kebab* is replaced by [a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): the row's right end holds only its crucial action; the rest opens on right-click (a ⋯ per block on a phone). ⛔ Not built yet.

## the-phone-header-is-one-row

> Owner, in chat (2026-09-30): *"heading yang sticky top terlalu ramai"*.

Below `md` the sticky block is **one row** (back, the order number, the stage, `⋯`) and the section
chips under it. It was 153px and is now 109px.

```mermaid
flowchart TB
  subgraph "before — three rows"
    A1["back · Order #101 · Pending · deadline ⚠"]
    A2["Edit Tracking Number ⚠ · ⋯ · ⚠"]
    A3["chips"]
  end
  subgraph "after — one row and the chips"
    B1["back · Order #101 · Pending · ⋯"]
    B2["chips"]
  end
  B1 -.-> D["deadline ⚠ — first line UNDER the sticky block"]
  B1 -.-> L["lifecycle ⚠ — beside the stepper"]
```

| moved | to | why |
| --- | --- | --- |
| every action | the `⋯` menu, even when it holds only one | a labelled button was what wrapped the header onto a second row. On a phone a menu costs a tap and a button costs the header's height |
| the deadline and its ⚠ | the first line under the header | still the first thing read, but it scrolls away |
| the lifecycle ⚠ | beside the stepper | the steps it is about: retur, selesai, lost |

The desktop header is unchanged.

🔄 **2026-12-17** — on the warehouse's restock page a phone's status and marks are a line UNDER the title (the resi), not in its row — the page's title and the sticky bar alike ([the-phones-restock-badges-sit-under-the-resi](restock_decision.md#the-phones-restock-badges-sit-under-the-resi)). ⚠ Said on that page only: the other phone headers keep the status in their row until the owner says otherwise.

## a-phone-reads-each-line-as-a-block

> Owner, in chat (2026-09-30): *"product itemsnya kepotong-potong karena terlalu sempit"*.

Below `md` the item table becomes **one block per line**: the marketplace's title, then our product,
then `harga beli × qty · team` on the left and the line total on the right. At 390px the five-column
table clamped both names to a word each, and qty and the line total sat off the edge. The ⚠ for the
picture and the marketplace title move to the section title, since there is no column header on a phone.

```mermaid
flowchart TB
  L1["Scraped · MP-8841-1 — the marketplace's title, full width"]
  L2["picture · our product name · SKU"]
  L3["Rp 48.000 × 2 · Toko Melati  ………  Rp 96.000"]
  L1 --> L2 --> L3
```

## a-phone-filters-from-a-sheet

> Owner, in chat (2026-09-30): *"bentuk filter di order list cukup berantakan pada tampilan mobile"*.

Below `md`, `FilterBar` draws one row — the search and a **Filter** button — and puts every other control in a
bottom sheet, each at the full width. Desktop is unchanged.

```mermaid
flowchart LR
  R["row: search · Filter (count)"] -->|"tap Filter"| S["bottom sheet — warehouse, creator, marketplace, shop, dates, full width"]
  S -->|"Done"| R
  S -->|"Clear Filters"| R
```

| | before | after |
| --- | --- | --- |
| phone | six controls in six ragged rows (15rem, 13rem, `auto`), ~280px before the tabs | one 36px row |
| Filter button | — | counts what is narrowing the list (search included) |
| Clear | inline, while filtering | in the sheet's footer, beside Done |
| applying | live | still live — Done only closes the sheet, it is not an Apply |

- The search stays out of the sheet because it is the one control used on every visit.
- `FilterBar` finds the search by type, so the order list writes one set of children for both layouts, and a
  `FilterField` becomes a full-width row inside the sheet (its control too — the date button has a minimum
  width of its own).
- A JS breakpoint, never CSS, so every control mounts once.
- The story runner's canvas is phone-width, so the list's filter stories open the sheet first.

## a-summary-card-is-at-most-a-fifth

> Owner, in chat (2026-09-30): *"jadi strech, gini aja, di layar 2k maksimal widthnya 1/5, dan untuk ukuran di
> bawahnya kamu sesuaikan"*.

`SummaryStrip` (in `features/orders/SummaryCard.tsx`) replaces the bare grid on all three strips — the order
list's piles, its measure cards, and the drafts page's cards.

| screen | widest a card may be |
| --- | --- |
| ≥ 1536px (`2xl`, including 2K) | 1/5 |
| ≥ 1024px (`lg`) | 1/4 |
| ≥ 768px (`md`) | 1/3 |
| phone | 1/2 |

```mermaid
flowchart LR
  N{"cards vs cap"} -->|"more cards than the cap"| F["auto-fit of 8.5rem — fill the row, already under the cap"]
  N -->|"as many or fewer"| C["exactly cap columns — each card is the cap, the rest of the row empty"]
```

Measured at 2560px: three draft cards at 0.196 of the strip each, seven measure cards at 0.139, the piles
filling the row. At 1440px the draft cards are 1/4. The count decides the layout because CSS grid alone
cannot say *fill the row, but at most 1/5*: `auto-fit` stretched few cards, `auto-fill` shrank many.

## a-badge-stacks-under-its-text-when-the-table-is-cramped

> Owner, in chat (2026-10-03), on the settlement ledger's Type and Source: *"untuk kolom semacam ini rulenya: jika
> tabel terlalu banyak kolom sampai harus buat scroll, taruh badge contoh sumber, di bawah teks/element contoh jenis ·
> jika tabel renggang dan banyak space, pisah saja, tidak masalah · kalau di tampilan mobile gunakan yang atas bawah"*.

```mermaid
flowchart LR
  T["a text column + a badge that qualifies it"] --> Q{"would the table scroll?"}
  Q -->|"no — roomy"| A["two columns: Type · Source"]
  Q -->|"yes — cramped"| B["one column: the type, the badge on its second line"]
  P["a phone"] --> B
```

| | |
| --- | --- |
| applies to | a column whose value is qualified by a badge — an entry's type and its source is the first case |
| roomy | separate columns |
| cramped | the badge on the text's second line, and its column is gone — the cell stays at two lines ([one-context-per-column-and-never-three-lines](#one-context-per-column-and-never-three-lines)) |
| a phone | always the stacked form |
| how it is decided | measured, not guessed by screen width: watch the table's scroll container, stack the moment the roomy layout would overflow, unstack only once the container is as wide as the roomy layout needed — so the two cannot flicker at the edge. ⚠ No table uses it today: the ledger, its first user, moved its badge into Detail ([the-ledger-type-column-reads-sumber](order_settlement_decision.md#the-ledger-type-column-reads-sumber)) and its hook went with it |

⚠ Stacking removes ONE column. A table that still does not fit after it — a ledger on a 360px screen — is the
phone's block layout's job ([a-phone-reads-each-line-as-a-block](#a-phone-reads-each-line-as-a-block)), not this rule's.

## a-summary-card-is-grey-with-a-thin-border

> Owner, in chat (2026-10-03), on the ledger's cards: *"summary cards → background subtle / border tipis"*, and
> *"buat margin riil sedikit lebih menonjol"*, then *"true margin bisa full biru saja?"* and *"biru biasa aja, yang agak pudar"*.

| | |
| --- | --- |
| every card | `bg.muted` (a grey ground) and a 1px `border` — `bg.subtle` is white in this theme, the same as the page and the card around it, so a card used to read as an outline only |
| the lead card | `SummaryCard emphasis` — a full PALE BLUE fill (the `lead.*` tokens: Chakra's own blue, 50 / 200 / 700 — not a status, not an eighth tone) and its figure one size up. **One per strip**, or it leads nothing |
| a second quiet line | `note` — how a figure is made, under its line, in a quieter grey; only where it is not obvious |
| where | `SummaryCard` (`features/orders/SummaryCard.tsx`) — so every strip changes at once: the order list, the drafts, the settlement list, the ledger |

It amends the card's look in [a-list-summary-is-the-order-lists-card-strip](#a-list-summary-is-the-order-lists-card-strip);
the shape — a label, one figure, a quiet line — is unchanged.

## a-negative-amount-puts-its-minus-before-rp

> Owner, in chat (2026-10-05), on the ledger: *"saldo formatnya samakan dengan perubahan, di perubahan adalah -Rp … di
> saldo Rp -…, dan format ini berlaku untuk semuanya, buat jadi catatan"*.

```mermaid
flowchart LR
  B["Rp -10.000 — before"] --> A["−Rp 10.000 — every money figure"]
  D["a change, a running balance"] --> S["+Rp 4.000 / −Rp 10.000 — both signs"]
```

| | |
| --- | --- |
| any negative amount | **−Rp 10.000** — the minus BEFORE the currency, the typographic "−" |
| a change or a running balance | both signs: **+Rp 4.000**, **−Rp 10.000** — its direction is the point |
| any other positive amount | bare: **Rp 120.000** |
| where | `formatRupiah`, `formatRupiahNumber`, `formatRupiahCompact` and `formatSignedRupiah` (`frontend/src/lib/money.ts`) — every money figure goes through them, so the whole app changed at once |

The sign says which way the money went. Written after the currency it was the one character nobody read — and a
ledger showed its change as *−Rp 4.500* beside a balance of *Rp -30.500*, two formats for one kind of number.

## a-chosen-option-is-in-the-main-tone

> Owner, in chat (2026-10-05), on the add-entry dialog: *"select harus cakra, radio select juga, warnanya buat biru
> atau mungkin ada rekomendasi, karena warna utamaku rose, untuk theme tanggalnya juga sesuaikan warnanya"* — then,
> once the submit was rose beside an indigo pick: *"Arah warnanya merah saja kalau gitu, samakan"*.

```mermaid
flowchart LR
  T["theme.ts"] --> R["radioGroup, radioCard — on the root"]
  T --> C["datePicker — on the CONTENT"]
  R --> P["brand palette — rose"]
  C --> P
  B["a form's submit button"] --> P
```

| | |
| --- | --- |
| a chosen radio · radio card | its mark and its card's line in **brand** (rose-600) — the colour of the form's submit beside it |
| the calendar | the chosen day filled in rose; today's underline and a hovered day in its pale steps |
| why | one accent per form: the action and the pick in the same colour. The default palette drew both near-black |
| tried first | indigo (`primary`), recommended to keep rose for actions — reversed the same day: a rose submit beside an indigo pick read as two accents |
| where | `theme.ts` only. ⚠ the calendar's palette is set on its **content**: it opens in a portal, outside the root, and a palette is inherited down the DOM |
| not yet | a checkbox and a switch still use the default palette — not asked |

## chakra-first-whenever-it-has-the-component

> Owner, in chat (2026-10-05), on the add-entry dialog: *"catatan textarea, komponen kalau ada kita akan pakai cakra,
> catat itu saja"*.

```mermaid
flowchart LR
  N["a control is needed"] --> Q{"does Chakra have it?"}
  Q -->|"yes"| C["Chakra's own component"]
  Q -->|"no"| A["ask first, then a native element"]
```

| the need | Chakra's component | not |
| --- | --- | --- |
| pick one of a list | `Select` (composable) — `Combobox` when the set grows | `NativeSelect`, `<select>` |
| one of two or three choices | `RadioCard` / `RadioGroup` | two buttons toggling solid and outline |
| a sentence of text | `Textarea` | a one-line `Input` |
| a date | `DatePicker` (ours, on Chakra's) | `<input type="date">` |

It sharpens what CLAUDE.md already says ("build UI from Chakra UI v3 components"): a Chakra component that only
wraps the native element — `NativeSelect` — does not count when Chakra has the full one.

## a-money-field-shows-0-until-typed

> Owner, in chat (2026-10-05), on the add-entry dialog's amount: *"input price ada placeholder 0 secara default"*.

```
Jumlah
[ Rp  0              ]   ← the placeholder, in the quiet ink — the value is still ""
[ Rp  45.000         ]   ← once typed
```

| | |
| --- | --- |
| where | `CurrencyInput`'s default `placeholder` — so every money field gets it, and a caller may still pass its own |
| the value | stays `""` until a digit is typed: an empty field is a person who has not answered, not a zero |
| was | an empty box on most forms; four forms typed `placeholder="0"` by hand, now removed as the default |

## clear-filters-is-red-and-bold

> Owner, in chat (2026-10-05), on the accounts list's filter strip: *"catatan, hapus filter merah bold"*.

```
[Cari …] [Semua jenis ⌄] [Semua toko ⌄] ☐ Hanya operasional   Hapus filter   ← red, bold
```

| | |
| --- | --- |
| the button | `FilterBar`'s Clear — `colorPalette="error"`, bold, still a ghost button |
| where | every list that uses `FilterBar` — the row on a desktop and the foot of the phone's sheet — set once in the component |
| when | unchanged: only while a filter is narrowing the list |
| why red | it throws away what somebody set, and on a list that looks emptier than expected it is the first thing to find |

## a-selected-tab-is-in-the-main-tone

> Owner, in chat (2026-10-05), on the accounts list's type tabs: *"warna tab warna utama"*.

*The tab's twin of [a-chosen-option-is-in-the-main-tone](#a-chosen-option-is-in-the-main-tone).*

```
[Semua 5]  [Rekening bank 2]  [Kas 1]
 ━━━━━━━━                              ← the picked tab: rose text, rose underline
```

| | |
| --- | --- |
| the picked tab | text `brand.fg`, underline `brand.solid` — rose |
| the others | unchanged — `fg.muted`, no underline |
| where | `theme.ts`, the `line` variant — every tab row in the app, the order list's status tabs and the vertical detail tabs included |
| the count badge | stays grey — the colour is set by token on the trigger, not as a palette the badge would inherit |

## a-search-select-reopens-whole

> Owner, in chat (2026-10-05), on `ShopSelect`: *"ada 1 permasalah, dimana saat sudah select data, ketika panel dibuka
> lagi, dia cuma ada 1 opsi"*.

```mermaid
sequenceDiagram
  participant P as person
  participant C as the search select
  P->>C: picks Melati Store
  C->>C: the field reads Melati Store — a label, not a search
  P->>C: opens it again
  C-->>P: every shop, Melati Store ticked
```

| | |
| --- | --- |
| what searches | a keystroke only — `reason === "input-change"` |
| what starts over | a pick, a blur, a clear, and opening the panel by a click or an arrow key |
| why the open half too | typing *Warehouse Admin* and picking *Warehouse Admin* leaves the field's text unchanged, so no pick-change ever fires — the typed search would stay |
| where | `searchOnlyWhatIsTyped(filter)` in `frontend/src/lib/comboboxSearch.ts`, spread on the `Combobox.Root` of every search select that filters in the browser: Shop, Supplier, Shipping, ShipmentChannel, Team, Role · AddressPicker already did it inline |
| not changed | the server-search ones (User, Product): their list IS the answer to what is typed, and a blank term asks for nothing |

## a-checked-box-is-in-the-main-tone

> Owner, in chat (2026-10-06): *"theme checkbox sesuaikan"*.

*The checkbox's twin of [a-chosen-option-is-in-the-main-tone](#a-chosen-option-is-in-the-main-tone).*

| | |
| --- | --- |
| the box | ticked: filled `brand.solid`, rose — was the default near-black beside rose radios |
| where | `theme.ts`, `checkbox` on its root — every checkbox in the app |

🔄 *(2026-12-02)* **A switch that is on, too** — owner, on the print page's settings: *"switch merah juga"*. `theme.ts`
sets `switch` on its root to `brand`, so every switch in the app is rose when on (the phone's theme and language switches
already asked for it by hand).

## a-segmented-choice-is-in-the-main-tone

> Owner, in chat (2026-10-07), on the account report: *"pill harian bulanan tahunan kurang bagus dan sesuai
> temaku, mungkin ditambah icon juga lebih bagus"*.

*The segmented control's twin of [a-chosen-option-is-in-the-main-tone](#a-chosen-option-is-in-the-main-tone) and
[a-selected-tab-is-in-the-main-tone](#a-selected-tab-is-in-the-main-tone).*

```
before   ░[ Harian ]░  Bulanan  ░  Tahunan ░     grey trough, a white raised chip, a size taller than a field
after    │[▣ Harian]  ▦ Bulanan │ ▤ Tahunan │      a field's box; the pick pale rose, its label rose
```

| | |
| --- | --- |
| the box | white, a thin `border`, 36px — the height of a field at `sm`, so it lines up with the filters beside it |
| the pick | filled `brand.subtle`, its label `brand.fg`; the others `fg.muted` — colour only, no bold, so the words do not shift as the pick moves |
| hover | rose too, the chosen segment included — never black (owner, same day: *"activenya saat hover bukan hitam"*) |
| the grain picker | an icon per grain — `Calendar1` a day, `CalendarDays` a month, `CalendarRange` a year — in `PeriodGrainPicker` |
| where | `theme.ts`, `segmentGroup` — every segmented control: the grain picker (account report, settlement report, daily statement), the phone menu's theme and language switches, the order draft's rows, the pick queue, the restock labels |

## a-date-speaks-the-apps-language

> Owner, in chat (2026-10-08), on an account's *Terakhir dicek*: *"yesterday tidak ikut i18n?"*.

| | |
| --- | --- |
| the bug | `lib/datetime`'s formatters passed `undefined` as the locale — the BROWSER's — so an English browser printed *yesterday* and *Oct 7, 2026* on a screen switched to Bahasa Indonesia |
| now | `formatUnixDate`, `formatUnixDateTime`, `formatRfc3339DateTime` and `formatUnixRelative` read i18next's current language on every call: *kemarin*, *7 Okt 2026* |
| pinned | the account page's `DatesFollowTheAppsLanguage` story, under the Indonesian locale |
| still open | seven pages keep a local copy of the date formatter with `undefined` (balance, batch-detail, batch-receipt, batches, restock-accept, restock-labels, warehouse-product) — the same bug, not touched yet |

## the-desktop-shell-has-no-top-bar

> Owner, in chat (2026-10-08): *"di app shell, kita tidak perlu heading yang ada breadcrumbnya"*.

```
before                                          now
┌──────────┬────────────────────────────────┐   ┌──────────┬────────────────────────────────┐
│ sidebar  │ Toko Melati › Orders  🔍  🔔    │   │ sidebar  │ the page, from the top          │
│          ├────────────────────────────────┤   │          │                                │
│          │ the page                        │   │          │                                │
└──────────┴────────────────────────────────┘   └──────────┴────────────────────────────────┘
```

| | |
| --- | --- |
| gone | the desktop top bar, whole: the breadcrumb (team › screen), the search box and the notifications bell — neither was wired to a service, and the bell carried a dot that announced nothing |
| why it is not missed | the team is the sidebar's switcher, the screen its lit item — the breadcrumb said both a second time |
| gone with it | the hamburger and the sidebar's off-canvas drawer and backdrop. The desktop shell mounts only at 768px and wider, where the hamburger was hidden — the drawer could not be opened |
| stays | the sidebar, the non-member strip ([a-non-member-root-acts-under-a-strip](../../business/user/context_decision.md#a-non-member-root-acts-under-a-strip)), the page canvas chosen by route — 🔄 since gone, [every-page-is-on-one-canvas](#every-page-is-on-one-canvas) |
| the phone | unchanged — its compact top bar (team chip, screen name, notifications) is not a breadcrumb |
| a page with no heading of its own | **Produk** (`products`) and **Restok** (`restock-selling`) leaned on the breadcrumb for their name, and now have none on a desktop — not changed here |

🔄 **2026-12-09** — the bell comes back without the top bar: in the sidebar's logo row, with the current team's unread count ([the-bell-is-a-teams-notification-feed](../../business/notification/context_decision.md#the-bell-is-a-teams-notification-feed), owner *"A"*) — from backlog #333 on.

## the-sidebar-is-in-sections

> Owner, in chat (2026-10-08), after asking what a sidebar usually holds and seeing it drawn: *"oke, kita coba"*.

```
selling team                     warehouse team
▌Beranda                         ▌Beranda
OPERASIONAL                      OPERASIONAL
  Produk ›  Inventaris ›           Produk  Pesanan
  Pemasok ›  Toko  Pesanan         Inventaris ›        ← up from under the money
KEUANGAN                         KEUANGAN
  Biaya  Kewajiban (3)             Laporan  Kewajiban (1)
  Penyelesaian …  Akun Keuangan    Akun Keuangan
TIM                              TIM
  Pengguna  Pengaturan             Pengguna  Pengaturan
(A) ani ⇅ → Profil · Tema · Bahasa · Keluar
```

| | |
| --- | --- |
| the sections | Home first, no heading · **Operasional** — the team's work · **Keuangan** — its money · **Tim** — its people. A section with nothing in it for this team and role is not drawn, heading and all |
| the heading | small, bold, uppercase, `fg.subtle`, at the items' left edge — a label, never a control |
| where | `menuSectionsFor` in `nav.ts`; `menuFor` is the same sections as one list, for "where am I", the phone's sheet and the bottom bar |
| the count | **Kewajiban** carries the payments waiting for this team to confirm — `LiabilityPositionList`'s whole-set `awaiting_confirmation`, read on a one-row page. Never a 0. Asked again on every navigation, since the sidebar never remounts; a payment recorded, confirmed or rejected refreshes it too |
| Profile | out of the menu, into the user card's menu, above Tema — it is the person's page, not the team's. Still in `menuFor`, so `/profile` is matched and named |
| a warehouse | **Inventaris** moves up into Operasional, beside Pesanan — it sat below the money while the menu was one column |
| the phone | unchanged for now: the More sheet draws `menuFor` as before — its groups are already open, uppercase sections, so a second heading level is not added there |

🔄 *(2026-12-10)* **Notifikasi joins the menu, right under Beranda, no heading, with its unread count** — [notifications-open-from-a-menu-item-and-their-page](../../business/notification/context_decision.md#notifications-open-from-a-menu-item-and-their-page) (owner *"A"*); the bell leaves the logo row.

🔄 *(2026-12-15)* **The phone's menu sheet takes the sections too** — this table's *the phone* row is reversed. Owner A in revamp_dev's Telegram chat on #462's mock (`accepts/462/` 01–04, BEFORE 90–93; its README's *As drawn* rows are the spec): the sheet shows the sidebar's headings *OPERASIONAL · KEUANGAN · TIM*, each group's children nested under a rail, a line no group owns (Biaya) flush as its section's own line. Why: after #461 the sheet read Biaya as the last row of Akun Keuangan (the tester's note on #461).

✅ **Built 2026-12-15 — #462, card t_bdb63428 (built, e2e pending).** `frontend/src/layouts/mobile/MenuSheet.tsx` draws the menu from `menuSectionsFor` — the sidebar's headings (`menu-sheet-heading-<section>`: small, bold, uppercase, `fg.subtle`), the lead and Aplikasi headless (Aplikasi a small gap above), each group as its icon and name (a label — no chevron, always open: `sheet-group-heading-<group>`) over its children under a rail one step in (`sheet-group-children-<group>`; the children keep their icons, [a-submenu-item-has-no-icon](#a-submenu-item-has-no-icon)'s *the phone* row), a top-level line flush with the group headings. Gone: the one-level drawing (`section()` over `menuFor` minus Profil) and the prototype's `inSections` prop and stories. Kept: Notifikasi as the line above the menu, the search (a result still names its group or section), the profile view, every test id (`menu-sheet`, `menu-sheet-search`, `menu-sheet-switch`, `sheet-section-<group>` — now the group's whole block) and Aplikasi as the menu's last link; no route, menu order or desktop change. Each section is `menu-sheet-section-<lead | nav.sectionOperations | nav.sectionFinance | nav.sectionTeam | apps>`. Checks: `Layouts/Mobile/MenuSheet` — *A Selling Owner's / A Warehouse Owner's / The Root Team's Sheet Is In The Sidebar's Sections* (the sections' order, the headings, Keuangan's entries), *Biaya Is A Row After The Accounts* and its selling twin (now also outside the rail and flush with the group heading), *Biaya Is Lit As Keuangan's Own Line*; the sheet's other stories (MobileLayout, BottomNav, Financial Report / Apps Menu, the root-team shells, Notifications Shell / Live: 9 files, 112 passed) unchanged; three mutants (the rail removed, the headings dropped, a top-level line put in a rail) each red in all six new or strengthened stories.

## a-submenu-item-has-no-icon

> Owner, in chat (2026-10-08): *"submenu tidak perlu icon, ini keputusan sementara, mungkin bisa ditampilkan di sama
> depan"*. ⚠ **Provisional** — the owner's own word; read as: the icon belongs to the front level.

```
  ▣ Produk               ⌄     ← the group header keeps its icon
  │  Produk Saya               ← a child is its name alone, under the rail
  │  Temukan Produk
  ▣ Toko                       ← a top-level item keeps its icon
```

| | |
| --- | --- |
| a sub-menu item | no icon — its name under the group's rail, starting where the group's own name starts |
| the front level | unchanged: a top-level item and a group header each keep their icon |
| a collapsed sidebar | if one ever comes back, a child shows its icon there — with no names, it would be empty otherwise |
| the phone | unchanged for now — the More sheet's rows keep their icons |

## the-sidebar-collapses-to-its-icons

> Owner, in chat (2026-10-08), after the references and the drawing: *"tidak, kerjakan"* — build it, and **no**
> automatic collapse on a small laptop screen.

```
open, 258px                      collapsed, 64px            a group, clicked
┌──────────────────────────┐     ┌──────┐                   ┌──────┐ ┌────────────────┐
│ ⌂ PDC Warehouse       «  │     │  ⌂   │                   │ ▣·  ◄┼─┤ INVENTARIS     │
│ [GP Gudang Pusat     ⇅]  │     │  »   │                   └──────┘ │ Restok         │
│ ▌Beranda                 │     │ (GP) │                            │ Retur  Rak …   │
│ OPERASIONAL              │     │ [▣]  │                            └────────────────┘
│  ▣ Inventaris         ›  │     │ ──── │  ← a heading is a line
│ KEUANGAN                 │     │  ▣·  │  ← a group: icon and a dot
│  ▣ Kewajiban        (1)  │     │  ▣①  │  ← the count on the icon's corner
│ (A) ani               ⇅  │     │ (A)  │
└──────────────────────────┘     └──────┘
```

| | |
| --- | --- |
| the toggle | `«` at the right of the logo row; `»` under the mark when collapsed — one button, its name and **Ctrl+B** (⌘B) in its tooltip. Ctrl+B is ignored while typing in a field |
| remembered | in this browser (`wh-sidebar-collapsed`); **open by default**; never collapsed automatically, whatever the width |
| an item | its icon, centred; its name in a tooltip to the right and as the link's accessible name |
| a heading | a thin line |
| a group | its icon and a small dot; tinted while you are inside it. **A click** opens a flyout to its right — the group's name, then its children by name (no icons, [a-submenu-item-has-no-icon](#a-submenu-item-has-no-icon)). Never a hover. Escape, an outside click or going somewhere shuts it; a shut flyout is unmounted |
| the count | a small figure on Kewajiban's icon; the tooltip reads *Kewajiban · 1 menunggu konfirmasi Anda* |
| the team and the user | the team's avatar opens the same switcher; the user's avatar the same menu (to its right) |
| the page | gains the width — 258px → 64px |
| the phone | unchanged — it has its own shell |

**Supersedes** the *a collapsed sidebar* row of [a-submenu-item-has-no-icon](#a-submenu-item-has-no-icon): a child is
never drawn as an icon on the rail — it is reached through its group's flyout, by name.

## superseded-the-workspace-opens-under-its-card

> ⛔ **SUPERSEDED** by [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle) — 2026-12-30: the desktop card opens a window in the middle, not a panel under it.

> Owner, in chat (2026-10-08): *"pilih user atau disini aku istilahkan workspace, di panel aja langsung di
> bawahnya"* — the team switcher, which the owner calls the **workspace**.

```
open sidebar                         collapsed sidebar
┌──────────────────────────┐         ┌──────┐ ┌─────────────────────────┐
│ [GP Gudang Pusat      ⇅] │         │ (GP)◄┼─┤ [Cari tim             ] │
│ ┌──────────────────────┐ │         │      │ │ GP Gudang Pusat       ✓ │
│ │ [Cari tim          ] │ │  ← 6px  │      │ │ TM Toko Melati          │
│ │ GP Gudang Pusat    ✓ │ │    under└──────┘ └─────────────────────────┘
│ │ TM Toko Melati       │ │
│ └──────────────────────┘ │  ← the card's own width
```

| | |
| --- | --- |
| the open sidebar | a panel **straight under the card**, as wide as it — the card opening, not a window arriving; no backdrop |
| the collapsed sidebar | the same panel to the right of the team's avatar, beside the rail |
| its content | unchanged: the search, then the teams (and *All teams* for Root and the Administrator), the current one ✓ |
| closing | a pick (which reloads the app into that team, as before), Escape, or a click outside. The card reads as pressed while its panel hangs from it |
| the phone | unchanged — the centred dialog; a dropdown under the top bar's chip is a small target for a thumb |
| where | `TeamSwitcher`'s `panel`: `"below"`, `"right"`, or `"dialog"` (the default) |

## the-workspace-searches-one-section

> ⛔ **SUPERSEDED for its *search* row** *(2026-12-30)* **by [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle)**: the search icon on each heading gives way to one box at the top of the window; Root and the Administrator still search one section at a time — now the open tab (follow-up 1). The *badge* row stands — no *Bukan anggota* on a row.

> Owner, in chat (2026-10-09): *"tim saya aman, tidak ada perubahan · semua tim masih tampil berdasarkan access tadi ·
> bukan anggota badge tidak perlu · pencarian ditrigger lewat icon search … di paling kanan kasih icon itu, ketika klik
> nanti fokus ke tim saya atau semua tim, dan pencarian akan dilakukan disitu, alih-alih kita mencari keduanya
> langsung"*.

```
at rest                              searching All teams
Tim saya                 ⌕           [Cari di Semua tim          ×]
 RT Root                             TK Toko Kenanga          ← the server's answer for "ken"
Semua tim                ⌕           (Tim saya steps aside)
 GP Gudang Pusat
 TM Toko Melati          ✓
```

| | |
| --- | --- |
| My teams | unchanged — the memberships, the current one ✓ |
| All teams | unchanged — Root and the System Administrator only, every team they are not in |
| the badge | **gone** — no *Bukan anggota* on a row; the section says it, and the strip says it on every page |
| the search | **no box over both lists.** Each section's heading carries a search icon at its right; a click turns that heading into the field (*Cari di Tim saya* / *Cari di Semua tim*), the other section steps aside, and the typing narrows that section alone — My teams in the browser, All teams on the server |
| leaving it | the × beside the field, or Escape — which leaves the search first; a second Escape closes the panel |
| a member | sees the *Tim saya* heading and its icon too — it was headless, and the icon needs a heading to sit on |
| the phone | the same, inside its dialog |

**Supersedes** [the-switcher-offers-every-team](../../business/user/context_decision.md#the-switcher-offers-every-team)'s
presentation: the *not a member* mark on a row, and the one search over both sections.

## superseded-the-workspace-search-goes-back-by-a-chevron

> ⛔ **SUPERSEDED** by [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle) — its ‹ had already given way to the heading ^ (the-workspace-search-opens-under-its-heading, 2026-10-09); the window has neither.

> Owner, in chat (2026-10-09), on the first build: *"masih ada padding atau margin right kurang ke kanan · searchnya
> harusnya input dengan icon search seperti sebelumnya, alih-alih x kasih aja chevron di kiri"*.

```
Tim saya                 ⌕      ← the icon 21px from the panel's edge, as the label is 20px from the other
‹ [⌕ Cari di Tim saya      ]    ← back on the left; the field carries its search icon
```

| | |
| --- | --- |
| the field | an input with the **search icon inside it**, at its start, as the top search box had |
| leaving it | a **‹ chevron on the left** (*Kembali*) — the × at the right is gone. Escape still leaves the search first |
| the right edge | the list is pulled out through the panel's right padding (theme `scrollList`: the bar rides the panel's edge), so a heading's search icon and a row's ✓ sit ~21px from the edge — matching the 20px on the left. It was ~45px |

**Supersedes** the *leaving it* row of [the-workspace-searches-one-section](#the-workspace-searches-one-section).

## the-workspace-search-follows-access

> ⛔ **SUPERSEDED for its *Root and the System Administrator* row** *(2026-12-30)* **by [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle)**: no search icon on a heading in the window — *Tim saya* and *Semua tim* are two tabs, the search works on the open one (follow-up 1). *Decided by* stands — the same access decides who has *Semua tim*.

> Owner, in chat (2026-10-09): *"kalau cuma ada tim saya, atas sendiri langsung aja pencarian … jadi berdasarkan
> access"*.

```
a member — one list                  Root / the System Administrator — two
[⌕ Cari tim               ]          Tim saya                 ⌕
 GP Gudang Pusat         ✓            RT Root
 TM Toko Melati                      Semua tim                ⌕
                                      GP Gudang Pusat
```

| | |
| --- | --- |
| a member | **one list, no heading**: the search field (*Cari tim*, its search icon inside) straight at the top, always there, and it stays put while the list scrolls. Escape closes the panel |
| Root and the System Administrator | unchanged — [the-workspace-searches-one-section](#the-workspace-searches-one-section): each heading its search icon, one section searched at a time, left by the ‹ ([the-workspace-search-goes-back-by-a-chevron](#superseded-the-workspace-search-goes-back-by-a-chevron)) |
| decided by | the same access that decides *Semua tim*: ROOT or ADMINISTRATOR held in the root team |

**Supersedes** the *a member* row of [the-workspace-searches-one-section](#the-workspace-searches-one-section) — a member
no longer gets the *Tim saya* heading.

## superseded-the-workspace-search-opens-under-its-heading

> ⛔ **SUPERSEDED** by [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle) — 2026-12-30: the window has one search box at its top; no search icon on a heading.

> Owner, in chat (2026-10-09), with two screenshots of a sidebar's *Top repositories* — its heading with a search icon,
> and the same heading with a ^ and a search field under it: *"atau gini aja sih"*.

```
at rest                          a section searched
Tim saya                 ⌕       Tim saya                 ^    ← the heading stays; the icon shuts the search
 GP Gudang Pusat         ✓       [⌕ Cari di Tim saya       ]   ← the field opens UNDER the heading
 TM Toko Melati                   TM Toko Melati
```

| | |
| --- | --- |
| the heading | **stays** while its section is searched; its icon turns from the search icon into **^** (*Tutup pencarian*), which shuts the search and clears it |
| the field | opens **under** the heading — an input with its search icon inside, *Cari di Tim saya* / *Cari di Semua tim* |
| one at a time | while a section is searched, the other steps aside (Root and the Administrator) |
| a member | the same pattern: one section, *Tim saya*, its heading and its icon — the always-open field at the top is gone |
| Escape | leaves the search first; a second Escape closes the panel |

**Supersedes** [the-workspace-search-goes-back-by-a-chevron](#superseded-the-workspace-search-goes-back-by-a-chevron) (the ‹ on the
left — the heading no longer gives way to the field) and the *a member* row of
[the-workspace-search-follows-access](#the-workspace-search-follows-access) (a member searches from the heading too;
access still decides how many sections there are).

## the-phone-has-no-bell

> Owner, in chat (2026-10-09), opening the phone's turn: *"notifikasi tidak ada"*.

```
before                              now
┌──────────────────────────────┐    ┌──────────────────────────────┐
│ (TM) Toko Melati         🔔• │    │ (TM) Toko Melati              │
│      Beranda                 │    │      Beranda                  │
└──────────────────────────────┘    └──────────────────────────────┘
```

| | |
| --- | --- |
| gone | the phone top bar's bell and its dot — nothing sends a notification, and a dot that never clears tells the person something false. The desktop lost its bell with its top bar ([the-desktop-shell-has-no-top-bar](#the-desktop-shell-has-no-top-bar)) |
| the top bar | the team chip, then the team and the screen, stacked |

🔄 **2026-12-09** — its reason is gone: notifications are coming ([the-bell-is-a-teams-notification-feed](../../business/notification/context_decision.md#the-bell-is-a-teams-notification-feed), owner *"A"*). With no top bar left ([the-phone-shell-has-no-top-bar](#the-phone-shell-has-no-top-bar)) the phone gets a dot on the ☰ tab and *Notifikasi (N)* as the More sheet's first line — from backlog #333 on.

## the-phone-opens-its-panels-from-the-bottom

> Owner, in chat (2026-10-09): *"pilih workspace dan menu lainnya pakai drawer dari bawah"*.

```
┌──────────────────────────────┐
│ (GP) Gudang Pusat             │
│      Beranda                  │
│ ░░░░░░░░ the page, dimmed ░░░ │
╭──────────────────────────────╮  ← rounded at the top, never the whole screen
│ Ganti Tim                  × │
│ Tim saya                   ⌕ │
│  GP Gudang Pusat           ✓ │
│  TM Toko Melati              │
╰──────────────────────────────╯
```

| | |
| --- | --- |
| the workspace | the top bar's team chip opens it in a **drawer from the bottom** — `TeamSwitcher`'s `panel="drawer"`, its phone variant (it was a centred dialog). Its content is the desktop panel's: the sections, each searched from its heading |
| the More menu | the same kind of drawer — it was the whole screen; now the page stays visible above it, up to 90% of the height |
| both | rounded at the top, closed by ×, a tap on the dimmed page, or Escape |

🔄 *(2026-12-30)* **Amended by [the-workspace-is-a-window-in-the-middle](#the-workspace-is-a-window-in-the-middle)** — the drawer keeps its place; ⚠ *my reading:* its content follows the desktop window's (the search box on top, the type chips, *Terakhir dipakai*, the type groups), one team to a row — no longer the sections searched from their headings.

## the-more-sheet-starts-with-the-account

> Owner, in chat (2026-10-09): *"menu lainnya jangan ada pilih workspace, paling atas nama akunnya"*.

```
╭──────────────────────────────╮
│ (A) ani                    × │  ← the account heads the sheet
│     Warehouse Admin          │
│ ▌Beranda                     │
│  …the menu…                  │
├──────────────────────────────┤
│ Tema    [Terang|Gelap]       │
│ Bahasa  [ID|EN]              │
│ [Keluar]                     │
╰──────────────────────────────╯
```

| | |
| --- | --- |
| the header | the signed-in person — avatar, name, and their role in this team |
| the workspace | **not in this sheet** — the top bar's team chip is the one place a phone switches team |
| the foot | Tema, Bahasa, Keluar — the name moved up from here |

## the-phone-team-chip-is-the-whole-box

> Owner, in chat (2026-10-09): *"yang select tim, pakai selector saja, semua box jadi trigger bukan hanya gambar"*.

```
before — only the picture opened it      now — one selector, all of it opens it
┌────┐ Toko Melati                       ┌──────────────────────────────────┐
│(TM)│ Beranda                           │ (TM) Toko Melati               ⇅ │
└────┘                                   │      Beranda                     │
                                         └──────────────────────────────────┘
```

| | |
| --- | --- |
| the control | the phone top bar is **one selector** across the bar: the team's avatar, the team's name, the screen's name under it, and ⇅ — drawn as the sidebar's card is (thin border, the field's hover) |
| a tap | anywhere on it opens the workspace drawer ([the-phone-opens-its-panels-from-the-bottom](#the-phone-opens-its-panels-from-the-bottom)) — the picture alone was a small target |
| the order | unchanged — the team, then the screen, stacked |
| where | `TeamSwitcher`'s `screen` prop: the screen's name in place of the team type line |

## the-more-sheet-switches-theme-and-language

> Owner, in chat (2026-10-09): *"di tema klik lainnya, buat jadi switch icon matahari bulan, untuk bahasa switch ID dan
> EN"*.

```
light, Indonesian                 dark, English
Tema     [(☀)      ]              Theme     [      (☾)]   ← rose track when on
Bahasa   [(ID)     ]              Language  [      (EN)]
[        Keluar        ]          [       Sign Out      ]
```

| | |
| --- | --- |
| Tema | a **switch** — off is light, on is dark; the thumb carries ☀ or ☾ (lucide `Sun` / `Moon`) |
| Bahasa | a **switch** — off is Indonesian, on is English; the thumb carries **ID** or **EN** |
| the look | Chakra `Switch`, `lg` for a thumb, the track rose when on ([a-checked-box-is-in-the-main-tone](#a-checked-box-is-in-the-main-tone)) |
| ⚠ the thumb's marks | fixed tones — `gray.600` off, `brand.solid` on — because the thumb is white in both modes, and a mode-following tone turns pale on it in the dark |
| was | two segmented controls: *Terang · Gelap*, *Bahasa Indonesia · English* |
| the desktop | unchanged — Tema and Bahasa stay radio groups in the user card's menu |

## the-switch-is-a-step-past-lg

> Owner, in chat (2026-10-09), on the More sheet's two switches: *"switch tema dan bahasa kurang besar dikit"*.

```
before  [(☀)    ]  48×24        now  [ (☀)      ]  56×28
```

| | |
| --- | --- |
| the size | `lg` is **56×28** — set once, in theme.ts's `switch` recipe; Chakra's own `lg` is 48×24 |
| who it reaches | only the More sheet's Tema and Bahasa — no other switch in the app is `lg` |
| the thumb's marks | ☀ / ☾ at 16px, ID / EN at `xs` — grown with the thumb |

## the-account-menu-switches-theme-and-language

> Owner, in chat (2026-10-09), after the phone's switches: *"di desktop sekalian kasih icon saja sama huruf ID EN"*.

```
before                            now
Tema                              ◐ Tema       [(☀)    ]   ← a row; its switch shows the state
 ○ Terang  ● Gelap                ⟨A⟩ Bahasa   [(ID)   ]
Bahasa
 ● Bahasa Indonesia  ○ English
```

| | |
| --- | --- |
| the rows | **Tema** and **Bahasa**, each a menu item with a leading icon (`SunMoon`, `Languages`) and, at its right, the phone sheet's switch — ☀ or ☾, ID or EN ([the-more-sheet-switches-theme-and-language](#the-more-sheet-switches-theme-and-language)) |
| a click | on the ROW — or Enter — toggles it; the switch is a picture of the state, taking no pointer and no focus of its own. The menu **stays open** to show the change |
| one component | `layouts/PreferenceSwitches.tsx` — `ThemeSwitch` and `LanguageSwitch`, `lg` on the phone, `md` here — so the two shells cannot draw them two ways |
| was | two radio groups, *Terang · Gelap* and *Bahasa Indonesia · English* |

## the-workspace-is-the-tab-bars-centre

> Owner, in chat (2026-10-09): *"di mobile, apa bisa yang select workspace itu di tengah menu, bulat besar dan sedikit
> offset ke atas"* — then *"ya begitu saja"* to the drawing, and *"heading timnya tidak butuh, kasih saja nama di bawah
> selectnya"*.

```
┌──────────────────────────────────┐
│ Beranda                          │  ← the top bar: the screen, and only that
│                                  │
│             (the page)           │
├────────────╮ ╭────╮ ╭────────────┤
│  ⌂     🛒  │ │ TM │ │  📦     ☰  │  ← the team's avatar, 56px, risen ~26px out of the bar
│ Beranda Pesanan ╰────╯ Produk Lainnya │
│            Toko Melati           │  ← its name where a tab carries its label
└──────────────────────────────────┘
```

| | |
| --- | --- |
| the bubble | the current team's avatar (its type's colour), round, 56px, ringed in the bar's colour, raised out of the middle of the tab bar — `TeamSwitcher`'s `bubble` |
| its name | under it, where a tab has its label, on the same line as theirs. Bubble and name are one button, named *Ganti Tim: Toko Melati* |
| the bar | five columns — Beranda, Pesanan, [the team], Produk, Lainnya — the bubble in the middle; it is not a tab, never lit. The bar stays a tab's height (the bubble is pulled up, not the bar pushed taller) |
| a tap | opens the workspace drawer from the bottom ([the-phone-opens-its-panels-from-the-bottom](#the-phone-opens-its-panels-from-the-bottom)) — still the ONE place a phone switches team; picking a team is a second, deliberate tap |
| the top bar | **the screen's name only** — no team name, no control |
| ⚠ the centre's cost | the middle of a tab bar is where a primary action usually lives — a Scan, for the warehouse crew. Taken by the workspace while no such action exists; reopen this when one does |

**Supersedes** [the-phone-team-chip-is-the-whole-box](#the-phone-team-chip-is-the-whole-box): the top bar is no longer the
selector.

## the-phone-workspace-keeps-its-size

> Owner, in chat (2026-10-09), asking for a long-name story: *"sama untuk ukuran ganti timnya kamu fixkan, soalnya
> kalau tiba-tiba berubah menyusahkan"* — then *"yang di menu mobile"*: the phone's, not the desktop's.

```
opened                         searched "zzz" — the same height
╭──────────────────────────╮   ╭──────────────────────────╮
│ Ganti Tim              × │   │ Ganti Tim              × │
│ Tim saya               ⌕ │   │ Tim saya               ^ │
│  GU Gudang Pusat Dist…  ✓│   │ [⌕ zzz                 ] │
│  TM Toko Melati          │   │ Tidak ada tim.           │
│  …                       │   │                          │
│                          │   │                          │  ← nothing shrinks under the thumb
╰──────────────────────────╯   ╰──────────────────────────╯
```

| | |
| --- | --- |
| the phone's drawer | **75% of the screen's height, always** — whatever it holds; the list fills it and scrolls inside it |
| why | a search narrowing the list, or a section stepping aside, made the drawer shrink and jump under the thumb |
| the desktop panel | unchanged — it follows its content, up to 400px |
| a long team name | one line, cut with … — under the tab bar's bubble (in a tab's width) and in the switcher's rows; the full name is the bubble's accessible name. Storybook: *Layouts/Mobile/AppShell › A Long Team Name* |

## every-list-pages-with-the-growing-pager

> Owner, in chat (2026-10-10), on the supplier page: *"paginasi belum diganti semua tab, kita ke depannya pakai
> paginasi seperti keputusan sebelumnya"*.

```
before — Pagination                      now — GrowingPager
Per halaman [10⌄]   ‹  1 of 3  ›         Per halaman [10⌄]   [‹] [1] [2] [3] [›]
                                           ↑ every page opened is one click away
```

| | |
| --- | --- |
| the control | **`GrowingPager`** for every paged list — the pages opened so far as numbers, the current one in the main tone, › opening the next ([the-accounts-pager-grows-with-the-pages-opened](financial_accounts_decision.md#the-accounts-pager-grows-with-the-pages-opened)) |
| a new filter, sort, tab or page size | starts the trail over (`resetKey`) |
| per page | kept as the list had it — 10 / 20 / 50 where it offered sizes, none where it did not |
| still on screen | on one page and on none, `‹ [1] ›` — [the-pager-is-always-on-screen](#the-pager-is-always-on-screen) holds, with this control |
| the rest of the app | a screen still on `Pagination` **moves when it is next worked on** — not in a sweep of its own |
| first applied | the supplier page's three tabs: Toko, Produk, and both of Statistik's tables (also Discover's detail, which shares them) |

**Supersedes** the line in [the-accounts-pager-grows-with-the-pages-opened](financial_accounts_decision.md#the-accounts-pager-grows-with-the-pages-opened)
that kept every other list on `Pagination` *"until the owner decides"* — this is the decision. The control named in
[the-pager-is-always-on-screen](#the-pager-is-always-on-screen) (`Pagination`) reads as `GrowingPager` from here.

## a-table-row-lights-up

> Owner, in chat (2026-10-10), asked which earlier decisions were never recorded as rules for every screen, and picked
> this one: *"aturan umum"*. Said six times, screen by screen — the ledger (*"table hover → background"*, 2026-10-03),
> the account report (*"tabel report kasih hover per row"*, 2026-10-07), the statement (*"hoverable juga"*, 2026-10-08),
> the supplier list (*"hoverable"*, 2026-10-09), the supplier figures and its two tabs (2026-10-10).

```
Periode      Direstok   Hilang   …        ← resting
2026-10-08   40         1        …        ← under the pointer: every cell in bg.muted, edge to edge
```

| | |
| --- | --- |
| a desktop row | lights up under the pointer — **every cell** in `bg.muted`, set on the cells (`"& > td"`), so a held (sticky) cell turns with the rest |
| a phone block | the same tone under a pointer and **while pressed** — but only when the block **opens something**; a block that opens nothing does not light up |
| a story | drives it with `data-hover`, which Chakra's `_hover` honours — a synthetic pointer sets no CSS `:hover` |
| the screens | the rule for every new table. A screen already built moves when it is next worked on, as [every-list-pages-with-the-growing-pager](#every-list-pages-with-the-growing-pager) |
| was | recorded screen by screen — [the ledger](order_settlement_decision.md#the-ledger-margin-leads-and-says-where-it-comes-from), [the statement](financial_accounts_decision.md#a-statement-row-lights-up), [the supplier list](suppliers_decision.md#a-supplier-row-lights-up), [the figures](suppliers_decision.md#a-figures-row-lights-up), [the supplier tabs](suppliers_decision.md#a-supplier-tab-row-lights-up) — so a new screen never read it, and it had to be asked for again on each one |

🔄 *(2026-12-01)* **Reversed — no row lights up.** The owner, on the banded tables ([a-statistic-table-is-banded-and-its-headings-bold](#a-statistic-table-is-banded-and-its-headings-bold)): *"hover is rose too but more bold"*, then *"i change my mind, no hover"*. A table row no longer changes under the pointer — the bands carry the eye across a row. ⚠ my readings: **every** table (the band's scope, *"banded all"*); a row that opens its record keeps the hand cursor, so it still says it can be clicked; a phone block's **press** tone stays — it is touch feedback, not a hover; a row's own ground (ticked, highlighted, warning) is unchanged. ⛔ Not built — backlog #215, after the running row-action builders (#208 a/b/c) finish: every page's `LIGHTS_UP` / row `_hover` goes, the stories that pin it with `data-hover` change to pin its absence, and `theme.ts`'s hover-beat note on the cell goes with it.

✅ Built 2026-12-02 (#215) — no table row lights up under the pointer, on any table: every `LIGHTS_UP` const, inline `"& > td"` row hover, `_hover` on a `Table.Row` and Chakra's `interactive` on a `Table.Root` removed (59 app files; 79 with stories). A row that opens its record keeps `cursor: pointer`; a row's own ground (ticked, the overdue red, the rose band) stays. Phone blocks: bundles, liability-list and the account statement's phone row lose `_hover` and keep their press tone (`_active`); `lib/motion.ts`'s PRESSABLE blocks keep theirs (touch feedback). The account report's Breakdown total (`breakdown-total-where`) and the Movers dialog's totals (`movers-total-*`) moved into `Table.Footer`, ids kept, so a total takes no band. `theme.ts`: the lit-row comments trimmed; the cell's background transition stays (ItemScan's matched line turns green through it). Kept as they are (not a table row): nav and sidebars, the team switcher, menus, pick lists (MetricPicker, BundlePicker, ProductPickerShell, the legacy TreeSelect), cards, the category tree, the restock-labels jump card, shop-detail's ShopUsersSection. Every story that drove `data-hover` on a row now pins that the row does NOT light up (`TableLook.stories.tsx` too); 17 mutants killed. No test id changed.

🔄 **2026-12-16** — **a row that opens its record lights up again**, on every table where it does (owner, on the warehouse's restock list: *"tabel hoverable, kayaknya semua tabel yang bisa buka detail nantinya hoverable"*): [a-row-that-opens-its-record-lights-up](#a-row-that-opens-its-record-lights-up). A row that opens nothing still does not.

## every-form-field-shows-an-example

> Owner, in chat (2026-10-10), picked as a rule for every screen: *"aturan umum"*. First said on the account dialogs —
> *"sebisa mungkin form ada placeholdernya"* (2026-10-06) — then again for the add-supplier form (*"kasih placeholder
> untuk tambah pemasok"*, 2026-10-09) and the add-store form (*"tambah toko kasih placeholder"*, 2026-10-10).

```
Nama *      [Contoh: PT Sumber Makmur          ]
Kontak      [Contoh: 0812-3456-7890            ]
Tautan      [Contoh: https://shopee.co.id/…    ]
Deskripsi   [Contoh: grosir kain dan benang, …  ]
Jumlah      [Rp  0                              ]   ← a money field keeps its 0
Jenis       [Pilih jenis toko                 ⌄]   ← a picker says what to pick
```

| | |
| --- | --- |
| a typed field | **an example** as its placeholder — *Contoh: …* (en *e.g. …*), sentence case, a realistic value of the thing asked for |
| a money field | keeps its **0** ([a-money-field-shows-0-until-typed](#a-money-field-shows-0-until-typed)) |
| a picker | keeps saying what to pick — *Pilih …* (en *Select …*) |
| editing | shows none — a filled field hides its placeholder |
| was | recorded on [the account dialogs](financial_accounts_decision.md#an-account-note-is-a-textarea), [the add-supplier form](suppliers_decision.md#the-add-supplier-form-shows-examples) and [the add-store form](suppliers_decision.md#the-add-store-form-shows-examples) — each asked for separately |

## an-action-button-carries-its-icon

> Owner, in chat (2026-10-10), picked as a rule for every screen: *"aturan umum"*. Said for the order list's header
> actions (*"3 aksi temasuk di atas kasih icon"*, 2026-09-23) and the supplier list (*"tambah pemasok ada iconnya"*,
> 2026-10-09).

```
Pemasok [Toko Melati]                        [＋ Tambah Pemasok]
PT Sumber Makmur   …   [✎ Ubah] [🗑 Hapus]
Pesanan            [⤓ Ekspor] [⤒ Impor] [＋ Buat Pesanan]
```

| | |
| --- | --- |
| which buttons | an action **at the top of a page** (add, export, import, a report) and an action **on a row** — each carries a leading lucide icon through `<Icon>`, as a menu item already does (CLAUDE.md) |
| the icon | the action's own — ＋ to add, ✎ to edit, 🗑 to delete, ⤓ to export; `boxSize="4"` |
| not covered | a dialog's footer (*Batal*, *Simpan*, *Tambah*) — not asked; it stays text |
| was | recorded on [the supplier list](suppliers_decision.md#a-supplier-action-is-labelled) alone |

## a-breakdown-opens-from-rincian

> Owner, in chat (2026-10-10), picked as a rule for every screen: *"aturan umum"*. Chosen for the settlement margin —
> *"Text Link At the End"* (2026-10-05) — and asked for again on the account report's cards (*"triggernya tulisan
> details di atas"*, 2026-10-07).

```
┌ Margin riil              Rincian › ┐      ← the only pressable thing on the card
│ Rp 96.000                          │
│ 18,2% dari harga jual              │
└────────────────────────────────────┘
          ↓ click
dialog on a desktop · bottom sheet on a phone — how the figure adds up
```

| | |
| --- | --- |
| the trigger | the text **Rincian ›** (en *Details ›*) at the **end of the card's label row** |
| the card | stays not a control — only the word is pressed (`SummaryCard`: *a card is not a control*) |
| what opens | how the figure adds up — a dialog on a desktop, a bottom sheet on a phone |
| was | recorded on [the settlement margin](order_settlement_decision.md#the-margin-breakdown-opens-from-rincian) and inside [the account report](financial_accounts_decision.md#the-report-is-five-cards-and-one-table) |

## every-page-has-a-mobile-story

> Owner, in chat (2026-10-10), picked as a rule for every screen: *"aturan umum"*. Said for the order screens (*"halaman
> order kasih story bentuk mobile … terapkan ke halaman order lain"*, 2026-09-21) and the account screens (*"on a phon
> ganti mobile saja, di bawah default pas"*, 2026-10-07). Never recorded until now.

```
Pages/Suppliers/SupplierDetail
  Default
  Mobile          ← always the second story
  …the states and the rules
```

| | |
| --- | --- |
| the story | every `Pages/*` stories file has one named **Mobile** — `globals: { viewport: { value: "mobile2" } }` — the page as a phone shows it |
| its place | **right after Default**, so the two shells of one screen sit side by side in the sidebar |
| its name | *Mobile*, never *On a Phone* |
| today | 17 of the 35 page story files have none — they gain one when the screen is next worked on |

## a-page-story-has-its-shells-gutter

> Owner, in chat (2026-10-10), reviewing Discover's Mobile story: *"1 hal yang kusadari di mobile, padding xnya
> kebesaran"* — then *"padding semuanya kayaknya"*.

```
before — a phone story                      now                         the app (MobileLayout)
|←16→|←20→| Temukan Pemasok                 |←12→| Temukan Pemasok       |←12→| Temukan Pemasok
  Storybook  the desktop's                    the phone shell's
  "padded"   page gutter                      card gutter
```

| | |
| --- | --- |
| a page story | framed by **its shell's gutter**, on every side — `card` (12px) on a phone viewport, as `MobileLayout`'s `<main>`; `page` (20px) from `md` up, as `DesktopLayout`'s. Applied once, in `.storybook/preview.tsx` |
| Storybook's `layout: "padded"` | **never** on a page story — it added 16px on top; removed from the 14 page story files that had it |
| why | the phone stories showed 36px a side where the app has 12 — the review screen lied about the screen it reviews |
| a component story | unchanged — flush against the canvas |

## a-phone-pager-is-centred-without-a-page-size

> Owner, in chat (2026-10-10), asked how a pager usually looks on a phone — to *Muat lebih banyak*, endless scroll or
> Prev/Next: *"tetap seperti yang sekarang saja, tapi tengah, tetapi masalah di perpage dia memenuhi space"*.

```
before — a phone                                 now — a phone
Per halaman [10 ⌄]    ‹ [1] 2 ›                         ‹ [1] 2 ›
(the selector and its label filled the row)        (centred, no selector)
```

| | |
| --- | --- |
| the pager | the same `GrowingPager` — the pages opened so far, the current one in rose ([every-list-pages-with-the-growing-pager](#every-list-pages-with-the-growing-pager)) |
| on a phone | its buttons **centred**; **no per-page selector** — the list keeps its page size |
| a desktop | unchanged — the selector on the left of the buttons, the row on the right |
| amends | *per page: the selector sits beside it* in [the-pager-is-always-on-screen](#the-pager-is-always-on-screen) — not on a phone. The pager itself is still always on screen |
| not chosen | *Muat lebih banyak*, endless scroll, Prev/Next — offered, kept as it is |

## the-phone-shell-has-no-top-bar

> Owner, in chat (2026-10-13), looking at the phone AppShell's example page — the shell's bar *"Pemasok Saya"* right over
> the page's own title *"Pemasok"*: *"mobile tidak ada headernya"* — *"heading appshellnya"*.

```
before                                   now
┌ Pemasok Saya ───────────────┐          ┌────────────────────────────┐
│ Pemasok [Toko Melati]        │          │ Pemasok [Toko Melati]       │   ← the page's own title, at the top
│ Pemasok yang dikelola tim …  │          │ Pemasok yang dikelola tim … │
│ …                            │          │ …                           │
│ ⌂  🛒  (TM)  📦  ☰           │          │ ⌂  🛒  (TM)  📦  ☰ (lit)     │   ← where you are
```

| | |
| --- | --- |
| the shell | **no top bar** — the page from the top of the screen, then the tab bar; the non-member strip stays when it applies |
| where you are | the page's own title, and the lit tab (*Lainnya* for a screen in the More menu) — as the desktop has the page's title and the lit sidebar item ([the-desktop-shell-has-no-top-bar](#the-desktop-shell-has-no-top-bar)) |
| was | a bar naming the screen and only that ([the-workspace-is-the-tab-bars-centre](#the-workspace-is-the-tab-bars-centre) had moved the team out of it) — it said the page's title twice, one above the other |
| a detail page | keeps its own one-row sticky header ([the-phone-header-is-one-row](#the-phone-header-is-one-row)) — that is the page's, not the shell's |
| supersedes | the top bar in [the-phone-has-no-bell](#the-phone-has-no-bell) and [the-workspace-is-the-tab-bars-centre](#the-workspace-is-the-tab-bars-centre) — there is no bar left to carry a bell or a screen name |

## the-phone-page-clears-the-bubble

> Owner, in chat (2026-10-13): *"mobile app, paginasinya ketutupan"*.

```
before — scrolled to the end                 now
│  …last supplier…          │                │  …last supplier…          │
│      ‹ [1] 2 ›            │                │      ‹ [1] 2 ›            │
│ ⌂   🛒  (TM)   📦   ☰      │  ← touching    │                           │  ← 48px under the page
                                             │ ⌂   🛒  (TM)   📦   ☰      │
```

| | |
| --- | --- |
| the cause | the workspace bubble rises **28px** out of the tab bar ([the-workspace-is-the-tab-bars-centre](#the-workspace-is-the-tab-bars-centre)), over the end of the page's scroll region — and a page's last thing is often centred under it: the pager ([a-phone-pager-is-centred-without-a-page-size](#a-phone-pager-is-centred-without-a-page-size)) |
| the fix | the phone shell's `<main>` keeps `card` on three sides and **`12` (48px) at the bottom** — the rise plus a gap — so a page's end always scrolls clear |
| where | `MobileLayout` — every phone page at once; no page pads its own bottom for it |

## a-page-picks-its-view-over-its-filters

> Owner, in chat — on the supplier statistics: *"tipe dari waktu ke waktu dan per produk di atas filter"*
> ([the-view-is-picked-over-the-filters](suppliers_decision.md#the-view-is-picked-over-the-filters)); and again on the
> account report (2026-10-14): *"di atas filter ada tab, periode dan rincian"*
> ([the-report-is-two-views-periode-and-rincian](financial_accounts_decision.md#the-report-is-two-views-periode-and-rincian)).
> Said on a second screen, so it is a rule for every screen.

```
Title
Periode · Rincian                    ← the views: line tabs, the chosen one in the main tone
[filter] [filter] [filter]           ← the strip — what it holds depends on the view
cards …                              ← what both views share
the chosen view's table(s)
```

| | |
| --- | --- |
| where | the views are **line tabs over the filter strip**, under the title (and its not-implemented strip) — never a switch beside a table further down |
| why | the view decides which filters there are (a grain belongs to a series, not to a breakdown), so it is picked before them |
| the strip | a filter that means nothing in a view is not in that view's strip, and does not count toward *Hapus Filter* there |
| shared | what both views read — the cards — sits over both, between the strip and the view |
| mounting | only the open view is mounted (`lazyMount`, `unmountOnExit`) — its tables and its pager, never both |

## settlement-is-one-sub-menu

> Owner, in chat (2026-10-14): *"sekarang ke sidebar, aku ingin menu keuangan lebih simpel, ada ide?"* — on the proposal
> of one Penyelesaian sub-menu: *"penyelesaian oke gitu"*.

```
before (a selling team's manager)       now
Keuangan                                Keuangan
  Biaya                                   Biaya
  Kewajiban                               Kewajiban
  Penyelesaian                            Penyelesaian ▸  Daftar
  Laporan Penyelesaian                                    Laporan
  Impor Penyelesaian                                      Impor
  Akun Keuangan                           Akun Keuangan
```

| | |
| --- | --- |
| the group | **Penyelesaian ▸ Daftar · Laporan · Impor** — the payouts, their report and their imports are one subject, what the marketplace paid; as three siblings they said *Penyelesaian* three times. Under the heading a child names only its screen |
| the shape | the Products and Suppliers sub-menus' — nothing new to learn |
| a group of one | a CS, who may only import, gets **Impor Penyelesaian** flat, its full name — a heading over a single link is a click for nothing |
| the routes | unchanged — only the menu moved, as Suppliers' did; the bottom bar never offered these |
| a warehouse | unchanged — its money section (Laporan, Kewajiban, Akun Keuangan) was already short |
| not taken | *Akun Keuangan ▸ Akun · Laporan Akun* — it would make the account report findable from the menu, at a click more to the accounts; left until the report is opened often |

## the-accounts-hold-what-moves-them

> Owner, in chat (2026-10-15), asking whether Biaya, Kewajiban and Akun Keuangan are related — told an expense is paid
> from an account and a team payment moves money between two: *"ketiganya jadi 1 menu dan submenu apa bisa?"* — on the
> proposal: *"pakai usulanmu, kedepannya kita ingin menu di samping tidak kepanjangan"*.

```
a selling team's manager                      a warehouse's manager
Keuangan                                      Keuangan
  Akun Keuangan ▸  Daftar Akun                  Akun Keuangan ▸  Daftar Akun
                   Laporan Akun                                  Laporan Akun
                   Biaya                                         Kewajiban
                   Kewajiban (1)                Laporan
  Penyelesaian ▸   Daftar · Laporan · Impor
```

| | |
| --- | --- |
| the group | **Akun Keuangan ▸ Daftar Akun · Laporan Akun · Biaya · Kewajiban** — an account is where the money sits; an expense is paid from one and a team payment moves money between two, so the flows sit under it ([an-expense-must-name-the-account-that-paid](../../business/financial_account/context_decision.md#an-expense-must-name-the-account-that-paid), [a-team-payment-posts-on-accept](../../business/financial_account/context_decision.md#a-team-payment-posts-on-accept)) |
| Laporan Akun | in the menu for the first time — it was reached only from inside the accounts page |
| the gates | unchanged — every member sees the accounts and their report; Biaya a selling team's manager's; Kewajiban both team types' managers'. A member's group is Daftar Akun and Laporan Akun |
| the order | the accounts group leads the section — where the money is, before the flows; then Penyelesaian (a selling team) or the daily Laporan (a warehouse) |
| settlement | **stays its own group** ([settlement-is-one-sub-menu](#settlement-is-one-sub-menu)) — its withdrawals reach an account, but its job, matching what a marketplace paid per order, is another; together it would be seven children of two jobs |
| the count | Kewajiban's count ([the-sidebar-is-in-sections](#the-sidebar-is-in-sections)) **rides the group while it is shut** — beside the group's name, or on its icon when the sidebar is collapsed; open, Kewajiban carries it itself |
| the routes | unchanged |
| supersedes | the flat money items of [the-sidebar-is-in-sections](#the-sidebar-is-in-sections) (*Biaya · Kewajiban · … · Akun Keuangan*), and the *not taken* row of [settlement-is-one-sub-menu](#settlement-is-one-sub-menu) |
| the names | *Kewajiban* kept for now; *Utang Piutang* (both directions, both team types) was offered and not yet chosen |

🔄 2026-12-14 — **Kewajiban leaves this group** and becomes its own group above it, *Kewajiban ▸ Pembayaran · Piutang & Hutang · Batas & Ketentuan* (owner's instruction, *"Liability is Parent Menu in Finance group, it before accounts menu"*) — [liability-is-its-own-menu-of-three](liability_list_decision.md#liability-is-its-own-menu-of-three). Akun Keuangan keeps Daftar Akun · Laporan Akun · Biaya; the *names* row's *Utang Piutang* lands as the child *Piutang & Hutang*. Gates and the shut-group count unchanged.

🔄 *(2026-12-15)* **Biaya left this group** for a line of its own, right after it — [biaya-is-a-menu-of-its-own](#biaya-is-a-menu-of-its-own) (owner: *"make expense in parent menu"*). Akun Keuangan keeps *Daftar Akun · Laporan Akun*.

## the-sidebar-stays-short

> Owner, in chat (2026-10-15): *"kedepannya kita ingin menu di samping tidak kepanjangan"*.

| | |
| --- | --- |
| the rule | the sidebar must not grow long. A screen added to it joins a group before it adds a top-level line |
| a group | screens of **one subject** become one sub-menu (Produk, Pemasok, Penyelesaian, Akun Keuangan) — never two unrelated jobs under one heading just to save a line |
| a child | names only **its screen** under the group's name — *Daftar · Laporan · Impor*, not *Laporan Penyelesaian* |
| a group of one | for a role that can open one child only, the link stands flat under its full name — a heading over a single link is a click for nothing |
| what waits | a count on a child rides its group while the group is shut |
| a new screen | before adding a menu line, say which group it joins; a new top-level line needs a reason |

🔄 2026-12-02 — a new top-level line: **Aplikasi**, the last line of the menu in a section of its own. Its reason is the owner's own instruction (*"menu app at the end of menu"*) — [root-publishes-apps-and-the-teams-download-them](../../business/apps/context_decision.md#root-publishes-apps-and-the-teams-download-them) (backlog #242).

🔄 2026-12-14 — a new group line in *Keuangan*: **Kewajiban**, above Akun Keuangan. Its reason is the owner's own instruction — [liability-is-its-own-menu-of-three](liability_list_decision.md#liability-is-its-own-menu-of-three).

> 🔄 *(2026-12-30)* The admin team — and the root team's Root and Administrator — gain one top-level line, *Supplier*, right after Inventaris (⚠ my spec, accepted with his A): [the-admin-team-manages-every-teams-suppliers](../../business/supplier/context_decision.md#the-admin-team-manages-every-teams-suppliers).

## the-more-sheet-is-a-menu-and-a-profile

> Owner, in chat (2026-10-15): *"tema, bahasa, dan keluar taruh di profile, jadi profile tidak masuk ke menu, menu ada
> search di bawah, untuk mempermudah mencari menu, di sebelah search ada pengubah tampilan, tampilannya menu, kalau di
> klik akan jadi detail profile dan preferensi seperti tema dan bahasa, searchnya jadi button buka lagi menu, jika di
> klik kembali ke menu dan ada searchnya"* — on the drawing of it: *"benar, kurang lebih seperti itu, di profile juga ada
> button edit profil, itu yang akan jadi pengganti menu profil tadi"*.

```
the menu (it opens here)                the profile
┌──────────────────────────────┐        ┌──────────────────────────────┐
│ Menu                       ✕ │        │ Profil                     ✕ │
│ Beranda                      │        │ (A) ani                      │
│ OPERASIONAL …                │        │     Pemilik · Toko Melati    │
│ KEUANGAN …                   │        │ [✎ Edit Profil]              │
│ TIM …                        │        │ Tema    [☀ | ☾]              │
│                              │        │ Bahasa  [ID | EN]            │
│                              │        │ [⎋ Keluar]                   │
├──────────────────────────────┤        ├──────────────────────────────┤
│ [⌕ Cari menu        ]  (👤)  │  ⇄     │ [☰ Buka Menu        ]  (👤)  │  ← the switch lit
└──────────────────────────────┘        └──────────────────────────────┘
```

| | |
| --- | --- |
| two views | the sheet is the **menu** or the **profile**, switched by one button at its foot, beside the search. It opens on the menu every time, its search empty |
| the header | the view's name (*Menu* / *Profil*) and ✕ — the person is the profile view's subject now, no longer the header |
| the search | at the foot, where the thumb is. It narrows the menu to the screens whose name **or whose group's name** matches — a child is only *Daftar* or *Laporan*, so a result carries its group (*Laporan · Penyelesaian*) and the group's name finds all of it. Nothing matching says so |
| the profile | the person, their role and team here; **Edit Profil** (the door to the profile page); **Tema** and **Bahasa** as the two switches; **Keluar** |
| Profil | **no longer a line of the menu** — Edit Profil replaces it. The route stays; "where am I" still knows it |
| on the profile | the search becomes **Buka Menu**, back to the menu with its search; the switch stays where it was, lit (pressed), and goes back too |
| the workspace | not in the sheet — the bottom bar's bubble is where a phone switches team |
| supersedes | [the-more-sheet-starts-with-the-account](#the-more-sheet-starts-with-the-account) (the account as the header) and the footer of switches under the menu; the switches themselves ([the-more-sheet-switches-theme-and-language](#the-more-sheet-switches-theme-and-language)) stand, in the profile view |
| a desktop | unchanged — the user card's menu |

## an-empty-list-shows-a-hint

> Owner, in chat (2026-10-15): *"aku ingin table atau list yang kosong ada empty hint atau semacam itu, karena yang
> sekarang terlalu polos, terapkan ke yang sudah kuubah saja, kalau bisa semua tanpa effort ya boleh semua, kalau tidak
> ke yang sudah saja"*.

```
nothing yet                                    nothing matches
┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐            ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
         ( 🏪 )                                         ( 🔍✕ )
   Belum ada toko pemasok.                         Tidak ada pemasok yang cocok.
   Tambahkan toko tempat pemasok ini …              Coba kata lain, atau hapus filternya.
        [+ Tambah Toko]                                  [Hapus Filter]
└ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘            └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
```

| | |
| --- | --- |
| the component | `EmptyHint` (`components/feedback/`, Chakra's EmptyState) in a dashed box where the rows would be: an icon, a title, a line, an optional action. `sm` inside a card or a tab |
| nothing yet | the subject's icon; the line says why it is empty or how it fills; the action that fills it where the page has one (*Tambah Pemasok*, *Tambah Toko*) |
| nothing matches | a search-off icon; *Coba kata lain, atau hapus filternya.*; **Hapus Filter** where the list owns its filters — the strip's Clear and the hint's are one function |
| an empty window | a figure's table over a period says *Coba rentang tanggal lain.* |
| the title | keeps the sentence the screen said before, and the test id stays on it — a test reading the old line still reads it |
| applied to | the screens the owner has reworked: the supplier list, Discover, the supplier page's Toko · Produk · Statistik, the Supplier Report; the accounts list, an account's statement, the account report's Periode and Rincian; Kewajiban's list and ledger; the seller's and the warehouse's orders; the drafts; the settlement report |
| not yet | about forty other lists still say a bare grey line — **each takes the hint the day its screen is next reworked**; doing them all now was not effortless (each needs its own icon and line, in two languages) |

## every-filter-clears-from-its-own-x

> Owner, in chat (2026-10-15): *"panel ada closablenya untuk filter, misal marketplace terjual dan siap"* — then
> *"search juga ada icon searchnya, ada clearablenya"*.

```
[⌕ sumber  ×] [Gudang Pusat  × ⌄] [Shopee  × ⌄] [Terjual: 500–1.000 ⌄][×] [Siap ⌄]   Hapus filter
                          └ one filter back to "all" ┘                            └ every filter ┘
```

| | |
| --- | --- |
| what | a filter holding a value carries an **×** that sets it back to "all" — one filter, without opening it |
| a select | the × at its end, before the chevron — Zag hides it while nothing is picked. A search select already had one; `MarketplaceSelect` takes `clearable`, which emits `UNSPECIFIED` (never nothing, #131) |
| a panel trigger | an × **attached** to the trigger's end (`SupplierRangeFilter`) — a sibling, never a button inside the trigger |
| the search | a search icon at its start, always; an × at its end once something is typed, which empties it and keeps the focus in the box. `FilterSearch` is shared, so **every list's search** has it now |
| Hapus Filter | stays — it clears every filter at once ([clear-filters-is-red-and-bold](#clear-filters-is-red-and-bold)) |
| a phone | the Filter sheet's pills already have *Semua*; the selects keep their × |
| applied to | the supplier list, Discover, the supplier page's Toko and Produk tabs; the seller's orders' marketplace filter. The search on Kewajiban's list and the warehouse's orders was a bare input — it is the shared `FilterSearch` now. A form's required select leaves `clearable` off |
| not yet | the other screens' filters (the order lists, the pick queue) take it when next reworked |

## a-phone-header-action-is-an-icon

> Owner, in chat (2026-10-15): *"di mobile, action di atas itu sangat memakan tempat, yang kusarankan adalah munculkan icon
> saja sesuai actionnya dan jika lebih dari dua di situ pakai elipsis"*.

```
before (a phone)                          now
Akun Keuangan                             Akun Keuangan  [Tim]               [⋯]   three → all behind ⋯
Akun bank, e-wallet, dan kas …            Akun bank, e-wallet, dan kas …
[▥ Laporan] [▤ Arsip] [＋ Akun Baru]  ← a row of their own

Laporan Akun                              Laporan Akun                  [⬇]⚠1      one or two → their icons
[⬇ Ekspor ⚠1]                         ← a row of its own
```

| | |
| --- | --- |
| one or two actions | each its **icon**, on the title's row — named by its label (spoken, and shown on a long press). The committing one in the brand fill, a destructive one red; a ⚠ mark beside its icon |
| three or more | **all** of them behind one `⋯`, each line its icon and its name — never two icons and a menu of one |
| the component | `CompactActions` (`components/chrome/`), with its story. Each action keeps the desktop button's test id |
| a desktop | unchanged — the labelled buttons |
| applied to | the accounts list (three → ⋯; the archive's back → icon), the account report (Ekspor), the supplier list (Tambah Pemasok — the dialog's own trigger, `compact`), a supplier's page (Ubah · Hapus), the Supplier Report (Ekspor — was a ⋯ of one line), the seller's orders (three → ⋯), the warehouse's orders and the drafts (Pesanan Baru, Hapus terpilih), a draft (Hapus), a pair's page (Bayar), an order's page (its actions — icons up to two, then ⋯) |
| unchanged | an account's page — its menu holds more than two, so it stays ⋯ |
| left as it is | the settlement list's *Laporan Penyelesaian*, on a row of its own over the title — the rule is about a header's actions, and that one was never in the header (owner: *"kalau dari awal tidak di judul, tidak masalah tidak diubah"*) |

**What it replaced** (HARD RULE 11 — recorded, not only fixed): [the-phone-header-is-one-row](#the-phone-header-is-one-row)
said *every action → the ⋯ menu, even when it holds only one*. A single action behind ⋯ is a tap for nothing, and the
icon fits the same row. Stale sites, each brought in line: that row's own table (kept — the entry is append-only, this
section supersedes it), the CLAUDE.md phone-header bullet, `OrderActionBar`'s `LIMIT_COMPACT = 0`, and the
Supplier Report's ⋯ of one line ([the-report-export-folds-on-a-phone](suppliers_decision.md#the-report-export-folds-on-a-phone),
which still reads *"actions fold into ⋯, even a single one"*).

```mermaid
flowchart LR
  R["the-phone-header-is-one-row — every action into ⋯, even one"] -->|replaced by| N["a-phone-header-action-is-an-icon — 1–2 icons, 3+ into ⋯"]
  N --> C1["CLAUDE.md phone-header bullet"]
  N --> C2["OrderActionBar compact"]
  N --> C3["the Supplier Report's ⋯ of one"]
  N --> C4["a supplier's page — Ubah · Hapus"]
```

## a-one-type-picker-shows-the-name-alone

> Owner, in chat (2026-10-15): *"select gudang tidak perlu badge di select activenya"*
> ([the-warehouse-filter-shows-its-name-alone](suppliers_decision.md#the-warehouse-filter-shows-its-name-alone)); then, asked
> whether Discover's team filter should follow, *"oke"* — and *"terapkan ke halaman yang sudah pernah kuedit"*.

```
offers every type                 offers one type
[Toko Melati [Penjual]  × ⌄]      [Gudang Pusat  × ⌄]      the badge only repeats what the field is for
```

| | |
| --- | --- |
| the rule | a `TeamSelect` **filter** given a `teamType` shows its pick as the name alone — `showType={false}` |
| unchanged | a picker over every type keeps `name [Type]`; the options keep their `TeamItem` rows |
| applied to | the supplier list's and Discover's warehouse filter, Discover's team filter, the seller's orders' warehouse filter |
| not decided | a **form's** one-type picker — Buat Pesanan's warehouse — still shows the badge; asked, not changed |

## a-filter-answers-as-it-changes

> Owner, in chat (2026-10-15): *"ada saran untuk animasi di filter?"* — the three proposed, then *"oke lakukan"*.

```
first filter set               the phone's sheet, a pick           a chip picked
[⌕ sumber ×]  Hapus filter     [⚲ Filter (2)] → [⚲ Filter (3)]     (Semua) (Shopee)
          ↑ fades in, 120ms                  ↑ pops: 0.6 → 1.15 → 1      ↑ its colour turns in 120ms
```

| | |
| --- | --- |
| an × appears | a select's, a combobox's, the search's, a range trigger's — **fade in**, `animationStyle="appear"` (120ms). The select and combobox × are set once in the theme |
| Hapus Filter appears | fades in, in the row and in the phone's sheet |
| the phone's Filter count | **pops** when the number changes — `animationStyle="pop"`, keyed on the count — so a pick inside the sheet is felt on the button under it |
| a chip's pick | its colour turns in the hover beat (120ms), not Chakra's 200ms |
| ✗ the results | do **not** fade when a filter changes: the search refilters each time typing settles, so the list would blink all day — `RefreshOverlay` already says it is refreshing ([motion-is-small-quick-and-shared](#motion-is-small-quick-and-shared)) |
| ✗ panels and sheets | unchanged — Chakra's own scale-fade and slide |
| where | `FilterBar`, `FilterSearch`, `FilterChips`, `SupplierRangeFilter`, the theme's select and combobox — so every list that uses them |

## motion-is-small-quick-and-shared

> Owner, in chat (2026-10-15): *"dan animasi juga atau transisi, sekarang terlihat flat, ada ide?"* — then *"misal di
> supplier dulu ini, apa saja yang bisa dilakukan?"*, *"aku pakai saranmu saja tadi"*, and on *"pure CSS"*: *"oke baik"*.

```
first load            arrives                 a tab picked              a refresh
▆▆▆▆▆▆▆   ▆▆  ▆▆      ░ page  ↑ 8px, 180ms    Toko  Produk  Statistik    nothing moves —
▆▆▆▆▆     ▆▆  ▆▆  →   ▒ fades in              ───── ═════→              the rows stay mounted
▆▆▆▆▆▆▆▆  ▆▆  ▆▆      █                       content fades in place     under RefreshOverlay
```

| | |
| --- | --- |
| how | pure CSS through Chakra — keyframes, `animationStyle`, transitions. No animation library |
| the two beats | `durations.hover` **120ms** (a hover, a press) · `durations.enter` **180ms** (something arriving) — in `theme.ts` and nowhere else. Two smaller styles came later for the filters, `appear` and `pop` ([a-filter-answers-as-it-changes](#a-filter-answers-as-it-changes)) |
| `enter` | a PAGE arriving: a fade and an 8px rise — `animationStyle="enter"` on the page's root |
| `swap` | one thing REPLACED in the same place: a fade alone, so the spot does not hop — a tab's content, Discover's cards ⇄ table, the warehouse summary under a picked chip, the report's rows in a new order. Keyed on what the person changed; the report's on the order the rows ON SCREEN are in, so it plays when they land, not on the click |
| a tab's content | `swap`, not `enter` — on first paint the page is already rising, and a rise inside a rise reads as 16px |
| first load | `ListSkeleton` (`components/feedback/`) — bars in the shape of the rows, `heading` for a detail page whose record has not arrived — then the rows fade in. Never a spinner on an empty page |
| tabs | ONE underline that slides: a `<Tabs.Indicator />` last in a `line` tab list. The picked tab then draws no underline of its own. A row without one is drawn as before |
| a table row | ~~its light (a-table-row-lights-up) turns in the hover beat — set once on the table's cell in `theme.ts`, so **every** table has it~~ 🔄 2026-12-01: no row lights up any more ([a-table-row-lights-up](#a-table-row-lights-up), reversed) — the cell's transition goes with it in backlog #215 unless a row's own ground still needs it |
| a block that opens | `PRESSABLE` (`lib/motion.ts`): lights up, and gives a little under a thumb. A card in a grid: `LIFTS` — rises 2px with a shadow, settles under the press |
| an empty hint | fades in where the rows were (an-empty-list-shows-a-hint) |
| dialogs, popovers, sheets | Chakra's own scale-fade and slide — unchanged |
| ⚠ never on a refresh | every read refetches (HARD RULE 10); an animation plays when an element MOUNTS, and a refetch keeps it mounted |
| reduced motion | a device that asks gets no animation and instant transitions; the story tests run that way, since a computed style mid-transition is neither value. Motion is reviewed by eye in Storybook |
| applied to | the supplier list, Discover, the supplier page and Discover's supplier page with their Toko · Produk · Statistik tabs, the Supplier Report. The row light and the tab transition are theme-wide |
| then (owner: *"terapkan ke halaman yang sudah pernah kuedit"*) | the accounts list (its type tabs and phone blocks), an account's page, the account report (Periode · Rincian); Kewajiban's list and a pair's page (its six tabs, the terms panel); the seller's and the warehouse's orders (the stage tabs), Buat Pesanan, an order's page (its vertical tabs, the settlement tab); the drafts and a draft; the settlement list (its preview's tabs) and the settlement report (Per Toko ⇄ Per Pengguna fades when the regrouped rows land) |
| a tab that FILTERS | the order lists' stage tabs and the accounts' type tabs slide their underline, but the rows under them do **not** fade — a tab there narrows the list, and a filter's results never fade ([a-filter-answers-as-it-changes](#a-filter-answers-as-it-changes)). A tab that switches VIEW (Periode · Rincian, an order's Info · Timeline) fades its panel |
| a vertical tab row | the line slides down the list's end rule (an order's page, the settlement preview) |
| ⚠ a closing panel never animates | a fading tab panel is a Zag presence node, and presence keeps a closing node on screen until its animation ends — for the panel open on arrival it had seen no animation start, so the first time that tab was left the old panel stayed under the new one (owner, on the account report: *"tabel tidak hilang di awal-awal, baru hilang saat kedua kali"*). The tabs recipe sets `animation-name: none !important` on a closed panel, so it goes at once. `SwitchingViewLeavesOnlyTheNewOne` holds it; it was reproduced, and the fix proved, with motion on |
| a listening scanner | the pick page's scan hint: its icon on a round ground whose ring swells out and fades, looping — `animationStyle="pulse-ring"` (theme.ts). The one loop besides a spinner and a skeleton: for a state that lasts, never for a change ([the-scan-hint-pulses-under-the-products-line](warehouse_order_pick_decision.md#the-scan-hint-pulses-under-the-products-line)) |
| not yet | every other screen takes `enter`, the skeleton and the sliding underline the day it is next reworked |

## the-quick-ranges-are-days-then-months-then-years

> Owner, in chat (2026-10-15): *"untuk presets range tanggal di atas 14 hari ada 1,2,3,6 bulan, 1,2,3 tahun"* — then, seeing
> it, *"2 bulan, 2 3 tahun hilang"* and *"default 1 bulan"*.

```
before                 now
Hari ini               Hari ini
7 hari terakhir        7 hari terakhir
14 hari terakhir       14 hari terakhir
30 hari terakhir   →   1 bulan terakhir · 3 bulan terakhir · 6 bulan terakhir
90 hari terakhir   →   1 tahun terakhir
```

| | |
| --- | --- |
| the list | Today, 7 days, 14 days, then **1, 3, 6 months**, then **1 year**. 30 and 90 days are gone — a month and three months stand for them. 2 months, 2 and 3 years were proposed and taken out again |
| the default | every dated screen opens on the **last month** (`LAST_MONTH`) — the account report, the settlement report, the Supplier Report, a supplier's Statistik, the daily statement. It was 30 days. The restock list keeps its 7 days |
| ⚠ stories | a month back is 28 to 31 days, so a story fixture never sits 28–30 days back — at 30 it would be inside the window in November and outside it in October. Inside every window: 27 days or less; outside every window: 32 or more |
| counted on the calendar | a month back is the same date a month back: on 15 Oct, *1 bulan terakhir* is 16 Sep – 15 Oct (inclusive of today, as *7 hari* is seven days). The 31st clamps to a shorter month's end — 31 Mar − 1 month starts on 1 Mar |
| a year | twelve months — so it is a calendar year back, leap day or not |
| still live | stored as the count (`{ months: 3 }`), never as dates, like the day presets: opened tomorrow it is still the last three months |
| the label | *N bulan terakhir* / *N tahun terakhir*; a twelve-month window reads as years |

✅ **Built 2026-12-15 — Analytic keeps a month preset (backlog #457, the owner's own report).** Analytic's link carries a month range as `r=<n>m` (`r=12m` = Last 1 year), the text the lists' `dateRangeCodec` writes. It was written `r=undefinedd`, which reads as nothing, so Last 1 month to Last 1 year snapped back to the last 30 days under every group. The remembered report goes through the same link text, so it keeps the pick too. Old `r=<n>d` and `from..to` links read as before; `all` and an open end still open on the default (a report has no All dates); Analytic's own default (`r=30d`) is untouched. `frontend/src/features/analytic/url.ts`; checked by `url.test.ts`, `remembered.test.ts` and the story *Last 1 Year Sticks* (`pages/analytic/index.stories.tsx`).

## a-lists-filters-live-in-the-url

> Owner, in chat (2026-10-15): *"untuk halaman tabel dan list pakai filter, filternya disimpan ke querystring biar tidak hilang
> saat refresh"*.

```
/inventories/suppliers?q=sumber&type=1&range=3m
                       └ search ┘ └ Shopee ┘ └ last 3 months ┘
refresh → the same list · Back from a supplier → the same list · a pasted link → the same list
```

| | |
| --- | --- |
| in the URL | every filter, the sort, and a tab or segment that **narrows** the same list (a stage tab, a type tab, Per Toko ⇄ Per Pengguna) |
| not in the URL | the page number, the page size, a dialog, a selection, and a tab that switches to a **different view** (Periode · Rincian, a supplier page's Toko · Produk · Statistik) |
| a default | is left out — an untouched list has a bare URL, and a link without a key means the default |
| a date range | stays relative: `range=7d`, `range=3m`; an absolute one is `2026-10-01..2026-10-15`, all dates `all` |
| writing | `replace`, so Back leaves the list instead of stepping back through every letter typed; the writes of one click are one navigation (Clear Filters resets five at once) |
| reading | once, when the page opens; after that the state is the screen's own, mirrored to the URL — a search box driven by the URL would lag a keystroke behind |
| a hand-edited URL | a key it cannot read (an unknown marketplace, a bad date) falls back to the default |
| siblings on one page | prefix their keys — the supplier page's Toko tab `store.q`, Produk `product.q`, Statistik `stat.range` — so one tab never reads another's search |
| the hook | `useUrlState(key, default, codec)` in `lib/urlState.ts`, a drop-in for `useState`, with codecs for text, ids, enums, switches, sorts, lists and date ranges |
| tested | each list's `FiltersLiveInTheUrl` story opens it at a filtered URL and watches a change written back |
| ⚠ its own writes are not followed | a write returns as a REPLACE navigation, and the router can commit it a keystroke late; following it set the search box back and dropped letters (seen only when the story run was under load). The hook follows a URL changed from outside — Back, a link — and never its own echo |
| applied to | the suppliers, Discover, a supplier page's Toko · Produk · Statistik, the Supplier Report; the accounts list (its type tab and sort, beside `view=archived`), an account's statement, the account report; the seller's and the warehouse's orders (the stage tab was already `status`), the settlement list and report, the settlement imports, the daily statement; Kewajiban's list and a pair's date range; batches and a batch, stock, products, Discover products, racks, shops, shipment channels, the pick queue (its step tab), returns; restock and transfers (both sides), users, teams (the type tab), expenses |
| nothing to keep | the drafts and the balance sheet hold no filter of their own |

## a-counted-line-is-three-columns

> Owner, in chat (2026-10-14), previewing the stock count prototype: *"why count page so weird ? any recomendation ? like
> restock layout when accepting ?"* — then, to the sketch: *"yes like that"*.

```
sticky:  ←  Count #15 · A-01-1  [All racks]            1 of 3 counted  [Change Rack] [Add Found]
┌──────────────────────┬────────────────────────────┬────────────────────────────┐
│ [img] product name   │ ☑ Your Count    ↺ Recount  │ ⚖ The Difference        −2 │
│ SKU · team           │ Counted *  [− _ +] [Submit]│ Of the missing, broken [ ] │
│ ● state              │ Counted                 2  │ Lost 2 *  [why… e.g. …   ] │
│                      │ Expected      ⊘ hidden     │           [✓ Mark Counted] │
│                      │ Difference              —  │                            │
└──────────────────────┴────────────────────────────┴────────────────────────────┘
        below lg the three columns stack inside the card; on a phone the header's actions fold into ⋯
```

| | |
| --- | --- |
| the line | **three columns** — *what it is* (picture, name, SKU, team, state), *what you type* (the count, then the figures it gives), *what it means* (the difference and its reasons, on a grey ground). `minmax(0,3fr) 4fr 4fr` |
| the frame | **fixed** — a figure not known yet reads **—** (or *hidden*, for a book figure before a blind count), never a different card per state. A rack or a box is scanned down one column |
| the picture | always — someone at a shelf or a box recognises the picture before the SKU (`ProductListItem`) |
| the header | sticky: back, the title, where you are, the progress, the actions; one row with `⋯` on a phone ([the-phone-header-is-one-row](#the-phone-header-is-one-row)) |
| stacks | below `lg` on the Count page (its columns are light); Accept Delivery keeps `xl` — a placement picker needs the room |
| not a card in a card | the two typed columns are bordered boxes inside the line's card, as Accept Delivery's are — the one pattern the owner pointed at |
| was | the Count page stacked every field on the left, each card a different shape by state — *"so weird"* |

## a-chart-is-chakras-chart

> Owner, in chat (2026-10-28): *"yes chart using chakra"* — to *"the chart component needs a chart library first. I'd
> use Chakra's own `@chakra-ui/charts`, which is built on Recharts"*. As recommended. It is
> [chakra-first-whenever-it-has-the-component](#chakra-first-whenever-it-has-the-component) applied to charts.

```mermaid
flowchart LR
  s["a screen with a graph"] --> c["components/charts/ - the shared chart, with its story"]
  c --> k["@chakra-ui/charts - Chart.Root, useChart, Chart.Legend, Chart.Tooltip"]
  k --> r["Recharts - LineChart, Line, XAxis, YAxis"]
```

| | |
| --- | --- |
| the library | `@chakra-ui/charts`, the same version as `@chakra-ui/react`, with `recharts` (its peer). Its tokens give the chart the app's colours and colour modes |
| where | a shared component in `components/charts/`, with a story and a `description`. A screen never draws Recharts directly |
| a line's colour | **categorical**: a hue token (`teal.solid`, `purple.solid` …), because the colour tells the lines apart. Never a status role |
| a value's format | the screen's own (`formatRupiahNumber`, a count in id-ID), passed in, so the axis and the tooltip read like the table |
| not reused | `legacy/components/charts/` (inline SVG), still used by two legacy warehouse pages. ⚠ My reading, not asked: they move when those pages are next touched |
| first applied | the Analytic graph ([the-graph-draws-the-table](../../business/analytic/rpc_provide_decision.md#the-graph-draws-the-table)) |

## a-table-date-is-short-and-every-time-is-wib

> Owner, in chat (2026-10-29): *"yes, i follow your recomendation"* — to
> [order design_clarify.md](../order/design_clarify.md#question) question 7, *"does a date on a row show the year, and
> whose clock formats it?"*, re-asked as *"the compact form in tables, and WIB everywhere?"*. As recommended. Asked on the
> order list, decided for every screen.

**The verdict.** Two rules, both app-wide.

1. **A date in a table cell is short**: `29 Okt 13:05`, and the year only when it is not the current one
   (`3 Des 2025 09:10`). A filtered order row carries up to three dates in one cell, and three full ones wrap. A detail
   page, a timeline and a dialog keep the full form, `29 Okt 2026, 13.05`.
2. **Every date and time is Jakarta time (WIB)**, whatever the viewer's machine says. Indonesia has three time zones: in
   the viewer's own zone a customer service agent in Makassar reads a deadline as 16:00 while the warehouse in Jakarta reads 15:00.
   The analytic reports already count days in Jakarta time
   ([a-day-is-a-jakarta-date-string](../../business/analytic/rpc_provide_decision.md#a-day-is-a-jakarta-date-string)), so
   a row's *29 Okt* is the report's *29 Okt*.

The language was already settled before this: dates follow the app's language (`i18next.language`), not the operating
system.

```mermaid
flowchart LR
  u["unix seconds from the API"] --> z["Asia/Jakarta - every formatter"]
  z --> t["a table cell - 29 Okt 13:05"]
  z --> d["a detail page - 29 Okt 2026, 13.05"]
  t -.->|"not this year"| y["3 Des 2025 09:10"]
```

**The spec.**

| | |
| --- | --- |
| a table cell | `formatUnixDateTimeShort` in `lib/datetime.ts`: day, short month, `HH:mm` with a colon in both languages, the year only when it differs from the current year in WIB. `29 Okt 13:05` · `29 Oct 13:05` |
| everywhere else | the full form, unchanged in shape, now in WIB |
| the time zone | `Asia/Jakarta` on every formatter in `lib/datetime.ts`. A screen never formats a date itself. The screen's half of [the-system-runs-on-jakarta-time](../architecture/context_decision.md#the-system-runs-on-jakarta-time) |
| a zone label | ⚠ My reading, not asked: `WIB` is not printed. Every time is WIB, so a label on each one is noise. Revisit if someone outside WIB misreads one |
| a date filter's day | ⚠ My reading, not asked: the pickers and range filters still cut days at the viewer's own midnight. Until they move to WIB midnights, a row near midnight can fall on the other side of a filter for a viewer outside WIB. Moved when a filter is next touched |
| first applied | the order screens' row cells ([OrderRowCells.tsx](../../../frontend/src/features/orders/OrderRowCells.tsx)) |
| ✅ built *(2026-10-29)* | `APP_TIME_ZONE` on every formatter and `formatUnixDateTimeShort` / `formatRfc3339DateTimeShort` in [lib/datetime.ts](../../../frontend/src/lib/datetime.ts). Short in the table cells of the order rows, the draft list, stock counts, restocks, both transfer lists, the stock movement ledger and the pick queue. Detail pages, timelines and hover titles keep the full form. Pinned by story `TheRowIsRealFieldsOnly` (order drafts). Legacy pages untouched |

✅ Built 2026-11-07 — *a date filter's day* (the ⚠ row above, backlog #37): every range filter now cuts Jakarta days — `lib/jakartaDay.ts` `jakartaWindowOf` / `resolveRange` at WIB midnights, and the range calendar marks Jakarta's today. A `yyyy-mm-dd` ↔ unix bound in `lib/datetime.ts` (`dateInputToUnix`, `unixToDateInput`) reads the Jakarta day too, so a DatePicker's label no longer reads a day early in WITA / WIT. Test `src/lib/jakartaDay.test.ts` ([development_state/architecture](../../development_state/architecture/context.md)).

✅ Built 2026-12-02 — the warehouse product page's *Last counted* stat (backlog #226): it printed the newest recount movement's raw RFC3339 `createdAt` (UTC — a count at 00:01 WIB read the day before); it is a detail page's stat, so it now reads the full form in WIB through `formatRfc3339DateTime` (`pages/warehouse-product/index.tsx`). Story `adjustment.md 2 — last counted shows today` (`warehouse-product/stories/LastCounted.stories.tsx`).

🔄 *(2026-12-12)* **Amended — the year only past 6 months, and then without the time.** The owner, on #397's pictures of
Pesanan and Order Gudang at 1440 on 2 January 2027 — every December order read `30 Des 2026 10:00`, which cut 4 shop
names and 7 margins on Pesanan and 8 names on Order Gudang — picked A of three (B: the year past 6 months with the time
kept, old pages still cut; C: the rule kept and the table scrolling sideways, reversing the 2026-12-02 fit). Rule 1 now
reads: a table cell's date carries the year only when it is **more than 6 months from today**, either way, and then
**drops the time** — `14 Jun 2026`, the full form on hover. Within 6 months it is `30 Des 10:00` whatever the year,
since a day and a month then name exactly one date. A year-dated cell is never wider than `14 Jun 09:10`, so the 1440
fit holds every day of the year. A day with no time
([a-day-without-a-time-is-shown-alone](#a-day-without-a-time-is-shown-alone)) takes the same 6-month line: `5 Jan`
read in December, `5 Jul 2027` past it. Only the short formatters in `lib/datetime.ts` change
(`formatUnixDateTimeShort`, `formatRfc3339DateTimeShort`, `formatUnixDateShort`, `formatDayShort`); detail pages,
timelines and dialogs keep the full form. ⚠ My spec, unasked: *more than 6 months* = more than 183 Jakarta days between
the two days; the hover on a year-dated cell is the full form.

✅ Built 2026-12-12 — the 6-month line (backlog #397). [lib/datetime.ts](../../../frontend/src/lib/datetime.ts): one
`pastHalfYear` test (`HALF_YEAR_DAYS` = 183, Jakarta days either way) behind all four short formatters — a moment past
it reads `14 Jun 2026` with no clock, a day `5 Jul 2027`; within it no year, whatever the year — and
`formatUnixDateTimeShortHover`, the full form when the clock was dropped, else nothing. The hover is wired on the order
rows' four date cells ([OrderRowCells.tsx](../../../frontend/src/features/orders/OrderRowCells.tsx): Dipesan, Tgl MP, a
date alone, a date and how long ago — Pesanan, Order Gudang, the drafts, the returns, the settlement lists). ⚠ My spec:
every other table's date cell has no hover yet — a gap card for the chat, to add it where a cell can be past the line.
Pinned by `src/lib/datetime.test.ts` (the 183/184-day edges both ways, Jakarta days under other zones, both languages,
a year-dated cell never longer than a clock-dated one; 6 mutants killed) and story *Features/Orders/OrderRowCells*
(within / past the line, the hover; a mutant without Dipesan's hover goes red). The two *1440 beside the sidebar*
stories (Pesanan's tags, the pick queue's tags) are green under the whole-run clock probe on 2 Jan 2027, 28 Mar 2027
and 20 Dec, and solo on 31 Dec, and with every date forced past the line (the old-orders page); batches' *Expiry next year* /
*Expiry last year* now read `1 Jan` / `30 Dec`, and *AgentConnectionRow · Used* holds its own day.

✅ Built 2026-12-12 — the hover on every other table (backlog #403, the ⚠ gap #397 named). [lib/datetime.ts](../../../frontend/src/lib/datetime.ts) gains `formatRfc3339DateTimeShortHover`, the RFC3339 twin of `formatUnixDateTimeShortHover` (the stock movements' `created_at`). Every table cell, row line and side-panel field outside the order rows that shows `formatUnixDateTimeShort` / `formatRfc3339DateTimeShort` now carries `title=` the full form once the short one dropped its clock, and nothing within the line: the stock movements, batches (and the batch page's Tiba), restocks on both sides with their notes, the incoming parcels and the resolution rows, custom shipments and their inbound trail, transfers on both sides, stock counts, the liability ledger, its payments and the terms log, found requests (list and page), Aplikasi (the list, an app's page, its history), the AI agent connections, the pick station's and Scan Label's candidates, the pick queue's order facts, the returns blocks, and the San Warehouse Extension's Shopee and TikTok settlement lists. The found-request list's name hover, which carried the SHORT date, now carries the full one (hover titles keep the full form). ⚠ My spec: a line holding the date beside other words (`14 Jun 2026 · Budi`) carries the title on the whole line; an agent connection's dates line, once any of its three dates is past the line, reads all three in the full form on hover; the reports' *as of* stamp and the warehouse's *next opening* note get no hover — the first is always now, the second days ahead, so neither reaches the line. Pinned by `src/lib/datetime.test.ts` (the twin: the line by Jakarta's day, the fallbacks) and one story per family under a held clock (2 Jan 2027: June's row reads `14 Jun 2026` with the full moment on hover, last week's `30 Dec 10:00` with none) — the stock ledger, batches, stock counts, custom shipments, transfers, returns, restock on both sides, the incoming parcels, found requests, the pick station, the liability ledger, the agent row, an app's history and both settlement lists; a mutant without the hover goes red in each.

## a-picker-dialog-keeps-its-height

> Owner, in chat (2026-10-23), on the order form's bundle picker: *"modal bundelnya heightnya fix kan seperti produk"* —
> the product picker's rule (*"ONLY THE TABLE SCROLLS"*, said on that picker and kept in its code) asked for a second
> time, so it is a rule for every picker.

```
┌ Pilih … ─────────────────── × ┐   pinned
│ [⌕ search            ]        │   pinned — a filter you cannot see cannot be cleared
│ ╭ rows ─────────────── ▲ ╮    │   THE ONLY SCROLLER, its bar on the dialog's edge
│ ╰─────────────────────── ╯    │
│ Kosongkan     Batal Konfirmasi │   pinned
└───────────────────────────────┘   height: min(88dvh, 48rem) — whatever the rows
```

| | |
| --- | --- |
| the height | **fixed** — `min(88dvh, 48rem)` on the dialog's content: a full panel on a laptop, never more than the screen on a phone (`dvh` survives the address bar sliding away) |
| a phone | **the same rule** — at a phone's height the `88dvh` side wins, so the dialog fills most of the screen and keeps that size |
| why fixed | a fitted dialog changes height as a search narrows the list or a page turns — the footer, and Confirm in it, moves out from under the pointer that just used it. A browse surface that keeps its shape is worth the empty space a short list leaves |
| what scrolls | only the rows — the header, the search and the footer stay put (`layerStyle="scrollList"`, the box pulled out through the body's padding so its bar rides the dialog's edge) |
| applied to | `ProductPickerShell` (every product picker), `BundlePicker` (the order form) |

## a-date-type-is-picked-inside-the-range-panel

> Owner, in chat (2026-10-23), on the order list's date filter: *"boleh, tapi apa bisa dijadikan 1 dengan panel, atau ada
> keterbatasannya?"* — then *"oke, begitu saja"* to the date type as radio pills inside the panel, as the picker's ONLY
> shape, every screen with `fields` moving with it.

```
[ 📅 Sudah diserahkan · 1 bulan terakhir ▾ ]      the trigger names both
┌──────────────────────────────────────────┐
│ Tanggal                                  │
│ (○ Dibuat) (○ Tanggal order ⚠) (◉ …)     │      picked first — the panel stays open
├─────────────────────────┬────────────────┤
│ Rentang tanggal         │ Rentang cepat  │      the window, as before
│ calendar · Terapkan     │ Hari ini …     │
└─────────────────────────┴────────────────┘
```

| | |
| --- | --- |
| where the type is | a **Tanggal** row of `RadioPills` across the top of the panel, over both panes. It was a Menu segment fused to the trigger's left — a second popover beside the first, for one question |
| why one panel | "which orders went to the courier last month" is ONE question; the type and the window are answered in one place, the type first because it decides what the window means |
| picking a type | keeps the panel open — the window is the next thing to answer. A quick range or Terapkan closes it, as before |
| the trigger | *{type} · {window}*, the type in the muted colour — the choice is readable with the panel shut |
| many types | the pills wrap inside the width the two panes give the panel (`w="0" minW="full"`); they never widen it |
| a type the screen cannot filter on | offered with its ⚠ inside the pill (`DateField.mark`, `RadioPillOption.mark`) |
| one type | **shown, not offered** — named on the trigger and in the row as plain text; a single radio is a choice with no alternative (the settlement list's *Terakhir bergerak*) |
| applied to | the order list, batches, returns, restock (both sides), the settlement list — every `DateRangePicker` given `fields` |

## a-limited-field-shows-its-count

> Owner, in chat (2026-10-23), on the product form: *"karena aku tahu ada batas di sini, inputnya harus kasih tahu batas
> juga misal 5/64, ini keputusan untuk tampilan lainnya nanti tapi kita kerjakan di form produk dulu"*.

```
SKU *
[ SKU-ANG-001                         ]
                                  11/64      ← muted; amber once full
```

| | |
| --- | --- |
| which fields | every **text** field the server limits (`max_len` in the proto) — a SKU, a name, a description, a note |
| the count | **used/limit**, under the field at its end, in the muted colour; **amber at the limit**, saying why nothing more goes in |
| the box | `maxLength` is the same number, so a value the server would refuse cannot be typed — the limit is met while typing, never as a refusal after Save |
| where the number lives | mirrored once per domain beside the proto rule it copies (`features/products/limits.ts`), never typed into a screen |
| component | [`CharCount`](../../../frontend/src/components/inputs/CharCount.tsx) (`Components/Inputs/CharCount`) |
| not | a number field — its limit is the stepper's `max`, not a count |
| rollout | the product form first; every other limited field when its screen is next touched |

## a-narrowed-page-stays-at-the-left

> Owner, in chat (2026-10-23), on the product form: *"oke tengahkan formnya, untuk kasus seperti ini juga di masa
> depan"* — then, having seen it centred: *"ga jadi, kembalikan ke kiri"*.

```
│[ form, max 5xl          ]                 │      at the left edge, beside the sidebar — as every page starts
```

| | |
| --- | --- |
| the rule | a page whose root is held to a `maxW` narrower than the canvas keeps it at the **left edge** — no `mx="auto"` |
| why it is written down | centring was asked, built and withdrawn the same day; without this a later screen would propose it again |
| applies to | the product form, the bundle form and detail, the restock request form, a warehouse's edit page — and every narrowed page after them |

🔄 *(2026-12-01, owner *"A"*)* The bundle form and detail are no longer narrowed — they fill the canvas ([the-bundle-pages-fill-the-canvas](bundles_decision.md#the-bundle-pages-fill-the-canvas)). The rule stands for every page that still is.

## sticky-sticks-to-the-window

> Found on the product page (2026-10-24): *"di halaman asli yang heading stickynya tidak muncul"* — sticky in Storybook,
> never in the app.

| | |
| --- | --- |
| why | the desktop shell lets the **window** scroll (the sidebar sticks to it), so `<main>` grows with the page and never scrolls itself. `overflow: auto` on it still made it a SCROLL CONTAINER, and every `position: sticky` inside a page stuck to that box — which never moved — instead of the window: it never stuck |
| the rule | the desktop `<main>` is `overflowX="clip"` — a page still cannot scroll sideways, and clip is not a scroll container |
| what it fixed | the product page's sticky bar, the order detail's header, the stock count's and Accept Delivery's sticky blocks — all broken on a desktop, all fine in Storybook, where there is no shell |
| the phone | unchanged — its shell is a fixed frame and `<main>` really scrolls, so sticky works against it |
| where | [DesktopLayout.tsx](../../../frontend/src/layouts/desktop/DesktopLayout.tsx) |

## a-nav-jump-blinks-where-it-lands

> Owner, in chat (2026-10-26), on the product page: *"kalau navigate lewat navigasi di kiri, yang di klik kasih blink
> highlight"*, then, on the first version (a ring in the main tone, twice): *"ga perlu border, jangan terlalu
> mencolok"*.

```mermaid
sequenceDiagram
  participant N as SectionNav
  participant S as useScrollSpy
  participant C as the section card
  N->>S: a click on a section
  S->>C: scroll it into view
  S->>S: wait for scrollend, or at once when nothing had to scroll
  S->>C: set data-flash
  C->>C: section-flash, 1.2s — a pale tint of the main tone comes up once and fades
  S->>C: remove data-flash
```

| | |
| --- | --- |
| when | a click in the section nav — the desktop column or the phone's chips; never on scrolling |
| what | the card it lands on takes a **pale tint** of the main tone (`brand.subtle`), **once**, and fades (`section-flash` in theme.ts, 1.2s) — so the eye finds the card it was taken to, most of all when the page cannot scroll far enough to put it at the top |
| ⚠ not loud | **no ring, no border, no second pulse** — the card keeps its own grey border throughout. The first version ringed it in `brand.solid` twice and was too loud; a hint where you landed, not an alarm |
| when it starts | once the jump has landed (`scrollend`), at once when nothing had to scroll, after the scroll lock at the latest |
| a second click | restarts the blink |
| where | `useScrollSpy` sets `data-flash`, `DetailSection`'s card animates on it — every page built on the shared kit gets it: the product page and the order detail today |
| ✅ built *(2026-10-26)* | the product page's story `EverySectionIsOnThePage` waits for the blink and for it to end |

✅ **Built 2026-12-21 — #491, card t_17d2c58a (built, e2e pending).** With reduced motion a nav click keeps its light until the jump has LANDED: `useScrollSpy`'s `afterTheJumpLands` holds it until `scrollend`, or two frames on when nothing scrolled, then two frames more — counted in frames, never in milliseconds, 3 s at the latest for a browser that sends no `scrollend`. It was a fixed 100 ms: on a slow or busy computer the click's own redraw (200–260 ms at CPU 3.5×) outlasted it, the spy's next decision lit by position, and a side card such as the shop page's Akses lost the light to the first section at once (#485's app race). Owner *"A"* (revamp_dev Telegram, 2026-12-21) to *the clicked item stays lit until the page has finished its jump, however slow the computer*. ⚠ *my spec*: the smooth scroll keeps its 1 s lock unchanged — #485's candidate also ended that one on `scrollend` + 2 frames, which would let a wheel re-light sooner after a jump; the card keeps the smooth path, the blink and the phone's chips as they were. Pinned by *Lib/useScrollSpy* (`frontend/src/lib/useScrollSpy.stories.tsx`, 3 stories: a click's light holds through a 300 ms redraw · the hold ends with no `scrollend` · nothing to scroll lets go at once), each red under its own mutant (the old 100 ms lock, the 3 s cap dropped, the still-frames path dropped, the release on `scrollend` without the two frames after it).

## a-selected-tab-is-bold

> Owner, in chat (2026-10-31), on the restock list: *"sepertinya tab aktif perlu bold"* — then, asked whether it holds for
> every screen, *"lebih baik iya"*.

```
before                                       now
Semua Status · Dalam Perjalanan · Tiba        **Semua Status** · Dalam Perjalanan · Tiba
‾‾‾‾‾‾‾‾‾‾‾‾ rose, regular                    ‾‾‾‾‾‾‾‾‾‾‾‾ rose, bold
```

| | |
| --- | --- |
| the rule | the picked tab's label is **bold**, besides rose ([a-selected-tab-is-in-the-main-tone](#a-selected-tab-is-in-the-main-tone)) — every tab row on every screen |
| where | `theme.ts`, the `tabs` recipe's `line` variant, `_selected` — once, so no screen sets it |
| the cost | Lato has no medium weight, so the step is regular → bold, and a label grows a little as it is picked; the row does not wrap for it |
| pinned by | the restock list's `TheScreenRules` story reads the picked tab's weight |

## a-statistics-button-ends-the-tab-row

> Owner, in chat (2026-10-31), on the restock list: *"apa ada desain lain buka tutup statistik? kurasa banyak ruang
> kosong"* — *"A, tapi dimobile akan masalah"*; then, asked whether the seller's order list follows, *"samakan"*.

```
a desktop                                                        a phone
Semua Status · Dibuat · Diproses · …→       [📊 Statistik ⌄]     [⌕ Cari …] [⚙ Filter] [📊]
──────────────────────────────────────────────────────────       Semua Status · Dibuat · …→
[the statistics, when open]                                      [the statistics, when open]
```

| | |
| --- | --- |
| the rule | a list whose statistics open under its status tabs puts the **Statistik** button at the **right end of the tab row** on a desktop — it never takes a row of its own. The tabs scroll in the width left to them; the row's rule runs on under the button |
| a phone | the button is an **icon beside Filter**, in `FilterBar`'s `actions` — the tab row there already scrolls sideways under its tabs, and a button pinned to it would cover them. Drawn in the main tone while open |
| the component | `StatsToggle` (`components/chrome/`) — `compact` for the phone's icon; it carries `aria-expanded`. `StageTabs` takes it as `end` |
| unchanged | [the-statistics-are-shut-and-read-when-opened](order_list_decision.md#the-statistics-are-shut-and-read-when-opened): shut on every visit, page state only, nothing read until opened |
| applied to | the restock list ([the-statistics-button-ends-the-tab-row](restock_decision.md#the-statistics-button-ends-the-tab-row)), the seller's order list |

## a-date-range-panel-fits-a-phone

> Owner, in chat (2026-11-02), on the restock list: *"ternyata yang tanggal kepotong di mobile"*.

```
before — a phone                          now
┌ Date ──────────────────────────┐…      ┌ Date ───────────────────────┐
│ (●Created) (○Arrived) (○Accep… │…      │ (●Created) (○Arrived)       │
│ Absolute range │ Quick ran…    │…      │ (○Accepted) (○Lost) (○Canc…)│   ← the types wrap
│  November 2026 │ Today         │…      │ Quick ranges                │
│  …calendar…    │ Last 7 da…    │…      │ [Today] [Last 7 days] [14…] │   ← a wrapped row
└────────────────┴── cut by the screen   │ [1 month] [3 months] …      │
                                          │ Absolute range · calendar   │
                                          │ [Apply Range]               │
                                          └─────────────────────────────┘
```

| | |
| --- | --- |
| the cause | the panel drew its two panes side by side, ~29rem — wider than a phone, so the quick ranges and the last date types ran off the right edge |
| a phone | the panel is the screen's width less its gutters; the date types wrap; the **quick ranges** come first, as a wrapped row of outlined buttons — one tap, the common answer — and the calendar with Apply under them. No taller than the room it has: it scrolls inside |
| a desktop | unchanged — the calendar left, the quick ranges a column on its right |
| how | a JS breakpoint in `DateRangePicker` (`md`, as `FilterBar`'s), so one layout mounts. Every screen with a date range takes it at once |
| pinned by | `OnAPhoneThePanelFitsTheScreen` (320px): nothing past the right edge, the quick ranges over the calendar |
| found with it | on a 320px phone the search row — the search, Filter and the 📊 of [a-statistics-button-ends-the-tab-row](#a-statistics-button-ends-the-tab-row) — pushed the icon off the screen: `FilterSearch` would not shrink below its content. It may now (`minW="0"`), pinned by the restock list's `OnAPhoneTheStatisticsButtonSitsBesideFilter` at 320px |

## nothing-runs-past-a-phones-edge

> Owner, in chat (2026-11-02), after [a-date-range-panel-fits-a-phone](#a-date-range-panel-fits-a-phone): *"di tempat lain
> harusnya ada yang kasusnya serupa"*.

```mermaid
flowchart LR
  P["a phone, 320px"] --> A["a panel"] --> A2["capped at the screen width less its gutters, scrolls inside"]
  P --> B["a row of tabs"] --> B2["one row, scrolls sideways, a tab never shrinks"]
  P --> C["a table"] --> C2["scrolls inside its own box, never drags the page"]
  P --> D["a row of controls"] --> D2["the search gives way first"]
```

| | |
| --- | --- |
| the rule | on a phone, down to **320px**, nothing a person needs runs past the screen's edge. A popover or panel is capped at the screen's width; a min-width never beats that cap. A tab row and a table scroll **inside their own box**; the page itself never scrolls sideways |
| how it was swept | every page's **Mobile** story and every popover-owning component at 320 and 360px: each popover, date picker, menu and combobox opened in turn, and every visible element measured against the edge, a scrolling box counting only when the box itself fits |
| found and fixed | `DateRangePicker` ([a-date-range-panel-fits-a-phone](#a-date-range-panel-fits-a-phone)); `FilterSearch` (the 📊 pushed off); `ProductLinesPopover` — its `sm` floor beat its cap, 384px on a 320px screen; `DateTimeRangePicker` — the same two panes as the date range, stacked the same way; `OrderTabs` (the warehouse's order list) — the last status tabs ran off; the warehouse's order **table** — no box of its own, so it dragged the whole page sideways |
| clean | every other Mobile story and popover at 320 and 360px |
| pinned by | a 320px story each: `OnAPhoneThePanelFitsTheScreen` (both range pickers), `OnAPhoneThePopoverFitsTheScreen`, `OnAPhoneTheTabsScrollSideways` (with the table and the page width), `OnAPhoneTheStatisticsButtonSitsBesideFilter` |
| a new screen | its Mobile story is looked at at 320px too, not only at the workbench's default phone |

## a-phone-card-shows-no-note

> Owner, in chat (2026-11-02), asked whether the supplier screens' rule holds for every screen — a card's explanatory line
> cut mid-word on a phone: *"disembunyikan"*. Decided first on [the supplier figures](suppliers_decision.md#a-phone-card-shows-no-note).

```
a phone, two cards a row
before                          now
┌ Ongkir COD        ┐           ┌ Ongkir COD        ┐
│ Rp 104.000        │           │ Rp 104.000        │
│ dibayar gudang k… │  ← cut    └───────────────────┘
└───────────────────┘
```

| | |
| --- | --- |
| the rule | on a phone a `SummaryCard` draws no **note** — the quiet second line saying how the figure is made. Its label, figure and **line** stay |
| line vs note | a figure's own data (*12 transaksi · Rp 24,5jt*, a count) belongs in `line`, which a phone keeps; an explanation (*barang + ongkir*, *dibayar gudang ke kurir*) is a `note`. The restock statistics moved their three explanations from `line` to `note` |
| a note that is data | `keepNote` — a supplier's warehouse cards split a count from its date on a phone, and the date stays |
| where | `SummaryCard` itself, a JS breakpoint — every screen at once: the supplier figures (whose local switch is gone), the account report, the order settlement, the restock statistics |

## a-sticky-bar-waits-for-the-whole-title-row

> Owner, in chat (2026-11-02), a screenshot of a restock on a phone: *"mobile heading bug seperti ini"* — the bar showing
> the order id, the status and the tracking number, and under it the page's own status and tracking number still in view.

```
  BEFORE — the heading has gone          AFTER — the whole row has gone
┌ [Kiriman] [Pembayaran] [Produk] ┐   ┌ [Kiriman] [Pembayaran] [Produk] ┐
│ ←  INV/202… ⧉ [Dalam Perjalanan] │   │ ←  INV/202… ⧉ [Dalam Perjalanan] │
│    Resi JNE0123456789 ⧉          │   │    Resi JNE0123456789 ⧉          │
├──────────────────────────────────┤   ├──────────────────────────────────┤
│    [Dalam Perjalanan]       ← twice   │ ┌ Kiriman ─────────────────────┐ │
│    Resi JNE0123456789 ⧉     ← twice   │ │ …                             │ │
│ ┌ Kiriman ────────────────────┐  │   │                                  │
```

| | |
| --- | --- |
| the rule | the bar shows once the page's **whole title row** has gone behind it — never while part of that row still shows below the bar |
| why the row | on a phone the title row is taller than its heading: the status wraps under the order id, and the tracking number (a product's SKU) sits under that. Watching the heading alone showed the bar while those still stood under it, so the status and the reference read twice |
| where | `useStickyTitle` — its `title` ref is the row (`HTMLDivElement`), which `ProductTitleRow` and `RestockTitleRow` hang on their outer row. Every detail page with a sticky title at once: the product, the discover detail, the restock |
| pinned by | `OnAPhoneTheBarWaitsForTheWholeTitle` (the restock page) — scrolled 6px at a time on a phone, the page's row never shows below a shown bar, and the bar does show. Against the heading it failed by 37px, as the screenshot |

**What it refines:** [the-title-row-is-the-sticky-bar](products_decision.md#the-title-row-is-the-sticky-bar) said
the bar shows *"once the title has gone behind it"*, and *the title* was built as the heading. It is the row.

## a-dialog-pages-simply

> Owner, in chat (2026-11-03), on the restock form's product picker: *"paginasi di modal simpel saja, < page >, bukan
> seperti halaman"*.

```
a page — GrowingPager                    a dialog — Pagination
[‹] [1] [2] [3] [›]                      ‹  1 of 3  ›
```

| | |
| --- | --- |
| the rule | a list inside a **dialog** pages with `Pagination` — ‹, the page of the total, › — never the page's numbered `GrowingPager` |
| why | a picker is a quick pass over a small window of rows; a trail of page numbers is a page's tool for walking a long list and back |
| still on screen | on one page and on none, ‹ 1 of 1 › — [the-pager-is-always-on-screen](#the-pager-is-always-on-screen) holds |
| where | every product picker at once, through `ProductPickerShell`; the supplier picker already paged so |
| pinned by | `ThePickerPagesSimply` (the restock form) |

**What it narrows:** [every-list-pages-with-the-growing-pager](#every-list-pages-with-the-growing-pager) is for a
page's lists — a dialog's list is not one of them. It reverses the picker's pager in
[the-restock-form-is-three-columns](restock_decision.md#the-restock-form-is-three-columns), which had moved it to
`GrowingPager` the same day.

## a-dialog-pager-is-one-number

> Owner, in chat (2026-11-03), seeing ‹ 1 of 3 › in the product picker: *"paginasinya aku ga mau yang num of num, nomor
> saja, ui mirip yang sudah pernah dibuat"*.

```
a page — the trail          a dialog — one number          withdrawn
[‹] [1] [2] [3] [›]          [‹] [2] [›]                    ‹  2 of 3  ›
```

| | |
| --- | --- |
| the rule | a list inside a dialog pages with **`GrowingPager` `compact`**: ‹, the current page alone, › — the same outlined boxes as a page's pager, the page filled in the main tone ([a-chosen-option-is-in-the-main-tone](#a-chosen-option-is-in-the-main-tone)) |
| never | "2 of 3", and never a trail of numbers |
| the arrows | ‹ off on page 1, › off on the last — still on screen on one page, ‹ [1] › ([the-pager-is-always-on-screen](#the-pager-is-always-on-screen)) |
| the number | not a button — it says where you are (`aria-current="page"`) |
| where | every product picker, through `ProductPickerShell` |
| pinned by | `CompactIsOneNumber` (`GrowingPager`), `ThePickerPagerIsOneNumber` (the restock form) |

**What it replaces:** the control in [a-dialog-pages-simply](#a-dialog-pages-simply) — `Pagination`, ‹ 1 of 3 ›. That a
dialog pages more simply than a page still holds; *how* is this.

## a-save-button-says-what-it-waits-for

> Owner, in chat (2026-11-03), on the restock form: *"catatan di bawah buat tidak butuh, atau buat lebih bagus sebelum
> buat restok, tapi jangan makan tempat"*; asked which other forms still listed what was missing: *"aku ingin info 1 aja
> ditampilkan yang belum saja, kalau sudah semua berarti ada tanda siap, masih bisa didetailkan"*.

```
not ready    ⓘ Belum diisi: gudang  +2 lainnya      ← +2 lainnya opens the whole list
             [ + Buat Restok ]  (off)
ready        ✓ Siap dibuat                          ← green
             [ + Buat Restok ]
```

| | |
| --- | --- |
| the rule | a form whose save button can be OFF has **one line by it** saying why — or that it is ready |
| not ready | the **first** thing still missing, in the order the form asks for it — *Belum diisi: gudang*. More than one: **+N lainnya**, which opens every missing part in a popover ("masih bisa didetailkan") |
| ready | a green ✓ and the form's word — *Siap dibuat* on a new record, *Siap disimpan* on an edit |
| the words | each part a word or two — *gudang*, *rekening*, *produk*, *kategori* — never a sentence |
| the space | one line, 18px — over the button in a narrow column, beside it in a row of buttons; never a list under the button |
| the component | [`ReadyLine`](../../../frontend/src/components/feedback/ReadyLine.tsx) — `missing` (id + label), `readyLabel`, `testId`; story *Components/Feedback/ReadyLine* |
| applied to | the restock form (over Buat Restok), the bundle form (over Simpan), the product form (beside Kembali · Buat, in the foot) |
| not | the order form — its Buat is never off, its checks run on the click; a small dialog whose two or three required fields all show their `*` |
| the rest | the warehouse transfer form says what it needs in a line beside its button already — it moves to `ReadyLine` when it is next worked on |

**What it replaces:** the list under the button on the bundle form (*Masih kurang:* and a line per part), the product
form's Buat that was off with no reason given, and on the restock form the every-part line of
[what-is-missing-is-one-line-over-buat](restock_decision.md#what-is-missing-is-one-line-over-buat) — now the first part,
and the ready mark.

🔄 *(2026-12-11, from the owner's rule above — not a new decision)* **The order form is in.** The *not* row (hfrada, 2026-11-04) rested on *its Buat is never off*, which is not true on `backup/inventory`: Create has been held (`disabled={!canSave}`) since #90 (2026-07-15), by about ten checks now, and by the button it names only a missing return map or bundle slot. The rule — *a form whose save button can be OFF has one line by it* — so covers it: `ReadyLine` over **Buat Pesanan**, the parts in the form's order (kurir, no. pesanan, toko, harga jual, tanggal pesanan, produk, nama pelanggan), each jumping to its field, ✓ *Siap dibuat* when ready; the map and slot lines stay (backlog #384).

✅ Built 2026-12-12 (#384, the order form): `ReadyLine` over **Buat Pesanan** — `NoteAndSubmitCard`'s `missing`, test ids `order-create-ready` · `order-create-missing` · `order-create-missing-<part>` · `order-create-missing-more` · `order-create-missing-detail-<part>`. The parts, in the order the form asks for them ([pages/order-create/missingParts.ts](../../../frontend/src/pages/order-create/missingParts.ts)): *gudang* (only when the band is empty), *ID pesanan*, *kurir*, *toko*, *harga jual*, *tanggal order*, then the goods — *produk* (no line), *jumlah tiap produk* (a line with no quantity), *bundel* (no bundle) — and *nama pelanggan*. Each name jumps to its field and the field blinks ([the-ready-line-jumps-to-what-it-names](restock_decision.md#the-ready-line-jumps-to-what-it-names); `data-jump`, the page's `JUMP_LANDING` — the goods' card blinks). ⚠ *my spec*: (1) the order is the form's real one — the receipt card asks the ID before the courier, so *ID pesanan* comes first (the 🔄 line above listed *kurir* first); (2) each word is its field's own label — *ID pesanan*, *tanggal order*; (3) *gudang*, *jumlah tiap produk* and *bundel* are added so a held Create always has its reason; (4) what already says why where it stands — a short line, a closed shop, the fee's refusal, a return map, a bundle slot — is not named again, and while only those hold Create the line shows NOTHING (never ✓ *Siap dibuat* beside a held button). Pinned by *Pages/Selling/Outbound/Orders/Form/ReadyLine* (six stories, en and id) and `missingParts.test.ts`; *Renders › Buyer name renders its card* now lets the FIRST key render Create's card once (the name leaves the line), every later key the customer card alone.

## a-form-returns-where-it-was-opened

> Owner, in chat (2026-11-04), on the restock form: *"untuk navigasi edit bukan ke detail, tapi sesuai halaman
> sebelumnya, kalau detail ke detail, kalau list ke list"* — the rule the product form was given on 2026-10-23
> ([the-form-returns-where-it-was-opened](products_decision.md#the-form-returns-where-it-was-opened)), said on a second
> screen, so it is every form's.

```
a record's page ── Ubah ──► the form ── Simpan · Kembali · ← ──► that record's page
a list, filtered ── Ubah ──► the form ── Simpan · Kembali · ← ──► the list, its filters kept
a pasted link ─────────────► the form ── Simpan · Kembali · ← ──► the list
```

| | |
| --- | --- |
| the rule | every way out of a form — its save, its Back, the top arrow — goes to **one** place: the screen that opened it |
| how | the opening screen passes its own path and query in the navigation's state (`fromHere`); the form reads it (`cameFrom`) — [lib/cameFrom.ts](../../../frontend/src/lib/cameFrom.ts). Never the browser's history: a step back after a save lands on the form's own past, and a pasted link has none |
| reached by a link | the form's list |
| applied to | the product form; the restock form — its Ubah, from the list's row menu and from the restock's page, both carry where they were (`SellingRestockActions`) |
| pinned by | the product form's four stories in its entry; the restock form's `AnEditFromTheListSavesBackToTheList`, `AnEditFromTheListGoesBackToTheList`, `AnEditFromTheDetailSavesBackToTheDetail`, `ArrivedAddsALineOnlyWithANote` (by a link: the list) |

✅ Built 2026-12-04 (#265, the warehouse order list → the pick page): the way out carries the list's address as the list last WROTE it — a tab clicked just before is in it. react-router commits a navigation inside a React transition, so under load `useLocation` was still the address before the tab when the row's ⋯ › Pick Order was clicked, and the pick page's way back opened Perlu konfirmasi; `fromHere` now reads `addressNow` ([lib/urlState.ts](../../../frontend/src/lib/urlState.ts)), the list's own pending write, for every form opened from a filtered list. Pinned by the order list's `TheWayBackKeepsTheTabBeforeTheRouterCatchesUp` (stories/Tabs.stories.tsx: the router's commit held, Dikemas, Pick Order, the pick page's Back is Dikemas).

## every-combobox-reopens-whole

> Owner, in chat (2026-11-04): *"semua combobox kalau sudah select opsinya munculkan semua saat dibuka kembali, selalu
> bermasalah jika hanya menampilkan satu"*.

```
pick "Eko"   → the field reads Eko
open again   → Ani · Budi · Citra · Eko · …        never  → Eko   (the picked name taken as a search)
```

| | |
| --- | --- |
| the rule | [a-search-select-reopens-whole](#a-search-select-reopens-whole), for **every** combobox — a bounded one shows everything; it searches only what is typed (`searchOnlyWhatIsTyped`) |
| the sweep | fourteen comboboxes. Ten spread the helper already, and `AddressPicker` carries the rule inline. **Two did not**: `PersonFilterSelect` (every list's who-filter) filtered by the picked name, and `ProductSelect` sent the picked "SKU — name" to the server as its search — each reopened on the one picked. Both spread the helper now. `SearchSelectInput` is legacy and used nowhere, so it is left |
| an unbounded search | **`ProductSelect` opens on its catalogue's first page** with nothing typed — a catalogue cannot load whole, so "everything" is its first page — and opens on a click (`openOnClick`). One character still waits for a second; two or more search the server. The picked product stays on the list, so the field always names it |
| not comboboxes | the dialogs (product, supplier) and `CategorySelect` start their search over each time they open — already so |
| pinned by | `AReopenedPickerShowsEveryone` (PersonFilterSelect), `AReopenedPickerShowsTheList` (ProductSelect), and the four already there: RoleSelect, ShopSelect, UserSelect |

What it replaces: `ProductSelect` withholding its list until two characters were typed.

## a-conflict-with-a-business-decision-is-said-in-its-mark

> Owner, in chat (2026-11-05), after a screen choice was recorded as going against a business decision only in the
> decision file: *"kalau bertentangan kamu kasih catatan di unimplemented"*.

```
⚠ 3 bagian layar ini belum diimplementasi                         [ Lihat 3 bagiannya ]
  3. Rak barang rusak — Pilihan Ditaruh di rak belum tersimpan — … · tidak terkirim
     Bertentangan dengan keputusan bisnis: barang rusak dibuang — tidak ada rak yang menyimpannya.
```

| | |
| --- | --- |
| when | a screen part the owner asked for goes against a WRITTEN business decision. The technical decision entry still records it ("Conflict with the business docs") — and now the screen says it too |
| how | the part's entry in the page's `pending.ts` gets `conflict: true`; its words are `<ns>.pending.<id>.conflict` — which decision, **in plain words, never its slug**: the strip is read in the real app, not only in review |
| where it shows | the part's row in `NotImplementedSummary`, on a line of its own, after *Bertentangan dengan keputusan bisnis:* (`pending.conflict`); and the `NotImplemented` badge's hover |
| a part with no other gap | the mark is still the vehicle — give the part the kind that fits what is unfinished. A conflict alone, with nothing unfinished, has not come up |
| applied | restock: the broken units' rack at Terima ([a-broken-product-may-go-on-a-rack](restock_decision.md#a-broken-product-may-go-on-a-rack)); the courier's charge at Tandai Tiba, on the warehouse list and its detail ([the-cod-can-be-noted-when-the-box-arrives](restock_decision.md#the-cod-can-be-noted-when-the-box-arrives)) |
| pinned by | `AConflictIsSaidInItsRow` (`Features/Pending/PendingMarks`), `BrokenUnitsCanGoOnARack` |

What it replaces: a conflict recorded only in the technical decision entry.

🔄 *(2026-11-18)* Its example — the accept page's broken-rack mark and `BrokenUnitsCanGoOnARack` — is gone: the owner withdrew the rack ([a-restocks-broken-units-are-just-broken-for-now](../../business/inventory/context_decision.md#a-restocks-broken-units-are-just-broken-for-now)); `PendingMarks`' `AConflictIsSaidInItsRow` now carries its own example text.

## stories-are-grouped-by-the-part-of-the-screen

> Owner, in chat (2026-11-05): *"aku sekarang punya masalah pada story yang kebanyakan, misal restok selling ada banyak
> sekali, namanya juga kepanjangan"* — the rules to stay visible, so grouped rather than hidden: *"ya begini saja"*, then
> *"default dan mobile taruh di depan saja"*; then for every big page — *"setidaknya untuk yang aku ubah saja"*, every page over
> 15 stories.

```
BEFORE  RestockSelling (27 in one list)        NOW  RestockSelling
          Default                                   Default
          Mobile                                    Mobile
          Ongoing Row Menu                          ▸ Actions     Ongoing menu · Menu by status · Edit lines · Cancel · Mark lost
          The Screen Rules                          ▸ Filters     Status tabs · Arrived tab · In the URL · Nothing matches · …
          Export And The Courier Filter Are …       ▸ Notes       Open and save · Phone · edit in place · Arrived · not kept
          On A Phone The Statistics Button …        ▸ Rows        Screen rules · Columns · Copy, and a long one cut · …
          … 21 more                                 ▸ Statistics  Shut, then counted · Per tab, and payments · …
```

| | |
| --- | --- |
| which pages | a page with more than ~15 stories. A small page or a component keeps one file, and only takes the short names |
| the files | `pages/<page>/index.stories.tsx` — Default and Mobile, title `…/<Page>`; `pages/<page>/stories/<Part>.stories.tsx` — one per part, title `…/<Page>/<Part>`; `pages/<page>/stories/kit.tsx` — the meta (bar its title), the routes and the helpers they share |
| Default and Mobile first | the page's own title also holds the folders, so Storybook draws it as a folder with those two stories leading it — they load first, from `index.stories.tsx` |
| ⚠ the title is written in each file | Storybook reads `title` statically; the rest of the meta is spread from the kit |
| ⚠ so are the tags | `tags` is read statically too, and ignored inside a spread — a page hidden with `tags: ["!dev"]` (the pick queue) writes it in every one of its files, or every part shows in the sidebar |
| no Default | a page with no Default story leads with its first plain look (the warehouse's restock page: Ongoing) |
| States | plain look stories other than Default and Mobile — one per status, say — are a part of their own |
| the parts | named by what is on the screen — Actions, Filters, Notes, Rows, Statistics on the restock list; another page has its own |
| short names | `name: "Menu by status"` — a few words, the part's folder says the rest; a phone story starts *Phone ·*. The export keeps its long name, so a decision's *pinned by* and the comment above the story still read as the rule. A one-line story (`{ render: () => <AtX /> }`) keeps its automatic name, already short |
| tests | unchanged — the same play() bodies, moved; only the story ids (the URL) follow the new titles |
| applied | restock: the selling list and detail, the form, the warehouse list and detail · order create and detail · the selling order list, a selling batch and the create-batch form (2027-01-02) · the pick queue · shops and a shop · suppliers, a supplier, its report, discover and its detail · products, a product, its form, discover and its detail · the accounts, an account, the report · categories |
| pinned by | every story of those pages, passing in their folders |

What it replaces: one `index.stories.tsx` per page, every story in one list under its long name.

## a-phone-card-is-padded-less

> Owner, in chat (2026-11-05), on Terima's Mobile story: *"padding default kebesaran di mobile"*.

```
a phone, 375px                     before                       now
shell gutter                       12px                         12px
a card's padding (Chakra md)       24px                         16px   ← Chakra's own sm
room for a field                   375 − 72 = 303px             375 − 56 = 319px
from md (the desktop shell)        24px                         24px   unchanged
```

| | |
| --- | --- |
| the rule | below `md` — the phone shell (`shell.ts`) — a card pads **16px** a side, Chakra's `sm` padding; from `md` up the `md` card keeps its 24px |
| where | `theme.ts`, the card recipe's `md` size (`--card-padding`) — header, body and footer read the one variable, so every card on every screen moved at once; nothing is set per screen |
| a box inside a card | keeps its own padding (`card`, 12px) — Terima's *Yang tiba* and *Taruh ke penempatan* panels |
| `size="sm"` cards | already 16px everywhere, unchanged |
| pinned by | Terima's `Mobile` story (a line's card body pads 16px); read at 1280px, the same card pads 24px |

What it replaces: Chakra's 24px card padding on a phone.

## every-phone-title-is-20px

> Owner, in chat (2026-11-05), a screenshot of a restock's title row on a phone — *INV/2026/1…* cut beside the back
> arrow and ⋯: *"judul kebesaran di mobile"*. Then, to a detail title brought down to 22px: *"20?"* — and to the
> question whether for that title alone or every title on a phone: *"iya"*, every one.

```
a phone, 320px                   before                         now
←  INV/2026/1… ⧉       [⋯]       26px, cut after 9 characters    ←  INV/2026/10/1001 ⧉  [⋯]   20px, whole
   [Dalam Perjalanan]            gaps 12px                          [Dalam Perjalanan]       gaps 8px
   Resi JNE0123456789 ⧉                                             Resi JNE0123456789 ⧉

                     phone (below md)    from md
Heading md           22 → 20             22        the page title — Pesanan, Terima Kiriman, every list
Heading lg           26 → 20             26        a detail page's — a restock, a product, a rack, a batch
Card.Title           18                  18        still a step under every title
```

| | |
| --- | --- |
| the size | below `md` — the phone shell (`shell.ts`) — **every page title is 20px**: `Heading md` and `Heading lg` are one size there. From `md` up nothing changes, 22 and 26. Set once on the heading recipe in `theme.ts`; no screen sizes its own title |
| why one size | a detail title alone at 20 would have been the smallest title on a phone, and smaller than its own sticky bar's (`md`) — the bar showing the same words larger once the page scrolls |
| the row | the restock's and the product's title rows (`RestockTitleRow`, `ProductTitleRow`) space back, title and actions **8px** apart on a phone — the sticky bar's gap; 12px from `md` |
| a longer id | still cuts, with the copy button beside it copying the whole value — a store's invoice can be 27 characters, and no size fits that beside two buttons |
| pinned by | the restock selling detail's `Mobile` story — the title 20px, nothing in it cut |

What it replaces: the 22px page title and the 26px `lg` title on a phone.

## a-quantity-field-shows-its-minimum-until-typed

> Owner, in chat (2026-11-06), on Terima's count fields: *"input number default 0"*.

```
before   [−][    ][+]          an empty box, nothing in it
now      [−][  0 ][+]          the 0 in the quiet placeholder ink — the value is still ""
         [−][  1 ][+]          a field whose least is 1 (an order's quantity, a restock's count) shows 1
```

| | |
| --- | --- |
| the rule | an empty `QuantityInput` shows its **minimum** as its placeholder — `0`, or `1` where `min` is 1 — as every money field shows its 0 ([a-money-field-shows-0-until-typed](#a-money-field-shows-0-until-typed)). A caller's own `placeholder` still wins |
| a placeholder, not a value | the box's VALUE stays `""` until something is typed or stepped. On Terima a real 0 in *Diterima* would mean "nothing came" — every unit missing — and Terima would press on a box nobody counted; the grey 0 says what the field holds while the empty value still says nobody answered |
| where | `QuantityInput` itself (`placeholder ?? String(min)`) — every screen at once: Terima, the transfer's accept, the order form, bundles, the restock form, the stock count, the rack dialogs |
| pinned by | Terima's `Default` (*Diterima* shows 0 and holds "") |

What it replaces: an empty quantity box with nothing in it — and the row *counts keep their blank* of
[the-restock-accept-follows-the-screen-rules](restock_decision.md#the-restock-accept-follows-the-screen-rules), which held
that a number in an uncounted box would read as counted. The placeholder answers that: grey, and never the value.

## a-sticky-side-column-ends-above-the-windows-foot

> Owner, in chat (2026-11-06), on Cetak Label: *"scrollbarnya settingnya seperti di product discover, heightnya
> menyesuaikan"* — the rule first given on Product Discover
> ([the-filter-panel-ends-above-the-windows-foot](products_decision.md#the-filter-panel-ends-above-the-windows-foot)).

```
┌ Title              ↺ ┐  ← stays
│ group               ▐│
│ group               ▐│  ← scrolls; the bar on the card's right edge
│ group               ▐│
└──────────────────────┘
        gutter              ← the box's own sticky `top`, below as above
═══════ window's foot ═══
```

| | |
| --- | --- |
| the rule | a column that sticks beside a page (filters, settings) **ends a gutter above the window's foot wherever it stands** — lower at rest under the title, taller once it sticks — re-measured on scroll and resize. Its title stays; what overflows scrolls INSIDE its card, the bar on the card's right edge (`scrollList`, pulled out through the card's padding) |
| why measured | a fixed `100dvh` cap still runs past the foot while the column rests under the page's title; a sticky box taller than the window hides its last part until the page beside it is scrolled |
| one card, the whole column | the panel is the column — nothing else sticks with it. On Cetak Label a Restok card above the settings left them ~430px of a 800px window for ~900px of groups, and the owner: *"scrollbar di label settingnya tidak enak"*. Anything else goes to the other column |
| one hook | `lib/useFitToWindow` — `FilterPanel` and Cetak Label's column. Only while the column is sticky: stacked on a narrow screen it is as tall as it is. Never measured from above its sticky top, or at the page's end it grows and lengthens the page |
| applied | Product Discover's filter panel · Cetak Label's settings ([the-label-settings-scroll-inside-their-card](restock_decision.md#the-label-settings-scroll-inside-their-card)) |

What it replaces: each sticky column capping and scrolling itself its own way.

## an-interim-read-is-marked

> Owner, in chat (2026-11-06), on Cetak Label: *"restock detail harusnya ada yang dipanggil ids"*, then *"kasih
> unimplemented"*.

```
⚠ 1 bagian layar ini belum diimplementasi                              [Lihat bagiannya]
  1. Restok dibaca satu per satu — Belum ada pembacaan beberapa restok sekaligus, … · pembacaan sementara

Restok 2 [⚠ 1]                 ← the badge on what reads one by one
```

| | |
| --- | --- |
| the kind | a fifth pending kind, **`interim`** — the part works and what is on screen is true, but it is read the long way round until the read it needs exists: one call per row where one call for all should be. Its tag is *· pembacaan sementara* / *· interim read* |
| why not the four | `dropped` loses a value, `sample` shows invented figures, `derived` computes by an unsettled rule, `missing` is not on screen — none of them is "right, and slower than it will be" |
| where the badge goes | on the control or card that does the reading (Cetak Label: the Restok card's title); the strip under the title as on every screen ([a-conflict-with-a-business-decision-is-said-in-its-mark](#a-conflict-with-a-business-decision-is-said-in-its-mark) and the rest of the marks' rules hold) |
| applied | Cetak Label — `restock.labels.pending.byIds` ([the-labels-mark-their-one-by-one-read](restock_decision.md#the-labels-mark-their-one-by-one-read)) |
| also | the strip's toggle says *Lihat bagiannya* for one part — it read *Lihat 1 bagiannya* / *Show the 1 parts* |

What it replaces: no way to mark a part that works but reads one by one — it would have been marked as something it is
not, or not at all.

## a-day-without-a-time-is-shown-alone

> Owner, in chat (2026-11-09), on the batch list's *Tiba* and *Kedaluwarsa*: *"ukuran kadaluarsa dan tiba kenapa beda?
> ada alasan?"*, then *"kalau melihat keputusan sebelumnya, kira-kira seperti apa?"* — and to the answer, *"oke"*.

```
Tiba           Kedaluwarsa
1 Nov 13:05    27 Nov          ← both 12px; a moment carries its clock, a day does not
               18 hari lagi
```

| | |
| --- | --- |
| the rule | a date that is a DAY, with no clock to it — an expiry, a printed best-before — is shown as the day alone: `27 Nov`, the year only when it is not this year, Jakarta's calendar. `formatUnixDateShort` in `lib/datetime.ts`. It widens [a-table-date-is-short-and-every-time-is-wib](#a-table-date-is-short-and-every-time-is-wib), which set the short form for a moment (`29 Okt 13:05`) and said nothing of a day |
| a moment | keeps its clock — when something happened (arrived, accepted, ordered) |
| side by side | a day beside a moment in one table is the same size — the two were 12px and 14px on the batch list for no reason |
| a limit coming up | may say how long is left under the day, as the order list's ship-by deadline does — one fact read twice, so one cell ([one-context-per-column-and-never-three-lines](#one-context-per-column-and-never-three-lines)). Counted in Jakarta calendar days (`daysUntilUnix`) |
| applied | the batch list's *Kedaluwarsa* ([an-expiry-says-how-long-is-left](batches_decision.md#an-expiry-says-how-long-is-left)) |

🔄 *(2026-12-12)* The year follows the table date's 6-month line
([a-table-date-is-short-and-every-time-is-wib](#a-table-date-is-short-and-every-time-is-wib), owner A on #397): `5 Jan`
read in December, `5 Jul 2027` only past 6 months.

What it replaces: a day printed the way each screen happened to — with the browser's date, or as a moment's form.

## a-team-of-a-known-type-shows-no-badge

> Owner, in chat (2026-11-09), on the batch list's team column: *"tim jelas selling, jadi simpel gambar kecil dan nama
> saja"* — the second screen to say it, after Terima's info column: *"id restok, tim dan usernya simpel saja, gambarnya
> kecil"* ([the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid](restock_decision.md#the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid)).

```
before                     now
[TM] Toko Melati           ▪ Toko Melati        ← the smallest avatar, the name, one line
     [Selling]
```

| | |
| --- | --- |
| the rule | where the screen already says what type a team is — a batch's owner, a restock's team: always a selling team — the team is `TeamItem size="xs"`: the smallest avatar, still tinted by its type, and the name on one line. No type badge |
| why | the badge repeats what the column already means, and it made a row two lines for one fact |
| unchanged | a list where teams of several types sit together keeps `TeamItem`'s badge; a filter follows its sibling, [a-one-type-picker-shows-the-name-alone](#a-one-type-picker-shows-the-name-alone) |
| applied | Terima's info column · the batch list's *Tim* column and its phone block · a batch's page, beside the product (it was a brand-coloured name badge) |
| pinned by | BatchList `Default`, BatchDetail `Default` — the name, no *Selling* |

What it replaces: on the batch list, the full `TeamItem` (a larger avatar, the name, the *Selling* badge under it); on a
batch's page, the owner as a name badge.

## Recorded elsewhere

The owner's earlier rules for every screen were written into [CLAUDE.md](../../../CLAUDE.md) as it grew, and are
not restated here: Title Case for titles and actions; a detail view is a page, not a dialog; destructive actions
confirm; three or more row actions fold into an overflow menu; a growing set is a search select; a date is
`DatePicker` and a quantity `QuantityInput`; never a card inside a card; a screen built ahead of its backend marks
its gaps, and only Storybook can hide the marks.

---

## the-phone-menu-carries-no-count-for-now

> Owner, in chat *(2026-11-03)*: *"For now, no number at all"* — to *should the phone menu show the waiting numbers?*,
> shown the desktop sidebar's counts and a mock of the phone menu and its More button carrying them.

**The verdict.** The waiting counts — Kewajiban's payments awaiting confirmation
([the-sidebar-is-in-sections](#the-sidebar-is-in-sections)) and Found Stock's requests waiting
([found-stock-sits-after-stock-opname-with-its-count](../../business/inventory/opname_decision.md#found-stock-sits-after-stock-opname-with-its-count))
— stay on the desktop sidebar. The phone shell shows none: not on an item in the More sheet, not on the More tab. *For
now*: the owner may ask for them later, and the mock (counts on the items, their total on More) is the shape it was shown.

```mermaid
flowchart LR
  D["desktop sidebar"] --> C["Found Stock 2 - Liability 1"]
  P["phone - More sheet and tab"] --> N["no number"]
```

| | |
| --- | --- |
| desktop | unchanged — the counts on their items, a shut group carrying its children's |
| phone | no count anywhere — the More sheet's items and the More tab stay bare |
| later | the owner's call; the shown mock was counts on the items and their total on More |

---

## a-report-export-is-the-whole-view-as-a-file

> In chat *(owner, 2026-11-07)* — *"A"*, as recommended, to: what does a report's Ekspor file hold? Asked for the two reports whose export content was open — the Supplier Report ([the-report-export-is-marked](suppliers_decision.md#the-report-export-is-marked): *"whether it carries the ranking with its figures, this page or the whole ranking, is open"*) and the Financial Account Report (its Ekspor placed and marked `dropped`, content never decided).

**The verdict.** The rule of the order list ([one-export-is-the-list-as-a-file](warehouse_order_list_decision.md#one-export-is-the-list-as-a-file)) holds for **every report**: the file holds **everything the report shows as the reader has it filtered** — the whole ranking or every period, **every page**, not the page on screen — with **the screen's own columns**, exact money (the screen rounds, the file does not), Jakarta days, `.xlsx`, a progress stream ending in a download link.

| report | the file |
| --- | --- |
| Supplier Report | the whole ranking as narrowed, each row with its figures |
| Financial Account Report — *Periode* | every period at the grain on screen, quiet ones included: the nine change types, *Perubahan bersih*, *Saldo akhir* |
| Financial Account Report — *Rincian* | one sheet per breakdown (*Per Akun · Per Penyedia · Per Jenis*), every row of each |

⚠ Not built for these two.

✅ Built 2026-11-07 — both: the Supplier Report's Ekspor is `SupplierReportExport` (the whole ranking as narrowed, sheet *Peringkat*), the Financial Account Report's is `FinancialAccountReportExport` (Periode: every period at the grain, quiet ones included; Rincian: sheets *Per Akun · Per Penyedia · Per Jenis*); both pages' `pending.ts` deleted. See [supplier state](../../development_state/supplier/context.md), [financial_account state](../../development_state/financial_account/context.md).

## monitoring-keeps-what-only-reads

> Owner, in chat (2026-11-09): *"2 oke"* — to keeping, in the admin team's read-only view, the two restock actions that
> change nothing: Catatan and Cetak label. Found while merging `backup/inventory`, whose screens hid every action there.

```
monitoring a selling team                 monitoring a warehouse
row ⋯   Catatan                           row     [Cetak]                 ← kept: they only read
        (no Ubah, Batal, Tandai Hilang)           (no Tandai Tiba, Terima)
```

| | |
| --- | --- |
| the rule | while the admin team monitors a team ([the-admin-team-monitors-read-only](../../business/user/context_decision.md#the-admin-team-monitors-read-only)), an action that only READS stays on screen; every write is gone, as that decision says |
| kept | **Catatan** — the notes dialog, read: its **Ubah** is a write and is not offered (`NoteEditor` reads `useCanWrite`) · **Cetak label** — `RestockRequestLabels` is marked a read in the proto, so the server lets the monitor through |
| where | `SellingRestockActions` (Catatan with the writes filtered out), `WarehouseRestockActions` (Print only), `NoteEditor` |
| the test for a new one | the RPC behind it carries `idempotency_level = NO_SIDE_EFFECTS` — the same marker the server passes a monitor on. An action whose RPC is not marked is a write, whatever it looks like |
| pinned by | RestockSelling `Notes / Monitoring, read only` · RestockWarehouse `Actions / Monitoring, Print only` |

What it replaces: `backup/inventory`'s restock actions returning nothing at all for a monitor.

## a-product-picker-needs-no-two-letters

> Owner, in chat (2026-11-09), on Temuan's product picker opening empty: *"di semua contoh, produknya kosong?"*, then,
> told a warehouse's search refuses fewer than two letters, *"harusnya tidak perlu minimal 2 huruf"*.

```
the team's / every team's catalogue           a warehouse's (Temuan, a count's plan and its found)
opened   → the first page                      opened   → "Ketik minimal 2 huruf nama atau kode produk" ⚠
"k"      → Kopi, Kecap, …  (it was: wait)      "g"      → the same hint ⚠
"ko"     → Kopi                                "gu"     → Gula Pasir · Toko Kenanga
```

| | |
| --- | --- |
| the rule | a product picker has NO two-letter minimum: opened with nothing typed it lists its first page ([every-combobox-reopens-whole](#every-combobox-reopens-whole)), and ONE letter is a search. The catalogue's own wait for a second letter (`useProductSearch`) is gone — ProductList and ProductDiscover never asked for one |
| ⚠ a warehouse's picker | `WarehouseProductSearch` refuses fewer than two characters (`min_len: 2`, and its handler), so with fewer typed the picker does not ask: its panel says *Ketik minimal 2 huruf nama atau kode produk* with ⚠ `warehouseOpensEmpty` (`missing`, `features/products/pickerPending.ts`) — never *Produk tidak ditemukan*, which was what an empty search's refusal read as. The mark sits in the picker, where the gap shows, since the three screens using it have no pending list of their own |
| the words | *Produk tidak ditemukan* and the hint are i18n now (`products.picker.none`, `typeTwo`) — they were English in code |
| pinned by | ProductSelect `OneLetterSearches`, `Warehouse, opened empty` (the hint and its mark, one letter still short, two list) |

What it replaces: the picker's wait for a second letter, and a warehouse picker that opened on *No products found*.

✅ **Built 2026-11-16** — a warehouse's picker needs no two letters either: `WarehouseProductSearchFilter.q` lost its `min_len: 2` and the handler its check, so an empty term lists the first page of what the warehouse has held (by name) and one letter is a search (`inventory_v1/warehouse_product_search.go`; product_service's `SearchAmong` already listed the whole held set with no term). The picker asks in every scope (`useProductSearch`); the panel's *Ketik minimal 2 huruf* hint, its ⚠ `warehouseOpensEmpty` and `features/products/pickerPending.ts` are gone, with both locales' `products.picker.typeTwo` / `pending` copy. Tests `TestWarehouseProductSearch_NoTwoLetterMinimum`, `_ContractTakesAnyShortTerm`, `_NothingHeld`; story ProductSelect `Warehouse, opened on its first page`; perf: 2 statements, ≈ 29–33 ms at 10 000 held for an empty term or one letter ([audit](../../../audits/services/inventory_service/performances/WarehouseProductSearch.md#history)). The Stock screen's own search (`WarehouseStockList`) keeps its two — it is not a picker.

## a-product-option-shows-its-picture

> Owner, in chat (2026-11-09), on Temuan's product picker: *"select product ada gambarnya"*.

```
┌──────────────────────────────────────────┐
│ [🖼] SL-01-BERAS-5K                       │   ← the cover, as ProductListItem draws it, a size smaller
│      Beras Pandan Wangi 5kg · Toko Melati │
│ [📦] SL-02-GULA-1K                        │   ← no cover: the package placeholder
│      Gula Pasir 1kg · Toko Kenanga        │
└──────────────────────────────────────────┘
```

| | |
| --- | --- |
| the rule | every option of `ProductSelect` shows the product's picture on its left — the thumbnail, else the full image; the package icon when there is none — then its code and name (and, on a warehouse's, its owner and *Arsip*) as before |
| the read | a team's and every team's catalogue already carry the cover; a warehouse's search (`WarehouseProductSearch`) names a product without one, so its options' covers are ONE `ProductByIds` per search, beside the owners' names — best-effort, a failed read leaves the placeholder |
| where | every screen with the picker: Temuan, a count's product plan and its found, the order form's product filter, analytic's product filter |
| pinned by | ProductSelect `Option picture` (Beras's cover on its option) |

What it replaces: options of text alone.

## every-screen-says-product-code

> Owner, in chat (2026-11-09): *"1. oke"* — to replacing every "SKU" still on a screen after the `backup/inventory` merge
> brought [the-screen-says-product-code](products_decision.md#the-screen-says-product-code), which had changed the product
> screens' words only.

```
before                                        now
Belum diisi: SKU                              Belum diisi: kode produk
Jumlah SKU                                    Jumlah kode produk
Tambah restok — no., resi, SKU                Tambah restok — no., resi, kode produk
Pengaturan Label · SKU                        Pengaturan Label · Kode produk
Search products by name or SKU                Search products by name or product code
```

| | |
| --- | --- |
| the rule | no screen says "SKU": the product's code is **Kode produk** — *Product code* in English — on every screen, a label, a placeholder, a count. Sentence case, as [the-screen-says-product-code](products_decision.md#the-screen-says-product-code) set it |
| applied | the product form's line by Simpan (`products.form.missing.sku`, `skuTaken`), the selling restock statistics' card (`restock.selling.summary.skus`), Cetak Label's add-a-restock field and its settings row (`restock.labels.restocks.add`, `restock.labels.settings.sku`), `ProductSelect`'s default placeholder |
| not changed | the i18n KEYS, props, test ids and the wire's names still say `sku` — words only, as the product decision did; the old screens under `frontend/src/legacy*/` |
| pinned by | ProductEdit `Save` — *Not filled in: product code* |

What it replaces: the five strings and one placeholder above, which still said SKU.

---

## the-yearly-statement-opens-on-five-years

> Owner (Heri), in chat (2026-11-15): *"A"*, as recommended — to: the daily statement's grains now read their own spans
> ([periods-are-grouped-on-the-server](../../business/settlement/context_decision.md#periods-are-grouped-on-the-server):
> 366 days, 60 months, 20 years). Its Tahunan window was *this year to date* only because every read was capped at a year.
> What should picking Tahunan open on? A: this year and the 4 before it; B: this year only; C: since the team's first entry.

**The verdict.** Switching the daily statement's grain re-picks the window, so the grain has enough rows to read:

| the grain | the window it opens on |
| --- | --- |
| Harian | the screen's default, the last month ([the-quick-ranges-are-days-then-months-then-years](#the-quick-ranges-are-days-then-months-then-years)) |
| Bulanan | the last 12 months, the first of them whole — as before |
| Tahunan | **1 January four years back → today**: five calendar years, this one to date — five rows to compare |

| | |
| --- | --- |
| why it re-picks | thirty days of months is one row, and one row reads as a broken screen; the picker is beside it for any other range |
| the Jakarta year | *this year* is Jakarta's ([the-system-runs-on-jakarta-time](../architecture/context_decision.md#the-system-runs-on-jakarta-time)) |
| a hand-picked range | kept until the grain is switched; a range longer than the grain allows is named and not sent |
| the other screens | the settlement report and the account report stay on [a-metric-reads-at-most-a-year](../../business/analytic/rpc_provide_decision.md#a-metric-reads-at-most-a-year) — this is the daily statement only |

✅ Built 2026-11-15 — `pages/daily-statement/index.tsx` `defaultRangeFor`: a grain switch re-picks the window (Harian the last month, Bulanan the 1st of the month eleven back → today, Tahunan 1 January of Jakarta's year four back → today); a hand-picked range stays until the next switch, one past the grain's span is named and not sent. Pinned by stories `Pages/Statements/DailyStatementPage/Span` (on a held clock, 00:30 WIB 1 Jan 2027: twelve rows, then five, one call per service each) and `…/Grain`, and e2e `statement.spec.ts` (Tahunan opens on five years; back on Harian, the last month).

---

## no-global-store-every-read-is-a-query-hook

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-11-21): *"okay, i pick A"*, as recommended — to: which state management should the frontend use, Redux or Zustand? A: no new library — move the screens that fetch on their own onto query hooks, and give `order-create` a `useReducer`; B: add Zustand now, only for state the browser owns (never the server's data); C: Redux Toolkit.

**The verdict.** No global store — neither Redux nor Zustand. The frontend's state stays in four places:

| the state | where it lives |
| --- | --- |
| what the server holds | TanStack Query, keyed `key.<domain>(teamId, …)` ([HARD RULE 10](../../../CLAUDE.md#10-the-frontend-is-always-fresh--and-never-blanks-while-it-refreshes)) |
| who is signed in, which team | `AuthContext`, `TeamContext` |
| a list's filters | the address ([a-lists-filters-live-in-the-url](#a-lists-filters-live-in-the-url)) |
| what a screen is being typed into | the screen's own state |

And the two gaps close:
- **every read goes through a query hook** — the screens and pickers that fetch from their own `useEffect` (the rack page and its `reloadKey`, `CategorySelect`, `SupplierSelect`, `RackSelect`, the product pickers, the courier catalogue, order create, product edit, restock form, liability detail, …) move onto query hooks, so a save on another screen refreshes them and HARD RULE 10 reaches them;
- **`order-create`'s form state** (31 `useState`, effects seeding it from a draft or a preset) becomes one `useReducer`; the screen does not change.

Stated with the options he picked from: from then on a read is a query hook, and a form with many fields keeps its state in a reducer.

*(Not asked — my answer to his "is it okay when the project later has high complexity?")* A store is added only when one of these appears: state the browser owns that must live across pages (a scanning session carried from screen to screen), work queued while offline, live updates pushed into many screens, unrelated parts editing one browser-only thing. Then Zustand, for that piece only, beside TanStack — Redux Toolkit's RTK Query would compete with TanStack. Nothing existing is rewritten for it.

⛔ Not built — backlog #120–#123, after #119's baseline ([frontend-speed-is-measured-by-a-dev-tool](../../development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)).

✅ Built 2026-11-21 (#120, the rack page) — `/inventories/racks/:rackId` reads through query hooks in `features/racks/queries.ts` (`useRackDetail`, `useRackShelfPage` + `useShelfTeams`, `useRackHistory`, keyed `key.racks(teamId, …)`) and its `reloadKey` is gone: a move or a sample refreshes the header, the shelf and the history through `useInvalidateStock`'s invalidation of `racks` (a found report posts nothing, so nothing re-reads). Kept: the shelf's lines and their product names in ONE query function, the team names after with the honest `Team #<id>`; a re-read of the same rack keeps its rows under `RefreshOverlay`, another rack is a first load (`keepWithinRack`, as `keepWithinPair`); the pager and the Penempatan chip as they were. The speed audit (`san audit frontend --screen rack-detail`): requests per load 11 → 11, duplicates 0 → 0, chain 3 → 3, after one save 9 (storm) → 5 (ok, each read once) — the names behind a page of ids are a `referenceQuery` lookup keyed by the id set, the Move/Sample dialogs' whole-rack read is not re-read under its own write, and a stock write no longer re-reads the rack lookup (a stock write renames no rack).

✅ Built 2026-11-21 (#121, the pickers) — `CategorySelect` (`useCategoryOptions`, features/categories/queries.ts — the same `key.categories()` entry the category page reads), `SupplierSelect` (`useSupplierOptions`, `key.suppliers(team, { options })`), the four product pickers on `ProductPickerShell` (features/products/pickerQueries.ts: the page, the READY/ONGOING figures, the owning teams' names, the seeded ids) and the courier catalogue (`useShipmentChannelCatalogue`, `key.shipmentChannels({ catalogue })` — its module cache and preview.tsx's reset are gone) read through query hooks; no picker fetches on its own any more. The picker feeds and name lookups spread `referenceQuery`; the product pickers' stock figures and the stocked pickers' pages are stock and stay always fresh (HARD RULE 10). Kept: every picker reopens whole, the debounce, the tabs with their Ready figures, paging inside the dialog (back to page 1 on the same render a tab or a term changes — no stray read of page 4 of the new list), the "no options" and error lines, every test id. A search or a page turn keeps the rows on screen under `RefreshOverlay`, another tab or source is a first load; a category, supplier or product added elsewhere, or a courier renamed, shows in the picker without a reload; Confirm waits for the seeded ids' names through the same cache entry. The speed audit (`san audit frontend --files`, 10 screens): requests per load, duplicates, chains and after-save counts unchanged on all ten (order-create's chain 1 → 2 is its declared unstable link), the pickers' probes unchanged (restock-new: ProductPicker 3 → 3, the supplier picker 2 → 2; restock-edit: ProductPicker 5 → 5; product-edit: CategorySelect 0 → 0) — 0 to fix.

✅ Built 2026-11-21 (#122, the other pages) — every page that read from its own effect reads through a query hook: the warehouse edit page (`useTeamDetail` + `useWarehouseInfo`, features/warehouse/queries.ts — ONE `key.warehouseInfo(warehouse)` entry for its form, its closures list and the team page's Gudang section), the product form (`useProductRecord`), the profile (`useProfileDetail`, keyed by the signed-in identity), the restock form's covers (`useProductsByIds`), the shop's users (`useShopGrants`), the team page's shops (`useTeamShops`), the address picker's levels and a saved address's names (`useRegionChildren`, `useRegionResolve`, on `referenceQuery`), the order form's team default (`useTeamDetail`, still a one-shot fill — #123 owns the rest of that form) and its attached receipt's link (`useDocumentLink`, features/documents/queries.ts — reused only within the link's own life, less a minute); a download link fetched on a click, an upload, an import stream and the password change stay calls. The hand-rolled keys moved onto the helper: `team-by-ids` → `useTeamsByIds` (`key.teams`, `referenceQuery`), `user-by-ids` → `usersByIdsQuery` (`key.users`, `referenceQuery` — the rack history's entry), `warehouseReceiving` and the closures' own key → `key.warehouseInfo(warehouse, …)` (a closure write re-reads that warehouse's profile and its receiving state), the analytic report → `key.analytic(team, …)`; the dead `useRack` / `useRackStock` are gone. A FORM SEEDED FROM A READ takes it ONCE per record, from the answer given since it opened (`lib/useSeedOnce.ts`; the restock form keeps its own `seededFor`), so a re-read never overwrites what is typed — a story on each of the four forms; the warehouse edit and product forms' reads sit still while their own save runs (`enabled` over `isMutating`). Kept: every loading, not-found and error state and every test id; the shop's users list keeps its rows while a write re-reads it rather than blanking to the skeleton. The speed audit (`san audit frontend --files`, 10 screens, counts only beside a live tester run): 0 to fix — warehouse-edit requests 3 → 2, duplicates 1 → 0 (WarehouseInfoDetail), chain 2 → 1; every other count unchanged (rack-detail's and shop-detail's 3-deep chains already in the baseline, order-create's chain its declared unstable link).

✅ Built 2026-11-21 (#123, order create's reducer) — `/orders/new` keeps its form in ONE `useReducer`: `pages/order-create/formState.ts` holds the reducer (`orderFormReducer`), its state (`OrderForm`) and its actions, unit-tested in `formState.test.ts` (`npm run test:unit`). In it: the buyer and the address, the marketplace side (the shop, the storefront's ref, the sell price), the warehouse, the courier, the receipt and what its file said, the note, the lines or the bundles, the dates, what the form was seeded from, the leave guard's "nothing changed" and where Create stands (the lock, the duplicate-ref and checks dialogs, Try Again) — 27 of the page's 30 `useState` and its three seed refs; the preset's one-render-late capture is gone, and only the rail's compact switch and the delete-draft confirm, pure screen toggles, stay `useState`. The seeds are dispatched actions that take their read ONCE, the guard in the reducer: the draft (`seedDraft`, once per draft), the product a product page opened it with (`seedPreset`, once per product, its "nothing changed" taken in the same action), the team's default warehouse (`defaultWarehouse`, once per team, only into an untouched field) and the receipt file (`scanned`, once per attached file, filling only what is empty, nothing for a file already replaced); every query hook, the fieldset's `inert` and the tab-close guard are as they were. Kept: the screen, every test id and every behaviour — the form lock, the duplicate-ref and Try Again warnings, the checks, the credit and closed-shop warnings, items or bundles, the return map hold, Create's held reasons, the leave guard, the phone layout; three new stories pin the seeds (a re-read of the draft keeps what was typed, a re-read of the product keeps the line as changed, what is typed after a label stays). The speed audit (`san audit frontend --files`, order-create, counts only beside a live tester run): 0 to fix — requests 12 → 12 (shell 3 · screen 9), duplicates 0 → 0, chain 2 → 2, after the save 8 → 8, typing unchanged (buyer name 1 commit · 3826 components a key · 0 trailing, address 2 · 4213 · 0, quantity 1 · 4079 · 2). A key still re-renders the whole form: memoised cards are not this row.

## every-page-is-on-one-canvas

> Owner, in chat (2026-11-27): *"kenapa latar belakang di batch detail beda sendiri?"* — there was no reason: a
> route-chosen grey canvas from the repo's first commit (2026-08-19), named by no decision — then *"kerjakan"*.

```
before                                              now
/inventories/batches/5031   ░░ gray.100 ░░          /inventories/batches/5031   the app's own ground
/inventories/racks/41       the app's own ground    /inventories/racks/41       the app's own ground
/products/74                the app's own ground    /products/74                the app's own ground
```

| | |
| --- | --- |
| the rule | no page has a background of its own: both shells leave `<main>` unpainted, so every page sits on the app's ground, in light and in dark |
| why | the batch page was painted `gray.100` by its ROUTE alone (`usesGreyCanvas` in `layouts/shell.ts`, its comment *"Batch detail is the only one so far"*) — none followed, and since [a-batch-page-is-one-page-of-sections](batches_decision.md#a-batch-page-is-one-page-of-sections) it is the rack's and the product's shape, both white. One page a different ground read as a different app |
| gone | `usesGreyCanvas` and `GREY_CANVAS` (`layouts/shell.ts`), their use in `DesktopLayout` and `MobileLayout` |
| a page that wants a ground | asks for it here first — a new rule for every page, not a route named in the shell |
| pinned by | `Layouts/Desktop` and `Layouts/Mobile` *Every page on one canvas* — at the batch page, `<main>` paints no background |

What it replaces: the route-chosen page canvas of the shell, and the *page canvas chosen by route* that
[the-desktop-shell-has-no-top-bar](#the-desktop-shell-has-no-top-bar) kept.

## a-small-picture-opens-its-preview

> Owner, in chat (2026-11-27), on a batch's product card: *"gambar kecil kedepannya bisa preview, untuk di halaman sekarang
> adalah produk dan gambar tim"*.

```
[img] Beras Pandan Wangi 5kg          [TM] Toko Melati
  ↓ a click on the picture
┌ Beras Pandan Wangi 5kg ─────────────────────── × ┐
│                                                   │
│              (the cover, the dialog's width)      │
│                                                   │
│ SKU-BERAS-5K                                      │
└───────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the rule | **from now on**, a small picture opens big on a click — a product's cover, a team's avatar, a label — on every screen as it is next worked on |
| the dialog | `components/feedback/ImagePreview` — titled with WHAT is looked at (a product's name, a team's), the picture at the dialog's width, a caption under it (a product code); one piece of state on the page, so one dialog previews whichever picture was clicked. It lived in the order form's prototype and moved into the design system with its own story |
| the picture | a real button, named for what it opens (*Lihat gambar …*), the pointer a zoom — `ProductListItem`'s `onImageClick` and `TeamItem`'s new one |
| nothing to open | initials and the package placeholder are no button — the click would open nothing |
| applied | a batch's product card: the product's cover and the owner's avatar |
| pinned by | `Components/Feedback/ImagePreview` *Opens and shuts* · `Components/Entity/TeamItem` *Its picture opens* · BatchDetail `Product card` (the cover opens; Toko Melati's initials are no button) |

What it replaces: small pictures that could not be opened, outside the order form.

🔄 **2026-12-17** — the owner said it again, on the warehouse's restock page: a product's picture opens its preview, and every picture from now on. Applied there: each line's product cover opens in `ImagePreview`, titled with the product, its SKU under it; the package placeholder opens nothing (pinned by *Pages/Warehouse/Inventories/Restock/Detail/Products* `Product picture · opens its preview`). The rule stands as written — every small picture, from now on.

---

## an-arrival-is-set-arrived

> Owner (Heri), in `default`'s desktop chat (2026-11-27): *"in delivery accept, sign for box is ambigue, change set arrived"*.

**The verdict.** A delivery's arrival — a restock's, a warehouse transfer's, a reshipping's — is called **Set Arrived** on every screen, never *Sign for Box* / *sign for*: the row and detail button, the dialog's title (*Set Arrived — Restock #503*), the toasts, the timeline step, the *waiting for the warehouse* line, the inbound list's subtitle, the lost messages (*if it turns up, the warehouse sets it arrived*), the courier-charge lines (*noted when the box was set arrived*), the accept page's summary.

| | |
| --- | --- |
| English | *Sign for Box* → **Set Arrived**, and every *sign for* about an arrival with it (restock, `warehouseTransfer`, `restockResolution.inbound` keys) |
| ⚠ my spec — Indonesian | already *Tandai Tiba* for a restock and a reshipping; the transfer's **Terima Paket** — *Terima* is also the accept — becomes **Tandai Tiba** too, and *Diterima di pintu* / *Paket diterima* / *Diterima di gudang penerima* say *ditandai tiba* |
| unchanged | the status itself (*Arrived* / *Tiba*), the acceptance's when `mark arrived restock`, the RPC names |

⛔ Not built — backlog #146.

✅ Built 2026-11-27 (#146) — every *sign for* about an arrival says **Set Arrived** / *Tandai Tiba*: 20 English and 8 Indonesian VALUES in `frontend/src/i18n/locales/{en,id}.json` (no key, no test id renamed) — the restock's button, dialog title (*Set Arrived — Restock #503*), failure toast, timeline step and waiting line, the inbound subtitle, the lost message, the two courier-charge lines (*noted when the box was set arrived*), the accept summary (*Set arrived* / *Ditandai tiba*); the reshipping's dialog and resi line; the transfer's button and dialog (*Terima Paket* → *Tandai Tiba*), its lost messages, timeline step and both toasts (*Paket diterima* / *Diterima di gudang penerima* → *ditandai tiba*). The restock trail's stored step text for new rows is *set arrived* (`restockLogArrived`, was *signed for the box* — older rows keep theirs) and the arrival refusals say *set arrived*. Unchanged, not an arrival: the reshipping's count-in toast *Paket diterima* (an accept). Pinned by `SetArrivedNotesTheChargeWithNoNote`, `SetArrivedIsTheArrivalsName`, `TandaiTibaInIndonesian`, `SignForBoxMovesItToArrived`, `SetArrivedWithAChargeAndNoNote`.

> **The batch page's rules, for every detail page** — owner, in chat (2026-11-28): *"keputusan apa saja pada halaman detail
> batch ini yang belum disimpan? aku ingin menyimpannya untuk detail lainnya kedepannya"*. Each was first decided on a
> batch's page (its record: [batches_decision.md](batches_decision.md)); the owner's note on each is quoted. Every rule
> here applies to a screen the day it is next worked on.

## a-detail-leads-with-its-subject-card

> Owner (2026-11-28), agreeing the batch page's [the-batch-product-is-one-full-card](batches_decision.md#the-batch-product-is-one-full-card)
> and [the-owner-weighs-the-same-as-its-product](batches_decision.md#the-owner-weighs-the-same-as-its-product) for every detail page.

```
←  Batch #5031  [Restok]                                            [✎ Sesuaikan]
┌──────────────────────────────────────────────────────────────────────────────┐
│ [img]  Beras Pandan Wangi 5kg                    │ [TM]  Toko Melati         │
│        SKU-BERAS-5K ⧉                            │       Pemilik             │
└──────────────────────────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the card | what the page is ABOUT, one card the width of the page's content, under the title row — not a loose line under the title |
| a second party | the one it belongs to (an owner) at the SAME size, a thin line between the two; on a phone under it, the line above |
| its picture | opens big ([a-small-picture-opens-its-preview](#a-small-picture-opens-its-preview)) |

What it replaces: a detail page's subject as a small line under its title.

🔄 *(2026-12-01)* **✗ the warehouse's order page** — the owner put its subject's facts in Info instead (*"order id dan info
di atas taruh saja di info order"*, [info-carries-the-subject-above-tag](warehouse_order_detail_decision.md#info-carries-the-subject-above-tag)).
Every other detail page keeps the card.

## the-figure-sought-leads-and-each-says-what-it-counts

> Owner (2026-11-28), agreeing the batch page's [ready-leads-and-each-figure-says-what-it-counts](batches_decision.md#ready-leads-and-each-figure-says-what-it-counts)
> for every detail page.

```
[Siap 7]                 [Tiba 10]              [Rusak 2]
 Stok di rak, bisa untuk  Stok yang diterima di  Stok yang mengalami
 transaksi                batch ini              kerusakan
 Rp 463.169               Rp 661.670             Rp 132.334
```

| | |
| --- | --- |
| first | the figure somebody opens the page for — the lit card ([a-summary-card-is-grey-with-a-thin-border](#a-summary-card-is-grey-with-a-thin-border)) |
| the note | every card says what its number counts, in plain words, on up to two lines (`SummaryCard` `noteLines={2}`); a phone drops it ([a-phone-card-shows-no-note](#a-phone-card-shows-no-note)) |
| the small line | ONE fact — a value; a date that belongs to the record goes to its Info |

What it replaces: a strip of bare titles in the data's own order.

## a-long-section-title-is-one-word-and-a-line

> Owner (2026-11-28), on [placement-is-one-word-its-meaning-a-line](batches_decision.md#placement-is-one-word-its-meaning-a-line): *"untuk judul yang panjang"*.

```
before                              now
▤ Ditaruh Saat Diterima             ▤ Penempatan
                                      Rak tempat batch ini ditaruh saat diterima.
```

| | |
| --- | --- |
| when | a section title that runs long — a short one stays as it is |
| how | one word on the section AND in the nav; what it means is the section's `description`, a quiet line under the title |

What it replaces: a long section title, the nav's label as long.

## a-section-cards-filter-spans-the-card

> Owner (2026-11-28): *"untuk card semacam itu, tidak untuk filter halaman penuh"*.

```
┌ Riwayat ──────────────────────────────────────────────────────┐
│ [📅 7 hari terakhir          × ⌄]  [Semua kegiatan       × ⌄] │   ← the card's width, the main one wider
```

| | |
| --- | --- |
| where | a filter INSIDE a section card on a detail page — its search, its date, its kind |
| the width | the card's: one filter full width (`FilterSearch` `full`, `DateRangePicker` `full`); two share the row, the main one wider (4 : 3); on a phone one under the other |
| ✗ not | a page's own filter strip — that stays `FilterBar`, its fields their fixed slots |

What it replaces: a section's filter at its own narrow width, the card's row empty beside it.

## a-rack-is-its-code-with-its-name-under

> Owner (2026-11-28): *"jika ada namanya, lebih bagus begitu"*.

```
A-01-1          ← the code painted on the shelf, bold
Aisle A bawah   ← its name, small and quiet — only when it has one
```

| | |
| --- | --- |
| where | every list, table and ledger that names a rack; one line where it is inline (`A-01-1 · Aisle A bawah`) |
| no name | the code alone |
| search | finds a rack by its code or its name |

What it replaces: the code alone.

## last-opname-is-a-badge

> Owner (2026-11-28): *"untuk last opname"*.

| | |
| --- | --- |
| the badge | a rack's *Opname terakhir* — the day in green within two weeks, in amber past them, *Belum pernah* in grey; the full date on its hover |
| the component | `LastCountBadge` — it lives under the batch page; the day a second page uses it, it moves to `features/` |
| ✗ not | every date — only the last count, where how fresh it is IS the information |

What it replaces: the last count as a plain date, or a dash.

## a-stock-ledgers-kind-is-a-badge

> Owner (2026-11-28): *"iyaps, biar lebih kelihatan dan bisa dibedakan"*.

| | |
| --- | --- |
| the badge | every stock ledger's kind in a subtle badge of its hue (`MovementTable` `kindBadge`, `kindPalette`) — in green (Diterima, Ditransfer masuk, Dikembalikan, Dibatalkan, Ditemukan), out orange (Diambil, Ditransfer keluar, Sampel, Rusak), a move blue, a count or a price grey. The kinds #143 split out of RETURN and ADJUST (cancel, found, broken) sort by the same rule, and the Kegiatan filter offers them |
| why | seen at a glance, and told apart without reading the word |

What it replaces: the kind as its plain word, on every ledger but a batch's.

## a-stock-ledger-filters-by-one-kind

> Owner (2026-11-28): *"jika memang opsional dan bisa diclear, lebih bagus ada closeablenya"*.

```
[📅 7 hari terakhir          × ⌄]  [Semua kegiatan       × ⌄]
                                    (Diterima) (Diambil) (Dipindahkan) …
```

| | |
| --- | --- |
| the filter | a stock ledger narrows by ONE kind — as StockHistory's filter takes it — from `MovementKindSelect`: a search select whose options are the kinds' badges; empty is every kind |
| its × | an OPTIONAL filter that can be cleared carries an × that clears it ([every-filter-clears-from-its-own-x](#every-filter-clears-from-its-own-x)) — the date range's too, inside its trigger before the chevron (`DateRangePicker` `clearable`) |

What it replaces: a ledger filtered by date alone, and a date range cleared only from inside its panel.

## a-detail-info-is-label-over-value

> Owner (2026-11-28): *"iyaps"* — the batch page's [the-batch-info-reads-label-over-value](batches_decision.md#the-batch-info-reads-label-over-value), drawn from the owner's picture.

```
Dari
Restok #503          (bold)
─────────────────
Diterima oleh
Budi Santoso (budi)  (bold)
```

| | |
| --- | --- |
| a fact | the label `sm` in `fg.muted`, the value under it in bold; an absent value a dash |
| between | a thin line (`StackSeparator`) |
| the component | `InfoFact` — under the batch page; the day a second page uses it, it moves to `features/` or `components/` |

What it replaces: Info as `Fact` — a small bold label over a plain value.

🔄 **2026-12-24** — on a desktop a batch's Info and a return's are the section card's facts, a quiet label over its value
(`Fact`), no line between; `InfoFact`'s list by icons, a thin line between, is a PHONE's
([the-phones-delivery-facts-are-a-list](restock_decision.md#the-phones-delivery-facts-are-a-list)).

## info-is-the-last-section

> Owner (2026-11-28), agreeing the batch page's [info-batch-comes-last](batches_decision.md#info-batch-comes-last) for every detail page.

| | |
| --- | --- |
| the order | the record's own facts are the lowest priority — the last section on a narrow screen and last in the nav |
| a wide screen | Info may stand beside the rest; it is still the nav's last |

What it replaces: Info second, between the sections people work in.

🔄 *(2026-12-01)* **✗ the warehouse's order page** — its Info holds whose order it is (the shop, the Order ID, the seller)
as well as its record, and sits right under Barang, above Tag (*"info order di atas tag"*,
[info-carries-the-subject-above-tag](warehouse_order_detail_decision.md#info-carries-the-subject-above-tag)). Every other
detail page keeps Info last.

## time-left-is-a-badge-beside-its-day

> Owner (2026-11-28): *"iyaps"*.

```
Kedaluwarsa
17 Des  ( 20 hari lagi )
```

| | |
| --- | --- |
| the day | at the size of the facts above it |
| how long is left | a subtle badge beside it, its band a status role — `error` once past, `warning` within 30 days, `gray` beyond (`ExpiryCell` `leftAsBadge`) |
| ✗ not | a table's column — there it is the coloured words under the day ([a-day-without-a-time-is-shown-alone](#a-day-without-a-time-is-shown-alone)) |

What it replaces: the day and how long is left as one line of coloured words.

## every-page-arrives-in-order

> Owner (2026-11-28): *"iyaps, selain itu semua halaman harusnya dan setiap halaman akan ada animasi ringan seperti ini"*.

```
0ms    heading (and the nav)
50ms     figures
100ms      first section (a side column with it)
150ms        next section …     each its own `enter` — a fade and an 8px rise, 180ms
```

| | |
| --- | --- |
| every page | arrives block by block, 50ms apart — `enterStep(n)` from `lib/motion.ts` on each block, in reading order; the page root carries NO `enter` of its own (a rise inside a rise reads as 16px) |
| light | the theme's own `enter`; played on mount only — a refetch moves nothing; a device asking for less motion gets none ([motion-is-small-quick-and-shared](#motion-is-small-quick-and-shared)) |
| applied | a batch's page; every other page the day it is next worked on |

What it replaces: one `enter` on a page's root — everything rising at once.

## what-a-thing-is-is-said-on-its-list

> Owner (2026-11-28), agreeing the batch page's [what-a-batch-is-said-on-the-list-only](batches_decision.md#what-a-batch-is-said-on-the-list-only) for every record.

| | |
| --- | --- |
| where | *Apa itu X?* lives on X's LIST, where the word is met first |
| ✗ not | a record's own page — somebody there already opened one |

What it replaces: the explainer repeated on each record's page.

## a-button-says-its-dialogs-title

> Owner (2026-11-28): *"Oke"* — on the batch page's *Koreksi* made *Sesuaikan* ([the-batch-page-adjusts-its-own-batch](batches_decision.md#the-batch-page-adjusts-its-own-batch)).

| | |
| --- | --- |
| the rule | the button that opens a dialog says the word its title opens with — *Sesuaikan* → *Sesuaikan Stok*; the same action, one word, on every screen |

What it replaces: *Koreksi* opening *Sesuaikan Stok*.

## a-dialog-from-a-record-is-about-that-record

> Owner (2026-11-28): *"Jika memang bisa, sesuaikan, karena konteksnya sudah tidak untuk semua tapi untuk spesifik detail
> yang dibuka"* — with the batch page's [the-batch-page-adjusts-its-own-batch](batches_decision.md#the-batch-page-adjusts-its-own-batch) and
> [the-adjust-dialog-leads-with-what-it-adjusts](batches_decision.md#the-adjust-dialog-leads-with-what-it-adjusts).

```
from Batch #5031
┌ Sesuaikan Stok ─────────────────────────────────────────┐
│ [img] Beras Pandan Wangi 5kg                 Tersedia 7 │
│ Batch #5031 · Restok #503                     Tersisa 7 │   ← the record it was opened from, with its figures
│ Tempat yang dihitung  [ A-01-1 · B-02-1 only ⌄ ]       │   ← only its own choices
```

| | |
| --- | --- |
| takes it | a dialog opened from a record acts on THAT record — it never asks for it again |
| says it | at the top, with its figures, before anything is asked |
| narrows | where it can, its choices are the record's own (a batch's racks), never the whole warehouse's |
| where it can't | opened from a broader page (a product's), it asks as before |

What it replaces: a shared dialog that asked for the record it was opened from, and offered everything.

## a-count-change-previews-as-a-receipt

> Owner (2026-11-28): *"oke"* — the batch page's [the-adjust-preview-shows-its-working](batches_decision.md#the-adjust-preview-shows-its-working).

```
┌ Pratinjau ─────────────────────┐
│ Stok sebelumnya              5 │
│ Rusak                       −2 │
│ Selisih      [↓ Berkurang]  −2 │
│ Total                        3 │   a found: Total setelah disetujui — its approval line under the box
└────────────────────────────────┘
```

| | |
| --- | --- |
| where | at the form's RIGHT; under the form on a phone |
| the rows | before · the reason and its units · the difference with a status badge (Berkurang `error` ↓, Bertambah `success` ↑, Tetap `gray`) · the total, largest |
| always | on screen from the start, a dash until it can be worked out |

What it replaces: *5 → 3 (-2)*, shown only once the form could be sent.

## a-section-cards-pager-steps-aside-when-it-fits

> Owner (2026-11-28): *"untuk yang card seperti riwayat dan penempatan di halaman batch ini"* — answering where
> [the-batch-page-hides-a-pager-that-fits](batches_decision.md#the-batch-page-hides-a-pager-that-fits) applies.

```
a section card's list, page 1, 2 rows, smallest page size 10       a page's own list
│ A-01-1          5   (25 Nov) │                                   always its pager
│ B-02-1          2   (29 Okt) │  ← no line under the last row      (the-pager-is-always-on-screen)
└──────────────────────────────┘  ← no pager
```

| | |
| --- | --- |
| where | a list inside a section CARD of a detail page (a batch's Penempatan and Riwayat) |
| when | page 1, and the list's total no more than the smallest per-page option — `GrowingPager` told its `total` |
| the table | with no pager under it, no line under its last row (`ENDS_BARE`, `MovementTable` `endsBare`) |
| ✗ not | a page's own list — it keeps [the-pager-is-always-on-screen](#the-pager-is-always-on-screen) |

What it replaces: *‹ [1] ›* and the per-page picker under a section's list of two.

## a-phone-sticks-at-the-screens-top

> Owner, in chat (2026-11-28), with a picture of a batch's title bar stuck on a phone, the page showing through above it:
> *"sticky headernya ada jarak atas di mobile"*.

```
before                                    now
│ Rp 1.980.000      Rp 2.000.000 │  ← 12px of the page showing through
├────────────────────────────────┤        ┌────────────────────────────────┐
│ ←  Batch #1                  ✎ │        │ ←  Batch #1                  ✎ │  ← at the screen's very top
```

| | |
| --- | --- |
| why | on a phone `<main>` is the scroller (the tab bar stays put), and a sticky element sticks at its scroller's PADDING edge — the shell's 12px gutter was a gap over every sticky bar, the page scrolling through it. Storybook never showed it: there the document scrolls |
| the rule | the gutter (`p="card"`, and `pb="12"` that clears the bubble) is on a box INSIDE `<main>`; `<main>` itself carries no padding |
| every phone page | one change in `MobileLayout`, so every sticky bar, header and strip on a phone sticks at the top |
| pinned by | `Layouts/Mobile/AppShell` *What sticks, sticks at the top* (a sticky probe, `<main>` scrolled: its top is `<main>`'s — with `<main>` padded 12px it measured 12) · *The phone shell has no top bar* (`<main>` unpadded, the box inside it padded) |

What it replaces: the phone shell's gutter on `<main>`, 12px of page over every sticky bar.

## a-phone-detail-page-has-no-section-chips

> Owner, in chat (2026-11-28): *"simpan … 1. oke"* — the batch page's
> [the-phone-batch-page-has-no-section-chips](batches_decision.md#the-phone-batch-page-has-no-section-chips) for every detail
> page.

```
before — stuck while reading               now
[Penempatan] [Riwayat] [Info Batch]        ←  Batch #5031                   ✎   ← the title bar alone, at the top
←  Batch #5031                   ✎
```

| | |
| --- | --- |
| a phone | no section chips — a detail page's few sections are read by scrolling; the chips' row was half of what stuck over the page |
| what sticks | the title bar alone, once the heading has gone behind it — at the screen's top ([a-phone-sticks-at-the-screens-top](#a-phone-sticks-at-the-screens-top)) |
| a desktop | keeps its nav column |
| how | `ProductStickyStrip` without `chips` |
| applied | a batch's page; the product's, a rack's and a restock's pages the day they are next worked on |

What it replaces: on a phone, the section chips stuck over the page with the title bar under them.

🔄 **2026-12-17** — the owner said it again, on the warehouse's restock page — no section nav on a phone, from now on — which still drew its chips: that page was worked on several times after 2026-11-28 without taking this rule. Applied there now (pinned by *Pages/Warehouse/Inventories/Restock/Detail* `Mobile`). ⚠ Still drawing chips on a phone: the selling team's restock page, an order's (seller), a warehouse order's, a product's, a discovered product's, a rack's, a shop's and a liability's — each takes the rule the day it is next worked on, as this section says.

🔄 **2026-12-17, later** — confirmed for **every** detail page, each changed when it is next worked on, not in a sweep. ⚠ The warehouse's restock page has pills on a phone again, and they are not these chips: they are **tabs** that show one section and hide the rest ([the-phones-warehouse-restock-is-in-tabs](restock_decision.md#the-phones-warehouse-restock-is-in-tabs)), where a chip scrolled one long page. They scroll away with the title; only the title bar sticks.

🔄 **2026-12-24** — a batch's page (both sides) and a return's are in **tabs** on a phone now, as the warehouse's restock page
is: *Stok · Riwayat · Info*, *Produk · Kiriman · Tag · Catatan · Riwayat*
([the-phone-batch-page-is-in-tabs](batches_decision.md#the-phone-batch-page-is-in-tabs),
[a-return-page-folds-what-the-door-does-not-read](returns_decision.md#a-return-page-folds-what-the-door-does-not-read)). Still
no chips: a tab shows one section and hides the rest.

## a-detail-heading-starts-at-the-gutter

> Owner, in chat (2026-11-28): *"simpan … 2. yups"* — the batch page's *"heading yang sekarang ada jarak di atas …
> hilangkan"*.

| | |
| --- | --- |
| the rule | a detail page's heading starts at the shell's own gutter — nothing over it |
| the cause | the sticky strip is 0 tall where it holds no chips (a desktop's always), and as a child of the page's gapped stack it took a gap after it: 16px of air over the heading |
| how | the strip outside the gapped stack — a batch's page root is a plain box, the grid under the strip holding the page's own gaps |
| applied | a batch's page (phone 28 → 12px, desktop 38 → 22px); every other detail page on the strip the day it is next worked on |

What it replaces: 16px of air over every detail page's heading.

## a-section-cards-filter-opens-from-the-bottom

> Owner, in chat (2026-11-28): *"simpan … 5. yups"* — the batch page's
> [a-phone-filter-opens-from-the-bottom](batches_decision.md#a-phone-filter-opens-from-the-bottom).

```
[📅 Semua tanggal ⌄]  a tap → ┌ Tanggal   × ┐         [(Diambil)   × ⌄]  a tap → ┌ Kegiatan        × ┐
                              │ quick ranges │                                     │ [⌕ Cari kegiatan] │
                              │ calendar     │                                     │ (Diterima)        │  44px rows
                              │ [Terapkan]   │                                     │ (Diambil)       ✓ │
```

| | |
| --- | --- |
| where | a filter INSIDE a section card, on a phone — `DateRangePicker` and `MovementKindSelect` with `sheetOnPhone` |
| the date | its panel, stacked, in a drawer from the bottom; a quick range or Apply closes it |
| a pick from a few | the control is the pick (a kind's badge) with its ×; the drawer a search and the options as 44px rows, the picked one ticked, the words a step larger (14px); a tap picks and closes |
| no keyboard | the drawer opens on its close button, never the search |
| ✗ not | a list page's filters — they sit in `FilterBar`'s sheet already ([a-phone-filters-from-a-sheet](#a-phone-filters-from-a-sheet)), and a drawer would open over a drawer |
| 🔄 2026-12-24 | the date is a drawer on a list page too, over that sheet — [a-phones-date-filter-is-a-drawer](#a-phones-date-filter-is-a-drawer) |
| family | [the-phone-opens-its-panels-from-the-bottom](#the-phone-opens-its-panels-from-the-bottom) |

What it replaces: on a phone, a popover and a combobox list under a section card's filters.

## a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click

> Owner, in chat (2026-12-01), on the actions of a data table — the order list, the restock list, every list with
> row actions: *"first, lets take this concept, action can divide 2 group. 1. crucial and need easy accessible, and 2.
> not crucial"* — then *"what about if the crucial action added in right on row. and for not crucial, make it as
> context menu that user can right click on row"* — then *"for example, tags, its not crucial, place it in right click
> context menu, so there is no distrubing edit icon on row"*.

```
│ #802 Diambil │ Pak Hendra … │ … │ Cek Gudang │ 29 Nov │ Rp 178.000 │ [crucial ▸] │   ← crucial: on the row, at its right end
        right-click anywhere on the row ─▶ ┌ Paket #802     ┐
                                           │ 🏷 Ubah Tag    │                     ← not crucial: the row's context menu
                                           │ 🚚 Ubah Ongkir │
                                           └────────────────┘
```

| | |
| --- | --- |
| the rule | a row's actions are two groups. **Crucial** — needs easy access — sits on the row itself, at its **right end**. **Not crucial** sits in a **context menu** opened by right-clicking anywhere on the row |
| no edit icon in a cell | a cell carries no ✎ — a value edited from the list is an item of the row's menu, so the row reads clean (owner: *"no disturbing edit icon on row"*) |
| tags | **not crucial** (owner): *Ubah Tag* is in the menu; the custom-shipment lists' ✎ in the Tag cell (#202) goes, the popover / phone sheet it opened stays as the menu item's editor |
| ⚠ my spec — the shop | an order's shop fix (#204) is a correction, not a daily step, so **not crucial**: *Ubah Toko* in the Pesanan row's menu, the Toko cell's ✎ goes, its pick-and-confirm popover stays |
| what stays | a click on the row opens the record; the Status badge's popup is its own decision ([a-row-status-popup-offers-picked-two-ways](warehouse_order_list_decision.md#a-row-status-popup-offers-picked-two-ways)) and stays; the ticks and the bulk bar are unchanged |
| finding the menu (owner *"C"*, 2026-12-01 — against the recommended A, right-click + a kept ⋯) | **desktop: right-click only** — no ⋯ on a desktop row, the row's last column holds only its crucial actions (none: no column). **Phone: a ⋯ on each block**, opening the same menu as a bottom sheet. Mocks `D:/hermes/profiles/revamp_dev/accepts/q_row_actions/` (B is the desktop picked) |
| ⚠ my spec — the menu | opens at the pointer; its first line names the row (*Paket #802*); items carry their icons; a risky one (Batalkan) last, red, after a rule; a row with no item opens nothing (the browser's own menu shows); text selected in the row → the browser's own menu, so copying still works; Esc or a click outside closes it; the context-menu key / Shift+F10 on a focused row opens it too |
| which actions are crucial (owner *"A"*, 2026-12-01) | **at most ONE button on a row: the team's next step for that row's status.** Everything else — corrections, notes, going back, printing on another step, cancelling — is in the menu. The row click still opens the record, so *Buka …* leaves the menu; the Status badge's popup stays. Every list follows it, each shown to the owner as a mock before its build |

⛔ **Not built.** Waits on the two open points; backlog row below.

**Stale text found and fixed (2026-12-01).** Three places still said "three or more row actions collapse behind a kebab": `CLAUDE.md` *More UI rules*, `docs/faq/frontend.md` *Four more UI rules*, and this file's order-row column table ([one-context-per-column-and-never-three-lines](#one-context-per-column-and-never-three-lines), column 9 *Aksi — the kebab*). The first two now state this rule; the table carries a 🔄 note (this file is append-only). What stops it recurring: the rule lives here, `CLAUDE.md` points every new screen at this index, and the build brings ONE shared row-menu component every list uses.

**The split on the first lists** (offered with the question, owner *"A"*):

| list | the row's button (crucial) | the right-click menu |
| --- | --- | --- |
| Pesanan (selling) | *Jadikan Dikirim* · *Selesaikan Order* | Batalkan Order, Edit Resi, Ubah Toko, Retur Barang, Tandai Bermasalah, Jadikan Lost, Selesaikan Sengketa |
| the warehouse's order list (`pages/pick-queue`) | *Pindah ke Dikonfirmasi* on Perlu konfirmasi · *Cetak Resi* on Dikonfirmasi · *Pindah ke Sudah diserahkan* on Dikemas | Kembalikan ke …, Cari Paket, Cetak Resi on the other steps |
| restock, warehouse | *Tandai Tiba* on the way · *Terima* on Tiba · *Cetak* on Diterima | Koreksi Jumlah Terima, the same actions on rarer rows |
| restock, selling | — (its work ends once the restock is sent) | Ubah, Ubah Baris, Batalkan, Tandai Hilang, Catatan |
| custom shipments | — | Ubah Tag, Ubah Ongkir, Batalkan |

✅ **Built 2026-12-01 (#207, P1).** The shared row menu is `frontend/src/components/chrome/RowMenu.tsx` (story `Components/Chrome/RowMenu`), its items as data (icon, label, test id, risky, disabled, `onSelect`). **Desktop** — `RowMenu` wraps one table row in Chakra's `Menu.ContextTrigger`: a right-click opens the menu at the pointer, its first line naming the row (*Paket #802*), each item with its icon, a risky one last in red after a rule; the context-menu key or Shift+F10 on the focused row opens it under the row's start (a row with a menu takes the focus; Esc gives it back); Esc or a click outside closes it; text selected in the row — and a right-click inside a panel the row opened, such as the tag popover — gets the browser's own menu; a row with no item is handed back untouched (no menu, no focus stop). **Phone** — `RowMenuButton`: the block's ⋯, the same items as a bottom sheet. The row's click still opens the record; a right-click or an item never does (the menu and its dialogs are mounted beside the row, not inside it). **Lists on it — the custom-shipment lists:** the selling team's *Kirim Paket* (its rows, its phone blocks, its inbound reshipping rows) and the warehouse's queue; none keeps a button (no act there is the team's next step): the team's parcel offers *Ubah Tag* (anyone who may tag — #202's gate), *Ubah Ongkir*, *Batalkan* (as `sellingActions` allows); an inbound parcel *Ubah Tag*, *Ubah Resi*, *Ubah Harga*, *Tandai Hilang* (by its step); the warehouse's queue *Ubah Tag*; a monitor nothing — no menu, no ⋯. *Ubah Tag* opens #202's editor: a popover under the row's Tag cell, on a phone its sheet. The team's table lost its Aksi column (Nilai is the last). Test ids — **removed:** `custom-shipment-list-tag-edit-<id>` (the ✎); `custom-shipment-actions-<id>` on a desktop row (kept on the phone block's ⋯ and on the parcel page's phone header); an inbound row's desktop ⋯ `inbound-actions-<id>` and its row icons (now menu items, same `inbound-action-<slug>-<id>`). **Added:** `custom-shipment-row-menu-<id>` (the menu, and the phone's sheet) with `-title` and `-rule`; `custom-shipment-action-edit-tags-<id>` (Ubah Tag); `custom-shipment-list-tag-anchor-<id>`. **Kept:** `custom-shipment-action-<slug>-<id>` and `inbound-action-<slug>-<id>` on the items; `inbound-actions-<id>` is the inbound block's ⋯ on a phone. Stories `Pages/Inventory/CustomShipment/List/RowMenu` (9), `…/List/TagEdit` reworked; screenshots `D:/hermes/profiles/revamp_dev/accepts/207/`. Every other list is backlog #208.

**Every other list, mocked 2026-12-01 (#208)** — 18 lists, `D:/hermes/profiles/revamp_dev/accepts/q_row_actions/lists/README.md` (a table per list). Points the mocks raised:

| point | state |
| --- | --- |
| Order Gudang, Dikonfirmasi → *Cetak Resi* as the button | settled by the split table above (owner "A") |
| Restok Masuk, on the way → *Tandai Tiba* (Terima in the menu); Diterima → *Cetak* | settled by the split table above |
| Transfer Gudang, an incoming Dikirim row → *Tandai Tiba* | ⚠ my spec — the same step as Restok Masuk's |
| Order Gudang, Dikonfirmasi with no label file → no button; the menu keeps today's greyed *Tidak Ada File Resi* | ⚠ my spec |
| Stok Ditemukan, Menunggu → *Setujui* (Tolak, Tarik in the menu); a blocked row keeps its reason text, no button | ⚠ my spec — the warehouse's next step on a waiting report |
| Pesanan, Bermasalah → **no button**: a dispute ends three ways (Selesaikan Sengketa, Retur Barang, Jadikan Lost), all three in the menu | owner *"A"*, 2026-12-01 |
| the button column's width at 1440 (Pesanan +17px, Order Gudang +3px) → **a row button carries a SHORT label, one or two words, on every list** — the full wording stays the menu item's and the button's tooltip: Order Gudang *Konfirmasi* · *Cetak Resi* · *Serah Kurir* (the bulk bar's words), Pesanan *Kirim* · *Selesai*; measured at 1440 before the build | owner *"A"*, 2026-12-01 |
| Akun Keuangan — an account has no status steps → **the owner's earlier pick stays**: *Transfer* · *Cocokkan Saldo* on the row ([transfer-and-reconcile-sit-on-the-row](financial_accounts_decision.md#transfer-and-reconcile-sit-on-the-row)); Lainnya keeps *Transfer Keluar*, archived *Pulihkan*; only the ⋯ goes — Setor / Tarik Modal, Ubah, Operasional, Tentukan Rekening, Arsipkan open on right-click. **The rule's reading for a list with no status steps: the actions the owner named as the frequent ones stay on the row** (the one-button cap is for a row with status steps) | owner *"A"*, 2026-12-01 |

⚠ *my reading of the short-label answer:* the row's button is the short label (`RowStepButton`, a tooltip with the full name); the same action ALSO stays in the right-click menu under its full name (the answer's *"the full wording stays in the menu"*), so a menu always holds every action of a status row. Not on Akun Keuangan, whose own decision keeps a row button out of its menu (*never twice*).

🔄 *(2026-12-01, owner: "i change my mind, three dot in right is better that right click for not critical action")* **The ⋯ comes back on a desktop row.** The not-crucial actions open from a ⋯ at the row's RIGHT END (after the row's step button, if any), a dropdown anchored to the ⋯; each list keeps its ⋯'s test id. This replaces the "desktop: right-click only" part of the owner's *"C"* above; everything else stands — two groups, at most one short-labelled step button, no ✎ in a cell (tags, the shop), a phone's ⋯ as a bottom sheet, the frequent pair on Akun Keuangan. ⚠ *my reading, asked:* right-clicking the row still opens the same menu, as a shortcut (it was built by #207). Builders: #208 a/b/c steered the same hour; #207's custom-shipment lists get their ⋯ back (old ids `custom-shipment-actions-<id>`, `inbound-actions-<id>`) in #208a.

🔄 *(2026-12-01, owner "B")* **Right-click opens nothing of ours** — the browser's own menu shows; on a desktop the row's menu opens ONLY from its ⋯. So the ⚠ right-click shortcut above is not kept, and the ⚠ my-spec details that served right-click (open at the pointer, the selected-text guard, Shift+F10) are withdrawn with it. ⚠ The decision's NAME still says *open-on-right-click*: it is kept as the link target every file uses; this line is the rule.

✅ **Built 2026-12-01 (#208 a · b · c, with the owner's later answers — the ⋯ back, right-click opens nothing).** On a desktop a row is [the step button, if any] then a ⋯ in its last cell (`RowMenuDots`, a dropdown under it); a phone block's ⋯ is a bottom sheet (`RowMenuButton`). The step button is `components/chrome/RowStepButton.tsx` (the short label, the full name in its tooltip); the menu also holds that action under its full name. As built:

| list | the row's button | the ⋯ |
| --- | --- | --- |
| Order Gudang (`pages/pick-queue`) | *Konfirmasi* · *Cetak Resi* (none without a label file) · *Serah Kurir* | the move under its full name, Cari Paket, Cetak Resi, Kembalikan ke … (red, last); *Buka Daftar Ambil* gone |
| Restok Masuk | *Tandai Tiba* on the way · *Terima* at Tiba · *Cetak* once accepted | Tandai Tiba, Terima |
| Transfer Gudang (warehouse) | *Proses* · *Kirim* · *Tandai Tiba* · *Terima* | the same under full names |
| Stok Ditemukan | *Setujui* (a blocked row: none, its reason stays) | Setujui, Tarik (own report), Tolak (red) |
| Pesanan | *Kirim* on Sudah diserahkan · *Selesai* on Dikirim | Ubah Toko first (the Toko cell's ✎ gone), Edit Resi, …, Retur / Jadikan Lost / Batalkan red, last |
| Restok · Transfer (selling) · Draf Pesanan · Biaya | — | their items; *Lihat Detail* gone |
| Stok Gudang · Produk · Rak · Toko · Pemasok · Bundel · Kurir · Pengguna | — | their items; Produk's Kunci cell is text, *Ubah Kunci* is an item |
| custom shipments (#207) | — | the ⋯ back with its old ids |

🔄 *(2026-12-04)* **Order Gudang's button is its step's main action** — *Cetak Resi* on Perlu konfirmasi, *Ambil* on Dikemas,
*Serahkan* on Selesai dikemas, nothing on Sudah diserahkan; *Konfirmasi* is the ⋯'s
([the-rows-button-is-its-steps-main-action](warehouse_order_list_decision.md#the-rows-button-is-its-steps-main-action)) —
and only on a screen 1440px wide or more; below, and on a phone, the ⋯ alone
([a-rows-button-shows-only-from-1440](warehouse_order_list_decision.md#a-rows-button-shows-only-from-1440)). Said on this
list only — the others keep their button below 1440.

🔄 *(2026-12-17)* **The warehouse's restock list on a phone: no button and no ⋯ on the card** — a tap opens the restock, where its
acts are, and a hold selects it for printing
([the-phones-restock-card-is-held-to-select](restock_decision.md#the-phones-restock-card-is-held-to-select)). Its desktop row keeps
both, the button filled ([the-restock-rows-step-is-filled](restock_decision.md#the-restock-rows-step-is-filled)). Every other
list keeps the ⋯ on a phone's block.

🔄 *(2026-12-21)* **A tap picks the card and a hold opens the restock** — the two swapped ([a-phones-selectable-card-is-tapped-to-pick-and-held-to-open](#a-phones-selectable-card-is-tapped-to-pick-and-held-to-open)).

⛔ **Not built: Akun Keuangan** — `RowMenu`'s item has no hint line, so today's greyed *Arsipkan · hanya saat nol* cannot be drawn; backlog #216.

**Contradiction found and fixed (2026-12-01).** The split table above listed *Koreksi Jumlah Terima* in Restok Masuk's menu; the owner's earlier [the-received-count-prototype-is-accepted](../../business/inventory/adjustment_decision.md#the-received-count-prototype-is-accepted) says *never in list rows*. That decision stands: it stays on the restock's and the transfer's own page (the builder stopped on it). Cause: the split table was drawn from the list's actions without grepping the per-action decisions.

🔄 *(2026-12-17)* **The restock list: no button on *Diterima*, and *Koreksi Jumlah Terima* is in its ⋯ after all** — the
owner asked for both: [an-accepted-row-has-no-print-button](restock_decision.md#an-accepted-row-has-no-print-button),
[the-list-corrects-a-received-count-from-its-menu](restock_decision.md#the-list-corrects-a-received-count-from-its-menu).
The tables above still show *Cetak* on that row. The transfer list keeps the correction on the transfer's own page.

✅ **Built 2026-12-01 (#216).** `RowMenuItem` takes an optional `hint` — why a greyed item is greyed, small and muted on the label's line, after it, as the accounts list always drew it (acceptance [financial_account/account.md](../../acceptances/financial_account/account.md) #25: *"only at zero" beside it*), on the desktop dropdown and the phone sheet alike (test id `<item>-hint`; a greyed item still fires nothing), story *Components/Chrome/RowMenu* (*A greyed item — its hint after the label*, *Phone — a greyed item's hint*). **Akun Keuangan** (`pages/financial-accounts`) is on the rule through `features/financialAccount/AccountActions.tsx` — `AccountRowMenu` on a desktop row, `AccountRowDots` on a phone block: an active row keeps [*Transfer*] [*Cocokkan Saldo*], a Lainnya row [*Transfer Keluar*], an archived row [*Pulihkan*] alone (no ⋯), none of them ever also in the ⋯; the ⋯ in the row's last cell opens a dropdown under it naming the account — *Setor / Tarik Modal*, *Ubah*, *Tandai / Hapus Tanda Operasional* (a Lainnya row: *Tentukan Rekening*), then a rule and *Arsipkan*, red, greyed with *hanya saat nol* after it while the balance is not zero and live at zero; a right-click opens nothing of ours, and the dialogs are mounted beside the row. A phone block has no buttons, so its ⋯ — now a bottom sheet — keeps every action as before, *Transfer* and *Cocokkan Saldo* first. A monitor's row reads only, as before; the account's own page (`AccountActions buttons`) is unchanged. Test ids — **added:** `account-row-menu-<id>` (the menu, and the phone's sheet) with `-title` and `-rule`; `account-archive-<id>-hint`. **Kept:** `account-actions-<id>` (the ⋯, desktop and phone), every item's `account-<action>-<id>`, `account-transfer-button-<id>` / `account-reconcile-button-<id>` / `account-restore-button-<id>`. **Removed:** none. The table's floor beside the open sidebar at 1440 (a 1182 px page) is unchanged: en 929 px, id 1011 px. Stories *Pages/FinancialAccount/Accounts/RowMenu* (7); screenshots `D:/hermes/profiles/revamp_dev/accepts/216/`.

🔄 *(2026-12-02)* **Settled in chat — Pesanan's cut cells at 1440.** Owner (Heri), in `revamp_dev`'s desktop chat: *"A"*, as recommended — to: after #208 the selling team's Pesanan list no longer scrolls sideways at 1440, but its Toko name, the *oleh …* line and the margin % are cut with "…" (shops that start alike — *Melati Store*, *Melati Official*, *Melati Grosir* — can no longer be told apart); and on Restok Masuk a row's ⋯ can fall under its step button in Indonesian. Settled: **win the width back from the Tag column** — on Pesanan and Restok Masuk the Tag cell shows its **first chip and a `+N`** (the rest named on hover; system tags still first), in a fixed narrow column; a row's step button and its ⋯ stay on **one line**; nothing in Toko / *oleh …* / margin is cut at 1440 with the sidebar open. Phones unchanged (a block's tags wrap across its width); every other list unchanged. B (accept the cut, whole on hover) and C (icon-only step buttons on Pesanan) not taken. ⛔ Not built — backlog #223.

✅ **Built 2026-12-02 (#223).** On **Pesanan** (`pages/orders/SellerOrders.tsx`) and **Restok Masuk** (`pages/restock-warehouse`) a desktop row's Tag cell is now its **first chip + `+N`** on one line — system tags first, the `+N`'s hover naming the rest — capped at 6rem (`RestockTagChips narrow`, `NARROW_TAG_CELL_MAX_W`; the chip's name gives way, whole on hover); Pesanan's Tag cell pads 4px a side instead of 8. Restok Masuk's step button and ⋯ no longer wrap (Pesanan's never did); its *kurang N · rusak N* stays under the status, as before. Phones are unchanged (Pesanan's phone table keeps two chips + `+N`, Restok Masuk's blocks their line of chips), and so are the seven other `RestockTagChips` callers (defaults kept). Measured at 1440 beside the open sidebar, in Indonesian, with the 10px page scrollbar Windows Chrome draws beside a long list (a 1131px table box), on #208's rows (*Melati Store / Official / Grosir*, an order with three tags, *Selesai* and *Kirim*): Pesanan's table needs 1138 → 1058px at least and 1209 → 1129px to show every cell whole — it no longer scrolls sideways, and its 23 cut cells (9 shop names, 7 *oleh …* lines, 7 margins) are 0, with 2px to spare (12px without a scrollbar); its Tag column 184 → 104px. Restok Masuk: Tag column 184 → 117px, the table's whole width 1166 → 1094px in a 1141px box, the ⋯ on its button's line on all three rows (it was under it). Test ids: none added or removed (`order-tags-<id>`, `restock-tags-<id>` with their `-more`, and the `-cell-` ids kept). Stories: `Pages/Order/SellerOrderListPage/Tags` — *1440 beside the sidebar — Toko, oleh and margin whole* (new), *Chips on every row* and *Phone* updated; `Pages/Inventory/Restock/RestockWarehouse/Tags` — *1440 beside the sidebar — the step and its ⋯ on one line* (new), *Chips on the inbound rows* and *Filter by tags* updated; nine mutations, each red. Screenshots: `D:/hermes/profiles/revamp_dev/accepts/223/`.

🔄 *(2026-12-02)* **Settled in chat — Order Gudang too.** Owner (Heri), in `revamp_dev`'s desktop chat: *"A"*, as recommended — to: after #223, measured at 1440 in Indonesian, the warehouse's order list (Order Gudang) still cut three name cells (*Kenanga Official*, *Budi Santoso*, *Eko Prasetyo*). Settled: the **same fix** — its desktop Tag cell shows the first chip + `+N` (the rest on hover), its step button and ⋯ on one line, so the three order lists show tags alike. The phone block and the pick station unchanged. B (leave it, whole on hover) not taken. ✅ built by #231.

✅ **Built 2026-12-02 (#231).** On **Order Gudang** (`pages/pick-queue/index.tsx`), each desktop row's Tag cell now shows its **first chip + `+N`** on one line. System tags come first, and hovering the `+N` names the rest. The chips are capped at 6rem (`RestockTagChips narrow`, the same as Pesanan since #223). The Tag cell and its heading pad 4px a side instead of 8. The cell holding the step button and the ⋯ is now set never to wrap (`whiteSpace="nowrap"`, `wrap="nowrap"`). The two already shared a line at 1440; a story now pins that they still do when the window is 80px narrower. Unchanged: the phone block (a line of up to three chips), the pick station and the order page's Tag box. Measured at 1440 beside the open sidebar, in Indonesian, with the 10px page scrollbar that Windows Chrome draws (a 1131px table box): the Tag column went from 184 to 108–110px. Default rows (*Perlu konfirmasi*): the table's smallest width went from 1087 to 1007px, and the width it needs to show every cell whole went from 1160 to 1080px. Its 4 cut cells (*Kenanga Official*, *Budi Santoso*, *Eko Prasetyo* and the team line *Toko Kenanga*) are now 0, with 51px to spare. Tags scenario (*Semua*): 1096 → 1016px and 1173 → 1093px. Its 14 cut cells (16 lines: the persons, *Toko Kenanga*, *Kenanga Official*, *Melati Store* and one *… yang lalu*) are now 0, with 38px to spare. The table did not scroll sideways before and does not now. Test ids: none added or removed (`order-tags-<id>` with its `-more`, `order-tags-cell-<id>`, `pick-queue-step-<id>` and `pick-queue-actions-<id>` are kept). Stories: in `Pages/Warehouse/PickQueuePage/Tags`, *1440 beside the sidebar — names whole, the step and its ⋯ on one line* is new, and *Chips on every row* now expects one chip + `+2`. Six mutations, each red. Screenshots: `D:/hermes/profiles/revamp_dev/accepts/231/`.

🔄 *(2026-12-02, merge of hfrada's push — #238)* On the warehouse's order list the row ⋯ offers *Ambil Pesanan* again (his *Buka Daftar Ambil*, renamed in his 2 Dec push — ambil-pesanan-opens-the-pick-page) (`pick-queue-open-<id>`, opening [the one pick page](warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders)): it left the menu because a row's click opened the pick page, and since that decision a row's click opens the order's own page (`/warehouse-orders/:id/detail`), so the menu is the way to the pick page. ⚠ my reading of the two decisions together.

🔄 *(2026-12-29)* The warehouse's order list is an exception, its rows have the ⋯ alone — [a-rows-acts-are-all-in-its-menu-by-status](warehouse_order_list_decision.md#a-rows-acts-are-all-in-its-menu-by-status).

---

## a-statistic-table-is-banded-and-its-headings-bold

> Owner, in chat (2026-12-01), after *"lets discuss about statistic data table"* and *"lets discuss fundamental design
> concept"*: *"row in stat table like analytic better make it to Banded Row for readibility"* — then *"and make header
> bold and make it the color primary in active sorting"* — then, to the colour question: *"A, and banded color is use
> primary, banded is not by hover, banded all"* — then *"band is use rose"*.

```
 Shop             Order Count ↓     Order Total        ← every heading bold; the sorted one — label and arrow — in colour
 Toko Satria      30                400.000            ← a resting row
░Toko Maryam░░░░░░12░░░░░░░░░░░░░░░░12.000.000░░░░░░   ← every second row: a pale band
 Toko Baru Segu   10                1.000.000
```

*(the rows are the owner's own example in [rpc_provide.md](../../business/analytic/rpc_provide.md) §Analytic UI)*

| | |
| --- | --- |
| the rule | **every table's** body rows are **banded** — every second row on a pale ground, always, not only under the pointer — so a row's figures read across a wide table. First said of the statistic tables; widened by the owner: *"banded all"* |
| the headings | every heading **bold**; the heading the table is sorted by — its label and its arrow — **in colour**. The other sortable headings keep their quiet ⇅ |
| the sorted heading's colour (owner *"A"*, 2026-12-01) | **rose, the main tone** — as the picked tab ([a-selected-tab-is-in-the-main-tone](#a-selected-tab-is-in-the-main-tone)) and every chosen state ([a-chosen-option-is-in-the-main-tone](#a-chosen-option-is-in-the-main-tone)); the palette's indigo `primary` was option B |
| the band's colour (owner, 2026-12-01: *"banded color is use primary, banded is not by hover"*, then *"band is use rose"*) | **rose, the main tone** — at its palest; the band is its own colour, not derived from the hover. ⚠ my reading of the step: rose-50 `#fff1f2` in light, rose-950 `#4c0519` in dark (one step paler than `brand.subtle`, so a figure stays easy to read), as one semantic token in `theme.ts`. The hover keeps its grey `bg.muted` ([a-table-row-lights-up](#a-table-row-lights-up)) and paints over the band, so a banded row still lights up. No table row uses rose for a ticked or chosen state today, so the band cannot be mistaken for one. 🔄 *(2026-12-01)* ~~indigo-50 / indigo-950, the palette's `primary`~~ — the owner: rose |
| today | Chakra's heading weight (*medium*); only the sorted heading bold, its arrow in the text colour, the others ⇅ in a quiet grey; no table in the app is striped |
| which tables (owner *"banded all"*, 2026-12-01) | **every table in the app** — the statistic tables and the lists alike. ⚠ my reading: the headings follow the band — every heading bold and the sorted one rose on every table, so the app has ONE table look; set once in `theme.ts`'s table recipe and `SortableHeader`, not per page. ~~the statistic tables only~~ (my first reading) |
| ⚠ my reading — where the band is painted | on the cells (`& > td`), as the hover is, so a held (sticky) cell — the account report's edges — carries its row's band; a row that paints its own ground (a ticked row, a lit row, a warning row) keeps it over the band; looked at in light and dark on the surface the table sits on. ~~a grey `bg.subtle` band, chosen by the hover~~ (my first reading — the owner: the band is primary) |
| ⚠ my reading — the phone | a phone's block per row (Analytic, the supplier figures) is not banded — each block already stands apart; a table that still scrolls on a phone keeps its bands |
| ⚠ my reading — what is banded | the body rows only; a total row, a headline or a summary strip keeps its own look |
| ⚠ my reading — one piece | built once (`theme.ts` + `SortableHeader`), never a copy per screen; `MovementTable`'s own `striped` prop goes |

⛔ **Not built.** Backlog #213 — dispatched 2026-12-01 after the owner's answer.

🔄 2026-12-01 — the band's colour, corrected by the owner on the settlement list's prototype pictures (their band was this decision's indigo): *"banded row is rose pimary color"*. His *primary* is the main tone: the band is **rose** at its palest — rose-50 `#fff1f2` on white, rose-950 `#4c0519` on the dark ground (⚠ my reading of the steps, the same as indigo's were) — not the palette's indigo. One token, `table.band` in `theme.ts`. Said again in this chat (*"band is use rose"*): #213's builder, still running, was steered to build it rose before its screenshots; #212 P2's step on `table.band` then finds it done.

🔄 *(2026-12-01)* **The hover.** The owner: *"hover is rose too but more bold"*, then *"i change my mind, no hover"* — no row lights up under the pointer ([a-table-row-lights-up](#a-table-row-lights-up), reversed). The band row's *the hover keeps its grey `bg.muted` and paints over the band* no longer holds once backlog #215 is built.

✅ Built 2026-12-01 (#213) — one table look, set once in `frontend/src/theme.ts`'s `table` recipe and `components/chrome/SortableHeader.tsx`. **Bands:** every second `Table.Body` row on the new token `table.band` — rose-50 `#fff1f2` light, rose-950 `#4c0519` dark — always there, not a hover. The band is the ROW's ground and every cell inherits it (`background-color: inherit`), so a row that paints its own ground (`bg=` on the row, Chakra's `_selected`) keeps it; a held (sticky) cell carries its row's band because the banded row re-points `bg` at the band (Chakra puts recipe styles in `@layer recipes`, so a page's own `bg=` always beats a recipe — the band could not be painted on the cells). **Headings:** every column heading bold; the sorted heading's label and arrow in `brand.fg` (the picked tab's rose), the other sortable headings a quiet ⇅ (`fg.subtle`). Header and footer rows and a phone's block per row are not banded. `MovementTable`'s `striped` prop is gone (nothing passed it). Rows keeping their own ground over the band: a matched scan line (`success.subtle`, picking), an overdue order row (`error.subtle`, Pesanan and Order Gudang — see the ❓ below), the account report's provider-group row and a liability reversal (`bg.muted`); the balance's untracked rows show the band faded (opacity 0.65). Two total rows still sit inside `Table.Body` and band when they land on an even position (`breakdown-total-where`, `movers-total-*`) — moved into `Table.Footer` by #215. Pinned by *Components/Chrome/Table look* (`TableLook.stories.tsx`, light and dark; eight mutations, each red). Screenshots: `accepts/213/`.

❓ **Open, asked 2026-12-01** — the band against [a-deadline-is-loud-or-it-is-nothing](order_list_decision.md#a-deadline-is-loud-or-it-is-nothing) (*the row tint is the only whole-row colour on this table*): on Pesanan and Order Gudang the rose-50 band and an overdue row's red-100 tint look nearly the same in light, and both read as dark reds in dark.

✅ *Answered 2026-12-02* — the ❓ above (the band against the overdue tint): owner *"A"*, as recommended — the bands stay rose on every table; an overdue row keeps its tint and gains a strong red left line: [an-overdue-row-also-carries-a-red-left-line](order_list_decision.md#superseded-an-overdue-row-also-carries-a-red-left-line). Backlog #224.

🔄 *(2026-12-02)* **Bands on the Analytic page only, for now.** The owner: *"sorry, the dont use banded row in operational data, like order, restock and other, for now use just in page analytic"* — reverses *"banded all"*. The rose band stays only on the tables of the Analytic page (`/analytic`, `pages/analytic`); every other table — the operational lists (Pesanan, Order Gudang, Restok, Produk …) and, ⚠ my reading of *"just in page analytic"*, the other report tables too (the supplier figures, the account and settlement reports) — goes back to plain rows. The band becomes an opt-in on the table (one switch in `theme.ts`'s Table recipe, set by the Analytic page only), never a copy per page. ⚠ my readings — unchanged: every heading bold and the sorted heading rose stay on **every** table (only the band was taken back); no row lights up under the pointer on any table ([a-table-row-lights-up](#a-table-row-lights-up), reversed — the owner's *"no hover"* stands); totals stay in `Table.Footer`. ⛔ Not built — backlog #225.

✅ Built 2026-12-02 (#225) — the rose band is on the Analytic page only. It is one opt-in switch in `theme.ts`'s `table` recipe: Chakra's own `striped` variant, restyled to #213's exact rule (every second `Table.Body` row on `table.band`, the held-cell `--chakra-colors-bg` re-point and the `:where()` weakness kept) with Chakra's grey odd-row stripe nulled out. Only `pages/analytic` `ReportTable` sets it (`<Table.Root striped>`); every other table — the operational lists, the supplier figures, the account and settlement reports — has plain rows. Unchanged on every table: bold headings, the rose sorted heading, no row hover, totals in `Table.Footer`. Pinned by *Components/Chrome/Table look* (a default table plain, a `striped` one banded, its held cell too) and *Pages/Analytic/Banded table* (light and dark); the account report's Breakdown and Movers pins now check that no body row nor the total is banded. 5 mutants killed. No test id changed.

⛔ *(2026-12-02, later)* **The red left line on an overdue row is withdrawn** — owner *"A"*: with the bands on the Analytic page only, Pesanan and Order Gudang have plain rows again and the overdue tint stands out alone. Never built: [superseded-an-overdue-row-also-carries-a-red-left-line](order_list_decision.md#superseded-an-overdue-row-also-carries-a-red-left-line).

---

## a-lit-section-nav-item-is-a-left-line-only

> Owner, in chat (2026-12-01), building the shop page's nav (#214): the lit item drew a thin brand box all round as
> well as the line on its left; asked *"should the lit item become just the left line on every page that has this
> menu?"* — *"A"*, as recommended (yes, every page). Not B (keep the box).

**The verdict.** In the left section nav (`components/chrome/SectionNav.tsx` — the order, product, batch, rack,
liability, restock and shop pages), the item you are reading is marked by **a 2px brand line on its left edge**, a
muted tint and bold — never a box round the item. The other three edges stay clear.

| | |
| --- | --- |
| the lit item | the left line (`brand.solid`, 2px), `bg.muted`, bold, its icon in `brand.fg` |
| an unlit item | no line (the edge kept, transparent, so the label does not move when it lights) |
| the phone chips | unchanged — the lit chip is solid brand (`SectionNav compact`) |
| why it drew a box | Chakra's Button recipe gives every button a 1px border on all sides; the nav coloured all of it (`borderColor`) instead of the left edge alone |

**What it does NOT settle** — the colour of the line (the brand, as today), the blink a nav jump draws
([a-nav-jump-blinks-where-it-lands](#a-nav-jump-blinks-where-it-lands)).

✅ Built (2026-12-01, #221) — [SectionNav.tsx](../../../frontend/src/components/chrome/SectionNav.tsx) colours `borderStartColor` only (`borderColor` stays transparent); the story `Components/Chrome/SectionNav` › `TheLitItemIsALeftLineOnly` pins the three other edges clear.

---

## a-product-line-shows-its-picture

> Owner, in chat (2026-12-01), on the warehouse's pick page and order page at once: *"kenapa gambar produk tidak ada di sini
> dan di detail, harusnya ada"*.

**Why it was missing.** An order's lines — `OrderDetail`'s items, `OrderPickLines`' lines — carry a product's id, code
and name, never its picture. The seller's order page looked the covers up beside the order; the warehouse's pages did not.

| | |
| --- | --- |
| the rule | wherever a screen lists products of an order or a pick, each line shows its product's picture as `ProductListItem` draws it — the thumbnail, else the full image; the package placeholder when there is none |
| the read | ONE `ProductByIds` for the page's products (`useProductsByIds`), as the reader's team — never one per line; a product it does not answer for keeps the placeholder |
| a click | the picture opens big ([a-small-picture-opens-its-preview](#a-small-picture-opens-its-preview)) |
| where | the warehouse's pick page (its product cards) and order page (Barang), 2026-12-01; the seller's order page and Accept Return already did; every new screen listing an order's or a pick's products |
| pinned by | `Pages/Warehouse Order/Pick/Products` *Picture*, `Pages/Warehouse Order/Detail/Items` *Picture* (106's Beras) |

What it replaces: the warehouse's order lines as text alone.

## a-table-with-no-pager-ends-bare

> Owner, in chat: on a batch's tables (2026-11-28), *"tabel yang tidak ada paginasi, border line paling bawah tidak perlu
> ada"* ([the-batch-page-hides-a-pager-that-fits](batches_decision.md#the-batch-page-hides-a-pager-that-fits)); again on
> the warehouse order's Barang (2026-12-01): *"barang paling bawah tidak perlu border bottom"*.

```
with a pager under it                       with none
│ B-02-1               2   (29 Okt) │       │ Topi Rajut        1   Rak tidak tercatat │
├───────────────────────────────────┤       └──────────────────────────────────────────┘  ← the card's own edge, no rule
   ‹ [1] [2] ›
```

| | |
| --- | --- |
| the rule | a table with NO PAGER UNDER IT has no line under its last row. The line closes the rows off from the pager; with nothing under them it is a stray rule over the card's own edge |
| how | `ENDS_BARE` (`components/chrome/GrowingPager.tsx`) on the `Table.Root`'s `css`; `MovementTable` takes it as `endsBare` |
| which | every table that shows all its rows — a detail page's section table, an order's Barang — and a section's list whose pager stepped aside ([a-section-cards-pager-steps-aside-when-it-fits](#a-section-cards-pager-steps-aside-when-it-fits)) |
| ✗ not | a table with a pager under it — the line stays, between the rows and the pager |
| applied to | a batch's Penempatan and Riwayat (2026-11-28); the warehouse order's Barang (2026-12-01, story *Last line ends bare*). Every other screen takes it the day it is next reworked |

**What it widens:** [a-section-cards-pager-steps-aside-when-it-fits](#a-section-cards-pager-steps-aside-when-it-fits)
said it for a section's list whose pager stepped aside; said again for a table that never had one, it is every
table's.

## a-rack-is-a-pill-with-the-rack-icon

> Owner, in chat (2026-12-01): on the pick page, *"untuk rack buat pill per rack dengan icon rack di depannya"*
> ([a-product-is-fulfilled-by-scan-or-by-hand](warehouse_order_pick_decision.md#a-product-is-fulfilled-by-scan-or-by-hand));
> again on the warehouse order's Barang, *"rak buat pill icon rak seperti dipick"*.

```
(▦ A-01-1 Aisle A bawah ×1)  (▦ A-01-2 Aisle A tengah ×1)  (▦ Belum Dirakkan ×1)  (⚠ Rak tidak tercatat)
   the racks menu's icon · the code, bold · its name · ×units      ⤷ warning pills
```

| | |
| --- | --- |
| the pill | the racks menu's icon (`Grid3x3`), the code bold, the NAME beside it when it has one, ×units — rounded at both ends, side by side, wrapping |
| the unplaced pile | a pill by its name, in the warning tone — a place, not an absence |
| no recorded rack | a pill in words (*Rak tidak tercatat*), the warning tone and ⚠ — never a blank |
| how | `RackStack` (`features/picking/`) — pills only, since the order's page stopped stacking its racks |
| where | a rack listed beside a line it is taken for: the pick page's cards and AWB rows, the warehouse order's Barang. Every other screen naming a rack keeps [a-rack-is-its-code-with-its-name-under](#a-rack-is-its-code-with-its-name-under) until the owner says |
| pinned by | `Pages/Warehouse Order/Pick/Products` *A rack is a pill*, `Pages/Warehouse Order/Detail/Items` *A rack is a pill* |

**What it builds on:** [a-rack-is-its-code-with-its-name-under](#a-rack-is-its-code-with-its-name-under) — its one-line
form, *the code bold, the name beside it*, drawn as a pill with the icon. Not a contradiction: that rule allowed the line.

🔄 *(2026-12-01)* **On a phone, the code alone** — owner: *"di rack tidak pakai nama saat di mobile baik di rack dan detail"*.
The name is left off the pill there (it stays the pill's title), on the pick page and the order's Barang alike — `RackStack`
reads the phone breakpoint itself. On a phone this drops the name [a-rack-is-its-code-with-its-name-under](#a-rack-is-its-code-with-its-name-under)
would show; the later word holds for the pills. Pinned by both pages' *Mobile* stories.

🔄 *(2026-12-01)* **The two warning pills' words** — owner, asked what they meant: *"Belum Dirakkan = Diproses, Rak tidak
tercatat = Tidak ada"*. The unplaced pile reads **Diproses** (EN *Processing*), a line no take recorded a rack for reads
**Tidak ada** (EN *None*) — `picking.table.unplaced` / `noRecordedShelf`, which the custom shipment's pick card shares.
The drawings above and in [a-table-with-no-pager-ends-bare](#a-table-with-no-pager-ends-bare) show the old words.

🔄 *(2026-12-18)* **The units are a filled circle, not ×units** — owner, as understood: a transfer's racks look like the
pick list's, with the count in a circle instead of *× n*, and the orders' pick list takes that too; blue.

```
(▦ A-01-1 Aisle A bawah ④)  (▦ A-01-2 Aisle A tengah ⑥)  (▦ Diproses ①)
```

| | |
| --- | --- |
| the tone | a pill with units takes one: **blue** where they are taken from that rack — an order's and a transfer's pick, an order's Barang; **green** where they were put on it — a transfer's put-away. A pill with no units stays grey, the unplaced pile and *Tidak ada* keep the warning tone |
| how | `RackPill`'s `quantity` and `tone`; the circle is `UnitsCircle`, test id `<pill>-count` |
| where | everywhere `RackPill` draws units: both pick lists, the warehouse order's Barang, a transfer's products and lines |
| pinned by | *Features/Inventory/RackPill*: `Forms` |

---

## ubah-tag-is-in-every-tagged-lists-row-menu

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-02): *"A"*, as recommended — asked *"is fully implement ? is all tag feature implement like that ?"*, told that only the custom-shipment lists tag from the row (⋯ → *Ubah Tag* → a popup, [custom-shipment-tags-are-edited-in-the-row-too](../../business/custom_shipments/context_decision.md#custom-shipment-tags-are-edited-in-the-row-too)) while orders, restocks and products tag on the detail page only, and offered: A every list that shows tags — Pesanan, the warehouse's order list, both restock lists and the product list — each popup on that list's own tag rules, the phone's bottom sheet, screenshots first; B orders and restocks only; C keep them as they are.

**The verdict.** Every list that shows a row's tags gets **Ubah Tag** in the row's menu ([a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): tags are not crucial), opening a **popup** — a dialog as the menu's other edits open (the owner, 2026-12-02: *"edit tag use popup, not like tooltip"*), a bottom sheet on a phone — holding that domain's own Tag box, the one its detail page shows. The row's chips change in place.

| list | its tags | the box it opens |
| --- | --- | --- |
| Pesanan (the selling team's orders) | order tags | `OrderTagsBox` |
| the warehouse's order list (`pages/pick-queue`) | order tags | `OrderTagsBox` |
| the selling team's restocks | restock tags | `RestockTagsBox` |
| the warehouse's restocks | restock tags | `RestockTagsBox` |
| the selling team's products | product tags | `ProductTagsBox` |
| the warehouse's stock list (product tags on its rows) | product tags | `ProductTagsBox` — only where that box lets the warehouse write |

⚠ *My spec — the build's defaults:* each popup follows its domain's own rules exactly as its detail page does (who may tag, a monitor reads only, system tags for Root and the Administrator, app tags locked); a row whose reader may not tag shows no *Ubah Tag*; *Kelola tag* stays on the detail page; the popup's title names the row (*Tag · <order / restock / product>*), *my example — the wording is yours*; on a list filtered by tag a row that no longer carries a picked tag leaves at the re-read. The custom-shipment lists' row-tag shell is shared, not copied. The owner sees screenshots (1440 + 390) before each ships.

⛔ Not built — backlog #233 (the shared shell + the two order lists), #234 (the restock lists), #235 (the product lists).

✅ **Built 2026-12-02 (#233, P1 — the shared shell and the two order lists).** The row-tag popup is ONE shell, `frontend/src/components/chrome/RowTagsPopup.tsx` (story *Components/Chrome/RowTagsPopup*), moved out of the custom-shipment lists' `CustomShipmentRowTags`, which draw it unchanged (every test id kept; *Pages/Inventory/CustomShipment/List/TagEdit* green unmodified): on a desktop a dialog the size and place of the menu's *Ubah Ongkir* — the title, ×, *Selesai*; Esc or the backdrop closes it; the focus goes back to the row's ⋯ — on a phone a bottom sheet; a click in it never reaches the row. Its props, for #234 and #235: `open`, `onOpenChange`, `title`, `phone`, `testIds` (`popup`, `close`, `done`), `returnFocus?` (default: the ⋯ of the table row it is mounted in) and `children` (the domain's Tag box, `compact`). **Pesanan** and **the warehouse's order list** offer *Ubah Tag* in the row's ⋯ — Pesanan after *Ubah Toko*, before the moves, on every stage tab (a cancelled order too); the warehouse's list after *Cetak Resi*, on every step; desktop and phone — to whoever may tag the order: the order pages' own gate, now one function (`mayTagOrder` / `useMayTagOrder` in `features/orders/tags/tagQueries.ts`: the acting team is one of the order's two sides, every role but a monitor; from the root team the order's selling team). It opens `OrderTagsBox` `compact` (no hint line, no *Kelola tag pesanan*) in the shell (`features/orders/tags/OrderRowTags.tsx`), titled *Tag · <the row's name>* (Pesanan: the marketplace reference or `#id`, as its menu's title; the warehouse's list: `#id`). A put-on or take-off sets the order's tags into every cached list page holding it, the order's page and its pick page, then the orders re-read as before — a tag-filtered list drops the row, its popup with it. The row's chips are unchanged. Test ids — **added:** `order-editTags-<id>` (Pesanan), `pick-queue-tags-<id>` (the warehouse's list), `order-list-tag-popup-<id>`, `order-list-tag-close-<id>`, `order-list-tag-done-<id>`; **removed:** none. Stories *Pages/Order/SellerOrderListPage/TagEdit* (10), *Pages/Warehouse/PickQueuePage/TagEdit* (6), *Components/Chrome/RowTagsPopup* (2); *PickQueuePage/RowActions*' menu lists name the new item. The restock lists (#234) and the product lists (#235) are not built yet.

✅ **Built 2026-12-02 (#235, P3 — the product lists).** **The selling team's product list** (`pages/products`: the catalogue and its archive, the root team's pick of a team included) offers *Ubah Tag* in the row's ⋯ — with the menu's other edits: a live product after *Ubah Kunci*, before *Arsipkan*; an archived one after *Keluarkan dari Arsip*, before *Hapus* (the product page and the server tag either) — desktop and phone, to whoever may tag the product: the product page's own gate, now one function (`mayTagProduct` / `useMayTagProduct` in `features/products/tags/tagQueries.ts`: the product's writers — the selling Owner and Admin, Root, the Administrator — in the team that owns it, never a monitor; the team's CS reads only). It opens `ProductTagsBox` `compact` (no hint line, no *Kelola tag produk*) in the shared `RowTagsPopup` (`features/products/tags/ProductRowTags.tsx`), titled *Tag · <the product's code>* (the row menu's *Produk <code>*). A put-on or take-off sets the product's tags into every cached list page holding it, its page and the warehouses' stock lists, then the products re-read — a tag-filtered list drops the row, its popup with it. Row chips and cells unchanged; the row keeps no button. **The warehouse's stock list** (`features/inventory/WarehouseStockList`) gets **no** *Ubah Tag*: the gate is never true there — a warehouse (Owner, Admin, Staff) never owns a product nor writes one, and Root and the Administrator read it from the root team's Inventory, whose team does not own the product (they tag from *Produk*, picking the owning team); its ⋯ stays *Sesuaikan* · *Pindahkan*. Test ids — **added:** `edit-tags-<code>`, `product-list-tag-popup-<code>`, `product-list-tag-close-<code>`, `product-list-tag-done-<code>`; **removed:** none. Stories *Pages/Products/Products/TagEdit* (13), *Features/Inventory/WarehouseStockList/TagEdit* (4); *Products/Actions* and *Products/Archive* menu lists name the new item. The restock lists (#234) are not covered here.

✅ **Built 2026-12-02 (#234, P2 — the restock lists).** **The selling team's restock list** (`pages/restock-selling`) and **the warehouse's** (Restok Masuk, `pages/restock-warehouse`) offer *Ubah Tag* in the row's ⋯ — desktop and phone, in every status (a cancelled or lost restock too) — to whoever may tag the restock: the restock pages' own gate, now one function (`mayTagRestock` / `useMayTagRestock` in `features/restock/tagQueries.ts`: every role on either side but a monitor; the detail pages' Tag box reads the same one through `useRestockTags`). Where: the selling list after *Ubah* / *Ubah Baris*, before *Catatan* and the moves; the warehouse's list first, before its door moves (*Tandai Tiba*, *Terima*, *Cetak*) — the row's one step button is unchanged and stays its only button. It opens `RestockTagsBox` `compact` (no hint line, no *Kelola tag* — rename and delete stay on the restock's page) in the shared shell through `features/restock/RestockRowTags.tsx`, titled *Tag · #<id>* (the menu's *Restok #<id>*); both lists mount it once at the page (`{id, open}`) and name the row's ⋯ for the focus to go back to. A put-on or take-off sets the restock's tags into every cached page of either list and the restock's own read (both detail pages), then the restock domain re-reads as before — a tag-filtered list drops the row, its popup with it. No table cell changed. Test ids — **added:** `restock-action-tags-<id>` (both lists' menus), `restock-list-tag-popup-<id>`, `restock-list-tag-close-<id>`, `restock-list-tag-done-<id>`; **removed:** none. Stories *Pages/Inventory/Restock/RestockSelling/TagEdit* (9), *Pages/Inventory/Restock/RestockWarehouse/TagEdit* (6); the two lists' *Actions* stories' menu lists name the new item. Also steadied: the custom-shipment story *Desktop — a dialog as Ubah Ongkir's…* — after the item's select the closing row menu could take the focus back into itself as Ubah Ongkir's dialog opened, so the dialog returned it to the vanished menu (`<body>`); the parcel's row-menu acts now give a focus left on the page back to the parcel's ⋯ (`features/customShipment/SellingCustomShipmentActions.tsx`, story *Pages/Inventory/CustomShipment/List/RowMenu* › *Desktop — Ubah Ongkir gives the focus back to the ⋯, again and again*).

✅ *Settled in chat (2026-12-02)* — **the warehouse's stock list (`/inventory`) has no *Ubah Tag*.** Owner: *"A"*, as recommended — asked whether Root and the Administrator should tag a product from `/inventory` (acting from the root team as the product's owning team, as the order lists let them act for a seller): A no — they tag from *Produk* by picking the team; B yes. So the stock list's ⋯ stays *Sesuaikan* · *Pindahkan* for every role, as #235 built it.

---

## a-default-story-fills-the-canvas

> Owner, in chat (2026-12-02), on the print page: *"kenapa story print label warehouse order defaultnya 1440"*, then
> *"lepas kunci viewport"*.

```
before — Default pinned at Desktop 1440              now — no viewport of its own
┌ Storybook's canvas ────────┐                        ┌ Storybook's canvas ────────┐
│ ┌ a 1440 × 900 frame ──────┼───┐                    │ the page, as wide as the   │
│ │ the page                 │   │ ← past the canvas  │ canvas                     │
│ └──────────────────────────┼───┘                    │                            │
└────────────────────────────┘                        └────────────────────────────┘
```

| | |
| --- | --- |
| Default | **no `globals.viewport`** — the page fills the canvas Storybook gives it, as every other page's Default already did |
| the test run | a story with no viewport of its own is drawn at **1200 × 900** (Storybook's Vitest addon) — a desktop, so a Default that checks the desktop's arrangement needs no pin |
| a pin is for a story ABOUT a width | *Mobile* at a phone's ([every-page-has-a-mobile-story](#every-page-has-a-mobile-story)); a check that needs more room than 1200 (the order page's *Side column*, at 1600); a fit beside the open sidebar at 1440 |
| applied | the print page (2026-12-02) — the one `Pages/*` Default that was pinned, at 1440, for no recorded reason. Its behaviour stories, rewritten the same day for the preview ([the-print-page-previews-each-label](warehouse_order_list_decision.md#the-print-page-previews-each-label)), carry no pin either |
| pinned by | `Pages/Warehouse Order/Print Labels` *Default* — no viewport, its play() unchanged |

---

## the-courier-label-is-resi

> Owner, in chat: on the restock form (2026-11-02), *Foto label* → *Foto resi*
> ([the-label-photo-is-foto-resi](restock_decision.md#the-label-photo-is-foto-resi)); again on the print page
> (2026-12-02), *"sama label itu resi, orang tidak akan paham kata label"*.

```
the courier's printed label            a product's sticker (Cetak Label)
  Label            →  Resi               Cetak Label         stays
  Tanpa label      →  Tanpa resi         Label · Restok #12  stays
  Cetak ulang label → Cetak ulang resi   Ganti label (retur) stays
  Pindai Label     →  Pindai Resi
```

| | |
| --- | --- |
| the word | in Indonesian the courier's printed label — the file a seller attaches, the sheet the warehouse prints and sticks on a parcel — is ***resi***: the word the people here say (*cetak resi*); *label* is a word they would stop at |
| not it | a product's sticker — Cetak Label, a product code's reprint, a return's relabel — is a *label* and stays one |
| English | keeps *label* — its natural word |
| changed (id.json) | the print page (`printReceipts.*`); the print toasts (`orders.label.*`); *Cetak ulang resi* and its hints (`orders.reprintLabel.*`); the seller's Edit Resi (`orders.editReceipt.*`); the warehouse list's *Pindai Resi*, its handover and find-a-parcel hints (`warehouseOrders.*`); the return's receive (`picking.receive.*`); the order form's resi file checks (`orderForm.resi.scan.*`); the restock form and sign-off's resi hints; the transfer's ship message |
| what it leaves | the records that quote the old words — *Cetak ulang label* in [the-reprint-label-prototype-is-accepted](warehouse_order_list_decision.md#the-reprint-label-prototype-is-accepted), *Pindai Label* in [scan-label-opens-the-pick-page](warehouse_order_list_decision.md#scan-label-opens-the-pick-page) — each carries a 🔄; a screen added later says *resi* from the start |

🔄 *(2026-12-29)* So does the number on it, in Indonesian: the warehouse's order screens said AWB and say Resi, English keeps AWB — [the-warehouse-list-is-laid-out-as-the-restock-list](warehouse_order_list_decision.md#the-warehouse-list-is-laid-out-as-the-restock-list).

---

## a-dialog-opens-in-the-middle

> Owner, in chat (2026-12-02), on the print page's Konfirmasi Pesanan: *"sama orientasi modalnya di tengah, untuk semua,
> kalau tidak terlalu banyak atau tidak bisa setting defaultnya, halaman ini saja dulu"*.

```
before — Chakra's default, near the top          now — the middle
┌ screen ──────────────────────┐                 ┌ screen ──────────────────────┐
│     ┌ dialog ──────────┐     │                 │                              │
│     └──────────────────┘     │                 │     ┌ dialog ──────────┐     │
│                              │                 │     └──────────────────┘     │
│                              │                 │                              │
└──────────────────────────────┘                 └──────────────────────────────┘
```

| | |
| --- | --- |
| the rule | every Chakra `Dialog` opens centred, up and down as well as across |
| where | ONE line in `theme.ts` — the dialog recipe's `defaultVariants: { placement: "center" }` — so it reaches every dialog at once. It could be a default, so it is: the owner's fallback (this page alone) was not needed |
| not it | a `Drawer` — a phone's bottom sheet — is its own recipe and keeps its edge; a dialog that names `placement` itself keeps it (every one that did named `center`) |
| pinned by | `Components/Feedback/ConfirmDialog` *Opens in the Middle* — its middle within a few px of the screen's |

---

## an-icons-words-are-chakras-tooltip

> Owner, in chat (2026-12-02), on the print page's AWB row: *"tooltip icon pakai chakra"*.

```
before — the browser's title, after a second       now — Chakra's tooltip
  🖨                                                   🖨
   └ ▭ Reprint label (the OS's grey box)               ╭───────────────────────────────╮
                                                       │ Cetak ulang resi — Penjual …  │
                                                       ╰───────────────────────────────╯
```

| | |
| --- | --- |
| the rule | an icon whose words show on hover shows them in **Chakra's tooltip** — `IconHint` (`components/feedback/`) — never the browser's own `title` box (a second's wait, the browser's look, no style) |
| the name | the icon keeps its `aria-label` — the tooltip is for the eye, the name for a screen reader |
| applied | the print page's AWB row — the label's icon, the reprint's, the printed check (on the preview too) |
| not yet | an icon elsewhere that still says its words with `title` moves to `IconHint` when its screen is next worked on |
| pinned by | `Components/Feedback/IconHint` *Shows on Hover* — no `title`, the words in the tooltip |

## a-page-button-is-the-default-size

> Owner, in chat (2026-12-02): *"kenapa button di warehouse order list kecil semua? padahal di halaman lain normal"*; to the
> recommendation, *"yaps, halaman ini saja dulu, beberapa hal nanti akan kurombak"*.

```
before — every button xs (32px, 12px type)            now — the theme's size (36px, 14px type)
[Pindai Resi] [Pindai Serah Terima] [Terima Retur]     [ Pindai Resi ] [ Pindai Serah Terima ] [ Terima Retur ]
3 dipilih [Ubah Langkah] [Daftar Ambil] [Cetak Resi]   3 dipilih [ Ubah Langkah ] [ Daftar Ambil ] [ Cetak Resi ] …
row  … ⋯                                               row  … ⋯   ← a row's action stays xs
```

| | |
| --- | --- |
| the rule | a page's buttons — its header's actions, a bulk bar's, an empty list's *Hapus filter* — carry **no size**: the theme's default (`button: { defaultVariants: { size: "sm" } }`, 36px, 14px type) |
| `xs` | a table row's own action alone — the ⋯ — as CLAUDE.md has it: an explicit size is an override, and rare |
| why | the warehouse order list set `xs` on all ten of its buttons since it was first built (2026-11-09) — never asked for; a bar of six read as small beside every page drawn at the default |
| applied | the warehouse order list (`pages/pick-queue`) — the header's three, the bulk bar's six, the empty list's one |
| not yet | the headers of Produk, Toko, a product's page, Akun Keuangan and others still say `xs` — **this page only for now** (owner); the others when their screens are reworked |

## a-desktop-header-shows-three-actions

> Owner, in chat (2026-12-02), on the warehouse order list: *"desktop action di atas maksimal 3, jika lebih buat ellipsis
> untuk buka action lainnya, kalau lebih dari 3 yang ditampilkan adalah 2 yang penting, sisanya di ellipsis"*.

```
three or fewer — every one a button
Pesanan [Gudang Pusat]                          [Pindai Resi] [⤓ Ekspor Semua]

four or more — the two important ones, then ⋯
Pesanan [Gudang Pusat]          [Pindai Resi] [Pindai Serah Kurir] [⋯]
                                                                   ├ ⤓ Ekspor Semua
                                                                   └ ↩ Terima Retur
```

| | |
| --- | --- |
| the rule | a desktop header holds **three** actions at most. Past three, **two** stay labelled buttons and the rest are lines of one `⋯`, each its icon and its name — two buttons and the ⋯ fill the same three places; never three and a menu of one |
| which two | the two the page marks `important` — a page decision, named in that page's record; with none marked, the first two |
| order | the kept two in the page's reading order, the ⋯ last; its lines in the same order |
| the component | `HeaderActions` (`components/chrome/`) — ONE list for both shells: the desktop's buttons, and on a phone `CompactActions` (icons, past two the ⋯ — [a-phone-header-action-is-an-icon](#a-phone-header-action-is-an-icon)). An action's `important` is the desktop's, its `pinned` the phone's; a line of the ⋯ keeps its button's test id |
| a running action | `loading` — the button spins with its label (an export's progress); an icon or a line of the ⋯ is off meanwhile |
| applied | the warehouse order list — four for its writers: Pindai Resi and Pindai Serah Kurir stay, Ekspor and Terima Retur behind ⋯ ([the-two-scans-stay-on-the-desktop-header](warehouse_order_list_decision.md#the-two-scans-stay-on-the-desktop-header)); a monitor has two, both buttons |
| not yet | other headers with more than three on a desktop — a product's page has four (Pesanan Baru, Restock, Ubah, Arsipkan) — move to `HeaderActions` when their screens are next worked on, each page naming its two |
| pinned by | `Components/Chrome/HeaderActions` — *Three Are Buttons*, *Past Three Two Important Stay*, *None Marked Keeps the First Two*, *A Left Out Action Does Not Count*, *A Running Action Spins*; the list's *Header* story |

**What it narrows** (HARD RULE 11 — recorded, not only fixed): [a-phone-header-action-is-an-icon](#a-phone-header-action-is-an-icon)
says of *a desktop*: *"unchanged — the labelled buttons"*. Still true up to three; past three this section holds. That
section is append-only and keeps its words. Stale sites, each brought in line: `CompactActions`' description (*the desktop
keeps its labelled buttons*, unbounded), and the warehouse list's [export-is-a-header-action](warehouse_order_list_decision.md#export-is-a-header-action)
(*first, grey* — a line of the ⋯ now, for a writer).

```mermaid
flowchart LR
  P["a-phone-header-action-is-an-icon — a desktop unchanged, every button"] -->|narrowed by| D["a-desktop-header-shows-three-actions — three at most, past three two and a ⋯"]
  D --> C1["CompactActions description"]
  D --> C2["export-is-a-header-action — Ekspor first"]
  D --> C3["a product's page — four, not yet"]
```

## a-marketplace-and-a-courier-carry-their-logo

> Owner, in chat (2026-12-02): *"kita apa sudah punya gambar marketplace dan jasa kirim?"*, then *"coba kamu carikan yang
> pas"*; on the proposals (2026-12-03): *"jnt pakai logo tulisan jnt, yang tulisan ncs warna biru, lainnya oke dan bisa
> diterapkan"*; then, of the dev data's couriers, *"belum semua punya logo"*; then, of the AWB column, *"warna di awb
> tidak seusai, karena gambar sebelumnya memang tidak ada"* (2026-12-03).

```
a badge                                  a filter chip — the warehouse list's panel, Discover's store type
[■ Shopee]  [JNE JNE]  [J&T J&T]         (Semua) (■ Shopee) (■ Tokopedia) (JNE JNE) …
 ^ square    ^ wordmark                   ^ All carries none
```

| | |
| --- | --- |
| the rule | a marketplace and a courier carry their **logo before their name**, wherever a badge or a filter chip shows them. The logo never replaces the name: the name is what is read, and what a test finds |
| square, 16 × 16 | an app icon or a symbol — Shopee, Tokopedia, Lazada, TikTok, Blibli, Bukalapak; SiCepat, SPX Express, AnterAja, Pos Indonesia, GoSend (Gojek's symbol), Ninja Xpress, Lion Parcel, ID Express, SAP Express, Wahana |
| wide, 32 × 12 | a brand that IS a wordmark — JNE, J&T Cargo, TIKI, GrabExpress (the Grab letters), LEX; J&T and NCS by the owner's pick (J&T's red wordmark over its mascot app icon, NCS's blue letters over its app icon, cropped to the letters) |
| every seeded courier | every code the shipment service seeds has a logo — `jne`, `jnt`, `sicepat` (00001); `spx`, `grabexpress`, `jntcargo`, `idexpress`, `lex`, `anteraja`, `gosend`, `pos` (00002). The first pass mapped the owner's list and missed five of these — what the dev data showed (*"belum semua punya logo"*); the BrandLogo story now lists every seeded code, so a new seed without a logo shows as a gap there |
| a courier's badge | **gray** — the theme's subtle badge, its logo the courier's only colour. The per-courier colours (JNE blue, SiCepat orange, Pos yellow, …) were a stand-in for a picture and disagreed with it once the logo came — SiCepat's badge orange around a red logo; the five added couriers had none at all. Gone, with `courierColor` |
| a marketplace's badge | keeps its brand colour (`marketplace.<name>` in theme.ts) — those tones were drawn from the same brands, so the badge and the logo agree |
| dark mode | each logo sits on a small white plate — the dark-blue wordmarks (JNE, Pos, NCS, TIKI) vanish on a dark badge otherwise |
| no logo | Other or an unrecognised marketplace, a courier code with no file, a **deleted** courier (struck through — a logo would make it look live), an unknown id (`#id`), and the All chip: the name alone |
| the component | `BrandLogo` (`components/badges/`) — a map by marketplace and one by courier **code** (the stable key a shipment stores). Drawn by `MarketplaceBadge`, `ShipmentChannelBadge` (so `OrderCourierBadge` and `ShipmentChannelSelect` too), `ShippingBadge`, and a `FilterChips` option's `leading` |
| drawn as | a decorative background on a span, `aria-hidden` — never an `<img>`: not read aloud, and never caught by a test reaching for a row's picture (a product photo, a resi preview) |
| the files | `frontend/src/assets/brands/` — trimmed PNGs (64 px square, or 48 px tall) and clean SVGs; each one's source and licence in its `CREDITS.md`. Every logo is its owner's trademark, shown only to say which marketplace or courier a row is |
| applied | every marketplace and courier badge, and every picker drawing one (`MarketplaceSelect`, `ShopSelect`, `ShipmentChannelSelect`); the warehouse order list's Filter panel (Marketplace, Jasa kirim); Discover's store-type chips; the couriers' own list (Jasa Kirim) before each name, a deleted one without |
| not yet | a marketplace or courier written as plain text — an import dialog's sentence, a shop's tinted chip in `AccountLinks` — stays text |
| pinned by | `Components/Badges/BrandLogo` — *Every Marketplace*, *Every Courier*, *A New Courier Draws Nothing*; `MarketplaceBadge`'s *Every Marketplace*; `ShipmentChannelBadge`'s *Every Case*; the warehouse list's Filters story |

**What it narrows** (HARD RULE 11 — recorded, not only fixed): CLAUDE.md says *"lucide is the only icon source"*. A
brand's logo is not an icon — it is the brand's own picture, and lucide draws none. lucide stays the only ICON source;
CLAUDE.md now says so in one clause.

**What it reverses** (HARD RULE 11): a courier's standard colour — `the-courier-has-one-colour` (#126), a rule
recorded only in code, never in a doc: `ShippingBadge`'s `COURIER_COLORS` and every description that leaned on it.
Stale sites, each brought in line: `ShippingBadge` (the map and `courierColor` removed), `ShipmentChannelBadge`,
`ShippingSelect` and `ShipmentChannelSelect`'s descriptions, `OrderCourierBadge`'s comment, two story comments, and
CLAUDE.md's *categorical colour: a courier, a team type, …* (a courier taken out of that list).

```mermaid
flowchart LR
  F["assets/brands — the files and CREDITS.md"] --> B["BrandLogo — by marketplace, by courier code"]
  B --> M["MarketplaceBadge"]
  B --> S["ShipmentChannelBadge"]
  B --> SH["ShippingBadge"]
  B --> C["a FilterChips option's leading"]
  M --> MS["MarketplaceSelect, ShopSelect, every list"]
  S --> O["OrderCourierBadge, ShipmentChannelSelect"]
  C --> P["the warehouse list's Filter panel, Discover's store type"]
  L["CLAUDE.md — lucide is the only icon source"] -.->|narrowed: a logo is not an icon| B
  K["the-courier-has-one-colour — a hue per courier, in code only"] -.->|reversed: the badge is gray| S
```

## a-filter-panels-buttons-sit-on-the-right

> Owner, in chat (2026-12-03), on the warehouse order list's Filter panel: *"filter panel resetnya di kanan, kirinya
> terapkan"*; once Terapkan had gone to the left edge, *"panel filter terapkan dan reset di kanan"*; and once both were
> on the right, Terapkan first, *"terapkan di kanannya reset"*.

```
before                                    now
│ Reset                  [Terapkan] │     │                 Reset [Terapkan] │
```

| | |
| --- | --- |
| the rule | a filter panel's foot has **both buttons on the right** — **Reset**, a gray ghost, then **Terapkan at the end**, the brand fill — and nothing on the left |
| the tries | three messages the same day: the first was read as Terapkan at the left edge and Reset at the right; the second put both on the right, Terapkan first; the third put Terapkan to Reset's right. The name records what held through all three: both on the right |
| the component | `FilterMore`'s foot (`components/chrome/FilterBar.tsx`), so every panel that applies on Terapkan has it |
| applied | the warehouse order list's Filter panel — the only one so far |
| pinned by | `Components/Chrome/FilterBar` — *Lesser Filters Fold Behind One Button*; the warehouse list's *Desktop — the active filters are a line of chips* |

## active-filters-are-a-line-of-chips-under-the-strip

> Owner, in chat (2026-12-03), on the warehouse order list: *"ada petunjuk filter apa saja yang aktif, ditaruh mana?
> desain reset all sekarang pun kurang, cuma muncul kalau ada filter dan teks merah saja"*; on the first line: *"filter
> aktif terlalu besar, filternya cuma yang masuk ke panel filter saja, reset semua jangan di filter aktif"*; on the
> smaller chips: *"terlalu mepet"*; then *"reset semua jadi reset saja tapi muncul dari awal dan disable kalau tidak ada
> filter apapun"*.

```
before — the panel's filters say a NUMBER, and the reset is a red word
[⌕ Cari …] [📅 7 hari terakhir ⌄] [Semua tim ⌄] [⚙ Filter 3]  Hapus filter

now — Reset always in the strip, and a small line under it names what the panel holds
[⌕ Cari …] [📅 7 hari terakhir ⌄] [Semua tim ⌄] [⚙ Filter 3] [↺ Reset]

nothing narrowing — Reset is there, off, and there is no line
[⌕ Cari …] [📅 Semua tanggal ⌄] [Semua tim ⌄] [⚙ Filter] [↺ Reset]   (disabled)
Filter aktif  (■ Marketplace: Shopee ×) (JNE Jasa kirim: JNE ×) (Cetak ulang: Perlu cetak ulang ×)
```

| | |
| --- | --- |
| where | a line **under the filter strip**, the strip's last row at the full width — the place the eye goes from the controls to the list. Not inside the panel (closed most of the time) and not on the Filter button (a number says how many, never which) |
| what it names | **only the Filter panel's filters**, in the panel's order — marketplace and courier with their logo ([a-marketplace-and-a-courier-carry-their-logo](#a-marketplace-and-a-courier-carry-their-logo)), **each tag a chip of its own**, Cetak ulang. Not the search, the date or the team: their own controls in the strip already show what they hold |
| a chip | **small but not tight** — Chakra's `md` tag, 24px tall, 12px text; 10px inside its round start, 6px between the logo, the words and the ×, 8px between chips. *group: value* — the group muted, the value in the main tone; pale rose with a rose border, as a picked chip in the panel ([a-chosen-option-is-in-the-main-tone](#a-chosen-option-is-in-the-main-tone)); its **×** sets that one filter back to all **at once**, as a select's own × does ([every-filter-clears-from-its-own-x](#every-filter-clears-from-its-own-x)) |
| the label | *Filter aktif* before the chips, in 12px muted text |
| Reset | named **Reset**, not Reset Semua. **In the strip, right after the Filter button** — never in the line. An **outlined red button with its icon** (↺), never a bare red word; every filter back to all at once, the search, the date and the team too. **There from the start**: disabled while nothing narrows the list, on once anything does — a search alone included, with no line under it then — so the strip never shifts when the first filter is set. It keeps the test id the strip's Clear had (`<bar>-clear`) |
| when | the line is there only while the panel narrows something — an empty "Filter aktif" line would take a row from the list all day. It fades in when it comes |
| a phone | the same line under the search and the Filter button, one row that scrolls sideways (a phone's height is the list's); Reset stays at the sheet's foot, the same outlined red button, there and disabled as on a desktop |
| the component | `FilterBar`'s `applied` — the panel's filters as `{ id, group, label, leading?, onRemove }`; given (even empty), the strip's red Clear becomes Reset. Test ids: `<bar>-applied`, a chip `<bar>-applied-<id>`, its × `<bar>-applied-<id>-remove` |
| applied | the warehouse order list |
| not yet | every other list keeps the red *Hapus filter* ([clear-filters-is-red-and-bold](#clear-filters-is-red-and-bold)) until its screen is next worked on — it passes `applied` and the line comes with it |
| pinned by | `Components/Chrome/FilterBar` — *The Active Filters Are A Line*; the warehouse list's *Desktop — the active filters are a line of chips* |

**What it narrows** (HARD RULE 11 — recorded, not only fixed): [clear-filters-is-red-and-bold](#clear-filters-is-red-and-bold)
says the Clear is *"`colorPalette="error"`, bold, still a ghost button"* on every list. On a list with the line it is
Reset — still red and in the same place in the strip, now outlined and with its icon; the red ghost word stays on
the lists not yet reworked. [every-filter-clears-from-its-own-x](#every-filter-clears-from-its-own-x)'s *"Hapus Filter
stays"* holds — as Reset on such a list. [a-filter-answers-as-it-changes](#a-filter-answers-as-it-changes) has *Hapus Filter*
fade in as it appears; Reset does not appear — it is there from the start and only turns on. The three sections are
append-only and keep their words; their index rows carry a 🔄. Stale sites, each brought in line: `FilterBar`'s
description and its rule-3 comment (*"CLEAR EXISTS ONLY WHILE FILTERING"* — kept for the lists without the line),
CLAUDE.md's `chrome/` row.

```mermaid
flowchart LR
  R["clear-filters-is-red-and-bold — a red ghost word, every list"] -->|narrowed by| A["active-filters-are-a-line-of-chips-under-the-strip — Reset, outlined, always there, off until a filter"]
  F["a-filter-answers-as-it-changes — Hapus Filter fades in"] -->|narrowed: Reset never appears, it turns on| A
  X["every-filter-clears-from-its-own-x — Hapus Filter stays"] -->|held, renamed| A
  A --> W["the warehouse order list — applied"]
  A --> N["every other list — not yet"]
```

## the-warehouse-menu-parts-things-from-work

> Owner, in chat (2026-12-04), on where a warehouse's returns belong: *"inventaris, barang masuk, barang keluar / transfer
> jadi dibagis 2, transfer stok dan terima transfer"*, *"bahasa inggrisnya inbound, outbound"* — built as three groups
> inside Operasional, then withdrawn: *"nda jadi, kembalikan"*. Then: *"nama groupnya kan operasional, kayanya lebih tepat
> inventaris baru ada produk, batch, rak, stok keluar kaya order, transfer, dst, dan masuk kaya restok, return, found,
> dst, coba kasih gambaran"*; *"atau kata operasional itu yang merujuk pada kegiatan, bukan produk, rak dan batch"*; on the
> drawing: *"yaps, gudang saja dulu, tapi restok juga diluar kaya pesanan, transfer yang masuk masuk barang masuk, namanya
> Kiriman Transfer atau semacam itu"*.

```
before — one Inventaris group of eight, inside Operasional
OPERASIONAL
  Produk
  Pesanan
  Inventaris ▸  Restok · Transfer Stok · Kirim Paket · Retur · Rak · Batch · Stok Opname · Stok Ditemukan

now — the things, then the work
INVENTARIS
  Produk
  Rak
  Batch
OPERASIONAL
  Pesanan
  Restok
  Barang Masuk  ▸  Retur · Kiriman Transfer · Stok Ditemukan
  Barang Keluar ▸  Transfer Stok · Kirim Paket
  Stok Opname
```

| | |
| --- | --- |
| the rule | *Operasional* is what is DONE — an activity. The things it acts on, what is in the building, are **Inventaris**: a section of their own, before it |
| Inventaris | Produk, Rak, Batch — lines, no group |
| Operasional | **Pesanan** and **Restok** are lines of their own — the crew's day, opened again and again; in a group, coming back from another group would be two clicks, one group being open at a time. **Barang Masuk ▸** and **Barang Keluar ▸** are groups. **Stok Opname** is a line — a count corrects the stock both ways, so it is neither in nor out |
| Barang Masuk | Retur · Kiriman Transfer · Stok Ditemukan — Stok Ditemukan for whoever may see it (`canReportFound`), its count on the group's line while the group is shut |
| Barang Keluar | Transfer Stok · Kirim Paket — what leaves that is not an order |
| English | Inventory · Operations · Inbound · Outbound · Stock Transfer · Incoming Transfer |
| who | a **warehouse** team only (*"gudang saja dulu"*). A selling team keeps its menu — Produk ▸, Inventaris ▸ Restok · Transfer · Kirim Paket, Pemasok ▸, Toko, Pesanan ▸ |
| the phone | the More sheet still draws no section headings ([the-sidebar-is-in-sections](#the-sidebar-is-in-sections)); Barang Masuk and Barang Keluar are its open sections, and its search names a line's section — *Batch · Inventaris*. The bottom bar keeps Beranda · Pesanan · Restok |
| routes | unchanged — only the menu moved, except Kiriman Transfer's ([a-warehouses-incoming-transfers-are-their-own-line](#a-warehouses-incoming-transfers-are-their-own-line)) |
| where | `menuSectionsFor` in `nav.ts` — `nav.sectionInventory`, `warehouseInbound`, `WAREHOUSE_OUTBOUND` |
| pinned by | `Layouts/Desktop/Sidebar/Menu` — *Warehouse menu*, *Warehouse: things, then work*; `…/Sidebar/Counts` — *Found stock waiting*; `Layouts/Mobile/MenuSheet`; `nav.test.ts` — *a warehouse's menu* |

**What it narrows** (HARD RULE 11 — recorded, not only fixed):
[the-sidebar-is-in-sections](#the-sidebar-is-in-sections) says *"Operasional, Keuangan, Tim"* and, for a warehouse,
*"Inventaris moves up into Operasional, beside Pesanan"* — a warehouse now has an Inventaris SECTION before
Operasional and no Inventaris group. The section is append-only and keeps its words; its index row carries a 🔄.

Two **business** decisions name the old group. They are the owner's, not this chat's to edit, so they stay as written
and the conflict is recorded here:

| decision | says | for a warehouse now |
| --- | --- | --- |
| [custom-shipments-sit-in-inventories-after-transfer](../../business/custom_shipments/context_decision.md#custom-shipments-sit-in-inventories-after-transfer) | *"in Inventories, right after Transfer, on both sides"* | in **Barang Keluar**, still right after Transfer Stok; the selling side unchanged |
| [found-stock-sits-after-stock-opname-with-its-count](../../business/inventory/opname_decision.md#found-stock-sits-after-stock-opname-with-its-count) | *"Inventories ▸ Found Stock, right after Stock Opname"* | the last of **Barang Masuk**, after Kiriman Transfer; Stok Opname is a line of Operasional. Its count and who sees it unchanged |

Stale sites, each brought in line: `nav.ts`'s comments, the Sidebar stories (*Warehouse Team*'s comment, Menu — *Inventories
in operations* replaced by *Warehouse: things, then work* — and Counts), the MenuSheet stories, `nav.test.ts`.

```mermaid
flowchart LR
  S["the-sidebar-is-in-sections — Inventaris inside Operasional"] -->|narrowed| W["the-warehouse-menu-parts-things-from-work"]
  C["custom-shipments-sit-in-inventories-after-transfer — business"] -->|"warehouse: Barang Keluar, after Transfer Stok"| W
  F["found-stock-sits-after-stock-opname-with-its-count — business"] -->|"now the last of Barang Masuk"| W
  W --> T["a-warehouses-incoming-transfers-are-their-own-line"]
```

## a-warehouses-incoming-transfers-are-their-own-line

> Owner, in chat (2026-12-04), on a drawing that kept ONE Transfer line in Barang Keluar with the page's switch:
> *"transfer yang masuk masuk barang masuk, namanya Kiriman Transfer atau semacam itu"*.

```
before — one line, the page switches the side
Inventaris ▸ Transfer Stok   →   [ Keluar | Masuk ]   ← a segment on the page

now — two lines, the path is the side
Barang Keluar ▸ Transfer Stok      /inventories/transfer            Process, then Ship
Barang Masuk  ▸ Kiriman Transfer   /inventories/transfer/incoming   Sign, then Accept
```

| | |
| --- | --- |
| the two lines | **Transfer Stok** — the transfers leaving this warehouse, at `/inventories/transfer`; **Kiriman Transfer** — those coming to it, at `/inventories/transfer/incoming`. One page (`WarehouseTransferWarehousePage`), its `direction` set by the route |
| the switch | gone — the Keluar/Masuk segment (`transfer-direction*`) and the URL's `direction` are removed; the status tab, the search and the filters stay in the URL |
| an old link | `/inventories/transfer?direction=incoming` lands on Kiriman Transfer, its other filters kept |
| the phone | the page's own title names its line — *Transfer Stok* or *Kiriman Transfer* |
| lit | Kiriman Transfer on its list and on every accept page (`/inventories/transfer/*/accept` — a claimed route may hold a `*` for one segment); a transfer's own page lights Transfer Stok whichever side it is — its URL does not say |
| back | a transfer's page goes back to its line — Kiriman Transfer for one coming here |
| the selling team | unchanged — one *Transfer* line, its own list |
| English | Stock Transfer · Incoming Transfer |
| pinned by | `Pages/Inventory/WarehouseTransfer/TransferWarehouse` — *Mobile*; `…/Rows` — *Incoming*, *Accept opens the count*; `…/Filters` — *Filters live in the URL*; `…/Phone` — *Incoming*; `nav.test.ts` |

The business rule holds: the two directions are two jobs, two views
([the-team-opens-the-sender-ships-the-receiver-accepts](../../business/inventory/warehouse_transfer_decision.md#the-team-opens-the-sender-ships-the-receiver-accepts))
— they are now two menu lines rather than a switch on one page.

```mermaid
flowchart LR
  K["Barang Keluar ▸ Transfer Stok"] --> O["/inventories/transfer — outgoing"]
  M["Barang Masuk ▸ Kiriman Transfer"] --> I["/inventories/transfer/incoming — incoming"]
  L["an old link with direction=incoming"] --> I
  O --> D["a transfer's page"]
  I --> D
  D -->|"back, leaving here"| O
  D -->|"back, coming here"| I
  I --> A["the accept page — lights Kiriman Transfer"]
```

## the-warehouse-menu-is-three-groups

> Owner, in chat (2026-12-04), on [the-warehouse-menu-parts-things-from-work](#the-warehouse-menu-parts-things-from-work)
> as built: *"kepanjangan inventaris jadi menu, lalu isinya jadi sub menu / pesanan masuk barang keluar, restok masuk
> barang masuk"*; then *"bacth di atas rak"*.

```
before — a section of things, two lines and two groups of work (the same day)
INVENTARIS    Produk · Rak · Batch
OPERASIONAL   Pesanan · Restok · Barang Masuk ▸ · Barang Keluar ▸ · Stok Opname

now — three groups and the count
OPERASIONAL
  Inventaris    ▸  Produk · Batch · Rak
  Barang Masuk  ▸  Restok · Retur · Kiriman Transfer · Stok Ditemukan
  Barang Keluar ▸  Pesanan · Transfer Stok · Kirim Paket
  Stok Opname
```

| | |
| --- | --- |
| the rule | the menu must not be long ([the-sidebar-stays-short](#the-sidebar-stays-short)) — a warehouse's operations are three groups: its things, what arrives, what leaves |
| Inventaris ▸ | Produk · **Batch · Rak** — Batch above Rak (owner) |
| Barang Masuk ▸ | **Restok** first, then Retur · Kiriman Transfer · Stok Ditemukan (Stok Ditemukan for whoever may see it, its count on the group's line while shut) |
| Barang Keluar ▸ | **Pesanan** first, then Transfer Stok · Kirim Paket |
| Stok Opname | still a line of its own — a count corrects the stock both ways, so it is neither in nor out |
| sections | a warehouse is back to Operasional · Keuangan · Tim; the Inventaris SECTION is gone (`nav.sectionInventory` removed) |
| opening | the group holding the screen you are on opens itself, one group at a time — standing on Pesanan, Barang Keluar is open |
| the phone | the bottom bar keeps Beranda · Pesanan · Restok, read from inside their groups; the More sheet draws the three groups as its open sections, Stok Opname as a line |
| English | Inventories · Inbound · Outbound — the group key is the selling team's `nav.inventories` |
| who | a warehouse team only; the selling team unchanged |
| routes | unchanged |
| where | `menuSectionsFor` in `nav.ts` — `WAREHOUSE_INVENTORIES`, `warehouseInbound`, `WAREHOUSE_OUTBOUND` |
| pinned by | `Layouts/Desktop/Sidebar/Menu` — *Warehouse menu*, *Warehouse: three groups*; `…/Sidebar/Counts` — *Found stock waiting*; `Layouts/Mobile/MenuSheet`; `nav.test.ts` — *a warehouse's menu* |

**What it narrows** (HARD RULE 11 — recorded, not only fixed):
[the-warehouse-menu-parts-things-from-work](#the-warehouse-menu-parts-things-from-work) — its Inventaris SECTION is now a
group inside Operasional, and Pesanan and Restok are no longer lines of their own: Pesanan leads Barang Keluar, Restok
leads Barang Masuk. The order inside Inventaris is Produk · Batch · Rak. Its section is append-only and keeps its
words; its index row carries a 🔄, and so does [the-sidebar-is-in-sections](#the-sidebar-is-in-sections)'s. The two
business decisions it recorded still hold as it recorded them — Kirim Paket right after Transfer Stok, now third in
Barang Keluar; Stok Ditemukan the last of Barang Masuk. Stale sites, each brought in line: `nav.ts`'s comments, the
Sidebar stories (*Warehouse: things, then work* replaced by *Warehouse: three groups*), the MenuSheet and Counts
stories, `nav.test.ts`.

```mermaid
flowchart LR
  P["the-warehouse-menu-parts-things-from-work — Inventaris section, Pesanan and Restok lines"] -->|narrowed| G["the-warehouse-menu-is-three-groups"]
  G --> I["Inventaris — Produk, Batch, Rak"]
  G --> M["Barang Masuk — Restok first"]
  G --> K["Barang Keluar — Pesanan first"]
  G --> O["Stok Opname — a line"]
```

## a-warehouses-transfers-are-transfer-keluar-and-transfer-masuk

> Owner, in chat (2026-12-04), on the menu of [the-warehouse-menu-is-three-groups](#the-warehouse-menu-is-three-groups):
> *"transfer jadi transfer masuk dan transfer keluar"*.

```
before                                     now
Barang Masuk  ▸ … Kiriman Transfer         Barang Masuk  ▸ … Transfer Masuk
Barang Keluar ▸ … Transfer Stok            Barang Keluar ▸ … Transfer Keluar
```

| | |
| --- | --- |
| the names | **Transfer Keluar** — the transfers leaving this warehouse; **Transfer Masuk** — those coming to it. Each names its direction, as its group does |
| English | Outgoing Transfer · Incoming Transfer |
| where they show | the two menu lines (`nav.transferOut`, `nav.transferIn`) and the page's own title on a phone |
| unchanged | the lines, their paths and their lighting ([a-warehouses-incoming-transfers-are-their-own-line](#a-warehouses-incoming-transfers-are-their-own-line)); a selling team's one line keeps *Transfer Stok* (`nav.warehouseTransfer`) |
| pinned by | `Layouts/Desktop/Sidebar/Menu` — *Warehouse menu*; `Layouts/Mobile/MenuSheet`; `Pages/Inventory/WarehouseTransfer/TransferWarehouse` — *Mobile*, `…/Phone` — *Incoming*, *In Indonesian* |

**What it narrows** (HARD RULE 11): [a-warehouses-incoming-transfers-are-their-own-line](#a-warehouses-incoming-transfers-are-their-own-line)
and [the-warehouse-menu-is-three-groups](#the-warehouse-menu-is-three-groups) name the lines *Transfer Stok* and
*Kiriman Transfer*. Their sections are append-only and keep their words; their index rows carry a 🔄. Stale sites,
each brought in line: the comments in `nav.ts`, `router.tsx`, the transfer page, its detail page and its story kit;
`nav.test.ts`.

```mermaid
flowchart LR
  O["a-warehouses-incoming-transfers-are-their-own-line — Transfer Stok, Kiriman Transfer"] -->|renamed| N["a-warehouses-transfers-are-transfer-keluar-and-transfer-masuk"]
  N --> K["Barang Keluar — Transfer Keluar"]
  N --> M["Barang Masuk — Transfer Masuk"]
```

## opname-and-found-stock-are-adjustment-and-audit

> Owner, in chat (2026-12-04): *"aku ganti, opname dan stok hilang jadi menu penyesuaian & audit"*. There is no
> *Stok Hilang* screen; read as **Stok Ditemukan**, the one other stock-correction screen in the menu — said back to
> the owner in the same reply, to be corrected if wrong.

```
before                                           now
Barang Masuk  ▸ Restok · Retur ·                 Barang Masuk  ▸ Restok · Retur · Transfer Masuk
                Transfer Masuk · Stok Ditemukan
Barang Keluar ▸ …                                Barang Keluar ▸ …
Stok Opname   (a line)                           Penyesuaian & Audit ▸ Stok Opname · Stok Ditemukan
```

| | |
| --- | --- |
| the group | **Penyesuaian & Audit** — the count and what it finds: Stok Opname, then Stok Ditemukan. The last group of Operasional |
| English | Adjustment & Audit |
| Stok Ditemukan | right after Stok Opname again; for whoever may see it (`canReportFound`); its count of waiting requests on the group's line while the group is shut, for the deciders only |
| a group of one | a role that may not see Stok Ditemukan gets Stok Opname as a plain line — a heading over a single link is not drawn (the `settlementFor` rule) |
| Barang Masuk | Restok · Retur · Transfer Masuk — stock found at the shelf is a correction, not an arrival |
| where | `warehouseAdjustment` in `nav.ts`, `nav.adjustmentAudit` |
| pinned by | `Layouts/Desktop/Sidebar/Menu` — *Warehouse menu*, *Warehouse: four groups*; `…/Sidebar/Counts` — the four found-stock stories; `nav.test.ts` — *a warehouse's menu* |

**What it narrows** (HARD RULE 11): [the-warehouse-menu-is-three-groups](#the-warehouse-menu-is-three-groups) — Stok
Opname is no longer a line and Stok Ditemukan no longer in Barang Masuk; its section keeps its words, its index row
carries a 🔄, as does [the-sidebar-is-in-sections](#the-sidebar-is-in-sections)'s. It RESTORES the business decision
[found-stock-sits-after-stock-opname-with-its-count](../../business/inventory/opname_decision.md#found-stock-sits-after-stock-opname-with-its-count)
— *"right after Stock Opname"* holds again, in a group of the two; only the group's name still differs from the
decision's *Inventories*, the one part of the conflict
[the-warehouse-menu-parts-things-from-work](#the-warehouse-menu-parts-things-from-work) recorded that is left. Stale sites, each brought in line: `nav.ts`'s comments, the Sidebar stories
(*Warehouse: three groups* is *Warehouse: four groups*), the Counts stories, `nav.test.ts`.

```mermaid
flowchart LR
  T["the-warehouse-menu-is-three-groups — Stok Opname a line, Stok Ditemukan in Barang Masuk"] -->|narrowed| A["opname-and-found-stock-are-adjustment-and-audit"]
  A --> G["Penyesuaian & Audit — Stok Opname, Stok Ditemukan"]
  A -->|restores| F["found-stock-sits-after-stock-opname-with-its-count — business"]
```

## the-selling-menu-has-barang-masuk-and-barang-keluar

> Owner, in chat (2026-12-05), told that a warehouse's routes could not follow its new groups while a selling team's menu
> still put Restok, Transfer Stok and Kirim Paket in Inventaris: *"kalau gitu kita perbaiki selling dulu, baru routenya
> nanti"*. Which line goes in which group, and the order of the groups, is the agent's reading of "fix" as "the
> warehouse's shape" — said back to the owner in the same reply, to be corrected.

```
before                                    now
OPERASIONAL                               OPERASIONAL
  Produk ▸      Produk Saya · Temukan       Produk ▸         Produk Saya · Temukan Produk · Bundel
                Produk · Bundel             Pemasok ▸        Pemasok Saya · Temukan Pemasok · Laporan Pemasok
  Inventaris ▸  Restok · Transfer Stok      Toko
                · Kirim Paket               Barang Masuk ▸   Restok · Transfer Stok
  Pemasok ▸     Pemasok Saya · …            Barang Keluar ▸  Pesanan · Draf Pesanan · Kirim Paket
  Toko
  Pesanan ▸     Daftar · Draf
```

| | |
| --- | --- |
| the rule | a selling team's menu takes the warehouse's shape ([the-warehouse-menu-is-three-groups](#the-warehouse-menu-is-three-groups)): what the team keeps, then what comes in, then what goes out — so Restok and Kirim Paket, which both teams open, sit in the same group on both sides |
| its things | **Produk ▸**, **Pemasok ▸**, **Toko** — unchanged inside; Pemasok moves up beside Produk |
| Barang Masuk ▸ | **Restok · Transfer Stok** — the two ways its stock reaches a warehouse: from a supplier, from another warehouse |
| Barang Keluar ▸ | **Pesanan** first, then **Draf Pesanan** — its full name, the heading over it no longer saying Pesanan — and **Kirim Paket** last, the parcel it asks a warehouse to send |
| gone | the Inventaris group and the Pesanan group — `nav.ordersList` and `nav.orderDraftsShort` removed |
| who | every role of a selling team; an owner and a CS get the same two groups |
| lit | standing on the drafts lights *Draf Pesanan*, and Barang Keluar opens itself; a transfer's page lights Transfer Stok |
| the phone | the bottom bar keeps Beranda · Pesanan · Produk; the More sheet draws Barang Masuk and Barang Keluar as open sections |
| routes | unchanged — they come later (owner: *"baru routenya nanti"*) |
| one path, two groups | `/inventories/transfer` is a selling team's Transfer Stok in **Barang Masuk** and a warehouse's Transfer Keluar in **Barang Keluar** — the one shared path whose group still differs by team |
| English | Inbound · Outbound · Orders · Order Drafts · Transfers |
| where | `SELLING_INBOUND`, `SELLING_OUTBOUND` in `nav.ts` |
| pinned by | `Layouts/Desktop/Sidebar/Menu` — *Selling menu*, *Selling: things, then in and out*; `…/Sidebar/Active` — *Drafts light their own item*, *One group open at a time*; `Layouts/Desktop/DesktopLayout` — `TheShellHasNoTopBar`; `nav.test.ts` — *a selling team's menu*, *the custom shipments menu line* |

**What it narrows** (HARD RULE 11 — recorded, not only fixed):
[the-drafts-are-a-list-of-their-own](order_draft_decision.md#the-drafts-are-a-list-of-their-own) puts the drafts in
*"Pesanan ▸ Daftar · Draf"* — they are now Pesanan · Draf Pesanan in Barang Keluar. Its section is append-only and keeps
its words; its index rows carry a 🔄 here (*orders-and-drafts-are-one-sub-menu*), in `order_draft_decision.md` and in
`../order/design_decision.md`. [the-sidebar-is-in-sections](#the-sidebar-is-in-sections)'s row carries one too.

One **business** decision names the old group. It is the owner's, not this chat's to edit, so it stays as written and
the conflict is recorded here:

| decision | says | for a selling team now |
| --- | --- | --- |
| [custom-shipments-sit-in-inventories-after-transfer](../../business/custom_shipments/context_decision.md#custom-shipments-sit-in-inventories-after-transfer) | *"in Inventories, right after Transfer, on both sides"* | the last of **Barang Keluar**, after Draf Pesanan — Transfer Stok is in Barang Masuk. The warehouse side still holds it, after Transfer Keluar |

Stale sites, each brought in line: `nav.ts`'s comments (the #95 Inventories-under-Products reasoning is gone with the
group), the Sidebar stories (*Selling Team*'s comment, Menu, Active), the DesktopLayout and MobileLayout stories,
`nav.test.ts`.

```mermaid
flowchart LR
  W["the-warehouse-menu-is-three-groups — the shape"] --> S["the-selling-menu-has-barang-masuk-and-barang-keluar"]
  D["the-drafts-are-a-list-of-their-own — Pesanan ▸ Daftar · Draf"] -->|narrowed| S
  C["custom-shipments-sit-in-inventories-after-transfer — business"] -->|"selling: last of Barang Keluar, after the drafts"| S
  S --> I["Barang Masuk — Restok, Transfer Stok"]
  S --> O["Barang Keluar — Pesanan, Draf Pesanan, Kirim Paket"]
  S -.->|later| R["routes"]
```

## a-route-follows-its-menu-group

> Owner, in chat (2026-12-05): *"lalu gimana dengan routenya?"*; told the routes could not follow the groups while a
> selling team's menu disagreed, *"kalau gitu kita perbaiki selling dulu, baru routenya nanti"*; after
> [the-selling-menu-has-barang-masuk-and-barang-keluar](#the-selling-menu-has-barang-masuk-and-barang-keluar),
> *"sekarang routenya"*; on the proposed map — English segments, only the prefix changes, an order and a product kept —
> *"kerjakan"*.

```
before                                         now
/inventories/restock/…                         /inbound/restock/…
/inventories/returns                           /inbound/returns
/inventories/transfer          (selling)       /inbound/transfer
/inventories/transfer/incoming (warehouse)     /inbound/transfer
/inventories/transfer          (warehouse)     /outbound/transfer
/inventories/transfer/608                      /inbound/transfer/608 or /outbound/transfer/608 — by side
/inventories/transfer/608/accept               /inbound/transfer/608/accept
/inventories/custom-shipments/…                /outbound/custom-shipments/…
/inventories/opname/sessions/…                 /adjustment/opname/sessions/…
/inventories/found-stock                       /adjustment/found-stock
/inventories/suppliers/…                       /suppliers/…
/inventories/batches · /racks · /products/:id  unchanged
/orders · /order-drafts · /warehouse-orders    unchanged
/products/…                                    unchanged
```

| | |
| --- | --- |
| the rule | a screen's first path segment is its menu group's — the address says where the screen is in the menu. English, as every path already was; only the prefix changes, the rest of each path is as it was |
| the groups | **Barang Masuk** `/inbound` · **Barang Keluar** `/outbound` · **Penyesuaian & Audit** `/adjustment` · **Pemasok** `/suppliers` · **Inventaris** `/inventories` (it keeps the old prefix: batches, racks, a warehouse's product) |
| kept | an **order** (`/orders`, `/order-drafts`, `/warehouse-orders`) and a **product** (`/products`) — opened from every group (settlement, liability, returns, analytic); an order opened from a settlement is not "Barang Keluar". Two different order screens would also have had to share one `/outbound/orders` |
| a transfer | its own page and its accept page are under its SIDE's path — a warehouse opens one coming to it at `/inbound/transfer/608`, one leaving at `/outbound/transfer/601`; the accept page is always `/inbound`. A selling team's are all `/inbound` (its Transfer Stok is a line of Barang Masuk). So the prefix alone lights the right line, and the `*` claim (`/inventories/transfer/*/accept`) is gone |
| on the wrong side | a warehouse's transfer page reached under the other side's path moves itself to its own (a replacing navigation); a selling team under `/outbound/transfer` lands on `/inbound/transfer` |
| old addresses | every moved prefix redirects to its new one, the rest of the path and the search kept — a loader redirect (`movedTo`), as the picking and draft addresses; the transfers through an element (`LegacyTransferForward`), because the side is the team's: the bare list to a selling team's or a warehouse's outgoing list, `?direction=incoming` and `/incoming` to `/inbound/transfer`. The older redirects keep working: a restock's labels, its receipt, a return's detail, the one-rack count |
| where | `router.tsx`; `nav.ts`'s menu paths; `TRANSFER_PATH` in `features/warehouseTransfer/summary.ts`; every link and story (prefix only); the `san audit` screen table (`tools/san/audit_frontend_screens*.go`) and `docs/tools/san.md` |
| pinned by | `nav.test.ts` — *puts every line of a group under the group's path*, *lights Transfer Masuk under /inbound…*; `Layouts/Desktop/Sidebar/Menu`; `Pages/Inventory/WarehouseTransfer/TransferWarehouse/Rows` — *A row opens under its side's path*; `…/TransferWarehouseDetail` — *Receiver accepts* (the page moves to `/inbound`) |

**What it narrows** (HARD RULE 11 — recorded, not only fixed): every decision that names a moved path keeps its words —
its section is append-only — and reads through this one. The index rows that STATE a path:
[a-warehouses-incoming-transfers-are-their-own-line](#a-warehouses-incoming-transfers-are-their-own-line) (carries a 🔄)
and [the-labels-have-one-address](restock_decision.md#the-labels-have-one-address) (carries a 🔄 in
`restock_decision.md`). The sections that say *"routes unchanged"* —
[the-warehouse-menu-parts-things-from-work](#the-warehouse-menu-parts-things-from-work),
[the-warehouse-menu-is-three-groups](#the-warehouse-menu-is-three-groups),
[the-selling-menu-has-barang-masuk-and-barang-keluar](#the-selling-menu-has-barang-masuk-and-barang-keluar) — were true
when written. The *"one path, two groups"* row of the last is resolved: `/inventories/transfer` is now two paths. Older
paths in the `_decision.md` files of batches, found stock, products, restock and suppliers are history, not instructions.

The business and technical requirement docs that name an old path are the owner's and are not edited; the e2e specs that
assert an old address are the tester's and are reported, not edited. Stale sites in code, each brought in line: every
link, `navigate` and story route (prefix only), `nav.ts`'s comments, `router.tsx`'s comments, the `san audit` table.

```mermaid
flowchart LR
  M["the menu groups — warehouse and selling"] --> R["a-route-follows-its-menu-group"]
  R --> I["/inbound — restock, returns, transfer"]
  R --> O["/outbound — transfer, custom-shipments"]
  R --> A["/adjustment — opname, found-stock"]
  R --> S["/suppliers"]
  R --> K["kept — /orders, /warehouse-orders, /order-drafts, /products, /inventories"]
  L["old /inventories addresses"] -->|redirect| R
  T["a transfer's page"] -->|"by side"| I
  T -->|"by side"| O
```

## an-order-and-a-warehouses-product-follow-their-group-too

> Owner, in chat (2026-12-05), after [a-route-follows-its-menu-group](#a-route-follows-its-menu-group) kept the orders and
> the products on their own paths: *"kok tetap beberapa?"*; then *"misal ke /outbound ordersnya, apa efeknya?"*; told the
> argument for keeping them was weak — an order is opened from many places, but so is a restock or a transfer, which
> moved — and recommended moving them together with a warehouse's Produk, *"kerjakan"*.

```
before                                         now
/orders · /orders/new · /orders/:id            /outbound/orders · /outbound/orders/new · /outbound/orders/:id
/order-drafts                                  /outbound/order-drafts
/warehouse-orders/…                            /outbound/warehouse-orders/…  (pick, print, :id, :id/detail, :id/accept-return)
/products            (a warehouse)             /inventories/products
/products/reprint-labels                       /inventories/products/reprint-labels
/products/…          (a selling team, root)    unchanged — Produk is its own group (as Pemasok is /suppliers)
```

| | |
| --- | --- |
| the rule | [a-route-follows-its-menu-group](#a-route-follows-its-menu-group) with no exception left in Barang Keluar or Inventaris: every line of a group is under the group's path |
| two names | `orders` and `warehouse-orders` stay separate — two screens (the selling team's list has shops, money and New Order; the warehouse's is its crew's queue), so two paths. One order's page, `/outbound/orders/:id`, stays shared, and a warehouse on `/outbound/orders` still lands on `/outbound/warehouse-orders` |
| a warehouse's Produk | `/inventories/products` — the held list (ProductsPage, its warehouse branch), beside a product's own page `/inventories/products/:id` and the reprint `/inventories/products/reprint-labels`. The two paths land the other team type on its own, its search kept (`ProductsRoute`, `WarehouseProductsRoute`), because the team switcher changes the team without navigating |
| a selling team's Produk | `/products` — its own group (Produk Saya · Temukan · Bundel), so the group's path is its own; the root team's Produk, a picked selling team's catalogue, too |
| old addresses | a loader redirect each, the rest of the path and the search kept (`movedTo`): `/orders/*`, `/warehouse-orders/*`, `/order-drafts`, `/products/reprint-labels`. The older redirects land on the new paths directly: `/warehouse-orders/bulk-pick`, `/inventories/picking…`, `/order-drafts/:id` (the order form with `?draft=`), `/inventories/stock` (a warehouse to `/inventories/products`) |
| where | `router.tsx`; `nav.ts` (`ORDERS`, `ORDER_DRAFTS`, `WAREHOUSE_ORDERS`, the new `WAREHOUSE_PRODUCTS`); every link, `navigate` and story route (prefix only); `REPRINT_LABELS_PATH`; `StockForward`; the `san audit` screen table and `docs/tools/san.md` |
| pinned by | `nav.test.ts` — *puts every line of a group under the group's path* (no exception now, Inventaris included), *is each team's own Products*; `Layouts/Desktop/Sidebar/Menu`; `Pages/Inventory/StockForward` |

**What it narrows** (HARD RULE 11 — recorded, not only fixed): the *kept* row of
[a-route-follows-its-menu-group](#a-route-follows-its-menu-group) (carries a 🔄; its section is append-only and keeps its
words). The index rows whose verdict IS an order address carry a 🔄:
[the-old-warehouse-list-is-retired](warehouse_order_list_decision.md#the-old-warehouse-list-is-retired),
[the-draft-opens-in-the-order-form](order_draft_decision.md#the-draft-opens-in-the-order-form) and
[a-returns-batch-opens-its-order](batches_decision.md#a-returns-batch-opens-its-order). The rows that name `/orders`,
`/orders/:id` or `/order-drafts` only to say WHICH screen lives there (order list, order detail, order draft, order create,
`order/design_decision.md`) are history of the screen, not of its address, and read through this one.

The business and technical requirement docs that name an old path are the owner's and are not edited; the e2e specs that
assert an old address are the tester's and are reported, not edited. The legacy staging tree (`src/legacy/`) is not
routed and keeps its own links.

```mermaid
flowchart LR
  R["a-route-follows-its-menu-group"] --> N["an-order-and-a-warehouses-product-follow-their-group-too"]
  N --> O["/outbound — orders, order-drafts, warehouse-orders"]
  N --> I["/inventories — a warehouse's Produk and its reprint"]
  N --> P["/products — a selling team's own Produk group, unchanged"]
  L["old /orders, /warehouse-orders, /order-drafts, /products/reprint-labels"] -->|redirect| N
```

---

## a-file-picker-says-it-is-reading-the-file

> Owner (Heri), in revamp_dev's desktop chat (2026-12-11): *"in receipt upload, i experience that it freeze a moment before file upload preview component is change, i found in extension order"* · *"when uploading not finish, any form select is freeze and cant select"* · then, from his own DevTools recording of the side panel (`D:/tmp/trace.json.gz`): *"it freeze before RequestUpload called"*. Shown that the panel was idle — the dialog closed at 7.86 s, Chrome handed the file to the page only at 12.93 s, the panel's main thread ran 0.3 ms in between, and RequestUpload → PUT → ConfirmUpload then took ~70 ms — and asked *"What do you want to do? **A** (recommended): confirm it's outside the app — pick the same file on the web app's order form in a normal tab, and a different file from a plain local folder; if the same file takes ~5 s there too, it's Chrome/Windows and that file's location; nothing to fix in code. **B**: make the wait visible — the panel does learn when the dialog closes (it gets focus back), so the field could show 'Membaca file…' from that moment until the file arrives, and clear it if you cancel; it won't make the wait shorter, but it won't look frozen; a small change in the shared receipt component, so every receipt field gets it. **C**: leave it as is."*, he answered **"B"** — against my recommendation A.

**The verdict.** A file picker built on the shared receipt upload says it is **reading the file** while Chrome prepares the picked file, so the wait no longer looks like a frozen screen. It does not make the wait shorter — the time is Chrome's and Windows', outside the page.

| point | rule |
| --- | --- |
| which pickers | owner: *"every receipt field"* — every picker on `useReceiptUpload` (`components/orders/ReceiptUpload.tsx`): the panel's *File resi*, the order form's, *Edit Resi*, the warehouse transfer's, the restock form's; ⚠ my spec: restock's photo pick too (the same hook) |
| when it shows | owner: from the moment the dialog closes until the file arrives. ⚠ my spec: from the window getting focus back after the pick button opened the dialog, only when no file has arrived 300 ms later (a fast file never flashes it) |
| when it ends | owner: when the file arrives, or a cancel. ⚠ my spec: the file arriving (the usual uploading state follows), the input's `cancel` event, or 60 s with neither (a browser without `cancel`) |
| what it shows | ⚠ my spec: the pick button's spinner and *Membaca file…* / *Reading the file…* in the field, read out politely by a screen reader |
| what it does not do | ⚠ my spec: disables nothing else — the selects stay as they are; a file DROPPED on the order form's preview opens no dialog and never shows it |

*(Not asked — the build's defaults: every ⚠ row above. The owner may change any of them.)*

⛔ **Not built — backlog #368** (card t_138fc030).

⛔ **Withdrawn 2026-12-11, minutes later — not to be built.** Owner: *"okay, forget it, it came from my antivirus"*. The 5 s wait was his antivirus scanning the picked file before Chrome handed it over; card #368 (t_138fc030) stopped and blocked unbuilt.

---

## the-browser-tab-names-the-page-and-its-record

> Owner (Heri), in revamp_dev's desktop chat (2026-12-11): *"in our web app, is title change when we open different page ?"* — no: the tab reads *PDC Warehouse* on every page (`frontend/index.html`; nothing sets `document.title`), while the app's own top bar and sidebar already name the screen (`activeLabel`, `layouts/nav.ts`). Asked *"Do you want the tab title to follow the page? **A** (recommended): the menu item's name, then the app's — e.g. 'Pesanan · PDC Warehouse', 'Produk · PDC Warehouse'; it reuses `activeLabel`, so the tab, the top bar and the sidebar always agree; one hook in the layout, no per-page work; a detail page shows its section's name. **B**: A, plus the record on detail pages — e.g. 'Pesanan ORD-1234 · PDC Warehouse', or the product's name; several open tabs become easy to tell apart, but each detail page has to set its own title once its record has loaded. **C**: leave it as is."*, he answered **"B"** — against my recommendation A.

**The verdict.** The browser tab names where the person is: the section on every page, and on a detail page the record too — so several open tabs read apart.

| point | rule |
| --- | --- |
| a section's page | owner (A within B): `<the menu item's name> · PDC Warehouse` — from `activeLabel`, the same answer as the top bar and the sidebar, never a second route table |
| a detail page | owner: `<section> <record> · PDC Warehouse`, once the record has loaded. ⚠ my spec: before it loads, or when it fails or is not found, the section's title alone |
| the record's label | ⚠ my spec: its CODE or REF where it has one (an order's ref; a restock, transfer, opname, batch or rack code), else its NAME (product, bundle, team, shop, supplier, user, app, account, counterparty) — **never a buyer's name or phone**: a tab title lands in the browser's history |
| a record's sub-page | ⚠ my spec: edit, accept, count, finalize, labels, receipt, reshipping … read `<the page's own heading> <record> · PDC Warehouse` |
| pages outside the menu | ⚠ my spec: login, connect-agent, profile and the like use their own heading; an unmatched address reads `PDC Warehouse` |
| language | ⚠ my spec: follows the app's language, and changes when it is switched |
| not in it | ⚠ my spec: the team's name; the extension's popup and side panel keep *San Warehouse Extension* |

*(Not asked — the build's defaults: every ⚠ row above. The owner may change any of them.)*

⛔ **Not built — backlog #373** (the title hook and every section's title; card t_a601dcb4) **and #374** (the record on the 41 detail routes; card t_b2124cd4 — after #373's green).

🔄 *(2026-12-12)* **The extension has no popup now (#416, [the-icon-opens-the-panel-and-settings-is-the-extensions-page](san_warehouse_extension_decision.md#the-icon-opens-the-panel-and-settings-is-the-extensions-page)).** Its settings page is a browser tab of its own (`options.html`) and follows this rule's *page · app* shape: *Settings · San Warehouse Extension* (⚠ my spec, the build's default). The side panel keeps *San Warehouse Extension*.

✅ **Built 2026-12-11 — #373, card t_a601dcb4 (built, e2e pending).** ONE title rule and ONE writer: `frontend/src/layouts/pageTitle.ts` holds the rule as plain functions (`composePageTitle`, `shellPageTitle`; unit-tested in `pageTitle.test.ts`, a mutant per guard), `frontend/src/layouts/PageTitleProvider.tsx` writes it to `document.title` — `ShellPageTitle` in `Layout.tsx`, above whichever shell mounts, takes the section from the current team's menu (`activeTitle` in `layouts/nav.ts` — the SAME longest-prefix item `activeLabel` names and the sidebar lights, no second route table), translated with the app's `t` so it follows a language switch; `PageTitleFrame` sits around `/login` and `/connect-agent` in `router.tsx`, outside the shell. A page adds to it with `usePageTitle({ heading?, record? })` — #374's API: `record` = the record's label once loaded (`undefined` while it loads, fails or is not found → the section alone), `heading` = a sub-page's or an outside page's own heading. Wired here: login (*Masuk*), connect-agent, profile (*Profil Saya*, not the menu's *Profil*) and the notification opener read their own heading; an address no menu item owns reads *PDC Warehouse*. Only a frame writes: a `usePageTitle` with no frame above it does nothing — the extension's side panel mounts the web app's `LoginPage` and keeps *San Warehouse Extension* (story `Layouts/Desktop/Tab Title`, *No frame*).

⚠ **My spec, at the build (#373)** — details the verdict leaves open; the owner may change any:

| point | rule |
| --- | --- |
| a menu child whose label leans on its group heading | the tab reads its FULL name — Penyelesaian ▸ *Daftar · Laporan · Impor · Entri Toko* → *Penyelesaian · Laporan Penyelesaian · Impor Penyelesaian · Entri Toko* (`fullLabel` on the menu item in `nav.ts`; the sidebar keeps its short words). Every other item's label already names its screen |
| a record on an address no menu item owns | `<record> · PDC Warehouse` — e.g. a warehouse on a selling team's order page (`/outbound/orders/:id`, shared; a warehouse's menu owns `/outbound/warehouse-orders`) |
| connect-agent's heading | its general heading *Hubungkan Agen AI* — one name whatever the link holds, never the agent's name |
| the notification opener's heading | what it shows, *Membuka notifikasi…* — the page lives a moment |

✅ **Built 2026-12-11 — #374, card t_b2124cd4 (built, e2e pending).** Every detail route with an id in `frontend/src/router.tsx` that draws a page — 35 of the 41; the other 6 are loader redirects that draw nothing — names its record through #373's `usePageTitle`, once the record has loaded: `undefined` on exactly the page's own loading, error and not-found branches, so the tab reads the section alone whenever the page shows no record. Products, bundles, suppliers, shops, teams, users, apps, accounts and counterparties by their NAME; a rack by its painted code; a restock by the value its title row leads with (`features/restock/restockLabel.ts`, now shared with `RestockTitleRow` — the order id on the selling side, the tracking number on a warehouse's, `#<number>` with neither); an order, a return, a batch, a transfer, an opname count and a custom shipment or parcel by `#<number>`, as their titles name them. One call per routed page, before its early returns; where a route mounts two pages by team type (restock, transfer, custom shipment) each calls it. Sub-pages pass their own heading: *Ubah Produk*, *Ubah* (a bundle), *Ubah Gudang*, *Ubah Restok*, *Kiriman Ulang dari Supplier*, *Terima Kiriman*, *Terima Transfer*, *Terima Retur*, *Opname*, *Finalisasi Opname*, *Pesanan* (the warehouse order's /detail). The check: each page's existing story puts on `inTabTitleFrame` (`frontend/.storybook/pageStory.tsx` — PageTitleFrame, the frame /login sits in, so no section leads) and asserts `document.title` once with `tabTitleIs`; a mutant with the record dropped turns the batch page's story red.

⚠ **My spec, at the build (#374)** — details the verdict leaves open; the owner may change any:

| point | rule |
| --- | --- |
| the record's label | the identity the page's own TITLE names it by, through the same value or formatter — the tab and the page never name a record two ways. An order, a batch, a transfer, an opname count and a custom shipment have no code field: their titles read *Pesanan #101*, *Batch #5031*, *Opname #15*, so the tab reads `#<number>` |
| a sub-page or the record's own page | by the ADDRESS: a word after the id (`/edit`, `/accept`, `/count`, `/finalize`, `/reshipping`, `/detail`) makes a sub-page; the warehouse's pick page at `/outbound/warehouse-orders/:orderId` and a return at `/inbound/returns/:orderId` are the record's own address — the record alone after the section |
| a sub-page's heading | shown from the first render — the record joins it once loaded (*Terima Transfer* → *Terima Transfer #608*); when the drawn heading has the record inside it, its words alone (new keys `warehouseTransfer.accept.heading` *Terima Transfer*, `opnameSession.finalize.heading` *Finalisasi Opname*) |
| a bundle's edit page | *Ubah <bundle>* — the word of the button that opens it (`bundles.edit`); the page's no-record heading *Bundel* is the menu section's own word, and the edit tab would read exactly as the bundle's page does |
| a warehouse's restock | the tracking number, never the order id — as its title row reads it |
| an imported settlement file | by its SHOP's name, as the page's title names it — an uploaded file has no code or name of its own (`UploadedFile`); two files of one shop read alike |
| an address that is no single record | `/products/new`, `/products/bundles/new`, `/inbound/restock/new` and the many-orders `/outbound/warehouse-orders/pick` (even when it lists one order) claim nothing — the section alone, as #373 left it |

🔄 **2026-12-12 — the paths are back (#389, the merge of [the-routes-are-back-under-inventories](#the-routes-are-back-under-inventories)).** The addresses named in #373's and #374's sections above are the 12-05 … 12-11 ones; read them as of now — `/outbound/orders/:id` → `/orders/:id`, `/outbound/warehouse-orders/…` → `/warehouse-orders/…`, `/inbound/returns/:orderId` → `/inventories/returns/:orderId`, `/inbound/restock/new` → `/inventories/restock/new`; the rule itself is unchanged. The restored **Pesanan ▸ Daftar · Draf** children lean on their group heading, so — as #373's first ⚠ row says for every such child — each carries its full name for the tab (`fullLabel`): *Daftar* → *Pesanan* (`nav.orders`), *Draf* → *Draf Pesanan* (`nav.orderDrafts`).

## a-list-search-fills-the-strip-and-reset-ends-it

> Owner, in chat: on the warehouse order list (2026-12-03), *"search full"*
> ([the-search-fills-the-strip](warehouse_order_list_decision.md#the-search-fills-the-strip)); on the batch list
> (2026-12-11), *"filter search full, reset button di kanan sendiri"* — said on a second screen, so it is every list's.

```
before — the search stops at 24rem; Hapus Filter fades in after the last control while filtering
[⌕ Cari …          ] [Semua tim ⌄] [Semua kedaluwarsa ⌄] [📅 Tiba ⌄]                    (Hapus Filter)

now — the search takes the rest; Reset ends the strip, there from the start
[⌕ Cari …                                    ] [Semua tim ⌄] [Semua kedaluwarsa ⌄] [📅 Tiba ⌄] [↺ Reset]
```

| | |
| --- | --- |
| the search | `FilterSearch fill` — all the room the strip leaves, no `sm` cap |
| Reset | the strip's last control, at its right end: outlined red with its icon, disabled while nothing narrows the list, so setting the first filter moves nothing. A strip with a Filter panel already has it (`applied`); one without asks for it with `FilterBar`'s `reset` |
| page actions | a strip given `actions` ends at them — Reset sits just before |
| a phone | unchanged — the search fills its row, Reset is at the sheet's foot |
| applied | the warehouse order list, Retur, the batch list, the warehouse restock list ([its decision](restock_decision.md#the-warehouse-restock-search-fills-and-reset-ends-the-strip)); every other list as it is next worked on — until then its search is capped at `sm` and its red *Hapus Filter* appears only while filtering |
| pinned by | *Components/Chrome/FilterBar* — *The search fills and Reset ends the strip* · *Pages/Warehouse/Inventories/Batches/List/Filters* — *Search fills · Reset at the right* |

**What it widens** (HARD RULE 11): the *applied* row of
[the-search-fills-the-strip](warehouse_order_list_decision.md#the-search-fills-the-strip) — *"the warehouse order list only"*
— its index row carries a 🔄; and the Reset half of
[clear-filters-is-red-and-bold](#clear-filters-is-red-and-bold) and
[a-filter-answers-as-it-changes](#a-filter-answers-as-it-changes), which named only a list with the active-filters line —
both rows carry a 🔄. Their sections are append-only and keep their words.

```mermaid
flowchart LR
  O["the-search-fills-the-strip — the warehouse order list only"] -->|"2026-12-11, the batch list"| G["every list"]
  G --> F["the search — FilterSearch fill"]
  G --> R["Reset — applied, or FilterBar reset"]
  G --> L["the other lists — as each is next worked on"]
```

## the-menu-is-back-to-inventaris-and-pesanan

> Owner, in chat (2026-12-11): *"coba kembalikan tatanan sidebar seperti semula"*, then *"…yang bukan inbound outbound"*.
> Read as the menu of 2026-12-02 — the last one without Barang Masuk and Barang Keluar.

```
a warehouse — before (12-04 … 12-11)               now — as on 12-02
OPERASIONAL                                        OPERASIONAL
  Inventaris ▸     Produk · Batch · Rak              Produk
  Barang Masuk ▸   Restok · Retur · Transfer Masuk   Pesanan
  Barang Keluar ▸  Pesanan · Transfer Keluar ·       Inventaris ▸  Restok · Transfer Stok · Kirim Paket · Retur ·
                   Kirim Paket                                     Batch · Rak · Stok Opname · Stok Ditemukan
  Penyesuaian & Audit ▸ Stok Opname · Stok Ditemukan

a selling team — before                             now — as on 12-02
  Produk ▸ · Pemasok ▸ · Toko                         Produk ▸
  Barang Masuk ▸   Restok · Transfer Stok             Inventaris ▸  Restok · Transfer Stok · Kirim Paket
  Barang Keluar ▸  Pesanan · Draf Pesanan ·           Pemasok ▸
                   Kirim Paket                        Toko
                                                      Pesanan ▸     Daftar · Draf
```

| | |
| --- | --- |
| a warehouse | **Produk** and **Pesanan** are lines of their own — the catalogue, then the day's work — and **Inventaris ▸** holds every stock job: Restok · Transfer Stok · Kirim Paket · Retur · Batch · Rak · Stok Opname · Stok Ditemukan |
| kept from since | **Batch above Rak** (owner, [the-warehouse-menu-is-three-groups](#the-warehouse-menu-is-three-groups)) — not about in and out, so not undone; the warehouse's transfers are ONE line with two tabs ([the-warehouses-transfers-are-one-line-with-two-tabs](#the-warehouses-transfers-are-one-line-with-two-tabs)) |
| Stok Ditemukan | the last of Inventaris, right after Stok Opname; for whoever may see it (`canReportFound`), its count on Inventaris's line while the group is shut, for the deciders only |
| a selling team | **Produk ▸ · Inventaris ▸** Restok · Transfer Stok · Kirim Paket **· Pemasok ▸ · Toko · Pesanan ▸** Daftar · Draf — the drafts named by their screen only again, `nav.ordersList` / `nav.orderDraftsShort` back |
| gone | the Barang Masuk, Barang Keluar and Penyesuaian & Audit groups — `nav.inbound`, `nav.outbound`, `nav.adjustmentAudit` removed |
| the paths | **back too** — [the-routes-are-back-under-inventories](#the-routes-are-back-under-inventories) (*"kembalikan routenya juga"*) |
| the phone | the bottom bar keeps Beranda · Pesanan · Restok (a warehouse) and Beranda · Pesanan · Produk (a selling team); the More sheet draws Inventaris and Pesanan as its open sections again |
| where | `menuSectionsFor` and `inventoriesFor` in `nav.ts`, `ORDERS_GROUP` |
| pinned by | `nav.test.ts` — *a warehouse's menu*, *a selling team's menu*, *the custom shipments menu line*; `Layouts/Desktop/Sidebar/Menu` — *Warehouse menu*, *Selling menu*, *Warehouse: Produk, Pesanan, Inventaris*, *Selling: Produk, Inventaris, Pemasok, Toko, Pesanan*; `…/Sidebar/Counts`; `…/Sidebar/Active`; `Layouts/Mobile/MenuSheet` |

**What it reverses** (HARD RULE 11 — recorded, not only fixed): [the-warehouse-menu-parts-things-from-work](#the-warehouse-menu-parts-things-from-work),
[the-warehouse-menu-is-three-groups](#the-warehouse-menu-is-three-groups) (but its Batch above Rak),
[opname-and-found-stock-are-adjustment-and-audit](#opname-and-found-stock-are-adjustment-and-audit) and
[the-selling-menu-has-barang-masuk-and-barang-keluar](#the-selling-menu-has-barang-masuk-and-barang-keluar). Their sections
are append-only and keep their words; their index rows carry a 🔄, as do [the-sidebar-is-in-sections](#the-sidebar-is-in-sections)'s
and *orders-and-drafts-are-one-sub-menu*'s — [the-drafts-are-a-list-of-their-own](order_draft_decision.md#the-drafts-are-a-list-of-their-own)'s
*"Pesanan ▸ Daftar · Draf"* holds again.

The two **business** decisions those menus were in conflict with hold again as written, on both sides:
[custom-shipments-sit-in-inventories-after-transfer](../../business/custom_shipments/context_decision.md#custom-shipments-sit-in-inventories-after-transfer)
(*"in Inventories, right after Transfer"*) and
[found-stock-sits-after-stock-opname-with-its-count](../../business/inventory/opname_decision.md#found-stock-sits-after-stock-opname-with-its-count)
(*"Inventories ▸ Found Stock, right after Stock Opname"*).

The tester's e2e specs that open the old groups are reported, not edited:
`custom_shipments_selling_wants_to_send_a_sample.spec.ts` 228, 242 (`nav-group-nav.outbound`) and
`order_selling_wants_to_list_drafts.spec.ts` 128–129 (`nav-group-toggle-nav.outbound`) — now `nav.inventories` and
`nav.orders`.

```mermaid
flowchart LR
  P["the-warehouse-menu-parts-things-from-work"] -->|reversed| B["the-menu-is-back-to-inventaris-and-pesanan"]
  G["the-warehouse-menu-is-three-groups — Batch above Rak kept"] -->|reversed| B
  A["opname-and-found-stock-are-adjustment-and-audit"] -->|reversed| B
  S["the-selling-menu-has-barang-masuk-and-barang-keluar"] -->|reversed| B
  B -->|"holds again"| C["custom-shipments-sit-in-inventories-after-transfer — business"]
  B -->|"holds again"| F["found-stock-sits-after-stock-opname-with-its-count — business"]
  B -->|"the paths too"| R["the-routes-are-back-under-inventories"]
```

## the-warehouses-transfers-are-one-line-with-two-tabs

> Owner, in chat (2026-12-11), while the menu went back: *"transfer keluar sama masuk jadi tabs saja"*.

```
before                                          now
Transfer Keluar   /outbound/transfer            Inventaris ▸ Transfer Stok ─► ┌──────────┬────────┐
Transfer Masuk    /inbound/transfer                                           │ ⇡ Keluar │ ⇣ Masuk │  ← the page's first row
(two menu lines)                                                              └──────────┴────────┘
                                                                              Semua Status · Diproses · …  ← the status tabs
```

| | |
| --- | --- |
| the menu | ONE line in Inventaris, **Transfer Stok** (`nav.warehouseTransfer`, EN *Transfers*) — the selling team's word for its own; it opens Keluar |
| the tabs | **Keluar** · **Masuk** (`warehouseTransfer.direction.*`, EN Outgoing · Incoming), each with its arrow, at the top of the page above the filters; enclosed, so they do not read as one more status tab; full width on a phone |
| the tab is in the address | both tabs are `/inventories/transfer`, Masuk with `?direction=incoming` — the switch's address before 12-05 ([the-routes-are-back-under-inventories](#the-routes-are-back-under-inventories)). The search, the selling team and the status tab come along; the other warehouse does not (*going to* on Keluar would read *coming from* on Masuk) |
| lit | the one line on both tabs, on a transfer's page and on its accept page — every one is under its path |
| the phone | the page's title is the line's, *Transfer Stok*; the tabs under it |
| gone | `nav.transferOut`, `nav.transferIn` |
| test ids | `transfer-direction`, `transfer-direction-outgoing`, `transfer-direction-incoming` |
| pinned by | `Pages/Warehouse/Inbound/Transfers/List/Filters` — *Keluar · Masuk are tabs*, *Filters live in the URL*; `…/List` — *Mobile*; `…/Phone` — *Incoming*, *In Indonesian*; `…/Transfers/Detail` — *Back goes to its tab*; `nav.test.ts` — *lights Transfer Stok on both tabs* |

**What it reverses** (HARD RULE 11): [a-warehouses-incoming-transfers-are-their-own-line](#a-warehouses-incoming-transfers-are-their-own-line)
(two lines, the switch gone) and [a-warehouses-transfers-are-transfer-keluar-and-transfer-masuk](#a-warehouses-transfers-are-transfer-keluar-and-transfer-masuk)
(their names). Their sections keep their words; their index rows carry a 🔄. The business rule holds — two jobs, two
views ([the-team-opens-the-sender-ships-the-receiver-accepts](../../business/inventory/warehouse_transfer_decision.md#the-team-opens-the-sender-ships-the-receiver-accepts)),
now two tabs.

```mermaid
flowchart LR
  L["Inventaris ▸ Transfer Stok"] --> K["Keluar — /inventories/transfer"]
  K <-->|"a tab, the search kept"| M["Masuk — ?direction=incoming"]
  K --> D["a transfer's page"]
  M --> D
  M --> A["the accept page"]
  O["a-warehouses-incoming-transfers-are-their-own-line"] -->|reversed| T["the-warehouses-transfers-are-one-line-with-two-tabs"]
```

## the-routes-are-back-under-inventories

> Owner, in chat (2026-12-11), once the menu was back ([the-menu-is-back-to-inventaris-and-pesanan](#the-menu-is-back-to-inventaris-and-pesanan)):
> *"kembalikan routenya juga"*. Read as the paths of before 2026-12-05, every one.

| 12-05 … 12-11 | now — as before 12-05 |
| --- | --- |
| `/inbound/restock/…` | `/inventories/restock/…` |
| `/inbound/transfer` | a selling team `/inventories/transfer`; a warehouse its Masuk tab, `/inventories/transfer?direction=incoming` |
| `/outbound/transfer` | `/inventories/transfer` (Keluar) |
| `/inbound/transfer/:id/…`, `/outbound/transfer/:id` | `/inventories/transfer/:id/…` |
| `/inbound/returns/…` | `/inventories/returns/…` — the list, `:orderId`, `:orderId/accept` |
| `/outbound/custom-shipments/…` | `/inventories/custom-shipments/…` |
| `/adjustment/opname/…` · `/adjustment/found-stock` | `/inventories/opname/…` · `/inventories/found-stock` |
| `/suppliers/…` | `/inventories/suppliers/…` |
| `/outbound/orders/…` · `/outbound/order-drafts` · `/outbound/warehouse-orders/…` | `/orders/…` · `/order-drafts` · `/warehouse-orders/…` |
| `/inventories/products` (a warehouse's Produk) · its `reprint-labels` | `/products` — every team's — · `/products/reprint-labels`; a product's page stays `/inventories/products/:id` |

| | |
| --- | --- |
| a transfer | ONE path, whichever side reads it — `/inventories/transfer/:id`, `/new`, `/:id/accept`; the warehouse's page no longer moves itself to its side's path, and its Back goes to its tab (`TRANSFER_LIST_PATH`) |
| the warehouse's tabs | Keluar the path, Masuk `?direction=incoming` — the switch's own address before 12-05, read by `useUrlState` like every filter; a tab keeps the search, the selling team and the status, and drops the other warehouse ([the-warehouses-transfers-are-one-line-with-two-tabs](#the-warehouses-transfers-are-one-line-with-two-tabs)) |
| a return | `/inventories/returns/:orderId` is its page ([a-return-has-its-own-address](returns_decision.md#a-return-has-its-own-address)) — the older redirect of `/inventories/returns/:id` to the list is gone with it |
| the redirects | every address of 12-05 … 12-11 lands on the same screen, its tail and search kept: a loader (`movedTo`), but `/inbound/transfer`, which depends on the team (`MovedInboundTransfers`). The older ones (`/warehouse-orders/bulk-pick`, `/inventories/picking`, `/order-drafts/:id`, a restock's `labels` and `receipt`, `/inventories/opname`, `:id/accept-return`) point at the paths of now |
| gone | `ProductsRoute`, `WarehouseProductsRoute`, `InboundTransferRoute`, `OutboundTransferRoute`, `LegacyTransferForward` — and the redirects from the pre-12-05 addresses, which are the addresses again |
| the menu | unchanged by this: every line points at its path of now (`nav.ts`), Produk also lit on a product's page (`alsoMatches: ["/inventories/products"]`) |
| where | `router.tsx`, `features/warehouseTransfer/summary.ts`, every link and story — 838 paths in 245 files — and `tools/san`'s audit table (`/inventories/transfer`) with its test's fixture |
| pinned by | `nav.test.ts`; `Pages/Warehouse/Inbound/Transfers/List/Filters` — *Keluar · Masuk are tabs*, *Filters live in the URL*; `…/List/Rows` — *An incoming row opens its transfer*; `…/Transfers/Detail` — *Back goes to its tab*; every page story, routed at its path |

**What it reverses** (HARD RULE 11): [a-route-follows-its-menu-group](#a-route-follows-its-menu-group) and
[an-order-and-a-warehouses-product-follow-their-group-too](#an-order-and-a-warehouses-product-follow-their-group-too).
Their sections keep their words; their index rows carry a 🔄, as do the rows that stated a moved address:
[a-warehouses-incoming-transfers-are-their-own-line](#a-warehouses-incoming-transfers-are-their-own-line),
[the-labels-have-one-address](restock_decision.md#the-labels-have-one-address),
[the-draft-opens-in-the-order-form](order_draft_decision.md#the-draft-opens-in-the-order-form),
[the-old-warehouse-list-is-retired](warehouse_order_list_decision.md#the-old-warehouse-list-is-retired),
[returns-are-handled-by-retur-not-the-order-list](warehouse_order_list_decision.md#returns-are-handled-by-retur-not-the-order-list),
[a-returns-batch-opens-its-order](batches_decision.md#a-returns-batch-opens-its-order),
[a-return-has-its-own-address](returns_decision.md#a-return-has-its-own-address) and
[the-return-accept-is-accept-deliverys](returns_decision.md#the-return-accept-is-accept-deliverys).

Left as they are: Storybook's `Pages/*` titles that follow the old groups (`Pages/Warehouse/Inbound/…`,
`Pages/Selling/Inbound/…`) — a title is not an address; `audits/frontend/`'s reports, measured at the 12-05 paths.
The tester's e2e specs assert the 12-05 paths (`toHaveURL`, about 150 files under `frontend/e2e/`) and
`route_wants_an_old_address_to_land.spec.ts` the redirects the other way — reported, not edited.

```mermaid
flowchart LR
  R["a-route-follows-its-menu-group"] -->|reversed| B["the-routes-are-back-under-inventories"]
  O["an-order-and-a-warehouses-product-follow-their-group-too"] -->|reversed| B
  M["the-menu-is-back-to-inventaris-and-pesanan"] -->|"the paths too"| B
  B --> I["/inventories — restock, transfer, custom-shipments, returns, opname, found-stock, suppliers"]
  B --> P["/orders, /order-drafts, /warehouse-orders, /products"]
  X["an address of 12-05 … 12-11"] -->|"redirect, tail and search kept"| B
```

## a-lists-ticked-rows-act-from-the-bulk-card

> Owner, in chat (2026-12-15), on the warehouse restock list: *"checkbox action seperti di order, actionnya bukan di
> atas"* and *"sama action cetak tidak perlu muncul di awal"* — the order list's card
> ([the-bulk-bar-instructs-until-a-tick](warehouse_order_list_decision.md#the-bulk-bar-instructs-until-a-tick)) asked for
> on a second screen, so a rule for every list that ticks.

```
╭─────────────────────────────────────────────╮        ╭──────────────────────────────────────────────────────╮
│ ☑ Pilih <noun> untuk …                      │  tick  │ (n dipilih) <of>   [actions …]      ✕ Batalkan Pilihan │
│ Centang <noun> yang …                       │ ─────▶ │                                                      │
╰─────────────────────────────────────────────╯        ╰──────────────────────────────────────────────────────╯
  above the table, on screen from the start              the same height — the table under it does not move
```

| | |
| --- | --- |
| where | above the list's table (or its blocks), under its tabs and filters — never in the page's title row |
| nothing ticked | the card's title and an instruction in the list's own noun; **no button**, not a disabled one, not a *0 dipilih* |
| a tick | the count as a `primary` badge, *n dipilih*, then what it is read against (`of`: the list's total, or a limit when the ticks outlast a filter); the list's actions; **Batalkan Pilihan** — red ghost, ✕ — at the end |
| the shape | one line from `xl` up; below, two rows of 36px split by a line, so the card keeps its height at the first tick. Where even the first row cannot fit (a 320px phone) Batalkan Pilihan wraps under the count rather than past the edge |
| the component | [`components/chrome/BulkBar`](../../../frontend/src/components/chrome/BulkBar.tsx) — the card, the badge and Batalkan Pilihan (`common.selectedCount`, `common.clearSelection`); the list passes its words and its actions. Never a second card per page |
| applied | the warehouse order list (`pages/pick-queue`, its `BulkBar` now draws the shared card), the warehouse restock list ([the-warehouse-restock-prints-from-the-bulk-card](restock_decision.md#the-warehouse-restock-prints-from-the-bulk-card)) |
| pinned by | *Components/Chrome/BulkBar* (nothing ticked, a tick, one line wide, two rows on a phone, 320px); the two pages' own stories |

```mermaid
flowchart LR
  L["a list whose rows tick"] --> C["BulkBar above its table"]
  C -->|"nothing ticked"| I["title + instruction, no button"]
  C -->|"a tick"| A["n dipilih + of + the list's actions + Batalkan Pilihan"]
  C --> O["the order list"]
  C --> R["the warehouse restock list"]
```

🔄 **2026-12-24, on a desktop** — as understood: at a tick the icon and the bold title stay; how many are picked takes the
line under them; no *Batalkan Pilihan*; the acts are all at the right.

```
 nothing ticked                                        a tick
╭────────────────────────────────────────────╮       ╭──────────────────────────────────────────────────────╮
│ ☑  Pilih transfer untuk …                  │ ────▶ │ ☑  Pilih transfer untuk …            [🖨 Cetak] [Kirim] │
│    Centang transfer yang …                 │       │    (3 dipilih) dari 24                                │
╰────────────────────────────────────────────╯       ╰──────────────────────────────────────────────────────╯
```

| | |
| --- | --- |
| why no Batalkan Pilihan | the table's own checkboxes let go of a row, and the one in the heading of all of them |
| the icon | a size up, centred on the two lines |
| a phone | unchanged: the bar at the foot keeps it — no table heading there ([a-phones-bulk-bar-is-at-the-foot](#a-phones-bulk-bar-is-at-the-foot)) |
| applied | every list with the card: the orders', the restocks', the transfers', the custom shipments' |

---

## biaya-is-a-menu-of-its-own

> Owner (Heri), in revamp_dev's desktop chat (2026-12-15), right after accepting Biaya's list shape ([the-expenses-list-takes-the-list-shape](financial_accounts_decision.md#the-expenses-list-takes-the-list-shape)): **"make expense in parent menu"** — his own instruction.

It reverses, for Biaya only, [the-accounts-hold-what-moves-them](#the-accounts-hold-what-moves-them) (*Akun Keuangan ▸ Daftar Akun · Laporan Akun · Biaya*), as Kewajiban left that group before it ([liability-is-its-own-menu-of-three](liability_list_decision.md#liability-is-its-own-menu-of-three)).

**The verdict.** **Biaya** is a line of its own in the Keuangan section — no longer a child of Akun Keuangan.

```
Keuangan
  Laporan Keuangan
  Kewajiban ▸      Pembayaran (N) · Piutang & Hutang · Batas & Ketentuan
  Akun Keuangan ▸  Daftar Akun · Laporan Akun
  Biaya
  Penyelesaian ▸   … (a selling team)
```

| point | rule |
| --- | --- |
| the line | owner: Biaya is a top-level menu line, not under Akun Keuangan |
| its place | ⚠ my spec: right after Akun Keuangan — where it sat as that group's last child, so the reading order does not change |
| who sees it | ⚠ my spec: unchanged — a selling or warehouse team's managers, and the root team's Root and Administrator (`accountsFor`'s rule moves with it) |
| Akun Keuangan | ⚠ my spec: keeps *Daftar Akun · Laporan Akun*, a group of two |
| the rest | ⚠ my spec: its icon (`Receipt`), its address `/expenses`, the phone's menu sheet the same order, the browser tab *Biaya · PDC Warehouse* |

*(Not asked — the build's defaults: every ⚠ row above.)*

⛔ **Not built — backlog #461** (card t_746f734d).

✅ **Built 2026-12-15 — #461, card t_746f734d (built, e2e pending).** `frontend/src/layouts/nav.ts`: Biaya (`EXPENSES`, `/expenses`, the `Receipt` icon, *nav.expenses*) left the accounts group — now the constant `ACCOUNTS_GROUP`, *Daftar Akun · Laporan Akun* for everyone who has it — and `menuSectionsFor` pushes it as a line of Keuangan RIGHT AFTER that group, gated by `offersExpenses` (the old gate unchanged: a selling or warehouse team's managers — `isTeamManager` —, the root team's Root and Administrator — `rootTeamHoldsMoney`; a selling CS, a warehouse's staff and the admin team: none). Keuangan now reads *Laporan Keuangan · Kewajiban ▸ · Akun Keuangan ▸ · Biaya · Penyelesaian ▸* (a selling team), *… · Biaya · Laporan* (a warehouse), *Laporan Keuangan · Akun Keuangan ▸ · Biaya* (the root team). The desktop sidebar and the phone's menu sheet draw it from the same menu: on `/expenses` the line itself is lit and no group opens (no group owns it); the sheet draws it as a row right after the *Akun Keuangan* section, and its search names it under *Keuangan*, its section. The browser tab still reads *Biaya · PDC Warehouse*. Checks: `nav.test.ts` (*the Biaya menu line*: a case per team type × role, the section in full, the owning-group light; the root team's case updated), the stories `Layouts/Desktop/Sidebar/Finance` (*Biaya is a line of its own*, *Warehouse manager's Biaya is a line of its own*, *Biaya lights no group*), `Layouts/Mobile/MenuSheet` (*Biaya Is A Row After The Accounts*), `Pages/Every Team/Financial Report/Menu` 10–11 updated; three mutants (Biaya back under Akun Keuangan, Biaya before it, the gate widened to every member) each red in the unit test and the stories.

🔄 *(2026-12-15)* **On the phone, Biaya reads as Keuangan's own line** — the menu sheet takes the sidebar's sections (#462, owner A on its mock): [the-sidebar-is-in-sections](#the-sidebar-is-in-sections)'s 2026-12-15 line.

✅ **Built 2026-12-15 — #462 (built, e2e pending):** on the phone Biaya is a line of Keuangan, outside Akun Keuangan's rail and flush with its heading — [the-sidebar-is-in-sections](#the-sidebar-is-in-sections)'s ✅ line.

## a-summary-card-carries-an-icon-and-a-bold-figure

> Owner, in chat (2026-12-16), after the warehouse restock list's cards had theirs
> ([the-warehouse-restock-cards-carry-an-icon-and-a-large-figure](restock_decision.md#the-warehouse-restock-cards-carry-an-icon-and-a-large-figure)):
> *"di detail dan accept restok, summarynya ada icon dan lebih bold, kedepannya semua juga begitu"*.

```
┌ Produk          ▢ ┐ ┌ Datang          ⬚ ┐ ┌ Baik            ☑ ┐ ┌ Rusak           ☒ ┐ ┌ Kurang          ⊟ ┐
│ 2                 │ │ 29 pcs            │ │ 27 pcs            │ │ 2 pcs             │ │ 1 pc              │
│ 30 pcs dipesan    │ │ dari 30 dipesan   │ │ masuk stok        │ │                   │ │                   │
└───────────────────┘ └───────────────────┘ └───────────────────┘ └───────────────────┘ └───────────────────┘
   the icon top-right · the figure 20px in Lato Black, the lead card no larger
```

| | |
| --- | --- |
| the rule | **every summary card** — every `SummaryCard` of a `SummaryStrip` — carries an **icon** at its top-right (`icon`, a lucide icon saying what the figure is about) and the **large, heavier figure** (`large`: 20px, Lato Black). Every card of a strip, or the strip reads uneven; the lead card stays one size with the rest ([a-large-strips-figures-are-one-size](restock_decision.md#a-large-strips-figures-are-one-size)) |
| where now | the warehouse restock list (2026-12-15), and the box's five cards — `BoxStatCards`: both restock pages, Terima, Accept Return (its *Label dicetak* card `Printer`) and a warehouse order's Retur section. The box's icons are one family: Produk `Package`, Datang `PackageOpen`, Baik `PackageCheck`, Rusak `PackageX`, Kurang `PackageMinus` |
| the rest | ⚠ my reading of *kedepannya*: a strip drawn before the rule — 34 files today (the order list, the batches, the finance strips, opname, the racks, the selling restock list, …) — takes it when its screen is next built or reworked, as the growing pager does; a new strip has it from the start. Not a sweep of every screen now |
| the type scale | CLAUDE.md's *bold is the single strong weight* has an exception: a summary card's figure is Lato Black (900). Recorded here, CLAUDE.md unchanged |
| how | `SummaryCard`'s `icon` and `large` props (`features/orders/SummaryCard.tsx`) — still props, so a strip not yet reworked is unchanged; `BoxStatCard` (a page's own card after the five) takes its icon as a required prop |
| pinned by | *Restock/List/Summary*: *Icons and large figures*; *Restock / Detail (warehouse) / Products*: *Statistics · icons and bold figures*; *Restock / Accept*: Default — both through `boxCardsCarryIconsAndBoldFigures` (`features/inventory/boxStatStory.ts`) |

It amends [a-list-summary-is-the-order-lists-card-strip](#a-list-summary-is-the-order-lists-card-strip)'s card: an
icon and the large figure are now part of its look.

```mermaid
flowchart LR
  S["a summary strip"] --> C["every card"]
  C --> I["an icon, top-right"]
  C --> F["the figure — 20px, Lato Black"]
  N["a new strip"] -->|"from the start"| S
  O["a strip drawn before"] -->|"when its screen is reworked"| S
```

🔄 **2026-12-17** — on the warehouse's restock page **on a phone** the strip is small: figures 16px, names and lines 12px (`SummaryCard small`, [a-phones-text-is-a-size-up](restock_decision.md#a-phones-text-is-a-size-up)). ⚠ Said of that page only: every other strip keeps 20px on a phone too, until the owner says otherwise.

## a-row-that-opens-its-record-lights-up

> Owner, in chat (2026-12-16), on the warehouse's restock list: *"di restock warehouse, tabel hoverable, kayaknya semua
> tabel yang bisa buka detail nantinya hoverable"*.

```
#501  Toko Melati   2 produk · 17 pcs   JNE …   Dalam Perjalanan   …     ← resting
#502  Toko Melati   1 produk · 12 pcs   JNE …   Tiba               …     ← under the pointer: every cell in bg.muted, the hand
```

| | |
| --- | --- |
| the rule | a table row that **opens its record** on a click lights up under the pointer — every cell in `bg.muted`, set on the cells (`"& > td"`) so a held (sticky) cell turns with the rest, in the hover beat `theme.ts` sets on a cell; the hand cursor with it |
| a row that opens nothing | does not light up and keeps the arrow — [a-table-row-lights-up](#a-table-row-lights-up)'s *no hover* still holds for it |
| how | `ROW_OPENS` (`lib/motion.ts`), spread on the `Table.Row` that carries the row's `onClick` — never a `_hover` per page |
| a phone block | unchanged — `PRESSABLE`, lit and pressed, when it opens something |
| a banded table | ⚠ my reading: the Analytic table opens nothing, so the question does not arise |
| where now | the warehouse restock list — its restocks and the parcels beside them. The batch list already lit its rows ([a-batch-row-lights-up](batches_decision.md#a-batch-row-lights-up)) |
| the rest | ⚠ my reading of *nantinya*: a table drawn before takes it when its screen is next built or reworked — its story that pins *does not light up* turns into one that pins the light; a new table has it from the start. Not a sweep of every screen now |
| pinned by | *Restock / List (warehouse) / Rows*: *Row lights up* (every cell of 501, the hand; 502 stays) |

It answers the open question in [a-batch-row-lights-up, against no row lights up](batches_decision.md#a-batch-row-lights-up-against-no-row-lights-up)
(*every plain table?*): not by the band — by whether the row opens something.

```mermaid
flowchart LR
  R{"a table row"} -->|"opens its record"| L["lights up — every cell bg.muted, the hand"]
  R -->|"opens nothing"| N["no hover, the arrow"]
  P["a phone block"] --> B["PRESSABLE, as before"]
```

🔄 *(2026-12-29)* On the warehouse's order list a click ticks the row, and the row lights up for that — [a-click-on-a-row-ticks-it-and-its-id-opens-it](warehouse_order_list_decision.md#a-click-on-a-row-ticks-it-and-its-id-opens-it).

## a-timeline-step-is-headed-by-its-date-and-person

> Owner, in chat (2026-12-16), with a picture: *"aku ingin desain untuk timeline dan catatan jadi begini / icon di kiri
> lalu di kanan diikuti paling atas tanggal format 16 Desember 2026 11:11 untuk section yang lebar dan 16 Des 11:11 untuk
> section yang kecil misal di mobile atau detail kecil di kanan, ada user dengan icon, jika punya data lebih detail misal
> gambar bisa dibuka lewat popover untuk detailnya, user ditaruh di kanannya tanggal, di section lebar tepat disebelah
> tanggal, di section kecil di paling kanan, kalau nama user terlalu panjang bisa dipotong ellipsis, di bawahnya baru
> keterangan apa yang dilakukan atau keterangan kecil kalau ada, kalau dicatatan tidak ada, kalau di riwayat misal restok
> dibuat <status>"*.

```
WIDE (a page's main column)                        NARROW (a phone, a side column, a popup)
● 16 Desember 2026 11:11  👤 Ani Rahayu            ● 16 Des 11:11                 👤 Ani Rahayu
│ Restok dibuat [Dalam Perjalanan]                 │ Restok dibuat [Dalam Perjalanan]
● 17 Desember 2026 09:02  👤 Budi Santoso          ● 17 Des 09:02                 👤 Budi Sant…
  Paket ditandai tiba [Dalam Perjalanan] → [Tiba]    Paket ditandai tiba [Dalam Perjalanan] → [Tiba]
  set arrived at the door          ← small, muted    set arrived at the door
```

| | |
| --- | --- |
| the step | the icon at the left — still centred on its step ([the-timeline-is-centred-and-lines-up](restock_decision.md#the-timeline-is-centred-and-lines-up)); on its right, top to bottom: the head, what was done, a small note |
| the head | the date first, then the person — `components/chrome/TimelineHead` |
| wide | the date spelled out — *16 Desember 2026 11:11* (`formatUnixDateTimeLong`, the clock `HH:mm`) — and the person **right after it** |
| narrow | *16 Des 11:11* (`formatUnixDateTimeShort`: past 6 months *14 Jun 2026*, the clock on hover — [a-table-date-is-short-and-every-time-is-wib](#a-table-date-is-short-and-every-time-is-wib)) and the person at the **far right** |
| wide or narrow | the TIMELINE's own width, measured (`useWideTimeline`), never the window's: wide from **480px** (`WIDE_TIMELINE_PX`) — ⚠ my number. A phone, a page's side column (Terima's info) and a popup are narrow; a page's main column is wide |
| the person | an icon (`UserRound`) and the name, cut with an ellipsis when it is too long; the *by Root team* badge after it on an override ([an-override-shows-a-platform-badge](../../business/user/context_decision.md#an-override-shows-a-platform-badge)), never cut |
| the person's card | ⚠ my reading of *"jika punya data lebih detail misal gambar bisa dibuka lewat popover"*: a person the screen looked up opens **their card** — picture, name, @username (`UserItem` md) — in a popover from the name. A name not looked up (*Pengguna #7*, *penulis tidak tercatat*) opens nothing |
| under the head | what was done — *Restok dibuat [Dalam Perjalanan]*, a status move as two badges — then, small and muted, why (the step's description) or what changed |
| a note | no "what was done" line: its words in a grey card — the restock's: [a-note-is-a-grey-card-under-its-date-and-writer](restock_decision.md#a-note-is-a-grey-card-under-its-date-and-writer) |
| where now | the restock's Riwayat (`RestockTimeline`) and Catatan (`RestockNoteTimeline`) — both restock pages, the list's ⋯ Catatan popup, Terima |
| the rest | ⚠ my scope: the other timelines — an order's Riwayat and Catatan, a transfer's, a custom shipment's, a product's history — take it when their screen is next reworked; not a sweep. 🔄 2026-12-19: the transfer's and the custom shipment's have it, and it is the format of every Riwayat from now on — [every-history-is-drawn-as-the-restocks](#every-history-is-drawn-as-the-restocks) |
| test ids | `<step>-head` (`data-wide`), `<step>-at`, `<step>-by`, `<step>-by-open` and `<step>-by-card` (the popover) |
| pinned by | *Components/Chrome/TimelineHead* (wide, narrow, the 480px line, a long name cut, the card, a name not looked up, no time); *Restock / Detail (selling) / Timeline*: *Lines up*; *Features/Restock/RestockNoteTimeline*: *Read · a note is a grey card*, *Read · narrow, the short date* |

**What it replaces** (HARD RULE 11): [the-timeline-is-centred-and-lines-up](restock_decision.md#the-timeline-is-centred-and-lines-up)'s
person column of one width, and the date at a step's foot — the person now follows the date, at the step's top. A 🔄 there
says so.

```mermaid
flowchart TB
  T["a timeline, measured"] -->|"480px or more"| W["16 Desember 2026 11:11 — the person right after it"]
  T -->|"under 480px"| N["16 Des 11:11 — the person at the far right"]
  W --> D["what was done, then a small note"]
  N --> D
  P["a looked-up person"] -->|"a click on the name"| C["their card in a popover"]
```

## a-phone-detail-pages-sections-are-not-cards

> Owner, 2026-12-17 — as understood: on a phone a detail page's sections need no card, on every detail page — the others
> when they are next worked on, not now. A product line keeps its card. Then, the same day: Tag, Catatan and Riwayat do get
> a card.

```
 Produk, Kiriman — on the page             Tag, Catatan, Riwayat — in a card

 ┌─────────────────────────┐               ┌─────────────────────────┐
 │ [▣] Beras Pandan Wangi  │  ← a line's   │ [🔒 Barang kurang] …    │
 └─────────────────────────┘    own card   │ Tim penjual dan gudang… │
 ┌─────────────────────────┐               └─────────────────────────┘
 │ [▣] Teh Melati 100g     │
 └─────────────────────────┘               [      + Tambah Tag      ]  ← outside it
```

| | |
| --- | --- |
| no card | a section that is a list of things with a shape of their own (product lines, figures' cards) or a list of facts: it lies on the page at the gutter — the card cost 32px of a phone's width, and around the lines it was a card inside a card |
| a card | **Tag, Catatan, Riwayat** — chips, notes and steps have no edge of their own, so on the bare page they floated. ⚠ mine: read as these three wherever a detail page has them, not only here |
| a button of the section | outside the card, at the foot ([a-phones-tab-button-sits-at-the-foot](restock_decision.md#a-phones-tab-button-sits-at-the-foot)) |
| a desktop | unchanged — every section a card |
| applied | the warehouse's restock page. The other detail pages the day they are next worked on |
| ⚠ its first two readings | *a-phones-lines-are-not-cards* (I took the product lines' cards away — wrong, the section's was meant), then *a-phones-sections-are-not-cards*, written for one page and for all five of its sections |
| pinned by | *Pages/Warehouse/Inventories/Restock/Detail*: `Mobile` (Produk bare, each line bordered); *… /PhoneTabs*: `Tags · Add Tag at the foot, in a sheet`, `Notes · Add Note at the foot`, `Timeline · in a card` (and Kiriman bare) |

```mermaid
flowchart LR
  S["a detail page's section, on a phone"] --> Q{"which"}
  Q -->|"lines, figures, facts"| B["on the page — a line keeps its own card"]
  Q -->|"Tag, Catatan, Riwayat"| K["in a card — its button outside, at the foot"]
```

## a-sku-copies-on-a-click

> Owner, 2026-12-17 — as understood: the SKU on the warehouse's restock page is copyable. Said before of the products list
> ([the-sku-copies-from-the-row](products_decision.md#the-sku-copies-from-the-row)), the batches
> ([sku-is-copyable](batches_decision.md#sku-is-copyable)) and *Koreksi Jumlah Terima*'s lines — so it is a rule, not a
> screen's.

| | |
| --- | --- |
| the rule | where a list or a detail page shows a product's SKU, a click on it copies it — `ProductListItem productCodeCopyable`, which is `CopyText`: the ⧉ beside it, ✓ once copied, and the row under it is not opened |
| not | a picker's options — the click there picks |
| applied | here: both the table and a phone's blocks. ⚠ mine: a screen drawn before takes it when it is next worked on, so the selling team's restock page is not changed yet |
| pinned by | *Pages/Warehouse/Inventories/Restock/Detail/Products*: `Product · its SKU copies`, `Phone · its SKU copies` |

## a-toast-can-be-closed

> Owner, 2026-12-18 — as understood: a toast can be closed by the person, and that holds for every toast from here on.
> Said on the warehouse's transfer list, where holding a card with no action answers with a toast that then lay over the
> last card until its time ran out.

| | |
| --- | --- |
| the rule | every toast carries an × at its corner; a press closes it at once. It still leaves by itself when its time is up |
| where | the toast host's wrapped `toaster.create` (`components/feedback/Toaster.tsx`) sets `closable` — once, as the error code is; never at a call site |
| not | a loading toast — it ends when its work does, and closing it would hide work still running. A call site that names `closable` itself keeps its word |
| applied | every toast in the app, the ones written before too — they all pass through the host |
| on a phone | 🔄 2026-12-18: the × is a thumb's — 44px, at the right and level with the toast's middle, not small in its corner |
| pinned by | *Components/Feedback/Toaster*: `Closes On Its Cross`, `The Cross On A Phone` |

```mermaid
flowchart LR
  C["toaster.create at any screen"] --> H["the toast host"]
  H --> Q{"loading?"}
  Q -->|"no"| X["drawn with an × — closes on a press, or when its time is up"]
  Q -->|"yes"| L["no × — ends with its work"]
```

## every-tab-answers-the-pointer

> Owner, 2026-12-18 — as understood: from here on every tab answers the pointer. Said on the warehouse's transfer list,
> whose Keluar, Masuk and status tabs stood still under it.

| | |
| --- | --- |
| an underlined tab | a 2px underline under the pointer, in the pale rose a field's edge takes on hover, and its text in full strength. A standing strip draws it at its side |
| a segmented tab | a ground, and its text in full strength |
| the picked tab | keeps its own look |
| where | `theme.ts`'s `tabs` recipe, `line` and `enclosed` — never a screen's own `_hover` |
| applied | every tab strip in the app, the ones drawn before too |
| pinned by | *Components/Chrome/Tabs look* |

```mermaid
flowchart LR
  P["the pointer on a tab"] --> Q{"picked?"}
  Q -->|"yes"| K["its own look, unchanged"]
  Q -->|"no, underlined"| U["a pale underline"]
  Q -->|"no, segmented"| G["a ground"]
```

## a-phones-card-holds-no-cards

> Owner, 2026-12-18 and 2026-12-19 — as understood: on a phone, a product card's *Yang tiba* and *Taruh ke penempatan* are
> not cards inside the card any more, a divider parts them, and the put-away keeps its ground; on the restock's Terima and the
> stock transfer's. Then the same for the labels in *Yang Dicetak*.

```
 before                          now
 ┌───────────────────────┐      ┌───────────────────────┐
 │ [▣] Beras …           │      │ [▣] Beras …           │
 │ ┌───────────────────┐ │      ├───────────────────────┤  ← the card's own two edges
 │ │ Yang tiba         │ │      │ Yang tiba             │
 │ └───────────────────┘ │      ├───────────────────────┤
 │ ┌░░░░░░░░░░░░░░░░░░░┐ │      │░Taruh ke penempatan░░░│  ← its ground, to the card's foot
 │ └░░░░░░░░░░░░░░░░░░░┘ │      └░░░░░░░░░░░░░░░░░░░░░░░┘
 └───────────────────────┘
```

| | |
| --- | --- |
| why | two frames and their padding cost every field about 30px of a 390px screen, and an edge inside an edge says nothing a line does not |
| the line | across the whole card, through its padding; the same amount given back inside, so the content stays where it was |
| a part with a ground | keeps it, edge to edge — the ground says *this is a different step*. The last one ends at the card's foot, in its corners |
| a list in a card | the lines go BETWEEN its items, none before the first; between two groups too |
| a desktop | unchanged: side by side, the frame is what tells two columns apart |
| applied | Terima's product card, by the card's own width (`layout === "stack"`), for a restock and a stock transfer; *Yang Dicetak* on both label pages. A screen drawn before takes it when it is next worked on |
| with | the sections of a detail page, which lie on the page with no card at all ([a-phone-detail-pages-sections-are-not-cards](#a-phone-detail-pages-sections-are-not-cards)) |
| pinned by | *Pages/Warehouse/Inventories/Restock/Accept* and *…/Transfers/Accept*: `Mobile`; *…/Restock/Labels/ToPrint*: `Phone · parted by lines` |

```mermaid
flowchart LR
  P["a part inside a card"] --> W{"on a phone, or its card narrow"}
  W -->|"no, side by side"| F["its own frame"]
  W -->|"yes"| G{"has a ground of its own"}
  G -->|"no"| L["a line above it, edge to edge"]
  G -->|"yes"| E["its ground, edge to edge, a line above it"]
```

## the-steppers-sit-at-the-ends-on-a-phone

> Owner, 2026-12-19 — as understood: on a desktop the − and + keep to the figure's width; on a phone they go to the left and
> right ends of the box.

```
 desktop   [              −  12  +              ]
 phone     [ −               12               + ]
```

| | |
| --- | --- |
| where | `QuantityInput fill`, below `md` — every box that spans its field: Diterima, Rusak, Kurang, the put-away's quantity on a phone, *Koreksi Jumlah Terima* |
| why | the two stay under the thumb in one place whatever the number, and a tap anywhere between them types |
| not touched | `boxed`, as wide as what it holds, and the plain box |
| what it changes | on a phone, *4px off the figure* in [a-count-at-the-door-is-a-box-across-the-form](restock_decision.md#a-count-at-the-door-is-a-box-across-the-form): the gap is still 4px, but to the figure's own room, not to its digits |
| pinned by | *Components/Inputs/QuantityInput*: `Across the form, phone`, and `Across the form (fill)` for a desktop |

## a-list-counts-the-statuses-still-open

> Owner, 2026-12-19 — as understood: a status that is not final yet gets a statistic in the list's summary; and the
> summary also carries one total of what is still to process.

```
 [Paket untuk diproses ▦ 5]  [Menunggu diambil ▤ 3]  [Menunggu diserahkan ▣ 2]
  the sum, leading            one card per status that is not final
```

| | |
| --- | --- |
| which statuses | every one a record still leaves — never a final one (done, cancelled, lost): a final count only grows, and says nothing about today's work |
| the sum | first, the strip's leading card ([a-summary-card-is-grey-with-a-thin-border](#a-summary-card-is-grey-with-a-thin-border)) |
| the filters | do not move the cards — they say what is owed, whatever is being looked at; a filter that restates the question (a team) may, and the screen then says so under the strip |
| the cards | the order list's `SummaryStrip` / `SummaryCard` ([a-list-summary-is-the-order-lists-card-strip](#a-list-summary-is-the-order-lists-card-strip)), an icon and a large figure |
| with no read for it | the figures are marked ([an-interim-read-is-marked](#an-interim-read-is-marked)) while each is counted by its own call |
| applied | the warehouse's custom shipment list — [the-open-parcels-are-counted-and-marked](custom_shipment_warehouse_decision.md#the-open-parcels-are-counted-and-marked). A list drawn before takes it when it is next worked on |
| pinned by | *Pages/Warehouse/Inventories/Custom Shipments/List/Summary* |

```mermaid
flowchart LR
  S["a list's statuses"] --> F{"final"}
  F -->|"no"| C["a card with its count"]
  F -->|"yes"| N["no card"]
  C --> T["their sum, the leading card"]
```

## a-strip-filter-carries-its-icon

> Owner, 2026-12-19 — as understood: beside the search, every other filter has an icon. Said first on the warehouse's
> restock list ([a-restock-filter-carries-its-icon](restock_decision.md#a-restock-filter-carries-its-icon)); said again on
> the custom shipment list, so it is every list's.

```
 [⌕ Cari …                         ] [👥 Dari semua tim ⌄] [◇ Semua jenis ⌄] [🏷 Tag ⌄] [↺ Reset]
```

| | |
| --- | --- |
| which | every picker on the strip; the search has its own (the magnifier) |
| the icon | lucide, `boxSize="4"`, `fg.muted`, at the field's start — the filter is known by its look before its words are read |
| how | each picker's `icon` prop: `TeamSelect`, `RestockTagFilter`, `CustomShipmentTagFilter`, `ChoiceFilter`. A picker without one gets the prop, never an icon laid over it by the page |
| with | the search across the room the strip leaves and Reset at its end, a button from the start ([a-list-search-fills-the-strip-and-reset-ends-it](#a-list-search-fills-the-strip-and-reset-ends-it)) |
| pinned by | *…/Custom Shipments/List/Filters*: `The strip`; *Components/Pickers/ChoiceFilter*: `An icon, and choices drawn as badges` |

## a-kind-filter-is-drawn-as-its-badge

> Owner, 2026-12-19 — as understood: a type filter shows a badge in its field, and its options are badges too.

```
 [◇ [🎁 Sampel]      × ⌄]        ┌──────────────────┐
                                 │ [🎁 Sampel]     ✓ │
                                 │ [↩ Retur Supplier]│
                                 └──────────────────┘
```

| | |
| --- | --- |
| when | the filter picks a kind the rows already draw as a badge — the eye matches the filter to the column |
| how | `ChoiceFilter` options carry `node` — the same badge component the rows use; nothing picked still reads the plain "any" placeholder |
| not | a second colour mapping in the filter: the badge is the row's own component |
| pinned by | *Components/Pickers/ChoiceFilter*: `An icon, and choices drawn as badges`; *…/Custom Shipments/List/Filters*: `The kind is its badge` |

## the-id-column-has-no-heading

> Owner, 2026-12-19 — as understood: the id needs no heading.

| | |
| --- | --- |
| what | the column holding a record's number (`#801`) has an empty heading cell — the `#` says what it is |
| for the ear | the heading cell keeps an `aria-label` naming the column |
| applied | the warehouse's restock list (already so) and the warehouse's custom shipment list. A table drawn before takes it when it is next worked on |
| pinned by | *…/Custom Shipments/List/Columns*: `Their order` |

## a-from-cell-opens-the-team-and-the-person

> Owner, 2026-12-19 — as understood: beside the id sits *Dari*, the team's name with who made it; and it opens a popover
> with the team's and the user's detail.

```
 Dari                       ┌────────────────────────┐
 Toko Melati    ── click ─▶ │ Tim                    │
 oleh Eko Prasetyo          │ (TM) Toko Melati [Jual]│
                            │ Dibuat oleh            │
                            │ (EP) Eko Prasetyo      │
                            └────────────────────────┘
```

| | |
| --- | --- |
| the cell | the team's name on one line, *oleh {name}* small and muted under it — one context, two lines ([one-context-per-column-and-never-three-lines](#one-context-per-column-and-never-three-lines)) |
| a click | opens the popover and never the record; a click inside it does not reach the row either |
| the popover | `TeamItem` and `UserItem` — the cards these are drawn with everywhere; the person's part is left out when the reader is not given one |
| component | `FromCell` — removed 2026-12-24 with the popover |
| applied | the warehouse's custom shipment list. The restock lists' *Dari* is plain text still, and takes it when next worked on |
| pinned by | *Components/Entity/FromCell*; *…/Custom Shipments/List/Columns*: `Dari opens the team and the person` |

🔄 **2026-12-24 — reversed**: the team opens nothing, and who made the record is under its date
([a-lists-team-is-its-name-over-its-code](#a-lists-team-is-its-name-over-its-code)). `FromCell` and its story are gone.

## a-list-product-cell-is-the-restock-lists

> Owner, 2026-12-19 — as understood: the product field is the same as the restock's, its dialog too.

```
 2 produk · 6 pcs            one product:   1 produk · 3 pcs
 SKU-BERAS-5K +1 lainnya                    SKU-BERAS-5K
 └ opens every line in a dialog
```

| | |
| --- | --- |
| line one | how many products and how many pieces, bold |
| line two | the first SKU; with more than one, *{SKU} +N lainnya*, dotted — it opens `ProductLinesDialog` with every line |
| the dialog | each line as a product is drawn everywhere when the reader's team is given (`picturesFor`); priced only for a reader who may see the money |
| a click | on the trigger never reaches the row |
| components | `RestockItemsCell` (restock), `CustomShipmentItemsCell` (custom shipments) — a new list writes its own thin cell over `ProductLinesDialog`, mapping its lines |
| pinned by | *…/Custom Shipments/List/Columns*: `Produk opens its dialog` |

## a-product-dialog-names-its-record

> Owner, 2026-12-19 — as understood: the product dialog carries the record's identity too — on the restock lists as well,
> and for every transaction like it.

```
 ┌ Produk ───────────────────────────── × ┐
 │ ┌────────────────────────────────────┐ │
 │ │ [▣] #802 [Sampel]        [Diambil] │ │   ← the record's identity card
 │ │     [JNE] Belum ada resi           │ │
 │ └────────────────────────────────────┘ │
 │ Nama                            Jumlah │
 │ …                                      │
 └────────────────────────────────────────┘
```

| | |
| --- | --- |
| why | the dialog covers the row it was opened from, so it has to say whose lines these are |
| how | `ProductLinesDialog`'s `identity` — the record's own identity card (`RestockIdentityCard`, `CustomShipmentIdentityCard`), over the list |
| the card | the record's number or resi, its courier, its status — the one already heading that record's action dialogs |
| applied | both restock lists and the warehouse's custom shipment list |
| pinned by | *Components/Products/ProductLinesDialog*: `Names its record`; *…/Restock/List/Rows*: `Products dialog — names its restock`; *…/Custom Shipments/List/Columns*: `Produk opens its dialog` |

🔄 *(2026-12-21)* **The title names the record; the card is gone** — *Produk Restok #501* — [a-product-dialog-is-titled-by-its-record](#a-product-dialog-is-titled-by-its-record).

## a-tag-cell-offers-a-plus-and-opens-its-editor

> Owner, 2026-12-19 — as understood: an empty tag field shows a + in a circle; the tag column alone goes darker, and a
> click on it opens the edit dialog — as on the restock list. Said there first
> ([a-cell-with-a-modal-opens-it-not-the-record](restock_decision.md#a-cell-with-a-modal-opens-it-not-the-record),
> [the-restock-tag-cell-offers-a-plus-and-darkens](restock_decision.md#the-restock-tag-cell-offers-a-plus-and-darkens));
> said again on the custom shipment list, so it is every tagged list's.

| | |
| --- | --- |
| for whom | whoever may tag the record. A reader who may not (a monitor) gets the chips alone, and the click opens the record |
| empty | a round grey `+` where the chips would be |
| under the pointer | that cell alone a step darker than the row (`bg.emphasized`) — it says the click does something else here |
| a click | opens the same Ubah Tag the row's ⋯ offers (`RowTagsPopup`), never the record |
| pinned by | *…/Custom Shipments/List/Columns*: `The tag cell opens Ubah Tag`; the restock lists' *TagEdit* stories |

```mermaid
flowchart LR
  C["a click on the tag cell"] --> M{"may tag this record"}
  M -->|"yes"| E["Ubah Tag opens, the record stays shut"]
  M -->|"no"| R["the record opens, as any cell"]
```

## a-default-story-pins-no-viewport

> Owner, 2026-12-19 — as understood: a Default story that opens at 1440 by itself keeps turning up, and a new story file
> must not do it again. Found on the custom shipment accept page, whose file was started from one that pinned 1440.

```ts
const meta = {
  title: "Pages/…/Accept",
  ...WAREHOUSE_META,
  // no `globals` here — whatever is set here is Default's too
} satisfies Meta;

export const Default: Story = {};                                  // the canvas's own size
export const Mobile: Story = { globals: PHONE };                    // every-page-has-a-mobile-story
export const FitsBesideTheSidebar: Story = { globals: DESKTOP };    // it measures a width, so it names it
```

| | |
| --- | --- |
| Default | no `globals.viewport` — it is drawn at the size the reviewer's canvas has, as the app would be |
| the file's meta | none either: a viewport there is every story's, Default's first |
| who sets one | **Mobile**, and a story whose claim is about a width (*fits 1440 beside the open sidebar*) — on the story itself |
| a new file started from another | read the copied meta and kit spread for `globals` before anything else; a kit's shared meta carries no viewport |
| the tests | a play that only passes at one width runs there with `globals: testsAt("desktop1440")` (`.storybook/testViewport.ts`) — it sizes the test run alone, never the reviewer's canvas, so a meta or a kit may carry it |
| 🔄 2026-12-23 | the files that set a desktop viewport for all their stories no longer do — swept at once, their tests at the size they had. Still pinned: a phone, and a story about a desktop width |
| with | [every-page-has-a-mobile-story](#every-page-has-a-mobile-story) |

```mermaid
flowchart LR
  S["a page story"] --> Q{"is its claim about a width"}
  Q -->|"no"| N["no viewport — the canvas's size"]
  Q -->|"a phone"| M["Mobile sets the phone"]
  Q -->|"a desktop width"| D["that story sets it, never the meta"]
```

## a-foot-button-takes-the-tab-bars-place

> Owner, 2026-12-19 — as understood: on the accept pages the Terima button is not at the top but stuck at the bottom; and
> for any button floating at the bottom, the navigation under it goes.

```
 before                         now
 ┌──────────────────────────┐   ┌──────────────────────────┐
 │ ‹ Terima #902 [Tiba] [▣] │   │ ‹ Terima #902 [Tiba]     │
 │ …the lines…              │   │ …the lines…              │
 │                          │   ├──────────────────────────┤
 ├──────────────────────────┤   │ Diterima 15/15 pcs ✓ Siap│
 │  ⌂   🛒  (TM)  📦   ☰     │   │ [        ▣ Terima       ]│
 └──────────────────────────┘   └──────────────────────────┘
                                 no tab bar while the button is there
```

| | |
| --- | --- |
| the foot | [`PhoneFoot`](../../../frontend/src/components/chrome/PhoneFoot.tsx) — sticks at the bottom of the page's scroll, its ground to the screen's edges, clear of the home indicator |
| the tab bar | not drawn while a `PhoneFoot` is mounted (`holdPhoneFoot` / `usePhoneFootHeld` in `layouts/shell.ts`, read by `MobileLayout`); it returns when the page leaves |
| the way out | the page's own back — so ⚠ mine: only a page that HAS a back takes a foot button |
| what is in it | the page's one act across the screen, and what it waits for over it ([a-save-button-says-what-it-waits-for](#a-save-button-says-what-it-waits-for)) |
| the header | loses that act: it is the foot's now, never in both places |
| a desktop | unchanged — the act stays in the header |
| applied | Terima of a restock, a stock transfer and an incoming custom shipment (one body, `ReceiveBoxView`) |
| pinned by | *Layouts/Mobile/AppShell*: `A foot button takes the tab bar's place`; *Components/Chrome/PhoneFoot*; the `Mobile` story of the three accept pages and the two label pages |
| and | Cetak on the label pages of a restock and a stock transfer (one body, `LabelsView`) — how many will print over the button. There the title of several reads *Label* with how many in a grey badge beside it (*3 Restok*), not in the title |
| ⚠ not applied, asked | the transfers' *Pindai Paket* tab keeps its acts over the tab bar: it is a list with no back, and without the bar there would be no way to leave it |

```mermaid
flowchart LR
  P["a phone page mounts PhoneFoot"] --> H["the shell's foot is held"]
  H --> N["MobileLayout draws no tab bar"]
  L["the page leaves"] --> R["the hold is let go, the tab bar is back"]
```

## a-phones-dialog-is-a-drawer

> Owner, 2026-12-19 — as understood: the accept's confirm is a drawer, not a modal; and on a phone we start using drawers.

| | |
| --- | --- |
| the rule | where a desktop opens a dialog, a phone opens a drawer from the bottom — its buttons across its width, under the thumb |
| from now on | every dialog a screen gains or has reworked; a dialog built before takes it when its screen is next worked on |
| a confirm | `ConfirmDialog sheetOnPhone` — already Tandai Tiba's and Koreksi Jumlah Terima's |
| a form | Chakra's `Drawer` with `placement="bottom"`, the same body as the desktop's dialog — one body, two frames, never two forms |
| a field's focus | not given on opening: the phone's keyboard would cover the sheet |
| applied | the confirm of Terima on the three accept pages · 2026-12-23: the selling team's custom shipment acts (Ubah Ongkir, Batalkan) and a reshipping's · 2026-12-24: the courier's charge and a line's problem note on the accept pages (`InfoFormDialog`), Terima Retur's scan dialog, Paksa Retur's confirm, Koreksi Harga's confirm, the parcel's Serahkan, a product picture's crop · not yet: Ubah Resi Pesanan, which the owner leaves a dialog for now |
| pinned by | *…/Custom Shipments/Accept*: `Mobile`; *…/Custom Shipments/Detail/GoodsMissing*: `Mobile · the dialog` |
| with | [the-phone-opens-its-panels-from-the-bottom](#the-phone-opens-its-panels-from-the-bottom) — the shell's own panels; this is the same answer for a page's dialogs |

## a-button-says-its-act-and-counts-in-a-circle

> Owner, 2026-12-19 — as understood: every *Tandai … Sudah Diambil* button on the pick lists reads *Sudah Diambil* with
> the number in a circle; other buttons are written this way from now on.

```
 before   [ ▣ Tandai 3 Paket Sudah Diambil ]
 now      [ ▣ Sudah Diambil ③ ]            nothing ticked:  [ ▣ Sudah Diambil ]  (off)
```

| | |
| --- | --- |
| the words | the act alone, as the result it leaves — *Sudah Diambil*, *Selesai Dikemas*, *Selesai Diproses*; no *Tandai*, no count and no noun in the sentence |
| the count | [`ButtonCount`](../../../frontend/src/components/chrome/ButtonCount.tsx) inside the button, after the words: a circle on the page's ground, the number in the button's tone; nothing at 0 |
| why | the label stays one short phrase at any count and in both languages — no plural forms, no button that grows with the number |
| from now on | any button whose act covers a counted set (ticked rows, scanned boxes); one built before takes it when its screen is next worked on |
| applied | the pick lists' button under the list — orders, stock transfers, custom shipments (one component, `PickSourceList`); and the one-record scan card's button, which has no count |
| pinned by | *Components/Chrome/ButtonCount*; the three pick lists' stories |

## a-phone-pages-main-act-is-the-big-button-at-the-foot

> Owner, 2026-12-19 — as understood: on a phone's detail page the acts go to the bottom. The main act, or the only one,
> is the biggest; with two, the other is only its icon; past two the rest go into an ellipsis that opens a drawer. The
> buttons are on the Produk tab only. A button another tab has (Tag's) is made bigger.

```
 one            [            ▣ Terima            ]
 two            [🖨] [         ▣ Terima          ]
 three or more  [⋯] [         ▣ Terima          ]     ⋯ → a drawer from the bottom, each of the others by name
```

| | |
| --- | --- |
| the main act | the action the list marks `primary`; with none marked, the first. A big button (`md`) across the screen, in the main tone |
| 🔄 a destructive one left alone | outlined, never a full red bar where the thumb rests (2026-12-23) |
| 🔄 an occasional act | bordered in gray, never filled (2026-12-24, `outlined`): a batch's page is read, and Sesuaikan or Koreksi Harga is not its next step |
| a second | its icon, the same height, at the big button's left |
| a third and on | all the others behind one ⋯ — never an icon and a menu of one; the ⋯ opens a drawer ([a-phones-dialog-is-a-drawer](#a-phones-dialog-is-a-drawer)) |
| where | the tab the acts belong to — Produk / Barang; the other tabs show none of them |
| a tab's own button | Tambah Tag, Kelola Tag, Tambah Catatan: the same foot, the same size (`md`), on their own tab |
| the header | carries no act on a phone ([a-phone-header-action-is-an-icon](#a-phone-header-action-is-an-icon) stays the rule for a page that keeps its acts in the header: a list) |
| component | [`FootActions`](../../../frontend/src/components/chrome/FootActions.tsx), over `PhoneFoot` — it takes the list `CompactActions` takes; the action components gain `variant="foot"` |
| applied | the warehouse's restock page (every status), its stock transfer page, its custom shipment page · 2026-12-24: a return's page, a batch's page on both sides |
| pinned by | *Components/Chrome/FootActions* (one, two, three, none, outlined); *…/Restock/Detail/PhoneTabs*: `Products · …`; *…/Transfers/Detail*: `Mobile`; *…/Custom Shipments/Detail/Sections*: `Phone · …` |
| with | [a-foot-button-takes-the-tab-bars-place](#a-foot-button-takes-the-tab-bars-place), [a-phone-detail-page-has-no-tab-bar](#a-phone-detail-page-has-no-tab-bar) |

```mermaid
flowchart LR
  A["the page's acts on a phone"] --> N{"how many"}
  N -->|"one"| B["the big button"]
  N -->|"two"| C["an icon, and the big button"]
  N -->|"more"| D["⋯ opening a drawer, and the big button"]
```

## a-phone-detail-page-has-no-tab-bar

> Owner, 2026-12-19 — as understood: so those three detail pages have no bottom navigation.

| | |
| --- | --- |
| what | on a phone, a detail page whose acts are at the foot draws no tab bar — on every tab, the ones with no button too, so the bar does not come and go as tabs are switched |
| how | the page holds the foot itself — `useHoldsPhoneFoot(isMobile)` (`layouts/shell.ts`) |
| the way out | the title row's back |
| applied | the warehouse's restock, stock transfer and custom shipment pages |

## a-phone-titles-badges-sit-beside-it

> Owner, 2026-12-19 — as understood: because the acts moved to the bottom, chips and badges — while there are one or two
> and the place still has room, like the status — may move beside the title.

```
 before   ‹ Paket #801              [▣][⊠]        now   ‹ Paket #801 [Diminta] [Sampel]
            [Diminta] [Sampel]
```

| | |
| --- | --- |
| one or two badges | beside the title, on its row; they wrap under it by themselves when the title is long (a resi) |
| three or more | on a line of their own under the title, as before |
| applied | the restock page (status, and *kurang* when there is one), the custom shipment page (status, kind); the transfer page while it has only status and direction — with *kurang* or *rusak* too they go under |
| pinned by | *…/Restock/Detail*: `Mobile`; *…/Custom Shipments/Detail/Sections*: `Phone · the acts at the foot` |
| 🔄 replaces, on these pages | the phone's badges under the resi ([the-phones-restock-badges-sit-under-the-resi](restock_decision.md#the-phones-restock-badges-sit-under-the-resi)) — that was decided while the acts were still in the row |

## a-single-note-is-a-grey-alert-over-the-lines

> Owner, 2026-12-19 — as understood: on the transfer and custom shipment pages, a note that cannot be added to — there is
> only one — needs no tab of its own on a phone; it goes on the Produk / Barang tab, the summary over it and the products
> under it, as a grey alert with the note icon at its top.

```
 [Produk 2] [Jumlah 5 pcs] [Rak diambil 3]
 ┌──────────────────────────────────────┐
 │ 🗒 Catatan dari tim                   │
 │   Tolong bungkus bubble wrap dua kali │
 └──────────────────────────────────────┘
 …the lines…
```

| | |
| --- | --- |
| which notes | one note, written once by the other side, that this page cannot add to. A list of notes that grows (the restock's) keeps its tab and its Tambah Catatan |
| on a phone | no Catatan tab; [`NoteAlert`](../../../frontend/src/components/feedback/NoteAlert.tsx) on the products tab, between the summary cards and the lines. No note, nothing drawn |
| the alert | grey (`bg.muted`), the note icon at the top, whose note it is as the title, the note whole under it |
| a desktop | unchanged: Catatan is a section of its own |
| applied | the warehouse's stock transfer page and its custom shipment page |
| pinned by | *Components/Feedback/NoteAlert*; *…/Transfers/Detail/Note*; *…/Custom Shipments/Detail/Sections*: `Phone · four tabs, the note over the lines` |

## every-history-is-drawn-as-the-restocks

> Owner, 2026-12-19 — as understood: make the custom shipment's history like the restock's and the transfer's, and note
> that a history takes this format from now on.

```
 ⊕ 16 Desember 2026 11:11  👤 Ani Rahayu
 │ Dibuat [Diminta]
 ⊠ 17 Desember 2026 09:02  👤 Budi Santoso
 │ Barang tidak ketemu [Diminta]
 │ Kopi Arabika ×1 · rak A-01-1           ← small, quiet
 ◷ Menunggu gudang mengambil              ← the step not taken yet, quiet
```

| | |
| --- | --- |
| which | every Riwayat — a record's steps, oldest first. A new one is built this way from the start |
| a step's icon | in its disc at the left, at the MIDDLE of its step; the line runs from icon to icon, none above the first or under the last (`CENTRED`, `LAST_GAP`, `StepLines` — today exported by `RestockTimeline`) |
| its first line | the date and who did it — `TimelineHead`, by the timeline's own width ([a-timeline-step-is-headed-by-its-date-and-person](#a-timeline-step-is-headed-by-its-date-and-person)). Never a person card beside the step, never the date at its foot |
| its second line | what was done, and its status: a move as *[from] → [to]*, anything else as the one status it was in |
| under it | why, or what changed — small and quiet. What already happened only: no line telling the reader what to do next, it goes stale once the record moves on |
| the last row | the step not taken yet, quiet, with a clock — while it can still happen |
| the card | one: inside a section that is already a card the steps are bare (`bare`) |
| built | the restock's, the stock transfer's, the custom shipment's (both sides' pages share it) |
| pinned by | *…/Custom Shipments/Detail/GoodsMissing*: `The warehouse reads the note`; *Features/WarehouseTransfer/TransferTimeline* and *…/Restock/Detail/Timeline* |
| not yet | an order's Riwayat (`TimelinePanel`) and a payment's (`PaymentDetailDialog`) — when their screen is next reworked |

```mermaid
flowchart TB
  H["the date, then who did it"] --> W["what was done, with its status badges"]
  W --> Y["why or what changed — small, quiet"]
  Y --> N{"can a next step still happen"}
  N -->|"yes"| A["one quiet row with a clock"]
  N -->|"no"| E["the trail ends on its last step"]
```

🔄 *(2026-12-21)* **Newest first by default** — *oldest first* in the table above is one of two orders now, picked by a toggle ([a-timeline-reads-newest-first](#a-timeline-reads-newest-first)).

## a-phones-selectable-card-is-tapped-to-pick-and-held-to-open

> Owner, 2026-12-21 — as understood: on a phone, a card that can be picked for the list's bulk act is picked by a TAP;
> HOLDING it opens its record.

```mermaid
stateDiagram-v2
  [*] --> Plain
  Plain --> Picked: a tap, and it can be picked
  Plain --> Plain: a tap, and it cannot be — a toast says which can
  Picked --> Plain: a tap
  Plain --> Record: held
  Picked --> Record: held
  Record: the record's page, where its acts are
  Picked: pale rose, a rose edge, counted in the bulk card
```

| | |
| --- | --- |
| a tap | picks the card for the bulk card over the list, or lets it go; one that cannot be picked says why in a toast and opens nothing |
| a hold | opens the record, picked or not (`lib/useHold`) |
| the hint | over the cards: *Ketuk kartu untuk memilih, tahan untuk membuka*; the bulk card's own line says *Ketuk …* where it said *Tahan …* |
| 🔄 2026-12-23 | the hint has its icon and gives way to *Pilih semua* from the first pick on; the bulk card's own line is gone from a phone ([a-phones-bulk-bar-is-at-the-foot](#a-phones-bulk-bar-is-at-the-foot)) |
| a card nothing is picked on | unchanged: a tap opens it. The selling restock list's card is one — its hold opens its acts ([a-phone-restock-card-opens-its-acts-when-held](restock_decision.md#a-phone-restock-card-opens-its-acts-when-held)) |
| applied | the warehouse's restock list (`RestockPhoneBlock`), its stock transfers' Keluar and Masuk (`WarehouseTransferBlock`), its custom shipments (`ParcelPhoneBlock`, `CustomShipmentBlock`), the selling team's transfers (`SellingTransferBlock`) |
| 🔄 replaces | the hold that picked — [the-phones-restock-card-is-held-to-select](restock_decision.md#the-phones-restock-card-is-held-to-select) and [a-held-card-is-selected](warehouse_transfer_decision.md#a-held-card-is-selected) |
| pinned by | *…/Restock/List/Print*: `Phone — tap a card to select it`, `Phone — a hold opens, a drift selects nothing`; *…/Transfers/List/Phone*: `Tapped, a card is selected`, `A hold opens the transfer`; *…/Custom Shipments/List/Phone*: `A hold opens it` |

## a-timeline-reads-newest-first

> Owner, 2026-12-21 — as understood: the resolutions, the notes and the history — every timeline on a detail page — have a
> date sort, newest first by default. On a desktop it sits at the right of the title; on a phone over the card, under the
> tabs, as a full-width segmented control. It applies to every detail page like these.

```
desktop   Riwayat                                   [⇣ Terbaru]     ← one button naming the order shown; a tap turns it
phone     [Produk] [Pembayaran] … [Riwayat]
          ┌───────────────────┬───────────────────┐
          │ ⇣ Terbaru         │   ⇡ Terlama       │                  ← both, across the width, over the tab's card
          └───────────────────┴───────────────────┘
```

| | |
| --- | --- |
| the default | the newest first, on every opening — the order is not remembered |
| the control | [`DateSortToggle`](../../../frontend/src/components/chrome/DateSortToggle.tsx): a desktop's one ghost button saying the order shown; a phone's `SegmentGroup`, the two orders side by side |
| where it sits | at the right end of the section's title — or of the card's title, on a timeline that is its own card; on a phone under the tabs, over the tab's card |
| which | a restock's Resolusi (only once it holds two or more), Catatan and Riwayat, both sides' pages; a stock transfer's and a custom shipment's Riwayat |
| the step not taken yet | stays with the newest: on top when the newest is, at the foot when the oldest is |
| a restock page's notes | the add box stays under the notes in either order; the pages are still the server's, newest first, each page drawn in the order picked |
| 🔄 changes | *oldest first* in [every-history-is-drawn-as-the-restocks](#every-history-is-drawn-as-the-restocks), and the chat order of [the-restock-pages-notes-read-like-a-chat](restock_decision.md#the-restock-pages-notes-read-like-a-chat) — now one choice of two |
| pinned by | *Components/Chrome/DateSortToggle*; *…/Restock/Detail/Timeline*: `Newest first, turned over`; *…/Restock/Detail/Resolutions*: `Problem restock — its resolutions`; *Pages/Warehouse/…/Restock/Detail/Notes* |

```mermaid
flowchart LR
  O["the steps, oldest first"] --> T{"the toggle"}
  T -->|"Terbaru (default)"| N["drawn newest on top"]
  T -->|"Terlama"| L["drawn oldest on top"]
```

## a-timelines-transaction-is-an-identity-card-under-its-note

> Owner, 2026-12-21 — as understood: when a timeline step moved something — money, a parcel — it shows as an identity card
> under the step's description, still inside the grey area. A card that links somewhere opens it on a click anywhere on it,
> and lifts under the pointer; its pieces, its courier and its resi are badges, the resi copyable; the courier's logo is
> the card's image.

```
● 21 Desember 2026 10:12  👤 Ani Rahayu
┌ [Refund] ─────────────────────────────────┐     ← the step's grey card
│ Supplier transfer untuk 1 karung           │     ← its note
│ ┌────────────────────────────────────────┐ │
│ │ [🏦] BCA Operasional         Rp 65.000 │ │     ← white, the account as its identity
│ │      [BCA] •••7890                     │ │
│ └────────────────────────────────────────┘ │
└────────────────────────────────────────────┘
┌ [Kirim Ulang] ───────────────────────────────┐
│ ┌──────────────────────────────────────────┐ │
│ │ [JNE] Kirim Ulang #901 [Dalam Perjalanan] › │  ← the whole card opens the parcel, lifts on hover
│ │       [2 pcs] [JNE] [JNE0123… ⧉]          │ │  ← badges; the resi copies, opening nothing
│ └──────────────────────────────────────────┘ │
└──────────────────────────────────────────────┘
```

| | |
| --- | --- |
| which | a refund — the account ([`AccountCard`](../../../frontend/src/features/financialAccount/AccountCard.tsx)) and the amount; a return — its outbound parcel; a reshipping — its inbound parcel |
| where | under the note, inside the step's grey card, white on it |
| a card that opens something | a click or Enter anywhere on it, the hand, a chevron at its end, and it lifts under the pointer (`LIFTS`) — its ground stays white |
| its image | the courier's logo in the tile, else the kind's icon |
| its facts | badges: the pieces, the courier, the resi (copyable — its click is its own) |
| a reader who may not see the money | a warehouse: a refund draws no card |
| 🔄 goods, 2026-12-23 | goods named by a step are a card each too: a parcel's *Barang tidak ketemu* ([the-goods-not-found-are-identity-cards-in-the-trail](custom_shipment_selling_decision.md#the-goods-not-found-are-identity-cards-in-the-trail)) |
| applied | a restock's Resolusi, and the same rows in its Riwayat (`ResolutionTransaction`, `SettlementStep`) |
| pinned by | *…/Restock/Detail/Resolutions*: `Problem restock — its resolutions` |

## a-detail-shows-its-references-as-pills

> Owner, 2026-12-21 — as understood: on a desktop the heading is the record's number, its order id and resi are copy
> pills in a secondary colour — not inside the heading but under it, over the products; on a phone the pills are bigger;
> then: the pills are outlined only.

```
←  Restok #1001  [Dalam Perjalanan]                               [✎ Ubah] …
(🧾 INV/2026/10/1001 ⧉) (▥ JNE0123456789 ⧉)          ← outlined pills, purple and cyan
┌ Produk ──────────────────────────────────────────────┐
```

| | |
| --- | --- |
| a pill | [`CopyPill`](../../../frontend/src/components/chrome/CopyPill.tsx): its icon (its tooltip names it), the value, a click copies; the border and the words in its tone, no ground |
| the pair | `ReferencePills`: the order id purple, the resi cyan — each only when there is one, nothing when neither |
| where | under the title row, never inside the heading; over the first section |
| a phone | a size up (36px) |
| applied | both restock pages, both custom shipment pages, both stock transfer pages |
| pinned by | *Components/Chrome/CopyPill*; *…/Restock/Detail/Header*: `Led by its number` |

## a-product-dialog-is-titled-by-its-record

> Owner, 2026-12-21 — as understood: the product dialog says which record it is in its title, *Produk Restok #501*, rather
> than carrying the record's card.

```
┌ Produk Restok #501 ─────────────────────── × ┐
│ [▤ 3 produk] [▦ 40 pcs]                      │   ← how much, two badges
│ [▣] Kopi Arabika 250g                     24 │
│     SKU-KOPI-250 ⧉                           │
└──────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the title | *Produk Restok #501*, *Produk Transfer #601*, *Produk Paket #802* — `ProductLinesDialog`'s `title` |
| how much | two badges under it, the products and the pieces, each its icon |
| 🔄 replaces | the identity card in [a-product-dialog-names-its-record](#a-product-dialog-names-its-record) |
| applied | both restock lists, both stock transfer lists, the warehouse's custom shipment list |
| pinned by | *Components/Products/ProductLinesDialog*: `Titled by its record`; *…/Restock/List/Rows*: the products dialog's title; *…/Custom Shipments/List/Columns*: `Produk opens its dialog` |

## a-phone-subtitle-is-one-short-line

> Owner, 2026-12-21 — as understood: on a phone the line under a page's title is one line.

| | |
| --- | --- |
| how | a shorter sentence of its own (`…Short` in the catalogue), not the desktop's cut with an ellipsis; still truncated if a narrow phone cannot hold it |
| applied | the selling restock list, the warehouse's custom shipment list, the reshipping form |

## a-picker-option-leads-with-its-kind

> Owner, 2026-12-22 — as understood, on the restock form, asked to be recorded: a picker over the team's accounts or over the
> warehouses draws each option as an identity — an icon first, the name on its own line, what tells two apart under it — and
> the account picker can be searched.

```
 Dibayar dari                              Gudang
┌ Cari akun… ───────────────────── ⌄ ┐    ┌ Cari gudang… ─────────────────── ⌄ ┐
│ [🏦] BCA Operasional               │    │ [🏭] Gudang Pusat                  │
│      [BCA] •••7890                 │    │      [GDG-PST]                     │
│ [👛] GoPay Toko                    │    │ [🏭] Gudang Surabaya               │
│      [GoPay] •••1122               │    │      [GDG-SBY]                     │
│ [💵] Kas Kecil                     │    └────────────────────────────────────┘
│      [Tunai]                       │
└────────────────────────────────────┘
```

| | |
| --- | --- |
| the icon | a 32px grey tile at the option's start — an account by its KIND (wallet, bank account, cash; a card for any other), the one `AccountCard` draws (`accountIcon`, shared); a warehouse the warehouse icon |
| the name | its own line, clamped to one |
| under it | an account: its provider badge and the number's last four (and *Arsip* where archived ones are offered) · a warehouse: its code as a grey badge |
| searching | the account picker is a SEARCH SELECT (Chakra Combobox) — the team's accounts load whole and are narrowed in the field by name, provider or the last digits; a team's accounts grow with the business, so a scrolled list was the wrong control (CLAUDE.md's search-select rule). The warehouse picker already searched, by name or code |
| where | every `FinancialAccountSelect` and every `TeamSelect` that offers warehouses — the rule is in the component, not the page; a picker of selling or admin teams keeps `TeamItem` |
| the field | shows the picked name as before — the identity is the option's, not the field's |

## a-phones-pickers-are-drawers

> Owner, 2026-12-22 — as understood, on the restock form's phone: the supplier popup becomes a drawer, the product popup a
> drawer with no Batal, and every other select a drawer too. Then: the product popup on a phone is a list, not a table —
> no checkbox, a tapped row takes the active ground, and a line under the search says to tap to add.

```
 a select's field            its drawer                    the product picker's drawer
[ 🏭 Gudang Pusat  × ⌄ ]  →  Gudang                    ×    Pilih Produk                 ×
                             [⌕ Cari gudang          ]     [⌕ Cari produk             ]
                             [🏭] Gudang Pusat        ✓     Ketuk untuk menambahkan
                                  [WH-01]                  ┌ [img] Beras 5kg  ────────┐ ← tapped: active ground
                             [🏭] Gudang Cabang             │ SKU-01 · [Sisa stok 3]  │
                                                           └─────────────────────────┘
                                                           [ Lihat 2 Dipilih ][ Tambahkan ② ]
```

| | |
| --- | --- |
| a select | [`SelectSheet`](../../../frontend/src/components/pickers/SelectSheet.tsx): the field is a button showing the pick; a tap opens its title, a search and the options, the pick ticked; the focus goes to its ×, never the search (the keyboard would cover the list). A select takes it by `sheetTitle` (`TeamSelect`, `ShipmentChannelSelect`) or `sheetOnPhone` (`FinancialAccountSelect`) |
| a popup | [`DialogSheet`](../../../frontend/src/components/chrome/DialogSheet.tsx): one body and one foot, a dialog on a desktop and a drawer on a phone, a fixed height either way |
| the product picker | a list, not a table — the product at full width, *Stok habis* / *Sisa stok n* and *Ongoing n* (when some) as badges under its SKU; no checkbox, the row a tap picks on the active ground; no Batal (its × is the way out); *Lihat n Dipilih* and *Tambahkan n* share the foot, half each |
| the supplier popup | two steps: the suppliers (chip tabs, search, ‹ ›, Batal alone); a tap shows the supplier as an identity with an × back, its stores under it and *Gunakan Supplier* |
| with | [a-phones-dialog-is-a-drawer](#a-phones-dialog-is-a-drawer) — an act's dialog; this is the same answer for a form's pickers |
| applied | the restock form, Kirim Ulang and the new transfer — every picker on them |
| pinned by | *Components/Pickers/SelectSheet*, *Components/Chrome/DialogSheet*; *…/Restock/Form*: `Mobile` and its phone stories |

## a-pager-with-a-total-numbers-every-page

> Owner, 2026-12-22 — as understood, on the product popup: when a list's read gives its total, the pager numbers every page
> — 1, 2, 3 … n — and from now on so does every list whose server gives that figure. On the supplier popup: only ‹ and ›.

```
 a total given        ‹ 1 [2] 3 4 … 9 ›
 no total             ‹ 1 [2] 3 ›          the pages opened so far (every-list-pages-with-the-growing-pager)
 arrows               ‹ ›                  a short list in a popup, stepped through
```

| | |
| --- | --- |
| how | `GrowingPager`'s `total`: every page is known, so every page is offered, not only the ones opened; it still steps aside on page 1 when the whole list fits the smallest page size |
| arrows | `GrowingPager arrows` — ‹ › with no number between them, always on screen ([the-pager-is-always-on-screen](#the-pager-is-always-on-screen)) |
| from now on | any list whose read carries a total; one built before takes it when its screen is next worked on |
| applied | the product popup (numbered); the supplier popup (arrows) |
| pinned by | *Components/Chrome/GrowingPager*; *Components/Pickers/SupplierChannelPicker*: `The dialog keeps its height` |

## own-pickers-carry-no-team-badge

> Owner, 2026-12-22 — as understood: on the restock form's product list the team badge is not needed; then on the new
> transfer's, the same — the products are a table headed Produk and Siap, Ongoing too when there is some, as the restock's.

| | |
| --- | --- |
| the rule | a picker that lists only the caller's OWN products draws no team badge on a row — every row would say the same team |
| how | `ProductPickerShell`'s `showTeam={false}`, set by `OwnProductPicker` and `OwnStockedProductPicker`; the team names are then not read |
| kept | the pickers over several teams' products (`AllProductPicker`, `AllStockedProductPicker`) keep the badge — there it tells rows apart |
| applied | the restock form and Kirim Ulang (`OwnProductPicker`), the new transfer (`OwnStockedProductPicker`, now a table as the restock's) |
| pinned by | *Components/Products/OwnProductPicker*: `Rows carry no team badge`; *…/OwnStockedProductPicker*: `A table of this warehouse's figures` |

## an-act-names-its-record-and-its-status-move

> Owner, 2026-12-22 — as understood, on the transfer list: Ubah Biaya, Batalkan and Tandai Hilang carry the transfer's
> identity and, where there is one, the change of status — as the restock's acts. Said on a second screen, so every screen's.

```
┌ Batalkan Transfer ───────────────────── × ┐
│ ┌ [⇄] Gudang Pusat → Gudang Cabang      ┐ │   the record's identity card
│ │     JNE · JNE7788990011                │ │
│ └────────────────────────────────────────┘ │
│ Status berubah  [Dibuat] → [Dibatalkan]    │   only when the act moves a status
│ …the act's own fields…                     │
└────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the card | the record's identity card at the dialog's top — a restock's `RestockIdentityCard`, a transfer's `TransferIdentityCard` |
| the move | *Status berubah*, the badge now → the badge it will have ([a-status-move-says-from-what-to-what](restock_decision.md#a-status-move-says-from-what-to-what)); an act that moves no status (Ubah Biaya) has the card alone |
| a phone | the same card and fields in a drawer ([a-phones-dialog-is-a-drawer](#a-phones-dialog-is-a-drawer)) |
| from now on | every act dialog on one record; one built before takes it when its screen is next worked on |
| applied | the restock's acts (2026-12-21), the selling team's transfer acts · 2026-12-23: the custom shipments' acts and a reshipping's · 2026-12-24: the parcel's Serahkan |
| how | `components/chrome/IdentityCard` is the frame, each domain's card fills it: `RestockIdentityCard`, `TransferIdentityCard`, `CustomShipmentIdentityCard`, `InboundIdentityCard`, `OrderIdentityCard`, `ProductIdentityCard` |
| pinned by | *Features/WarehouseTransfer/SellingTransferActions*: `An act names its transfer`, `On a phone a drawer` |

## a-file-is-refused-on-the-field

> Owner, 2026-12-22 — as understood: a file's size is checked on the screen from now on, before it is uploaded — the resi's
> photo on the restock form did not check it yet.

| | |
| --- | --- |
| the rule | an upload checks the file against the server's ceiling and the kinds it takes ON ITS FIELD, before anything is sent |
| how it says it | the field's edge turns red and a line under it says which — *too large* or *not a kind it takes*; the next file taken, or the ×, clears it |
| how | [`FileDropField`](../../../frontend/src/components/inputs/FileDropField.tsx)'s `maxBytes` and `accept` |
| from now on | every upload a screen gains or has reworked |
| applied | the restock form's resi · 2026-12-23: every drop box ([an-upload-the-owner-names-is-a-drop-box](#an-upload-the-owner-names-is-a-drop-box)) and the product gallery ([the-gallery-moves-counts-and-refuses](products_decision.md#the-gallery-moves-counts-and-refuses)) |
| pinned by | *Components/Inputs/FileDropField*: `Refuses too large`, `Refuses another kind` |

## a-problem-card-leads-with-its-icon

> Owner, 2026-12-22 — as understood, on the transfer page: the broken and the missing cards carry an icon at their start,
> and so does the reference they came from — the icon in the card; and where a photo already leads the card, no icon.

| | |
| --- | --- |
| the icon | a broken card its broken icon, a missing card its missing icon — the same pair the problem badges draw, in the card's tone |
| a photo | a broken card with its photo shows the photo where the icon would be — one picture leads, never both |
| how | `LineOutcome`'s `ProblemNoteCard` — one component, so the restock's and the transfer's lines have it alike |
| applied | the transfer pages and the restock pages ([a-lines-problems-are-a-note-row-under-it](restock_decision.md#a-lines-problems-are-a-note-row-under-it)) |
| pinned by | *…/Transfers/Detail/Products*: `Problem cards carry their icon` |

## a-phones-bulk-bar-is-at-the-foot

> Owner, 2026-12-23 — as understood, over three passes: on a phone the card that explains ticking goes; once something is
> picked, a bar at the bottom has how many, the way to clear and the acts, and the navigation leaves while it is there.
> *Pilih semua* appears once at least one is picked, in place of the hold hint, on every list like these.

```
 nothing picked                              from the first pick on
 ┌──────────────────────────────┐           ┌──────────────────────────────┐
 │ ☟ Ketuk kartu untuk memilih, │           │ ☐ Pilih semua                │   the same height
 │   tahan untuk membuka        │           │ ┌ picked ───────────────────┐│
 │ ┌ a card ───────────────────┐│           │ └───────────────────────────┘│
 │ └───────────────────────────┘│           ├──────────────────────────────┤
 ├──────────────────────────────┤           │ (3 dipilih)  Batalkan Pilihan │
 │  ⌂    ▤    ◉    ⚙    ≡       │           │ [        Cetak Label        ] │
 └──────────────────────────────┘           └──────────────────────────────┘
```

```mermaid
stateDiagram-v2
  [*] --> TabBar: nothing picked
  TabBar --> Foot: the first card picked
  Foot --> TabBar: the last one let go, or Batalkan Pilihan
  TabBar: the tab bar, the hint over the cards
  Foot: the bulk bar at the foot, Pilih semua over the cards
```

| | |
| --- | --- |
| how | `BulkBar` draws itself in `PhoneFoot` on a phone; the page draws it LAST in a root carrying `FILLS_PHONE`, so the foot sits at the screen's edge on a short list too |
| the line over the cards | [`PickAllLine`](../../../frontend/src/components/chrome/PickAllLine.tsx) — one height either way, so the cards never move |
| a toast | stands over the foot, never on its button (`--phone-foot`) |
| a desktop | unchanged: the card above the table, on screen from the start |
| amends | [a-lists-ticked-rows-act-from-the-bulk-card](#a-lists-ticked-rows-act-from-the-bulk-card), [a-phones-selectable-card-is-tapped-to-pick-and-held-to-open](#a-phones-selectable-card-is-tapped-to-pick-and-held-to-open) |
| pinned by | *Components/Chrome/BulkBar*: `Phone — at the foot, from the first tick`; *Components/Chrome/PickAllLine*; the lists' *Phone* stories |

## an-upload-the-owner-names-is-a-drop-box

> Owner, 2026-12-23 — as understood: the order form's resi becomes the restock's drop field, a little larger; then the
> order's Ubah Resi, the transfer's Kirim, a payment's slips and the settlement import, each named in turn. The others are
> gone through one at a time; the app versions' uploads are left aside, and a product's gallery keeps its own shape.

| form | the box |
| --- | --- |
| a new restock, Ubah Restok | its resi ([the-resi-is-a-drop-field](restock_decision.md#the-resi-is-a-drop-field)) |
| a new order, Ubah Pesanan | its resi, `lg` — it is read from while typing |
| Ubah Resi Pesanan | the same field, in its dialog |
| Kirim, a transfer | the resi's photo |
| Bayar, a debt | `FilesDropField` — several transfer slips in one box, a line each, *Tambah bukti lain* at its foot |
| Impor File Penyelesaian · Impor Pesanan | the statement — not sent until the button is pressed, so its size stands alone, with no link |
| 🔄 Terima's ongkir · Tandai Tiba's COD (2026-12-24) | the courier's slip — one photo, and on a phone the box opens the camera |

```
 several files                              a file not sent yet
┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐      ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
  [img]  transfer-bca.jpg       ✕           [▦]  Income.xlsx            ✕
         1,2 MB · Buka ↗                         1,2 MB
 ─────────────────────────────────        └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
         ☁ Tambah bukti lain
└ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
```

| | |
| --- | --- |
| never | a box per file, or a card under the box |
| refused | on the field ([a-file-is-refused-on-the-field](#a-file-is-refused-on-the-field)) |
| 🔄 under the name (2026-12-24) | the size, then *Buka ↗* — the icon says the new tab, so the words do not. The size is the picked file's own, nothing is loaded for it; a file kept before shows *Buka* alone, the server does not say its size |
| while it uploads | no × — the upload would land after it and put the file back |
| 📝 not yet, waiting to be named | Terima's broken photos · a person's picture · a team's picture · the extension's label file |
| pinned by | *Components/Inputs/FileDropField*; each form's own stories |

## the-tag-filter-stays-on-one-line

> Owner, 2026-12-23 — as understood: a tag filter with a few tags picked grew to four lines and pushed the strip apart;
> the same answer for every tag filter.

```
 shut     [🏷 (Barang kurang ×) +2                × ⌄]     hover +2: Barang rusak, Mendesak
 open     [🏷 Cari tag                            × ⌄]     the list ticks what is picked
```

| | |
| --- | --- |
| how | `features/restock/TagFilterField` — the one field under the order, product, restock and custom shipment filters |
| on a phone | the filter sheet is as wide as the screen, so there every pick is shown and wraps |
| pinned by | *Features/Restock/RestockTagFilter*: `One line, however many are picked` |

## every-ubah-tag-opens-with-its-records-card

> Owner, 2026-12-23 — as understood: Ubah Tag on the custom shipments as on the warehouse's restocks, and on every list of
> the kind.

| list | its card |
| --- | --- |
| both order lists | `OrderIdentityCard` — the resi, the courier, the status (the warehouse's own status word there) |
| products | `ProductIdentityCard` — the picture, the name, the code |
| both custom shipment lists | `CustomShipmentIdentityCard`; a reshipping's `InboundIdentityCard` |
| both restock lists | `RestockIdentityCard`, as before |

| | |
| --- | --- |
| the tags | in a card of their own, a size up, with the popup's one note |
| the cell | opens the popup too, with a + where there is room ([a-tag-cell-offers-a-plus-and-opens-its-editor](#a-tag-cell-offers-a-plus-and-opens-its-editor)) |
| amends | [the-ubah-tag-popup-shows-the-restock](restock_decision.md#the-ubah-tag-popup-shows-the-restock), which kept the card to the restock lists; [ubah-tag-is-in-every-tagged-lists-row-menu](#ubah-tag-is-in-every-tagged-lists-row-menu) |
| pinned by | *Features/Orders/OrderIdentityCard*, *Features/Products/ProductIdentityCard*; each list's *TagEdit* stories |

## who-pays-the-courier-reads-dibayar

> Owner, 2026-12-23 — as understood: *Gudang bayar* reads *Dibayar gudang*, *Kami bayar* reads *Dibayar tim*, and the same
> wherever a screen says it.

| | |
| --- | --- |
| the words | *Dibayar gudang* · *Dibayar tim* · *Tanpa ongkir* ([a-parcel-is-sent-without-freight-by-default](custom_shipment_selling_decision.md#a-parcel-is-sent-without-freight-by-default)); English *Paid by the warehouse* · *Paid by the team* |
| why *tim*, for the team itself too | the warehouse and the team read one word for one payer |
| applied | the custom shipment lists, pages, form and handover |
| pinned by | *…/Custom Shipments/List*, both sides; *…/Custom Shipments/Form/Payment* |

## a-search-marks-what-it-found

> Owner, 2026-12-24 — as understood: a searched list shows why each row is there; the matched text is marked yellow, on
> every list with a search, one list at a time.

```
 search  [⌕ beras                 × ]

 desktop  #801 · Toko Melati · JNE   · Rina    · [Beras] 5kg   ← the piece that matched, in yellow
 phone    #801 [Diminta]                         the card draws counts, not goods,
          …                                      so while the search found it by one
          ▣ [Beras] 5kg                          a line says which
```

| | |
| --- | --- |
| what is marked | every place the term sits in a value, upper and lower case alike |
| only what the search reads | each list marks the fields ITS search matches on the server, no other — a mark on any other field says a row was found by something it was not |
| the record's own number | marked whole, and only when the term is that number whole: *31* marks `#31`, never `#310` |
| a product cell | names the line that matched, by the code or the name it matched, not the first line |
| a phone card | a match it draws is marked in place; one it does not draw gets a line of its own, only while the search found it by that |
| the colour | a marker pen's yellow with dark letters, as bright in the dark — never the warning tone, which is a status |

| list | its search reads |
| --- | --- |
| restocks, both sides | the number, the resi, the order id, a product's code or name |
| transfers, both sides | the number, the resi, a product's code or name |
| custom shipments, both sides | the number, the recipient, a product's code or name — not the resi |
| returns | the order's number typed without its #, its order id, the resi, the customer's name and phone |
| batches, the warehouse's | the restock's number and its resi. ⚠ The box offers the batch's own number and its product too, and the read does not take them yet: both are marked, and the search says so (`search`, pending) |
| batches, a selling team's | nothing yet — the search is held and marked, so nothing is marked as found |
| a batch's page | Penempatan's search: the rack's code and its name |

| | |
| --- | --- |
| how | `SearchMark`; `CopyText`'s `highlight`; `ProductLinesDialog`'s `found`; `FoundProduct` on a phone card; the rules in `lib/searchHit.ts` |
| a new list | read its search on the server first, then mark those fields |
| not yet | the racks, next; every other searched list when its screen is next worked on |
| pinned by | *Components/Chrome/SearchMark*, *CopyText*, *Products/FoundProduct*, *ProductLinesDialog*; on each list and on a batch's page the story `The search marks what it found` |

## a-phones-date-filter-is-a-drawer

> Owner, 2026-12-24 — as understood: on a phone a date filter is a drawer, not a panel; the Inventaris screens already
> worked on that still open a panel change to it, and from now on it is the rule.

```
 the filter sheet                     the date's drawer, over it
┌ Filter                  × ┐        ┌ Tanggal                 × ┐
│ [👥 Semua tim          ⌄] │  tap → │ (•) Tiba  ( ) Kedaluwarsa │  only where a list has several dates
│ [⧗ Semua kedaluwarsa   ⌄] │        │ [Hari ini] [7 hari] …     │  one tap picks and closes
│ [📅 Tiba · Semua tanggal⌄]│        │ the calendar              │
└──────────── [ Selesai ] ──┘        └──────── [ Terapkan ] ─────┘
```

| | |
| --- | --- |
| the rule | every date filter on a phone, wherever it stands — in a list's filter sheet, in a section of a detail page |
| a pick | closes the date's drawer and leaves the filter sheet open under it |
| a desktop | unchanged: the panel hangs from its field |
| how | `DateRangePicker`'s `sheetOnPhone` |
| amends | [a-section-cards-filter-opens-from-the-bottom](#a-section-cards-filter-opens-from-the-bottom), which kept a list page's date out |
| applied | restocks, transfers and batches on both sides, returns, a batch's Riwayat. The custom shipment, rack and opname lists have no date filter |
| not yet | the screens outside Inventaris (orders, balance, settlement, analytic, …) — each when it is next worked on |
| pinned by | *Components/Datetime/DateRangePicker*: `On a phone, a sheet from the bottom`; *…/Batches/List/Filters* and *Pages/Selling/Products/Batches/List*: `…the dates are a drawer`; *…/Batches/Detail*: `Mobile · History` |

## a-lists-team-is-its-name-over-its-code

> Owner, 2026-12-24 — as understood, over the restock, transfer and custom shipment lists: the warehouse is no badge and
> has no icon, its text the size of the product's; under it a badge with its code, not copyable; no popover on the team;
> who made the record goes to its date.

```
 before                          now
 (⌂ Gudang Pusat)                Gudang Pusat            Dibuat
                                 [WH-01]                 24 Des 09:12
 Toko Melati  ← a popover        Toko Melati             oleh Rina
 oleh Rina                       [SL-01]
```

| | |
| --- | --- |
| the name | plain, one line, the row's own size — as the product beside it |
| the code | a small grey badge under it; it does not copy: a code is read here, never pasted anywhere |
| a route | both ends the same way, an arrow between them with room on both sides |
| who made it | under *Dibuat*, one fact with its date ([one-context-per-column-and-never-three-lines](#one-context-per-column-and-never-three-lines)) |
| this replaces | [a-from-cell-opens-the-team-and-the-person](#a-from-cell-opens-the-team-and-the-person); the warehouse's pill on the restock and transfer lists |
| not | a phone's card and a detail page, which draw the team their own way |
| applied | restocks, transfers, custom shipments and batches, both sides; the warehouse's returns |
| pinned by | *…/Restock/List/Rows*, *…/Transfers/List/Rows*, *…/Custom Shipments/List/Columns*, *…/Batches/List/Rows* |

## a-picker-of-one-kind-of-team-shows-its-code

> Owner, 2026-12-24 — as understood, on the warehouse's restock list: the picker offers selling teams only, so the kind says
> nothing; a round picture beside the name, smaller than it was but not tiny, and the team's code in the kind's place.

```
 before                              now
 ┌──┐ Toko Melati                    (TM) Toko Melati
 └──┘ [Penjualan]                         [SL-01]
```

| | |
| --- | --- |
| when | the picker offers one kind of team (`teamTypes` of one); a mixed one keeps the kind's badge |
| the option | a 28px round picture centred beside the name, the code a grey badge under the name |
| the picked one | its name alone, as before ([a-team-of-a-known-type-shows-no-badge](#a-team-of-a-known-type-shows-no-badge)) |
| how | `TeamSelect`'s `optionCode` |
| applied | the team filter of the warehouse's restock, transfer, custom shipment, return and batch lists. ⚠ The other selling-only pickers keep the kind until the owner says |
| pinned by | *Components/Teams/TeamSelect*: `Options say the code, not the type` |

## an-odd-strip-stands-its-lead-tall

> Owner, 2026-12-26 — as understood: on a phone, a summary of an odd number of cards stands its lead at the left over two
> rows, so no card is left alone; every summary of an odd count, on every page.

```
three                                  five                                   four — even, two by two
┌ Diminta      ┐ ┌ Diambil    ┐        ┌ Utang gudang ┐ ┌ Klaim      ┐        ┌ Total      ┐ ┌ Belum lunas ┐
│              │ │ 2          │        │              │ │ 0          │        │ 12         │ │ 3           │
│              │ ├ Selesai    ┤        │              │ ├ Stok baru  ┤        ├ Lunas      ┤ ├ Batal       ┤
│ 3            │ │ 9          │        │ Rp 154.000   │ │ 1          │        │ 8          │ │ 1           │
└ menunggu …   ┘ └            ┘        └ barang hil…  ┘ └            ┘        └            ┘ └             ┘
                                       ┌ Pindah rak   ┐ ┌ Produk     ┐
                                       └ 2            ┘ └ 4          ┘
```

| | |
| --- | --- |
| how | `SummaryCard`'s `tall`, given by `tallWhenOdd(count, phone)`: `"left"` on an odd count, nothing on an even one — then no card spans the row either |
| the figure | larger than the other cards', and sized to what it says: *3* at its largest, a long rupiah smaller, never cut |
| its line | may take two lines on a phone — the card has the height |
| a count that varies | is counted as drawn: a card the page leaves out for this reader is not one |
| the right instead | the batch list's expiry only — [a-phones-expiry-card-stands-tall](batches_decision.md#a-phones-expiry-card-stands-tall) |
| not | the account types' totals and Analytic's headline: their highlight moves to the card picked |
| applied | restocks, transfers, custom shipments, returns, reshipping, opname, racks, batches, printing, expenses, suppliers, Utang Piutang, an order's ledger, the accounts' report |
| pinned by | *Features/Orders/SummaryCard*: `Odd — the lead stands tall`, `Even — two by two` · each page's `Mobile` |

## a-phone-card-with-acts-is-held-for-them

> Owner, 2026-12-26 — as understood: on a phone the acts of a card open by holding it, said first on the selling lists, then
> on the racks and the batches.

```
👆 Ketuk kartu untuk membuka, tahan untuk aksi      ← only for whoever has an act
┌ A-01-1  Aisle A bawah               ┐
│ [3 produk] [25 pcs]                 │        a tap opens the rack
└─────────────────────────────────────┘        a hold opens  Ubah · Hapus  from the bottom
```

| | |
| --- | --- |
| a desktop | unchanged: the row's ⋯ |
| how | `useHold` on the card, `RowMenuSheet` beside it, `HoldHint` over the list |
| no act | no hold and no line — staff, a monitor |
| a list whose cards are picked | keeps `PickAllLine`, whose tap is the pick |
| applied | the selling restocks, transfers and custom shipments; the racks, a rack's goods; both batch lists; 2026-12-31 Stok Ditemukan ([a-phones-found-card-opens-to-be-decided](found_stock_decision.md#a-phones-found-card-opens-to-be-decided)) and Retur ([a-phones-return-card-is-held-for-terima](returns_decision.md#a-phones-return-card-is-held-for-terima)) |
| not yet | a phone block that still draws ⋯ (`RowMenuButton`) takes this when its screen is next worked on |
| pinned by | *Components/Chrome/HoldHint* · each list's `Mobile` or `Row Menu` |

## a-movement-names-and-opens-its-record

> Owner, 2026-12-26 — as understood: a line of a stock history reads *Restok #503*, *Order #88*, *Transfer #12*, and opens it.

```
Tanggal        Kegiatan                       Tim        Perubahan
9 Jun 10:00    [Terima]  Restok #503 ›        Melati           +12
8 Jun 16:20    [Pesanan] Order #88 ›          Melati            −2
```

| | |
| --- | --- |
| how | `features/inventory/RecordLink`, drawn by `MovementTable` from a row's `record` |
| ⚠ today | the ledger's read does not carry the record yet, so no line names one — said by each page's mark `record` |
| applied | a rack's page, a batch's page, the selling team's batch page |
| pinned by | *Pages/Warehouse/Inventories/Racks/Detail/History*, *…/Batches/Detail/History* |

## a-search-alone-has-no-reset

> Owner, 2026-12-26 — as understood: a strip whose only filter is its search needs no Reset.

```
[⌕ Cari kode atau nama                                            ×]      its own × empties it
```

| | |
| --- | --- |
| why | Reset would do what the × in the box does, beside it |
| with a second filter | Reset is back, at the strip's end ([a-list-search-fills-the-strip-and-reset-ends-it](#a-list-search-fills-the-strip-and-reset-ends-it)) |
| applied | the racks; the racks of a count |
| pinned by | *Pages/Warehouse/Inventories/Racks/List*: `Default` |

---

## the-workspace-is-a-window-in-the-middle

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-30): *"when there many team, its chaos, hard to find team, propose me new design"*, then, shown four mocks on the live sidebar (`D:/hermes/profiles/revamp_dev/accepts/q_team_switcher/` — A a search-first panel under the card with the recent teams and type groups; B today's panel, only grouped; C a *Ganti Tim* window in the middle; and today's panel holding 24 teams, six rows in sight, in the order they were joined): *"C"* — **against my recommendation** (A, which kept the panel under the card).
>
> **Follow-up 1** (same chat, 2026-12-30), shown three mocks of Root's window (`r01`–`r04` in the same folder — A two tabs, B one list with *Semua tim* under *Tim saya*, C *Semua tim* only while typing): *"A"*, as recommended.
>
> **Follow-up 2** (same chat, 2026-12-30, after the window was built and accepted): *"team switcher popup maybe contain many team, it should paginated"* — shown three mocks on the built window (`D:/hermes/profiles/revamp_dev/accepts/q_team_switcher_pages/` — A one pager at the window's foot, 24 a page, the groups kept inside the page; B a pager per type group on its heading, 12 a page; C one type at a time, no *Semua* chip): *"B"* — **against my recommendation** (A).

**The verdict.** On the desktop the team card opens a **window in the middle of the screen**, *Ganti Tim*, instead of a panel under the card: a search box at the top with the cursor in it, chips that narrow the teams to one type (with their counts), the teams used last, then every team grouped by type, A–Z, three to a row.

```mermaid
flowchart TB
  K["the team card · the collapsed avatar · Ctrl K"] --> W["Ganti Tim — a window in the middle, the page dimmed"]
  W --> S["a search box on top, the cursor in it"]
  W --> C["chips — Semua · Warehouse · Selling, with counts"]
  W --> R["Terakhir dipakai — the teams picked last"]
  W --> G["Warehouse · n, Selling · n — A–Z, three to a row"]
  G --> P["a pick — the app reloads into that team, as today"]
```

```
┌ Ganti Tim ─────────────────────────────────────────────── × ┐
│ [⌕ Cari tim…                                       Ctrl K ] │
│ (Semua 24) (Warehouse 5) (Selling 19)                       │
│ Terakhir dipakai                                            │
│  TM Toko Melati ✓     GP Gudang Pusat     TK Toko Kamboja   │
│ Warehouse · 5                                               │
│  GB Gudang Blitar     GC Gudang Cabang    GM Gudang Malang  │
│ Selling · 19                                                │
│  TA Toko Anggrek      TA Toko Asoka       TB Toko Bougenv…  │
└─────────────────────────────────────────────────────────────┘
```

**The spec.**

| | |
| --- | --- |
| who | everybody on the desktop, with the sidebar open or collapsed |
| opens from | the team card (the collapsed sidebar's avatar too), and **Ctrl K** anywhere in the app, as drawn |
| the window | centred over the dimmed page, about 760px wide; title *Ganti Tim* and a ×; the list scrolls inside it |
| the search | one box at the top, the cursor already in it; typing narrows every group at once (your own teams in the browser, as today). ⚠ *My spec:* ↑ ↓ light a row and Enter picks it |
| the chips | *Semua* (the default) and one per team type, each with its count; one chip on at a time. ⚠ *My spec:* a type you have no team of gets no chip |
| *Terakhir dipakai* | ⚠ *My spec:* the last 4 teams picked, newest first, remembered in this browser (no server change); hidden while a search is typed or a type chip is on |
| the groups | one per team type, its count in the heading, A–Z inside, three to a row |
| paging | **each type group pages on its own** (follow-up 2): a `GrowingPager compact` ‹ [n] › at the right end of the group's heading line, **12 teams a page** — four rows of three ([a-dialog-pager-is-one-number](#a-dialog-pager-is-one-number): still on screen on one page, ‹ [1] › with both arrows off). On the open tab, *Tim saya* pages in the browser (the memberships are already loaded), *Semua tim* reads each group's page from the server. ⚠ *My spec:* a typed search, a chip or a tab change takes every group back to page 1; *Terakhir dipakai* is not paged (four at most); ↑ ↓ walk the rows on screen; the phone pages the same, one team to a row |
| a row | the team's avatar and name — no type badge, the group says it; the current team ✓; a long name cut with … |
| a pick | unchanged — the app reloads into that team and lands on Beranda (`TeamContext.selectTeam`, kept in #178) |
| closing | a pick, the ×, a click on the dimmed page, or Escape. ⚠ *My spec:* with text typed, Escape clears the search first and a second Escape closes |
| the phone | ⚠ *My reading:* the bubble still opens the bottom drawer, 75% of the screen ([the-phone-opens-its-panels-from-the-bottom](#the-phone-opens-its-panels-from-the-bottom), [the-phone-workspace-keeps-its-size](#the-phone-workspace-keeps-its-size)); its content follows the window's — the search, the chips, *Terakhir dipakai*, the groups — one team to a row |
| Root, the Administrator and the admin team | **two tabs under the title, *Tim saya · n* and *Semua tim · n*** (owner, follow-up 1 below). *Tim saya* opens first. The search, the chips and the groups work on the open tab; *Semua tim* (every team they are not in — [the-switcher-offers-every-team](../../business/user/context_decision.md#the-switcher-offers-every-team)) is searched on the server, each type group paged on its own (*paging* row). ⚠ *My spec:* *Terakhir dipakai* sits on *Tim saya* and may hold a team from *Semua tim*; a member sees no tabs |
| test ids | `team-switcher` (the card), `team-option-<id>` on every row and `team-search` on the top box are kept; ⚠ the panel's `team-switcher-panel` becomes `team-switcher-window`; new `team-tab-mine` / `team-tab-all`, `team-chip-<all\|warehouse\|selling\|…>`, `team-group-<type>`, `team-recent`, and a pager per group `team-pager-<type>` (`-prev` / `-next`; follow-up 2 — `team-more` goes); `team-section-*`, `team-search-mine` and `team-search-all` go — the tester updates the switcher specs |
| what is given up | the card opening in place (the window covers and dims the page), and the search icon on each heading |

**What it amends.** It supersedes [the-workspace-opens-under-its-card](#superseded-the-workspace-opens-under-its-card) (the panel under the card) and [the-workspace-search-opens-under-its-heading](#superseded-the-workspace-search-opens-under-its-heading) (the search under each heading), and with it the already-replaced [the-workspace-search-goes-back-by-a-chevron](#superseded-the-workspace-search-goes-back-by-a-chevron). It reverses the *search* row of [the-workspace-searches-one-section](#the-workspace-searches-one-section) and the Root row of [the-workspace-search-follows-access](#the-workspace-search-follows-access); their other rows stand (no *Bukan anggota* badge; access decides who has *Semua tim*). The phone drawer's content row of [the-phone-opens-its-panels-from-the-bottom](#the-phone-opens-its-panels-from-the-bottom) follows the ⚠ reading above.

**What it does NOT settle.**
1. The window is a new screen part: its Storybook screenshots (1440 and 390) are shown before the slice ships.

⛔ **Not built.** Today `layouts/TeamSwitcher.tsx` opens a `Popover` under the card (`panel="below"`, `"right"` when collapsed) with the search under each heading. The build turns its desktop branch into the window, adds the type chips, the recent teams and Ctrl K, the two tabs for Root, the Administrator and the admin team, re-lays the phone drawer's content, and updates its stories (`Layouts/TeamSwitcher`, `Layouts/Desktop/Sidebar/Workspace`) and the code comments naming the superseded entries. Frontend only.

✅ **Built 2026-12-30 (#567, card t_cb79264b — the tester tests it next).** `layouts/TeamSwitcher.tsx`: the desktop card and the collapsed avatar open a `Dialog` in the middle of the screen (the theme's default, [a-dialog-opens-in-the-middle](#a-dialog-opens-in-the-middle)), at most 760px wide, the page dimmed (`team-switcher-window`) — the search (`team-search`, the cursor put there by `initialFocusEl`, a *Ctrl K* hint at its end, an × once typed), `FilterChips` (`team-chip-all`, `team-chip-<type key>`), *Terakhir dipakai* (`team-recent`), a group per type (`team-group-<type key>`, its count in the heading) and `team-option-<id>` rows three to a row, no type badge, the current one ✓; Root, the Administrator and the admin team get `Tabs` (`team-tab-mine` / `team-tab-all`). The arithmetic (groups, chips, counts, the recent list) is `layouts/teamSwitcherModel.ts`, unit-tested. *Semua tim* reads `useTeamSearch` once per team type — TeamList with `team_type`, sorted by name, 15 a page, grown a page per type by *Tampilkan Lebih Banyak* (`team-more`); the admin team asks only the warehouse and selling types, so its narrowing is the server's now. Ctrl K is a keydown listener on the window, heard in a field too. The phone's drawer holds the same content, one team to a row. ⚠ *My spec* (build defaults): the window keeps the height it reached while open — a search never shrinks it — and a short list is not padded out to [a-picker-dialog-keeps-its-height](#a-picker-dialog-keeps-its-height)'s 48rem; a tab holding ONE type gets no chip row (*Semua* and the type would list the same); the typed text stays when the tab changes, the chip goes back to *Semua*; the tabs' counts are unsearched, the chips' and the groups' follow the search; ↑ ↓ walk the rows in reading order, Enter picks the lit one (the first hit while something is typed); on the phone the drawer itself takes the focus on opening, not the search (the keyboard would cover the list) nor its × (it would wear its ring), and the chips scroll sideways in one row; *Terakhir dipakai* is kept per person (the key ends in their id) and drops a team they left or no longer reach; its rows are `team-recent-option-<id>`, so `team-option-<id>` stays one row per team — its group's — and a test clicking it straight after opening never finds two; *Semua tim*'s count takes the person's own teams that the search matches by NAME off the server's count — one too many only when a membership matches by its team code alone and its type is not read whole. Stories: *Layouts/TeamSwitcher* (rewritten), *Layouts/Desktop/Sidebar/Workspace*, *Layouts/Desktop/AppShell* (three window stories), *Layouts/Mobile/AppShell* (*The Workspace Drawer With Many Teams*).

🔄 *(2026-12-30, owner A in revamp_dev's Telegram chat)* **The design is accepted as built.** Shown the four Storybook pictures of the built window (`D:/hermes/profiles/revamp_dev/accepts/567/`: a member in 24 teams at rest; the same person typing "ma"; Root on *Semua tim* with *Tim saya · 2* / *Semua tim · 123* and a page of 15 under *Tampilkan Lebih Banyak*; the phone's 75% drawer, one team a row), he answered A to *accept the Ganti Tim window as drawn* (B: change one point · C: more pictures). Tested green by #567's report `e2e_report/tester/20261230-1611-567-team-switcher-window.md`.

🔄 *(2026-12-30, owner B in revamp_dev's desktop chat, against my A — follow-up 2)* **Each type group pages on its own** — the *paging* row above. It replaces the built *Tampilkan Lebih Banyak* (`team-more`, 15 a page per type), which broke [a-dialog-pager-is-one-number](#a-dialog-pager-is-one-number) (my spec's slip), and gives *Tim saya* the pager it lacked. Everything else in the window stays as accepted. ⛔ **Not built** — backlog #572 (card t_7f13c544).

✅ **Built 2026-12-30 (#572, card t_7f13c544 — the tester tests it next).** `layouts/TeamSwitcher.tsx`: every type group, on both tabs, on the desktop and the phone, carries a `GrowingPager compact` at the right end of its heading line (`team-pager-<type key>`, with its `-prev` / `-next` / `-page-<n>`), 12 teams a page (`TEAMS_PER_PAGE`, `layouts/teamSwitcherModel.ts`) — on screen on one page too, ‹ [1] › with both arrows off; a step moves that group alone. *Tim saya* pages in the browser (`mineView` → `pageOf`, unit-tested); *Semua tim* reads ONE server page per type (`useTeamSearch` with `pages` and `pageSize` 12 — one TeamList call per step of a pager, each page its own cache entry, the rows shown held while the next page lands). *Tampilkan Lebih Banyak* (`team-more`, `shell.moreTeams`) is gone. ⚠ *My spec* (build defaults): the window opens with every group on page 1, even when the current team sits on a later page (its ✓ shows under *Terakhir dipakai*); a typed search, a chip or a tab change takes every group back to page 1; *Terakhir dipakai* is not paged; ↑ ↓ walk the rows on screen, and a step of a pager puts the light where a search puts it (none at rest, the first row while something is typed); the window keeps the height it reached, as built; a page of *Semua tim* is the server's page of 12 less the person's own teams on it (TeamList cannot leave them out), so it can hold fewer than 12 — the pager follows the server's count, › waits while the next page loads, and a later page holding only their own teams stays drawn with its pager, the way back. Stories: *Layouts/TeamSwitcher* (*A Member On Sellings Second Page*, *A One Page Group*, *Root On All Teams Second Page*, *All Teams Pages Each Type On Its Own*, *My Teams Page Each Group In The Browser*, *A One Page Group Keeps Its Pager*, *A Search Or A Chip Takes Every Group Back To Page 1*, *A Tab Change Takes Every Group Back To Page 1*, *The Arrows Walk The Rows On Screen*), *Layouts/Desktop/AppShell* (*The Workspace Window On A Groups Second Page*), *Layouts/Mobile/AppShell* (*The Workspace Drawer With Many Teams*).

✅ **Built 2026-12-30 (#573, card t_a80a48bf — the tester tests it next).** `layouts/TeamSwitcher.tsx`: in the desktop window a step of a group's pager (‹ / ›) puts the cursor back in the search, as a chip and a tab already did (`onPage` focuses the input), so ↑ ↓ Enter work on the new page with no click on the search — the gap #572's tester saw (*Seen while testing*, `e2e_report/tester/20261230-1942-572-team-switcher-pages.md`). The phone's drawer leaves the focus where it is, as on opening (a field taking the focus would open the keyboard over the list). No test-id change. Stories: *Layouts/TeamSwitcher* — *A Pager Step Puts The Cursor Back In The Search* and *On The Phone A Pager Step Leaves The Search Alone* (new); *The Arrows Walk The Rows On Screen* no longer clicks the search after the step.

## a-phones-statuses-are-pills-on-many-rows

> Owner, 2027-01-02 — as understood, on the selling order list after the warehouse's restock list: on a phone the statuses
> break onto more lines, they do not scroll to the right; then the sub tabs in the same look, and the same on the warehouse's
> custom shipments.

```
before   Semua Status · Proses Gudang · Dikirim · Sel→        five of nine in sight
now      (≡ Semua) (🏭 Proses Gudang) (🚚 Dikirim)
         (✓ Selesai) (⚠ Bermasalah) (▣ Hilang) …              every one in sight
```

| | |
| --- | --- |
| how | `SectionNav compact wrap select`, each status with its icon, the picked one solid |
| sub tabs | the same pills, a line over them |
| a desktop | tabs on one row, as before |
| applied | the restock lists ([the-phones-restock-list-is-compact](restock_decision.md#the-phones-restock-list-is-compact)), the transfers, the selling custom shipments, the order lists, *Kirim Paket* |

## the-all-tab-reads-semua

> Owner, 2027-01-02 — as understood: *Semua Status* becomes *Semua*, and so on the other lists.

The row is the status row, so the word said it twice. On *Pesanan*, *Restok* and *Transfer Stok*; the lists that read
*Semua* already are unchanged.

## a-status-tabs-figures-copy-as-bare-numbers

> Owner, 2027-01-02 — as understood: on a status tab the statistics' values copy, without formatting; the same on the
> restock and transfer lists.

```
┌ Nilai transaksi ─────┐
│ Rp 1.175.000 ⧉       │  →  1175000        what a sheet reads as a number
│ barang + ongkir      │
└──────────────────────┘
```

| | |
| --- | --- |
| what is copied | the figure to the places the screen shows, no *Rp*, no dots, no unit: `1175000`, `45`, `1.4` |
| where | the cards of a status tab, and the amounts in a window a card opens (the order list's figures, the restock list's *Rincian*) |
| not on *Semua* | its cards are piles with a short value (*Rp 1,6jt*) — copied, that is not the figure |
| an unknown figure | a dash, and nothing to copy |
| the code | `rupiahToCopy` (`lib/money.ts`), `SummaryCard`'s `copy` |
| pinned by | *Pages/Selling/Orders/List/Statistics*, *Pages/Selling/Inventories/Restock/List/Statistics*, *Pages/Selling/Inventories/Transfers/List/Statistics* |
