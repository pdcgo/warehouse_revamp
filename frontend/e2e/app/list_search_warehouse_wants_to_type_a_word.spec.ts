import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { WORD, nothingHalfWay, openList, searchOf, typeTheWord, watch } from "../shared/settled_search";

// A WAREHOUSE LIST'S SEARCH SETTLES IN ITS BOX (#500 — the-list-searches-settle-in-their-box-warehouse-first,
// docs/development_lifecycle_decision.md). The box holds what is typed; the page gets the word once typing pauses
// (250 ms) — then the address (?q=), Hapus Filter and the list's read follow it, once, with the WHOLE word. No
// acceptance then: the decision is a speed fix whose one visible change is that the address follows the word after the
// last key instead of at the first. The stories pin the renders a key costs (*A typed word is one read*); this spec
// pins the same rule in the real app — the real router writing the address, the real server answering — on each of the
// 8 warehouse lists the slice moved, a phone, and Hapus Filter right after a settled word (#487's guard). The selling and
// every-team lists (#501) are list_search_selling_wants_to_type_a_word.spec.ts; the helpers are shared/settled_search.ts.

const LISTS = [
  { name: "Warehouse Orders (the pick queue)", path: "/warehouse-orders", search: "warehouse-orders-search" },
  { name: "Restock (inbound)", path: "/inventories/restock", search: "restock-inbound-search" },
  { name: "Transfers", path: "/inventories/transfer", search: "transfer-search" },
  { name: "Returns", path: "/inventories/returns", search: "return-list-search" },
  { name: "Batches", path: "/inventories/batches", search: "batches-search" },
  { name: "Products (the stock)", path: "/products", search: "inventory-search" },
  { name: "Parcels to Ship", path: "/inventories/custom-shipments", search: "custom-shipment-search" },
  { name: "Racks", path: "/inventories/racks", search: "rack-search" },
] as const;

let warehouse = "";

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  // A warehouse of the spec's own, root its owner — the lists need nothing in them: the search is what is read.
  const created = await api(page, "team.v1.TeamService/TeamCreate", {
    name: `E2E Settled Search ${SUFFIX}`,
    teamCode: `SQ${SUFFIX}`,
    type: "TEAM_TYPE_WAREHOUSE",
    ownerUserId: ROOT_USER_ID,
  });
  warehouse = String(created.team.id);
  await page.close();
});

for (const list of LISTS) {
  test(`${list.name}: a word typed in the search reaches the address and the read whole, once typing pauses`, async ({ page }) => {
    await openList(page, warehouse, list.path, list.search);
    const seen = await watch(page, WORD);

    await typeTheWord(page, list.search, WORD);

    await test.step("no address and no read carried a piece of the word", async () => {
      await nothingHalfWay(seen, WORD);
    });
  });
}

test("on a phone, the pick queue's search stays in the strip's row and reaches the address and the read whole", async ({ page }) => {
  await openList(page, warehouse, "/warehouse-orders", "warehouse-orders-search", true);
  // The phone strip: the search in the row, the other filters behind its Filter button.
  await expect(page.getByTestId("warehouse-orders-filters-open")).toBeVisible();
  const seen = await watch(page, WORD);

  await typeTheWord(page, "warehouse-orders-search", WORD);

  await test.step("no address and no read carried a piece of the word", async () => {
    await nothingHalfWay(seen, WORD);
  });
});

test("Racks: Hapus Filter right after a settled word empties the box and the address, and the word does not come back", async ({
  page,
}) => {
  await openList(page, warehouse, "/inventories/racks", "rack-search");
  const seen = await watch(page, WORD);
  await typeTheWord(page, "rack-search", WORD);

  // The racks' strip has no Hapus Filter any more — its only filter is the search, and the box's own × empties it
  // (a-search-alone-has-no-reset, frontend context_decision.md, 2026-12-26). The × is the clear this guard now rides on
  // (#487's): the box empties at once, the address follows, and the old word is never handed back.
  await expect(page.getByTestId("racks-filter-clear")).toHaveCount(0);
  await page.getByTestId("rack-search-clear").click();
  await expect(page.getByTestId("rack-search")).toHaveValue("");
  await expect(page).not.toHaveURL(/[?&]q=/);

  // A second word, typed after: once it has settled, at least one pause has run out since Hapus Filter — the window
  // where an old word handed back would have reached the address.
  const next = "qzw";
  const asked = page.waitForRequest((req) => searchOf(req, next) === next);
  await page.getByTestId("rack-search").pressSequentially(next);
  await asked;
  await expect(page).toHaveURL(new RegExp(`[?&]q=${next}(&|$)`));

  const addresses = (await seen.addresses()).map((q) => q ?? "");
  const cleared = addresses.indexOf("", addresses.indexOf(WORD));
  expect(cleared, `the address emptied after ${WORD}: ${JSON.stringify(addresses)}`).toBeGreaterThan(0);
  expect(addresses.slice(cleared).filter((q) => q === WORD), `the old word back in the address: ${JSON.stringify(addresses)}`).toEqual([]);
});
