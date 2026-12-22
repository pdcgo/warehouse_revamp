# CategoryDelete — concurrency audit

**Verdict:** ✅ **fixed** (2026-12-08, backlog #318) — a product write filing onto a category now holds the category row
`FOR KEY SHARE` (`category_v1.LockLive`, asked by product_service through `cmd/app_development/product_categories.go`)
and `CategoryDelete` takes it `FOR UPDATE` before it counts anything, so the two serialise either way round. Re-proved by
the flipped interleave tests below. Since backlog #319 a sub-category created or moved under the category holds the same
row the same way (`holdParent`), so the sub-category count is race-safe too (finding 2). *Was:* 🔴 unsafe — a product saved in a transaction still in flight while a category
was deleted landed on the deleted category, live: Kategori showed it on no row while Discover's branch filter still
counted it.

> The report stays as the before/after record.

**Proved:** 2026-12-08 · `category_service/category_v1/category_delete.go` + `lock_live.go` (+ `category_create.go`,
`category_update.go` — #319), `product_service/product_v1/product_category_live.go` (through
`cmd/app_development/category_filed_products.go` and `product_categories.go`) · `cmd/app_development/category_delete_race_test.go` and `category_v1/parent_hold_race_test.go` (`-tags raceaudit`)
**Isolation:** READ COMMITTED

| | |
| --- | --- |
| race | one `ProductCreate` (A) filing a product on category X, one `CategoryDelete` of X (B), on a seeded empty leaf |
| result before #318 | X deleted with 1 live product filed on it |
| result now | product first: the delete waits ~300 ms (the schedule's grace), then is refused (FailedPrecondition, the category holds products) · delete first: the product write waits, then is refused (FailedPrecondition + `ProductServiceError.category_deleted`) |

```sh
go test -tags raceaudit -p 1 -count=1 -run 'TestInterleave_CategoryDelete' -v ./backend/cmd/app_development/
go test -tags raceaudit -p 1 -count=1 -run 'TestInterleave_CategoryParent' -v ./backend/services/category_service/category_v1/
```

---

## The losing interleaving (before #318)

```mermaid
sequenceDiagram
    participant A as product write (A)
    participant DB as postgres
    participant B as CategoryDelete (B)

    A->>DB: BEGIN
    A->>DB: INSERT products (category_id = X) — not committed
    B->>DB: BEGIN
    B->>DB: count active sub-categories of X → 0
    B->>DB: count live products on X → 0 (A's row is not committed)
    B->>DB: UPDATE categories SET deleted = true WHERE id = X
    B->>DB: COMMIT
    A->>DB: COMMIT
    Note over DB: X is deleted, and a live product is filed on it
```

## The two interleavings now

```mermaid
sequenceDiagram
    participant A as ProductCreate (A)
    participant DB as postgres
    participant B as CategoryDelete (B)

    Note over A,B: product write first
    A->>DB: SELECT X FOR KEY SHARE → live
    A->>DB: INSERT products (category_id = X) — not committed
    B->>DB: SELECT X FOR UPDATE — waits for A
    A->>DB: COMMIT
    DB-->>B: lock granted
    B->>DB: count live products on X → 1 (A's row is committed now)
    B-->>B: FailedPrecondition — the category holds products

    Note over A,B: delete first
    B->>DB: SELECT X FOR UPDATE, counts → 0, UPDATE deleted = true — not committed
    A->>DB: SELECT X FOR KEY SHARE — waits for B
    B->>DB: COMMIT
    DB-->>A: re-read X → deleted, no row
    A-->>A: FailedPrecondition + ProductServiceError.category_deleted — nothing inserted
```

---

## What the handler does

| Step | Statement | Locks | Safe? |
| --- | --- | --- | --- |
| 1 | `SELECT id FROM categories WHERE id = X AND NOT deleted LIMIT 1 FOR UPDATE` | X's row | ✅ waits for a product write holding X, and holds every later one off |
| 2 | `SELECT count(*) FROM categories WHERE parent_id = X AND NOT deleted` | none | ✅ runs after step 1's wait, so a sub-category created or moved under X in flight has committed and is counted (finding 2) |
| 3 | `SELECT count(*) FROM products WHERE category_id = X AND NOT archived` (product_service's, in B's tx) | none | ✅ runs after step 1's wait, so a product that was in flight has committed and is counted |
| 4 | `UPDATE categories SET deleted = true WHERE id = X` | X's row (already held) | ✅ |

The product side (`ProductCreate`, and `ProductUpdate` when it MOVES the product to another category):
`SELECT id FROM categories WHERE id = X AND NOT deleted LIMIT 1 FOR KEY SHARE` inside the write's own transaction, before
the insert / update. KEY SHARE conflicts only with FOR UPDATE: a rename or a move of the category (FOR NO KEY UPDATE)
never waits on a product save, and two saves on one category never wait on each other. An edit sending the category the
product already has is not a move and takes no lock — the product is already filed there, committed, so the delete
counts it.

---

## Findings

### 1. A product filed during the delete lands on a deleted category — ✅ fixed

Pattern 2 (check-then-act): B checked *no live product on X* and acted on it, while A's insert — invisible under READ
COMMITTED — committed after. Was pinned by `…ProductInFlightLandsOnADeletedCategory`; now flipped into
`TestInterleave_CategoryDelete_AProductInFlightHoldsTheDelete` (B blocks, then is refused) and joined by
`TestInterleave_CategoryDelete_ADeleteInFlightRefusesTheProduct` (A blocks, then is refused). The committed-first half
still holds: `…ProductCommittedFirstIsRefused`. All three file the product through the real `ProductCreate`, so the
seam is part of what is proved.

```
| 1 | A | file a product on it (not committed) | 2ms   | ok |
| 2 | B | CategoryDelete                        | 308ms | ⏸ blocked, released on the other commit → failed_precondition: cannot delete a category that still holds product… |
| 3 | A | COMMIT                                | 1ms   | ok |
| 4 | B | COMMIT                                | 6ms   | ok |

| 1 | B | CategoryDelete (not committed)        | 2ms   | ok |
| 2 | A | file a product on it                  | 308ms | ⏸ blocked, released on the other commit → failed_precondition: this category was deleted — pick another (categ… |
| 3 | B | COMMIT                                | 6ms   | ok |
| 4 | A | COMMIT                                | 3ms   | ok |
```

Mutation: dropping either half — B's `FOR UPDATE` (back to the plain active check) or A's `FOR KEY SHARE` — makes both
flipped tests fail (*did not wait … the race is open again*).

The same check also closes the stale-form case the audit named: a product form opened before the category was deleted
and saved after it meets the same refusal (`cmd/app_development/product_category_live_test.go`), minutes apart rather
than milliseconds.

### 2. A sub-category created or moved under X during X's delete lands under a deleted parent — ✅ fixed (#319)

Pattern 2 again, on step 2: `CategoryCreate` and a moving `CategoryUpdate` checked the parent with a plain read. Since
#318's `FOR UPDATE` in step 1, the **create / move first** order was already held — the insert's (or the update's)
foreign-key check on `parent_id` takes X `FOR KEY SHARE` by itself, so the delete waited and counted it. The **delete
first** order was open: the plain read saw X live (the delete not committed yet), the foreign-key check then waited for
the delete and found X's row still there (a soft delete), and the sub-category landed live under a deleted parent.

Now the parent is read `FOR KEY SHARE` by id alone (`holdParent`): a waiter re-reads the committed version and is refused
with FailedPrecondition (*the parent category was deleted — pick another*); an id that is no category stays
InvalidArgument. All four orders in `category_v1/parent_hold_race_test.go`:

```
| 1 | A | CategoryCreate under P (not committed) | 4ms   | ok |
| 2 | B | CategoryDelete P                       | 314ms | ⏸ blocked, released on the other commit → failed_precondition: cannot delete a category that has sub-categories |

| 1 | B | CategoryDelete P (not committed)       | 2ms   | ok |
| 2 | A | CategoryCreate under P                 | 309ms | ⏸ blocked, released on the other commit → failed_precondition: the parent category was deleted — pick another |

| 1 | A | move C under P (not committed)         | 3ms   | ok |
| 2 | B | CategoryDelete P                       | 310ms | ⏸ blocked, released on the other commit → failed_precondition: cannot delete a category that has sub-categories |

| 1 | B | CategoryDelete P (not committed)       | 2ms   | ok |
| 2 | A | move C under P                         | 307ms | ⏸ blocked, released on the other commit → failed_precondition: the parent category was deleted — pick another |
```

Mutation: `holdParent` without `FOR KEY SHARE` fails both delete-first tests (*= <nil>, want FailedPrecondition* — the
sub-category is written under the deleted parent) while both create/move-first tests still pass (the foreign key's own
lock, above); `lockForDelete` without `FOR UPDATE` fails all four (*did not wait — the race is open again*).

---

## Not proved

- A rename or move of X ITSELF while X is being deleted: `CategoryUpdate`'s check of the category it edits is a plain
  read, so its UPDATE waits for the delete and then writes to the deleted row and answers as saved. Nothing lands under a
  deleted parent and no product or sub-category is lost (X had none, or the delete was refused); the page's re-read drops
  X. Not raced.

## History

| Date | Verdict | |
| --- | --- | --- |
| 2026-12-08 | 🔴 | the products check added (backlog #317); the in-flight window proved and pinned |
| 2026-12-08 | ✅ | backlog #318 — the product write holds the category `FOR KEY SHARE`, the delete takes it `FOR UPDATE` first; the pinned test flipped, the delete-first order added |
| 2026-12-08 | ✅ | backlog #319 — a sub-category create / move holds its parent `FOR KEY SHARE` (`holdParent`), a deleted parent is FailedPrecondition; four orders raced, 2 mutations killed |
