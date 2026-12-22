// category_service as Storybook's stub — CategoryService of warehouse.category.v1.
//
// It plays the server's rules (backend/services/category_service/category_v1), because a screen must already honour
// them:
//   one global tree           not team-scoped — every story reads the same taxonomy.
//   a parent must be live     create and update refuse a parent id that is no category (InvalidArgument), and one that
//                             was deleted (FailedPrecondition — the server holds the parent live until the save commits,
//                             backlog #319, so one deleted since the page read meets this refusal too).
//   never its own parent      update refuses a category as its own parent (InvalidArgument).
//   a name once per parent    a second "Audio" under Elektronik is refused (AlreadyExists); the same name under
//                             another parent is fine.
//   a delete is soft          and refused while the category still has sub-categories (FailedPrecondition) — and,
//                             after that, while live products are still filed on it (a-category-holding-products-is-
//                             not-deleted): product_service's count, which productStub answers (filedProductsFrom).
//
// ⚠ The server does NOT refuse a deeper cycle (moving Elektronik under its own Headphone) — only a category as its
// own parent — so neither does this stub. The edit dialog's picker is what keeps a category's own subtree out of
// reach.
//
// WRITEABLE: a category added in one step is in the tree in the next. Module state survives between stories in one
// tab — preview.tsx calls `resetCategoryStub()` in its `beforeEach`.

import { Code } from "@connectrpc/connect";

import { categories as categoryFixtures } from "./fixtures";
import { categoryRefusal } from "./refusalStub";

interface CategoryRow {
  id: bigint;
  name: string;
  parentId: bigint;
  deleted: boolean;
}

let rows: CategoryRow[] = [];

export function resetCategoryStub() {
  rows = categoryFixtures.map((c) => ({ ...c, deleted: false }));
}

resetCategoryStub();

/** A STORY'S SETUP: a taxonomy with nothing in it yet. `resetCategoryStub` (preview's beforeEach) brings it back. */
export function clearCategoriesForStory() {
  rows = [];
}

/** A STORY'S SETUP: THIS tree instead of the fixtures' — `resetCategoryStub` (preview's beforeEach) brings them back. */
export function categoriesForStory(tree: { id: bigint; name: string; parentId: bigint }[]) {
  rows = tree.map((c) => ({ ...c, deleted: false }));
}

/** A STORY'S STEP: somebody else deletes this category AFTER the page read the tree — the page still shows it. */
export function deleteCategoryForStory(id: bigint) {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no category ${id} in the stub`);
  row.deleted = true;
}

const live = () => rows.filter((r) => !r.deleted);

// HOW MANY LIVE PRODUCTS ARE FILED ON A CATEGORY — product_service's, asked as the server's delete asks it
// (cmd/app_development/category_filed_products.go). productStub hands its count in (it imports this file already, so this
// file never imports it back); none until it does.
let liveProductsOn: (categoryId: bigint) => number = () => 0;

export function filedProductsFrom(count: (categoryId: bigint) => number) {
  liveProductsOn = count;
}

/**
 * A category and every category below it, at any depth — the server's `category_v1.SubtreeIDs`, which Discover's
 * Kategori keeps (a-picked-branch-keeps-its-whole-subtree). A deleted node below is still walked, as there; an id that is
 * no category answers nothing.
 */
export function subtreeOf(categoryId: bigint): bigint[] {
  if (!rows.some((r) => r.id === categoryId)) return [];

  const out = [categoryId];
  for (let i = 0; i < out.length; i++) {
    for (const r of rows) {
      if (r.parentId === out[i] && !out.includes(r.id)) out.push(r.id);
    }
  }

  return out;
}

/**
 * Whether a product may be filed on a category — the server's `category_v1.LockLive`, which product_service asks on a
 * create or a category move (a-category-holding-products-is-not-deleted, #318): it exists and is not deleted.
 */
export function isLiveCategory(categoryId: bigint): boolean {
  return live().some((r) => r.id === categoryId);
}
const wire = (r: CategoryRow) => ({ id: r.id, name: r.name, parentId: r.parentId });

function find(id: bigint): CategoryRow {
  const row = live().find((r) => r.id === id);
  if (!row) throw categoryRefusal("category not found", Code.NotFound, { case: "categoryNotFound", value: {} });
  return row;
}

function requireParent(parentId: bigint) {
  if (parentId === 0n) return;

  const row = rows.find((r) => r.id === parentId);
  if (!row) {
    throw categoryRefusal("parent category not found", Code.InvalidArgument, { case: "parentNotFound", value: { parentId } });
  }

  if (row.deleted) {
    throw categoryRefusal("the parent category was deleted — pick another", Code.FailedPrecondition, {
      case: "parentDeleted",
      value: { parentId },
    });
  }
}

function requireUniqueName(name: string, parentId: bigint, self?: bigint) {
  if (live().some((r) => r.id !== self && r.parentId === parentId && r.name === name)) {
    throw categoryRefusal("a category with this name already exists under that parent", Code.AlreadyExists, { case: "nameTaken", value: {} });
  }
}

export const categoryService = {
  // The one full-tree read the pagination rule exempts (a picker needs every node to assemble the tree), so there is
  // no filter here — the drill-down happens in the component.
  categoryList: () => ({ categories: live().map(wire) }),

  categoryCreate: (req: { name: string; parentId: bigint }) => {
    requireParent(req.parentId);
    requireUniqueName(req.name, req.parentId);

    const id = rows.reduce((max, r) => (r.id > max ? r.id : max), 0n) + 1n;
    const row: CategoryRow = { id, name: req.name, parentId: req.parentId, deleted: false };
    rows.push(row);
    return { category: wire(row) };
  },

  categoryUpdate: (req: { categoryId: bigint; name?: string; parentId?: bigint }) => {
    if (req.parentId !== undefined && req.parentId === req.categoryId) {
      throw categoryRefusal("a category cannot be its own parent", Code.InvalidArgument, {
        case: "selfParent",
        value: { categoryId: req.categoryId },
      });
    }

    const row = find(req.categoryId);
    const parentId = req.parentId ?? row.parentId;
    requireParent(parentId);
    requireUniqueName(req.name ?? row.name, parentId, row.id);

    if (req.name !== undefined) row.name = req.name;
    row.parentId = parentId;
    return { category: wire(row) };
  },

  categoryDelete: (req: { categoryId: bigint }) => {
    const row = find(req.categoryId);
    const children = live().filter((r) => r.parentId === row.id).length;
    if (children > 0) {
      throw categoryRefusal("cannot delete a category that has sub-categories", Code.FailedPrecondition, {
        case: "hasChildren",
        value: { categoryId: row.id, children },
      });
    }

    const filed = liveProductsOn(row.id);
    if (filed > 0) {
      throw categoryRefusal(
        `cannot delete a category that still holds products (${filed}) — file them under another category first`,
        Code.FailedPrecondition,
        { case: "hasProducts", value: { categoryId: row.id, products: filed } },
      );
    }

    row.deleted = true;
    return {};
  },
};
