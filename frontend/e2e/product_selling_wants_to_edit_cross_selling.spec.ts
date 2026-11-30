import { expect, test } from "@playwright/test";
import type { Browser, Page, Response } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { API_URL } from "./env";
import { asRoot, call, login, signInAs, today } from "./metric_ground";
import { listLanded, pickTeam } from "./pickers";
import { tick } from "./restock_helpers";

// selling owner · admin wants to fix a product's details — docs/acceptances/product/catalogue.md, *edit product*,
// givens 12–15: the cross markup and the LOCK, changed by edit (givens 7–11 — name, photo, category, code — are
// product_selling_wants_to_edit.spec.ts). An acceptance has no test file of its own (docs/acceptances/guide.md): one
// test.describe per given, its case in parentheses VERBATIM, a test per role the given names (selling:owner,
// selling:admin), one `test.step("then: …")` per then. The create-time lock is
// product_selling_wants_to_create_with_a_lock.spec.ts, whose ground this one copies.
//
// The rules behind the thens (docs/business/product/context_decision.md, docs/technical/frontend/products_decision.md):
//   one-lock-three-ways                         the lock is ONE setting — Open, Minimum stock N, Always locked — on the
//                                               product form beside the cross markup
//   a-lock-stops-new-orders-only                the lock is read at the take, when an order is placed; an order placed
//                                               before goes on — picked, shipped and finished as usual
//   the-reserve-stops-other-teams-at-low-stock  stock in EVERY warehouse under the minimum → another team is refused;
//                                               the owner's own orders never stop
//   discover-shows-the-cross-price              a Discover card says what a borrower pays: the cost + the markup;
//                                               the-discover-detail-shows-no-markup — "15%" is read as the cross price
//                                               carrying it (Rp 10.000 → Rp 11.500) and ProductDiscover's 1500 bps
//   an order line is FROZEN at placement        unit_cost and unit_cost_with_markup are the order's own figures
//
// Ground (root, from the test runner, once): a selling team PER ROLE (its owner or admin is the role's person, on the
// team's shop), an OTHER selling team with an owner of its own — the "other teams" of the thens — its shop, its return
// warehouse and an own product its borrowed lines map onto for returns, and two warehouses with a 10% fee, a rack each.
// Per (given, role) a product of the role's team, made by root with the given's markup / lock, restocked at Rp 10.000 a
// unit and accepted by root, and mapped by the other team for returns. "Orders already made by other teams" (12, 13) =
// the other team's owner orders 1 of it with its own token before the edit. Each role then edits the product on
// /products/<id>/edit, opened from its own list (searched by the code), as a person does.
//
// How each then is read:
//   (cross markup changed from 12.5% to 15%) — `other teams see 15%`: the other team's Discover (narrowed to the role's
//     team) prices the card Rp 11.500 (was 11.250 before the edit), its ProductDiscover row carries crossMarkupBps 1500,
//     no cost drawn. `orders already made keep 12.5%`: the order placed before reads unit cost 10.000 and 11.250 with
//     the markup — OrderDetail as the other team, and its order page's line Rp 11.250 — while an order placed now is
//     frozen at 11.500 (the edit did land at the take).
//   (lock: open → always locked) — `marked Locked`: the Discover badge reads Locked (data-mode always), absent before
//     the edit. `cannot choose it`: the other team's order form, Other tab — the server's answer to its code holds no
//     row, the list is empty; the order sent anyway with the other team's token is refused (failed_precondition
//     NOT_ALLOWED) and no order holds its Order ID. `their orders already made go on`: the order placed before is
//     walked by warehouse 1 to Processed → Picked → Handed over (each move lands), OrderDetail says SHIPPING and the
//     other team's order page shows it Handed over.
//   (lock: always locked → open) — `the Locked mark gone`: Discover's badge read Locked before the edit and is gone
//     after (the card still shown). `can choose it again`: the other team's order form ticks it on the Other tab and
//     places the order (OrderCreate 200, the order page, the line naming it).
//   (lock: minimum stock 5 → 10 · total stock in all warehouses 8) — 5 in warehouse 1 + 3 in warehouse 2, open at 5
//     before the edit (list "Min 5 pcs" with no Locked, Discover "Min 5 pcs"). `marked Locked`: the role's own list and
//     product page badge it Locked, the other team's Discover reads Locked · Min 10 pcs (data-now). `other teams cannot
//     order it`: their form marks the line short and holds Create; sent anyway → refused NOT_ALLOWED, no order. `the
//     team's own orders still go through`: the role on its own order form (its shop, warehouse 1, My Product) places 1
//     — OrderCreate 200, the order page.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-nl-editlock-pass-1";

