import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { API_URL } from "./env";
import { asRoot, call, login, signInAs, today } from "./metric_ground";
import { pickTeam } from "./pickers";

// selling owner · admin wants to fix a product's details — docs/acceptances/product/catalogue.md, *edit product*,
// givens 7–11: the name, the main photo, the category and the code. An acceptance has no test file of its own
// (docs/acceptances/guide.md): one test.describe per given, its case in parentheses VERBATIM, a test per role the given
// names (selling:owner, selling:admin), one `test.step("then: …")` per then. Givens 12–15 (the cross markup and the
// lock) are product_selling_wants_to_edit_cross_selling.spec.ts; products.spec.ts keeps the older edit pass.
//
// The rules behind the thens (docs/business/product/context_decision.md):
//   the-field-is-product-code-composed-on-write   the form takes the team's PART, the team's code stands fixed in front;
//                                                 a correction of the part lands only while the product has NO history
//                                                 (a stock movement, an order line or a restock line) — FailedPrecondition
//                                                 otherwise; the same part sent again is no correction, so a used
//                                                 product's name still saves
//   a-product-has-one-category                    moving it re-files it: it leaves A and is listed under B
//   the first image is the cover                  Product.default_image_* mirrors images[0] (product.proto); the form's
//                                                 star moves a picture to the front
//
// Ground (root, from the test runner, once): per role a selling team of its OWN whose code stands for the given's "ABC"
// (`NET<1|2><SUFFIX>`), holding that role's person, a shop and an account; two categories of the spec's own, A and B; a
// warehouse (its fee set, one rack). In each role's team, per given, products made by root:
//   7   a product with two pictures, green then purple (the green its main photo)
//   8   a product in A, and a control product that stays in A
//   9   a product with the part SHOE-42, never used
//   10  three used products — one in a restock (raised, not yet accepted: a restock line only), one in stock (its
//       restock accepted onto the rack), one in an order (accepted, then ordered from the shop)
//   11  three more used products the same three ways
// Each role then edits on /products/<id>/edit, opened from its own product list (searched by the code), signed in as
// itself, as a person does.
//
// How each then is read:
// - `the new name and main photo shown in the product list and when choosing a product for a restock, an order or a
//   bundle` — the form renames it and stars the purple picture: the list row reads the new name (never the old), its
//   picture's src is the purple one and draws; ProductDetail's cover is the purple one; the restock form's, the order
//   form's (My Product, a warehouse picked) and the bundle form's product picker each list it under the new name with
//   the purple picture.
// - `listed under category B` — the role's own Discover narrowed to its team and category B lists the card (and not
//   the control, which stayed in A); narrowed to A it lists the control and not the moved product; the product's page
//   files it under B.
// - `code becomes ABC-SHOE-43` — the form's prefix reads `<TEAM>-`, the part SHOE-42 becomes SHOE-43, ProductUpdate
//   carries only the part, its answer and ProductDetail read `<TEAM>-SHOE-43`, and the list holds the row under the new
//   code and none under the old.
// - `cannot change the code, says it is fixed once used` — for each used product the part is changed and saved: the
//   server answers 400 failed_precondition, the page says "… so its code is fixed" at its top and stays on the form, the
//   field's help says the part can be corrected until the product is first stocked, ordered or restocked, and the
//   product keeps its code (ProductDetail). The same correction sent with the role's token is refused the same way.
// - `saved, code unchanged` — for each used product only the name is changed: ProductUpdate (no part in it) answers 200
//   with the old code, the form goes back to the list, and the row under the old code reads the new name.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-editprod-pass-1";

// The givens' cases, verbatim from catalogue.md — the marking script finds the tests by them.
const C7 = "name changed · main photo changed";
const C8 = "category changed from A to B";
const C9 = "team code ABC · code changed to SHOE-43 · the product never used";
const C10 = "code changed · the product already in a restock, an order or stock";
const C11 = "the product already in a restock, an order or stock · only the name changed";

