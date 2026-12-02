import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, signInAs, today } from "../shared/metric_ground";
import { openShops, pickTeam } from "../shared/pickers";

// selling:owner wants to fix a bundle — docs/acceptances/product/bundle.md, *edit bundle*, givens 6 and 10. An
// acceptance has no test file of its own (docs/acceptances/guide.md): the WHEN is edit bundle, so these checks sit in a
// file of the WHEN's own beside bundle_selling_wants_to_create.spec.ts and the older root-only regression
// bundle_selling_wants_to_manage.spec.ts.
//
// Realigned 2026-12-02 to ONE sample role (guide.md e2e-tests-one-role). The `e2e` givens here, each as its one role:
//   6    selling:owner — Product 2 × 2 → × 3, orders already made; its step for given 7's then (*orders made before
//        keep their products*, now `unittest`: TestBundleAcceptance_7_AnEditLeavesOrdersMadeBefore) stays in it
//   10   selling:owner — Product 3 of Selling 2 in the bundle, locked since it was added, another product changed
// Removed: the selling:admin tests of givens 6 and 10, and the selling:cs tests of the givens now typed lower:
//   8    `unittest` a CS changes her own bundle      backend/cmd/app_development/bundle_acceptance_test.go
//                                                    TestBundleAcceptance_8_ACsChangesHerOwnBundle
//   9    `frontend` a CS and someone else's bundle   frontend/src/pages/bundle-edit/index.stories.tsx ›
//                                                    ACsReachesSomeoneElsesForm
// One test.describe per given, its case in parentheses in the doc's seed words, one `test.step("then: …")` per then.
//
// The doc's seed words → this spec's data (the data keeps its own names):
//   Selling 1 = team V (BNEV…), its owner signed in       Selling 2 = team X (BNEX…), the OTHER team
//   Bundle 1  = the seeded Paket Hemat = A × 1 + B × 2 (given 6)
//   Product 1 = V's product A (BNEA…)   Product 2 = V's product B (BNEB…)   Product 3 = X's product L (BNEL…)
//   (warehouse W, BNEW…, holds the stock for given 6's order — no seed word of the given)
//
// The rules behind the thens (docs/business/product/product_bundle_decision.md):
//   the-creator-or-an-admin-edits-a-bundle   the selling Owner and Admin change any bundle (a CS only one it created —
//                                            givens 8–9, checked by the cheaper tests above)
//   the-order-keeps-only-product-lines       an order saves product lines, never the bundle, so editing a bundle
//                                            changes only the orders made after the edit
//   the-bundle-prototype-is-accepted         only an ADDED line must be shareable: a line whose product has since been
//                                            locked is kept by an update (a-borrowed-product-never-blocks-its-owner)
//
// Ground (root, from the test runner, once): a selling team V with its owner, its products A and B stocked 5 each in
// a warehouse W (W charges 10%, V returns to it, a shop of the owner's), and another selling team X with a product L
// open to other teams. The bundles, made by root, one per test so the tests stand alone:
//   6    Paket Hemat = A × 1 + B × 2
//   10   Paket Lintas = L × 1 + A × 1, made while L was open — then X locks L
//
// The WHEN, as the owner: the bundle's own page → Edit → the change on the form → Save Changes (BundleUpdate, back on
// the bundle's page).
// How each then is read:
// - *the bundle shows Product 2 × 3* (Product 2 = B) — BundleUpdate sent A × 1, B × 3; the owner's Bundles row reads
//   `1 × A · 3 × B`; the bundle's page counts B at 3 per bundle.
// - *orders made before keep their products* (given 7's then) — the order made with Paket Hemat on the order form
//   before the edit (the given: Bundles → Add Bundle, its slots A 1 / 1 and B 2 / 2, saved) still lists exactly A × 1
//   and B × 2 on its page.
// - *the locked product stays in the bundle when saving* — the form marks L's line Locked; with A changed to 2,
//   BundleUpdate sent L × 1, A × 2 and answered 200; the Bundles row reads `1 × L · 2 × A` with its 1-unavailable
//   badge, and the bundle's page still lists L.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-bne-pass-1";

// The givens' cases, verbatim from bundle.md — the marking script finds the tests by them. In the seed's names:
// Bundle 1 = Paket Hemat, Product 2 = product B, Product 3 = X's product L, Selling 2 = team X (the data keeps its names).
const C6 = "Bundle 1 · Product 2 changed from × 2 to × 3 · orders already made with it";
const C10 = "Product 3 of Selling 2 in the bundle, locked by its owner since it was added · another product changed";
const GIVEN = "selling:owner wants to fix a bundle";
const WHEN = "edit bundle";
const PAKET = "Paket Hemat";

// The one role the givens name (e2e-tests-one-role).
type Role = { given: string; role: string; key: string };
const OWNER: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "O" };