// The givens' cases, verbatim from catalogue.md — the marking script finds the tests by them.
const C12 = "cross markup changed from 12.5% to 15% · orders already made by other teams";
const C13 = "lock: open → always locked · orders already made by other teams";
const C14 = "lock: always locked → open";
const C15 = "lock: minimum stock 5 → 10 · total stock in all warehouses 8";

type Role = { given: string; role: string; key: string; tag: string };
const ROLES: readonly Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own", tag: "1" },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "adm", tag: "2" },
];

// Team codes: "NL" + a letter (+ a digit) + the 6-digit SUFFIX (≤ 10) — no other spec's codes start "NL".
const teamCode = (r: Role) => `NLT${r.tag}${SUFFIX}`;
const W1_CODE = `NLW1${SUFFIX}`;
const W2_CODE = `NLW2${SUFFIX}`;
const OTHER_CODE = `NLX${SUFFIX}`;
const CATEGORY = `E2E EditLock Cat ${SUFFIX}`;
const OTHER_USER = `e2enloth${SUFFIX}`;
const user = (r: Role) => `e2enl${r.key}${SUFFIX}`;

const UNIT_COST = 10_000;

type Seeded = { id: string; code: string; name: string };
const ground = {
  teams: {} as Record<string, string>,
  accounts: {} as Record<string, string>,
  shops: {} as Record<string, string>,
  other: "",
  otherShop: "",
  mapTo: "",
  w1: "",
  w2: "",
  rack1: "",
  rack2: "",
  // per `${given}-${role.key}`
  products: {} as Record<string, Seeded>,
  // per `${given}-${role.key}` — the other team's order placed BEFORE the edit (12, 13)
  orders: {} as Record<string, string>,
};
const at = (given: number, r: Role) => `${given}-${r.key}`;

const PRODUCT_UPDATE = "/warehouse.product.v1.ProductService/ProductUpdate";
const ORDER_CREATE = "/warehouse.selling.v1.OrderService/OrderCreate";

