import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, call, login, signInAs, today } from "../shared/metric_ground";
import { pickTeam } from "../shared/pickers";

// selling:owner wants to fix a product's details — docs/acceptances/product/catalogue.md, *edit*, givens 15–21: the
// cross markup and the LOCK, changed by edit (givens 10–14 — name, photo, category, code — are
// product_selling_wants_to_edit.spec.ts). Realigned 2026-12-02 to ONE sample role (docs/acceptances/guide.md
// e2e-tests-one-role): givens 15 and 17 are the `e2e` givens here, each run in the browser as selling:owner only — one
// test.describe per given, its case in parentheses VERBATIM, one `test.step("then: …")` per then. Givens 16 and 18
// (`unittest`: backend/cmd/app_development/catalogue_acceptance_test.go TestCatalogueAcceptance_16_OrdersMadeKeepTheirMarkup
// and TestCatalogueAcceptance_18_OrdersMadeGoOnAfterTheLock) share 15's and 17's cases, so their then-steps stay inside
// those tests. Removed from this spec (and every selling:admin test), checked now by the cheaper tests:
//   given 19 (lock: always locked → open) — TestCatalogueAcceptance_19_UnlockedChosenAgain
//   given 20 (lock: minimum stock 5 → 10 · total stock 8 — marked Locked) —
//     frontend/src/pages/products/stories/Lock.stories.tsx › ARaisedMinimumOverTheStockLocksIt
//   given 21 (the same case — other teams stopped, the team's own orders go through) —
//     TestCatalogueAcceptance_21_ARaisedMinimumStopsOnlyOtherTeams
// The create-time lock is product_selling_wants_to_create_with_a_lock.spec.ts, whose ground this one copies.
//
// The doc's seed words → this spec's data: Selling 1 = the owner's own team `NLT1<SUFFIX>`; Product 1 = the seeded
// `NLT1<SUFFIX>-G12<SUFFIX>` product (given 15) / `NLT1<SUFFIX>-G13<SUFFIX>` product (given 17) of that team;
// Selling 2 = the OTHER team `NLX<SUFFIX>`, whose owner made the orders already made; Warehouse 1 = `NLW1<SUFFIX>`.
//
// The rules behind the thens (docs/business/product/context_decision.md, docs/technical/frontend/products_decision.md):
//   one-lock-three-ways                         the lock is ONE setting — Open, Minimum stock N, Always locked — on the
//                                               product form beside the cross markup
//   a-lock-stops-new-orders-only                the lock is read at the take, when an order is placed; an order placed
//                                               before goes on — packed, shipped and finished as usual
//   discover-shows-the-cross-price              a Discover card says what a borrower pays: the cost + the markup;
//                                               the-discover-detail-shows-no-markup — "15%" is read as the cross price
//                                               carrying it (Rp 10.000 → Rp 11.500) and ProductDiscover's 1500 bps
//   an order line is FROZEN at placement        unit_cost and unit_cost_with_markup are the order's own figures
//
// Ground (root, from the test runner, once): the owner's selling team (the one sample role's person) and its account,
// an OTHER selling team (Selling 2) with an owner of its own — the "other teams" of the thens — its shop, its return
// warehouse and an own product its borrowed lines map onto for returns, and a warehouse with a 10% fee and a rack.
// Per given a Product 1 of the owner's team, made by root with the given's markup / lock, 10 restocked at Rp 10.000 a
// unit and accepted by root, and mapped by Selling 2 for returns. "Orders already made by Selling 2" = Selling 2's
// owner orders 1 of it with its own token before the edit. The owner then edits the product on /products/<id>/edit,
// opened from its own list (searched by the code), as a person does.
//
// How each then is read:
//   (cross markup changed from 12.5% to 15%) — `other teams see 15%`: the other team's Discover (narrowed to the owner's
//     team) prices the card Rp 11.500 (was 11.250 before the edit), its ProductDiscover row carries crossMarkupBps 1500,
//     no cost drawn. `orders already made keep 12.5%`: the order placed before reads unit cost 10.000 and 11.250 with
//     the markup — OrderDetail as the other team, and its order page's line Rp 11.250 — while an order placed now is
//     frozen at 11.500 (the edit did land at the take).
//   (lock: open → always locked) — `marked Locked`: the Discover badge reads Locked (data-mode always), absent before
//     the edit. `cannot choose it`: the other team's order form, Other tab — the server's answer to its code holds no
//     row, the list is empty; the order sent anyway with the other team's token is refused (failed_precondition
//     NOT_ALLOWED) and no order holds its Order ID. `their orders already made go on`: the order placed before is
//     walked by warehouse 1 to Processed → Packed → Handed over (each move lands), OrderDetail says SHIPPING and the
//     other team's order page shows it Handed over.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-nl-editlock-pass-1";

