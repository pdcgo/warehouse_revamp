// WHY A CATEGORY'S HAPUS IS OFF — the one place the rule is made; the row's ⋯ draws whatever this answers.
//
//   children  it still has sub-categories (the-category-page-is-a-tree) — *Hapus sub-kategorinya dulu*
//   products  it still has live products filed on it (a-category-holding-products-is-not-deleted) — *Masih ada N produk di
//             kategori ini*, N being the page's own count (ProductCategoryCounts); a category Hapus can reach has no
//             sub-categories, so its own count is its branch's
//
// Sub-categories WIN when both hold. While the count has not landed (or failed) only the sub-categories can hold it: the
// server refuses a category still holding products either way, and its refusal shows as a toast.

export type DeleteBlock = { reason: "children" } | { reason: "products"; count: number };

/** Why Hapus is off for a category with `children` active sub-categories and `products` live products of its own (undefined = not read yet); null = it may be deleted. */
export function deleteBlockOf(children: number, products: number | undefined): DeleteBlock | null {
  if (children > 0) return { reason: "children" };
  if ((products ?? 0) > 0) return { reason: "products", count: products! };

  return null;
}