test.describe.configure({ timeout: 180_000 });
// The order form's date is the browser's day; the PC's runner browser is UTC.
test.use({ timezoneId: "Asia/Jakarta" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);
  const shopOf = async (teamId: string, name: string, code: string, userId: string) => {
    const shop = String(
      (await asRoot("selling.v1.ShopService/ShopCreate", { teamId, name, shopCode: code, marketplace: "MARKETPLACE_SHOPEE" })).shop.id,
    );
    await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId, shopId: shop, userId });
    return shop;
  };

  ground.w1 = await team(`E2E EditLock Gudang 1 ${SUFFIX}`, W1_CODE, "TEAM_TYPE_WAREHOUSE");
  ground.w2 = await team(`E2E EditLock Gudang 2 ${SUFFIX}`, W2_CODE, "TEAM_TYPE_WAREHOUSE");
  const rack = async (warehouse: string, code: string) =>
    String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: warehouse, code, name: "E2E EditLock shelf" })).rack.id);
  ground.rack1 = await rack(ground.w1, `nl1-${SUFFIX}`);
  ground.rack2 = await rack(ground.w2, `nl2-${SUFFIX}`);
  // A warehouse with no rate takes no orders (a-warehouse-with-no-rate-takes-no-orders).
  for (const w of [ground.w1, ground.w2]) await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: w, feePercent: 10, minFee: 0 });
  const categoryId = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  // THE OTHER TEAM — its owner, its shop, its return warehouse, and its own product a borrowed line maps onto.
  ground.other = await team(`E2E EditLock Other ${SUFFIX}`, OTHER_CODE, "TEAM_TYPE_SELLING");
  const otherUser = String(
    (
      await asRoot("user.v1.UserService/CreateUser", {
        teamId: ground.other,
        username: OTHER_USER,
        password: PASSWORD,
        name: `EditLock other owner ${SUFFIX}`,
        role: "ROLE_SELLING_OWNER",
      })
    ).user.id,
  );
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId: ground.other, warehouseId: ground.w1 });
  ground.otherShop = await shopOf(ground.other, `E2E EditLock Shop ${SUFFIX}`, `NLP${SUFFIX}`, otherUser);
  ground.mapTo = String(
    (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId: ground.other,
        productCodePart: `MAP${SUFFIX}`,
        name: `E2E EditLock map ${SUFFIX}`,
        categoryId,
      })
    ).product.id,
  );
  const otherToken = await login(OTHER_USER, PASSWORD);

  for (const r of ROLES) {
    const teamId = await team(`E2E EditLock Seller ${r.key} ${SUFFIX}`, teamCode(r), "TEAM_TYPE_SELLING");
    ground.teams[r.key] = teamId;
    const roleUser = String(
      (
        await asRoot("user.v1.UserService/CreateUser", {
          teamId,
          username: user(r),
          password: PASSWORD,
          name: `EditLock ${r.given} ${SUFFIX}`,
          role: r.role,
        })
      ).user.id,
    );
    await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId, warehouseId: ground.w1 });
    // The role's own shop — given 15's own order.
    ground.shops[r.key] = await shopOf(teamId, `E2E EditLock Own Shop ${r.key} ${SUFFIX}`, `NLS${r.tag}${SUFFIX}`, roleUser);
    ground.accounts[r.key] = String(
      (
        await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E EditLock BCA ${r.key} ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-NL-${SUFFIX}-${r.tag}`,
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

    const product = async (given: number, extra: Record<string, unknown>): Promise<Seeded> => {
      const name = `E2E EditLock g${given} ${r.key} ${SUFFIX}`;
      const p = (
        await asRoot("product.v1.ProductService/ProductCreate", {
          teamId,
          productCodePart: `G${given}${SUFFIX}`,
          name,
          categoryId,
          ...extra,
        })
      ).product;
      const made = { id: String(p.id), code: String(p.productCode), name };
      ground.products[at(given, r)] = made;
      await asRoot("selling.v1.TeamReturnConfigurationService/ProductReturnMapCreate", {
        teamId: ground.other,
        sharedProductId: made.id,
        ownProductId: ground.mapTo,
      });
      return made;
    };

    // GIVEN 12 — 12.5%, 10 in warehouse 1, and the other team's order of 1 placed before the edit.
    const p12 = await product(12, { crossMarkupBps: 1250 });
    await restock(r, p12, ground.w1, ground.rack1, 10);
    ground.orders[at(12, r)] = await placeAsOther(otherToken, p12, `NL12${r.tag}-${SUFFIX}`);
    // GIVEN 13 — open, 10 in warehouse 1, and the other team's order of 1 placed before the edit.
    const p13 = await product(13, { crossMarkupBps: 1000 });
    await restock(r, p13, ground.w1, ground.rack1, 10);
    ground.orders[at(13, r)] = await placeAsOther(otherToken, p13, `NL13${r.tag}-${SUFFIX}`);
    // GIVEN 14 — always locked, 10 in warehouse 1 (so stock is not the reason).
    const p14 = await product(14, { crossMarkupBps: 1000, crossLocked: true });
    await restock(r, p14, ground.w1, ground.rack1, 10);
    // GIVEN 15 — a minimum of 5; 5 in warehouse 1 + 3 in warehouse 2 = 8 in all warehouses.
    const p15 = await product(15, { crossMarkupBps: 1000, reservedStock: 5 });
    await restock(r, p15, ground.w1, ground.rack1, 5);
    await restock(r, p15, ground.w2, ground.rack2, 3);
  }
});

/** `count` units of the role team's product restocked at Rp 10.000 each and accepted onto the warehouse's rack. */
async function restock(r: Role, p: Seeded, warehouse: string, rack: string, count: number) {
  const made = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.teams[r.key],
    warehouseId: warehouse,
    financeAccountId: ground.accounts[r.key],
    items: [{ productId: p.id, productCode: p.code, name: p.name, count, total: count * UNIT_COST }],
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: warehouse,
    requestId: made.request.id,
    lines: [{ itemId: made.request.items[0].id, receivedCount: count, placements: [{ placementId: rack, quantity: count }] }],
  });
}

/** An RPC under `token` that may be REFUSED: its status and JSON body, never a throw. */
async function send(token: string, method: string, body: unknown): Promise<{ status: number; json: Record<string, any> }> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: ["Bearer", token].join(" ") },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, any> };
}

/** The order the other team's form would send, sent with its owner's own token — the server's own answer. */
async function orderAnyway(token: string, p: Seeded, ref: string) {
  return send(token, "selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-nl-${SUFFIX}-${ref}`,
    shipmentChannelId: "1",
    teamId: ground.other,
    shopId: ground.otherShop,
    warehouseId: ground.w1,
    customerName: `E2E EditLock Direct ${ref}`,
    platformTotal: 50_000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    orderExternalRefId: ref,
    items: [{ productId: p.id, productCode: p.code, name: p.name, quantity: 1 }],
  });
}

