import { expect, test } from "@playwright/test";
import type { Browser, Page, Response } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, login, signInAs, today } from "../shared/metric_ground";
import { API_URL } from "../env";
import { listLanded, pickTeam } from "../shared/pickers";
import { tick } from "../shared/restock_helpers";

// selling:owner wants to sell a new product — docs/acceptances/product/catalogue.md, *create*, givens 6–9: the
// product's cross markup and its LOCK, set at create (givens 1–5 are product_selling_wants_to_create.spec.ts).
// Realigned 2026-12-02 to ONE sample role (docs/acceptances/guide.md e2e-tests-one-role). No given here is typed `e2e`;
// given 8 (`frontend`) still runs in the browser, as selling:owner only, because its then "marked Locked" is ❌ (an
// app error, below) — one test.describe, its case in parentheses VERBATIM, one `test.step("then: …")` per then.
// Given 9 (`unittest`: backend/cmd/app_development/catalogue_acceptance_test.go
// TestCatalogueAcceptance_9_UnderItsMinimumUntilEveryWarehouseReachesIt) shares given 8's case, so its then-steps stay
// inside the same test. Removed from this spec (and every selling:admin test), checked now by the cheaper tests:
//   given 6 (lock: open · cross markup 12.5%) — TestCatalogueAcceptance_6_OpenWithItsMarkupFoundAndOrdered
//   given 7 (lock: always locked) — TestCatalogueAcceptance_7_AlwaysLockedMarkedAndNotChosen
//   their `regression:` steps (the form sent the markup as basis points and the open lock / the product locked) —
//     frontend/src/pages/product-edit/stories/Save.stories.tsx › CreatingLandsOnTheList (crossMarkupBps 750 and
//     crossLocked true on the created record)
// product_selling_wants_to_manage.spec.ts keeps the older form pass as a regression; the row-menu Change Lock test at
// the bottom is no acceptance given and stays as it was.
//
// The doc's seed words → this spec's data: Selling 1 = the owner's own team `NKT1<SUFFIX>`; Selling 2 = the OTHER
// team `NKX<SUFFIX>` (its owner is the "other teams" of the thens); Warehouse 1 = `NKW1<SUFFIX>`, beside a second
// warehouse `NKW2<SUFFIX>` for "its stock in all warehouses".
//
// The rules behind the thens (docs/business/product/context_decision.md, docs/technical/frontend/products_decision.md):
//   one-lock-three-ways                       the lock is ONE setting — Open, Minimum stock N, Always locked — set on
//                                             the product form beside the cross markup
//   the-reserve-stops-other-teams-at-low-stock  total stock in EVERY warehouse ≥ the minimum → another team may order;
//                                             under it → refused (the owner's own orders never stop)
//   exactly-the-reserve-stays-open            at exactly the minimum it is open (6 + 4 = 10 → open)
//   a-lock-stops-new-orders-only              the lock is read at the take, when an order is placed
//   the-shared-lock-is-cross-locked           Always locked is `cross_locked`
//
// Ground (root, from the test runner, once): the owner's selling team (the one sample role's person) and its account,
// an OTHER selling team with an owner of its own — the "other teams" of the thens — its shop, its return warehouse and
// an own product its borrowed lines map onto for returns (a borrowed line with no map holds Create), and two warehouses
// with a 10% fee, a rack each. The owner creates its products on /products/new as a person does; the id comes from
// the ProductCreate answer. Stock is a restock of the owner team's, accepted by root at Rp 10.000 a unit.
//
// How each then is read:
//   (lock: under minimum stock 10 · stock 0, as every new product) — at stock 0: the other team's Discover badge reads
//     Locked · Min 10 pcs (data-now). 6 units in warehouse 1 (still under 10): the owner's own list badges it Locked
//     (regression), the other team's form marks the line short and holds Create; the order sent anyway is refused
//     (NOT_ALLOWED), no order. 4 more in warehouse 2 (6 + 4 = 10, exactly the minimum): Discover's badge is back to
//     Min 10 pcs (no Locked), the owner's list drops its Locked badge, and the other team's form places the order
//     (OrderCreate 200, the order page). ❌ At stock 0 the owner's OWN list and product page draw no Locked badge — a
//     test.fail of its own (OwnerStockByIds has no row for a product with no batch); the main test reads Discover's
//     Locked as a `regression:` step, so the then stays ❌ (e2e_report/tester/20261129-130046-acceptance-create-product.md).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-nk-lockprod-pass-1";

