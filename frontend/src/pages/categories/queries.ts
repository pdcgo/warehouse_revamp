import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { categoryClient, productClient } from "../../api/clients";
import { key } from "../../api/queryClient";
import { categoryTreeQuery } from "../../features/categories/queries";

// The category screen's reads (#176).
//
// GLOBAL reference data — no team in the key. The taxonomy is the same for everyone, which is why
// `key.categories` is one of the three non-scoped helpers in api/queryClient.ts. Putting a team in
// this key would give every team its own copy of an identical tree.
//
// The tree is the SAME entry CategorySelect reads (features/categories/queries.ts, #121) — on the plain always-fresh
// default here, because this screen is where root works on it.
export function useCategories() {
  return useQuery(categoryTreeQuery());
}

// HOW MANY PRODUCTS EACH CATEGORY HOLDS — every team's live products filed DIRECTLY on each node, keyed by category id
// (ProductCategoryCounts; Root / the Administrator, as this page is). A branch's figure is the page's to make from these
// and the tree (productCounts.ts). Under the `categories` prefix, so a category write re-reads it with the tree.
export function useCategoryProductCounts() {
  return useQuery({
    queryKey: key.categories({ view: "productCounts" }),
    queryFn: async () => {
      const res = await productClient.productCategoryCounts({});

      return new Map(res.counts.map((c) => [c.categoryId.toString(), Number(c.products)]));
    },
  });
}

export function useInvalidateCategories() {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: ["categories"] });
}

// ── Writes (#177) ───────────────────────────────────────────────────────────────────────────────
//
// The write declares what it invalidates; see src/expenses/queries.ts for why that beats an `onDone`
// callback the parent had to remember to wire.
//
// ONLY `categories` is invalidated, and that is worth stating because a category change looks like it
// should touch products. It does not: a product stores `category_id` alone (no denormalised name), so
// a rename cannot stale a product row — the name a product screen shows is read from THIS query, and
// invalidating it is what refreshes them both.

interface SaveCategoryVars {
  /** Set to rename or move an existing node; omitted to add one. */
  categoryId?: bigint;
  /** Absent on an edit = leave the name alone (a Move). Required to add one. */
  name?: string;
  /** Absent on an edit = leave the parent alone (a Rename); 0n = top-level. */
  parentId?: bigint;
}

// Rename and Move are TWO edits of one RPC — CategoryUpdate's fields are optional, so each sends only its own and the
// other is left as it is on the server, not overwritten with what a form happened to hold.
//
// A REFUSED save re-reads too (onSettled, as a refused delete does): the server refuses a parent deleted since the page
// read (FailedPrecondition, backlog #319) and a name another sibling took meanwhile, and the re-read takes the deleted
// node out of the tree — and out of the pickers — instead of leaving it there to be refused again.
export function useSaveCategory() {
  const invalidate = useInvalidateCategories();

  return useMutation({
    mutationFn: async ({ categoryId, name, parentId }: SaveCategoryVars) =>
      categoryId === undefined
        ? await categoryClient.categoryCreate({ name: name ?? "", parentId: parentId ?? 0n })
        : await categoryClient.categoryUpdate({ categoryId, name, parentId }),
    onSettled: () => invalidate(),
  });
}

// A REFUSED delete re-reads too (onSettled, not onSuccess): the server refuses a category that gained a sub-category or a
// live product since the page read (a-category-holding-products-is-not-deleted), and the re-read turns its Hapus off with
// the reason, instead of leaving a Hapus that is refused again on the next try.
export function useDeleteCategory() {
  const invalidate = useInvalidateCategories();

  return useMutation({
    mutationFn: (vars: { categoryId: bigint }) => categoryClient.categoryDelete(vars),
    onSettled: () => invalidate(),
  });
}