/** The other team's order of 1, placed — its id. */
async function placeAsOther(token: string, p: Seeded, ref: string) {
  const placed = await orderAnyway(token, p, ref);
  expect(placed.status, JSON.stringify(placed.json)).toBe(200);
  return String(placed.json.order.id);
}

/** Whether any order of the other team carries the Order ID. */
async function orderHolds(token: string, ref: string): Promise<boolean> {
  const held = await send(token, "selling.v1.OrderService/OrderByExternalRefs", {
    teamId: ground.other,
    filter: { refs: [ref] },
    dataRequest: ["ORDER_BY_EXTERNAL_REFS_DATA_TYPE_ORDER_REF"],
  });
  expect(held.status, JSON.stringify(held.json)).toBe(200);
  return (held.json.items as Record<string, unknown> | undefined)?.[ref] !== undefined;
}

/** The first object anywhere in `o` that `hit` accepts. */
function findBy(o: unknown, hit: (o: Record<string, unknown>) => boolean): Record<string, unknown> | undefined {
  if (!o || typeof o !== "object") return undefined;
  const rec = o as Record<string, unknown>;
  if (!Array.isArray(o) && hit(rec)) return rec;
  for (const v of Object.values(rec)) {
    const f = findBy(v, hit);
    if (f) return f;
  }
  return undefined;
}
const productRow = (answer: unknown, id: string) => findBy(answer, (o) => String(o.id) === id && "productCode" in o);

// ── THE WHEN ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Edit product on its form, opened from the role's own list (searched by the code): `change` sets the cross card;
 * Save — the ProductUpdate request (200), back on the list. */
async function editOnForm(page: Page, p: Seeded, change: (cross: ReturnType<Page["getByTestId"]>) => Promise<void>) {
  await page.goto(`/products?q=${encodeURIComponent(p.code)}`);
  await expect(page.getByTestId(`product-row-${p.code}`)).toBeVisible();
  await page.getByTestId(`edit-${p.code}`).click();
  await expect(page.getByTestId("product-edit-page")).toBeVisible();
  await expect(page.getByTestId("product-edit-name")).toHaveValue(p.name);
  await change(page.getByTestId("product-edit-cross-card"));
  await expect(page.getByTestId("product-edit-save")).toBeEnabled();
  const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_UPDATE));
  await page.getByTestId("product-edit-save").click();
  const res = await answered;
  expect(res.status(), await res.text()).toBe(200);
  await expect(page).toHaveURL(/\/products(\?.*)?$/);
  return res.request().postDataJSON() as Record<string, unknown>;
}

async function pickLock(cross: ReturnType<Page["getByTestId"]>, mode: "open" | "min" | "always") {
  const pill = cross.getByTestId(`product-edit-lock-mode-${mode}`);
  await pill.click();
  await expect(pill).toHaveAttribute("data-state", "checked");
}

