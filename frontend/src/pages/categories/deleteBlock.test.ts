import { describe, expect, it } from "vitest";

import { deleteBlockOf } from "./deleteBlock";

// WHY HAPUS IS OFF (a-category-holding-products-is-not-deleted, the-category-page-is-a-tree) — deleteBlock.ts.

describe("deleteBlockOf", () => {
  it("lets an empty leaf be deleted — no sub-category, no live product", () => {
    expect(deleteBlockOf(0, 0)).toBeNull();
  });

  it("holds a leaf with live products, naming how many", () => {
    expect(deleteBlockOf(0, 1)).toEqual({ reason: "products", count: 1 });
    expect(deleteBlockOf(0, 72)).toEqual({ reason: "products", count: 72 });
  });

  it("holds a category with sub-categories", () => {
    expect(deleteBlockOf(2, 0)).toEqual({ reason: "children" });
  });

  it("names the sub-categories when both hold", () => {
    expect(deleteBlockOf(1, 8)).toEqual({ reason: "children" });
  });

  it("leaves Hapus to the server while the count has not landed", () => {
    expect(deleteBlockOf(0, undefined)).toBeNull();
    expect(deleteBlockOf(3, undefined)).toEqual({ reason: "children" });
  });
});