// The given's case, verbatim from catalogue.md — the marking script finds the tests by it.
const C8 = "lock: under minimum stock 10 · stock 0, as every new product";

type Role = { given: string; role: string; key: string; tag: string };
// The one sample role (e2e-tests-one-role): selling:owner.
const ROLES: readonly Role[] = [{ given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own", tag: "1" }];

// Team codes: "NK" + a tag + the 6-digit SUFFIX (≤ 10) — no other spec's codes start "NK".
const teamCode = (r: Role) => `NKT${r.tag}${SUFFIX}`;
const W1_CODE = `NKW1${SUFFIX}`;
const W2_CODE = `NKW2${SUFFIX}`;
const OTHER_CODE = `NKX${SUFFIX}`;
const CATEGORY = `E2E LockProd Cat ${SUFFIX}`;
const OTHER_USER = `e2enkoth${SUFFIX}`;
const user = (r: Role) => `e2enk${r.key}${SUFFIX}`;

const UNIT_COST = 10_000;

type Seeded = { id: string; code: string; name: string };
type Ground = {
  teams: Record<string, string>;
  accounts: Record<string, string>;
  other: string;
  shop: string;
  mapTo: string;
  w1: string;
  w2: string;
  rack1: string;
  rack2: string;
};
let ground: Ground;

const PRODUCT_CREATE = "/warehouse.product.v1.ProductService/ProductCreate";
const ORDER_CREATE = "/warehouse.selling.v1.OrderService/OrderCreate";

test.describe.configure({ timeout: 180_000 });
// The order form's date is the browser's day; the PC's runner browser is UTC.
test.use({ timezoneId: "Asia/Jakarta" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  const teams: Record<string, string> = {};
  const accounts: Record<string, string> = {};
  for (const r of ROLES) {
    teams[r.key] = await team(`E2E LockProd Seller ${r.key} ${SUFFIX}`, teamCode(r), "TEAM_TYPE_SELLING");
    await asRoot("user.v1.UserService/CreateUser", {
      teamId: teams[r.key],
      username: user(r),
      password: PASSWORD,
      name: `LockProd ${r.given} ${SUFFIX}`,
      role: r.role,
    });
    // The account the role team's restocks are paid from.
    accounts[r.key] = String(
      (
        await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: teams[r.key],
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E LockProd BCA ${r.key} ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-NK-${SUFFIX}-${r.tag}`,
          openingBalance: 10_000_000,
          openingOn: today(),
        })
      ).account.id,
    );
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId: teams[r.key],
      accountId: accounts[r.key],
      operational: true,
    });
  }

  const w1 = await team(`E2E LockProd Gudang 1 ${SUFFIX}`, W1_CODE, "TEAM_TYPE_WAREHOUSE");
  const w2 = await team(`E2E LockProd Gudang 2 ${SUFFIX}`, W2_CODE, "TEAM_TYPE_WAREHOUSE");
  const rack = async (warehouse: string, code: string) =>
    String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: warehouse, code, name: "E2E LockProd shelf" })).rack.id);
  const rack1 = await rack(w1, `nk1-${SUFFIX}`);
  const rack2 = await rack(w2, `nk2-${SUFFIX}`);
  // A warehouse with no rate takes no orders (a-warehouse-with-no-rate-takes-no-orders).
  for (const w of [w1, w2]) await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: w, feePercent: 10, minFee: 0 });

  const categoryId = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  // THE OTHER TEAM — its owner, its shop, its return warehouse, and its own product a borrowed line maps onto.
  const other = await team(`E2E LockProd Other ${SUFFIX}`, OTHER_CODE, "TEAM_TYPE_SELLING");
  const otherUser = String(
    (
      await asRoot("user.v1.UserService/CreateUser", {
        teamId: other,
        username: OTHER_USER,
        password: PASSWORD,
        name: `LockProd other owner ${SUFFIX}`,
        role: "ROLE_SELLING_OWNER",
      })
    ).user.id,
  );
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId: other, warehouseId: w1 });
  const shop = String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId: other,
        name: `E2E LockProd Shop ${SUFFIX}`,
        shopCode: `NKP${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: other, shopId: shop, userId: otherUser });
  const mapTo = String(
    (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId: other,
        productCodePart: `MAP${SUFFIX}`,
        name: `E2E LockProd map ${SUFFIX}`,
        categoryId,
      })
    ).product.id,
  );

  ground = { teams, accounts, other, shop, mapTo, w1, w2, rack1, rack2 };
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

/** The other team's return map for a borrowed product — onto its own product — so a borrowed line is not held for it. */
async function mapForReturns(sharedProductId: string) {
  await asRoot("selling.v1.TeamReturnConfigurationService/ProductReturnMapCreate", {
    teamId: ground.other,
    sharedProductId,
    ownProductId: ground.mapTo,
  });
}

/** An RPC under `token` that may be REFUSED: its status and JSON body, never a throw. */
async function send(token: string, method: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

/** The order the other team's form would send, sent ANYWAY with its owner's own token — the server's own answer. */
async function orderAnyway(token: string, p: Seeded, ref: string) {
  return send(token, "selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-nk-${SUFFIX}-${ref}`,
    shipmentChannelId: "1",
    teamId: ground.other,
    shopId: ground.shop,
    warehouseId: ground.w1,
    customerName: `E2E LockProd Direct ${ref}`,
    platformTotal: 50_000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    orderExternalRefId: ref,
    items: [{ productId: p.id, productCode: p.code, name: p.name, quantity: 1 }],
  });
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

// ── THE WHEN ─────────────────────────────────────────────────────────────────────────────────────────────────────────

type Lock = { mode: "open" } | { mode: "always" } | { mode: "min"; minimum: string };

/**
 * Create product on /products/new, as the signed-in role: the code part, the name, the category, the cross card's
 * markup (typed as a percent) and its lock. Returns the product (from the ProductCreate answer) and what the form sent.
 */
async function createOnForm(page: Page, r: Role, f: { part: string; name: string; markup?: string; lock: Lock }) {
  await page.goto("/products/new");
  await expect(page.getByTestId("product-edit-page")).toBeVisible();
  await page.getByTestId("product-edit-sku").fill(f.part);
  await page.getByTestId("product-edit-name").fill(f.name);
  await page.getByTestId("category-select").click();
  await page.getByTestId("category-search").fill(CATEGORY);
  await page.getByTestId(`category-node-${CATEGORY}`).click();

  const cross = page.getByTestId("product-edit-cross-card");
  if (f.markup !== undefined) await cross.getByTestId("product-edit-cross-markup").fill(f.markup);
  const pill = cross.getByTestId(`product-edit-lock-mode-${f.lock.mode}`);
  await pill.click();
  await expect(pill).toHaveAttribute("data-state", "checked");
  if (f.lock.mode === "min") await cross.getByTestId("product-edit-lock-minimum").fill(f.lock.minimum);

  await expect(page.getByTestId("product-edit-save")).toBeEnabled();
  const answered = page.waitForResponse((res) => res.url().endsWith(PRODUCT_CREATE));
  await page.getByTestId("product-edit-save").click();
  const res = await answered;
  expect(res.status()).toBe(200);
  const body = await res.json();
  // Back on the list, the new row there.
  await expect(page).toHaveURL(/\/products(\?.*)?$/);
  const product: Seeded = { id: String(body.product.id), code: String(body.product.productCode), name: f.name };
  expect(product.code).toBe(`${teamCode(r)}-${f.part}`);
  await expect(page.getByTestId(`product-row-${product.code}`)).toBeVisible();

  return { product, request: res.request().postDataJSON() as Record<string, unknown> };
}

// ── THE OTHER TEAM'S SCREENS ─────────────────────────────────────────────────────────────────────────────────────────

/** The other team's owner, on a page of its own. */
async function asOther(browser: Browser) {
  const page = await browser.newPage();
  await signInAs(page, OTHER_USER, PASSWORD, ground.other);
  return page;
}

/** Discover, narrowed to the role's team's catalogue (`?team=`), as the other team; the ProductDiscover answer. */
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
  // Jakarta's day, never the browser's: the e2e PC's browser runs on UTC, a day behind from 00:00 to 07:00 WIB,
  // and the order form's calendar opens on Jakarta's day (todayWibDateInput).
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  await page.getByTestId("order-create-order-date-content").locator(`[data-part="table-cell-trigger"][data-value="${day}"]`).click();
  await page.keyboard.press("Escape");
}

/** The other team's order, typed in up to Create: its shop, warehouse 1, the borrowed product × 1 (its map already
 * stands), the order date, Rp 50.000 paid, the Order ID, JNE. */
async function fillOrder(page: Page, p: Seeded, ref: string) {
  await page.goto("/orders/new");
  await expect(page.getByTestId("order-create-page")).toBeVisible();
  await page.getByTestId("order-create-customer-name").fill(`E2E LockProd Buyer ${ref}`);
  await listLanded(page.locator('[data-testid^="shop-select-option-"]'));
  await page.getByTestId("shop-select").click();
  await page.getByTestId(`shop-select-option-${ground.shop}`).click();
  await pickTeam(page, page.getByTestId("order-warehouse"), W1_CODE);
  await page.getByTestId("order-create-add-line").click();
  await page.getByTestId("product-picker-tab-other").click();
  await tick(page, p.code);
  await page.getByTestId("product-picker-confirm").click();
  await page.getByTestId("order-line-qty-0").fill("1");
  await expect(page.getByTestId(`return-map-locked-${p.id}`)).toBeVisible();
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
  await page.goto("/products");
  await expect(page.getByTestId(`product-row-${code}`)).toBeVisible();
  await stock;
  return page.getByTestId(`lock-${code}`);
}

// ── given 8 (with given 9's thens, the same case) ─────────────────────────────────────────────────────────────────────
test.describe(`selling:owner wants to sell a new product (${C8})`, () => {
  const OWNER = ROLES[0]!;
  test(`${OWNER.given} create product (${C8})`, async ({ page, browser }) => {
    await signInAs(page, user(OWNER), PASSWORD, ground.teams[OWNER.key]);
    const { product, request } = await createOnForm(page, OWNER, {
      part: `G6${SUFFIX}`,
      name: `E2E LockProd minimum ${OWNER.key} ${SUFFIX}`,
      lock: { mode: "min", minimum: "10" },
    });

    await test.step("regression: the form sent the minimum 10, not locked", async () => {
      expect(Number(request.reservedStock)).toBe(10);
      expect(request.crossLocked ?? false).toBe(false);
      await expect(page.getByTestId(`lock-${product.code}`)).toContainText("Min 10 pcs");
    });
    await mapForReturns(product.id);

    const other = await asOther(browser);
    // A `regression:` step, not the then: "marked Locked" also means the owner's OWN list and page, which draw no
    // Locked badge at stock 0 — the then is ❌ (the test.fail below), so this test may not claim it.
    await test.step("regression: marked Locked on other teams' Discover Product at stock 0", async () => {
      // Stock 0, as every new product: where other teams find it — Discover — its card says Locked · Min 10 pcs.
      await discover(other, OWNER);
      await expect(other.getByTestId(`discover-card-${product.code}`)).toBeVisible();
      const badge = other.getByTestId(`discover-lock-${product.id}`);
      await expect(badge).toHaveAttribute("data-now", "true");
      await expect(badge).toHaveText(/^\s*Locked · Min 10 pcs\s*$/);
    });

    // 6 in warehouse 1 — still under the minimum.
    await restock(OWNER, product, ground.w1, ground.rack1, 6);

    await test.step("regression: at 6 of 10 the role's own product list badges it Locked too", async () => {
      const cell = await ownListLock(page, product.code);
      await expect(cell).toContainText("Min 10 pcs");
      await expect(page.getByTestId(`lock-${product.code}-now`)).toHaveText("Locked");
    });

    await test.step("then: other teams cannot order it", async () => {
      // Still Locked on Discover at 6 of 10.
      await discover(other, OWNER);
      await expect(other.getByTestId(`discover-lock-${product.id}`)).toHaveAttribute("data-now", "true");

      // The other team's form: the line is marked short and Create is held.
      const ref = `NK6${OWNER.tag}-${SUFFIX}`;
      await fillOrder(other, product, ref);
      await expect(other.getByTestId("order-create-short")).toBeVisible();
      await expect(other.getByTestId("order-create-save")).toBeDisabled();
      // Sent anyway under its own token: refused for the minimum (not for stock — 6 are on the shelf), nothing placed.
      const token = await login(OTHER_USER, PASSWORD);
      const refused = await orderAnyway(token, product, ref);
      expect(refused.status, JSON.stringify(refused.json)).not.toBe(200);
      expect(refused.json.code).toBe("failed_precondition");
      expect(String(refused.json.message)).toContain("NOT_ALLOWED");
      expect(await orderHolds(token, ref)).toBe(false);
    });

    // 4 more in warehouse 2 — 6 + 4 = 10 in all warehouses, exactly the minimum.
    await restock(OWNER, product, ground.w2, ground.rack2, 4);

    await test.step("then: other teams can order it later, once its stock in all warehouses reaches 10", async () => {
      // The Locked mark is gone: Discover's badge says the setting alone, the role's list drops its badge.
      await discover(other, OWNER);
      const badge = other.getByTestId(`discover-lock-${product.id}`);
      await expect(badge).toHaveText(/^\s*Min 10 pcs\s*$/);
      await expect(badge).not.toHaveAttribute("data-now", "true");
      await expect(await ownListLock(page, product.code)).toContainText("Min 10 pcs");
      // The row's stock drawn (Siap 10) before the badge's absence is read.
      await expect(page.getByTestId(`product-row-${product.code}`).locator("td").nth(5)).toContainText(/\b10\b/);
      await expect(page.getByTestId(`lock-${product.code}-now`)).toHaveCount(0);

      // Ordered on the other team's form from warehouse 1 (which alone holds 6): placed.
      const ref = `NK6${OWNER.tag}L-${SUFFIX}`;
      await fillOrder(other, product, ref);
      await expect(other.getByTestId("order-create-short")).toHaveCount(0);
      const { json } = await createOrder(other);
      expect(String((json.order?.items ?? [])[0]?.productId)).toBe(product.id);
    });
    await other.close();
  });

  // ❌ The given's "marked Locked" on the owner's OWN screens at stock 0. The badge is drawn from OwnerStockByIds' row
  // (lockedByMinimumNow), and that read OMITS a product with no batch at all — "no row" reads as unknown, not 0 — so a
  // new product under its minimum shows "Min 10 pcs" with no Locked badge on My Product and on its own page, while
  // Discover (DiscoverStockByIds answers every id, total 0) says Locked and the take refuses it (the test above).
  // With 6 on a shelf the list does badge it (the test above's `regression:` step).
  test(`${OWNER.given} create product (${C8}) — its own product list and page at stock 0`, async ({ page }) => {
    test.fail(
      true,
      "❌ app bug — a new product under its minimum (stock 0) is not marked Locked on the owner's own product list or " +
        "product page: OwnerStockByIds has no row for a product with no batch, so lockedByMinimumNow gets no total " +
        "(exactly-the-reserve-stays-open names the Terkunci badge on the product list and the product's page) — " +
        "e2e_report/tester/20261129-130046-acceptance-create-product.md",
    );
    await signInAs(page, user(OWNER), PASSWORD, ground.teams[OWNER.key]);
    const { product } = await createOnForm(page, OWNER, {
      part: `Z6${SUFFIX}`,
      name: `E2E LockProd minimum own-screens ${SUFFIX}`,
      lock: { mode: "min", minimum: "10" },
    });

    await test.step("then: marked Locked", async () => {
      // My Product: the row's lock cell drawn and its stock read answered — then the badge.
      const cell = await ownListLock(page, product.code);
      await expect(cell).toContainText("Min 10 pcs");
      await expect.soft(page.getByTestId(`lock-${product.code}-now`)).toHaveText("Locked", { timeout: 2_000 });

      // The product's own page, the same.
      const stock = page.waitForResponse((res) => res.url().includes("InventoryService/OwnerStockByIds"));
      await page.goto(`/products/${product.id}`);
      await expect(page.getByTestId("product-detail-page")).toBeVisible();
      await stock;
      await expect(page.getByTestId("product-detail-lock-control")).toContainText("Min 10 pcs");
      await expect.soft(page.getByTestId("product-detail-lock-control-now")).toHaveText("Locked", { timeout: 2_000 });
    });
  });
});

// #208 — a list row carries no ✎ in a cell (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): the
// Kunci cell reads as text, and the row's ⋯ holds Change Lock (`edit-lock-<code>`), opening the same lock editor under
// the cell. The owner only (e2e tests one role).
test("selling:owner changes a product's lock from its row's ⋯ — Change Lock opens the lock editor", async ({ page }) => {
  const r = ROLES[0]!;
  await signInAs(page, user(r), PASSWORD, ground.teams[r.key]);
  const { product } = await createOnForm(page, r, {
    part: `RW${SUFFIX}`,
    name: `E2E LockProd row menu ${SUFFIX}`,
    lock: { mode: "open" },
  });
  const code = product.code;
  const cell = await ownListLock(page, code);
  await expect(cell).toContainText("Open");
  // The cell is text: no lock button on the row.
  await expect(page.getByTestId(`product-row-${code}`).getByRole("button", { name: "Change Lock" })).toHaveCount(0);

  // WHEN — the row's ⋯ → Change Lock → Always locked → Save.
  await page.getByTestId(`product-actions-${code}`).click();
  await expect(page.getByTestId(`edit-lock-${code}`)).toBeVisible();
  await page.getByTestId(`edit-lock-${code}`).click();
  const panel = page.getByTestId(`lock-${code}-panel`);
  await expect(panel).toBeVisible();
  const pill = panel.getByTestId(`lock-${code}-field-mode-always`);
  await pill.click();
  await expect(pill).toHaveAttribute("data-state", "checked");
  const answered = page.waitForResponse((res) => res.url().endsWith("/warehouse.product.v1.ProductService/ProductUpdate"));
  await panel.getByTestId(`lock-${code}-save`).click();
  const res = await answered;
  expect(res.status(), await res.text()).toBe(200);
  expect(res.request().postDataJSON().crossLocked).toBe(true);

  // The editor closes, the list stays (no record opened), and the Kunci cell reads the new lock — read again too.
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/products(\?.*)?$/);
  await expect(cell).toContainText("Always locked");
  await expect(await ownListLock(page, code)).toContainText("Always locked");
});
