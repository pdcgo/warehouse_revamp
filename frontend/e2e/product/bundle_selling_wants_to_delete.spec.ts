import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, signInAs, today } from "../shared/metric_ground";
import { openShops, pickTeam } from "../shared/pickers";

// selling:owner wants to remove a bundle — docs/acceptances/product/bundle.md, *delete bundle*, given 11. An
// acceptance has no test file of its own (docs/acceptances/guide.md): the WHEN is delete bundle, so these checks sit in
// a file of the WHEN's own beside bundle_selling_wants_to_create / _edit and the older root-only regression
// bundle_selling_wants_to_manage.spec.ts.
//
// Realigned 2026-12-02 to ONE sample role (guide.md e2e-tests-one-role): given 11 is `e2e`, its one role
// selling:owner — the selling:admin test was removed. Given 12 (`unittest`, selling:owner + selling:admin, *orders made
// with it keep their products*) is checked by backend/cmd/app_development/bundle_acceptance_test.go
// TestBundleAcceptance_12_ADeleteLeavesOrdersMadeWithIt; its then-step stays inside the owner test (cheap to keep).
// One test.describe for the given, its case in parentheses in the doc's seed words, one `test.step("then: …")` per then.
//
// The doc's seed words → this spec's data (the data keeps its own names):
//   Selling 1 = team V (BNRV…), its owner signed in        Warehouse 1 = warehouse W (BNRW…)
//   Bundle 1  = the seeded Paket Hemat = A × 1 + B × 2, the bundle the owner deletes
//   Product 1 = V's product A (BNRA…)                      Product 2 = V's product B (BNRB…)
//
// The rules behind the thens (docs/business/product/product_bundle_decision.md):
//   the-order-keeps-only-product-lines       an order saves product lines, never the bundle — so deleting a bundle is a
//                                            HARD delete (no order refers to it) and the orders made with it are as
//                                            they were
//   the-creator-or-an-admin-edits-a-bundle   the selling Owner and Admin change or delete any bundle (a CS only its
//                                            own — not this given's role)
//
// Ground (root, from the test runner, once): a selling team V with its owner, its products A and B stocked 5 each in
// a warehouse W (W charges 10%, V returns to it, a shop of the owner's). Made by root:
//   Paket Hemat = A × 1 + B × 2     Bundle 1, the bundle the owner deletes
//   Paket Hemat = B × 1             a control that stays — the list and the order form's picker are proven LOADED by
//                                   it, so "gone" is never read off an empty screen
//
// GIVEN, as the owner: an order made with Bundle 1 on its own order form (What is sold → Bundles → Add Bundle, slots
// A 1 / 1 and B 2 / 2, saved).
// The WHEN, as the owner: the bundle's own page → Delete → the confirm → BundleDelete, back on Bundles.
// How each then is read:
// - *bundle deleted, gone from Bundles and cannot be chosen when making an order* — BundleDelete answered 200 with the
//   toast `Bundle "Paket Hemat" deleted`; on Bundles the control's row is listed and the deleted one's is not (also with
//   Paket Hemat searched); BundleByIds under the owner's own token no longer returns it; on a new order form (W picked)
//   the bundle picker searched for Paket Hemat offers the control and not the deleted bundle.
// - *orders made with it keep their products* (given 12's then) — the given's order still lists exactly A × 1 and
//   B × 2 on its page.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-bnr-pass-1";

// The given's case, verbatim from bundle.md — the marking script finds the test by it.
const C11 = "Bundle 1 · orders already made with it";
const GIVEN = "selling:owner wants to remove a bundle";
const WHEN = "delete bundle";
const PAKET = "Paket Hemat";

// The one role the given names (e2e-tests-one-role).
type Role = { given: string; role: string; key: string };
const OWNER: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "O" };

// Team codes "BNR" + V|W + the 6-digit SUFFIX (10) — no other spec's codes start "BNR".
const V_CODE = `BNRV${SUFFIX}`;
const WH_CODE = `BNRW${SUFFIX}`;
const user = (r: Role) => `e2ebndr${r.key.toLowerCase()}${SUFFIX}`;
const personName = (r: Role) => `BundleDelete ${r.given} ${SUFFIX}`;
const CATEGORY = `E2E BundleDelete Cat ${SUFFIX}`;

type Made = { id: string; part: string; name: string };

