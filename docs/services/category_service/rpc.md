# category_service — RPC flows

## CategoryDelete — refused while the category still holds sub-categories or live products

A category is deleted softly (`deleted = true`, its name freed under its parent), and only when nothing is left under
it: no active sub-category ([the-category-page-is-a-tree](../../technical/frontend/categories_decision.md#the-category-page-is-a-tree))
and no live product filed on it
([a-category-holding-products-is-not-deleted](../../technical/frontend/categories_decision.md#a-category-holding-products-is-not-deleted)).
The products are product_service's, so the delete depends on it — through `category_v1.FiledProducts`, which the
composition root answers with `product_v1.LiveProductsFiled` on the delete's OWN transaction
([category_filed_products.go](../../../backend/cmd/app_development/category_filed_products.go)): every team's products
filed directly on the category, archived ones left out — the same set the Kategori page's count reads
(`ProductCategoryCounts`), so the page's Hapus is off exactly when the server would refuse.

| check, in order | refusal |
| --- | --- |
| the category is active | NotFound |
| no active sub-category | FailedPrecondition — *cannot delete a category that has sub-categories* (checked first, as the page's hint names them first; product_service is then not asked) |
| no live product filed on it | FailedPrecondition — *cannot delete a category that still holds products (N) — file them under another category first* |
| (a service built without the reader) | Unavailable — it cannot tell an empty category from a full one |

```mermaid
sequenceDiagram
  participant UI as Kategori — ⋯ › Hapus
  participant C as category_service
  participant P as product_service — LiveProductsFiled, in C's tx
  participant DB as categories · products
  UI->>C: CategoryDelete — category_id
  C->>DB: BEGIN
  C->>DB: the category is active? — its row FOR UPDATE, waiting for a product save or a sub-category create / move holding it
  C->>DB: count its active sub-categories
  alt it has sub-categories
    C-->>UI: FailedPrecondition — sub-categories
  else none
    C->>P: live products filed on it?
    P->>DB: count products WHERE category_id, NOT archived — products_category_idx
    alt one or more
      C-->>UI: FailedPrecondition — still holds N products
      Note over UI: a toast, and the page re-reads — Hapus is off with the reason
    else none
      C->>DB: UPDATE categories SET deleted = true
      C->>DB: COMMIT
      C-->>UI: ok
    end
  end
```

A product SAVED while the delete runs is serialised with it (backlog #318): the delete takes the category row `FOR UPDATE`
before it counts, and a product create — or an edit that moves a product to another category — holds the same row
`FOR KEY SHARE` through `category_v1.LockLive` (asked by product_service through
[product_categories.go](../../../backend/cmd/app_development/product_categories.go), on the write's own transaction).
A save in flight is waited for and then counted (the delete is refused); a save arriving during the delete waits, then
finds the category deleted and is refused itself — FailedPrecondition with `ProductServiceError.category_deleted` as its detail, which the
product form says under its Kategori field. A form opened before a delete and saved after it meets the same refusal.
Proved in [audits/services/category_service/concurrency/CategoryDelete.md](../../../audits/services/category_service/concurrency/CategoryDelete.md)
(✅ fixed); the product side's flow is [product_service's rpc.md](../product_service/rpc.md#a-product-is-filed-only-on-a-live-category-built-2026-12-08-backlog-318).

## CategoryCreate and a moving CategoryUpdate — the parent is held live (backlog #319)

A sub-category added under a parent, or a category moved under one, at the same moment as that parent's delete must not
land under a deleted parent: the delete's *no active sub-category* would otherwise pass on a count that cannot see the
uncommitted one. So the create — and an update that sends a non-zero `parent_id` — reads the parent `FOR KEY SHARE`
(`holdParent`, [lock_live.go](../../../backend/services/category_service/category_v1/lock_live.go)) and holds it until
it commits, the same pair the product write uses with the delete's `FOR UPDATE`.

| the parent | refusal |
| --- | --- |
| 0 — top level | none, nothing is read |
| an id that is no category | InvalidArgument — *parent category not found* (as before) |
| a deleted category — deleted before the call, or by a delete the call waited for | FailedPrecondition — *the parent category was deleted — pick another* |
| live | held `FOR KEY SHARE` until the insert / update commits |

```mermaid
sequenceDiagram
  participant A as CategoryCreate or a move — under P
  participant DB as categories
  participant B as CategoryDelete of P
  Note over A,B: create / move first
  A->>DB: SELECT P FOR KEY SHARE — live, held
  A->>DB: INSERT the sub-category, or UPDATE parent_id = P — not committed
  B->>DB: SELECT P FOR UPDATE — waits for A
  A->>DB: COMMIT
  B->>DB: count P's active sub-categories — 1, the committed one
  B-->>B: FailedPrecondition — sub-categories
  Note over A,B: delete first
  B->>DB: SELECT P FOR UPDATE, counts 0, UPDATE deleted = true — not committed
  A->>DB: SELECT P FOR KEY SHARE — waits for B
  B->>DB: COMMIT
  DB-->>A: P re-read — deleted
  A-->>A: FailedPrecondition — the parent was deleted, nothing written
```

The page re-reads its tree after a REFUSED create or move as well as a saved one (`useSaveCategory`, `onSettled`), so a
parent deleted since the page read leaves the tree and the pickers. Proved in
[CategoryDelete.md](../../../audits/services/category_service/concurrency/CategoryDelete.md) finding 2
(`category_v1/parent_hold_race_test.go`, `-tags raceaudit`).
