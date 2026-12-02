import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login, signInAs, today } from "../shared/metric_ground";

// warehouse:owner wants to accept a restock — docs/acceptances/product/pricing.md, *price*, given 3: the price a batch
// is born with, read as the selling team's cost range. Realigned 2026-12-02 to ONE sample role
// (docs/acceptances/guide.md, e2e-tests-one-role): given 3 is the one `e2e` given here, run in the browser as
// warehouse:owner only — its warehouse:admin and warehouse:staff tests were removed (the doc's given names
// warehouse:owner only). Givens 1 and 2 are now `unittest`; their tests (every role) and the products and restocks only
// they used were removed — backend/cmd/app_development/pricing_acceptance_test.go checks them:
//   given 1 — TestPricingAcceptance_1_ShippingAndTheDoorChargeSpreadOverTheUnits
//   given 2 — TestPricingAcceptance_2_ShippingSpreadOverEveryUnitOfTheRestock
// An acceptance has no test file of its own: the WHEN is accept restock, so this check sits beside
// restock_warehouse_wants_to_accept.spec.ts (the accept's other givens, from inventory/restock.md) in a file of its
// own. One test.describe per given, its case in parentheses VERBATIM, one `test.step("then: …")` per then.
// The doc's seed words → this spec's data: Product 1 = the seeded `UCP3XOWN<SUFFIX>` product (product X); Selling 1 =
// `UCPS<SUFFIX>`, its owner reading the product list; Warehouse 1 = `UCPW<SUFFIX>`, its owner accepting.
//
// The rule behind the then: unit-price-is-line-price-plus-costs-per-unit (docs/business/inventory/restock_decision.md)
// — a batch's unit price is its line's total ÷ its units, plus the restock's shipping and the courier's charge at the
// door spread over EVERY unit of the restock, by quantity, never by value. And a-cost-range-reads-as-a-range: the
// selling team's product list writes the cheapest and dearest units it holds as one range.
//
// Ground (root, from the test runner, once): a selling team (its owner, an operational account, a supplier), a
// warehouse with one rack and its owner. Product X (Product 1) and the restocks root raises for the selling team:
//   5 units for Rp 50.000 (no shipping) — accepted onto the rack by root: the batch at Rp 10.000 it already has
//   5 units for Rp 60.000 (no shipping) — the restock the warehouse owner accepts: the batch at Rp 12.000
//
// The WHEN goes through the API with the warehouse owner's own token, as in restock_warehouse_wants_to_accept.spec.ts:
// the accept FORM has its own coverage there and in its stories, and what this given checks is the price the count
// leaves on the batch.
//
// How the then is read: the product list is the SELLING team's catalogue — a warehouse's Products is what it holds,
// with the seller's figures left out (a-warehouses-products-is-what-it-holds), so the then is read by the team that owns
// product X — its owner, on /products searched by the code, the Cost range cell. Before the accept it reads the one
// price (Rp 10.000); after it, Rp 10.000 – Rp 12.000. The warehouse owner's own batch list shows the new batch at
// Rp 12.000 (a regression step: it is the given's second half, not a then).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-ucp-pass-1";

// The given's case, verbatim from pricing.md — the marking script finds the test by it. Product 1 = product X (the
// data keeps its names).
const CASE = "Product 1 already has a batch with price Rp 10.000 · the new restock brings a batch with price Rp 12.000";

// Team codes "UCP" + S|W + the 6-digit SUFFIX (10) — no other spec's codes start "UCP".
const SELLING_CODE = `UCPS${SUFFIX}`;
const WH_CODE = `UCPW${SUFFIX}`;
const USER = `e2eucpown${SUFFIX}`;
const SELLER = `e2eucpseller${SUFFIX}`;
const CATEGORY = `E2E UnitCost Cat ${SUFFIX}`;
// Product X's code PART.
const X_PART = `UCP3XOWN${SUFFIX}`;

const ACCEPT = "inventory.v1.RestockRequestService/RestockRequestAccept";

type Made = { id: string; code: string; part: string };
type Raised = { request: { id: string; items: { id: string; productId: string }[] } };