const ground = {
  v: "",
  warehouse: "",
  products: {} as Record<string, Made>,
  users: {} as Record<string, string>,
  shops: {} as Record<string, string>,
  // Bundle 1, the one the owner deletes, and the control that stays
  doomed: "",
  control: "",
};

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  ground.v = await team(`E2E BundleDelete Seller ${SUFFIX}`, V_CODE, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E BundleDelete Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  const rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `bnr-${SUFFIX}`, name: "E2E BundleDelete shelf" }))
      .rack.id,
  );
  // The warehouse charges 10% of the goods; the seller returns to it (an order refuses a team with no return warehouse).
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId: ground.v, warehouseId: ground.warehouse });

  const made = await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.v,
    username: user(OWNER),
    password: PASSWORD,
    name: personName(OWNER),
    role: OWNER.role,
  });
  ground.users[OWNER.key] = String(made.user.id);

  // V pays its restock from an operational account of its own, bought from its own supplier.
  const account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.v,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E BundleDelete BCA ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `48${SUFFIX}02`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", { teamId: ground.v, accountId: account, operational: true });
  const supplier = String((await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: ground.v, name: `E2E BundleDelete Sup ${SUFFIX}` })).supplier.id);

  const product = async (key: string) => {
    const part = `BNR${key}${SUFFIX}`;
    const name = `E2E BundleDelete Produk ${key} ${SUFFIX}`;
    const created = await asRoot("product.v1.ProductService/ProductCreate", { teamId: ground.v, productCodePart: part, name, categoryId: category });
    ground.products[key] = { id: String(created.product.id), part, name };
    return ground.products[key]!;
  };
  const a = await product("A");
  const b = await product("B");

  // A and B on W's shelf, 5 each — the given's order takes A × 1 and B × 2.
  const raised = (await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.v,
    warehouseId: ground.warehouse,
    financeAccountId: account,
    items: [a, b].map((p) => ({ productId: p.id, productCode: p.part, name: p.name, count: 5, total: 50_000, supplierId: supplier })),
  })) as { request: { id: string; items: { id: string; productId: string }[] } };
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: raised.request.id,
    lines: raised.request.items.map((it) => ({ itemId: it.id, receivedCount: 5, placements: [{ placementId: rack, quantity: 5 }] })),
  });

  // The owner's shop, the owner on it.
  ground.shops[OWNER.key] = String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId: ground.v,
        name: `E2E BundleDelete Shop ${OWNER.key} ${SUFFIX}`,
        shopCode: `BNQ${OWNER.key}${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.v, shopId: ground.shops[OWNER.key], userId: ground.users[OWNER.key] });

  const bundle = async (lines: [Made, number][]) =>
    String(
      (await asRoot("product.v1.BundleService/BundleCreate", { teamId: ground.v, name: PAKET, lines: lines.map(([p, quantity]) => ({ productId: p.id, quantity })) }))
        .bundle.id,
    );
  ground.doomed = await bundle([[a, 1], [b, 2]]);
  ground.control = await bundle([[b, 1]]);
});

const product = (key: string) => ground.products[key]!;

// An RPC under a token, never throwing — its status and JSON answer.
async function send(token: string, method: string, body: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

  return { status: res.status, json: await res.json() };
}

// The marketplace's order date — today's cell, in the browser's own clock (order_selling_wants_to_create's).
async function pickOrderDate(page: Page) {
  await page.getByTestId("order-create-order-date").click();
  // Jakarta's day, never the browser's: the e2e PC's browser runs on UTC, a day behind from 00:00 to 07:00 WIB,
  // and the order form's calendar opens on Jakarta's day (todayWibDateInput).
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  await page.getByTestId("order-create-order-date-content").locator(`[data-part="table-cell-trigger"][data-value="${day}"]`).click();
  await page.keyboard.press("Escape");
}

// The order form with W picked and the bundle picker open, Paket Hemat searched.
async function openBundlePicker(page: Page, r: Role) {
  await page.goto("/orders/new");
  await expect(page.getByTestId("order-create-page")).toBeVisible();
  await page.getByTestId("order-create-customer-name").fill(`E2E BundleDelete Buyer ${r.key}`);
  await openShops(page);
  await page.getByTestId(`shop-select-option-${ground.shops[r.key]}`).click();
  await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);

  await page.getByTestId("order-contents-bundles").click();
  await expect(page.getByTestId("bundle-add")).toBeEnabled();
  await page.getByTestId("bundle-add").click();
  await expect(page.getByTestId("bundle-picker-dialog")).toBeVisible();
  await page.getByTestId("bundle-picker-search").fill(PAKET);
}

// GIVEN — an order made with the role's Paket Hemat on its own order form (What is sold → Bundles). Returns its id.
async function orderWithBundle(page: Page, r: Role, bundleId: string): Promise<string> {
  const a = product("A");
  const b = product("B");

  await openBundlePicker(page, r);
  const pick = page.getByTestId(`bundle-pick-${bundleId}`);
  await expect(pick).toBeVisible();
  await expect(pick).toContainText(`1 × ${a.name}, 2 × ${b.name}`);
  await pick.locator('[data-part="control"]').click();
  await page.getByTestId("bundle-picker-confirm").click();
  const key = `${bundleId}-1`;
  await expect(page.getByTestId(`slot-fill-${key}-${a.id}`)).toHaveText("1 / 1");
  await expect(page.getByTestId(`slot-fill-${key}-${b.id}`)).toHaveText("2 / 2");

  await pickOrderDate(page);
  await page.getByTestId("order-marketplace-total").fill("100000");
  await page.getByTestId("order-external-ref-id").fill(`BNR${SUFFIX}${r.key}`);
  await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
  await page.getByTestId("shipment-channel-option-jne").click();

  await expect(page.getByTestId("order-create-save")).toBeEnabled();
  await page.getByTestId("order-create-save").click();
  await expect(page).toHaveURL(/\/orders\/\d+$/);
  await expect(page.getByTestId("order-detail-page")).toBeVisible();

  return /\/orders\/(\d+)$/.exec(page.url())![1]!;
}

// An order's lines on its page: exactly A × 1 and B × 2 (the qty is the row's 4th cell).
async function expectOrderLines(page: Page, orderId: string) {
  await page.goto(`/orders/${orderId}`);
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
  const lines = page.getByTestId("section-items").locator('[data-testid^="order-item-"]');
  await expect(lines).toHaveCount(2);
  for (const [key, qty] of [
    ["A", "1"],
    ["B", "2"],
  ] as const) {
    const row = lines.filter({ hasText: product(key).name });
    await expect(row).toHaveCount(1);
    await expect(row.locator(":scope > td").nth(3)).toHaveText(qty);
  }
}

test.describe(`${GIVEN} (${C11})`, () => {
  test(`${OWNER.given} ${WHEN} (${C11})`, async ({ page }) => {
    const a = product("A");
    const b = product("B");
    const id = ground.doomed;
    const control = ground.control;
    let orderId = "";

    await signInAs(page, user(OWNER), PASSWORD, ground.v);

    await test.step("given: an order already made with Paket Hemat — A × 1, B × 2", async () => {
      orderId = await orderWithBundle(page, OWNER, id);
      await expectOrderLines(page, orderId);
    });

    // WHEN — the bundle's own page → Delete → the confirm.
    await page.goto(`/products/bundles/${id}`);
    await expect(page.getByTestId("bundle-detail-page")).toBeVisible();
    await expect(page.getByTestId("bundle-detail-title")).toHaveText(PAKET);
    await expect(page.getByTestId("bundle-stock-1")).toContainText(b.name);
    await page.getByTestId("bundle-detail-delete").click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText(`Delete "${PAKET}"?`);
    const answered = page.waitForResponse((q) => q.url().includes("BundleService/BundleDelete"));
    await confirm.getByTestId("confirm-action").click();
    const res = await answered;

    await test.step("then: bundle deleted, gone from Bundles and cannot be chosen when making an order", async () => {
      expect(res.status(), "BundleDelete").toBe(200);
      expect((res.request().postDataJSON() as { bundleId: string }).bundleId, "the bundle deleted").toBe(id);
      await expect(page.getByText(`Bundle "${PAKET}" deleted`).first()).toBeVisible();

      // Gone from Bundles — the control Paket Hemat beside it is listed, the deleted one is not, also when searched.
      await expect(page).toHaveURL(/\/products\/bundles$/);
      await expect(page.getByTestId("bundles-page")).toBeVisible();
      await expect(page.getByTestId(`bundle-row-${control}`)).toBeVisible();
      await expect(page.getByTestId(`bundle-row-${id}`)).toHaveCount(0);
      const searched = page.waitForResponse(
        (q) => q.url().includes("BundleService/BundleList") && JSON.stringify(q.request().postDataJSON() ?? {}).includes(PAKET),
      );
      await page.getByTestId("bundle-search").fill(PAKET);
      await searched;
      await expect(page.getByTestId(`bundle-row-${control}`)).toBeVisible();
      await expect(page.getByTestId(`bundle-row-${id}`)).toHaveCount(0);

      // On the server, under the owner's own token: the control is still there, the deleted one is absent.
      const token = await login(user(OWNER), PASSWORD);
      const read = await send(token, "product.v1.BundleService/BundleByIds", { teamId: ground.v, filter: { ids: [id, control] } });
      expect(read.status, "BundleByIds").toBe(200);
      expect(Object.keys(read.json.items ?? {}), "the bundles still there").toEqual([control]);

      // The order form's bundle picker offers the control Paket Hemat and not the deleted one.
      await openBundlePicker(page, OWNER);
      await expect(page.getByTestId(`bundle-pick-${control}`)).toBeVisible();
      await expect(page.getByTestId(`bundle-pick-${control}`)).toContainText(`1 × ${b.name}`);
      await expect(page.getByTestId(`bundle-pick-${id}`)).toHaveCount(0);
      await page.keyboard.press("Escape");
    });

    await test.step("then: orders made with it keep their products", async () => {
      await expectOrderLines(page, orderId);
      await expect(page.getByTestId("section-items")).toContainText(a.name);
    });
  });
});