// ── THE SCREENS ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** The other team's owner, on a page of its own. */
async function asOther(browser: Browser) {
  const page = await browser.newPage();
  await signInAs(page, OTHER_USER, PASSWORD, ground.other);
  return page;
}

/** Discover, narrowed to the role's team's catalogue (`?team=`); the ProductDiscover answer. */
async function discover(page: Page, r: Role): Promise<Record<string, unknown>> {
  const answer = page.waitForResponse((res) => res.url().includes("ProductService/ProductDiscover"));
  await page.goto(`/products/discover?team=${ground.teams[r.key]}`);
  await expect(page.getByTestId("discover-page")).toBeVisible();
  const res = await answer;
  expect(res.status()).toBe(200);
  return (await res.json()) as Record<string, unknown>;
}

// The marketplace's order date — today's cell, in the browser's own clock (orders.spec.ts's pickOrderDate).
async function pickOrderDate(page: Page) {
  await page.getByTestId("order-create-order-date").click();
  const day = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  await page.getByTestId("order-create-order-date-content").locator(`[data-part="table-cell-trigger"][data-value="${day}"]`).click();
  await page.keyboard.press("Escape");
}

/** An order typed in up to Create: the shop, warehouse 1, the product × 1 (the Other tab for a borrowed one, whose map
 * already stands — My Product for the team's own), the order date, Rp 50.000 paid, the Order ID, JNE. */
async function fillOrder(page: Page, p: Seeded, ref: string, shop: string, borrowed: boolean) {
  await page.goto("/orders/new");
  await expect(page.getByTestId("order-create-page")).toBeVisible();
  await page.getByTestId("order-create-customer-name").fill(`E2E EditLock Buyer ${ref}`);
  await listLanded(page.locator('[data-testid^="shop-select-option-"]'));
  await page.getByTestId("shop-select").click();
  await page.getByTestId(`shop-select-option-${shop}`).click();
  await pickTeam(page, page.getByTestId("order-warehouse"), W1_CODE);
  await page.getByTestId("order-create-add-line").click();
  if (borrowed) await page.getByTestId("product-picker-tab-other").click();
  await tick(page, p.code);
  await page.getByTestId("product-picker-confirm").click();
  await page.getByTestId("order-line-qty-0").fill("1");
  if (borrowed) await expect(page.getByTestId(`return-map-locked-${p.id}`)).toBeVisible();
  await pickOrderDate(page);
  await page.getByTestId("order-marketplace-total").fill("50000");
  await page.getByTestId("order-external-ref-id").fill(ref);
  await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
  await page.getByTestId("shipment-channel-option-jne").click();
}

/** Create on the filled form — the OrderCreate answer, and the order page it opens. */
async function createOrder(page: Page): Promise<{ answer: Response; json: Record<string, any> }> {
  await expect(page.getByTestId("order-create-save")).toBeEnabled();
  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(ORDER_CREATE)),
    page.getByTestId("order-create-save").click(),
  ]);
  expect(answer.status(), await answer.text()).toBe(200);
  await expect(page).toHaveURL(/\/orders\/\d+$/);
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
  return { answer, json: (await answer.json()) as Record<string, any> };
}

/** The role's own product list, its stock read answered — the row's lock cell. */
async function ownListLock(page: Page, code: string) {
  const stock = page.waitForResponse((res) => res.url().includes("InventoryService/OwnerStockByIds"));
  await page.goto(`/products?q=${encodeURIComponent(code)}`);
  await expect(page.getByTestId(`product-row-${code}`)).toBeVisible();
  await stock;
  return page.getByTestId(`lock-${code}`);
}

