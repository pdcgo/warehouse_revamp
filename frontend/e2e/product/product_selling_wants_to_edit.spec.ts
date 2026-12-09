import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login, signInAs } from "../shared/metric_ground";
import { pickTeam } from "../shared/pickers";

// selling:owner wants to fix a product's details — docs/acceptances/product/catalogue.md, *edit*, givens 10–14: the
// name, the main photo, the category and the code. Realigned 2026-12-02 to ONE sample role (docs/acceptances/guide.md
// e2e-tests-one-role): given 10 is the `e2e` given here, run in the browser as selling:owner only — one test.describe,
// its case in parentheses VERBATIM, one `test.step("then: …")` per then. Removed from this spec (and every
// selling:admin test), checked now by the cheaper tests (Go: backend/cmd/app_development/catalogue_acceptance_test.go):
//   given 11 (category changed) — TestCatalogueAcceptance_11_ListedUnderTheNewCategory
//   given 12 (code changed to SHOE-43, never used) — TestCatalogueAcceptance_12_ANeverUsedCodeIsCorrected
//   given 13 (code changed, already used) — frontend/src/pages/product-edit/stories/Save.stories.tsx ›
//     AUsedProductsCodeIsFixed
//   given 14 (already used, only the name changed) — TestCatalogueAcceptance_14_AUsedProductsNameSavesItsCodeStays
// Givens 15–21 (the cross markup and the lock) are product_selling_wants_to_edit_cross_selling.spec.ts;
// product_selling_wants_to_manage.spec.ts keeps the older edit pass.
//
// The doc's seed words → this spec's data: Selling 1 = the owner's own team `NET1<SUFFIX>`; Product 1 = the seeded
// `NET1<SUFFIX>-G7-1` product of that team (two pictures, green the cover); Warehouse 1 = `NEW<SUFFIX>`.
//
// The rule behind the then (docs/business/product/context_decision.md):
//   the first image is the cover                  Product.default_image_* mirrors images[0] (product.proto); the form's
//                                                 star moves a picture to the front
//
// Ground (root, from the test runner, once): the owner's selling team (`NET1<SUFFIX>`), holding the owner; a category
// of the spec's own; a warehouse (its fee set) for the order form's picker; and, made by root in the owner's team,
// Product 1 with two pictures, green then purple (the green its main photo). The owner then edits on
// /products/<id>/edit, opened from its own product list (searched by the code), signed in as itself, as a person does.
//
// How each then is read:
// - `the new name and main photo shown in the product list and when choosing a product for a restock, an order or a
//   bundle` — the form renames it and stars the purple picture: the list row reads the new name (never the old), its
//   picture's src is the purple one and draws; ProductDetail's cover is the purple one; the restock form's, the order
//   form's (My Product, a warehouse picked) and the bundle form's product picker each list it under the new name with
//   the purple picture.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-editprod-pass-1";

// The given's case, verbatim from catalogue.md — the marking script finds the test by it.
const C10 = "Product 1 · name changed · main photo changed";

// Team codes: "NE" + T|W (+ 1) + the 6-digit SUFFIX (≤ 10) — no other spec's codes start "NE".
const TEAM_CODE = `NET1${SUFFIX}`;
const WH_CODE = `NEW${SUFFIX}`;
// The owner — the one sample role.
const USER = `e2eneown${SUFFIX}`;
const CATEGORY = `E2E EditProd Cat A ${SUFFIX}`;

// Two pictures the browser draws from the URL itself — green first (the cover), purple second.
const svg = (fill: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><rect width='16' height='16' fill='${fill}'/></svg>`,
  )}`;
const GREEN = svg("#059669");
const PURPLE = svg("#7c3aed");

const PRODUCT_UPDATE = "/warehouse.product.v1.ProductService/ProductUpdate";

type Made = { id: string; code: string; name: string };

const ground = {
  category: "",
  warehouse: "",
  // the owner's own team (Selling 1)
  team: "",
  // Product 1 — two pictures, green the cover
  product: { id: "", code: "", name: "" } as Made,
};

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  // The warehouse the order form's product picker is opened on.
  ground.warehouse = await team(`E2E EditProd Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });

  // The owner's own team and the owner.
  ground.team = await team(`E2E EditProd Seller own ${SUFFIX}`, TEAM_CODE, "TEAM_TYPE_SELLING");
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: USER,
    password: PASSWORD,
    name: `EditProd selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  // Product 1 — two pictures, green the cover.
  const name = `E2E EditProd Old own ${SUFFIX}`;
  const p = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.team,
      productCodePart: "G7-1",
      name,
      categoryId: ground.category,
      images: [
        { url: GREEN, thumbnailUrl: GREEN },
        { url: PURPLE, thumbnailUrl: PURPLE },
      ],
    })
  ).product;
  ground.product = { id: String(p.id), code: String(p.productCode), name };
});

/** The product as the owner reads it. */
async function detail(token: string, productId: string) {
  return (await call(token, "product.v1.ProductService/ProductDetail", { teamId: ground.team, productId })).product;
}

