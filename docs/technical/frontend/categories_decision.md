# Decisions — the categories page

The owner's decisions about **`/categories`** — the one global product taxonomy, curated by Root and the
Administrator. **Append-only** (RULE 12): a reversed decision is renamed and its references grepped.

The rules every screen follows are in [context_decision.md](context_decision.md). There is no business context for
categories of their own yet: the owner's product context names `categories` as a product attribute, and
[a-product-files-under-many-categories](../../business/product/context_decision.md#superseded-a-product-files-under-many-categories)
is the one decision that touches them — 🔄 superseded 2026-10-31 by [a-product-has-one-category](../../business/product/context_decision.md#a-product-has-one-category).

| decision | what it decided |
| --- | --- |
| [the-category-page-is-a-tree](#the-category-page-is-a-tree) | the page is a tree that opens and closes — child counts, ＋ on a node, a search that keeps the path, Rename and Move apart, Delete off while a node has children — on the every-screen rules |
| [the-category-tree-reads-like-a-table](#the-category-tree-reads-like-a-table) | the tree is drawn as the app's tables are — a heading row, full-width rows a line apart at a table row's height, labelled actions, no card, no folder icons |
| [the-category-tree-arrives-shut](#the-category-tree-arrives-shut) | the tree opens on its top level only, and ONE button opens every branch or shuts them all |
| [the-product-count-is-a-marked-sample](#the-product-count-is-a-marked-sample) | a **Produk** column, its figures invented and marked ⚠ until something counts a category's products; the row's add action reads **＋ Sub-kategori**; a disabled ⋯ item does nothing |
| [a-branch-slides-open-and-shut](#a-branch-slides-open-and-shut) | a branch's children slide open and shut — height and fade in 180ms — and the chevron turns with them |
| [a-branch-shows-the-hand](#a-branch-shows-the-hand) | a branch, which opens on a click, shows the hand cursor; a leaf keeps the arrow |
| [a-picked-branch-keeps-its-whole-subtree](#a-picked-branch-keeps-its-whole-subtree) | picking a category branch keeps the branch and every category under it | owner, as recommended | — |
| [a-categorys-count-is-its-whole-branch](#a-categorys-count-is-its-whole-branch) | a category's Produk count is its whole branch — the same set Discover's Kategori filter keeps |
| [a-category-holding-products-is-not-deleted](#a-category-holding-products-is-not-deleted) | a category that still has live products cannot be deleted: Hapus is off with *Masih ada N produk di kategori ini*, as with sub-categories, and the server refuses too |

## the-category-page-is-a-tree

> Owner, in chat (2026-10-17): *"tampilan kategori yang sekarang masih terlalu simpel, ada ide?"* — offered a tree
> that opens and closes, child counts, ＋ per node, a search with the path, Delete off while there are sub-categories,
> Move as its own action, and the screen rules — then *"kita coba begitu"*.

```mermaid
flowchart LR
  H["Kategori + subtitle · ＋ Kategori Baru"] --> F["FilterBar: the search, its icon and ×, in the URL"]
  F --> C["a card: N kategori · Buka Semua · Tutup Semua"]
  C --> T["the tree — ▾ folder name · n sub-kategori · ＋ · ⋯"]
  T --> M["⋯ — Ubah Nama · Pindahkan · Hapus, off with its reason while it has children"]
```

| | before | now — and the rule |
| --- | --- | --- |
| the list | a table of names, indented by a dash | Chakra's **`TreeView`**: a branch opens and closes on a click, with its indent guides; the whole tree opens on arrival, as the table showed it all; **Buka Semua** / **Tutup Semua**. 🔄 Since then shut on arrival, one button for both ([the-category-tree-arrives-shut](#the-category-tree-arrives-shut)) ([chakra-first-whenever-it-has-the-component](context_decision.md#chakra-first-whenever-it-has-the-component)) |
| a node | the name | a chevron (a branch), a folder — open or shut — or a tag (a leaf), the name (bold at the top level), **n sub-kategori** beside it. 🔄 Since then no folder or tag, the count in its own column ([the-category-tree-reads-like-a-table](#the-category-tree-reads-like-a-table)) |
| adding | New Category, then find the parent in the picker | **＋ on a node** — *Sub-kategori Baru*, the parent already that node. New Category stays in the header, top-level unless a parent is picked |
| changing | one Edit form holding the name and the parent | **Ubah Nama** sends the name alone, **Pindahkan** the parent alone — CategoryUpdate's fields are optional, so each leaves the other as the server has it |
| moving | the picker without the node itself | the same — the node and its whole branch are left out, so a category cannot go under itself or its children |
| deleting | a trash icon; a node with children failed after the confirm | in the ⋯, **off while it has sub-categories**, with *Hapus sub-kategorinya dulu* under it; a leaf confirms first. A sub-category added elsewhere since the read still meets the server's refusal, as a toast |
| the search | none | the shared `FilterSearch`, `q` in the URL ([a-lists-filters-live-in-the-url](context_decision.md#a-lists-filters-live-in-the-url)): the matches and the path down to each, every branch on the way opened; *n cocok* in the card's head; no match is an `EmptyHint` with Clear. 🔄 The card and its count went ([the-category-tree-reads-like-a-table](#the-category-tree-reads-like-a-table)) |
| loading · empty | a spinner · a grey line | the list's shape · an `EmptyHint` with its own New Category ([an-empty-list-shows-a-hint](context_decision.md#an-empty-list-shows-a-hint)) |
| the header | the title alone, a bare New Category | title and subtitle as one block, ＋ Kategori Baru with its icon — the ＋ alone on a phone ([a-phone-header-action-is-an-icon](context_decision.md#a-phone-header-action-is-an-icon)) |
| the form | no placeholder; Create always on | *Contoh: Audio* ([every-form-field-shows-an-example](context_decision.md#every-form-field-shows-an-example)); Create waits for a name, Save for a change, Move for a new parent |

- **Every figure is read from the one full-tree read** the page already made — the counts, the search, the branches.
  No API change. What the contract cannot give yet is **the products in a node**: nothing filters products by
  category.
- **A cycle is surfaced, not lost.** The server refuses a category as its own parent but not a deeper loop, so the tree
  builder (`categoryTreeRoot`) puts anything it could not hang from a top at the top level, as `flattenTree` already
  did for an orphan.
- The test ids the e2e reach for are kept: `open-create-category`, `new-category-name`, `submit-create-category`, the
  form's `category-select`. The empty tree's New Category is `categories-empty-create`, so a fresh database never has
  two `open-create-category`s.
- Stories (`Pages/Categories/Categories`): the tree whole, branches and Expand/Collapse All, the search and its path, no
  match, the URL, New Category, ＋ under a node, a duplicate name, Rename, Move, the move picker's own branch, Delete off
  with children, Delete on a leaf, an empty tree, the phone. The stub is `.storybook/categoryStub.ts`.

## the-category-tree-reads-like-a-table

> Owner, in chat (2026-10-17), on the first tree: *"secara tema kurang sesuai"*.

```
Kategori                                                       [＋ Kategori Baru]
Pohon kategori produk — satu untuk semua tim.
[⌕ Cari kategori        ×]                            [⇕ Buka Semua] [⇳ Tutup Semua]
Nama                                        Sub-kategori                     Aksi
▾ Elektronik                                           1    [＋ Sub-kategori] [⋯]
   ▾ Audio                                             1    [＋ Sub-kategori] [⋯]
        Headphone                                      —    [＋ Sub-kategori] [⋯]
▾ Rumah Tangga                                         1    [＋ Sub-kategori] [⋯]
```

| | the first tree | now |
| --- | --- | --- |
| the rows | Chakra's file explorer: rounded pills ~32px tall floating on the page, a grey 2px focus ring, indent guides | the app's table rows: the full width, a line under each, 48px with an `xs` action in it, square, the hover turning in the hover beat, the rose focus ring — set once in `theme.ts`'s `treeView` recipe (`TREE_ROW`), so any tree after this one is drawn the same |
| around it | a card, its head holding the count and Buka/Tutup Semua | no card, as every list sits on the page; **Buka Semua · Tutup Semua** at the filter strip's end — their icons alone on a phone. 🔄 One button since ([the-category-tree-arrives-shut](#the-category-tree-arrives-shut)) |
| the columns | none | a **heading row** like a table's — *Nama · Sub-kategori · Aksi* — the rows' count and actions lined up under it; a phone has none, so its count says *n sub-kategori* |
| a node | chevron, folder or tag, name, *n sub-kategori* | chevron (a branch) or its room (a leaf), the name — bold at the top level — the count as a number, *—* for none |
| the actions | ＋ and ⋯, both bare icons | **＋ Sub-kategori**, a labelled outline button as a row's action is ([an-action-button-carries-its-icon](context_decision.md#an-action-button-carries-its-icon)), then ⋯ — the shops list's shape; on a phone ＋ is its icon |
| the count | in the card's head, *5 kategori* / *1 cocok* | gone with the card — the search's matches are on screen |

- Stories: `TheTreeReadsLikeATable` (the heading row, a row's height, line and square corners, the labelled action, no
  card); the phone story checks it has no heading and its count says what it is.

## the-category-tree-arrives-shut

> Owner, in chat (2026-10-17), with a screenshot of the Indonesian rows — *"bug"* — then *"default tutup semua"* and
> *"tutup buka semua jadi 1 tombol"*.

```
[⌕ Cari kategori        ×]                                   [⇕ Buka Semua]   ← anything shut
Nama                                    Sub-kategori                       Aksi
▸ Elektronik                                       1    [＋ Tambah Sub-kategori] [⋯]
▸ Rumah Tangga                                     1    [＋ Tambah Sub-kategori] [⋯]
                                                              … every branch open → [⇳ Tutup Semua]
```

| | |
| --- | --- |
| on arrival | **shut** — the top level only, A to Z. A click opens or shuts one branch |
| one button | **Buka Semua** while any branch is shut, **Tutup Semua** once every one is open — by the button or by hand. At the filter strip's end; its icon alone on a phone |
| a search | still opens every branch on the way to a match; clearing it returns the tree as it was left |
| the column bug | the actions column was 11rem and Indonesian's *Tambah Sub-kategori* is wider, so the button spilled out of it over the count. The column is **14rem** now, and a row's is a **minimum**, so a longer label widens its row rather than covering the count. 🔄 The label is *＋ Sub-kategori* since, and the column 11rem again — still a minimum ([the-product-count-is-a-marked-sample](#the-product-count-is-a-marked-sample)) |

- Stories: `TheTreeArrivesShut`, `OneButtonOpensAndShutsAll`. An `InIndonesian` story measured each row's ＋ button
  against its count in Indonesian; it was removed (owner, 2026-10-17: *"kurasa tidak perlu"*) once the label became
  *＋ Sub-kategori*. `TheTreeReadsLikeATable` still measures the same overlap, in English.

## the-product-count-is-a-marked-sample

> Owner, in chat (2026-10-17): *"tamb sub kategori tidak ada teks yang lebih singkat?"* — *＋ Sub-kategori* recommended
> — *"iya gitu aja, tambah jumlah produk dan kasih warning"*; then *"actionmu yang disabled masih trigger, hapus disabled
> masih bisa ku klik"*.

```
⚠ 1 bagian layar ini belum diimplementasi …                                       ← the summary strip
Nama                              Sub-kategori   Produk ⚠1                  Aksi
▸ Elektronik                                 1         102   [＋ Sub-kategori] [⋯]
▸ Rumah Tangga                               1           9   [＋ Sub-kategori] [⋯]
```

| | |
| --- | --- |
| the column | **Produk**, after *Sub-kategori*, its ⚠ number on the heading; on a phone the row's count line says *1 sub-kategori · 102 produk*, and the strip at the top carries the explanation |
| ⚠ the figures | **invented** (`sampleProductCount`, the same figure for the same category every render) and marked `sample` in `pages/categories/pending.ts` — nothing counts the products filed under a node: ProductList has no category filter, and a product under several nodes ([a-product-files-under-many-categories](../../business/product/context_decision.md#superseded-a-product-files-under-many-categories)) is decided but not built — 🔄 superseded 2026-10-31: a product has one category ([a-product-has-one-category](../../business/product/context_decision.md#a-product-has-one-category)). Deleted the day the count exists |
| not settled | whether a branch's count includes its sub-categories' products. The sample is the node's own; the real one is the owner's call when the count is built |
| the add action | **＋ Sub-kategori** (EN *＋ Sub-category*) — the ＋ already says *add*. Its spoken name stays *Tambah sub-kategori di bawah …*. The actions column is 11rem again, still a minimum |
| a disabled ⋯ item | **does nothing.** Hapus, off while a node has sub-categories, still opened its confirm on a click: a disabled `Menu.Item` fires its DOM `onClick`, the menu only skips selecting it. The items act through the menu's `onSelect` now. The same hole was closed in `CompactActions` (shared), the account row's actions, the pick queue's Print and restock accept's Accept — and CLAUDE.md's row-actions rule says so |

- Stories: `TheProductCountIsASampleAndSaysSo`, `DeleteIsOffWhileItHasSubCategories` (now clicks the disabled item —
  fails on the old code), and on `Components/Chrome/CompactActions`, `ADisabledActionDoesNothing` (fails on the old
  code too).

✅ **Built 2026-11-21** (backlog #115, Statistics P5) — the figures are COUNTED, the sample and its mark gone: `ProductService.ProductCategoryCounts` (Root / Administrator, unscoped, `NO_SIDE_EFFECTS`) answers every team's live (unarchived — ⚠ the scoping's reading, a build default) products filed directly on each category, one `GROUP BY category_id` ([product rpc.md](../../services/product_service/rpc.md#the-kategori-pages-product-count--productcategorycounts-built-2026-11-21)); the page makes a branch's figure from them and the tree it holds (`pages/categories/productCounts.ts`). `pending.ts`, `sampleProductCounts.ts`, the ⚠ on the heading, the summary strip and `catalog.categories.pending.*` are deleted. ⚠ **HELD — the owner's Q3, own vs whole branch** (*not settled* above): built as **A**, the whole branch — the set Discover's Kategori keeps ([a-picked-branch-keeps-its-whole-subtree](#a-picked-branch-keeps-its-whole-subtree)) — the choice in ONE function (`productCountShown`); B and C are Storybook mock stories only (`branchCountMock.tsx`), pictures in `accepts/q115/`. Tests: Go `product_category_counts_test.go`, `access_interceptors/product_category_counts_test.go`, perf `product_category_counts_perf_test.go`; stories `stories/ProductCount.stories.tsx` (A, A phone, Mock B, Mock C), `Tree` *Product count* (replaces `TheProductCountIsASampleAndSaysSo`), `Mobile`; unit `productCounts.test.ts`.

🔄 *(2026-11-21)* The open point — own products or the whole branch — is settled: [a-categorys-count-is-its-whole-branch](#a-categorys-count-is-its-whole-branch), owner *"A"*, as built.

## a-branch-slides-open-and-shut

> Owner, in chat (2026-10-17): *"animasi kurang, tidak smooth"* — a branch's children appeared and vanished at once;
> only the chevron turned.

| | |
| --- | --- |
| opening | the children's box grows from nothing to its height and fades in — 180ms, easing out (Chakra's \`animateContent\`, retimed in \`theme.ts\`'s \`treeView\` to the app's arriving beat, [motion-is-small-quick-and-shared](context_decision.md#motion-is-small-quick-and-shared)) |
| shutting | the box shrinks to nothing and fades out — 180ms, easing in; the children are hidden only once it ends (Zag's collapsible waits for it) |
| the chevron | turns in the same 180ms |
| a branch open on arrival | a search opens the path to a match without playing anything; shutting it still slides — checked in a browser with motion on, since the story runner asks for reduced motion and so plays none |
| less motion | where the device asks, nothing slides and nothing waits — the theme's global reduced-motion rule turns every animation off |

- Measured with motion on: opening 0 → 26 → 44 → 49px at 0 / 60 / 120 / 400ms; shutting 49 → 40 → 19 → 0px, the child
  row hidden at the end; the same for a branch a search had opened.

## a-branch-shows-the-hand

> Owner, in chat (2026-10-17): *"sekarang aku punya masalah pada cursor, setiap dia ingin membuka detail, dia cuma
> selector biasa, terasa aneh"*.

| | |
| --- | --- |
| the gap | a branch opens on a click, but Chakra's tree leaves its rows on the plain arrow (\`cursor: auto\`) — the one place in the app where something that opens showed no hand |
| now | a **branch** shows the hand (\`cursor: pointer\`), set once in \`theme.ts\`'s \`treeView\`, so any tree after this one does the same |
| a leaf | keeps the arrow — it opens nothing, and the hand would promise a click that does nothing |
| the rest of the app | checked: every list row, phone block and card that opens a page already shows the hand (\`cursor="pointer"\`, or \`PRESSABLE\` / \`LIFTS\`); the scan found no other row that opens something without it |

- Story: \`TheTreeReadsLikeATable\` reads a branch's cursor (\`pointer\`) and a leaf's (\`auto\`).

---

## a-picked-branch-keeps-its-whole-subtree

> Owner (Heri), in chat (2026-11-14): *"A"*, as recommended — to: categories are a tree (*Makanan › Snack › Keripik*); when a branch such as *Makanan* is picked on Discover's **Kategori** filter ([discover-filters-in-a-side-panel](products_decision.md#discover-filters-in-a-side-panel)), what does it show? ([a-product-has-one-category](#a-product-has-one-category) left it *"the screen's question"*.) A: the whole branch, Makanan and everything under it; B: only products filed directly under Makanan; C: the picker offers end categories only.

**The verdict.** A picked category keeps the products filed **under it or under any category below it** — *Makanan* keeps Makanan, Snack and Keripik products; *Keripik* keeps Keripik's alone. Any node may be picked, a branch or an end category. ⚠ Not built.

✅ **Built 2026-11-14** — Discover's Kategori sends `ProductDiscoverRequest.category_id`; product_service reads the node and every node below it once (`category_v1.SubtreeIDs`, a recursive CTE over category_service's own table, through the composition root's `CategoryTree` seam) and keeps products filed on any of them; any node may be picked. Tests `subtree_test.go`, `product_discover_filters_test.go`, story `Filters/KategoriKeepsTheBranch`, e2e `the_discover_cards.spec.ts` (Kategori).

---

## a-categorys-count-is-its-whole-branch

> Owner (Heri), in chat (2026-11-21): *"A"*, as recommended — to (#115, pictures `D:/hermes/profiles/revamp_dev/accepts/q115/` 01–04): on **Kategori**, the *Produk* count beside a branch (*Makanan* holding *Snack › Keripik*; 8 filed on Makanan, 40 on Snack, 72 on Keripik) — A: the whole branch, Makanan 120 · Snack 112 · Keripik 72, the same set Discover's Kategori filter keeps ([a-picked-branch-keeps-its-whole-subtree](#a-picked-branch-keeps-its-whole-subtree)); B: only the products filed directly on that node, Makanan 8 · Snack 40 · Keripik 72 (a node with none reads —); C: both, *8 · 120 total*. It answers the point [the-product-count-is-a-marked-sample](#the-product-count-is-a-marked-sample) left *"the owner's call when the count is built"* (and [a-product-has-one-category](../../business/product/context_decision.md#a-product-has-one-category)'s *"stays the screen's question"*).

**The verdict.** A category's *Produk* figure is **its whole branch**: the live products filed on it and on every category under it, so a branch here reads the same number Discover keeps when that branch is picked. One figure per row; the own-only count is not shown. As built in #115 (`productCountShown`, `pages/categories/productCounts.ts`).

---

## a-category-holding-products-is-not-deleted

> Owner (Heri), in revamp_dev's desktop chat (2026-12-08): **"A"**, as recommended — to *"5 of 8: deleting a category that still has products. Today Delete is allowed. Its products then appear on no row of Kategori, while Discover's branch filter still counts them, so the two counts can differ. **A** (recommended): Hapus is off while a category has products, as with sub-categories. You move the products first. **B**: deleting moves its products to the parent category. **C**: leave it as it is today."* — pictures `D:/hermes/profiles/revamp_dev/accepts/q_category_delete/` (01 the mock of A, 02 B, 03 today; README there). Found by #115; asked from the backlog's *Waiting on the owner*.

**The verdict.** A category that still has products filed on it cannot be deleted, exactly as one with sub-categories cannot ([the-category-page-is-a-tree](#the-category-page-is-a-tree)): in its ⋯, **Hapus** is off with *Masih ada N produk di kategori ini* under it (en *This category still holds N products*); the person moves the products (or files them elsewhere) first.

| | |
| --- | --- |
| which products | the live ones filed on that category — the figure the page already shows (`ProductCategoryCounts`); a category Hapus can reach has no sub-categories, so its own count is its branch's |
| both reasons | sub-categories win the hint when a node has both (*Hapus sub-kategorinya dulu*) |
| ⚠ my spec — the server | refuses too: `CategoryDelete` answers FailedPrecondition when a live product is still filed on the category (category_service asks product_service, as it refuses active children), so a product filed since the page read meets the refusal as a toast, as a sub-category added elsewhere does |
| ⚠ my spec — archived products | they do not hold Delete (not in the count); an archived product keeps its category id and reads no category |

⛔ Not built — the build card is filed on the board (tier 4).

✅ **Built 2026-12-08** (backlog #317) — the page's ⋯ › Hapus is off with *Masih ada N produk di kategori ini* (en *This
category still holds N products*) while live products are filed on the category, from the count it already reads
(`pages/categories/deleteBlock.ts`, sub-categories first); a refused delete shows its toast and the page re-reads
(`useDeleteCategory` invalidates on settle), so Hapus is then off with the reason. `CategoryDelete` refuses with
FailedPrecondition after its sub-category check, asking product_service through `category_v1.FiledProducts` →
`product_v1.LiveProductsFiled` on its own transaction (`cmd/app_development/category_filed_products.go`); archived
products do not hold it. Tests `category_delete_test.go`, `live_products_filed_test.go`, `category_filed_products_test.go`
(live / only archived / none, and a product filed since the page read), stories *Pages/Categories/Categories/Actions* ›
*Delete off with products* (also id, phone), *Delete off — sub-categories win*, *Delete — archived products do not hold
it*, *Delete refused since the read — a toast, then off*. ⚠ A product saved WHILE the delete runs still lands on the
deleted category (proved, `category_delete_race_test.go`) — the fix is product_service's half:
[audits/services/category_service/concurrency/CategoryDelete.md](../../../audits/services/category_service/concurrency/CategoryDelete.md).

🔄 *(2026-12-08)* ⚠ my spec — **product_service closes the race's other half** (backlog #318, built as a card): a
product create or edit naming a category that is deleted (or never existed) is refused with *Kategori ini sudah dihapus —
pilih kategori lain* (en *This category was deleted — pick another*), and `CategoryDelete` takes the category row
`FOR UPDATE` so a product save and the delete cannot both pass. Owner A's rule (*Hapus is off while a category has
products*) then holds under a race too; no owner question — nobody files a product on a deleted category.

✅ **Built 2026-12-08** (backlog #318) — a product is filed only on a live category: `ProductCreate`, and
`ProductUpdate` when it MOVES the product, ask category_service through `CategoryTree.LockLive` (`category_v1.LockLive`,
`cmd/app_development/product_categories.go`) on the write's own transaction and refuse a deleted or unknown category —
FailedPrecondition with a `ProductCategoryDeleted` detail (`product_v1/product_category_live.go`). `CategoryDelete` takes
the category row `FOR UPDATE` before it counts (`lockForDelete`) while the write holds it `FOR KEY SHARE`, so a save
racing the delete either waits and is refused, or is waited for and counted — the audit's finding is flipped
([CategoryDelete.md](../../../audits/services/category_service/concurrency/CategoryDelete.md) ✅ fixed;
`category_delete_race_test.go`, both orders, 2 mutations killed). ⚠ my spec, as built: the product form says the
refusal UNDER Kategori (*Kategori ini sudah dihapus — pilih kategori lain*, en *This category was deleted — pick
another*), as a taken code is said under the code, not as a toast — Save held and its ready line naming *kategori yang
masih ada* until another category is picked, and the category list read again so the deleted node leaves the picker;
an edit sending the category the product already has is not a move and is not asked (as an untouched code part is no
correction), so a product left on a category deleted before #317 still saves its name; a service built without the
reader refuses every create and move (Unavailable). Tests `product_v1/product_category_live_test.go`,
`category_v1/lock_live_test.go`, `cmd/app_development/product_category_live_test.go` (the real seam), stories
*Pages/Products/ProductForm/Save* › *Category deleted since*, *Moved to a deleted category* (2 mutations killed).

✅ **Built 2026-12-08** (backlog #319) — ⚠ my spec, as the card set it: a sub-category never lands under a deleted
parent. `CategoryCreate`, and `CategoryUpdate` when it MOVES a category, read the parent `FOR KEY SHARE` by id
(`holdParent`, `category_v1/lock_live.go`) and hold it until the save commits; `CategoryDelete` already takes it
`FOR UPDATE` before counting its sub-categories, so a sub-category added or moved at the same moment as its parent's
delete is either waited for and counted (the delete refused — it has sub-categories) or waits and is refused itself.
A deleted parent — deleted before the call or by a delete it waited for — is FailedPrecondition, *the parent category
was deleted — pick another*; an id that never was a category stays InvalidArgument, *parent category not found*. ⚠ my
spec, the page: a refused create or move re-reads the tree too (`useSaveCategory` `onSettled`, as a refused delete
does), so a parent deleted since the page read leaves the tree and the pickers, and the dialog shows the server's
sentence as it shows a duplicate name. Proved in
[CategoryDelete.md](../../../audits/services/category_service/concurrency/CategoryDelete.md) finding 2 (four orders,
`category_v1/parent_hold_race_test.go`, 2 lock mutations killed); tests `category_v1/parent_hold_test.go`, stories
*Pages/Categories/Categories/Create* › *Parent deleted since the read* and *…/Actions* › *Move — target deleted since
the read* (the re-read's mutation killed).

🔄 *(2026-12-22, backlog #526)* The deleted-category refusal's detail is now `ProductServiceError`'s `category_deleted` case ([each-service-declares-its-refusals-as-one-error-oneof](../architecture/context_decision.md#each-service-declares-its-refusals-as-one-error-oneof)) — the standalone `ProductCategoryDeleted` message is folded in. The code, the sentence and what the product form says under Kategori are unchanged; `categoryDeletedOf` reads the new case.
