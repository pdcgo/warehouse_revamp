import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, call, root, signInAs } from "../shared/metric_ground";

// A PRODUCT CANNOT BE FILED ON A DELETED CATEGORY (backlog #318) — a-category-holding-products-is-not-deleted, its
// 2026-12-08 🔄 ⚠ my-spec line (docs/technical/frontend/categories_decision.md): ProductCreate, and ProductUpdate when it
// MOVES a product to another category, refuse a category that is deleted or never existed — FailedPrecondition with a
// ProductServiceError detail whose case is `categoryDeleted` (since #526, each-service-declares-its-refusals-as-one-
// error-oneof — it was a standalone ProductCategoryDeleted). The product form (/products/new, /products/:id/edit) says it UNDER Kategori
// (⚠ my spec, as a taken code is said under the code): product-edit-category-gone *This category was deleted — pick
// another*, the field red, Save disabled, the ready line naming *a category that still exists*
// (product-edit-missing-categoryGone) until another category is picked; the refusal re-reads the category tree, so the
// deleted one leaves the picker.
//
// No acceptance row covers it (catalogue.md's create / edit givens file on live categories), so every check is a
// `regression:` step. The race itself (a save and a delete at the same second) is the Go raceaudit pair in
// cmd/app_development; this spec pins the form a person meets: a form opened BEFORE the category was deleted.
//
// The ground (root, from the test runner, once): a selling team of its own with its owner (the one sample role), and
// TOP-LEVEL leaf categories —
//
//   HILANG1  picked on /products/new, then deleted before Create      → refused, nothing written; TETAP then creates
//   HILANG2  picked on an edit (a move), then deleted before Save     → refused, the name not saved; TETAP then saves
//   HILANG3  deleted up front                                         → the wire: create / move refused with the detail
//   TETAP    live — where the refused writes land in the end
//   ASAL     live — where the edited products start
//
// ⚠ The suite shares ONE database: every name carries this file's token "CatGone" and SUFFIX, and the picker is searched
// by it, so only this file's categories are read.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-catgone-pass-1";
// The owner's team code: "KGN" + SUFFIX = 9 characters (the cap is 10). No other spec's codes start KGN.
const TEAM_CODE = `KGN${SUFFIX}`;
const USER = `e2ekgn${SUFFIX}`;

const PRODUCT_CREATE = "/warehouse.product.v1.ProductService/ProductCreate";
const PRODUCT_UPDATE = "/warehouse.product.v1.ProductService/ProductUpdate";
const CATEGORY_LIST = "/warehouse.category.v1.CategoryService/CategoryList";
// The service's ONE refusal wrapper (#526): the case rides inside it, read from the detail's `debug` (protojson).
const DETAIL_TYPE = "warehouse.product.v1.ProductServiceError";

const GONE_LINE = "This category was deleted — pick another";
const GONE_READY = "a category that still exists";

const cat = (part: string) => `E2E CatGone ${part} ${SUFFIX}`;

type Made = { id: string; code: string; name: string };

const ground = {
  team: "",
  hilang1: "",
  hilang2: "",
  hilang3: "",
  tetap: "",
  asal: "",
  // the product the edit test moves, and the one the wire test moves
  moved: { id: "", code: "", name: "" } as Made,
  wire: { id: "", code: "", name: "" } as Made,
};

// The real contract as `token` — a refusal comes back as its status and body, never thrown.
async function raw(token: string, method: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

// A refusal for a deleted category: 400 failed_precondition, the server's sentence (kept for the logs), and ONE
// ProductServiceError detail carrying the `categoryDeleted` case with the category the write named.
function expectCategoryDeleted(res: { status: number; body: Record<string, unknown> }, what: string, categoryId: string) {
  expect(res.status, `${what}: ${JSON.stringify(res.body)}`).toBe(400);
  expect(res.body.code, what).toBe("failed_precondition");
  expect(String(res.body.message), what).toContain("this category was deleted — pick another");
  const details = ((res.body.details ?? []) as { type?: string; debug?: Record<string, unknown> }[]).filter(
    (d) => d.type === DETAIL_TYPE,
  );
  expect(details, `${what}: one ProductServiceError detail — ${JSON.stringify(res.body)}`).toHaveLength(1);
  expect(details[0].debug, `${what}: its case is categoryDeleted, naming the category`).toEqual({
    categoryDeleted: { categoryId },
  });
}

const category = async (part: string) =>
  String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: cat(part) })).category.id);

