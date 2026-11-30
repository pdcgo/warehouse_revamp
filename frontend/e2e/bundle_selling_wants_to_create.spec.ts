import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { API_URL } from "./env";
import { asRoot, login, signInAs } from "./metric_ground";
import { pickTeam } from "./pickers";

// selling:all wants to sell products as a package — docs/acceptances/product/bundle.md, *create bundle*, givens 1–4.
// An acceptance has no test file of its own (docs/acceptances/guide.md): the WHEN is create bundle, so these checks sit
// in a file of the WHEN's own beside the older root-only regression bundles.spec.ts (its own ground). One
// test.describe per given, its case in parentheses VERBATIM, a test per role the given names (selling:owner,
// selling:admin, selling:cs — `selling:all`; any selling role creates one, the CS included —
// the-creator-or-an-admin-edits-a-bundle), one `test.step("then: …")` per then.
//
// Ground (root, from the test runner, once): a selling team V holding a person of every selling role, its own
// products A and B; another selling team X with an open product (given 2), and for given 3 an open control and a
// product locked by X (`crossLocked`); a warehouse W with its fee set, for the order form. Given 4 needs an exact
// count of "Paket Hemat" rows, so each role gets a team of its own there (V4·role, its own person and product P), where
// root already made one Paket Hemat (2 × P).
//
// The WHEN, every given: the role's own Bundles → New Bundle form, the products ticked in the form's product picker
// (My Product for the team's own, Other Product for X's), Save — the bundle's id from the BundleCreate answer.
// How each then is read:
// - *shown on Bundles with its 2 products* — the role's /products/bundles: the row `bundle-row-<id>` named Paket Hemat,
//   its lines cell reading `1 × A · 2 × B`, and the BundleCreate request carrying exactly A × 1, B × 2.
// - *can be chosen when making an order* — /orders/new, warehouse W, What is sold → Bundles, Add Bundle: the picker
//   lists it (its row reads 1 × A, 2 × B), ticked and confirmed it lands on the form as `bundle-<id>-1`, its slots
//   filled A 1 / 1 and B 2 / 2.
// - *it can be added* (X's open product) — the Other Product tab lists it, its line is not marked unavailable, the save
//   answers 200 with it, and the Bundles row reads `1 × <its name>`.
// - *it cannot be added* (X's locked product) — the Other Product tab, searched to the given's token, lists X's open
//   control and not the locked one (the ProductDiscover answer leaves it out too); and a BundleCreate sent anyway under
//   the role's own token is refused (400 invalid_argument, *… is locked by its owner and cannot be added*).
// - *a second Paket Hemat shown on Bundles* — the role's Bundles lists exactly two rows named Paket Hemat: root's
//   (2 × P) and the role's new one (1 × P), told apart by what is in them (bundle-names-may-repeat).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-bnc-pass-1";

// The givens' cases, verbatim from bundle.md — the marking script finds the tests by them.
const C1 = 'name "Paket Hemat" · product A × 1 · product B × 2';
const C2 = "another team's product, open to other teams";
const C3 = "another team's product, locked by its owner";
const C4 = 'name "Paket Hemat" already used by another bundle';
const GIVEN = "selling:all wants to sell products as a package";
const WHEN = "create bundle";
const PAKET = "Paket Hemat";

type Role = { given: string; role: string; key: string };
const ROLES: readonly Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "O" },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "A" },
  { given: "selling:cs", role: "ROLE_SELLING_CS", key: "C" },
];

// Team codes "BNC" + V|X|W, and "BN4" + the role's key, + the 6-digit SUFFIX (10) — no other spec's codes start "BN".
const V_CODE = `BNCV${SUFFIX}`;
const X_CODE = `BNCX${SUFFIX}`;
const WH_CODE = `BNCW${SUFFIX}`;
const v4Code = (r: Role) => `BN4${r.key}${SUFFIX}`;
const user = (r: Role) => `e2ebndcr${r.key.toLowerCase()}${SUFFIX}`;
const user4 = (r: Role) => `e2ebndc4${r.key.toLowerCase()}${SUFFIX}`;
const CATEGORY = `E2E BundleCreate Cat ${SUFFIX}`;
// Each given's search token — in every one of its products' names and codes, in no other spec's.
const T1 = `BNA${SUFFIX}`;
const T2 = `BNB${SUFFIX}`;
const T3 = `BNK${SUFFIX}`;
const T4 = `BNP${SUFFIX}`;

