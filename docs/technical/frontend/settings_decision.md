# Decisions — the Settings page

The owner's decisions about **`/settings`** (`frontend/src/pages/settings/`) — the page where a team's managers change
the team's own details: its picture and name, its code, where it ships from and receives returns, a warehouse's fee,
hours and closures, the AI agents. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md); what a card SETS was decided in its
own domain (e.g. [the-warehouse-sets-its-own-hours-in-settings](../../business/teams/warehouse/context_decision.md#the-warehouse-sets-its-own-hours-in-settings)).

| decision | what it decided |
| --- | --- |
| [settings-is-full-width-sections-that-fold](#settings-is-full-width-sections-that-fold) | Settings is option C at full width — Foto and Nama one *Profil tim* card, Simpan at its own width at the right, fields kept readable, the weekly grids side by side — and every card a section that folds from its title |
| [a-settings-section-carries-its-icon](#a-settings-section-carries-its-icon) | every Settings section's title carries its icon, drawn as a detail page's `Section` draws it |
| [settings-sections-start-open-and-remember-a-fold](#settings-sections-start-open-and-remember-a-fold) | Settings opens with every section open; a section folded stays folded in that browser |

---

## settings-is-full-width-sections-that-fold

> Owner (Heri), in revamp_dev's desktop chat (2026-11-30): *"any better layout of setting page ?"* — offered, on
> screenshots of today's page and a mock: A a left section menu (the detail pages' `SectionNav`) and a ~840px column,
> Foto and Nama merged, Simpan at its own width (recommended); B tabs (Profil · Gudang · Jam · Agen AI); C tidy only —
> the one 512px column kept, Foto and Nama merged, Simpan smaller. He answered *"can it divide per section that can
> colapse or expand, and i prefer C its full width right ?"* — told that C as offered kept the 512px column, and shown C
> at full width with every card folding from its title (a mock). **Against my recommendation** (A).

**The verdict.** Settings is option C at the canvas's **full width**, and every card is a **section that folds** from its
title.

```
Pengaturan
┌────────────────────────────────────────────────────────────────────────────────┐
│ Profil tim                                                                   ˄ │
│ (foto)  Ganti foto · Hapus             Nama  [ Toko Maju                ]      │
│                                                                   [ Simpan ]   │
└────────────────────────────────────────────────────────────────────────────────┘
┌────────────────────────────────────────────────────────────────────────────────┐
│ Kode tim                                                                     ˅ │   folded: its title bar alone
└────────────────────────────────────────────────────────────────────────────────┘
┌────────────────────────────────────────────────────────────────────────────────┐
│ Jam dan lokasi                                                               ˄ │
│ Lokasi  [ Jl. Gudang 1, Bekasi ]                                               │
│ Jam operasional (Sen–Min)               Jam penerimaan (Sen–Min)               │
│                                                                   [ Simpan ]   │
└────────────────────────────────────────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the page | no width cap — the cards span the canvas (today `maxW="lg"`, 512px) |
| a section | every card; its title bar is the switch, a chevron at its right end; folded, the card is its title bar alone |
| Profil tim | *Foto Tim* and *Nama Tim* become ONE card, **Profil tim** — the picture beside the name |
| Simpan | at its own width, at the card's right end — no longer a bar across the card |
| a single field | kept readable — about 560px at most (Nama, Lokasi), never stretched across the card |
| the two weekly grids | *Jam operasional* and *Jam penerimaan* side by side |
| what each card holds | unchanged — the same cards, the same gates on who sees which, the same test ids |
| a phone | one column; the same sections fold the same way |
| given up | a left section menu (A) and tabs (B): the page is shortened by folding, not by jumping |

*(Not asked — the build's defaults: the weekly grids stack, one under the other, where both do not fit whole; the
picture keeps its own upload as today, Simpan in Profil tim saves the name; the fold slides as a category branch does
([a-branch-slides-open-and-shut](categories_decision.md#a-branch-slides-open-and-shut)), with no scrollbar while it moves
([the-summary-folds-without-a-scrollbar](restock_decision.md#the-summary-folds-without-a-scrollbar)) — Chakra's
`Collapsible`, as [the-summary-folds-its-products](restock_decision.md#the-summary-folds-its-products).)*

**What it does NOT settle.** How the sections start — [settings-sections-start-open-and-remember-a-fold](#settings-sections-start-open-and-remember-a-fold).

⛔ Not built — backlog #181.

✅ **Built 2026-11-30** — `/settings` has no width cap; every card is a section (`pages/settings/components/SettingsSection.tsx`: Chakra's `Collapsible`, the whole title bar one button with `aria-expanded`, the 180ms slide, the content's overflow hidden only while it moves). *Profil tim* is one section — the picture beside the name, stacked where both do not fit; Simpan saves the name. A single field is 560px at most (`SETTINGS_FIELD_MAX_W`: Nama, Kode, the warehouse pickers, Lokasi); the fee's three fields and *Hari Tutup* keep to 48rem; Simpan is at its own width at the card's right (`SAVE_AT_THE_RIGHT`), every save keeping its test id and its rules. The weekly grids sit side by side where both fit whole — a column is never narrower than a grid's widest row, measured at 445px in English and 468px in Indonesian — so side by side on a 1440 screen beside the sidebar and one under the other on a 1280 one. *Hari Tutup* is its own section, the shared `ClosuresEditor` drawn `bare` in it (Edit warehouse unchanged). Stories `Pages/Settings/SettingsPage/Sections` (`FullWidthWithReadableFields`, `OnAPhoneASectionFolds`) and `…/Hours` (`TheGridsSitSideBySideOnA1440Screen`, `TheGridsStackOnA1280Screen`).

🔄 *(2026-12-01)* The same layout now also on **Profile** — [profile-is-laid-out-as-settings](profile_decision.md#profile-is-laid-out-as-settings) (backlog #203). The fold section moves into the design system (`components/chrome/`) for both pages; Settings' look, its stored folds (`wh-settings-folded`) and its test ids stay as they are.

---

## a-settings-section-carries-its-icon

> Owner (Heri), in revamp_dev's desktop chat (2026-11-30): *"Add icon"* — said on the mock of
> [settings-is-full-width-sections-that-fold](#settings-is-full-width-sections-that-fold), whose titles had none; his own
> ask, not an option offered.

**The verdict.** Every section's title on Settings carries an **icon** before it, drawn as a detail page's section title
draws its own (`components/chrome/DetailSection.tsx` `Section`: a 16px icon in the muted tone, 8px before the title).

```
┌──────────────────────────────────────────────┐
│ [Users] Profil tim                         ˄ │
├──────────────────────────────────────────────┤
│ [Tag]   Kode tim                           ˅ │
└──────────────────────────────────────────────┘
```

| | |
| --- | --- |
| the icon | before the title, 16px, muted — `Section`'s drawing |
| a folded section | keeps its icon — the title bar is the icon, the title and the chevron |

*(Not asked — the build's picks, from the icons the app already uses for the same thing:)*

| section | icon |
| --- | --- |
| Profil tim | `Users` — the Tim menu's |
| Kode tim | `Tag` |
| Gudang Pengiriman Default | `Truck` |
| Gudang Retur | `Undo2` — the returns' icon in the menu |
| Biaya Gudang | `Percent` |
| Jam dan lokasi | `Clock` |
| Hari Tutup | `CalendarX` |
| Agen AI | `Bot` — as the agents' switches on Profile |

⛔ Not built — backlog #181.

✅ **Built 2026-11-30** — each section's title bar draws its icon as `Section` does (16px, `fg.muted`, 8px before the title), the table's icons, open or folded. Pinned by `EverySectionStartsOpen` and `ASellingTeamsSections` (every title bar: its icon, its title, its chevron).

---

## settings-sections-start-open-and-remember-a-fold

> Owner (Heri), in revamp_dev's desktop chat (2026-11-30): **"A"**, as recommended, to: how the sections of
> [settings-is-full-width-sections-that-fold](#settings-is-full-width-sections-that-fold) start when Settings opens —
> A all open, and a section somebody folds stays folded in their browser (as the sidebar: open by default,
> remembered; the e2e specs keep passing unchanged); B all folded, each title bar carrying its current value
> (*Kode tim · TM*); C all folded, titles only.

**The verdict.** Settings opens with **every section open**; a section somebody folds **stays folded in that browser** —
on the next visit and after a reload — until it is opened again.

```mermaid
flowchart LR
  A["Settings opens"] --> B{"folded before<br/>in this browser?"}
  B -- no --> C["section open"]
  B -- yes --> D["section folded"]
  C -- "click its title" --> D
  D -- "click its title" --> C
```

| | |
| --- | --- |
| on arrival | every section open, unless it was folded in this browser |
| remembered | in this browser, per section — as the sidebar's fold ([the-sidebar-collapses-to-its-icons](context_decision.md#the-sidebar-collapses-to-its-icons)) |
| the e2e specs | unchanged — every card they fill is open on arrival |
| given up | a short page on the first visit (B, C), and a folded section's value at a glance (B) |

*(Not asked — the build's default: one remembered state per section, the same in every team the person switches to.)*

⛔ Not built — backlog #181.

✅ **Built 2026-11-30** — every section starts open; a fold is stored in this browser under `wh-settings-folded` (the folded sections' keys, the same in every team), as the sidebar's `wh-sidebar-collapsed` is — a missing, malformed or refused store opens every section. Stories `EverySectionStartsOpen`, `AFoldIsRemembered` (Settings mounted again keeps it folded), `ASecondClickOpensIt`, `AFoldLeavesTheOthersOpen`, `AStoredFoldHoldsInEveryTeam`, `TheKeyboardFoldsIt`, `AnUnreadableStoreOpensEverySection`.