const product = async (part: string, name: string, categoryId: string): Promise<Made> => {
  const p = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.team,
      productCodePart: part,
      name,
      categoryId,
    })
  ).product;

  return { id: String(p.id), code: String(p.productCode), name };
};

const detail = async (productId: string) =>
  (await asRoot("product.v1.ProductService/ProductDetail", { teamId: ground.team, productId })).product as {
    name: string;
    categoryId: string;
    productCode: string;
  };

// Picks a leaf by its name through the picker's search (the form's Kategori is leafOnly).
async function pickCategory(page: Page, name: string) {
  await page.getByTestId("category-select").click();
  await page.getByTestId("category-search").fill(name);
  await page.getByTestId(`category-node-${name}`).click();
  await expect(page.getByTestId("category-select")).toContainText(name);
}

// What the picker offers now, searched by this file's token: TETAP listed (the control), `gone` not.
async function expectGoneLeftThePicker(page: Page, gone: string) {
  await expect(async () => {
    if (!(await page.getByTestId("category-search").isVisible())) {
      await page.getByTestId("category-select").click({ timeout: 2_000 });
    }
    await page.getByTestId("category-search").fill(`CatGone`, { timeout: 2_000 });
    await expect(page.getByTestId(`category-node-${cat("Tetap")}`)).toBeVisible({ timeout: 2_000 });
    await expect(page.getByTestId(`category-node-${gone}`)).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

// The refusal as the form says it: under Kategori, the field red, Save off, the ready line naming what it waits for, and
// no sentence at the top of the page.
async function expectSaidUnderKategori(page: Page) {
  await expect(page.getByTestId("product-edit-category-gone")).toHaveText(GONE_LINE);
  await expect(page.getByTestId("product-edit-save")).toBeDisabled();
  await expect(page.getByTestId("product-edit-missing-categoryGone")).toHaveText(GONE_READY);
  await expect(page.getByTestId("product-edit-error")).toHaveCount(0);
}

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(120_000);

  ground.team = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E CatGone Seller ${SUFFIX}`,
        teamCode: TEAM_CODE,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: USER,
    password: PASSWORD,
    name: `CatGone selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  ground.hilang1 = await category("Hilang1");
  ground.hilang2 = await category("Hilang2");
  ground.hilang3 = await category("Hilang3");
  ground.tetap = await category("Tetap");
  ground.asal = await category("Asal");

  ground.moved = await product("G2", `E2E CatGone Moved ${SUFFIX}`, ground.asal);
  ground.wire = await product("G3", `E2E CatGone Wire ${SUFFIX}`, ground.asal);
});

test("selling:owner: a category deleted since the form opened is refused under Kategori, and another one creates the product", async ({
  page,
}) => {
  await signInAs(page, USER, PASSWORD, ground.team);

  // The form, opened from the list as a person does, with HILANG1 picked.
  await page.goto("/products");
  await expect(page.getByTestId("products-table").or(page.getByTestId("products-empty"))).toBeVisible();
  await page.getByTestId("open-create-product").first().click();
  await expect(page.getByTestId("product-edit-page")).toBeVisible();
  await expect(page).toHaveURL(/\/products\/new$/);
  await expect(page.getByTestId("product-edit-sku-prefix")).toHaveText(`${TEAM_CODE}-`);
  await page.getByTestId("product-edit-sku").fill("G1");
  await page.getByTestId("product-edit-name").fill(`E2E CatGone New ${SUFFIX}`);
  await pickCategory(page, cat("Hilang1"));
  await expect(page.getByTestId("product-edit-save")).toBeEnabled();

  // Elsewhere, after the form read the tree: root deletes HILANG1 (it holds nothing).
  await asRoot("category.v1.CategoryService/CategoryDelete", { categoryId: ground.hilang1 });

  await test.step("regression: Create on the deleted HILANG1 — ProductCreate refused (failed_precondition + ProductServiceError.categoryDeleted), said under Kategori, Save off", async () => {
    const answered = page.waitForResponse((r) => r.url().endsWith(PRODUCT_CREATE));
    const reread = page.waitForResponse((r) => r.url().endsWith(CATEGORY_LIST));
    await page.getByTestId("product-edit-save").click();
    const res = await answered;
    expect(res.request().postDataJSON().categoryId, "the form sent HILANG1").toBe(ground.hilang1);
    expectCategoryDeleted({ status: res.status(), body: await res.json() }, "ProductCreate on HILANG1", ground.hilang1);
    expect((await reread).status(), "the refusal re-reads the category tree").toBe(200);

    await expectSaidUnderKategori(page);
    await expect(page).toHaveURL(/\/products\/new$/);
  });

  await test.step("regression: the picker no longer offers HILANG1 (TETAP still listed)", async () => {
    await expectGoneLeftThePicker(page, cat("Hilang1"));
  });

  await test.step("regression: TETAP picked — the line goes, Create files the product there, under the SAME code (the refusal wrote nothing)", async () => {
    await page.getByTestId(`category-node-${cat("Tetap")}`).click();
    await expect(page.getByTestId("category-select")).toContainText(cat("Tetap"));
    await expect(page.getByTestId("product-edit-category-gone")).toHaveCount(0);
    await expect(page.getByTestId("product-edit-ready")).toBeVisible();
    await expect(page.getByTestId("product-edit-save")).toBeEnabled();

    const answered = page.waitForResponse((r) => r.url().endsWith(PRODUCT_CREATE));
    await page.getByTestId("product-edit-save").click();
    const res = await answered;
    const body = await res.json();
    expect(res.status(), JSON.stringify(body)).toBe(200);
    // A product code is unique over every product, archived ones included: the same part saving now proves the refused
    // Create filed nothing.
    expect(body.product.productCode).toBe(`${TEAM_CODE}-G1`);
    expect(String(body.product.categoryId)).toBe(ground.tetap);
    await expect(page).toHaveURL(/\/products(\?|$)/);
  });
});

test("selling:owner: moving a product to a category deleted since the form opened is refused, nothing saved — another one saves", async ({
  page,
}) => {
  await signInAs(page, USER, PASSWORD, ground.team);
  const p = ground.moved;
  const newName = `E2E CatGone Moved renamed ${SUFFIX}`;

  // The edit form, opened from the list (⋯ › Edit) and loaded with the product (on ASAL).
  await page.goto(`/products?q=${encodeURIComponent(p.code)}`);
  await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
  await page.getByTestId(`product-actions-${p.code}`).click();
  await page.getByTestId(`edit-${p.code}`).click();
  await expect(page.getByTestId("product-edit-page")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/products/${p.id}/edit$`));
  await expect(page.getByTestId("product-edit-name")).toHaveValue(p.name);
  await expect(page.getByTestId("category-select")).toContainText(cat("Asal"));

  await page.getByTestId("product-edit-name").fill(newName);
  await pickCategory(page, cat("Hilang2"));

  // Elsewhere: root deletes HILANG2.
  await asRoot("category.v1.CategoryService/CategoryDelete", { categoryId: ground.hilang2 });

  await test.step("regression: Save moving it to the deleted HILANG2 — ProductUpdate refused with the detail, said under Kategori, Save off", async () => {
    await expect(page.getByTestId("product-edit-save")).toBeEnabled();
    const answered = page.waitForResponse((r) => r.url().endsWith(PRODUCT_UPDATE));
    await page.getByTestId("product-edit-save").click();
    const res = await answered;
    expect(res.request().postDataJSON().categoryId, "the form sent HILANG2").toBe(ground.hilang2);
    expectCategoryDeleted({ status: res.status(), body: await res.json() }, "ProductUpdate moving to HILANG2", ground.hilang2);

    await expectSaidUnderKategori(page);
    await expect(page).toHaveURL(new RegExp(`/products/${p.id}/edit$`));
  });

  await test.step("regression: nothing of the refused save landed — still on ASAL, the old name", async () => {
    const now = await detail(p.id);
    expect(String(now.categoryId)).toBe(ground.asal);
    expect(now.name).toBe(p.name);
  });

  await test.step("regression: TETAP picked — Save moves it there with the new name", async () => {
    await expectGoneLeftThePicker(page, cat("Hilang2"));
    await page.getByTestId(`category-node-${cat("Tetap")}`).click();
    await expect(page.getByTestId("product-edit-category-gone")).toHaveCount(0);
    await expect(page.getByTestId("product-edit-save")).toBeEnabled();

    const answered = page.waitForResponse((r) => r.url().endsWith(PRODUCT_UPDATE));
    await page.getByTestId("product-edit-save").click();
    const res = await answered;
    expect(res.status(), JSON.stringify(await res.json().catch(() => ({})))).toBe(200);

    const now = await detail(p.id);
    expect(String(now.categoryId)).toBe(ground.tetap);
    expect(now.name).toBe(newName);
  });
});

test("the wire: create and move onto a deleted or unknown category are refused with the detail; a live category files", async () => {
  const token = await root();
  await asRoot("category.v1.CategoryService/CategoryDelete", { categoryId: ground.hilang3 });

  await test.step("regression: ProductCreate on the deleted HILANG3 — failed_precondition + ProductServiceError.categoryDeleted, nothing filed", async () => {
    const refused = await raw(token, "product.v1.ProductService/ProductCreate", {
      teamId: ground.team,
      productCodePart: "G4",
      name: `E2E CatGone Wire new ${SUFFIX}`,
      categoryId: ground.hilang3,
    });
    expectCategoryDeleted(refused, "ProductCreate on HILANG3", ground.hilang3);

    // The same code on a live category saves — so the refused one wrote nothing.
    const saved = await call(token, "product.v1.ProductService/ProductCreate", {
      teamId: ground.team,
      productCodePart: "G4",
      name: `E2E CatGone Wire new ${SUFFIX}`,
      categoryId: ground.tetap,
    });
    expect(String(saved.product.categoryId)).toBe(ground.tetap);
  });

  await test.step("regression: ProductCreate on a category that never existed — refused the same way", async () => {
    const refused = await raw(token, "product.v1.ProductService/ProductCreate", {
      teamId: ground.team,
      productCodePart: "G5",
      name: `E2E CatGone Wire unknown ${SUFFIX}`,
      categoryId: "987654321987",
    });
    expectCategoryDeleted(refused, "ProductCreate on an unknown category", "987654321987");
  });

  await test.step("regression: ProductUpdate moving a product to HILANG3 — refused, it stays on ASAL", async () => {
    const refused = await raw(token, "product.v1.ProductService/ProductUpdate", {
      teamId: ground.team,
      productId: ground.wire.id,
      categoryId: ground.hilang3,
    });
    expectCategoryDeleted(refused, "ProductUpdate to HILANG3", ground.hilang3);
    expect(String((await detail(ground.wire.id)).categoryId)).toBe(ground.asal);
  });

  await test.step("regression: ProductUpdate sending the category it already has (ASAL) with a new name — not a move, saved", async () => {
    const renamed = `E2E CatGone Wire renamed ${SUFFIX}`;
    const saved = await raw(token, "product.v1.ProductService/ProductUpdate", {
      teamId: ground.team,
      productId: ground.wire.id,
      name: renamed,
      categoryId: ground.asal,
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const now = await detail(ground.wire.id);
    expect(now.name).toBe(renamed);
    expect(String(now.categoryId)).toBe(ground.asal);
  });
});
