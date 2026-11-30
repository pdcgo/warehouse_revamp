import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { asRoot, call, login, signInAs, today } from "./metric_ground";
import { pickTeam } from "./pickers";

// selling owner · admin wants to use a product again — docs/acceptances/product/catalogue.md, *restore product*,
// given 17. An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given, its case
// in parentheses VERBATIM, a test per role the given names (selling:owner, selling:admin), one `test.step("then: …")`
// per then. product_selling_wants_to_archive.spec.ts is the archive it undoes; products.spec.ts keeps the older pass.
//
// The rules behind the then (docs/business/product/context_decision.md):
//   a-used-product-is-archived-never-deleted   an archived product leaves the list and every picker and CAN COME BACK
//   (the product code, ✅ Built 2026-11-02)    Unarchive takes no code and cannot collide — the product comes back under
//                                              the code it kept (an archived product's code stays taken meanwhile)
//   the-archive-is-a-page-of-its-own           (technical/frontend/products_decision.md) — /products/archived lists it,
//                                              with Restore
//
// Ground (root, from the test runner, once): a warehouse (its fee set, one rack); per role a selling team of its OWN
// (`PUT<1|2><SUFFIX>`) holding that role's person and an operational account, its return warehouse set. In each role's
// team three products, all given the same history — a restock of 3 raised and accepted onto the rack:
//   G17-<n>    archived by root — the product the role restores
//   G17A-<n>   archived by root — stays archived: proof the lists and pickers still leave an archived product out
//   G17K-<n>   active — the anchor every "not listed" before the restore is read against, so an empty answer cannot pass
// All three codes start `<TEAM>-G17`, the one search every list and picker below is given.
//
// How the then is read (the role signed in as itself):
// - The given, before the WHEN: the product reads archived; the archive page lists it (and G17A) with Restore; the
//   product list, searched `<TEAM>-G17`, shows G17K and no row of it.
// - WHEN — restore product, from the archive page: Restore on its row (ProductUnarchive 200); it leaves the archive page,
//   G17A stays there.
// - `back in the product list and can be chosen again, with the same code` — the product (same id) reads active under
//   the code it had; the product list, searched `<TEAM>-G17`, shows its row under that code beside G17K, and no row of
//   G17A; the restock form's, the order form's (My Product, the warehouse picked) and the bundle form's product picker,
//   each searched the same, list it under that code (not G17A), and choosing it there puts it on the form's first line
//   under that code. (Chosen only — no restock, order or bundle is sent to the server with it.)

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-restprod-pass-1";

// The given's case, verbatim from catalogue.md — the marking script finds the tests by it.
const C17 = "an archived product";

type Role = { given: string; role: string; key: string; n: number };
const ROLES: readonly Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own", n: 1 },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "adm", n: 2 },
];

// Team codes: "PU" + T|W + the role's digit + the 6-digit SUFFIX (≤ 10) — no other spec's codes start "PU".
const teamCode = (r: Role) => `PUT${r.n}${SUFFIX}`;
const WH_CODE = `PUW${SUFFIX}`;
const user = (r: Role) => `e2epu${r.key}${SUFFIX}`;
const CAT = `E2E RestoreProd Cat ${SUFFIX}`;
const STOCK = 3;

const PRODUCT_UNARCHIVE = "/warehouse.product.v1.ProductService/ProductUnarchive";

type Made = { id: string; code: string; name: string };

const ground = {
  cat: "",
  warehouse: "",
  rack: "",
  teams: {} as Record<string, string>,
  accounts: {} as Record<string, string>,
  products: {} as Record<string, Made>,
  archived: {} as Record<string, Made>,
  controls: {} as Record<string, Made>,
};

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  ground.cat = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CAT })).category.id);

  ground.warehouse = await team(`E2E RestoreProd Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
  ground.rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `pu-${SUFFIX}`, name: "E2E RestoreProd shelf" }))
      .rack.id,
  );

  for (const r of ROLES) {
    const teamId = await team(`E2E RestoreProd Seller ${r.key} ${SUFFIX}`, teamCode(r), "TEAM_TYPE_SELLING");
    ground.teams[r.key] = teamId;
    await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId, warehouseId: ground.warehouse });
    await asRoot("user.v1.UserService/CreateUser", {
      teamId,
      username: user(r),
      password: PASSWORD,
      name: `RestoreProd ${r.given} ${SUFFIX}`,
      role: r.role,
    });
    ground.accounts[r.key] = String(
      (
        await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E RestoreProd BCA ${r.key} ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-PU-${SUFFIX}-${r.n}`,
          openingBalance: 10_000_000,
          openingOn: today(),
        })
      ).account.id,
    );
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId,
      accountId: ground.accounts[r.key],
      operational: true,
    });

    const product = async (part: string, name: string): Promise<Made> => {
      const p = (
        await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: part, name, categoryId: ground.cat })
      ).product;
      return { id: String(p.id), code: String(p.productCode), name };
    };
    ground.products[r.key] = await product(`G17-${r.n}`, `E2E RestoreProd Back ${r.key} ${SUFFIX}`);
    ground.archived[r.key] = await product(`G17A-${r.n}`, `E2E RestoreProd Still Archived ${r.key} ${SUFFIX}`);
    ground.controls[r.key] = await product(`G17K-${r.n}`, `E2E RestoreProd Active ${r.key} ${SUFFIX}`);
    for (const p of [ground.products[r.key]!, ground.archived[r.key]!, ground.controls[r.key]!]) await stockOnRack(r, p);
    // The given: an archived product — the one to restore, and one that stays archived.
    for (const p of [ground.products[r.key]!, ground.archived[r.key]!]) {
      await asRoot("product.v1.ProductService/ProductArchive", { teamId, productId: p.id });
    }
  }
});