// ── given 12 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to fix a product's details (${C12})`, () => {
  for (const r of ROLES) {
    test(`${r.given} edit product (${C12})`, async ({ page, browser }) => {
      const p = ground.products[at(12, r)]!;
      const before = ground.orders[at(12, r)]!;
      const other = await asOther(browser);
      const otherToken = await login(OTHER_USER, PASSWORD);
      // The given: 12.5% today — Discover prices it Rp 11.250, and the order already made is frozen at that.
      await discover(other, r);
      await expect(other.getByTestId(`discover-price-cross-${p.id}`)).toHaveText(/^Rp\s?11\.250$/);

      // WHEN — edit product: the cross markup 12.5% → 15%.
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
      const request = await editOnForm(page, p, async (cross) => {
        const markup = cross.getByTestId("product-edit-cross-markup");
        await expect(markup).toHaveValue("12.5");
        await markup.fill("15");
      });
      expect(request.crossMarkupBps).toBe(1500);

      await test.step("then: other teams see 15% in Discover Product", async () => {
        const answer = await discover(other, r);
        await expect(other.getByTestId(`discover-card-${p.code}`)).toBeVisible();
        await expect.soft(other.getByTestId(`discover-price-cross-${p.id}`)).toHaveText(/^Rp\s?11\.500$/);
        await expect.soft(other.getByTestId(`discover-price-cost-${p.id}`)).toHaveCount(0);
        expect.soft(productRow(answer, p.id)?.crossMarkupBps).toBe(1500);
      });

      await test.step("then: orders already made keep 12.5%", async () => {
        // The order placed before the edit: its line stays frozen at the cost and the cost with 12.5%.
        const order = (await call(otherToken, "selling.v1.OrderService/OrderDetail", { teamId: ground.other, orderId: before })).order;
        const line = (order.items ?? [])[0] ?? {};
        expect.soft(String(line.productId)).toBe(p.id);
        expect.soft(Number(line.unitCost)).toBe(UNIT_COST);
        expect.soft(Number(line.unitCostWithMarkup)).toBe(11_250);
        // And its page says so: the line's unit at Rp 11.250.
        await other.goto(`/orders/${before}`);
        await expect(other.getByTestId("order-detail-page")).toBeVisible();
        const row = other.getByTestId(`order-item-${line.id}`);
        await expect.soft(row).toContainText(p.code);
        await expect.soft(row.locator("td").nth(2)).toHaveText(/^Rp\s?11\.250$/);
        // While an order placed now takes the new markup — the edit landed at the take.
        const now = await orderAnyway(otherToken, p, `NL12${r.tag}N-${SUFFIX}`);
        expect(now.status, JSON.stringify(now.json)).toBe(200);
        expect.soft(Number((now.json.order?.items ?? [])[0]?.unitCostWithMarkup)).toBe(11_500);
      });
      await other.close();
    });
  }
});