type Made = { id: string; name: string };

const ground = {
  v: "",
  x: "",
  v4: {} as Record<string, string>,
  seeded4: {} as Record<string, string>,
  products: {} as Record<string, Made>,
};

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);
  const person = (teamId: string, username: string, r: Role, label: string) =>
    asRoot("user.v1.UserService/CreateUser", { teamId, username, password: PASSWORD, name: `BundleCreate ${label} ${SUFFIX}`, role: r.role });

  const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);
  const product = async (key: string, teamId: string, part: string, name: string, locked: boolean) => {
    const created = await asRoot("product.v1.ProductService/ProductCreate", {
      teamId,
      productCodePart: part,
      name,
      categoryId: category,
      crossLocked: locked,
    });
    ground.products[key] = { id: String(created.product.id), name };
  };

  ground.v = await team(`E2E BundleCreate Seller ${SUFFIX}`, V_CODE, "TEAM_TYPE_SELLING");
  ground.x = await team(`E2E BundleCreate Other ${SUFFIX}`, X_CODE, "TEAM_TYPE_SELLING");
  const warehouse = await team(`E2E BundleCreate Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  // A warehouse with no rate takes no orders (a-warehouse-with-no-rate-takes-no-orders) — the form is only filled here,
  // never sent, but the band then reads as a usable warehouse.
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: warehouse, feePercent: 10, minFee: 0 });

  for (const r of ROLES) await person(ground.v, user(r), r, r.given);

  // V's own products A and B (given 1); X's open product (given 2); X's open control and its locked product (given 3).
  await product("A", ground.v, `${T1}A`, `E2E BundleCreate ${T1} Produk A`, false);
  await product("B", ground.v, `${T1}B`, `E2E BundleCreate ${T1} Produk B`, false);
  await product("2-open", ground.x, `${T2}L`, `E2E BundleCreate ${T2} Lintas`, false);
  await product("3-open", ground.x, `${T3}B`, `E2E BundleCreate ${T3} Buka`, false);
  await product("3-locked", ground.x, `${T3}K`, `E2E BundleCreate ${T3} Kunci`, true);

  // Given 4 — a team per role, its person and product P, and root's Paket Hemat (2 × P) already in it.
  for (const r of ROLES) {
    const teamId = await team(`E2E BundleCreate Seller4 ${r.key} ${SUFFIX}`, v4Code(r), "TEAM_TYPE_SELLING");
    ground.v4[r.key] = teamId;
    await person(teamId, user4(r), r, `4 ${r.given}`);
    await product(`4-${r.key}`, teamId, `${T4}${r.key}`, `E2E BundleCreate ${T4} Produk P ${r.key}`, false);
    const seeded = await asRoot("product.v1.BundleService/BundleCreate", {
      teamId,
      name: PAKET,
      lines: [{ productId: ground.products[`4-${r.key}`]!.id, quantity: 2 }],
    });
    ground.seeded4[r.key] = String(seeded.bundle.id);
  }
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

// WHEN, its first half — the role's Bundles → New Bundle, the name typed.
async function openForm(page: Page, name: string) {
  await page.goto("/products/bundles");
  await expect(page.getByTestId("bundles-page")).toBeVisible();
  await page.getByTestId("open-create-bundle").click();
  await expect(page).toHaveURL(/\/products\/bundles\/new$/);
  await expect(page.getByTestId("bundle-create-page")).toBeVisible();
  await page.getByTestId("bundle-name").fill(name);
}

// The form's product picker on a tab, searched to a token — waits for the answer that searched it.
async function openPicker(page: Page, tab: "own" | "other", token: string) {
  await page.getByTestId("bundle-pick-products").click();
  await expect(page.getByTestId("product-picker-dialog")).toBeVisible();
  if (tab === "other") await page.getByTestId("product-picker-tab-other").click();
  const read = tab === "other" ? "ProductService/ProductDiscover" : "ProductService/ProductList";
  const answered = page.waitForResponse((q) => q.url().includes(read) && (q.request().postData() ?? "").includes(token));
  await page.getByTestId("product-picker-search").fill(token);

  return answered;
}

async function tick(page: Page, ids: string[]) {
  for (const id of ids) {
    const option = page.getByTestId(`product-picker-option-${id}`);
    await expect(option).toBeVisible();
    // The CONTROL, as orders.spec.ts explains: Chakra's hidden input listens there, not on the row's centre.
    await option.locator('[data-part="control"]').click();
  }
  await page.getByTestId("product-picker-confirm").click();
}

// WHEN, its last half — Save: the BundleCreate answer, the lines it sent, and the bundle's own page.
async function save(page: Page): Promise<{ id: string; lines: string[] }> {
  const answered = page.waitForResponse((q) => q.url().includes("BundleService/BundleCreate"));
  await page.getByTestId("bundle-save").click();
  const res = await answered;
  expect(res.status(), "BundleCreate").toBe(200);
  const id = String((await res.json()).bundle.id);
  const sent = res.request().postDataJSON() as { lines: { productId: string; quantity: number }[] };
  await expect(page).toHaveURL(new RegExp(`/products/bundles/${id}$`));

  return { id, lines: sent.lines.map((l) => `${l.productId}×${l.quantity}`) };
}

// A Bundles row's name — the first cell's bold line.
const rowName = (page: Page, id: string) => page.getByTestId(`bundle-row-${id}`).locator("td").first().locator("p").first();

test.describe(`${GIVEN} (${C1})`, () => {
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C1})`, async ({ page }) => {
      const a = product("A");
      const b = product("B");

      await signInAs(page, user(r), PASSWORD, ground.v);
      await openForm(page, PAKET);
      await openPicker(page, "own", T1);
      await tick(page, [a.id, b.id]);
      await expect(page.getByTestId("bundle-line-0")).toContainText(a.name);
      await expect(page.getByTestId("bundle-line-1")).toContainText(b.name);
      // B × 2 — one more on its line.
      await page.getByTestId("bundle-line-1-quantity-plus").click();
      await expect(page.getByTestId("bundle-line-1-quantity")).toHaveValue("2");
      const made = await save(page);
      await expect(page.getByTestId("bundle-detail-title")).toHaveText(PAKET);

      await test.step("then: the bundle shown on Bundles with its 2 products: A × 1, B × 2", async () => {
        expect(made.lines, "the lines saved").toEqual([`${a.id}×1`, `${b.id}×2`]);
        await page.goto("/products/bundles");
        await expect(page.getByTestId(`bundle-row-${made.id}`)).toBeVisible();
        await expect(rowName(page, made.id)).toHaveText(PAKET);
        await expect(page.getByTestId(`bundle-row-${made.id}-lines`)).toHaveText(`1 × ${a.name} · 2 × ${b.name}`);
      });

      await test.step("then: can be chosen when making an order", async () => {
        await page.goto("/orders/new");
        await expect(page.getByTestId("order-create-page")).toBeVisible();
        await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);
        await page.getByTestId("order-contents-bundles").click();
        await expect(page.getByTestId("bundle-add")).toBeEnabled();
        await page.getByTestId("bundle-add").click();
        await expect(page.getByTestId("bundle-picker-dialog")).toBeVisible();
        await page.getByTestId("bundle-picker-search").fill(PAKET);

        const pick = page.getByTestId(`bundle-pick-${made.id}`);
        await expect(pick).toBeVisible();
        await expect(pick).toContainText(`1 × ${a.name}, 2 × ${b.name}`);
        await pick.locator('[data-part="control"]').click();
        await page.getByTestId("bundle-picker-confirm").click();

        const key = `${made.id}-1`;
        await expect(page.getByTestId(`bundle-${key}`)).toContainText(PAKET);
        await expect(page.getByTestId(`slot-${key}-${a.id}`)).toContainText(a.name);
        await expect(page.getByTestId(`slot-fill-${key}-${a.id}`)).toHaveText("1 / 1");
        await expect(page.getByTestId(`slot-${key}-${b.id}`)).toContainText(b.name);
        await expect(page.getByTestId(`slot-fill-${key}-${b.id}`)).toHaveText("2 / 2");
      });
    });
  }
});

