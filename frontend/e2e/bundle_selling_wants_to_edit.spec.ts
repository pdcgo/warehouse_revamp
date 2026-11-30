import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { API_URL } from "./env";
import { asRoot, login, signInAs, today } from "./metric_ground";
import { openShops, pickTeam } from "./pickers";

// selling owner · admin and selling cs want to fix a bundle — docs/acceptances/product/bundle.md, *edit bundle*,
// givens 5–8. An acceptance has no test file of its own (docs/acceptances/guide.md): the WHEN is edit bundle, so these
// checks sit in a file of the WHEN's own beside bundle_selling_wants_to_create.spec.ts and the older root-only
// regression bundles.spec.ts. One test.describe per given, its case in parentheses VERBATIM, a test per role the given
// names, one `test.step("then: …")` per then.
//
// The rules behind the thens (docs/business/product/product_bundle_decision.md):
//   the-creator-or-an-admin-edits-a-bundle   the selling Owner and Admin change any bundle; a CS only one it created —
//                                            anyone else is told who did, and BundleUpdate refuses them
//   the-order-keeps-only-product-lines       an order saves product lines, never the bundle, so editing a bundle
//                                            changes only the orders made after the edit
//   the-bundle-prototype-is-accepted         only an ADDED line must be shareable: a line whose product has since been
//                                            locked is kept by an update (a-borrowed-product-never-blocks-its-owner)
//
// Ground (root, from the test runner, once): a selling team V with a person of every selling role, its products A and
// B stocked 5 each in a warehouse W (W charges 10%, V returns to it, a shop per role), and another selling team X with
// a product L open to other teams. The bundles, one per test so the tests stand alone:
//   5   per role (owner, admin)   Paket Hemat = A × 1 + B × 2, made by root
//   6   the CS                    Paket CS = A × 1, made by the CS itself
//   7   the CS                    Paket Owner = A × 1 + B × 1, made by the team's owner (another person)
//   8   per role (owner, admin)   Paket Lintas = L × 1 + A × 1, made by root while L was open — then X locks L
//
// The WHEN, as the role: the bundle's own page → Edit → the change on the form → Save Changes (BundleUpdate, back on
// the bundle's page). For given 7 the CS finds no Edit there and opens the form by its URL.
// How each then is read:
// - *the bundle shows product B × 3* — BundleUpdate sent A × 1, B × 3; the role's Bundles row reads `1 × A · 3 × B`;
//   the bundle's page counts B at 3 per bundle.
// - *orders made before keep their products* — the order made with Paket Hemat on the order form before the edit (the
//   given: Bundles → Add Bundle, its slots A 1 / 1 and B 2 / 2, saved) still lists exactly A × 1 and B × 2 on its page.
// - *the bundle shows the CS's change* — BundleUpdate (as the CS) sent A × 2; the Bundles row reads `2 × A`; the
//   bundle's page counts A at 2 per bundle.
// - *cannot edit, the bundle read-only with "…"* — the bundle's page offers no Edit and no Delete and says "Only
//   <the owner's name>, who created it, or an Admin can change this bundle." (it names who created it — the decision's
//   "refused - names who created it"); the form opened by URL is read-only with the same line (no Save, no Add
//   Products, no remove, the quantities as text, the name not editable); BundleUpdate sent anyway under the CS's own
//   token is refused 403 permission_denied, and the Bundles row still reads `1 × A · 1 × B`.
// - *the locked product stays in the bundle when saving* — the form marks L's line Locked; with A changed to 2,
//   BundleUpdate sent L × 1, A × 2 and answered 200; the Bundles row reads `1 × L · 2 × A` with its 1-unavailable
//   badge, and the bundle's page still lists L.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-bne-pass-1";

// The givens' cases, verbatim from bundle.md — the marking script finds the tests by them.
const C5 = "Paket Hemat · product B changed from × 2 to × 3 · orders already made with it";
const C6 = "bundle made by the same CS who edits it · a product's quantity changed";
const C7 = "bundle made by another person";
const C8 = "a product in the bundle locked by its owner since it was added · another product changed";
const FIX = "wants to fix a bundle";
const WHEN = "edit bundle";
const PAKET = "Paket Hemat";