// Team codes "BNE" + V|X|W + the 6-digit SUFFIX (10) — no other spec's codes start "BNE".
const V_CODE = `BNEV${SUFFIX}`;
const X_CODE = `BNEX${SUFFIX}`;
const WH_CODE = `BNEW${SUFFIX}`;
const user = (r: Role) => `e2ebnde${r.key.toLowerCase()}${SUFFIX}`;
const personName = (r: Role) => `BundleEdit ${r.given} ${SUFFIX}`;
const CATEGORY = `E2E BundleEdit Cat ${SUFFIX}`;

type Made = { id: string; part: string; name: string };

const ground = {
  v: "",
  x: "",
  warehouse: "",
  products: {} as Record<string, Made>,
  users: {} as Record<string, string>,
  shops: {} as Record<string, string>,
  // per given: the bundle's id
  bundles: {} as Record<string, string>,
};

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  ground.v = await team(`E2E BundleEdit Seller ${SUFFIX}`, V_CODE, "TEAM_TYPE_SELLING");
  ground.x = await team(`E2E BundleEdit Other ${SUFFIX}`, X_CODE, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E BundleEdit Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  const rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `bne-${SUFFIX}`, name: "E2E BundleEdit shelf" }))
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
        name: `E2E BundleEdit BCA ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `47${SUFFIX}01`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", { teamId: ground.v, accountId: account, operational: true });
  const supplier = String((await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: ground.v, name: `E2E BundleEdit Sup ${SUFFIX}` })).supplier.id);

  const product = async (key: string, teamId: string) => {
    const part = `BNE${key}${SUFFIX}`;
    const name = `E2E BundleEdit Produk ${key} ${SUFFIX}`;
    const created = await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: part, name, categoryId: category });
    ground.products[key] = { id: String(created.product.id), part, name };
    return ground.products[key]!;
  };
  const a = await product("A", ground.v);
  const b = await product("B", ground.v);
  const l = await product("L", ground.x);

  // A and B on W's shelf, 5 each — given 6's order takes A × 1 and B × 2.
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

  // The owner's shop, the owner on it (given 6's order).
  ground.shops[OWNER.key] = String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId: ground.v,
        name: `E2E BundleEdit Shop ${OWNER.key} ${SUFFIX}`,
        shopCode: `BNH${OWNER.key}${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.v, shopId: ground.shops[OWNER.key], userId: ground.users[OWNER.key] });

  const bundle = async (name: string, lines: [Made, number][]) =>
    String(
      (await asRoot("product.v1.BundleService/BundleCreate", { teamId: ground.v, name, lines: lines.map(([p, quantity]) => ({ productId: p.id, quantity })) }))
        .bundle.id,
    );
  ground.bundles["6"] = await bundle(PAKET, [[a, 1], [b, 2]]);
  ground.bundles["10"] = await bundle(`Paket Lintas ${OWNER.key} ${SUFFIX}`, [[l, 1], [a, 1]]);

  // GIVEN 10 — X locks L (Product 3 of Selling 2), after it went into the bundle.
  await asRoot("product.v1.ProductService/ProductUpdate", { teamId: ground.x, productId: l.id, crossLocked: true });
});

const product = (key: string) => ground.products[key]!;

// The marketplace's order date — today's cell, in the browser's own clock (order_selling_wants_to_create's).
async function pickOrderDate(page: Page) {
  await page.getByTestId("order-create-order-date").click();
  // Jakarta's day, never the browser's: the e2e PC's browser runs on UTC, a day behind from 00:00 to 07:00 WIB,
  // and the order form's calendar opens on Jakarta's day (todayWibDateInput).
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  await page.getByTestId("order-create-order-date-content").locator(`[data-part="table-cell-trigger"][data-value="${day}"]`).click();
  await page.keyboard.press("Escape");
}

// GIVEN 6's order — made with the role's Paket Hemat on its own order form (What is sold → Bundles). Returns its id.
async function orderWithBundle(page: Page, r: Role, bundleId: string): Promise<string> {
  const a = product("A");
  const b = product("B");

  await page.goto("/orders/new");
  await expect(page.getByTestId("order-create-page")).toBeVisible();
  await page.getByTestId("order-create-customer-name").fill(`E2E BundleEdit Buyer ${r.key}`);
  await openShops(page);
  await page.getByTestId(`shop-select-option-${ground.shops[r.key]}`).click();
  await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);

  await page.getByTestId("order-contents-bundles").click();
  await expect(page.getByTestId("bundle-add")).toBeEnabled();
  await page.getByTestId("bundle-add").click();
  await expect(page.getByTestId("bundle-picker-dialog")).toBeVisible();
  await page.getByTestId("bundle-picker-search").fill(PAKET);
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
  await page.getByTestId("order-external-ref-id").fill(`BNE${SUFFIX}${r.key}`);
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

// WHEN, its first half — the bundle's own page → Edit → the form, its lines seeded.
async function openEdit(page: Page, id: string, lines: number) {
  await page.goto(`/products/bundles/${id}`);
  await expect(page.getByTestId("bundle-detail-page")).toBeVisible();
  await page.getByTestId("bundle-detail-edit").click();
  await expect(page).toHaveURL(new RegExp(`/products/bundles/${id}/edit$`));
  await expect(page.getByTestId("bundle-edit-page")).toBeVisible();
  await expect(page.getByTestId(/^bundle-line-\d+$/)).toHaveCount(lines);
}