type Role = { given: string; role: string; key: string; n: number };
const ROLES: readonly Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own", n: 1 },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "adm", n: 2 },
];

// Team codes: "NE" + T|W + the role's digit + the 6-digit SUFFIX (≤ 10) — no other spec's codes start "NE".
const teamCode = (r: Role) => `NET${r.n}${SUFFIX}`;
const WH_CODE = `NEW${SUFFIX}`;
const user = (r: Role) => `e2ene${r.key}${SUFFIX}`;
const CAT_A = `E2E EditProd Cat A ${SUFFIX}`;
const CAT_B = `E2E EditProd Cat B ${SUFFIX}`;

// Two pictures the browser draws from the URL itself — green first (the cover), purple second.
const svg = (fill: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><rect width='16' height='16' fill='${fill}'/></svg>`,
  )}`;
const GREEN = svg("#059669");
const PURPLE = svg("#7c3aed");

const PRODUCT_UPDATE = "/warehouse.product.v1.ProductService/ProductUpdate";

type Made = { id: string; code: string; name: string };
type Kind = "restock" | "stock" | "order";
const KINDS: readonly Kind[] = ["restock", "stock", "order"];

const ground = {
  catA: "",
  catB: "",
  warehouse: "",
  rack: "",
  teams: {} as Record<string, string>,
  shops: {} as Record<string, string>,
  accounts: {} as Record<string, string>,
  // per `${given}-${role.key}` (and `-${kind}` for 10, 11)
  products: {} as Record<string, Made>,
};
const at = (given: number, r: Role, kind = "") => `${given}-${r.key}${kind ? `-${kind}` : ""}`;

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  ground.catA = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CAT_A })).category.id);
  ground.catB = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CAT_B })).category.id);

  ground.warehouse = await team(`E2E EditProd Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
  ground.rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `ne-${SUFFIX}`, name: "E2E EditProd shelf" }))
      .rack.id,
  );

  for (const r of ROLES) {
    const teamId = await team(`E2E EditProd Seller ${r.key} ${SUFFIX}`, teamCode(r), "TEAM_TYPE_SELLING");
    ground.teams[r.key] = teamId;
    // An order needs the team's return warehouse set.
    await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId, warehouseId: ground.warehouse });
    await asRoot("user.v1.UserService/CreateUser", {
      teamId,
      username: user(r),
      password: PASSWORD,
      name: `EditProd ${r.given} ${SUFFIX}`,
      role: r.role,
    });
    ground.shops[r.key] = String(
      (
        await asRoot("selling.v1.ShopService/ShopCreate", {
          teamId,
          name: `E2E EditProd Shop ${r.key} ${SUFFIX}`,
          shopCode: `NES${r.n}${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    ground.accounts[r.key] = String(
      (
        await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E EditProd BCA ${r.key} ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-NE-${SUFFIX}-${r.n}`,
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

    const product = async (part: string, name: string, extra: Record<string, unknown> = {}): Promise<Made> => {
      const p = (
        await asRoot("product.v1.ProductService/ProductCreate", {
          teamId,
          productCodePart: part,
          name,
          categoryId: ground.catA,
          ...extra,
        })
      ).product;
      return { id: String(p.id), code: String(p.productCode), name };
    };

    // GIVEN 7 — two pictures, green the cover.
    ground.products[at(7, r)] = await product(`G7-${r.n}`, `E2E EditProd Old ${r.key} ${SUFFIX}`, {
      images: [
        { url: GREEN, thumbnailUrl: GREEN },
        { url: PURPLE, thumbnailUrl: PURPLE },
      ],
    });
    // GIVEN 8 — the product to move, and the control that stays in A.
    ground.products[at(8, r)] = await product(`G8-${r.n}`, `E2E EditProd Moved ${r.key} ${SUFFIX}`);
    ground.products[at(8, r, "control")] = await product(`G8C-${r.n}`, `E2E EditProd Stays ${r.key} ${SUFFIX}`);
    // GIVEN 9 — SHOE-42, never used.
    ground.products[at(9, r)] = await product("SHOE-42", `E2E EditProd Shoe ${r.key} ${SUFFIX}`);
    // GIVENS 10 and 11 — used three ways each.
    for (const given of [10, 11]) {
      for (const kind of KINDS) {
        const p = await product(`G${given}${kind[0]!.toUpperCase()}-${r.n}`, `E2E EditProd Used ${given} ${kind} ${r.key} ${SUFFIX}`);
        ground.products[at(given, r, kind)] = p;
        await use(r, p, kind, given);
      }
    }
  }
});

/** Gives the product a history: a restock line (raised only), stock (accepted onto the rack), or an order line. */
async function use(r: Role, p: Made, kind: Kind, given: number) {
  const raised = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.teams[r.key],
    warehouseId: ground.warehouse,
    financeAccountId: ground.accounts[r.key],
    items: [{ productId: p.id, productCode: p.code, name: p.name, count: 3, total: 30_000 }],
  });
  if (kind === "restock") return;
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: raised.request.id,
    lines: [{ itemId: raised.request.items[0].id, receivedCount: 3, placements: [{ placementId: ground.rack, quantity: 3 }] }],
  });
  if (kind === "stock") return;
  await asRoot("selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-ne-${SUFFIX}-${given}-${r.key}`,
    shipmentChannelId: "1",
    teamId: ground.teams[r.key],
    shopId: ground.shops[r.key],
    warehouseId: ground.warehouse,
    customerName: `E2E EditProd Buyer ${given} ${r.key} ${SUFFIX}`,
    platformTotal: 50_000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    orderExternalRefId: `NEO${given}${r.n}-${SUFFIX}`,
    items: [{ productId: p.id, productCode: p.code, name: p.name, quantity: 1 }],
  });
}

/** An RPC as `token` that does not throw — its status and JSON body (a refusal is the answer under test). */
async function send(token: string, method: string, body: unknown) {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: ["Bearer", token].join(" ") },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

/** The product as the role reads it. */
async function detail(token: string, r: Role, productId: string) {
  return (await call(token, "product.v1.ProductService/ProductDetail", { teamId: ground.teams[r.key], productId })).product;
}

/** The edit form, opened from the role's own list (searched by the code) as a person does — loaded with the product. */
async function openEdit(page: Page, p: Made) {
  await page.goto(`/products?q=${encodeURIComponent(p.code)}`);
  await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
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

/** The role's own Discover, narrowed to its team and one category — once its ProductDiscover answer is in. */
async function discoverIn(page: Page, r: Role, categoryId: string) {
  const answered = page.waitForResponse(
    (res) =>
      res.url().includes("ProductService/ProductDiscover") &&
      (res.request().postData() ?? "").includes(`"categoryId":"${categoryId}"`),
  );
  await page.goto(`/products/discover?team=${ground.teams[r.key]}&category=${categoryId}`);
  await expect(page.getByTestId("discover-page")).toBeVisible();
  expect((await answered).status()).toBe(200);
}

// ── given 7 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to fix a product's details (${C7})`, () => {
  for (const r of ROLES) {
    test(`${r.given} edit product (${C7})`, async ({ page }) => {
      const p = ground.products[at(7, r)]!;
      const newName = `E2E EditProd Renamed ${r.key} ${SUFFIX}`;
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
      const token = await login(user(r), PASSWORD);
      // The given: green is the cover today.
      expect((await detail(token, r, p.id)).defaultImageThumbnailUrl).toBe(GREEN);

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
        const after = await detail(token, r, p.id);
        expect.soft(after.name).toBe(newName);
        expect.soft(after.defaultImageThumbnailUrl).toBe(PURPLE);
        expect.soft((after.images ?? []).map((i: { url: string }) => i.url)).toEqual([PURPLE, GREEN]);

        // Choosing it for a restock.
        await page.goto("/inventories/restock/new");
        await page.getByTestId("restock-pick-products").click();
        const restockRow = await pickerRow(page, p.code);
        await expect.soft(restockRow).toContainText(newName);
        await expect.soft(restockRow).not.toContainText(p.name);
        await drawsPicture(restockRow, PURPLE);

        // Choosing it for an order (My Product, a warehouse picked).
        await page.goto("/orders/new");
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
  }
});

// ── given 8 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to fix a product's details (${C8})`, () => {
  for (const r of ROLES) {
    test(`${r.given} edit product (${C8})`, async ({ page }) => {
      const p = ground.products[at(8, r)]!;
      const control = ground.products[at(8, r, "control")]!;
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
      const token = await login(user(r), PASSWORD);
      // The given: filed under A.
      expect(String((await detail(token, r, p.id)).categoryId)).toBe(ground.catA);

      // WHEN — edit product: the category from A to B.
      await openEdit(page, p);
      await expect(page.getByTestId("category-select")).toContainText(CAT_A);
      await page.getByTestId("category-select").click();
      await page.getByTestId("category-search").fill(CAT_B);
      await page.getByTestId(`category-node-${CAT_B}`).click();
      await expect(page.getByTestId("category-select")).toContainText(CAT_B);
      const saved = await save(page);
      expect(saved.status).toBe(200);
      expect.soft(String(saved.request.categoryId)).toBe(ground.catB);
      await expect(page).toHaveURL(/\/products(\?.*)?$/);

      await test.step("then: listed under category B", async () => {
        // Discover narrowed to category B: the moved product, not the control that stayed in A.
        await discoverIn(page, r, ground.catB);
        await expect.soft(page.getByTestId(`discover-card-${p.code}`)).toBeVisible();
        await expect.soft(page.getByTestId(`discover-card-${control.code}`)).toHaveCount(0);
        // Narrowed to A: the control, and no longer the moved product.
        await discoverIn(page, r, ground.catA);
        await expect.soft(page.getByTestId(`discover-card-${control.code}`)).toBeVisible();
        await expect.soft(page.getByTestId(`discover-card-${p.code}`)).toHaveCount(0);
        // Its own page files it under B.
        await page.goto(`/products/${p.id}`);
        await expect(page.getByTestId("product-detail-page")).toBeVisible();
        await expect.soft(page.getByTestId("product-detail-category")).toContainText(CAT_B);
        await expect.soft(page.getByTestId("product-detail-category")).not.toContainText(CAT_A);
        expect.soft(String((await detail(token, r, p.id)).categoryId)).toBe(ground.catB);
      });
    });
  }
});

