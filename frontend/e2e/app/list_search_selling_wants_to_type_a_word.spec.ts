import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, api, login, sellerOfRoot } from "../shared/restock_helpers";
import { WORD, addressHolds, nothingHalfWay, openList, searchOf, typeTheWord, watch } from "../shared/settled_search";

// A SELLING OR EVERY-TEAM LIST'S SEARCH SETTLES IN ITS BOX (#501 — the-list-searches-settle-in-their-box-warehouse-first,
// docs/development_lifecycle_decision.md; the warehouse lists are #500's list_search_warehouse_wants_to_type_a_word).
// The box holds what is typed; the page gets the word once typing pauses (250 ms) — then the address, Hapus Filter and
// the list's read follow it, once, with the WHOLE word. No acceptance then: a speed fix whose one visible change is that
// the address follows the word after the last key instead of at the first. The stories pin the renders a key costs
// (*A typed word is one read* ×16); this spec pins the same rule in the real app — the real router writing the address,
// the real server answering — on each of the 15 lists the slice moved, on a phone for the two phone strips worth one
// (My Products, the heaviest; Liability, whose phone strip is a box of its own), and on Entri Toko's Clear Filters,
// which the owner wants to move the read ONCE (shop-entries-search-the-reference, its 2026-12-10 🔄, owner B).

type List = {
  name: string;
  path: () => string;
  search: string;
  /** The address parameter the word is kept in; `null` — page state, never the address (Bundles). */
  param?: string | null;
  /** A tab to open before the search is on screen. */
  tab?: string;
};

let seller = "";
let supplier = "";

const LISTS: List[] = [
  { name: "My Products", path: () => "/products", search: "product-search" },
  { name: "Orders", path: () => "/orders", search: "orders-search" },
  { name: "Restock", path: () => "/inventories/restock", search: "restock-search" },
  { name: "Custom Shipments", path: () => "/inventories/custom-shipments", search: "custom-shipment-search" },
  { name: "Order Drafts", path: () => "/order-drafts", search: "order-drafts-search" },
  { name: "My Suppliers", path: () => "/inventories/suppliers", search: "supplier-search" },
  { name: "Supplier Report", path: () => "/inventories/suppliers/report", search: "supplier-report-search" },
  { name: "Discover Supplier", path: () => "/inventories/suppliers/discover", search: "discover-suppliers-search" },
  { name: "Shops", path: () => "/shops", search: "shop-search" },
  { name: "Bundles", path: () => "/products/bundles", search: "bundle-search", param: null },
  { name: "Accounts › Expenses", path: () => "/expenses", search: "expenses-filter-search" },
  { name: "Liability", path: () => "/liability", search: "liability-search" },
  { name: "Settlement › Shop Entries", path: () => "/settlement/shop-entries", search: "shop-entries-search" },
  { name: "a supplier's Stores tab", path: () => `/inventories/suppliers/${supplier}`, search: "channels-search", param: "store.q" },
  {
    name: "a supplier's Products tab",
    path: () => `/inventories/suppliers/${supplier}`,
    search: "products-search",
    param: "product.q",
    tab: "supplier-tab-products",
  },
];

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  // A selling team of the spec's own, root its owner, and one supplier of it for the supplier page's two tabs — the
  // lists need nothing in them: the search is what is read.
  seller = await sellerOfRoot(page, "LS");
  supplier = String(
    (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: seller, name: `E2E Settled Search Supplier ${SUFFIX}` }))
      .supplier.id,
  );
  await page.close();
});

for (const list of LISTS) {
  const param = list.param === undefined ? "q" : list.param;
  const where = param === null ? "the read" : "the address and the read";
  test(`${list.name}: a word typed in the search reaches ${where} whole, once typing pauses`, async ({ page }) => {
    if (list.tab) {
      await openList(page, seller, list.path(), list.tab);
      await page.getByTestId(list.tab).click();
      await expect(page.getByTestId(list.search)).toBeVisible();
    } else {
      await openList(page, seller, list.path(), list.search);
    }
    const seen = await watch(page, WORD, param ?? "q");

    await typeTheWord(page, list.search, WORD, param);

    await test.step("no address and no read carried a piece of the word", async () => {
      await nothingHalfWay(seen, WORD);
    });
  });
}

for (const phone of [
  { name: "My Products", path: "/products", search: "product-search", strip: "products-filter-open" },
  { name: "Liability", path: "/liability", search: "liability-search", strip: "liability-filters-open" },
]) {
  test(`on a phone, ${phone.name}: the search stays in the strip's row and reaches the address and the read whole`, async ({ page }) => {
    await openList(page, seller, phone.path, phone.search, true);
    // The phone strip: the search in the row, the other filters behind its Filter button.
    await expect(page.getByTestId(phone.strip)).toBeVisible();
    const seen = await watch(page, WORD);

    await typeTheWord(page, phone.search, WORD);

    await test.step("no address and no read carried a piece of the word", async () => {
      await nothingHalfWay(seen, WORD);
    });
  });
}

// The filter a ShopSettlementEntryList read asked: its search and its kinds (an empty field is left out of the JSON).
function entriesFilterOf(postData: string | null) {
  const body = JSON.parse(postData ?? "{}") as { filter?: { q?: string; settlementTypes?: string[] } };
  return { q: body.filter?.q ?? "", kinds: body.filter?.settlementTypes ?? [] };
}

test("Shop Entries: Clear Filters with a search and a kind set asks one read — the cleared list — and the word does not come back", async ({
  page,
}) => {
  // A kind set through the address (the report's By shop row opens the list this way), then a word typed.
  await openList(page, seller, "/settlement/shop-entries?kind=fund", "shop-entries-search");
  await typeTheWord(page, "shop-entries-search", WORD);
  await expect(page).toHaveURL(/[?&]kind=fund(&|$)/);

  const reads: { q: string; kinds: string[] }[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().endsWith("/ShopSettlementEntryList")) reads.push(entriesFilterOf(req.postData()));
  });

  await test.step("Clear Filters empties the box and the address at once", async () => {
    await page.getByTestId("shop-entries-filters-clear").click();
    await expect(page.getByTestId("shop-entries-search")).toHaveValue("");
    await expect(page).not.toHaveURL(/[?&](q|kind)=/);
  });

  // A second word, typed after: once it has settled, at least one pause has run out since Clear Filters — the window
  // where the old word handed back, or the search cleared a beat after the kind, would have asked a read of its own.
  const next = "qzw";
  const asked = page.waitForRequest((req) => searchOf(req, next) === next);
  await page.getByTestId("shop-entries-search").pressSequentially(next);
  await asked;
  await expect(page).toHaveURL(addressHolds("q", next));

  await test.step("the reads since Clear Filters: the cleared list once, then the next word — nothing between", async () => {
    expect(reads, `the reads since Clear Filters: ${JSON.stringify(reads)}`).toEqual([
      { q: "", kinds: [] },
      { q: next, kinds: [] },
    ]);
  });
});