type Role = { given: string; role: string; key: string };
const OWNER: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "O" };
const ADMIN: Role = { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "A" };
const CS: Role = { given: "selling:cs", role: "ROLE_SELLING_CS", key: "C" };
const ROLES: readonly Role[] = [OWNER, ADMIN, CS];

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
  // per given + role key: the bundle's id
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

  for (const r of ROLES) {
    const made = await asRoot("user.v1.UserService/CreateUser", {
      teamId: ground.v,
      username: user(r),
      password: PASSWORD,
      name: personName(r),
      role: r.role,
    });
    ground.users[r.key] = String(made.user.id);
  }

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

  // A and B on W's shelf, 5 each — the orders of given 5 take A × 1 and B × 2 each.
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

  // A shop per role of given 5, the role on it.
  for (const r of [OWNER, ADMIN]) {
    ground.shops[r.key] = String(
      (
        await asRoot("selling.v1.ShopService/ShopCreate", {
          teamId: ground.v,
          name: `E2E BundleEdit Shop ${r.key} ${SUFFIX}`,
          shopCode: `BNH${r.key}${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.v, shopId: ground.shops[r.key], userId: ground.users[r.key] });
  }

  const bundle = async (token: string | null, name: string, lines: [Made, number][]) => {
    const body = { teamId: ground.v, name, lines: lines.map(([p, quantity]) => ({ productId: p.id, quantity })) };
    const made = token ? await send(token, "product.v1.BundleService/BundleCreate", body) : { status: 200, json: await asRoot("product.v1.BundleService/BundleCreate", body) };
    expect(made.status, `BundleCreate ${name}`).toBe(200);
    return String(made.json.bundle.id);
  };

  for (const r of [OWNER, ADMIN]) {
    ground.bundles[`5-${r.key}`] = await bundle(null, PAKET, [[a, 1], [b, 2]]);
    ground.bundles[`8-${r.key}`] = await bundle(null, `Paket Lintas ${r.key} ${SUFFIX}`, [[l, 1], [a, 1]]);
  }
  ground.bundles["6"] = await bundle(await login(user(CS), PASSWORD), `Paket CS ${SUFFIX}`, [[a, 1]]);
  ground.bundles["7"] = await bundle(await login(user(OWNER), PASSWORD), `Paket Owner ${SUFFIX}`, [[a, 1], [b, 1]]);

  // GIVEN 8 — X locks L, after it went into the bundles.
  await asRoot("product.v1.ProductService/ProductUpdate", { teamId: ground.x, productId: l.id, crossLocked: true });
});

const product = (key: string) => ground.products[key]!;

// An RPC under a token, never throwing — its status and JSON answer (a refusal is a then here).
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
  const day = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  await page.getByTestId("order-create-order-date-content").locator(`[data-part="table-cell-trigger"][data-value="${day}"]`).click();
  await page.keyboard.press("Escape");
}

// GIVEN 5's order — made with the role's Paket Hemat on its own order form (What is sold → Bundles). Returns its id.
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

test.describe(`selling owner · admin ${FIX} (${C5})`, () => {
  for (const r of [OWNER, ADMIN]) {
    test(`${r.given} ${WHEN} (${C5})`, async ({ page }) => {
      const a = product("A");
      const b = product("B");
      const id = ground.bundles[`5-${r.key}`]!;
      let orderId = "";

      await signInAs(page, user(r), PASSWORD, ground.v);

      await test.step("given: an order already made with Paket Hemat — A × 1, B × 2", async () => {
        orderId = await orderWithBundle(page, r, id);
        await expectOrderLines(page, orderId);
      });

      await openEdit(page, id, 2);
      await expect(page.getByTestId("bundle-line-1")).toContainText(b.name);
      await expect(page.getByTestId("bundle-line-1-quantity")).toHaveValue("2");
      await page.getByTestId("bundle-line-1-quantity-plus").click();
      await expect(page.getByTestId("bundle-line-1-quantity")).toHaveValue("3");
      const sent = await saveEdit(page, id);

      await test.step("then: the bundle shows product B × 3", async () => {
        expect(sent, "the lines saved").toEqual([`${a.id}×1`, `${b.id}×3`]);
        await expectRowLines(page, id, `1 × ${a.name} · 3 × ${b.name}`);
        await expectPerBundle(page, id, 1, "B", "3");
      });

      await test.step("then: orders made before keep their products", async () => {
        await expectOrderLines(page, orderId);
      });
    });
  }
});

test.describe(`selling cs ${FIX} (${C6})`, () => {
  test(`${CS.given} ${WHEN} (${C6})`, async ({ page }) => {
    const a = product("A");
    const id = ground.bundles["6"]!;

    await signInAs(page, user(CS), PASSWORD, ground.v);
    await test.step("given: the bundle was made by this CS", async () => {
      await page.goto(`/products/bundles/${id}`);
      await expect(page.getByTestId("bundle-detail-creator")).toContainText(personName(CS));
    });

    await openEdit(page, id, 1);
    await expect(page.getByTestId("bundle-line-0")).toContainText(a.name);
    await expect(page.getByTestId("bundle-line-0-quantity")).toHaveValue("1");
    await page.getByTestId("bundle-line-0-quantity-plus").click();
    await expect(page.getByTestId("bundle-line-0-quantity")).toHaveValue("2");
    const sent = await saveEdit(page, id);

    await test.step("then: the bundle shows the CS's change", async () => {
      expect(sent, "the line saved").toEqual([`${a.id}×2`]);
      await expectRowLines(page, id, `2 × ${a.name}`);
      await expectPerBundle(page, id, 0, "A", "2");
    });
  });
});

test.describe(`selling cs ${FIX} (${C7})`, () => {
  test(`${CS.given} ${WHEN} (${C7})`, async ({ page }) => {
    const a = product("A");
    const b = product("B");
    const id = ground.bundles["7"]!;
    const told = `Only ${personName(OWNER)}, who created it, or an Admin can change this bundle.`;

    await signInAs(page, user(CS), PASSWORD, ground.v);

    await test.step('then: cannot edit, the bundle read-only with "only the person who created it, or an admin, can change this bundle"', async () => {
      // The bundle's own page — made by the owner, it offers this CS no Edit and no Delete, and says who may.
      await page.goto(`/products/bundles/${id}`);
      await expect(page.getByTestId("bundle-detail-title")).toHaveText(`Paket Owner ${SUFFIX}`);
      await expect(page.getByTestId("bundle-detail-creator")).toContainText(personName(OWNER));
      await expect(page.getByTestId("bundle-detail-read-only")).toHaveText(told);
      await expect(page.getByTestId("bundle-detail-edit")).toHaveCount(0);
      await expect(page.getByTestId("bundle-detail-delete")).toHaveCount(0);

      // The form, opened by its URL — read-only, with the same line.
      await page.goto(`/products/bundles/${id}/edit`);
      await expect(page.getByTestId("bundle-edit-page")).toBeVisible();
      await expect(page.getByTestId("bundle-edit-read-only")).toHaveText(told);
      await expect(page.getByTestId(/^bundle-line-\d+$/)).toHaveCount(2);
      await expect(page.getByTestId("bundle-line-0-quantity")).toHaveText("1 per bundle");
      await expect(page.getByTestId("bundle-line-1-quantity")).toHaveText("1 per bundle");
      await expect(page.getByTestId("bundle-name")).not.toBeEditable();
      await expect(page.getByTestId("bundle-save")).toHaveCount(0);
      await expect(page.getByTestId("bundle-pick-products")).toHaveCount(0);
      await expect(page.getByTestId("bundle-line-0-remove")).toHaveCount(0);
      await expect(page.getByTestId("bundle-line-0-quantity-plus")).toHaveCount(0);

      // On the server: the change sent anyway, as this CS, is refused — and the bundle is as it was.
      const token = await login(user(CS), PASSWORD);
      const refused = await send(token, "product.v1.BundleService/BundleUpdate", {
        teamId: ground.v,
        bundleId: id,
        name: `Paket Owner ${SUFFIX}`,
        lines: [
          { productId: a.id, quantity: 2 },
          { productId: b.id, quantity: 1 },
        ],
      });
      expect(refused.status, "BundleUpdate by another person's CS").toBe(403);
      expect(refused.json.code).toBe("permission_denied");
      await expectRowLines(page, id, `1 × ${a.name} · 1 × ${b.name}`);
    });
  });
});

test.describe(`selling owner · admin ${FIX} (${C8})`, () => {
  for (const r of [OWNER, ADMIN]) {
    test(`${r.given} ${WHEN} (${C8})`, async ({ page }) => {
      const a = product("A");
      const l = product("L");
      const id = ground.bundles[`8-${r.key}`]!;

      await signInAs(page, user(r), PASSWORD, ground.v);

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
  }
});
