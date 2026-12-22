import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, signInAs } from "../shared/metric_ground";

// selling:owner wants to remove a product made by mistake — docs/acceptances/product/catalogue.md, *archive and
// delete*, given 26. Realigned 2026-12-02 to ONE sample role (docs/acceptances/guide.md, e2e-tests-one-role): given 26
// is the one `e2e` given here, run in the browser as selling:owner only — its selling:admin test was removed (the
// admin's delete is called by backend/cmd/app_development/catalogue_acceptance_test.go TestCatalogueAcceptance_27, run
// as both roles). One test.describe per given, its case in parentheses VERBATIM, one `test.step("then: …")` per then.
// product_selling_wants_to_archive.spec.ts / _restore.spec.ts are the archive and its undo;
// product_selling_wants_to_manage.spec.ts keeps the older pass.
// - given 27 (unittest) — backend/cmd/app_development/catalogue_acceptance_test.go
//   TestCatalogueAcceptance_27_ADeletedProductsCodeIsFree — its then `its code can be used again` is still read as a
//   step inside the owner's test (cheap to keep).
// - given 28 (frontend, `Product 1 already in a restock, an order or stock` → `cannot delete, says to archive it
//   instead`) — its tests (both roles) and the seeding only they used (the warehouse, its rack, a shop, an account, the
//   used products) were removed; frontend/src/pages/products/stories/Archive.stories.tsx ›
//   DeleteRemovesOnlyANeverUsedProduct checks it now.
// The doc's seed words → this spec's data: Product 1 = the seeded `G18-1` product (never used, the one deleted);
// Selling 1 = the owner's team `XDT1<SUFFIX>`.
//
// The rules behind the thens (docs/business/product/context_decision.md):
//   a-used-product-is-archived-never-deleted   never used → Delete: the row is gone and its code is free again; any
//                                              history — a stock movement, an order line or a restock line — → Delete
//                                              refused, the refusal pointing at Archive (product_delete.go:
//                                              FailedPrecondition "… so it cannot be deleted: archive it instead")
//   the-archive-is-a-page-of-its-own           (technical/frontend/products_decision.md) — Delete is offered on the
//                                              Archived view, and on an archived product's own page: the owner ARCHIVES
//                                              the product from its list first, as a person must, then deletes it
//
// Ground (root, from the test runner, once): a selling team (`XDT1<SUFFIX>`) holding the selling owner; in it, made by
// root:
//   G18-1   never used — the product the owner deletes (Product 1)
//   G18K-1  never used, active — the anchor every "not in the list" is read against
//   G18A-1  never used, archived by root — the anchor every "not on the archive page" is read against
//
// How each then is read (the owner signed in as itself):
// - the WHEN: Archive on its list row (ProductArchive 200), then Delete on its archive-page row and the confirm
//   (ProductDelete 200). Between the two, the same code created again under the owner's token answers 409
//   already_exists: an archived product still holds its code, so the delete is what frees it.
// - `product deleted` — the success toast names it; it leaves the archive page (G18A stays); the product list searched
//   `<TEAM>-G18` shows G18K and no row of it; ProductDetail by its id answers 404 not_found; its page by address says
//   it is not found.
// - `its code can be used again` — the owner creates a NEW product on the form with the same part: ProductCreate answers
//   200 with the very code, under a new id; no "taken" line; the product list shows that code with the new name.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-delprod-pass-1";

// The given's case, verbatim from catalogue.md — the marking script finds the test by it.
const CASE = "Product 1 never used";

// Team code: "XD" + T + the selling team's 1 + the 6-digit SUFFIX (≤ 10) — no other spec's codes start "XD".
const TEAM_CODE = `XDT1${SUFFIX}`;
const USER = `e2exdown${SUFFIX}`;
const CATEGORY = `E2E DeleteProd Cat ${SUFFIX}`;

const PRODUCT_ARCHIVE = "/warehouse.product.v1.ProductService/ProductArchive";
const PRODUCT_DELETE = "/warehouse.product.v1.ProductService/ProductDelete";
const PRODUCT_CREATE = "/warehouse.product.v1.ProductService/ProductCreate";

type Made = { id: string; code: string; name: string; part: string };