/** The edit form, opened from the role's own list (searched by the code) as a person does — loaded with the product. */
async function openEdit(page: Page, p: Made) {
  await page.goto(`/products?q=${encodeURIComponent(p.code)}`);
  await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
  // Edit is an item of the row's ⋯ (#208).
  await page.getByTestId(`product-actions-${p.code}`).click();
  await page.getByTestId(`edit-${p.code}`).click();
  await expect(page.getByTestId("product-edit-page")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/products/${p.id}/edit$`));
  await expect(page.getByTestId("product-edit-name")).toHaveValue(p.name);
}

/** Save on the form; the ProductUpdate request and answer. */
async function save(page: Page) {
  await expect(page.getByTestId("product-edit-save")).toBeEnabled();
  const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_UPDATE));
  await page.getByTestId("product-edit-save").click();
  const res = await answered;
  return { status: res.status(), request: res.request().postDataJSON() as Record<string, unknown>, body: await res.json() };
}

/** The picker row of `code` (searched), in an open product picker. */
async function pickerRow(page: Page, code: string) {
  await page.getByTestId("product-picker-search").fill(code);
  const row = page
    .getByTestId("product-picker-list")
    .locator('[data-testid^="product-picker-option-"]')
    .filter({ hasText: code });
  await expect(row).toHaveCount(1);
  return row;
}

/** A row's picture: it draws, and its source is `src`. */
async function drawsPicture(scope: Locator, src: string) {
  const img = scope.locator("img");
  await expect(img).toHaveCount(1);
  await expect(img).toBeVisible();
  await expect.soft(img).toHaveAttribute("src", src);
  await expect
    .poll(() => img.evaluate((el) => ((el as HTMLImageElement).complete ? (el as HTMLImageElement).naturalWidth : 0)))
    .toBeGreaterThan(0);
}

// ── given 10 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling:owner wants to fix a product's details (${C10})`, () => {
  test(`selling:owner edit product (${C10})`, async ({ page }) => {
    const p = ground.product;
    const newName = `E2E EditProd Renamed own ${SUFFIX}`;
    await signInAs(page, USER, PASSWORD, ground.team);
    const token = await login(USER, PASSWORD);
    // The given: green is the cover today.
    expect((await detail(token, p.id)).defaultImageThumbnailUrl).toBe(GREEN);

    // WHEN — edit product: a new name, and the purple picture starred as the main photo.
    await openEdit(page, p);
    await expect(page.getByTestId("product-image-0")).toHaveAttribute("src", GREEN);
    await page.getByTestId("product-edit-name").fill(newName);
    await page.getByTestId("make-cover-product-image-1").click();
    await expect(page.getByTestId("product-image-0")).toHaveAttribute("src", PURPLE);
    const saved = await save(page);
    expect(saved.status).toBe(200);
    await expect(page).toHaveURL(/\/products(\?.*)?$/);

    await test.step("then: the new name and main photo shown in the product list and when choosing a product for a restock, an order or a bundle", async () => {
      // The product list: the row under its code reads the new name, and draws the purple picture.
      await page.goto(`/products?q=${encodeURIComponent(p.code)}`);
      const row = page.getByTestId(`product-row-${p.code}`);
      await expect(row).toBeVisible();
      await expect.soft(row).toContainText(newName);
      await expect.soft(row).not.toContainText(p.name);
      await drawsPicture(row, PURPLE);
      // The product keeps both pictures, purple now first — its cover.
      const after = await detail(token, p.id);
      expect.soft(after.name).toBe(newName);
      expect.soft(after.defaultImageThumbnailUrl).toBe(PURPLE);
      expect.soft((after.images ?? []).map((i: { url: string }) => i.url)).toEqual([PURPLE, GREEN]);

      // Choosing it for a restock.
      await page.goto("/inbound/restock/new");
      await page.getByTestId("restock-pick-products").click();
      const restockRow = await pickerRow(page, p.code);
      await expect.soft(restockRow).toContainText(newName);
      await expect.soft(restockRow).not.toContainText(p.name);
      await drawsPicture(restockRow, PURPLE);

      // Choosing it for an order (My Product, a warehouse picked).
      await page.goto("/outbound/orders/new");
      await expect(page.getByTestId("order-create-page")).toBeVisible();
      await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);
      await page.getByTestId("order-create-add-line").click();
      const orderRow = await pickerRow(page, p.code);
      await expect.soft(orderRow).toContainText(newName);
      await expect.soft(orderRow).not.toContainText(p.name);
      await drawsPicture(orderRow, PURPLE);

      // Choosing it for a bundle.
      await page.goto("/products/bundles/new");
      await expect(page.getByTestId("bundle-create-page")).toBeVisible();
      await page.getByTestId("bundle-pick-products").click();
      const bundleRow = await pickerRow(page, p.code);
      await expect.soft(bundleRow).toContainText(newName);
      await expect.soft(bundleRow).not.toContainText(p.name);
      await drawsPicture(bundleRow, PURPLE);
    });
  });
});