// The givens' cases, verbatim from catalogue.md — the marking script finds the tests by them.
const C15 = "Product 1 cross markup changed from 12.5% to 15% · orders already made by Selling 2";
const C17 = "Product 1 lock: open → always locked · orders already made by Selling 2";

// Team codes: "NL" + a letter (+ a digit) + the 6-digit SUFFIX (≤ 10) — no other spec's codes start "NL".
const TEAM_CODE = `NLT1${SUFFIX}`;
const W1_CODE = `NLW1${SUFFIX}`;
const OTHER_CODE = `NLX${SUFFIX}`;
const CATEGORY = `E2E EditLock Cat ${SUFFIX}`;
const OTHER_USER = `e2enloth${SUFFIX}`;
// The owner — the one sample role.
const USER = `e2enlown${SUFFIX}`;

const UNIT_COST = 10_000;

type Seeded = { id: string; code: string; name: string };
const ground = {
  // the owner's own team (Selling 1) and the account its restocks are paid from
  team: "",
  account: "",
  // Selling 2 — the other team — its shop, and its own product a borrowed line maps onto
  other: "",
  otherShop: "",
  mapTo: "",
  w1: "",
  rack1: "",
  // given 15 — Product 1 at 12.5%, and Selling 2's order of it placed BEFORE the edit
  markup: { id: "", code: "", name: "" } as Seeded,
  markupOrder: "",
  // given 17 — Product 1 open, and Selling 2's order of it placed BEFORE the edit
  lock: { id: "", code: "", name: "" } as Seeded,
  lockOrder: "",
};

const PRODUCT_UPDATE = "/warehouse.product.v1.ProductService/ProductUpdate";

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
  const rack = async (warehouse: string, code: string) =>
    String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: warehouse, code, name: "E2E EditLock shelf" })).rack.id);
  ground.rack1 = await rack(ground.w1, `nl1-${SUFFIX}`);
  // A warehouse with no rate takes no orders (a-warehouse-with-no-rate-takes-no-orders).
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.w1, feePercent: 10, minFee: 0 });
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

  // The owner's own team (Selling 1), the owner, and the account its restocks are paid from.
  ground.team = await team(`E2E EditLock Seller own ${SUFFIX}`, TEAM_CODE, "TEAM_TYPE_SELLING");
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: USER,
    password: PASSWORD,
    name: `EditLock selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });
  ground.account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E EditLock BCA own ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-NL-${SUFFIX}-1`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );

  // A Product 1 of the owner's team (`tag` is its data's own tag: G12… / G13…), mapped by Selling 2 for returns.
  const product = async (tag: number, extra: Record<string, unknown>): Promise<Seeded> => {
    const name = `E2E EditLock g${tag} own ${SUFFIX}`;
    const p = (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId: ground.team,
        productCodePart: `G${tag}${SUFFIX}`,
        name,
        categoryId,
        ...extra,
      })
    ).product;
    const made = { id: String(p.id), code: String(p.productCode), name };
    await asRoot("selling.v1.TeamReturnConfigurationService/ProductReturnMapCreate", {
      teamId: ground.other,
      sharedProductId: made.id,
      ownProductId: ground.mapTo,
    });
    return made;
  };

  // GIVEN 15 — 12.5%, 10 in warehouse 1, and Selling 2's order of 1 placed before the edit.
  ground.markup = await product(12, { crossMarkupBps: 1250 });
  await restock(ground.markup, 10);
  ground.markupOrder = await placeAsOther(otherToken, ground.markup, `NL121-${SUFFIX}`);
  // GIVEN 17 — open, 10 in warehouse 1, and Selling 2's order of 1 placed before the edit.
  ground.lock = await product(13, { crossMarkupBps: 1000 });
  await restock(ground.lock, 10);
  ground.lockOrder = await placeAsOther(otherToken, ground.lock, `NL131-${SUFFIX}`);
});