const ground = {
  category: "",
  team: "",
  product: {} as Made,
  kept: {} as Made,
  archivedAnchor: {} as Made,
};

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  const teamId = await team(`E2E DeleteProd Seller own ${SUFFIX}`, TEAM_CODE, "TEAM_TYPE_SELLING");
  ground.team = teamId;
  await asRoot("user.v1.UserService/CreateUser", {
    teamId,
    username: USER,
    password: PASSWORD,
    name: `DeleteProd selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  const product = async (part: string, name: string): Promise<Made> => {
    const p = (await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: part, name, categoryId: ground.category }))
      .product;
    return { id: String(p.id), code: String(p.productCode), name, part };
  };

  // The given: never used — the one deleted, an active anchor, an archived anchor.
  ground.product = await product("G18-1", `E2E DeleteProd Mistake own ${SUFFIX}`);
  ground.kept = await product("G18K-1", `E2E DeleteProd Kept own ${SUFFIX}`);
  ground.archivedAnchor = await product("G18A-1", `E2E DeleteProd Archived own ${SUFFIX}`);
  await asRoot("product.v1.ProductService/ProductArchive", { teamId, productId: ground.archivedAnchor.id });
});

/** An RPC as `token` that does not throw — its status and JSON body (a refusal is the answer under test). */
async function send(token: string, method: string, body: unknown) {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: ["Bearer", token].join(" ") },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

const detail = (token: string, productId: string) =>
  send(token, "product.v1.ProductService/ProductDetail", { teamId: ground.team, productId });

const toast = (page: Page, type: "success" | "error") => page.locator(`[data-scope="toast"][data-part="root"][data-type="${type}"]`);

/** Archive on the owner's own list row, searched `term`, with the confirm — the way to the Delete door. */
async function archiveFromList(page: Page, term: string, p: Made, anchor: Made) {
  await page.goto(`/products?q=${encodeURIComponent(term)}`);
  await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
  await expect(page.getByTestId(`product-row-${anchor.code}`)).toBeVisible();
  const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_ARCHIVE));
  // The row's ⋯ first — Archive is one of its items (#208).
  await page.getByTestId(`product-actions-${p.code}`).click();
  await page.getByTestId(`archive-${p.code}`).click();
  await expect(page.getByRole("alertdialog", { name: "Archive Product" })).toBeVisible();
  await page.getByTestId("confirm-action").click();
  expect((await answered).status()).toBe(200);
  await expect(page.getByTestId(`product-row-${p.code}`)).toHaveCount(0);
}

/** Delete, confirmed in the "Delete Product" dialog; the ProductDelete answer. */
async function confirmDelete(page: Page, p: Made) {
  const dialog = page.getByRole("alertdialog", { name: "Delete Product" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(p.code);
  const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_DELETE));
  await page.getByTestId("confirm-action").click();
  const res = await answered;
  return { status: res.status(), body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

// ── given 26 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling:owner wants to remove a product made by mistake (${CASE})`, () => {
  test(`selling:owner delete product (${CASE})`, async ({ page }) => {
    const p = ground.product;
    const kept = ground.kept;
    const archivedAnchor = ground.archivedAnchor;
    const term = `${TEAM_CODE}-G18`;
    await signInAs(page, USER, PASSWORD, ground.team);
    const token = await login(USER, PASSWORD);

    // The given: never used — it reads active under its code.
    const before = await detail(token, p.id);
    expect(before.status).toBe(200);
    expect(String((before.json.product as Record<string, unknown>).productCode)).toBe(p.code);

    // WHEN — delete product. The Delete door is on the archive: Archive on its list row first.
    await archiveFromList(page, term, p, kept);
    // While archived it still holds its code: the same code created again is refused.
    const held = await send(token, "product.v1.ProductService/ProductCreate", {
      teamId: ground.team,
      productCodePart: p.part,
      name: `E2E DeleteProd Too Early own ${SUFFIX}`,
      categoryId: ground.category,
    });
    expect(held.status, "an archived product's code is still taken").toBe(409);
    expect(String(held.json.code)).toBe("already_exists");

    // Then Delete on its archive-page row, and the confirm.
    await page.goto(`/products/archived?q=${encodeURIComponent(term)}`);
    await expect(page.getByTestId("products-archive-page")).toBeVisible();
    await expect(page.getByTestId(`product-row-${archivedAnchor.code}`)).toBeVisible();
    await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
    // Delete is an item of the row's ⋯ (#208).
    await page.getByTestId(`product-actions-${p.code}`).click();
    await page.getByTestId(`delete-${p.code}`).click();
    const deleted = await confirmDelete(page, p);
    expect(deleted.status).toBe(200);

    await test.step("then: product deleted", async () => {
      await expect.soft(toast(page, "success").filter({ hasText: `"${p.code}" deleted` }), "the success toast").toBeVisible();
      // Gone from the archive page — the other archived product stays.
      await expect.soft(page.getByTestId(`product-row-${p.code}`), "off the archive page").toHaveCount(0);
      await expect.soft(page.getByTestId(`product-row-${archivedAnchor.code}`)).toBeVisible();

      // Not in the product list, beside the active anchor.
      await page.goto(`/products?q=${encodeURIComponent(term)}`);
      await expect(page.getByTestId(`product-row-${kept.code}`)).toBeVisible();
      await expect.soft(page.getByTestId(`product-row-${p.code}`), "not in the product list").toHaveCount(0);

      // By its id: not found.
      const after = await detail(token, p.id);
      expect.soft(after.status, "ProductDetail answers 404").toBe(404);
      expect.soft(String(after.json.code)).toBe("not_found");

      // Its page by address says so.
      await page.goto(`/products/${p.id}`);
      await expect.soft(page.getByTestId("product-detail-error"), "its page: not found").toBeVisible();
    });

    // A typed refusal said in the person's language (each-service-declares-its-refusals-as-one-error-oneof, #526): the
    // deleted product's ProductDetail answers ProductServiceError.productNotFound, and its page says that case from
    // serviceError.product.productNotFound — in English, then in Indonesian — never the server's "product not found".
    await test.step("regression: its page says the typed refusal in the person's words — English, then Indonesian", async () => {
      const after = await detail(token, p.id);
      const typed = ((after.json.details ?? []) as { type?: string; debug?: unknown }[]).filter(
        (d) => d.type === "warehouse.product.v1.ProductServiceError",
      );
      expect(typed.map((d) => d.debug), JSON.stringify(after.json)).toEqual([{ productNotFound: {} }]);

      const said = page.getByTestId("product-detail-error");
      await expect(said).toHaveText("This product was not found — it may have been deleted.");

      await page.evaluate(() => window.localStorage.setItem("warehouse.lang", "id"));
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("lang", "id");
      await expect(said).toHaveText("Produk ini tidak ditemukan — mungkin sudah dihapus.");

      // Back to English for the steps after (they read the English screen).
      await page.evaluate(() => window.localStorage.setItem("warehouse.lang", "en"));
    });

    // Given 27's then (unittest, TestCatalogueAcceptance_27_ADeletedProductsCodeIsFree) — read here as well.
    await test.step("then: its code can be used again", async () => {
      // A new product on the form with the same part.
      await page.goto("/products");
      await expect(page.getByTestId("products-table").or(page.getByTestId("products-empty"))).toBeVisible();
      await page.getByTestId("open-create-product").first().click();
      await expect(page.getByTestId("product-edit-page")).toBeVisible();
      await expect(page.getByTestId("product-edit-sku-prefix")).toHaveText(`${TEAM_CODE}-`);
      const again = `E2E DeleteProd Again own ${SUFFIX}`;
      await page.getByTestId("product-edit-sku").fill(p.part);
      await page.getByTestId("product-edit-name").fill(again);
      await page.getByTestId("category-select").click();
      await page.getByTestId(`category-node-${CATEGORY}`).click();
      await expect(page.getByTestId("category-select")).toContainText(CATEGORY);

      const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_CREATE));
      await expect(page.getByTestId("product-edit-save")).toBeEnabled();
      await page.getByTestId("product-edit-save").click();
      const res = await answered;
      expect.soft(res.status(), "ProductCreate answers 200").toBe(200);
      const made = ((await res.json().catch(() => ({}))) as { product?: { id?: string; productCode?: string } }).product ?? {};
      expect.soft(String(made.productCode), "the very code").toBe(p.code);
      expect.soft(String(made.id ?? ""), "a new product").not.toBe(p.id);
      expect.soft(String(made.id ?? ""), "a new product").not.toBe("");
      await expect.soft(page.getByTestId("product-edit-sku-taken"), "no taken line").toHaveCount(0);

      // In the product list under that code, with the new name.
      await page.goto(`/products?q=${encodeURIComponent(term)}`);
      await expect(page.getByTestId(`product-row-${kept.code}`)).toBeVisible();
      await expect.soft(page.getByTestId(`product-row-${p.code}`), "listed under the code").toBeVisible();
      await expect.soft(page.getByTestId(`product-row-${p.code}`)).toContainText(again);
    });
  });
});