// ── given 13 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to fix a product's details (${C13})`, () => {
  for (const r of ROLES) {
    test(`${r.given} edit product (${C13})`, async ({ page, browser }) => {
      const p = ground.products[at(13, r)]!;
      const before = ground.orders[at(13, r)]!;
      const other = await asOther(browser);
      const otherToken = await login(OTHER_USER, PASSWORD);
      // The given: open — no badge on Discover, and an order of the other team's already placed.
      await discover(other, r);
      await expect(other.getByTestId(`discover-card-${p.code}`)).toBeVisible();
      await expect(other.getByTestId(`discover-lock-${p.id}`)).toHaveCount(0);

      // WHEN — edit product: the lock Open → Always locked.
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
      const request = await editOnForm(page, p, async (cross) => {
        await expect(cross.getByTestId("product-edit-lock-mode-open")).toHaveAttribute("data-state", "checked");
        await pickLock(cross, "always");
      });
      expect(request.crossLocked).toBe(true);

      await test.step("then: other teams see it on Discover Product marked Locked", async () => {
        await discover(other, r);
        await expect(other.getByTestId(`discover-card-${p.code}`)).toBeVisible();
        const badge = other.getByTestId(`discover-lock-${p.id}`);
        await expect.soft(badge).toHaveText(/^\s*Locked\s*$/);
        await expect.soft(badge).toHaveAttribute("data-mode", "always");
      });

      await test.step("then: other teams cannot choose it when making an order", async () => {
        await other.goto("/orders/new");
        await expect(other.getByTestId("order-create-page")).toBeVisible();
        await pickTeam(other, other.getByTestId("order-warehouse"), W1_CODE);
        await other.getByTestId("order-create-add-line").click();
        await other.getByTestId("product-picker-tab-other").click();
        // The server's answer to its code holds no row for it; the list is empty.
        const asked = other.waitForResponse(
          (res) => res.url().includes("ProductService/ProductDiscover") && (res.request().postData() ?? "").includes(`"q":"${p.code}"`),
        );
        await other.getByTestId("product-picker-search").fill(p.code);
        expect.soft(productRow(await (await asked).json(), p.id)).toBeUndefined();
        await expect.soft(other.getByTestId("product-picker-empty")).toBeVisible();
        await expect.soft(other.getByTestId(`product-picker-option-${p.id}`)).toHaveCount(0);
        // Sent anyway under the other team's own token: refused for the lock, nothing placed.
        const ref = `NL13${r.tag}L-${SUFFIX}`;
        const refused = await orderAnyway(otherToken, p, ref);
        expect.soft(refused.status, JSON.stringify(refused.json)).not.toBe(200);
        expect.soft(refused.json.code).toBe("failed_precondition");
        expect.soft(String(refused.json.message)).toContain("NOT_ALLOWED");
        expect.soft(await orderHolds(otherToken, ref)).toBe(false);
      });

      await test.step("then: their orders already made go on", async () => {
        // The order placed before the lock is walked on by warehouse 1, every move landing.
        for (const to of ["ORDER_STATUS_PROCESSED", "ORDER_STATUS_PICKED", "ORDER_STATUS_SHIPPING"]) {
          const moved = await asRoot("selling.v1.OrderService/OrderStatusChange", { teamId: ground.w1, orderIds: [before], to });
          expect.soft(moved.results?.[0]?.moved, `${to}: ${moved.results?.[0]?.refusedReason}`).toBe(true);
        }
        const order = (await call(otherToken, "selling.v1.OrderService/OrderDetail", { teamId: ground.other, orderId: before })).order;
        expect.soft(order.status).toBe("ORDER_STATUS_SHIPPING");
        expect.soft(String((order.items ?? [])[0]?.productId)).toBe(p.id);
        // The other team's order page shows it handed to the courier.
        await other.goto(`/orders/${before}`);
        await expect(other.getByTestId("order-detail-page")).toBeVisible();
        await expect.soft(other.getByTestId("order-detail-header").getByTestId("order-status-6")).toHaveText("Handed over");
      });
      await other.close();
    });
  }
});

// ── given 14 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to fix a product's details (${C14})`, () => {
  for (const r of ROLES) {
    test(`${r.given} edit product (${C14})`, async ({ page, browser }) => {
      const p = ground.products[at(14, r)]!;
      const other = await asOther(browser);
      // The given: always locked — Discover badges it Locked.
      await discover(other, r);
      await expect(other.getByTestId(`discover-lock-${p.id}`)).toHaveText(/^\s*Locked\s*$/);

      // WHEN — edit product: the lock Always locked → Open.
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
      const request = await editOnForm(page, p, async (cross) => {
        await expect(cross.getByTestId("product-edit-lock-mode-always")).toHaveAttribute("data-state", "checked");
        await pickLock(cross, "open");
      });
      expect(request.crossLocked ?? false).toBe(false);
      expect(Number(request.reservedStock ?? 0)).toBe(0);

      await test.step("then: the Locked mark gone on Discover Product", async () => {
        await discover(other, r);
        await expect(other.getByTestId(`discover-card-${p.code}`)).toBeVisible();
        await expect.soft(other.getByTestId(`discover-lock-${p.id}`)).toHaveCount(0);
      });

      await test.step("then: other teams can choose it again when making an order", async () => {
        // Ticked on the Other tab of the other team's own form, and placed.
        const ref = `NL14${r.tag}-${SUFFIX}`;
        await fillOrder(other, p, ref, ground.otherShop, true);
        await expect.soft(other.getByTestId("order-create-short")).toHaveCount(0);
        const { json } = await createOrder(other);
        expect.soft(String((json.order?.items ?? [])[0]?.productId)).toBe(p.id);
        await expect.soft(other.getByTestId("section-items")).toContainText(p.code);
      });
      await other.close();
    });
  }
});