test.describe(`${GIVEN} (${C2})`, () => {
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C2})`, async ({ page }) => {
      const open = product("2-open");
      const name = `Paket Lintas ${r.key} ${SUFFIX}`;

      await signInAs(page, user(r), PASSWORD, ground.v);
      await openForm(page, name);
      await openPicker(page, "other", T2);
      await tick(page, [open.id]);

      await test.step("then: it can be added to the bundle", async () => {
        await expect(page.getByTestId("bundle-line-0")).toContainText(open.name);
        await expect(page.getByTestId("bundle-line-0-unavailable")).toHaveCount(0);
        const made = await save(page);
        expect(made.lines, "the line saved").toEqual([`${open.id}×1`]);
        await page.goto("/products/bundles");
        await expect(rowName(page, made.id)).toHaveText(name);
        await expect(page.getByTestId(`bundle-row-${made.id}-lines`)).toHaveText(`1 × ${open.name}`);
        await expect(page.getByTestId(`bundle-row-${made.id}-lines-unavailable`)).toHaveCount(0);
      });
    });
  }
});

test.describe(`${GIVEN} (${C3})`, () => {
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C3})`, async ({ page }) => {
      const control = product("3-open");
      const locked = product("3-locked");
      const name = `Paket Kunci ${r.key} ${SUFFIX}`;

      await signInAs(page, user(r), PASSWORD, ground.v);
      await openForm(page, name);
      const answer = await openPicker(page, "other", T3);

      await test.step("then: it cannot be added to the bundle", async () => {
        // On the picker: X's open product, searched by the same token, is listed — the locked one is not.
        await expect(page.getByTestId(`product-picker-option-${control.id}`)).toBeVisible();
        await expect(page.getByTestId(`product-picker-option-${locked.id}`)).toHaveCount(0);
        const ids = (((await answer.json()) as { ids?: string[] }).ids ?? []).map(String);
        expect(ids, "ProductDiscover lists the open control").toContain(control.id);
        expect(ids, "ProductDiscover leaves the locked product out").not.toContain(locked.id);

        // On the server: the same line sent anyway, as the role, is refused — and nothing is made.
        const token = await login(user(r), PASSWORD);
        const refused = await send(token, "product.v1.BundleService/BundleCreate", {
          teamId: ground.v,
          name,
          lines: [{ productId: locked.id, quantity: 1 }],
        });
        expect(refused.status, "BundleCreate with the locked product").toBe(400);
        expect(refused.json.code).toBe("invalid_argument");
        expect(String(refused.json.message)).toContain("is locked by its owner and cannot be added");

        await page.getByTestId("product-picker-cancel").click();
        await page.goto("/products/bundles");
        await expect(page.getByTestId("bundles-page")).toBeVisible();
        // The list has landed (rows, or the empty line on a fresh ground) before the absence is read.
        await expect(page.getByTestId(/^bundle-row-\d+$/).or(page.getByTestId("bundles-empty")).first()).toBeVisible();
        await expect(page.getByTestId(/^bundle-row-\d+$/).filter({ hasText: name })).toHaveCount(0);
      });
    });
  }
});

