import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { inflateSync } from "node:zlib";
import { ROOT_USER_ID } from "./global-setup";
import { API_URL } from "./env";
import { asRoot, call, login, signInAs, today } from "./metric_ground";
import { pickTeam } from "./pickers";

// selling owner · admin wants to sell a new product — docs/acceptances/product/catalogue.md, *create product*, givens
// 1–3. An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given, its case in
// parentheses VERBATIM, a test per role the given names (selling:owner, selling:admin), one `test.step("then: …")` per
// then. products.spec.ts keeps the older CRUD pass as a regression; givens 4–6 (the lock) are
// product_selling_wants_to_create_with_a_lock.spec.ts.
//
// The rules behind the thens (docs/business/product/context_decision.md, docs/acceptances/product/catalogue.md's head):
//   the-code-is-composed-from-the-team-code   the form types the team's PART; the team's code stands fixed in front,
//                                             and the stored code is `<team code>-<part>` — unique over every product,
//                                             archived ones included (a-used-product-is-archived-never-deleted)
//   the first image is the cover              Product.default_image_* mirrors images[0] (product.proto)
//
// Ground (root, from the test runner, once): per (given, role) a selling team of its OWN whose code stands for the
// given's "ABC" (`NC<given><1|2><SUFFIX>` — a role never reads another's team), holding that role's person; one global
// category; for given 1 a warehouse (its fee set, one rack) and a CROSS selling team lending one product per role (5
// units restocked and accepted there, 10% cross markup, lock open) — the borrowed product of then 5. Given 2's team
// holds an ARCHIVED SHOE-42 and an active SHOE-43; given 3's team a product with a picture (the positive control).
// Each role then creates its product on /products/new, signed in as itself, as a person does.
//
// How each then is read:
// - `product created with code ABC-SHOE-42 …` — the form's fixed prefix reads `<TEAM>-`, the ProductCreate request
//   carries only the part typed (SHOE-42), its answer's code and the list row `product-row-<TEAM>-SHOE-42` read
//   `<TEAM>-SHOE-42`.
// - `shown in the product list, the first photo as its main photo` — two DIFFERENT pictures uploaded in order (red, then
//   blue): the row's <img> draws, its src is the FIRST upload's thumbnail (ConfirmUpload #1) and not the second's,
//   ProductDetail (as the role) lists the two in upload order, and the pixel at the row picture's centre is RED (the
//   form's gallery, read the same way before Create, is red then blue — the reader tells the two apart).
// - `can be chosen for a restock or a bundle` — the restock form's product picker and the bundle form's, each ticks
//   the new product and draws it as line 0.
// - `can be chosen for an order, shown with stock 0` — the order form's picker (warehouse picked), My Product tab: the
//   new product is an option reading Ready 0; ticked, it is the form's line.
// - `can be chosen when mapping a borrowed product for returns` — on the same form the borrowed product (Other tab) is
//   added; its Return Mapping row's picker offers the new product by its code; chosen and confirmed, the row is locked
//   onto it and ProductReturnMapCreate answers with the new product's id.
// - `cannot create, says the code is taken` — SHOE-42 (held by the ARCHIVED product) and SHOE-43 (an active one) are
//   each typed and saved: the server answers 409, `product-edit-sku-taken` says it under the field, Create turns
//   disabled and the form stays; the same ProductCreate under the role's token answers 409 `already_exists`; the
//   team's products are still exactly the two seeded.
// - `shown in the product list without a main photo` — the row draws no picture (no visible <img>, none with a src;
//   the package icon instead), beside the control row whose picture draws.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-newprod-pass-1";

// The givens' cases, verbatim from catalogue.md — the marking script finds the tests by them.
const C1 = "team code ABC · code SHOE-42 · name · category · 2 images";
const C2 = "team code ABC · code SHOE-42 · ABC-SHOE-42 already used by another product, archived ones included";
const C3 = "no image";

type Role = { given: string; role: string; key: string; n: number };
const ROLES: readonly Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own", n: 1 },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "adm", n: 2 },
];

// The part the role types — the given's SHOE-42.
const PART = "SHOE-42";
const CATEGORY = `E2E NewProd Cat ${SUFFIX}`;
// A team code per (given, role): "NC" + given + 1|2 + SUFFIX = 10 characters (the cap). No other spec's codes start NC.
const teamCode = (given: number, r: Role) => `NC${given}${r.n}${SUFFIX}`;
// A username is lowercase letters and digits only.
const user = (given: number, r: Role) => `e2enc${given}${r.n}${SUFFIX}`;
const WH_CODE = `NCW${SUFFIX}`;
const CROSS_CODE = `NCX${SUFFIX}`;