// ── given 15 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to fix a product's details (${C15})`, () => {
  for (const r of ROLES) {
    test(`${r.given} edit product (${C15})`, async ({ page, browser }) => {
      const p = ground.products[at(15, r)]!;
      const other = await asOther(browser);
      const otherToken = await login(OTHER_USER, PASSWORD);
      await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);

      // The given: a minimum of 5 with 8 in all warehouses — open: no Locked on the role's list nor on Discover.
      await expect(await ownListLock(page, p.code)).toContainText("Min 5 pcs");
      await expect(page.getByTestId(`product-row-${p.code}`).locator("td").nth(5)).toContainText(/\b8\b/);
      await expect(page.getByTestId(`lock-${p.code}-now`)).toHaveCount(0);
      await discover(other, r);
      await expect(other.getByTestId(`discover-lock-${p.id}`)).toHaveText(/^\s*Min 5 pcs\s*$/);

      // WHEN — edit product: the minimum 5 → 10.
      const request = await editOnForm(page, p, async (cross) => {
        await expect(cross.getByTestId("product-edit-lock-mode-min")).toHaveAttribute("data-state", "checked");
        const minimum = cross.getByTestId("product-edit-lock-minimum");
        await expect(minimum).toHaveValue("5");
        await minimum.fill("10");
      });
      expect(Number(request.reservedStock)).toBe(10);
      expect(request.crossLocked ?? false).toBe(false);

      await test.step("then: marked Locked", async () => {
        // The role's own product list and page.
        const cell = await ownListLock(page, p.code);
        await expect(cell).toContainText("Min 10 pcs");
        await expect.soft(page.getByTestId(`lock-${p.code}-now`)).toHaveText("Locked");
        const stock = page.waitForResponse((res) => res.url().includes("InventoryService/OwnerStockByIds"));
        await page.goto(`/products/${p.id}`);
        await expect(page.getByTestId("product-detail-page")).toBeVisible();
        await stock;
        await expect.soft(page.getByTestId("product-detail-lock-control")).toContainText("Min 10 pcs");
        await expect.soft(page.getByTestId("product-detail-lock-control-now")).toHaveText("Locked");
        // Where other teams find it.
        await discover(other, r);
        const badge = other.getByTestId(`discover-lock-${p.id}`);
        await expect.soft(badge).toHaveAttribute("data-now", "true");
        await expect.soft(badge).toHaveText(/^\s*Locked · Min 10 pcs\s*$/);
      });

      await test.step("then: other teams cannot order it", async () => {
        // Their form marks the line short and holds Create.
        const ref = `NL15${r.tag}-${SUFFIX}`;
        await fillOrder(other, p, ref, ground.otherShop, true);
        await expect.soft(other.getByTestId("order-create-short")).toBeVisible();
        await expect.soft(other.getByTestId("order-create-save")).toBeDisabled();
        // Sent anyway under its own token: refused for the minimum (5 are on warehouse 1's shelf), nothing placed.
        const refused = await orderAnyway(otherToken, p, ref);
        expect.soft(refused.status, JSON.stringify(refused.json)).not.toBe(200);
        expect.soft(refused.json.code).toBe("failed_precondition");
        expect.soft(String(refused.json.message)).toContain("NOT_ALLOWED");
        expect.soft(await orderHolds(otherToken, ref)).toBe(false);
      });

      await test.step("then: the team's own orders still go through", async () => {
        // The role on its own order form — its shop, warehouse 1, My Product — places 1.
        const ref = `NL15${r.tag}O-${SUFFIX}`;
        await fillOrder(page, p, ref, ground.shops[r.key]!, false);
        await expect.soft(page.getByTestId("order-create-short")).toHaveCount(0);
        const { json } = await createOrder(page);
        expect.soft(String(json.order?.teamId)).toBe(ground.teams[r.key]);
        expect.soft(String((json.order?.items ?? [])[0]?.productId)).toBe(p.id);
        await expect.soft(page.getByTestId("section-items")).toContainText(p.code);
      });
      await other.close();
    });
  }
});
