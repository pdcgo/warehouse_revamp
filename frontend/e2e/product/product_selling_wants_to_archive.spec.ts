import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login, signInAs, today } from "../shared/metric_ground";
import { pickTeam } from "../shared/pickers";

// selling:owner wants to stop using a product — docs/acceptances/product/catalogue.md, *archive and delete*, given 22.
// Realigned 2026-12-02 to ONE sample role (docs/acceptances/guide.md, e2e-tests-one-role): given 22 is the one `e2e`
// given here, run in the browser as selling:owner only — its selling:admin test was removed (the admin's archive is
// called by backend/cmd/app_development/catalogue_acceptance_test.go TestCatalogueAcceptance_24, run as both roles).
// One test.describe per given, its case in parentheses VERBATIM, one `test.step("then: …")` per then.
// product_selling_wants_to_manage.spec.ts keeps the older archive pass (root, a product with no stock).
// Two thens of lower-typed givens are still read as steps inside the owner's test (cheap to keep):
//   given 23 (frontend, warehouse:owner) — frontend/src/pages/products/stories/Warehouse.stories.tsx ›
//     AWarehouseListsWhatItHolds — `a warehouse holding it still sees it, labelled archived`
//   given 24 (unittest) — backend/cmd/app_development/catalogue_acceptance_test.go
//     TestCatalogueAcceptance_24_TheArchiveLeavesStockAndHistory — `its stock on the rack and its history stay as they are`
// The doc's seed words → this spec's data: Product 1 = the seeded `G16-1` product (the one archived); Rack 1 = the
// warehouse's one rack (`pa-<SUFFIX>`); Selling 1 = the owner's team `PAT1<SUFFIX>`; Warehouse 1 = `PAW<SUFFIX>`.
//
// The rules behind the thens (docs/business/product/context_decision.md):
//   a-used-product-is-archived-never-deleted   Archive any time, EVEN WITH STOCK ON A SHELF — out of the product list
//                                              and every picker, so no new order, restock or transfer takes it; what is
//                                              on its way still lands; read by id it resolves, with an archived mark
//   an-archived-product-held-here-can-be-picked (inventory/opname_decision.md) — archiving retires it from the seller's
//                                              catalogue, it does not take its units off a shelf; a warehouse's own
//                                              list of what it holds labels it *Archived*
//   the-archive-is-a-page-of-its-own           (technical/frontend/products_decision.md) — /products/archived lists it
//
// Ground (root, from the test runner, once): a warehouse (its fee set, one rack) with a warehouse owner of its own; a
// selling team (`PAT1<SUFFIX>`) holding the selling owner and an operational account, its return warehouse set. In it
// two products, both given the same history — a restock of 3 raised and accepted onto the rack:
//   G16-1    the product the owner archives (Product 1)
//   G16K-1   a control that stays active — every "gone" below is read against it, so an empty answer cannot pass
// Both codes start `<TEAM>-G16`, the one search every list and picker below is given.
//
// How each then is read (the owner signed in as itself, the warehouse owner on a page of its own):
// - `gone from the product list, and cannot be chosen for a restock, an order or a bundle` — the owner archives it from
//   its own list (Archive, then the confirm): the list searched `<TEAM>-G16` shows the control and no row of it; the
//   restock form's, the order form's (My Product, the warehouse picked) and the bundle form's product picker, each
//   searched the same, list the control and not it.
// - `its stock on the rack and its history stay as they are` — read before the archive and again after: the rack's
//   page shows 3 of it on the rack; the warehouse's Stock History (StockHistory) holds the same movements; the
//   product's own page (by id, now labelled archived) lists the same history rows on its History tab.
// - `a warehouse holding it still sees it, labelled archived` — the warehouse owner's Products (what it holds), searched
//   by its code, still lists it, with its 3 on hand, labelled *Archived* — which it was not before, and which the
//   control is not.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-archprod-pass-1";

// The given's case, verbatim from catalogue.md — the marking script finds the test by it.
const CASE = "Product 1 still has stock on Rack 1";

// Team codes: "PA" + T|W (+ the selling team's 1) + the 6-digit SUFFIX (≤ 10) — no other spec's codes start "PA".
const TEAM_CODE = `PAT1${SUFFIX}`;
const WH_CODE = `PAW${SUFFIX}`;
const USER = `e2epaown${SUFFIX}`;
const WH_USER = `e2epawh${SUFFIX}`;
const CAT = `E2E ArchiveProd Cat ${SUFFIX}`;
const STOCK = 3;

const PRODUCT_ARCHIVE = "/warehouse.product.v1.ProductService/ProductArchive";

type Made = { id: string; code: string; name: string };