// Two real 1×1 PNGs of different colours — red first, blue second — so "the first" is something a pixel can tell.
const RED_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4IyICAALUAQVZcNPCAAAAAElFTkSuQmCC";
const BLUE_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQEbkDAAFEAQUI0UFLAAAAAElFTkSuQmCC";
// Given 3's control picture — drawn by the browser from the URL itself, no upload needed.
const GREEN_SVG = `data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><rect width='16' height='16' fill='#059669'/></svg>",
)}`;

const PRODUCT_CREATE = "/warehouse.product.v1.ProductService/ProductCreate";
const CONFIRM_UPLOAD = "/warehouse.document.v1.DocumentService/ConfirmUpload";
const MAP_CREATE = "/warehouse.selling.v1.TeamReturnConfigurationService/ProductReturnMapCreate";

type Made = { id: string; code: string; name: string };
const ground = {
  category: "",
  warehouse: "",
  cross: "",
  // per `${given}-${role.key}`
  teams: {} as Record<string, string>,
  // given 1 — the borrowed product per role
  borrowed: {} as Record<string, Made>,
  // given 2 — the archived SHOE-42 and the active SHOE-43 per role
  archived: {} as Record<string, Made>,
  active: {} as Record<string, Made>,
  // given 3 — the control product with a picture per role
  pictured: {} as Record<string, Made>,
};
const at = (given: number, r: Role) => `${given}-${r.key}`;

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

  for (const given of [1, 2, 3]) {
    for (const r of ROLES) {
      const id = await team(`E2E NewProd ${given} ${r.key} ${SUFFIX}`, teamCode(given, r), "TEAM_TYPE_SELLING");
      ground.teams[at(given, r)] = id;
      await asRoot("user.v1.UserService/CreateUser", {
        teamId: id,
        username: user(given, r),
        password: PASSWORD,
        name: `NewProd ${r.given} g${given} ${SUFFIX}`,
        role: r.role,
      });
    }
  }

  // GIVEN 1 — the warehouse an order is taken from, and the cross team that lends a product per role.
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
  for (const r of ROLES) {
    const p = await product(ground.cross, `PINJAM-${r.n}`, `E2E NewProd Borrowed ${r.key} ${SUFFIX}`, { crossMarkupBps: 1000 });
    ground.borrowed[r.key] = p;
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
  }

  // GIVEN 2 — the code is held: SHOE-42 by an ARCHIVED product, SHOE-43 by an active one, in the role's own team.
  for (const r of ROLES) {
    const teamId = ground.teams[at(2, r)]!;
    const old = await product(teamId, PART, `E2E NewProd Old ${r.key} ${SUFFIX}`);
    await asRoot("product.v1.ProductService/ProductArchive", { teamId, productId: old.id });
    ground.archived[r.key] = old;
    ground.active[r.key] = await product(teamId, "SHOE-43", `E2E NewProd Live ${r.key} ${SUFFIX}`);
  }

  // GIVEN 3 — the control row: a product of the same team WITH a picture.
  for (const r of ROLES) {
    ground.pictured[r.key] = await product(ground.teams[at(3, r)]!, "SHOE-41", `E2E NewProd Pictured ${r.key} ${SUFFIX}`, {
      images: [{ url: GREEN_SVG, thumbnailUrl: GREEN_SVG }],
    });
  }
});