// ── given 9 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to fix a product's details (${C9})`, () => {
  for (const r of ROLES) {
    test(`${r.given} edit product (${C9})`, async ({ page }) => {
      const p = ground.products[at(9, r)]!;
      const code = teamCode(r);
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
      const token = await login(user(r), PASSWORD);
      // The given: ABC-SHOE-42, never used.
      expect(p.code).toBe(`${code}-SHOE-42`);

      // WHEN — edit product: the part SHOE-42 becomes SHOE-43, the team's code fixed in front.
      await openEdit(page, p);
      await expect(page.getByTestId("product-edit-sku-prefix")).toHaveText(`${code}-`);
      await expect(page.getByTestId("product-edit-sku")).toHaveValue("SHOE-42");
      await page.getByTestId("product-edit-sku").fill("SHOE-43");
      const saved = await save(page);
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      await expect(page).toHaveURL(/\/products(\?.*)?$/);

      await test.step("then: code becomes ABC-SHOE-43", async () => {
        // Only the part was sent; the server put the team's code in front.
        expect.soft(saved.request.productCodePart).toBe("SHOE-43");
        expect.soft(saved.body.product.productCode).toBe(`${code}-SHOE-43`);
        expect.soft((await detail(token, r, p.id)).productCode).toBe(`${code}-SHOE-43`);
        // The list holds it under the new code, and nothing under the old.
        await page.goto(`/products?q=${encodeURIComponent(`${code}-SHOE-4`)}`);
        await expect.soft(page.getByTestId(`product-row-${code}-SHOE-43`)).toBeVisible();
        await expect.soft(page.getByTestId(`product-row-${code}-SHOE-43`)).toContainText(p.name);
        await expect.soft(page.getByTestId(`product-row-${code}-SHOE-42`)).toHaveCount(0);
      });
    });
  }
});