/** `count` units of the owner team's product restocked at Rp 10.000 each and accepted onto warehouse 1's rack. */
async function restock(p: Seeded, count: number) {
  const made = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.team,
    warehouseId: ground.w1,
    financeAccountId: ground.account,
    items: [{ productId: p.id, productCode: p.code, name: p.name, count, total: count * UNIT_COST }],
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.w1,
    requestId: made.request.id,
    lines: [{ itemId: made.request.items[0].id, receivedCount: count, placements: [{ placementId: ground.rack1, quantity: count }] }],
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
  // Edit is an item of the row's ⋯ (#208).
  await page.getByTestId(`product-actions-${p.code}`).click();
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

/** Discover, narrowed to the owner's team's catalogue (`?team=`) on Semua; the ProductDiscover answer. */
// Semua named in the address (`division=all`): since #343, Discover with NO division asks Prioritas at once and Semua only
// after its priority-team read says none is priority (discover-opens-on-priority) — the FIRST answer was then the empty
// Prioritas one, and the row read from it came back undefined (full run 20261210-192541, w3-b8, under load). Named, the
// page asks Semua alone, whatever the teams' marks; the answer waited for is that ask (no `division` in its body).
async function discover(page: Page): Promise<Record<string, unknown>> {
  const answer = page.waitForResponse((res) => {
    if (!res.url().includes("ProductService/ProductDiscover")) return false;
    try {
      return JSON.parse(res.request().postData() ?? "{}").division === undefined;
    } catch {
      return false;
    }
  });
  await page.goto(`/products/discover?team=${ground.team}&division=all`);
  await expect(page.getByTestId("discover-page")).toBeVisible();
  const res = await answer;
  expect(res.status()).toBe(200);
  return (await res.json()) as Record<string, unknown>;
}

// ── given 15 (with given 16's then, the same case) ────────────────────────────────────────────────────────────────────
test.describe(`selling:owner wants to fix a product's details (${C15})`, () => {
  test(`selling:owner edit product (${C15})`, async ({ page, browser }) => {
    const p = ground.markup;
    const before = ground.markupOrder;
    const other = await asOther(browser);
    const otherToken = await login(OTHER_USER, PASSWORD);
    // The given: 12.5% today — Discover prices it Rp 11.250, and the order already made is frozen at that.
    await discover(other);
    await expect(other.getByTestId(`discover-price-cross-${p.id}`)).toHaveText(/^Rp\s?11\.250$/);

    // WHEN — edit product: the cross markup 12.5% → 15%.
    await signInAs(page, USER, PASSWORD, ground.team);
    const request = await editOnForm(page, p, async (cross) => {
      const markup = cross.getByTestId("product-edit-cross-markup");
      await expect(markup).toHaveValue("12.5");
      await markup.fill("15");
    });
    expect(request.crossMarkupBps).toBe(1500);

    await test.step("then: other teams see 15% in Discover Product", async () => {
      const answer = await discover(other);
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
      await other.goto(`/outbound/orders/${before}`);
      await expect(other.getByTestId("order-detail-page")).toBeVisible();
      const row = other.getByTestId(`order-item-${line.id}`);
      await expect.soft(row).toContainText(p.code);
      await expect.soft(row.locator("td").nth(2)).toHaveText(/^Rp\s?11\.250$/);
      // While an order placed now takes the new markup — the edit landed at the take.
      const now = await orderAnyway(otherToken, p, `NL121N-${SUFFIX}`);
      expect(now.status, JSON.stringify(now.json)).toBe(200);
      expect.soft(Number((now.json.order?.items ?? [])[0]?.unitCostWithMarkup)).toBe(11_500);
    });
    await other.close();
  });
});

// ── given 17 (with given 18's then, the same case) ────────────────────────────────────────────────────────────────────
test.describe(`selling:owner wants to fix a product's details (${C17})`, () => {
  test(`selling:owner edit product (${C17})`, async ({ page, browser }) => {
    const p = ground.lock;
    const before = ground.lockOrder;
    const other = await asOther(browser);
    const otherToken = await login(OTHER_USER, PASSWORD);
    // The given: open — no badge on Discover, and an order of the other team's already placed.
    await discover(other);
    await expect(other.getByTestId(`discover-card-${p.code}`)).toBeVisible();
    await expect(other.getByTestId(`discover-lock-${p.id}`)).toHaveCount(0);

    // WHEN — edit product: the lock Open → Always locked.
    await signInAs(page, USER, PASSWORD, ground.team);
    const request = await editOnForm(page, p, async (cross) => {
      await expect(cross.getByTestId("product-edit-lock-mode-open")).toHaveAttribute("data-state", "checked");
      await pickLock(cross, "always");
    });
    expect(request.crossLocked).toBe(true);

    await test.step("then: other teams see it on Discover Product marked Locked", async () => {
      await discover(other);
      await expect(other.getByTestId(`discover-card-${p.code}`)).toBeVisible();
      const badge = other.getByTestId(`discover-lock-${p.id}`);
      await expect.soft(badge).toHaveText(/^\s*Locked\s*$/);
      await expect.soft(badge).toHaveAttribute("data-mode", "always");
    });

    await test.step("then: other teams cannot choose it when making an order", async () => {
      await other.goto("/outbound/orders/new");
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
      const ref = `NL131L-${SUFFIX}`;
      const refused = await orderAnyway(otherToken, p, ref);
      expect.soft(refused.status, JSON.stringify(refused.json)).not.toBe(200);
      expect.soft(refused.json.code).toBe("failed_precondition");
      expect.soft(String(refused.json.message)).toContain("NOT_ALLOWED");
      expect.soft(await orderHolds(otherToken, ref)).toBe(false);
    });

    await test.step("then: their orders already made go on", async () => {
      // The order placed before the lock is walked on by warehouse 1, every move landing.
      for (const to of ["ORDER_STATUS_PROCESSED", "ORDER_STATUS_PACKED", "ORDER_STATUS_SHIPPING"]) {
        const moved = await asRoot("selling.v1.OrderService/OrderStatusChange", { teamId: ground.w1, orderIds: [before], to });
        expect.soft(moved.results?.[0]?.moved, `${to}: ${moved.results?.[0]?.refusedReason}`).toBe(true);
      }
      const order = (await call(otherToken, "selling.v1.OrderService/OrderDetail", { teamId: ground.other, orderId: before })).order;
      expect.soft(order.status).toBe("ORDER_STATUS_SHIPPING");
      expect.soft(String((order.items ?? [])[0]?.productId)).toBe(p.id);
      // The other team's order page shows it handed to the courier.
      await other.goto(`/outbound/orders/${before}`);
      await expect(other.getByTestId("order-detail-page")).toBeVisible();
      await expect.soft(other.getByTestId("order-detail-header").getByTestId("order-status-6")).toHaveText("Handed over");
    });
    await other.close();
  });
});