const ground = {
  cat: "",
  warehouse: "",
  rack: "",
  team: "",
  account: "",
  product: {} as Made,
  control: {} as Made,
};

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  ground.cat = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CAT })).category.id);

  ground.warehouse = await team(`E2E ArchiveProd Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
  ground.rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `pa-${SUFFIX}`, name: "E2E ArchiveProd shelf" }))
      .rack.id,
  );
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.warehouse,
    username: WH_USER,
    password: PASSWORD,
    name: `ArchiveProd warehouse:owner ${SUFFIX}`,
    role: "ROLE_WAREHOUSE_OWNER",
  });

  const teamId = await team(`E2E ArchiveProd Seller own ${SUFFIX}`, TEAM_CODE, "TEAM_TYPE_SELLING");
  ground.team = teamId;
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId, warehouseId: ground.warehouse });
  await asRoot("user.v1.UserService/CreateUser", {
    teamId,
    username: USER,
    password: PASSWORD,
    name: `ArchiveProd selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });
  ground.account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E ArchiveProd BCA own ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-PA-${SUFFIX}-1`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
    teamId,
    accountId: ground.account,
    operational: true,
  });

  const product = async (part: string, name: string): Promise<Made> => {
    const p = (await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: part, name, categoryId: ground.cat }))
      .product;
    return { id: String(p.id), code: String(p.productCode), name };
  };
  ground.product = await product("G16-1", `E2E ArchiveProd Retired own ${SUFFIX}`);
  ground.control = await product("G16K-1", `E2E ArchiveProd Kept own ${SUFFIX}`);
  // The given: stock on a rack — both get the same restock of 3, accepted onto the rack.
  for (const p of [ground.product, ground.control]) await stockOnRack(p);
});

/** A restock of STOCK raised for the product and accepted onto the rack — its stock and its first history. */
async function stockOnRack(p: Made) {
  const raised = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
    financeAccountId: ground.account,
    items: [{ productId: p.id, productCode: p.code, name: p.name, count: STOCK, total: 30_000 }],
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: raised.request.id,
    lines: [{ itemId: raised.request.items[0].id, receivedCount: STOCK, placements: [{ placementId: ground.rack, quantity: STOCK }] }],
  });
}

/** The product as the owner reads it. */
async function detail(token: string, productId: string) {
  return (await call(token, "product.v1.ProductService/ProductDetail", { teamId: ground.team, productId })).product;
}

/** What the rack holds of the product, read off its own page as the warehouse. */
async function onRack(wh: Page, productId: string): Promise<number> {
  await wh.goto(`/inventories/racks/${ground.rack}`);
  const cell = wh.getByTestId("rack-detail-stock").getByTestId(`rack-stock-onhand-${productId}`);
  await expect(cell).toBeVisible();
  return Number((await cell.innerText()).replace(/[^0-9]/g, ""));
}

/** The warehouse's Stock History of the product — kind, units and place of each movement, in the server's order. */
async function stockHistory(token: string, productId: string) {
  const res = await call(token, "inventory.v1.InventoryService/StockHistory", {
    warehouseId: ground.warehouse,
    filter: { productId },
    dataRequest: ["STOCK_HISTORY_DATA_TYPE_MOVEMENT"],
    page: { page: 1, limit: 50 },
  });
  const byId: Record<string, Record<string, unknown>> = Object.assign(
    {},
    ...(res.items ?? []).map((it: { movement?: { mapData?: object } }) => it.movement?.mapData ?? {}),
  );
  return ((res.ids ?? []) as unknown[]).map((id) => JSON.stringify(byId[String(id)] ?? null));
}

/** The rows of the product's own History tab, as their text. */
async function historyRows(page: Page, productId: string): Promise<string[]> {
  await page.goto(`/products/${productId}`);
  await expect(page.getByTestId("product-detail-page")).toBeVisible();
  await page.getByTestId("pd-tab-history").click();
  const rows = page.getByTestId("pd-panel-history").locator('[data-testid^="pd-history-row-"]');
  await expect(rows.first()).toBeVisible();
  return rows.allInnerTexts();
}

/** The options of an open product picker, searched by `term`, once the control's row stands among them. */
async function pickerSearched(page: Page, term: string, control: Made) {
  await page.getByTestId("product-picker-search").fill(term);
  const options = page.getByTestId("product-picker-list").locator('[data-testid^="product-picker-option-"]');
  await expect(options.filter({ hasText: control.code })).toHaveCount(1);
  return options;
}

// ── given 22 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling:owner wants to stop using a product (${CASE})`, () => {
  test(`selling:owner archive product (${CASE})`, async ({ page, browser }) => {
    const p = ground.product;
    const control = ground.control;
    const term = `${TEAM_CODE}-G16`;
    await signInAs(page, USER, PASSWORD, ground.team);
    const token = await login(USER, PASSWORD);
    const wh = await browser.newPage();
    await signInAs(wh, WH_USER, PASSWORD, ground.warehouse);
    const whToken = await login(WH_USER, PASSWORD);

    // The given: an active product with its stock on the rack — and what stands before the archive.
    expect(Boolean((await detail(token, p.id)).archived)).toBe(false);
    const rackBefore = await onRack(wh, p.id);
    expect(rackBefore).toBe(STOCK);
    const stockHistoryBefore = await stockHistory(whToken, p.id);
    expect(stockHistoryBefore.length).toBeGreaterThan(0);
    const historyBefore = await historyRows(page, p.id);
    await wh.goto(`/products?q=${encodeURIComponent(p.code)}`);
    await expect(wh.getByTestId(`stock-row-${p.code}`)).toBeVisible();
    await expect(wh.getByTestId(`stock-archived-${p.code}`)).toHaveCount(0);

    // WHEN — archive product, from the owner's own list: the row's ⋯ → Archive (#208: a row's acts sit in its ⋯), then
    // the confirm.
    await page.goto(`/products?q=${encodeURIComponent(p.code)}`);
    await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
    const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_ARCHIVE));
    await page.getByTestId(`product-actions-${p.code}`).click();
    await expect(page.getByTestId(`archive-${p.code}`)).toBeVisible();
    await page.getByTestId(`archive-${p.code}`).click();
    await page.getByTestId("confirm-action").click();
    expect((await answered).status()).toBe(200);
    await expect(page.getByTestId(`product-row-${p.code}`)).toHaveCount(0);
    expect.soft(Boolean((await detail(token, p.id)).archived)).toBe(true);

    await test.step("then: gone from the product list, and cannot be chosen for a restock, an order or a bundle", async () => {
      // The product list, searched for both: the control stays, the archived one is gone.
      await page.goto(`/products?q=${encodeURIComponent(term)}`);
      await expect(page.getByTestId(`product-row-${control.code}`)).toBeVisible();
      await expect.soft(page.getByTestId(`product-row-${p.code}`)).toHaveCount(0);

      // Choosing for a restock.
      await page.goto("/inventories/restock/new");
      await page.getByTestId("restock-pick-products").click();
      const restock = await pickerSearched(page, term, control);
      await expect.soft(restock.filter({ hasText: p.code }), "restock picker").toHaveCount(0);

      // Choosing for an order (My Product, the warehouse picked).
      await page.goto("/orders/new");
      await expect(page.getByTestId("order-create-page")).toBeVisible();
      await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);
      await page.getByTestId("order-create-add-line").click();
      const order = await pickerSearched(page, term, control);
      await expect.soft(order.filter({ hasText: p.code }), "order picker").toHaveCount(0);

      // Choosing for a bundle.
      await page.goto("/products/bundles/new");
      await expect(page.getByTestId("bundle-create-page")).toBeVisible();
      await page.getByTestId("bundle-pick-products").click();
      const bundle = await pickerSearched(page, term, control);
      await expect.soft(bundle.filter({ hasText: p.code }), "bundle picker").toHaveCount(0);
    });

    // Given 24's then (unittest, TestCatalogueAcceptance_24_TheArchiveLeavesStockAndHistory) — read here as well.
    await test.step("then: its stock on the rack and its history stay as they are", async () => {
      // The rack still holds its 3.
      expect.soft(await onRack(wh, p.id), "on the rack").toBe(rackBefore);
      // The warehouse's Stock History: the same movements.
      expect.soft(await stockHistory(whToken, p.id), "stock history").toEqual(stockHistoryBefore);
      // The product's own page (by id, now marked archived): the same history rows.
      const after = await historyRows(page, p.id);
      await expect.soft(page.getByTestId("product-detail-archived")).toBeVisible();
      expect.soft(after, "product history").toEqual(historyBefore);
    });

    // Given 23's then (frontend, Warehouse.stories.tsx › AWarehouseListsWhatItHolds) — read here as well.
    await test.step("then: a warehouse holding it still sees it, labelled archived", async () => {
      // The warehouse's Products — what it holds — searched by its code: still listed, its 3 on hand, labelled.
      await wh.goto(`/products?q=${encodeURIComponent(p.code)}`);
      await expect(wh.getByTestId("warehouse-products-page")).toBeVisible();
      await expect.soft(wh.getByTestId(`stock-row-${p.code}`)).toBeVisible();
      await expect.soft(wh.getByTestId(`stock-onhand-${p.code}`)).toHaveText(String(STOCK));
      await expect.soft(wh.getByTestId(`stock-archived-${p.code}`)).toBeVisible();
      await expect.soft(wh.getByTestId(`stock-archived-${p.code}`)).toHaveText(/archived/i);
      // The control, still active, carries no such label.
      await wh.goto(`/products?q=${encodeURIComponent(control.code)}`);
      await expect.soft(wh.getByTestId(`stock-row-${control.code}`)).toBeVisible();
      await expect.soft(wh.getByTestId(`stock-archived-${control.code}`)).toHaveCount(0);
    });

    await test.step("regression: the archive page lists it, and offers Restore", async () => {
      await page.goto(`/products/archived?q=${encodeURIComponent(term)}`);
      await expect(page.getByTestId("products-archive-page")).toBeVisible();
      await expect.soft(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
      // Restore is an item of the row's ⋯ (#208).
      await page.getByTestId(`product-actions-${p.code}`).click();
      await expect.soft(page.getByTestId(`restore-${p.code}`)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect.soft(page.getByTestId(`product-row-${control.code}`)).toHaveCount(0);
    });

    await wh.close();
  });
});