// ── given 10 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to fix a product's details (${C10})`, () => {
  for (const r of ROLES) {
    test(`${r.given} edit product (${C10})`, async ({ page }) => {
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
      const token = await login(user(r), PASSWORD);

      await test.step("then: cannot change the code, says it is fixed once used", async () => {
        for (const kind of KINDS) {
          const p = ground.products[at(10, r, kind)]!;
          const part = p.code.slice(teamCode(r).length + 1);

          // WHEN — edit product: the part changed on a product already in a restock / in stock / in an order.
          await openEdit(page, p);
          await expect(page.getByTestId("product-edit-sku")).toHaveValue(part);
          await page.getByTestId("product-edit-sku").fill(`${part}X`);
          const refused = await save(page);

          // Refused for its history, and said at the top of the form, which stays open.
          expect.soft(refused.status, `${kind}: ${JSON.stringify(refused.body)}`).toBe(400);
          expect.soft(refused.body.code, kind).toBe("failed_precondition");
          expect.soft(refused.request.productCodePart, kind).toBe(`${part}X`);
          await expect.soft(page.getByTestId("product-edit-error"), kind).toContainText("so its code is fixed");
          await expect.soft(page.getByTestId("product-edit-error"), kind).toContainText("history");
          await expect.soft(page.getByTestId("product-edit-sku-help"), kind).toContainText(
            "can be corrected until the product is first stocked, ordered or restocked",
          );
          await expect.soft(page, kind).toHaveURL(new RegExp(`/products/${p.id}/edit$`));
          // The product keeps its code.
          expect.soft((await detail(token, r, p.id)).productCode, kind).toBe(p.code);

          // The server refuses the same correction to the role's own token, whatever the form does.
          const direct = await send(token, "product.v1.ProductService/ProductUpdate", {
            teamId: ground.teams[r.key],
            productId: p.id,
            productCodePart: `${part}Y`,
          });
          expect.soft(direct.status, kind).toBe(400);
          expect.soft(direct.json.code, kind).toBe("failed_precondition");
          expect.soft((await detail(token, r, p.id)).productCode, kind).toBe(p.code);
        }
      });
    });
  }
});