// WHEN, its last half — Save Changes: the BundleUpdate answer and the lines it sent, back on the bundle's page.
async function saveEdit(page: Page, id: string): Promise<string[]> {
  const answered = page.waitForResponse((q) => q.url().includes("BundleService/BundleUpdate"));
  await page.getByTestId("bundle-save").click();
  const res = await answered;
  expect(res.status(), "BundleUpdate").toBe(200);
  const sent = res.request().postDataJSON() as { lines: { productId: string; quantity: number }[] };
  await expect(page).toHaveURL(new RegExp(`/products/bundles/${id}$`));
  await expect(page.getByTestId("bundle-detail-page")).toBeVisible();

  return sent.lines.map((l) => `${l.productId}×${l.quantity}`);
}

// The bundle's row on the role's Bundles: what its lines cell reads.
async function expectRowLines(page: Page, id: string, text: string) {
  await page.goto("/products/bundles");
  await expect(page.getByTestId("bundles-page")).toBeVisible();
  await expect(page.getByTestId(`bundle-row-${id}-lines`)).toHaveText(text);
}

// The bundle's page, What Stock Can Make: line `i` names `key`'s product and counts `per` of it in one bundle.
async function expectPerBundle(page: Page, id: string, i: number, key: string, per: string) {
  await page.goto(`/products/bundles/${id}`);
  const row = page.getByTestId(`bundle-stock-${i}`);
  await expect(row).toContainText(product(key).name);
  await expect(row.locator(":scope > td").nth(1)).toHaveText(per);
}

test.describe(`${GIVEN} (${C6})`, () => {
  test(`${OWNER.given} ${WHEN} (${C6})`, async ({ page }) => {
    const a = product("A");
    const b = product("B");
    const id = ground.bundles["6"]!;
    let orderId = "";

    await signInAs(page, user(OWNER), PASSWORD, ground.v);

    await test.step("given: an order already made with Paket Hemat — A × 1, B × 2", async () => {
      orderId = await orderWithBundle(page, OWNER, id);
      await expectOrderLines(page, orderId);
    });

    await openEdit(page, id, 2);
    await expect(page.getByTestId("bundle-line-1")).toContainText(b.name);
    await expect(page.getByTestId("bundle-line-1-quantity")).toHaveValue("2");
    await page.getByTestId("bundle-line-1-quantity-plus").click();
    await expect(page.getByTestId("bundle-line-1-quantity")).toHaveValue("3");
    const sent = await saveEdit(page, id);

    await test.step("then: the bundle shows Product 2 × 3", async () => {
      // Product 2 = b.
      expect(sent, "the lines saved").toEqual([`${a.id}×1`, `${b.id}×3`]);
      await expectRowLines(page, id, `1 × ${a.name} · 3 × ${b.name}`);
      await expectPerBundle(page, id, 1, "B", "3");
    });

    await test.step("then: orders made before keep their products", async () => {
      await expectOrderLines(page, orderId);
    });
  });
});

test.describe(`${GIVEN} (${C10})`, () => {
  test(`${OWNER.given} ${WHEN} (${C10})`, async ({ page }) => {
    const a = product("A");
    const l = product("L");
    const id = ground.bundles["10"]!;

    await signInAs(page, user(OWNER), PASSWORD, ground.v);

    await test.step("given: L, in the bundle, is locked by its owner now", async () => {
      await page.goto(`/products/bundles/${id}`);
      await expect(page.getByTestId("bundle-detail-unavailable")).toBeVisible();
      await expect(page.getByTestId("bundle-stock-0")).toContainText(l.name);
    });

    await openEdit(page, id, 2);
    await expect(page.getByTestId("bundle-line-0")).toContainText(l.name);
    await expect(page.getByTestId("bundle-line-0")).toHaveAttribute("data-state", "locked");
    await expect(page.getByTestId("bundle-line-0-unavailable")).toBeVisible();
    // Another product changed — A from 1 to 2.
    await expect(page.getByTestId("bundle-line-1")).toContainText(a.name);
    await page.getByTestId("bundle-line-1-quantity-plus").click();
    await expect(page.getByTestId("bundle-line-1-quantity")).toHaveValue("2");
    const sent = await saveEdit(page, id);

    await test.step("then: the locked product stays in the bundle when saving", async () => {
      expect(sent, "the lines saved").toEqual([`${l.id}×1`, `${a.id}×2`]);
      await expectRowLines(page, id, `1 × ${l.name} · 2 × ${a.name}`);
      await expect(page.getByTestId(`bundle-row-${id}-lines-unavailable`)).toHaveText(/1 unavailable/);
      await expectPerBundle(page, id, 0, "L", "1");
    });
  });
});