// An RPC as `token` that does not throw — its status and JSON body (a refusal is the answer under test).
async function send(token: string, method: string, body: unknown) {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

// The team's product ids in one half of the catalogue, read as `token`.
async function productIds(token: string, teamId: string, status: "PRODUCT_STATUS_ACTIVE" | "PRODUCT_STATUS_ARCHIVED") {
  const res = await call<{ ids?: string[] }>(token, "product.v1.ProductService/ProductList", {
    teamId,
    filter: { status },
    dataRequest: ["PRODUCT_LIST_DATA_TYPE_GENERAL"],
    page: { page: 1, limit: 50 },
  });
  return (res.ids ?? []).map(String).sort();
}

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

// ── given 1 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to sell a new product (${C1})`, () => {
  for (const r of ROLES) {
    test(`${r.given} create product (${C1})`, async ({ page }) => {
      const teamId = ground.teams[at(1, r)]!;
      const code = teamCode(1, r);
      const full = `${code}-${PART}`;
      const name = `E2E NewProd Shoe ${r.key} ${SUFFIX}`;
      const borrowed = ground.borrowed[r.key]!;
      await signInAs(page, user(1, r), PASSWORD, teamId);
      const token = await login(user(1, r), PASSWORD);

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
  }
});

// ── given 2 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to sell a new product (${C2})`, () => {
  for (const r of ROLES) {
    test(`${r.given} create product (${C2})`, async ({ page }) => {
      const teamId = ground.teams[at(2, r)]!;
      const code = teamCode(2, r);
      const archived = ground.archived[r.key]!;
      const active = ground.active[r.key]!;
      await signInAs(page, user(2, r), PASSWORD, teamId);
      const token = await login(user(2, r), PASSWORD);
      // The given: the code is held by an ARCHIVED product (SHOE-42), and SHOE-43 by an active one.
      expect(archived.code).toBe(`${code}-${PART}`);
      expect(await productIds(token, teamId, "PRODUCT_STATUS_ARCHIVED")).toEqual([archived.id]);
      expect(await productIds(token, teamId, "PRODUCT_STATUS_ACTIVE")).toEqual([active.id]);

      const creates: string[] = [];
      page.on("request", (req) => {
        if (req.url().endsWith(PRODUCT_CREATE)) creates.push(req.url());
      });

      // WHEN — create product on the form with SHOE-42.
      await openForm(page, code, `E2E NewProd Again ${r.key} ${SUFFIX}`);
      const refused = await save(page);

      await test.step("then: cannot create, says the code is taken", async () => {
        // Held by the ARCHIVED product: refused, and said under the code.
        expect.soft(refused.status).toBe(409);
        expect.soft(refused.request.productCodePart).toBe(PART);
        await expect.soft(page.getByTestId("product-edit-sku-taken")).toContainText("already taken");
        await expect.soft(page.getByTestId("product-edit-save")).toBeDisabled();
        await expect.soft(page).toHaveURL(/\/products\/new$/);

        // Held by an ACTIVE product: the same.
        await page.getByTestId("product-edit-sku").fill("SHOE-43");
        await expect.soft(page.getByTestId("product-edit-sku-taken")).toHaveCount(0);
        const again = await save(page);
        expect.soft(again.status).toBe(409);
        await expect.soft(page.getByTestId("product-edit-sku-taken")).toContainText("already taken");
        await expect.soft(page.getByTestId("product-edit-save")).toBeDisabled();
        await expect.soft(page).toHaveURL(/\/products\/new$/);
        expect.soft(creates).toHaveLength(2);

        // The server refuses the archived code to the role's own token too, whatever the form does.
        const direct = await send(token, "product.v1.ProductService/ProductCreate", {
          teamId,
          productCodePart: PART,
          name: `E2E NewProd Direct ${r.key} ${SUFFIX}`,
          categoryId: ground.category,
        });
        expect.soft(direct.status).toBe(409);
        expect.soft(direct.json.code).toBe("already_exists");

        // Nothing was created: the team still holds exactly the two products of the given.
        expect.soft(await productIds(token, teamId, "PRODUCT_STATUS_ARCHIVED")).toEqual([archived.id]);
        expect.soft(await productIds(token, teamId, "PRODUCT_STATUS_ACTIVE")).toEqual([active.id]);
      });
    });
  }
});

// ── given 3 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to sell a new product (${C3})`, () => {
  for (const r of ROLES) {
    test(`${r.given} create product (${C3})`, async ({ page }) => {
      const teamId = ground.teams[at(3, r)]!;
      const code = teamCode(3, r);
      const full = `${code}-${PART}`;
      const name = `E2E NewProd Plain ${r.key} ${SUFFIX}`;
      const pictured = ground.pictured[r.key]!;
      await signInAs(page, user(3, r), PASSWORD, teamId);

      // WHEN — create product on the form with no picture.
      await openForm(page, code, name);
      await expect(page.getByTestId("product-image-0")).toHaveCount(0);
      const created = await save(page);
      expect(created.status).toBe(200);
      expect((created.request.images as unknown[] | undefined) ?? []).toHaveLength(0);
      await expect(page).toHaveURL(/\/products(\?.*)?$/);

      await test.step("then: shown in the product list without a main photo", async () => {
        const row = page.getByTestId(`product-row-${full}`);
        await expect(row).toBeVisible();
        await expect.soft(row).toContainText(name);
        // The control row's picture draws — so a missing one below is the product's, not the screen's.
        const control = page.getByTestId(`product-row-${pictured.code}`).locator("img");
        await expect(control).toBeVisible();
        await expect
          .poll(() => control.evaluate((el) => ((el as HTMLImageElement).complete ? (el as HTMLImageElement).naturalWidth : 0)))
          .toBeGreaterThan(0);
        // No picture on the new row: no image with a source, none shown — the package icon in its place.
        await expect.soft(row.locator("img[src]")).toHaveCount(0);
        await expect.soft(row.locator("img").filter({ visible: true })).toHaveCount(0);
        await expect.soft(row.locator('[data-scope="avatar"][data-part="fallback"] svg')).toBeVisible();
        expect.soft(created.body.product.defaultImageUrl ?? "").toBe("");
        expect.soft(created.body.product.defaultImageThumbnailUrl ?? "").toBe("");
      });
    });
  }
});