// ── given 11 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to fix a product's details (${C11})`, () => {
  for (const r of ROLES) {
    test(`${r.given} edit product (${C11})`, async ({ page }) => {
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
      const token = await login(user(r), PASSWORD);

      await test.step("then: saved, code unchanged", async () => {
        for (const kind of KINDS) {
          const p = ground.products[at(11, r, kind)]!;
          const newName = `E2E EditProd Used renamed 11 ${kind} ${r.key} ${SUFFIX}`;

          // WHEN — edit product: only the name changed, on a product already in a restock / in stock / in an order.
          await openEdit(page, p);
          await page.getByTestId("product-edit-name").fill(newName);
          const saved = await save(page);

          expect.soft(saved.status, `${kind}: ${JSON.stringify(saved.body)}`).toBe(200);
          // No correction of the code was sent, and the code stands.
          expect.soft(saved.request.productCodePart, kind).toBeUndefined();
          expect.soft(saved.body.product?.productCode, kind).toBe(p.code);
          await expect.soft(page, kind).toHaveURL(/\/products(\?.*)?$/);
          const after = await detail(token, r, p.id);
          expect.soft(after.name, kind).toBe(newName);
          expect.soft(after.productCode, kind).toBe(p.code);
          // The list: the row under the old code reads the new name.
          await page.goto(`/products?q=${encodeURIComponent(p.code)}`);
          await expect.soft(page.getByTestId(`product-row-${p.code}`), kind).toContainText(newName);
        }
      });
    });
  }
});
