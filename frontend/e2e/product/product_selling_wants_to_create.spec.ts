import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { inflateSync } from "node:zlib";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login, signInAs, today } from "../shared/metric_ground";
import { pickTeam } from "../shared/pickers";

// selling:owner wants to sell a new product — docs/acceptances/product/catalogue.md, *create*, givens 1–5.
// Realigned 2026-12-02 to ONE sample role (docs/acceptances/guide.md e2e-tests-one-role): given 1 is the `e2e` given
// here, run in the browser as selling:owner only — one test.describe, its case in parentheses VERBATIM, one
// `test.step("then: …")` per then. Givens 2 (`frontend`) and 3 (`unittest`) share given 1's case, so their then-steps
// stay inside the one test; their own checks are
//   given 2 — frontend/src/components/products/AllProductPicker.stories.tsx › ANewProductIsChosenAtStockZero and
//             frontend/src/components/products/pickerBadges.test.ts › catalogue 2
//   given 3 — backend/cmd/app_development/catalogue_acceptance_test.go
//             TestCatalogueAcceptance_3_ChosenForARestockABundleAndAReturnMap (selling:owner and selling:admin)
// Removed from this spec (and every selling:admin test), checked now by the cheaper tests:
//   given 4 (ABC-SHOE-42 already used, archived ones included) — frontend/src/pages/product-edit/stories/Save.stories.tsx
//             › ATakenCodeIsSaidUnderTheCode
//   given 5 (no image) — frontend/src/pages/products/stories/Rows.stories.tsx › AProductWithNoImageHasNoMainPhoto
// product_selling_wants_to_manage.spec.ts keeps the older CRUD pass as a regression; givens 6–9 (the lock) are
// product_selling_wants_to_create_with_a_lock.spec.ts.
//
// The doc's seed words → this spec's data: Selling 1 = the owner's own team `NC11<SUFFIX>` (the given's "team code
// ABC"); Category 1 = the spec's category `E2E NewProd Cat <SUFFIX>`; Warehouse 1 = `NCW<SUFFIX>`; Selling 2 = the
// OTHER team, here the cross team `NCX<SUFFIX>` that lends the borrowed product of the return-map then.
//
// The rules behind the thens (docs/business/product/context_decision.md, docs/acceptances/product/catalogue.md's head):
//   the-code-is-composed-from-the-team-code   the form types the team's PART; the team's code stands fixed in front,
//                                             and the stored code is `<team code>-<part>` — unique over every product,
//                                             archived ones included (a-used-product-is-archived-never-deleted)
//   the first image is the cover              Product.default_image_* mirrors images[0] (product.proto)
//
// Ground (root, from the test runner, once): the owner's selling team, its code standing for the given's "ABC", holding
// the owner; one category; a warehouse (its fee set, one rack) and a CROSS selling team lending one product (5 units
// restocked and accepted there, 10% cross markup, lock open) — the borrowed product of the return-map then. The owner
// creates its product on /products/new, signed in as itself, as a person does.
//
// How each then is read:
// - `product created with code ABC-SHOE-42 …` — the form's fixed prefix reads `<TEAM>-`, the ProductCreate request
//   carries only the part typed (SHOE-42), its answer's code and the list row `product-row-<TEAM>-SHOE-42` read
//   `<TEAM>-SHOE-42`.
// - `shown in the product list, the first photo as its main photo` — two DIFFERENT pictures uploaded in order (red, then
//   blue): the row's <img> draws, its src is the FIRST upload's thumbnail (ConfirmUpload #1) and not the second's,
//   ProductDetail (as the owner) lists the two in upload order, and the pixel at the row picture's centre is RED (the
//   form's gallery, read the same way before Create, is red then blue — the reader tells the two apart).
// - `can be chosen for a restock or a bundle` — the restock form's product picker and the bundle form's, each ticks
//   the new product and draws it as line 0.
// - `can be chosen for an order, shown with stock 0` — the order form's picker (warehouse picked), My Product tab: the
//   new product is an option reading Ready 0; ticked, it is the form's line.
// - `can be chosen when mapping a borrowed product for returns` — on the same form the borrowed product (Other tab) is
//   added; its Return Mapping row's picker offers the new product by its code; chosen and confirmed, the row is locked
//   onto it and ProductReturnMapCreate answers with the new product's id.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-newprod-pass-1";

// The given's case, verbatim from catalogue.md — the marking script finds the test by it.
const C1 = "team code ABC · code SHOE-42 · name · category Category 1 · 2 images";

