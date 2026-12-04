# Decisions — the shop screens

The owner's decisions about **`/shops`** (a selling team's marketplace storefronts) and **`/shops/:id`** (one shop and
who works on it). **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md).

| decision | what it decided |
| --- | --- |
| [the-shop-screens-follow-the-screen-rules](#the-shop-screens-follow-the-screen-rules) | the shops list and a shop's page are rebuilt on the every-screen rules — the supplier screens' shape; Delete joins Edit on the shop's page |
| [the-primary-cs-is-a-column-and-changes-from-the-actions](#the-primary-cs-is-a-column-and-changes-from-the-actions) | the list gives each shop's primary CS its own column — *Belum ada CS utama* in words when there is none — and **Ganti CS Utama** (or **Pilih CS Utama**) is in the row's ⋯, after Ubah and Hapus: a dialog of the shop's granted users |
| [the-shops-filter-by-marketplace-and-primary-cs-ahead-of-the-contract](#the-shops-filter-by-marketplace-and-primary-cs-ahead-of-the-contract) | the list filters by **marketplace**, by **CS utama** and by the tick **Belum ada CS utama** — each held in the URL and marked ⚠, not sent until ShopListFilter can carry them |
| [a-shops-page-is-two-panels-detail-and-access](#a-shops-page-is-two-panels-detail-and-access) | a shop's page is two panels, **Detail Toko** (code, marketplace, primary CS, description as a tight list) and **Pengguna dengan Akses**, side by side from lg |
| [a-teams-member-picker-shows-its-members-at-once](#a-teams-member-picker-shows-its-members-at-once) | the access panel's user picker shows the team's members on a click, nothing typed — every team-scoped UserSelect; the everyone-search keeps its 2 characters |
| [the-access-panel-is-a-plain-list](#the-access-panel-is-a-plain-list) | the people with access are a plain list — a row each, a line between — and the primary's badge reads **Utama** |
| [the-withdrawal-account-sits-under-the-details](#the-withdrawal-account-sits-under-the-details) | **Akun Penarikan** is a card under Detail Toko — the account this shop withdraws into, or a link to the accounts when there is none |
| [make-primary-confirms-first](#make-primary-confirms-first) | ☆ Jadikan Utama on the access panel asks first, naming who the primary moves from and to |
| [open-and-closed-shops-are-tabs](#open-and-closed-shops-are-tabs) | the list's status filter (*Toko buka · Toko ditutup · Semua toko*) becomes tabs above the table — **Buka** (default) · **Ditutup** · **Semua**, each with its count |
| [the-primary-cs-reads-the-same-everywhere](#the-primary-cs-reads-the-same-everywhere) | one badge word **Utama**, one *Belum ada CS utama* opening every none, the plain name in the list and the avatar row in the pickers, one shared make-primary write — both ways to change it stay |
| [the-shop-page-has-the-order-pages-section-nav](#the-shop-page-has-the-order-pages-section-nav) | the shop's page gets the order page's left section nav (chips on a phone) BESIDE its two panels — Detail Toko · Akun Penarikan · Akses · Aktivitas — and an *Aktivitas Toko* card of shortcuts to the shop's orders, statement rows and imports |
| [the-withdrawal-account-is-set-from-the-shop-side](#the-withdrawal-account-is-set-from-the-shop-side) | a shop's withdrawal account is set from the Shops list's row menu and the shop page's Akun Penarikan card — one centred dialog over FinancialAccountShopSet |
| [a-shops-account-is-called-akun-toko](#a-shops-account-is-called-akun-toko) | the account a shop's withdrawals land in is named **Akun Toko** (Shop Account) on every screen — words only |

## the-shop-screens-follow-the-screen-rules

> Owner, in chat (2026-10-16): *"sekarang untuk toko normalisasi dengan keputusan tampilanku sebelumnya"* — after the
> screens got their first stories (`Pages/Shops/Shops`, `Pages/Shops/ShopDetail`) and showed the old shape.

```mermaid
flowchart LR
  subgraph "the list — /shops"
    H["Toko + team + subtitle · ＋ Toko Baru"] --> F["FilterBar: the search, its icon and ×"]
    F --> T["Nama ↕ · Kode ↕ · Marketplace · Ubah, Hapus — a row that lights up and opens"]
    T --> P["GrowingPager"]
  end
  subgraph "a shop — /shops/ID"
    N["← Kembali · the name + marketplace · Ubah, Hapus"] --> M["code · description, under the name"]
    M --> U["Pengguna dengan Akses — its own card"]
  end
```

| | before | now — and the rule |
| --- | --- | --- |
| the list's header | the title alone, New Shop with no icon | title, team and a subtitle as one block; ＋ Toko Baru — its ＋ alone on a phone ([a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon), [an-action-button-carries-its-icon](context_decision.md#an-action-button-carries-its-icon)) |
| the search | a bare input | the shared `FilterBar` and `FilterSearch` — its icon, its ×, Hapus Filter ([a-phone-filters-from-a-sheet](context_decision.md#a-phone-filters-from-a-sheet), [every-filter-clears-from-its-own-x](context_decision.md#every-filter-clears-from-its-own-x)); still in the URL ([a-lists-filters-live-in-the-url](context_decision.md#a-lists-filters-live-in-the-url)) |
| the order | none | **Nama** and **Kode** sort from their headings — the two `ShopList` can order by, A to Z first; newest first when none is picked ([a-table-sorts-from-its-headings](context_decision.md#a-table-sorts-from-its-headings)); the sort is in the URL too |
| a row | only the name was a link; ✎ and 🗑 icons | the whole row opens the shop and lights up ([a-table-row-lights-up](context_decision.md#a-table-row-lights-up)); **Ubah** and **Hapus**, labelled with their icons |
| no primary CS | an orange badge | the same badge in the **warning** role — a status, never a hue. 🔄 Since then the words *Belum ada CS utama* in its own column, no badge ([the-primary-cs-is-a-column-and-changes-from-the-actions](#the-primary-cs-is-a-column-and-changes-from-the-actions)) |
| a phone | the desktop table, squeezed | a block per shop: the name, then the code and marketplace, Ubah and Hapus at its foot ([a-phone-reads-each-line-as-a-block](context_decision.md#a-phone-reads-each-line-as-a-block)) |
| loading · empty | a spinner · a grey line | the list's shape, then the rows fading in · an `EmptyHint` — add a shop, or clear the search ([motion-is-small-quick-and-shared](context_decision.md#motion-is-small-quick-and-shared), [an-empty-list-shows-a-hint](context_decision.md#an-empty-list-shows-a-hint)) |
| the pager | `Pagination` | `GrowingPager` ([every-list-pages-with-the-growing-pager](context_decision.md#every-list-pages-with-the-growing-pager)) |
| the form | no placeholders | an example in every typed field — *Contoh: Melati Official*, *Contoh: MEL-SHP* ([every-form-field-shows-an-example](context_decision.md#every-form-field-shows-an-example)); the description a three-row `Textarea` ([chakra-first-whenever-it-has-the-component](context_decision.md#chakra-first-whenever-it-has-the-component)) — missed in the first pass, the owner caught it |
| a shop's header | *Detail Toko* over a card of uppercase labels | the shop's **name** is the page's title, its marketplace beside it, Ubah · **Hapus** on the row (icons on a phone), its code and description on one line under it. 🔄 Since then the Detail Toko panel beside the access panel ([a-shops-page-is-two-panels-detail-and-access](#a-shops-page-is-two-panels-detail-and-access)) |
| Delete on the shop's page | absent | present, confirmed, back to the list — a phone's list block opens the page, so the page is where a phone deletes |
| who works on it | a section inside a card | its **own card**, titled and described ([never a card inside a card](../../../CLAUDE.md)); the no-primary warning an alert in the warning role; an empty list a hint; the first load its shape; a row that lights up; on a phone the picker and Tambah stack |

- The test ids the e2e reach for are kept: `shop-row-<code>`, `open-shop-<code>`, `edit-<code>`, `delete-<code>`,
  `shop-no-primary-<code>`, `shop-detail-name`, `shop-no-primary`, `shop-users-empty`. The e2e's list wait accepts the
  empty hint, since an empty list draws no table.
- The stories pin each rule: `Pages/Shops/Shops` (26 with the detail's) — the sort, the row, the phone blocks, the hint
  and its Clear, the URL; `Pages/Shops/ShopDetail` — the header, Delete, the primary CS, the first grant.

## the-primary-cs-is-a-column-and-changes-from-the-actions

> Owner, in chat (2026-10-16): *"kasih cs utamanya di bawah toko, dan ada aksi untuk mengubahnya"* — after reading the
> shop context and asking what the primary CS is for: the person an imported statement's rows with no order are
> counted for ([user-id-is-the-orders-creator-else-the-shops-primary-cs](../../business/settlement/settlement_importer_decision.md#user-id-is-the-orders-creator-else-the-shops-primary-cs)),
> and a shop with none cannot import ([a-shop-with-no-primary-cs-cannot-import](../../business/settlement/settlement_importer_decision.md#a-shop-with-no-primary-cs-cannot-import)).
> Then, on the first build: *"tidak perlu badge cuma teks untuk belum ada cs utama · atau jadi kolom saja karena masih
> luas juga, gantinya taruh di aksi"*, and then *"pilih cs di ellipsis"*.

```mermaid
flowchart LR
  R["a shop's row — Nama · Kode · Marketplace · CS utama · Ubah, Hapus, and the ⋯ with Ganti CS Utama"] --> D["Ganti CS Utama — the shop's granted users, the current one marked"]
  D -->|"another picked, Simpan"| S["ShopUserSetPrimary — the column names the new one"]
  N["no primary — the words Belum ada CS utama, and Pilih CS Utama in the ⋯"] --> D
  D -->|"nobody granted"| H["a hint, and Buka Toko — access is given on the shop's page"]
```

| | |
| --- | --- |
| where | its **own column**, *CS utama*, after Marketplace — the table has the room. On a phone, a line of the shop's block under its code and marketplace — the **name alone**, *Ani Rahayu*, with no *CS utama ·* before it (owner: *"di mobile tidak perlu ada teks cs utama di sebelum cs"*) |
| the cell | the person's **name** (the username when there is no name). A shop with none: the words *Belum ada CS utama* in the **warning** role — text, not a badge |
| the action | **Ganti CS Utama** — **Pilih CS Utama** on a shop with none — a menu item with its icon in the row's **⋯**, which follows Ubah and Hapus. Those two stay labelled buttons on the row. On a phone the same three at the block's foot |
| the dialog | *Ganti CS Utama* or *Pilih CS Utama*, the shop's name under it, one line on what the choice is for, then the shop's **granted users** as radio cards (`UserItem`), the current one badged *Saat ini*. **Simpan** waits for a different pick |
| who can be picked | only the shop's granted users — [the-primary-cs-is-a-flag-on-a-grant](../../business/shop/context_decision.md#the-primary-cs-is-a-flag-on-a-grant): a primary is never someone without a grant, and `ShopUserSetPrimary` refuses one |
| nobody granted | no one to offer: an `EmptyHint` saying access is given on the shop's page, the first grant becoming the primary there, with **Buka Toko**; no Simpan |
| the reads | the page's primary CS ids named with one `UserByIDs` (`useActors`); the dialog reads `ShopUserList` + `UserByIDs` (`useShopUsers`). No API change |
| the write | `ShopUserSetPrimary`, invalidating `shops` — the list and the shop's page both re-read |
| tried first | the name's second line, *CS utama · Ani Rahayu* with a small **Ganti** beside it, and the warning badge there — reversed the same day for the column, the action among the row's, and words instead of the badge · then **Ganti CS** as a third labelled button before Ubah — moved into the ⋯ the same day |

- **A wrong sentence corrected on the way.** The shop page's *Pengguna dengan Akses* card said *"CS utama yang
  mengimpor laporannya"* — the primary CS is not who imports, but who the no-order rows are counted for. It now says
  so, in both languages.
- Not gated by role, like Ubah and Hapus on the same row: the server refuses a CS (`ShopUserSetPrimary` is owner, admin
  and up), and the list hides none of its actions by role yet.
- Stories: `AShopWithNoPrimaryCsSaysSo` (words, not a badge), `ThePrimaryCsHasItsOwnColumn`, `ChangeMovesThePrimaryCs`,
  `NobodyToChooseOpensTheShop`; the phone story checks the action is in the block.

🔄 *(2026-12-01, owner *"B"*)* *The cell* is no longer the name alone: the primary CS is drawn with `UserItem` (avatar, name, @username), in the table and on a phone — [the-primary-cs-reads-the-same-everywhere](#the-primary-cs-reads-the-same-everywhere)'s 🔄 line. The dialog's *Saat ini* became *Utama* there too.

✅ **Built 2026-12-01** (#201) — *the cell* draws the primary CS with `UserItem` (avatar, name, @username), in the table and on a phone; the none stays the warning words — [the-primary-cs-reads-the-same-everywhere](#the-primary-cs-reads-the-same-everywhere)'s ✅ line.

## the-shops-filter-by-marketplace-and-primary-cs-ahead-of-the-contract

> Owner, in chat (2026-10-16), asked what the list can filter by — only the search — and what the contract lacks:
> *"oke tambahkan dengan warning, filter mp, cs utama sama belum ada cs bisa jadi satu?"*, *"oke kita buat begitu"* to
> one CS filter — then, on the build, *"bedakan belum ada csnya"*: *Belum ada CS utama* is a filter of its own, and
> *"pakai panel untuk checkbox"*: its tick sits in a Filter panel.

```mermaid
flowchart LR
  S["the search — sent, as before"] --> L["ShopList"]
  M["Marketplace ▾ ⚠1"] -.->|"held in the URL, not sent"| X["ShopListFilter has only q"]
  C["CS utama ▾ ⚠2 — the primaries"] -.->|"held in the URL, not sent"| X
  N["Filter ⌄ ⚠3 — the panel: ☐ Belum ada CS utama"] -.->|"held in the URL, not sent"| X
  C <-->|"setting one lifts the other"| N
```

| | |
| --- | --- |
| the strip | the search, then **Marketplace**, **CS utama** and the **Filter** panel, each with its ⚠ number and its own ×; *Hapus filter* clears all four; on a phone the three move into the Filter sheet |
| marketplace | `MarketplaceSelect`, a plain list (static and small) — `market=` in the URL, the orders list's key |
| CS utama | `PersonFilterSelect`, the people only — `cs=<id>` in the URL |
| its people | the people who are a primary CS on one of this team's shops, A to Z — [a-who-filter-lists-the-people-on-its-rows](../../business/user/context_decision.md#a-who-filter-lists-the-people-on-its-rows): the list's own service answers (`useShopPrimaries` reads the team's shops, the shop picker's page of 100), never the team's member list. A user granted but nobody's primary is not offered |
| Belum ada CS utama | its own `Checkbox`, in a **Filter panel** (`ShopOptionsFilter`) — `nocs=1` in the URL. The shops that cannot import, asked for apart from any person |
| the panel | the accounts list's shape ([operational-and-archived-share-one-filter-panel](financial_accounts_decision.md#superseded-operational-and-archived-share-one-filter-panel)): *Filter* with its icon, counting the ticks that are on. While one is, the trigger is in the main tone and an **×** attached to it turns every tick off without opening it ([every-filter-clears-from-its-own-x](context_decision.md#every-filter-clears-from-its-own-x)); the ⚠ beside it. On a phone the tick stands in the Filter sheet as it is |
| the two together | they cannot both hold (a shop with no primary has no Ani), so **ticking it lifts the person, and picking a person lifts the tick** |
| ⚠ not sent | all three are `dropped` (`pages/shops/pending.ts`): the pick is kept, every shop is still listed. A paged list cannot be narrowed on screen without missing the other pages' shops. The summary strip at the top names them |
| what the contract needs | `ShopListFilter` — a `marketplace`, a `primary_user_id`, and a way to ask for the shops with none. The API is frozen, so it is not asked here |
| two marketplace pickers on one page | the filter's and the New Shop form's — the filter's trigger is `shops-marketplace-select` (a `testId` prop on `MarketplaceSelect`), so the form's `marketplace-select` and every e2e that reaches it are unchanged |
| tried first | *Belum ada CS utama* as the CS filter's first answer (`cs=0`), on the argument that "nobody" and "Ani" answer one question — built, and reversed the same day for a tick of its own · then that tick on the strip itself — moved into a Filter panel the same day |

- Stories: `TheNewFiltersAreHeldButNotSentYet`, `ThePrimaryFilterOffersThePrimaries`, `NoPrimaryCsIsATickInThePanel`,
  `TheNewFiltersComeBackFromTheUrl`.
- ⚠ It is the third copy of a filter panel — the accounts list's `AccountOptionsFilter` (which has no × yet) and the
  supplier figures' `SupplierRangeFilter` are the others. A shared one in `components/chrome/` is the next step when the
  owner wants it.

## a-shops-page-is-two-panels-detail-and-access

> Owner, in chat (2026-10-16): *"untuk toko taruh detail di atas"* — asked what data there is, then *"yang sekarang
> saja, tapi ui kurang"*, and on the first build *"space terlalu banyak, coba jadi 2 panel, detail dan akses"*, then
> *"detail terlalu kecil"* — and later *"di detail tidak perlu ada cs utama, di atas tidak perlu marketplace"*.

```mermaid
flowchart LR
  H["← Kembali · the name · Ubah, Hapus"] --> P{"from lg"}
  P -->|"side by side, half and half"| D["Detail Toko — Kode, Marketplace, Deskripsi"]
  P -->|"side by side, half and half"| A["Pengguna dengan Akses — the picker and the table"]
  P -->|"narrower — stacked"| S["Detail Toko, then Pengguna dengan Akses"]
```

| | |
| --- | --- |
| the panels | **Detail Toko** and **Pengguna dengan Akses**, two cards side by side from `lg`, **half and half**; stacked below `lg`, the detail first. Neither inside the other |
| Detail Toko | the data the page already had: **Kode** (copyable), **Marketplace**, **Deskripsi** (`—` when empty, wrapping in its value). 🔄 *CS utama* was a row too, until *"di detail tidak perlu ada cs utama"* — the access panel beside it marks the primary |
| the title | the shop's **name alone** — the marketplace badge beside it went (*"di atas tidak perlu marketplace"*): Detail Toko says it |
| its shape | a label · value list at the body's own size — Chakra's `DataList`, horizontal, `md`, one line per fact ([chakra-first-whenever-it-has-the-component](context_decision.md#chakra-first-whenever-it-has-the-component)) |
| what it replaced | the code and description as one muted line under the name |
| not shown | what the contract could add without a change — users granted, the withdrawal account, orders by status, the last import — the owner chose *"yang sekarang saja"* |
| tried first | a full-width Detail card above the access card, its facts in a 2–3 column grid (the order page's `Fact`) — too much space, the same day · then the two panels at 2 : 3 with the list at `sm` — the detail too small, the same day |

- Stories: `TheShopsFields` (each fact in the card), `DetailAndAccessAreTwoPanels`, `MakePrimaryMovesTheBadge` (the
  card names the new primary too), `NoPrimaryCsSaysSo`, and the phone story checks the two stack.

🔄 *(2026-12-01, owner *"B"*)* Detail Toko gains a *URL Toko* line between Marketplace and Deskripsi, and the list a ↗ beside a shop's name: [a-shop-has-an-optional-url](../../business/shop/context_decision.md#a-shop-has-an-optional-url).

✅ Built 2026-12-01 (#206) — Detail Toko's *URL Toko* line between Marketplace and Deskripsi (`shop-detail-url`), and the list's ↗ beside a shop's name (`shop-url-<code>`): [a-shop-has-an-optional-url](../../business/shop/context_decision.md#a-shop-has-an-optional-url). Stories: *URL Toko* and *No link* (Details), `Pages/Shops/Shops/StoreLink`.

🔄 *(2026-12-01, owner *"A"*)* A left section nav sits beside the two panels, and an *Aktivitas Toko* card joins the left one: [the-shop-page-has-the-order-pages-section-nav](#the-shop-page-has-the-order-pages-section-nav).

✅ Built 2026-12-01 (#214) — the section nav beside the two panels and *Aktivitas Toko* under Akun Penarikan: [the-shop-page-has-the-order-pages-section-nav](#the-shop-page-has-the-order-pages-section-nav). The panels keep their shape (half and half from `lg`, the detail first stacked); the left panel's cards are now placed by the grid rather than wrapped in a stack, so stacked the access card comes before Aktivitas Toko, as the nav's order.

## a-teams-member-picker-shows-its-members-at-once

> Owner, in chat (2026-10-16), on the access panel's *Tambah pengguna*: *"select user langsung muncul usernya tanpa
> ketik dulu"*.

```mermaid
flowchart LR
  C["a click on the picker"] --> Q{"scoped to a team?"}
  Q -->|"yes — the access panel"| M["UserList, nothing typed — the first 20 members, narrowed as you type"]
  Q -->|"no — everyone, Create Team's owner"| W["SearchUser — waits for 2 characters, as the server requires"]
```

| | |
| --- | --- |
| where | `UserSelect`, the shared picker — so every team-scoped use. Today that is the shop's access panel alone; Create Team's owner picker searches everyone and keeps its 2-character minimum (SearchUser rejects fewer) |
| what | a click opens the list with the team's **first 20 members**, nothing typed; typing narrows it on the server, debounced |
| reopened | after a pick it offers every member again, not the picked one alone — it now searches only what is typed ([a-search-select-reopens-whole](context_decision.md#a-search-select-reopens-whole)), which it did not before |
| why it may | a team's members are a bounded set, so asking with no term returns a page, not the whole system |
| CLAUDE.md | its line on where a search runs names this exception |

- Stories: `ATeamsMembersShowWithNothingTyped` and `ReopenedAfterAPickItOffersEveryMember` on the picker,
  `ThePickerShowsTheMembersAtOnce` on the shop's page.

## the-access-panel-is-a-plain-list

> Owner, in chat (2026-10-16): *"yang akses pakai tabel?"* — yes, a table with no headings — then, shown what a plain
> list would be, *"oke, cs utama jadi utama saja"*.

```
┌ Pengguna dengan Akses ───────────────────────────────┐
│ [Ketik username anggota          ▾] [＋ Tambah]       │
│ (A)  Ani Rahayu   [Utama]                         ⊖   │
│      @ani                                             │
│ ───────────────────────────────────────────────────── │
│ (B)  Budi Santoso                            ☆    ⊖   │
│      @budi                                            │
└───────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the people | a **plain list**, not a table — it had no headings, so it was one already: a row per person (`UserItem`), a line between (`StackSeparator`), the row lighting up under the pointer as the table's did |
| the actions | at the row's end, unchanged — ☆ Jadikan Utama (not on the primary's row), ⊖ Cabut Akses, confirmed |
| the badge | **Utama**, not *CS utama* — the panel and the page say whose it is. The list's column and the Detail Toko label keep *CS utama*, where the word is the only context |
| a phone | the same rows |

- Stories: `ThePrimaryCsIsMarked` checks the badge reads *Primary* and that the panel draws no table; the test ids the
  e2e reach for (`shop-user-row-<username>`, `shop-user-primary-<username>`, `make-primary-`, `remove-shop-user-`) are
  kept.

## the-withdrawal-account-sits-under-the-details

> Owner, in chat (2026-10-16): *"oke, masalahnya detail terlalu sepi, ada ide?"* — offered the withdrawal account, the
> last import and the orders — then *"di bawah detail ada akun penarikan, jika tidak ada kasih link ke rekeningnya"*.

```
┌ Detail Toko ──────────────────┐ ┌ Pengguna dengan Akses ─────────────┐
│ …                             │ │ …                                  │
└───────────────────────────────┘ │                                    │
┌ Akun Penarikan ───────────────┐ │                                    │
│ [BCA] BCA Operasional [Buka ›]│ │                                    │
│ 1234567890 ⧉ · PT Melati …    │ └────────────────────────────────────┘
└───────────────────────────────┘
  none: "Belum ada akun penarikan" — Hubungkan toko ini … — [Buka Akun Keuangan ›]
```

| | |
| --- | --- |
| where | its own card under **Detail Toko**, in the left column; on a phone after it, before the access panel |
| the read | the accounts list's `shop_id` filter — at most one ([a-shop-has-one-account](../../business/financial_account/context_decision.md#a-shop-has-one-account)), archived included, since it is still the shop's link. No API change |
| linked | the provider badge and the account's name (an unknown account reads as the shop's name, as the accounts screens write it), its number (copyable) and holder; **Buka Akun ›** opens `/financial-accounts/:id` |
| none | *Belum ada akun penarikan* in the warning role, a line on where a shop is linked, and **Buka Akun Keuangan ›** — the accounts page, where an account takes its shops |
| not shown | the balance: an account takes many shops, so its balance is not this shop's |
| not taken | the last import and the orders by status — offered, not chosen |

- Stories: `TheWithdrawalAccountIsUnderTheDetails`, `NoWithdrawalAccountLinksToTheAccounts` (the stub's
  `unlinkShopForStory` — every fixture shop is linked, and the contract has no unlink).

🔄 *(2026-12-04)* **Amended by [the-withdrawal-account-is-set-from-the-shop-side](#the-withdrawal-account-is-set-from-the-shop-side)**: the card now sets the link itself — *Hubungkan Akun* replaces *Buka Akun Keuangan ›* when none, *Ganti Akun* sits beside *Buka Akun ›* when linked.

✅ **Built 2026-12-04** — the amendment above (backlog #249): *Hubungkan Akun* replaces *Buka Akun Keuangan ›* and *Ganti Akun* sits beside *Buka Akun ›* for the owner and admin on an open shop; everyone else's card is unchanged. Stories `NoWithdrawalAccountLinksOneHere`, `TheOwnerChangesTheAccount` and the CS / closed-shop / phone ones beside them.

🔄 *(2026-12-04)* **Renamed by [a-shops-account-is-called-akun-toko](#a-shops-account-is-called-akun-toko)**: the card, the nav line, the menu item and the dialog say *Akun Toko*, not *Akun Penarikan*.

## make-primary-confirms-first

> Owner, in chat (2026-10-16): *"utama ada confirmnya"*.

```
☆ on Budi's row
┌ Jadikan Utama ──────────────────────────────────────────────────────────┐
│ Jadikan Budi Santoso CS utama? Baris laporan impor yang tidak punya      │
│ pesanan akan dicatat atas namanya, menggantikan Ani Rahayu.              │
│                                              [Batal] [Jadikan Utama]     │
└──────────────────────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| where | the access panel's ☆ — it used to move the primary on one click |
| the question | names the person and the one it replaces, and what moves with it — the no-order rows of an import ([user-id-is-the-orders-creator-else-the-shops-primary-cs](../../business/settlement/settlement_importer_decision.md#user-id-is-the-orders-creator-else-the-shops-primary-cs)). On a shop with none, it says the shop can import again instead |
| its tone | `ConfirmDialog`, **not destructive** — the brand button, not red: it is undone the same way |
| not changed | the list's *Ganti CS Utama* dialog — a pick and Simpan is already a confirmation |

- Stories: `MakePrimaryMovesTheBadge` (confirms, naming both), `CancellingMakePrimaryKeepsThePrimary`.

---

## open-and-closed-shops-are-tabs

> Owner, in chat (2026-12-01), on `/shops`: *"make it close and open shop in tab"*.

The status was a dropdown in the filter strip ([a-shop-is-closed-never-deleted](../../business/shop/context_decision.md#a-shop-is-closed-never-deleted),
[the-close-shop-prototype-is-accepted](../../business/shop/context_decision.md#the-close-shop-prototype-is-accepted)). It
becomes a row of tabs between the header and the filters, as the order and restock lists pick their status.

```
before   [⌕ Cari] [Toko buka ▾] [Semua marketplace ▾] [Semua CS utama ▾] [⚙ Filter]
after    Buka · Ditutup · Semua
         [⌕ Cari] [Semua marketplace ▾] [Semua CS utama ▾] [⚙ Filter]
```

| | |
| --- | --- |
| the tabs | **Buka** (the default), **Ditutup**, ⚠ *my spec* **Semua** — the filter's existing *all*, kept rather than removed |
| the URL | `?status=` as today (`open` left out, `closed`, `all`), so Back and a shared link open the same tab |
| a tab change | a new question: page one again, as a filter change |
| ⚠ *my spec* the filters | the tab is not a filter: it leaves the filter count, and *Hapus filter* keeps the tab |
| ⚠ *my spec* a phone | the tabs above the search row, scrolling sideways if they must |
| e2e | `shops-status-filter` goes; the tabs are `shops-tab-open` / `shops-tab-closed` / `shops-tab-all` — `shops.spec.ts` and `the_closed_shop.spec.ts` change with it (the tester's) |
| the counts *(owner, 2026-12-01: "A", as recommended)* | each tab carries how many shops it holds — `Buka 12 · Ditutup 3 · Semua 15` — under the current search and filters (marketplace, CS utama, *Belum ada CS utama*); *Semua* is the other two together |
| ⚠ *my spec* where the counts come from | the list's own read: `ShopList` answers the per-status counts beside its page, so the tabs cost no second call |
| ⚠ *my spec* while loading | the tab label alone, the number lands with the rows |
| what is given up | the dropdown — nothing else |

It also answers the owner's *"is we have simple stat about shop count summary in top ?"* (2026-12-01): the counts ride on the tabs (A, as recommended) — not a strip of cards (B) nor tabs with no count (C).

**What it does NOT settle** — a *Belum ada CS utama* count (it stays a filter tick); the primary CS's look across the shop screens (asked next).

⛔ Not built. Today `ShopStatusFilterSelect` (`pages/shops/components/ShopStatusFilter.tsx`) sits in the filter strip and counts as a filter.

✅ **Built 2026-12-01** (backlog #190, uncommitted) — `ShopList` `with_status_counts` answers `status_counts` (open, closed) beside its page in ONE `GROUP BY status` over the same filter minus the status (team, q, marketplace, primary CS, no primary, the `writable` gate), absent when not asked, so the pickers' reads cost nothing more (`selling_v1/shop_list.go`; `shop_list_test.go` `TestShopList_StatusCounts*`, mutation-checked). `/shops`: `ShopStatusTabs` (Open · Closed · All, the order list's counted-tab look) between the header and the filters, each count landing with the rows; `?status=` unchanged; a tab change goes to page one; the tab left the filter count and Clear keeps it; `ShopStatusFilter.tsx` and its `shops-status-filter` / `shops-status-select` / `shops-status-option-*` are gone. Test ids `shops-tab-open|closed|all`, `shops-tab-count-open|closed|all`. Stories `pages/shops/stories/Tabs.stories.tsx`.

---

## the-primary-cs-reads-the-same-everywhere

> Owner, in chat (2026-12-01): *"first, is primary cs component is standarized ?"*, then *"A"*, as recommended.

Today the shop screens draw the primary CS three ways, by accident: two badge words (*Utama* on the access panel, *Saat ini*
in the list's dialog), three "none" sentences (the list, the access panel's alert, the Close Shop dialog), and the shop
page writes the move through its own `shopClient` call instead of the list's `useSetShopPrimary`.

```
before                                                  after
list's dialog   ( ) [👤] Ani @ani  [Saat ini]            ( ) [👤] Ani @ani  [Utama]
access panel    [👤] Ani @ani  [Utama]                   unchanged
list's column   Belum ada CS utama                       unchanged
access alert    Belum ada CS utama — toko ini tidak …    unchanged
close dialog    Toko ini belum punya CS utama — pilih …  Belum ada CS utama — pilih dulu, atau laporan terakhirnya tidak bisa diimpor.
```

| | |
| --- | --- |
| the badge | **Utama** (en *Primary*) wherever a person is marked the primary — the access panel and the list's *Ganti CS Utama* dialog; *Saat ini* goes. The owner's own word ([the-access-panel-is-a-plain-list](#the-access-panel-is-a-plain-list)) |
| none | every "none" opens with **Belum ada CS utama** (en *No primary CS*) in the warning role; the reason follows only where there is room — the shop page's alert and the Close Shop dialog |
| the person | the list's column keeps the plain name, as every list's person column; the dialog and the access panel keep the avatar row (`UserItem`), as every picker |
| the write | both screens move the primary through ONE hook (`useSetShopPrimary`, `features/shops/queries.ts`), so the list and the shop's page refresh alike |
| both ways stay | the list's ⋯ → dialog → Simpan, and the access panel's ☆ → confirm ([make-primary-confirms-first](#make-primary-confirms-first) holds) |
| test ids | unchanged — the tester only re-runs |
| what is given up | the word *Saat ini*, the Close dialog's own sentence |

It amends [the-primary-cs-is-a-column-and-changes-from-the-actions](#the-primary-cs-is-a-column-and-changes-from-the-actions)
(the dialog's badge word) and [make-primary-confirms-first](#make-primary-confirms-first) (its write goes through the shared hook — the confirm itself stays).

**What it does NOT settle** — a shared component for the person's row outside the shop screens.

⛔ Not built. Today `PrimaryCsDialog.tsx` ~123 badges *Saat ini* (`shops.primary.current`), `CloseShopDialog.tsx` ~103 says
`shops.close.noPrimary`, and `ShopUsersSection.tsx` ~120 calls `shopClient.shopUserSetPrimary` itself.

✅ **Built 2026-12-01** (#198). The badge is ONE key, `shops.primaryBadge` (*Utama* / *Primary*), read by the list's dialog (`PrimaryCsDialog.tsx`) and the access panel (`ShopUsersSection.tsx`); `shops.primary.current` and `shops.users.primaryBadge` are gone. `shops.close.noPrimary` opens with *Belum ada CS utama — pilih dulu, atau laporan terakhirnya tidak bisa diimpor.* The ☆ confirm writes through `useSetShopPrimary` (`await mutateAsync`, the same toasts; no `onChanged()` on top — the hook's re-read of the shop is the page's refresh, so ShopDetail is read once after the save), and the hook keeps the access reads (`keepAccess`: the shop page's grants and the dialog's people are not asked again — who holds the shop did not change). Test ids unchanged. Stories: `PrimaryCS` *Change* (badged *Primary*), `CloseShopDialog` *A No Primary Shop Is Warned Not Refused* (en) + `TheNoPrimaryWarningOpensLikeEveryNone` (id), `Access` `MakePrimaryIsTheListsWrite` (one ShopUserSetPrimary, the confirm busy until the shop's re-read answers, one ShopDetail after the save, no ShopUserList).

🔄 *(2026-12-01, owner: *"is line primary cs in shop is standarized ? as i know we have avatar and name ?"*, then *"B"* — against my recommendation A, a one-line `UserItem xs`)* **The list's person is `UserItem` (`sm`): avatar, name, @username on two lines** — the table's *CS utama* cell and the phone block's line alike, as the users table, the access panel and the dialog draw a person. It replaces this decision's *the person* row ("the list's column keeps the plain name" — the claim that every list's person column is plain was wrong: only the *who did it* columns are, through `ActorName`). The none stays the words *Belum ada CS utama* in the warning role, no avatar. No new read: the list's `UserByIDs` already carries the avatar. Test ids unchanged (`shop-primary-<code>`). ⛔ Not built — today `pages/shops/index.tsx` ~340 draws `<Text>{personName(person)}</Text>`.

✅ **Built 2026-12-01** (#201). The list's person is `UserItem` (`sm`): `pages/shops/index.tsx` `primaryCs` returns `<UserItem user={person} />` for a known primary — the table's *CS utama* cell (`shop-primary-<code>`) and the phone block's line alike; the none (`shop-no-primary-<code>`, *Belum ada CS utama* in `warning.fg`, no avatar) and the still-loading skeleton / unknown `#<id>` are unchanged. No new read: the list's `UserByIDs` (`primaries.byId`) already carries `avatarUrl`. Test ids unchanged, none added. At 1440 a row with a person is 59 px (was 49; a none row stays 49) and the column needs 144 px at max-content (was 105); at 390 the person line is 41 px (was 21). Stories: `PrimaryCS` *A person in the column* (avatar, name, @username under it, Eko too; the none has no avatar) and *A person on a phone*; `Shops` *Mobile* reads the name line, no *Primary CS ·* before it.

---

## the-shop-page-has-the-order-pages-section-nav

> Owner, in chat (2026-12-01): *"any better design for shop page detail ?"* — offered an *Aktivitas Toko* card of
> shortcuts — then *"what about add vertical tab like the order"*, then *"A"*, as recommended: the order page's left
> navigation beside today's two panels (mock `accepts/q_shopdetail/m1_A_nav_panels_1440.png`, phone `m2_AB_nav_chips_390.png`).
> Not B (every section stacked in one column — it would drop [a-shops-page-is-two-panels-detail-and-access](#a-shops-page-is-two-panels-detail-and-access)), not C (no nav).

**The verdict.** The shop's page takes the order page's left navigation
([the-order-detail-is-one-page-of-sections](order_detail_decision.md#the-order-detail-is-one-page-of-sections), the shared
`SectionNav`) — a column on a desktop, chips on a phone — and keeps its two panels beside it. A fourth section joins:
**Aktivitas Toko**, shortcuts to the pages that already narrow to one shop.

```
← Kembali ke Toko
Melati Official                                                  [✎ Ubah] [🔒 Tutup Toko]
┌ nav ──────────┐ ┌ Detail Toko ─────────────────┐ ┌ Pengguna dengan Akses ─────────────┐
│▌Detail Toko   │ │ Kode · Marketplace · URL ·   │ │ …                                  │
│ Akun Penarikan│ │ Deskripsi                    │ └────────────────────────────────────┘
│ Akses         │ └──────────────────────────────┘
│ Aktivitas     │ ┌ Akun Penarikan ──────────────┐
└───────────────┘ └──────────────────────────────┘
                  ┌ Aktivitas Toko ──────────────┐
                  │ Pesanan            [Buka ›]  │
                  │ Entri Toko         [Buka ›]  │
                  │ Impor Laporan      [Buka ›]  │
                  └──────────────────────────────┘
```

### The spec

| | |
| --- | --- |
| the nav | `SectionNav`, as on the order page: a `13rem` column left of the two panels, sticky; a click scrolls its card just under the top and the card blinks ([a-nav-jump-blinks-where-it-lands](context_decision.md#a-nav-jump-blinks-where-it-lands)); scrolling lights the card you read |
| ⚠ *my spec* its items | **Detail Toko · Akun Penarikan · Akses · Aktivitas** — short labels, each card keeps its full title; the same icon on the nav item and its card's title (the order page's rule) |
| the panels | unchanged — [a-shops-page-is-two-panels-detail-and-access](#a-shops-page-is-two-panels-detail-and-access): Detail Toko, Akun Penarikan and Aktivitas Toko on the left, Pengguna dengan Akses on the right; stacked below `lg` |
| a phone | the chips under the title row, as the order page's (`SectionNav compact`); ⚠ *my spec*: the chip strip sticks to the top while the page scrolls |
| Aktivitas Toko | a card under Akun Penarikan, three rows, each a name, one muted line and a **Buka** button: **Pesanan** → `/orders?shop=<id>`, **Entri Toko** → `/settlement/shop-entries?shop=<id>`, **Impor Laporan** → `/settlement/imports?shop=<id>` — each page already narrows by `?shop=` |
| ⚠ *my spec* who sees a row | only a role whose menu offers that page (the `nav.ts` gates); a role with none of them sees no card and no *Aktivitas* nav item |
| ⚠ *my spec* a closed shop | the card stays — its orders and statements still exist |
| the reads | none new — links only, no figures (the 30-day figures were offered and not taken) |
| what is given up | nothing; the page gains a column on the left |

**What it amends** — [a-shops-page-is-two-panels-detail-and-access](#a-shops-page-is-two-panels-detail-and-access) (a nav beside the panels, a third card on the left).

**What it does NOT settle** — figures on the Aktivitas rows; any other shortcut (Analytic has no `?shop=` today).

⛔ Not built. Today `pages/shop-detail/index.tsx` is the header, the closed banner and the two-panel grid (`shop-detail-panels`), no nav, no Aktivitas card.

✅ Built 2026-12-01 (#214) — `pages/shop-detail`: the shared `SectionNav` in a `13rem` sticky column left of the two panels (`section-nav`, `section-nav-<key>`: `details` · `withdrawal` · `access` · `activity`), lit by `useScrollSpy` (while the panels stand side by side from `lg`, scrolling lights the left panel's cards; the access card lights on a click), a click scrolling its card under the top and blinking it; each card's title carries its nav item's lucide icon (Store, Wallet, Users, Activity) — `pages/shop-detail/sections.ts` is the one list both read. A phone: `SectionNav compact` chips under the title row in a strip that sticks to the top (`shop-detail-nav-strip`, `section-nav-strip`), its height published as `--detail-header-h` so a jump clears it. The cards are one tree in the nav's order — stacked they run Detail Toko, Akun Penarikan, Pengguna dengan Akses, Aktivitas Toko (as the accepted phone mock), and from `lg` the grid places Aktivitas Toko under Akun Penarikan with the access card spanning beside them. *Aktivitas Toko* (`ShopActivityCard`, `shop-activity-card`, rows `shop-activity-row-<key>`, buttons `shop-activity-orders` / `shop-activity-entries` / `shop-activity-imports`) opens `/orders`, `/settlement/shop-entries`, `/settlement/imports` with `?shop=<id>` — a row only where `menuFor` (nav.ts) offers that page: an owner or admin sees three, a CS Pesanan and Impor Laporan; none → no card and no *Aktivitas* nav item; a closed shop keeps it. No new read. Stories: `Pages/Shops/ShopDetail/Nav` (lit on arrival, panels beside the nav, click scrolls and lights + the blink, scroll lights the card, phone chips stick) and `…/Activity` (three rows, each button's `?shop=21`, CS without Entri Toko, a role with no settlement pages sees Pesanan alone, none offered → no card and no nav item, a closed shop keeps it).

---

## the-withdrawal-account-is-set-from-the-shop-side

> Owner (Heri), in revamp_dev's desktop chat (2026-12-04): *"and implement account link to shop"* — right after being
> told a shop is linked to its withdrawal account only from the ACCOUNT's page (*Toko terhubung ▸ Arahkan*), the Shops
> screens setting nothing. A clear instruction: the open details below are ⚠ my spec, built and shown for his accept.

**The verdict.** A shop's withdrawal account is **set from the shop's side too** — the same link the account page's
*Arahkan* writes ([a-shop-names-the-account-it-withdraws-into](../../business/financial_account/context_decision.md#a-shop-names-the-account-it-withdraws-into),
one account per shop), now reachable where a person looks at the shop.

```mermaid
flowchart LR
  L["Shops list — the row's menu"] --> D["Akun Penarikan dialog — pick one active account"]
  P["the shop's page — Akun Penarikan card"] --> D
  D -->|"FinancialAccountShopSet"| S["shop_accounts — the shop now withdraws there"]
```

### The spec

| | |
| --- | --- |
| ⚠ my spec — where | the Shops list's row menu gains *Atur Akun Penarikan* (an edit is a row-menu item), and the shop page's **Akun Penarikan** card ([the-withdrawal-account-sits-under-the-details](#the-withdrawal-account-sits-under-the-details)) gains the same action — *Hubungkan Akun* where it says *Belum ada akun penarikan*, *Ganti Akun* beside *Buka Akun ›* when linked |
| ⚠ my spec — the dialog | ONE centred dialog for both, *Akun Penarikan {toko}*: a picker of the team's active accounts (never archived, never `unknown`), under it the line the account page's dialog already writes — first link, *moves from {akun lama}*, or *already withdraws here* — then *Simpan*; the toast *{toko} kini menarik ke {akun}* |
| ⚠ my spec — a team with no account | the dialog says so and links the owner or admin to *Akun Keuangan* (a new tab, as the restock form's helper) |
| who | whoever may already press *Arahkan* — the team's owner and admin (and Root acting in the team) — the same RPC and its checks |
| a closed shop | no action — it takes no new link ([a-closed-shop-takes-no-new-account-link](../../business/shop/context_decision.md#a-closed-shop-takes-no-new-account-link)) |
| the server | no change — `FinancialAccountShopSet` already checks the shop is the team's |
| not changed | the account page's *Toko terhubung ▸ Arahkan* stays |

⛔ Not built — backlog #249.

✅ **Built 2026-12-04** (backlog #249, frontend only) — one dialog `features/financialAccount/ShopAccountDialog.tsx` (*Akun Penarikan {toko}*, `FinancialAccountSelect` — active, never `unknown` — then the account page's own first / moves / already line, lifted from `ShopLinks` into `ShopAccountLine.tsx`; Simpan through `useShopSet`, toast `financialAccounts.toast.shopSet`; no active account → the note and *Buka Akun Keuangan ↗* in a new tab). Who: `canSetShopAccount` (`features/financialAccount/shopAccount.ts` — `canWrite` + `canMoveAccountMoney`, never a closed shop), unit-tested per role. The Shops list's row menu *Atur Akun Penarikan* (`shop-withdrawal-set-<code>`, the phone sheet too) and the card's *Hubungkan Akun* / *Ganti Akun* (`shop-withdrawal-link` / `shop-withdrawal-change`); a person who may not set it keeps *Buka Akun Keuangan ›* / *Buka Akun ›*. Stories: `Features/FinancialAccount/ShopAccountDialog`, `Pages/Shops/Shops/Withdrawal Account`, the shop page's Details.

✅ **Accepted by the owner (2026-12-04)** — in revamp_dev's desktop chat, shown the pictures `accepts/249/` (the row menu, the dialog's moves / no-account / already lines, the card unlinked and linked, desktop and phone) with A accept as shown (recommended) · B also hide *Buka Akun Keuangan ›* from a CS in the none state · C change something: *"A"*. Every ⚠ my-spec row above stands as built, and a person who may not set the link (a CS) keeps *Buka Akun Keuangan ›* in the none state.

🔄 *(2026-12-04)* **Renamed by [a-shops-account-is-called-akun-toko](#a-shops-account-is-called-akun-toko)**: the card, the nav line, the menu item and the dialog say *Akun Toko*, not *Akun Penarikan*.

---

## a-shops-account-is-called-akun-toko

> Owner (Heri), in revamp_dev's desktop chat (2026-12-04), right after accepting the shop-side pictures: *"sorry, not
> akun penarikan, just akun toko"*. A clear instruction — it renames his own word of 2026-10-16
> ([the-withdrawal-account-sits-under-the-details](#the-withdrawal-account-sits-under-the-details): *"di bawah detail
> ada akun penarikan"*).

**The verdict.** Where the screens NAME the account a shop's withdrawals land in, it is **Akun Toko** (en *Shop
Account*), never *Akun Penarikan*.

| key | was | now (id · en) |
| --- | --- | --- |
| `shops.detail.nav.withdrawal` | Akun Penarikan · Withdrawal | Akun Toko · Shop Account |
| `shops.withdrawal.title` | Akun Penarikan · Withdrawal Account | Akun Toko · Shop Account |
| `shops.withdrawal.none` | Belum ada akun penarikan · No withdrawal account | Belum ada akun toko · No shop account |
| `shops.withdrawal.set` | Atur Akun Penarikan · Set Withdrawal Account | Atur Akun Toko · Set Shop Account |
| `shops.withdrawal.dialogTitle` | Akun Penarikan {{shop}} · Withdrawal Account for {{shop}} | Akun Toko {{shop}} · Shop Account for {{shop}} |
| `shops.close.stops.account` | …ke akun penarikan baru · …new withdrawal account… | …ke akun toko baru · …new shop account… |

| | |
| --- | --- |
| depth | ⚠ my spec — words only: the i18n keys, code names (`WithdrawalAccountCard`, `shops.withdrawal.*`), the section id `withdrawal` and the test ids `shop-withdrawal-*` keep their names; nothing stored carries the word |
| not renamed | *penarikan* as the EVENT — a withdrawal row, *penarikannya mulai masuk ke sini*, the account page's *Toko terhubung* — only the account's name changes |
| acceptance rows | none say *Akun Penarikan* (grep 2026-12-04) |

⛔ Not built — backlog #254.

✅ **Built 2026-12-04** (backlog #254, words only) — the six id / en values above; the stories that read them (`pages/shop-detail/stories/Details.stories.tsx`, `pages/shops/stories/WithdrawalAccount.stories.tsx`, `features/financialAccount/ShopAccountDialog.stories.tsx`) and the code comments that name the card follow; the owner's own 2026-10-16 quote in comments stays as he wrote it. Keys, component names, the section id `withdrawal`, test ids and story titles unchanged. No e2e spec reads the old words (the section-nav spec reads test ids only).
