import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { api } from "../shared/restock_helpers";
import { login, orderGround, placeOrderByApi, switchToWarehouse, type OrderGround } from "../shared/order_ground";
import { pickTeam } from "../shared/pickers";

// THE WAREHOUSE'S PRODUCTS — what it holds, any team's, and the stock view of one of them (#144/#158), read by root
// working in a warehouse of the spec's own (root its Owner). Split out of orders.spec.ts (#163). The ground's product
// has a real history here, seeded in `beforeAll` through the contract: the ground's 50 received onto `e2e-seed`, a
// second delivery of 10 counted in with 2 broken and its 8 good split across two shelves (acc-01 5, acc-02 3) at a
// known cost, and one order placed against it.
//
// #446 (the-warehouse-product-pages-take-the-selling-shape) — both pages in the selling side's shape: the list's three
// cards over the whole narrowed list, the owner-team filter kept in the address, the Stock value and Last counted
// columns; the product page as ONE page of sections with a side nav instead of six tabs. For the owner filter and the
// cards a SECOND selling team's goods stand in the same warehouse: 4 units of its own product at Rp 5.000 a unit (a
// restock of Rp 20.000 with no shipping) on acc-01, counted once here; the ground's product is never counted.

let g: OrderGround;
// The second owner (#446): its team, its product, and what it holds here.
const other = { teamId: "", teamCode: "", teamName: "", productId: "", code: "", name: "" };

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "WP");

  // Saved lowercase (rack-codes-are-saved-lowercase).
  const shelves: string[] = [];
  for (const code of ["acc-01", "acc-02"]) {
    shelves.push(String((await api(page, "inventory.v1.RackService/RackCreate", { teamId: g.warehouseId, code })).rack.id));
  }
  const account = await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: g.sellerId,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: "E2E accept",
    holderName: "E2E",
    accountNumber: `E2E-ORD-WPA-${g.suffix}`,
    openingBalance: 0,
    openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
  });
  // Rp 100.000 for the 10 plus Rp 20.000 shipping — a cost a fulfilled restock freezes (#155), so the valuation is a
  // real figure rather than "Unknown".
  const delivery = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: g.sellerId,
    warehouseId: g.warehouseId,
    financeAccountId: account.account.id,
    shipmentCost: 20000,
    items: [{ productId: g.productId, productCode: g.code, name: g.productName, count: "10", total: 100000 }],
  });
  await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: g.warehouseId,
    requestId: delivery.request.id,
    lines: [
      {
        itemId: delivery.request.items[0].id,
        receivedCount: 10,
        brokenCount: 2,
        brokenNote: "crushed in transit",
        placements: [
          { placementId: shelves[0], quantity: 5 },
          { placementId: shelves[1], quantity: 3 },
        ],
      },
    ],
  });

  // The last order against it.
  await placeOrderByApi(page, g, g.customer, `250815WP${g.suffix}`);

  // #446 — THE SECOND OWNER: a selling team of its own (root its Owner) whose product came into the SAME warehouse by a
  // restock of 4 at Rp 20.000 (Rp 5.000 a unit, no shipping) onto acc-01, then counted there once (a recount that
  // changes nothing — StockAdjust RECOUNT to the 4 it holds), so its Last counted is today.
  other.teamCode = `OWPB${g.suffix}`;
  other.teamName = `E2E WP Second Owner ${g.suffix}`;
  other.teamId = String(
    (
      await api(page, "team.v1.TeamService/TeamCreate", {
        type: "TEAM_TYPE_SELLING",
        name: other.teamName,
        teamCode: other.teamCode,
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E WP446 ${g.suffix}` });
  other.name = `E2E WP Second Owner Product ${g.suffix}`;
  const product = (
    await api(page, "product.v1.ProductService/ProductCreate", {
      teamId: other.teamId,
      productCodePart: `B${g.suffix}`,
      name: other.name,
      categoryId: category.category.id,
    })
  ).product;
  other.productId = String(product.id);
  other.code = String(product.productCode);
  const otherAccount = await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: other.teamId,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: "E2E WP446",
    holderName: "E2E",
    accountNumber: `E2E-WP446-${g.suffix}`,
    openingBalance: 0,
    openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
  });
  const restock = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: other.teamId,
    warehouseId: g.warehouseId,
    financeAccountId: otherAccount.account.id,
    items: [{ productId: other.productId, productCode: other.code, name: other.name, count: "4", total: 20000 }],
  });
  await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: g.warehouseId,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: 4, placements: [{ placementId: shelves[0], quantity: 4 }] }],
  });
  await api(page, "inventory.v1.InventoryService/StockAdjust", {
    warehouseId: g.warehouseId,
    productId: other.productId,
    onHand: 4,
    reasonType: "STOCK_ADJUST_REASON_RECOUNT",
    rackId: shelves[0],
    reason: `E2E WP446 count ${g.suffix}`,
  });
  await page.close();
});

// A rupiah figure as a number — "Rp 96.000" → 96000.
const rupiah = (text: string) => Number(text.replace(/[^\d]/g, ""));

// Today as a table cell writes a day (lib/datetime formatUnixDateShort: "14 Dec", the year only past six months) and in
// full (formatUnixDate: "14 Dec 2026" — the badge's hover), in the app's language and Jakarta's day.
async function today(page: Page) {
  return page.evaluate(() => {
    const opts = { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" } as const;
    const lang = document.documentElement.lang || undefined;
    const p = Object.fromEntries(
      new Intl.DateTimeFormat(lang, opts).formatToParts(new Date()).map((x) => [x.type, x.value]),
    );
    return { short: `${p.day} ${p.month}`, full: new Date().toLocaleDateString(lang, opts) };
  });
}

// The list's read answered for the owner filter: the WarehouseStockList request whose body names the team.
const ownerAsked = (page: Page, teamId: string) =>
  page.waitForResponse(
    (res) =>
      res.url().endsWith("InventoryService/WarehouseStockList") &&
      (res.request().postData() ?? "").includes(`"ownerTeamId":"${teamId}"`),
  );

// A WAREHOUSE'S PRODUCTS IS WHAT IT HOLDS (a-warehouses-products-is-what-it-holds). It was #142's list of what the
// warehouse had been ASKED to handle — the restock arrangement, with the seller's catalogue columns read as "—" and the
// owner as "Team #1". Now it is every product with a batch here, any team's, at 0 too: the ground received this product
// into this warehouse, so it is listed, its owner named and its units on hand, searchable. The owner's actions and the
// seller's columns are not a warehouse's.
test("Products: a warehouse's Products lists what it holds, without the seller's columns", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await switchToWarehouse(page, g);
  await page.goto("/products");

  // The product the ground received here is on ITS list, even though a selling team owns it.
  const row = page.getByTestId(`stock-row-${g.code}`);
  await expect(row).toBeVisible();
  await expect(row).toContainText(g.productName);
  await expect(page.getByTestId(`stock-owner-${g.code}`)).not.toBeEmpty();
  await expect(page.getByTestId(`stock-owner-${g.code}`)).not.toContainText("Team #");
  await expect(page.getByTestId(`stock-onhand-${g.code}`)).toHaveText(/^\d+$/);

  // The OWNER's actions are not offered — a warehouse handles these products, it does not own them — and the seller's
  // columns (Cross markup, Lock, the cost range, the catalogue's figures) are not on its view.
  await expect(page.getByTestId(`edit-${g.code}`)).toHaveCount(0);
  await expect(page.getByTestId(`archive-${g.code}`)).toHaveCount(0);
  await expect(page.getByTestId("open-create-product")).toHaveCount(0);
  await expect(page.getByTestId("products-table")).toHaveCount(0);
  await expect(page.getByTestId(`cross-${g.code}`)).toHaveCount(0);
  await expect(page.getByTestId(`lock-${g.code}`)).toHaveCount(0);

  // It searches, on the server.
  await page.getByTestId("inventory-search").fill(g.sku);
  await expect(row).toBeVisible();
});

// #446 — THE LIST IN THE SELLING SHAPE (the-warehouse-product-pages-take-the-selling-shape): three cards over the WHOLE
// narrowed list (products held, units on hand, stock value) following the filters; the owner-team filter, kept in the
// address (a-lists-filters-live-in-the-url) and cleared by Reset; each row's Stock value (its units × their batches'
// cost) and Last counted (its newest count here — a badge, amber past two weeks). Root's Inventory (/inventory) is the
// same list and takes the same shape.
test("Products in the selling shape (#446): the cards follow the owner filter kept in the address; each row's stock value and last count", async ({
  page,
}) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await test.step("regression: root's Inventory narrowed to the second owner in the address — its cards and its one row", async () => {
    await page.goto(`/inventory?warehouse=${g.warehouseId}&owner=${other.teamId}`);
    await expect(page.getByTestId("inventory-page")).toBeVisible();
    await expect(page.getByTestId(`stock-row-${other.code}`)).toBeVisible();
    await expect(page.getByTestId(`stock-row-${g.code}`)).toHaveCount(0);
    await expect(page.getByTestId("inventory-stat-products-value")).toHaveText("1");
    await expect(page.getByTestId("inventory-stat-units-value")).toHaveText("4 pcs");
    await expect(page.getByTestId("inventory-stat-value-value")).toHaveText(/^Rp\s?20\.000$/);
    await expect(page.getByTestId("inventory-owner-filter").locator("input")).toHaveValue(other.teamName);
  });

  await switchToWarehouse(page, g);
  await page.goto("/products");
  const rowA = page.getByTestId(`stock-row-${g.code}`);
  const rowB = page.getByTestId(`stock-row-${other.code}`);
  await expect(rowA).toBeVisible();
  await expect(rowB).toBeVisible();
  const day = await today(page);

  await test.step("regression: the two new columns after On hand — Stock value and Last counted", async () => {
    await expect(page.getByTestId("inventory-table").locator("thead th")).toHaveText([
      "Product",
      "Tags",
      "Owner",
      "On hand",
      "Stock value",
      "Last counted",
      "Actions",
    ]);
    // The second owner's 4 units at Rp 5.000 a unit — the units × their batch's cost.
    await expect(page.getByTestId(`stock-value-${other.code}`)).toHaveText(/^Rp\s?20\.000$/);
    // Counted here today: the short day, green (fresh), the full date on hover.
    const countedB = page.getByTestId(`stock-counted-${other.code}`);
    await expect(countedB).toHaveText(day.short);
    await expect(countedB).toHaveAttribute("data-state", "fresh");
    await expect(countedB).toHaveAttribute("title", day.full);
    // The ground's product was never counted here.
    const countedA = page.getByTestId(`stock-counted-${g.code}`);
    await expect(countedA).toHaveText("Never");
    await expect(countedA).toHaveAttribute("data-state", "never");
    // Its 8 delivered units carry a real cost, so its value is not nothing.
    expect(rupiah(await page.getByTestId(`stock-value-${g.code}`).innerText())).toBeGreaterThan(0);
  });

  const onA = Number(await page.getByTestId(`stock-onhand-${g.code}`).innerText());
  const valueA = rupiah(await page.getByTestId(`stock-value-${g.code}`).innerText());

  await test.step("regression: the cards sum the warehouse's whole list — both owners' products", async () => {
    await expect(page.getByTestId("inventory-stat-products-value")).toHaveText("2");
    await expect(page.getByTestId("inventory-stat-units-value")).toHaveText(`${(onA + 4).toLocaleString("id-ID")} pcs`);
    await expect(page.getByTestId("inventory-stat-value-value")).toHaveText(
      new RegExp(`^Rp\\s?${(valueA + 20000).toLocaleString("id-ID").replace(/\./g, "\\.")}$`),
    );
  });

  await test.step("regression: the owner filter narrows the rows and the cards, on the server, and lives in the address", async () => {
    const filter = page.getByTestId("inventory-owner-filter");
    const asked = ownerAsked(page, other.teamId);
    // The owner filter reads its teams only once it is opened (loadOnOpen): typing opens it.
    await filter.locator("input").fill(other.teamCode);
    await pickTeam(page, filter, other.teamCode);
    await asked;
    await expect(rowB).toBeVisible();
    await expect(rowA).toHaveCount(0);
    await expect(page.getByTestId("inventory-stat-products-value")).toHaveText("1");
    await expect(page.getByTestId("inventory-stat-units-value")).toHaveText("4 pcs");
    await expect(page.getByTestId("inventory-stat-value-value")).toHaveText(/^Rp\s?20\.000$/);
    await expect(page).toHaveURL(new RegExp(`[?&]owner=${other.teamId}(&|$)`));

    // A refresh opens the same narrowed list, the picked team named in the field.
    await page.reload();
    await expect(rowB).toBeVisible();
    await expect(rowA).toHaveCount(0);
    await expect(page.getByTestId("inventory-stat-products-value")).toHaveText("1");
    await expect(filter.locator("input")).toHaveValue(other.teamName);

    // Reset clears it: both owners' products again, the address without the owner.
    await page.getByTestId("inventory-filter-clear").click();
    await expect(rowA).toBeVisible();
    await expect(rowB).toBeVisible();
    await expect(page.getByTestId("inventory-stat-products-value")).toHaveText("2");
    await expect(page).not.toHaveURL(/[?&]owner=/);
  });

  await test.step("regression: a count older than two weeks reads amber (overdue)", async () => {
    // No RPC back-dates a count: move the browser's clock 15 days on instead (timers keep running).
    await page.clock.setFixedTime(Date.now() + 15 * 24 * 60 * 60 * 1000);
    await page.goto("/products");
    const countedB = page.getByTestId(`stock-counted-${other.code}`);
    await expect(countedB).toHaveAttribute("data-state", "overdue");
    await expect(countedB).toHaveText(day.short);
    await expect(page.getByTestId(`stock-counted-${g.code}`)).toHaveAttribute("data-state", "never");
  });
});

// #144/#158 — the WAREHOUSE's view of a product: the stock, not the catalogue entry it does not own. Since #446 ONE
// page of sections (the-warehouse-product-pages-take-the-selling-shape): the title row with Move and Adjust, the subject
// card (its tags, its owner), four figures, then Racks · Batches · Cost · Stock History · Placement History · Info with a
// side nav — nothing the six tabs showed is dropped.
test("Warehouse product: one page of sections shows placement, valuation and history (#158, #446)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await switchToWarehouse(page, g);

  // Reached by clicking the product in the warehouse's own Products — what it holds (a-warehouses-products-is-what-it-holds)
  // — which must NOT open the selling team's catalogue page. The list's On hand and Stock value are read first: the
  // page's figures are the same facts (#446).
  await page.goto("/products");
  const listedOnHand = (await page.getByTestId(`stock-onhand-${g.code}`).innerText()).trim();
  const listedValue = (await page.getByTestId(`stock-value-${g.code}`).innerText()).trim();
  await page.getByTestId(`stock-row-${g.code}`).getByText(g.productName).click();

  await expect(page.getByTestId("warehouse-product-page")).toBeVisible();

  // ONE PAGE OF SECTIONS (#446): no tabs; each section on the page and in the side nav, Info last.
  const SECTIONS = ["racks", "batches", "cost", "history", "placementHistory", "info"];
  await expect(page.getByTestId("wp-tabs")).toHaveCount(0);
  for (const key of SECTIONS) {
    await expect(page.getByTestId(`wp-section-${key}`), `the ${key} section`).toBeVisible();
  }
  await expect(page.getByTestId("section-nav").locator('[data-testid^="section-nav-"]')).toHaveCount(SECTIONS.length);
  const navOrder = await page
    .getByTestId("section-nav")
    .locator('[data-testid^="section-nav-"]')
    .evaluateAll((els) => els.map((el) => (el.getAttribute("data-testid") ?? "").replace(/^section-nav-/, "")));
  expect(navOrder, "the nav lists the sections in the page's order, Info last").toEqual(SECTIONS);
  // The nav takes the reader to a section further down.
  await page.getByTestId("section-nav-placementHistory").click();
  await expect(page.getByTestId("wp-section-placementHistory")).toBeInViewport();

  // A — the product, B — whose catalogue it is (a warehouse holds other teams' products): the subject card names the
  // owning team; the ground's product carries no tags.
  await expect(page.getByTestId("warehouse-product-owner")).toBeVisible();
  await expect(page.getByTestId("warehouse-product-owner")).toContainText(g.sellerName);
  await expect(page.getByTestId("wp-tags-none")).toBeVisible();

  // THE ACTION GROUP (#198/#209) — Move and Adjust only. There is deliberately NO Receive here: stock
  // enters through restock acceptance (which freezes a cost layer), never a manual receive on the
  // product page.
  await expect(page.getByTestId("wp-action-receive")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByTestId("wp-action-move")).toBeVisible();
  await expect(page.getByTestId("wp-action-adjust")).toBeVisible();

  // It really opens the shared dialog, not a lookalike.
  await page.getByTestId("wp-action-move").click();
  await expect(page.getByTestId("move-quantity")).toBeVisible();
  await page.keyboard.press("Escape");

  // THE FOUR FIGURES (#446) — on hand (the list's figure), its stock value (the list's figure, and the Cost section's
  // total), on how many racks (the ground's seed shelf, acc-01 and acc-02), and when last counted.
  await expect(page.getByTestId("wp-figures")).toBeVisible();
  await expect(page.getByTestId("warehouse-product-onhand")).not.toHaveText("0");
  await expect(page.getByTestId("warehouse-product-onhand")).toHaveText(listedOnHand);
  await expect(page.getByTestId("warehouse-product-ready-value")).toHaveText(listedValue);
  await expect(page.getByTestId("warehouse-product-racks")).toHaveText("3");

  // F — never counted, because nothing has adjusted it. This is the assertion the server-side kind
  // filter earns: without it, page one of the ledger would decide the answer.
  await expect(page.getByTestId("warehouse-product-last-opname")).toHaveText("Never counted");
  await expect(page.getByTestId("warehouse-product-last-opname-full")).toHaveText("Never counted");

  // Cost — its cost layers, the delivery's cost known because a fulfilled restock froze it (#155/#209), so the
  // layers table and the total valuation are real figures rather than "Unknown"; the total is the figure's.
  const cost = page.getByTestId("wp-section-cost");
  await expect(cost.getByTestId("wp-prices-table")).not.toContainText("Unknown");
  await expect(cost.getByTestId("warehouse-product-valuation")).not.toHaveText("Unknown");
  await expect(cost.getByTestId("warehouse-product-valuation")).toHaveText(listedValue);

  // Racks — both shelves the delivery was split across, by the codes as saved (rack-codes-are-saved-lowercase).
  const racks = page.getByTestId("wp-section-racks");
  await expect(racks.getByTestId("wp-placement-table")).toContainText("acc-01");
  await expect(racks.getByTestId("wp-placement-table")).toContainText("acc-02");

  // Stock History — the receives that put it there.
  await expect(page.getByTestId("wp-section-history").getByTestId("wp-history-table")).toContainText("Received");

  // Placement History — nothing has been MOVED between shelves, so it holds only the put-aways that placed it (#158:
  // Placement History lists the receipts onto a rack beside the moves).
  const placements = page.getByTestId("wp-section-placementHistory");
  await expect(placements.getByTestId("wp-placement-history-table")).toContainText("Received");
  await expect(placements.getByTestId("wp-placement-history-table")).not.toContainText("Moved");
  await expect(page.getByTestId("wp-placement-history-empty")).toHaveCount(0);

  // E/G (#159) — the last order and the last delivery, answerable only because the list RPCs can now
  // be narrowed to one product. In the Info section (#198 → #446).
  const info = page.getByTestId("wp-section-info");
  await expect(info.getByTestId("warehouse-product-last-order")).not.toHaveText("None");
  await expect(info.getByTestId("warehouse-product-last-restock")).not.toHaveText("None");

  // Batches (#160) — a BATCH IS A DELIVERY. Two restocks were counted in here — the ground's 50 and the delivery's 8
  // of 10 with 2 written off — so the product has exactly two batches, and the second remembers both numbers.
  const batches = page.getByTestId("wp-section-batches").getByTestId("wp-batches-table");
  await expect(batches).toBeVisible();
  await expect(batches.locator("tbody tr")).toHaveCount(2);
  await expect(batches).toContainText("8");
  await expect(batches).toContainText("2");
});