test.describe(`${GIVEN} (${C4})`, () => {
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C4})`, async ({ page }) => {
      const p = product(`4-${r.key}`);
      const seeded = ground.seeded4[r.key]!;

      await signInAs(page, user4(r), PASSWORD, ground.v4[r.key]!);
      // The given: Paket Hemat already on this team's Bundles.
      await page.goto("/products/bundles");
      await expect(rowName(page, seeded)).toHaveText(PAKET);

      await openForm(page, PAKET);
      await openPicker(page, "own", T4);
      await tick(page, [p.id]);
      const made = await save(page);

      await test.step("then: a second Paket Hemat shown on Bundles", async () => {
        expect(made.id).not.toBe(seeded);
        await page.goto("/products/bundles");
        await expect(rowName(page, made.id)).toHaveText(PAKET);
        await expect(rowName(page, seeded)).toHaveText(PAKET);
        const named = page.getByTestId(/^bundle-row-\d+$/).filter({ has: page.locator("td p", { hasText: new RegExp(`^${PAKET}$`) }) });
        await expect(named).toHaveCount(2);
        // Told apart by what is in them.
        await expect(page.getByTestId(`bundle-row-${seeded}-lines`)).toHaveText(`2 × ${p.name}`);
        await expect(page.getByTestId(`bundle-row-${made.id}-lines`)).toHaveText(`1 × ${p.name}`);
      });
    });
  }
});