/** A restock of STOCK raised for the product and accepted onto the rack — its stock and its first history. */
async function stockOnRack(r: Role, p: Made) {
  const raised = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.teams[r.key],
    warehouseId: ground.warehouse,
    financeAccountId: ground.accounts[r.key],
    items: [{ productId: p.id, productCode: p.code, name: p.name, count: STOCK, total: 30_000 }],
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: raised.request.id,
    lines: [{ itemId: raised.request.items[0].id, receivedCount: STOCK, placements: [{ placementId: ground.rack, quantity: STOCK }] }],
  });
}

/** The product as the role reads it. */
async function detail(token: string, r: Role, productId: string) {
  return (await call(token, "product.v1.ProductService/ProductDetail", { teamId: ground.teams[r.key], productId })).product;
}

/**
 * An open product picker searched by `term`: once the active control's row stands among the options, the restored
 * product is listed (its own id, its code) and the still-archived one is not; then the restored one is ticked and
 * confirmed — chosen.
 */
async function chooseInPicker(page: Page, term: string, p: Made, still: Made, control: Made, where: string) {
  await page.getByTestId("product-picker-search").fill(term);
  const options = page.getByTestId("product-picker-list").locator('[data-testid^="product-picker-option-"]');
  await expect(options.filter({ hasText: control.code })).toHaveCount(1);
  const option = page.getByTestId(`product-picker-option-${p.id}`);
  await expect.soft(option, `${where} picker lists it`).toBeVisible();
  await expect.soft(option, `${where} picker: the same code`).toContainText(p.code);
  await expect.soft(options.filter({ hasText: still.code }), `${where} picker: still-archived left out`).toHaveCount(0);
  // Choose it: the row IS the checkbox's label — the click goes to its control.
  await option.locator('[data-part="control"]').click();
  await expect(option.locator('input[type="checkbox"]')).toBeChecked();
  await page.getByTestId("product-picker-confirm").click();
}

// ── given 17 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to use a product again (${C17})`, () => {
  for (const r of ROLES) {
    test(`${r.given} restore product (${C17})`, async ({ page }) => {
      const p = ground.products[r.key]!;
      const still = ground.archived[r.key]!;
      const control = ground.controls[r.key]!;
      const term = `${teamCode(r)}-G17`;
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
      const token = await login(user(r), PASSWORD);

      // The given: an archived product — read archived, on the archive page with Restore, not in the product list.
      const before = await detail(token, r, p.id);
      expect(Boolean(before.archived)).toBe(true);
      expect(String(before.productCode)).toBe(p.code);
      await page.goto(`/products?q=${encodeURIComponent(term)}`);
      await expect(page.getByTestId(`product-row-${control.code}`)).toBeVisible();
      await expect(page.getByTestId(`product-row-${p.code}`)).toHaveCount(0);
      await page.goto(`/products/archived?q=${encodeURIComponent(term)}`);
      await expect(page.getByTestId("products-archive-page")).toBeVisible();
      await expect(page.getByTestId(`product-row-${still.code}`)).toBeVisible();
      await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();

      // WHEN — restore product, from the archive page: Restore on its row.
      const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_UNARCHIVE));
      await page.getByTestId(`restore-${p.code}`).click();
      expect((await answered).status()).toBe(200);
      await expect(page.getByTestId(`product-row-${p.code}`)).toHaveCount(0);
      await expect(page.getByTestId(`product-row-${still.code}`)).toBeVisible();

      await test.step("then: back in the product list and can be chosen again, with the same code", async () => {
        // The same product (by its id) reads active, under the code it had.
        const after = await detail(token, r, p.id);
        expect.soft(Boolean(after.archived), "active again").toBe(false);
        expect.soft(String(after.productCode), "the same code").toBe(p.code);

        // The product list, searched for all three: it is back, under its code, beside the control — the other
        // archived one is still left out.
        await page.goto(`/products?q=${encodeURIComponent(term)}`);
        await expect(page.getByTestId(`product-row-${control.code}`)).toBeVisible();
        await expect.soft(page.getByTestId(`product-row-${p.code}`), "back in the product list").toBeVisible();
        await expect.soft(page.getByTestId(`product-row-${p.code}`)).toContainText(p.name);
        await expect.soft(page.getByTestId(`product-row-${still.code}`), "still-archived left out").toHaveCount(0);

        // Chosen for a restock — the form's first line carries it under its code.
        await page.goto("/inventories/restock/new");
        await page.getByTestId("restock-pick-products").click();
        await chooseInPicker(page, term, p, still, control, "restock");
        await expect.soft(page.getByTestId("restock-line-0"), "restock line").toContainText(p.code);

        // Chosen for an order (My Product, the warehouse picked).
        await page.goto("/orders/new");
        await expect(page.getByTestId("order-create-page")).toBeVisible();
        await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);
        await page.getByTestId("order-create-add-line").click();
        await chooseInPicker(page, term, p, still, control, "order");
        await expect.soft(page.getByTestId("order-line-0"), "order line").toContainText(p.code);

        // Chosen for a bundle.
        await page.goto("/products/bundles/new");
        await expect(page.getByTestId("bundle-create-page")).toBeVisible();
        await page.getByTestId("bundle-pick-products").click();
        await chooseInPicker(page, term, p, still, control, "bundle");
        await expect.soft(page.getByTestId("bundle-line-0"), "bundle line").toContainText(p.code);
      });
    });
  }
});