// The part the owner types — the given's SHOE-42.
const PART = "SHOE-42";
const CATEGORY = `E2E NewProd Cat ${SUFFIX}`;
// The owner's team code — the given's "ABC": "NC11" + SUFFIX = 10 characters (the cap). No other spec's codes start NC.
const TEAM_CODE = `NC11${SUFFIX}`;
// The owner — the one sample role. A username is lowercase letters and digits only.
const USER = `e2enc11${SUFFIX}`;
const WH_CODE = `NCW${SUFFIX}`;
const CROSS_CODE = `NCX${SUFFIX}`;

// Two real 1×1 PNGs of different colours — red first, blue second — so "the first" is something a pixel can tell.
const RED_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4IyICAALUAQVZcNPCAAAAAElFTkSuQmCC";
const BLUE_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQEbkDAAFEAQUI0UFLAAAAAElFTkSuQmCC";

const PRODUCT_CREATE = "/warehouse.product.v1.ProductService/ProductCreate";
const CONFIRM_UPLOAD = "/warehouse.document.v1.DocumentService/ConfirmUpload";
const MAP_CREATE = "/warehouse.selling.v1.TeamReturnConfigurationService/ProductReturnMapCreate";

type Made = { id: string; code: string; name: string };
const ground = {
  category: "",
  warehouse: "",
  cross: "",
  // the owner's own team (Selling 1)
  team: "",
  // the cross team's product the owner borrows — the return-map then
  borrowed: { id: "", code: "", name: "" } as Made,
};

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);
  const product = async (teamId: string, part: string, name: string, extra: Record<string, unknown> = {}): Promise<Made> => {
    const p = (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId,
        productCodePart: part,
        name,
        categoryId: ground.category,
        ...extra,
      })
    ).product;
    return { id: String(p.id), code: String(p.productCode), name };
  };

  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  // The owner's own team — its code stands for the given's "ABC" — and the owner.
  ground.team = await team(`E2E NewProd 1 own ${SUFFIX}`, TEAM_CODE, "TEAM_TYPE_SELLING");
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: USER,
    password: PASSWORD,
    name: `NewProd selling:owner g1 ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  // The warehouse an order is taken from, and the cross team that lends the owner a product.
  ground.warehouse = await team(`E2E NewProd Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
  const rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `nc-${SUFFIX}`, name: "E2E NewProd shelf" }))
      .rack.id,
  );
  ground.cross = await team(`E2E NewProd Cross ${SUFFIX}`, CROSS_CODE, "TEAM_TYPE_SELLING");
  const account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.cross,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E NewProd Cross BCA ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-NCX-${SUFFIX}`,
        openingBalance: 0,
        openingOn: today(),
      })
    ).account.id,
  );
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
    teamId: ground.cross,
    accountId: account,
    operational: true,
  });
  const p = await product(ground.cross, "PINJAM-1", `E2E NewProd Borrowed own ${SUFFIX}`, { crossMarkupBps: 1000 });
  ground.borrowed = p;
  const raised = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.cross,
    warehouseId: ground.warehouse,
    financeAccountId: account,
    items: [{ productId: p.id, productCode: p.code, name: p.name, count: 5, total: 50_000 }],
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: raised.request.id,
    lines: [{ itemId: raised.request.items[0].id, receivedCount: 5, placements: [{ placementId: rack, quantity: 5 }] }],
  });
});

/** The product form, opened from the list as a person does, with the part, name and category filled in. */
async function openForm(page: Page, code: string, name: string) {
  await page.goto("/products");
  await expect(page.getByTestId("products-table").or(page.getByTestId("products-empty"))).toBeVisible();
  await page.getByTestId("open-create-product").first().click();
  await expect(page.getByTestId("product-edit-page")).toBeVisible();
  await expect(page).toHaveURL(/\/products\/new$/);
  // The team's code stands fixed in front of the field.
  await expect(page.getByTestId("product-edit-sku-prefix")).toHaveText(`${code}-`);
  await page.getByTestId("product-edit-sku").fill(PART);
  await page.getByTestId("product-edit-name").fill(name);
  await page.getByTestId("category-select").click();
  await page.getByTestId(`category-node-${CATEGORY}`).click();
  await expect(page.getByTestId("category-select")).toContainText(CATEGORY);
}

/** One picture through the gallery's file input; the ConfirmUpload answer's document. */
async function upload(page: Page, index: number, name: string, base64: string) {
  const confirmed = page.waitForResponse((res) => res.url().endsWith(CONFIRM_UPLOAD));
  await page
    .getByTestId("product-images-input")
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: "image/png", buffer: Buffer.from(base64, "base64") });
  const res = await confirmed;
  expect(res.status()).toBe(200);
  await expect(page.getByTestId(`product-image-${index}`)).toBeVisible({ timeout: 15_000 });
  const doc = (await res.json()).document as { publicUrl?: string; thumbnailUrl?: string };
  return { url: doc.publicUrl || doc.thumbnailUrl || "", thumbnailUrl: doc.thumbnailUrl || doc.publicUrl || "" };
}

/** Create on the form; the ProductCreate request and answer. */
async function save(page: Page) {
  const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_CREATE));
  await expect(page.getByTestId("product-edit-save")).toBeEnabled();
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

/** Tick a picker row by its checkbox control (the row's centre is the product's name). */
async function tickRow(row: Locator) {
  await row.locator('[data-part="control"]').click();
  await expect(row.locator('input[type="checkbox"]')).toBeChecked();
}

/** The colour at the centre of a PNG screenshot (8-bit RGB / RGBA, not interlaced — what Chromium writes). */
function centrePixel(png: Buffer): [number, number, number] {
  let off = 8;
  let w = 0;
  let h = 0;
  let colourType = 0;
  const idat: Buffer[] = [];
  while (off < png.length) {
    const len = png.readUInt32BE(off);
    const type = png.toString("ascii", off + 4, off + 8);
    const data = png.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      colourType = data[9]!;
    }
    if (type === "IDAT") idat.push(data);
    off += 12 + len;
  }
  const bpp = colourType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  let prev = Buffer.alloc(stride);
  let cur = Buffer.alloc(stride);
  const midY = Math.floor(h / 2);
  for (let y = 0; y <= midY; y++) {
    const base = y * (stride + 1);
    const filter = raw[base]!;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp]! : 0;
      const b = prev[i]!;
      const c = i >= bpp ? prev[i - bpp]! : 0;
      let v = raw[base + 1 + i]!;
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v & 0xff;
    }
    if (y < midY) [prev, cur] = [cur, prev];
  }
  const x = Math.floor(w / 2) * bpp;
  return [cur[x]!, cur[x + 1]!, cur[x + 2]!];
}

// ── given 1 (with the thens of givens 2 and 3, the same case) ─────────────────────────────────────────────────────────
test.describe(`selling:owner wants to sell a new product (${C1})`, () => {
  test(`selling:owner create product (${C1})`, async ({ page }) => {
    const teamId = ground.team;
    const code = TEAM_CODE;
    const full = `${code}-${PART}`;
    const name = `E2E NewProd Shoe own ${SUFFIX}`;
    const borrowed = ground.borrowed;
    await signInAs(page, USER, PASSWORD, teamId);
    const token = await login(USER, PASSWORD);

    // WHEN — create product on the form: the part, the name, the category and two pictures, red then blue.
    await openForm(page, code, name);
    const first = await upload(page, 0, "merah.png", RED_PNG);
    const second = await upload(page, 1, "biru.png", BLUE_PNG);
    expect(first.url).not.toBe(second.url);
    // The pixel reader's control: on the form the gallery's two boxes read red, then blue — so a red row below is the
    // first picture told apart from the second, not a reader that sees red everywhere.
    const drawn = async (i: number) => {
      const box = page.getByTestId(`product-image-${i}`);
      await expect.poll(() => box.evaluate((el) => ((el as HTMLImageElement).complete ? (el as HTMLImageElement).naturalWidth : 0))).toBeGreaterThan(0);
      return centrePixel(await box.screenshot());
    };
    const gallery = [await drawn(0), await drawn(1)];
    const created = await save(page);
    expect(created.status).toBe(200);
    const product = created.body.product as Record<string, unknown>;
    const productId = String(product.id);
    await expect(page).toHaveURL(/\/products(\?.*)?$/);
    const row = page.getByTestId(`product-row-${full}`);

    await test.step("then: product created with code ABC-SHOE-42, the team's code put in front", async () => {
      // Only the part was typed and sent — the team's code is put in front by the server.
      expect.soft(created.request.productCodePart).toBe(PART);
      expect.soft(product.productCode).toBe(full);
      await expect(row).toBeVisible();
      await expect.soft(row).toContainText(full);
      await expect.soft(row).toContainText(name);
    });

    await test.step("then: shown in the product list, the first photo as its main photo", async () => {
      const img = row.locator("img");
      await expect(img).toHaveCount(1);
      await expect(img).toBeVisible();
      await expect.poll(() => img.evaluate((el) => ((el as HTMLImageElement).complete ? (el as HTMLImageElement).naturalWidth : 0))).toBeGreaterThan(0);
      // The row's picture is the FIRST upload's, never the second's.
      await expect.soft(img).toHaveAttribute("src", first.thumbnailUrl);
      expect.soft(first.thumbnailUrl).not.toBe(second.thumbnailUrl);
      // The product keeps both, in upload order, the first as its cover.
      const detail = (await call(token, "product.v1.ProductService/ProductDetail", { teamId, productId })).product;
      expect.soft((detail.images ?? []).map((i: { url: string }) => i.url)).toEqual([first.url, second.url]);
      expect.soft(detail.defaultImageUrl).toBe(first.url);
      expect.soft(detail.defaultImageThumbnailUrl).toBe(first.thumbnailUrl);
      // And what the row DRAWS is red — the first picture's colour, not the second's blue (the form's gallery, read
      // the same way, was red then blue).
      const [[r0, , b0], [r1, , b1]] = gallery as [[number, number, number], [number, number, number]];
      expect.soft(r0 > 150 && b0 < 100, `gallery box 0 rgb(${gallery[0]})`).toBe(true);
      expect.soft(b1 > 150 && r1 < 100, `gallery box 1 rgb(${gallery[1]})`).toBe(true);
      const [red, green, blue] = centrePixel(await img.screenshot());
      expect.soft(red, `centre pixel rgb(${red}, ${green}, ${blue})`).toBeGreaterThan(150);
      expect.soft(blue, `centre pixel rgb(${red}, ${green}, ${blue})`).toBeLessThan(100);
    });

    await test.step("then: can be chosen for a restock or a bundle", async () => {
      // The restock form's product picker.
      await page.goto("/inventories/restock/new");
      await page.getByTestId("restock-pick-products").click();
      await tickRow(await pickerRow(page, full));
      await page.getByTestId("product-picker-confirm").click();
      await expect.soft(page.getByTestId("restock-line-0")).toContainText(full);

      // The bundle form's product picker.
      await page.goto("/products/bundles/new");
      await expect(page.getByTestId("bundle-create-page")).toBeVisible();
      await page.getByTestId("bundle-pick-products").click();
      await tickRow(await pickerRow(page, full));
      await page.getByTestId("product-picker-confirm").click();
      await expect.soft(page.getByTestId("bundle-line-0")).toContainText(name);
    });

    await test.step("then: can be chosen for an order, shown with stock 0", async () => {
      await page.goto("/orders/new");
      await expect(page.getByTestId("order-create-page")).toBeVisible();
      await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);
      await page.getByTestId("order-create-add-line").click();
      // My Product — the tab the picker opens on.
      const option = await pickerRow(page, full);
      await expect.soft(option).toHaveAttribute("data-testid", `product-picker-option-${productId}`);
      await expect.soft(page.getByTestId(`product-picker-ready-${productId}`)).toHaveText("0");
      await tickRow(option);
      await page.getByTestId("product-picker-confirm").click();
      await expect.soft(page.getByTestId("order-lines-table")).toContainText(full);
    });

    await test.step("then: can be chosen when mapping a borrowed product for returns", async () => {
      // The borrowed product — another team's, with stock here — onto the same order, from the picker's Other tab.
      await page.getByTestId("order-create-add-line").click();
      await page.getByTestId("product-picker-tab-other").click();
      const lent = await pickerRow(page, borrowed.code);
      await expect.soft(page.getByTestId(`product-picker-ready-${borrowed.id}`)).toHaveText("5");
      await tickRow(lent);
      await page.getByTestId("product-picker-confirm").click();

      // Its Return Mapping row asks where a return of it lands; the picker there offers the NEW product.
      const mapRow = page.getByTestId(`return-map-${borrowed.id}`);
      await expect(mapRow.getByTestId(`return-map-needs-${borrowed.id}`)).toBeVisible();
      const field = mapRow.getByTestId("product-select").getByRole("combobox");
      await field.click();
      await field.pressSequentially(full, { delay: 30 });
      const choice = page.getByTestId(`product-select-option-${full}`).filter({ visible: true });
      await expect(choice).toHaveCount(1);
      await expect.soft(choice).toContainText(name);
      await choice.click();

      const mapped = page.waitForResponse((res) => res.url().endsWith(MAP_CREATE));
      await page.getByRole("alertdialog").getByTestId("confirm-action").click();
      const answer = await mapped;
      expect.soft(answer.status()).toBe(200);
      expect.soft(String((answer.request().postDataJSON() as Record<string, unknown>).ownProductId)).toBe(productId);
      await expect.soft(page.getByTestId(`return-map-locked-${borrowed.id}`)).toContainText(name);
    });
  });
});