const ground = {
  team: "",
  warehouse: "",
  rack: "",
  account: "",
  supplier: "",
  x: {} as Made,
  restock: {} as Raised,
};

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  ground.team = await team(`E2E UnitCost Seller ${SUFFIX}`, SELLING_CODE, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E UnitCost Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  ground.rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `ucp-${SUFFIX}`, name: "E2E UnitCost shelf" }))
      .rack.id,
  );

  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.warehouse,
    username: USER,
    password: PASSWORD,
    name: `UnitCost warehouse:owner ${SUFFIX}`,
    role: "ROLE_WAREHOUSE_OWNER",
  });
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: SELLER,
    password: PASSWORD,
    name: `UnitCost selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  ground.account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E UnitCost BCA ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `92${SUFFIX}01`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
    teamId: ground.team,
    accountId: ground.account,
    operational: true,
  });
  ground.supplier = String(
    (await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: ground.team, name: `E2E UnitCost Sup ${SUFFIX}` })).supplier.id,
  );

  const created = await asRoot("product.v1.ProductService/ProductCreate", {
    teamId: ground.team,
    productCodePart: X_PART,
    name: `E2E ${X_PART}`,
    categoryId: category,
  });
  ground.x = { id: String(created.product.id), code: String(created.product.productCode), part: X_PART };

  // A restock of product X raised for the selling team by root, no shipping.
  const raise = async (count: number, total: number) =>
    (await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.team,
      warehouseId: ground.warehouse,
      financeAccountId: ground.account,
      shipmentCost: 0,
      items: [
        {
          productId: ground.x.id,
          productCode: ground.x.code,
          name: `E2E ${ground.x.part}`,
          count,
          total,
          supplierId: ground.supplier,
        },
      ],
    })) as Raised;

  // The given — product X's batch at Rp 10.000 (5 for Rp 50.000, no costs), counted onto the rack by root…
  const first = await raise(5, 50_000);
  await asRoot(ACCEPT, {
    teamId: ground.warehouse,
    requestId: first.request.id,
    lines: first.request.items.map((item) => ({ itemId: item.id, receivedCount: 5, placements: [{ placementId: ground.rack, quantity: 5 }] })),
  });
  // …and the new restock that brings the batch at Rp 12.000 (5 for Rp 60.000, no costs), waiting for the owner.
  ground.restock = await raise(5, 60_000);
});

// WHEN — the warehouse owner counts every line of the restock in whole onto the rack, with its own token.
async function acceptWhole(restock: Raised, counts: Record<string, number>) {
  const token = await login(USER, PASSWORD);
  await call(token, ACCEPT, {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    lines: restock.request.items.map((item) => ({
      itemId: item.id,
      receivedCount: counts[String(item.productId)],
      placements: [{ placementId: ground.rack, quantity: counts[String(item.productId)] }],
    })),
  });
}

// The unit price on the batch the restock minted for `made`, as the warehouse's own Batches and the batch's page show it.
// ⚠ Found by the RESTOCK's number, then the product: the list's search reads the restock number and the receipt only.
async function batchUnitCost(page: Page, restockId: string, made: Made) {
  await page.goto(`/inventories/batches?q=${restockId}`);
  const row = page.locator('[data-testid^="batches-row-"]').filter({ hasText: made.part });
  await expect(row).toHaveCount(1);
  await row.click();
  return page.getByTestId("batch-detail-unit-cost");
}

// The Cost range cell of `made`'s row on the selling team's product list, searched by its code — found by its header,
// so a column added before it does not move the read.
async function costRange(page: Page, made: Made) {
  await page.goto(`/products?q=${encodeURIComponent(made.code)}`);
  const row = page.getByTestId(`product-row-${made.code}`);
  await expect(row).toBeVisible();
  const table = page.locator("table", { has: row });
  const heads = (await table.locator("thead th").allInnerTexts()).map((h) => h.trim());
  const idx = heads.findIndex((h) => h.startsWith("Cost range"));
  expect(idx, `a Cost range column among ${JSON.stringify(heads)}`).toBeGreaterThan(-1);
  return row.locator(":scope > td").nth(idx).locator("p").first();
}

// ── given 3 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`warehouse:owner wants to accept a restock (${CASE})`, () => {
  test(`warehouse:owner accept restock (${CASE})`, async ({ page, browser }) => {
    const restock = ground.restock;
    const x = ground.x;

    // THEN is read by the team that owns product X, on a page of its own.
    const seller = await browser.newPage();
    await signInAs(seller, SELLER, PASSWORD, ground.team);

    await test.step("given: product X's cost reads its one batch, Rp 10.000", async () => {
      await expect(await costRange(seller, x)).toHaveText("Rp 10.000");
    });

    await acceptWhole(restock, { [x.id]: 5 });

    await signInAs(page, USER, PASSWORD, ground.warehouse);
    await test.step("regression: the new restock's batch is priced Rp 12.000", async () => {
      await expect.soft(await batchUnitCost(page, restock.request.id, x)).toHaveText("Rp 12.000");
    });

    // `Product 1 's` keeps the space the doc's <code>Product 1</code>'s leaves once its tags are stripped — the
    // marker matches that text. Product 1 = x.
    await test.step("then: the product list shows Product 1 's cost range Rp 10.000 – Rp 12.000", async () => {
      await expect
        .soft(async () => {
          await expect(await costRange(seller, x)).toHaveText("Rp 10.000 – Rp 12.000", { timeout: 3_000 });
        })
        .toPass({ timeout: 30_000 });
    });

    await seller.close();
  });
});
