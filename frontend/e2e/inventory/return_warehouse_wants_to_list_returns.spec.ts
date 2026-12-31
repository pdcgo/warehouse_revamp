import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { pickRack, pickTeam } from "../shared/pickers";

// INVENTARIS › RETUR — THE WAREHOUSE'S REAL LIST OF RETURNS (#110), END TO END on the real server. Regression only: no
// acceptance then names the Retur list (docs/acceptances/inventory/return.md), so there is no `then:` step here.
//
// Business rules (docs/business/inventory/return_decision.md):
// - the-retur-menu-is-the-warehouses-return-list — /inventories/returns lists the returns of the orders this warehouse
//   ships and of the selling teams whose return warehouse it is, from the real data; a waiting row opens the accept page.
// - the-retur-list-prototype-is-accepted (*As drawn*) — tabs Awaiting acceptance / Accepted / All, counted over the
//   filters; a row = resi + unit count, newest first, no money; a lost return leaves the list; search, Asked date,
//   seller, marketplace and courier with the tab kept in the URL; Accept only on a return addressed HERE and only for a
//   writer; *Returns to <warehouse>* and no Accept otherwise; one block per return on a phone. (Its old
//   /inventories/returns/:returnId → the list redirect is gone: that address is a return's own page again —
//   the-routes-are-back-under-inventories, hfrada's a1c33f44 merged by #389.)
// - only-the-return-warehouse-accepts-a-return (docs/business/order/context_decision.md); the-admin-team-monitors-read-only.
// - hfrada's 3a8d1755 merge (#359, docs/technical/frontend/returns_decision.md + warehouse_order_list_decision.md):
//   returns-are-handled-by-retur-not-the-order-list — the accept page is Retur's, /inventories/returns/:id/accept (the old
//   /warehouse-orders/:id/accept-return redirects there); a-retur-row-opens-the-order-terima-is-its-button +
//   a-return-has-its-own-address — EVERY row (waiting or accepted, a writer's or a monitor's, a phone's block) opens the
//   return's own page /inventories/returns/:id (the warehouse order page drawn as *Return #id*), the accept page only from a
//   button; another-warehouses-return-is-a-badge + …-explains-in-a-popover — a return going elsewhere carries a warning
//   badge with the warehouse's name alone, a click opens a popover saying why and the row stays shut;
//   retur-filters-are-the-order-lists — marketplace and courier are chips in the Filter panel, applied on Terapkan;
//   the-return-summary-is-the-restocks-five-cards — a line reads *Ordered* + its `-pcs` mark (*2 pcs*).
// - #361 (only-the-return-warehouse-accepts-a-return, one shared gate `acceptsReturnHere`): the header's Terima Retur on a
//   return's own page /inventories/returns/:id — and on the older warehouse order page /orders/:id — is offered by
//   the same test as Retur's row: a writer of the order's RETURN warehouse. The warehouse that shipped a return bound
//   elsewhere (S, on B) reads it with none; the return warehouse keeps it, also on a return it never shipped (R, on B).
// - hfrada's e2c309702 merge (#552, docs/technical/frontend/returns_decision.md): the-retur-lists-columns — no shop, no
//   *Jumlah*: the goods are the restock list's product cell (`return-list-items-<id>`, *1 product · 2 pcs*), the resi a
//   copy pill in the Shipping column (`return-list-receipt-<id>`), the status *Waiting* / *Accepted*, a return bound
//   elsewhere badged under its order id; a-return-page-folds-what-the-door-does-not-read — /inventories/returns/:id is
//   its own page (pages/return-detail) that keeps the order page's `warehouse-order-…` ids; terima-retur-is-terimas-own-body
//   — the accept page is the shared accept body (ReceiveBoxView): its lines keyed by the PRODUCT (`accept-line-<pid>`,
//   `accept-ordered-<pid>`, `accept-placement-<pid>-<n>`), `accept-ready-line-ready`, `accept-submit`.
// - hfrada's cca28d773 merge (#582, docs/technical/frontend/returns_decision.md): the-cards-count-the-returns-not-the-tabs
//   — the tabs carry no count (`return-list-tab-count-*` gone); the two cards do (`return-list-stat-waiting`,
//   `return-list-stat-late`: every return waiting here, and of those the ones past a week), following the Team filter
//   ALONE — never the tab, the search, the date or the Filter panel; a-phones-return-card-is-held-for-terima — a phone's
//   card draws no Terima: HELD (lib/useHold, a long press) it opens a sheet whose item is `return-list-accept-<id>`, and a
//   card with no act answers the hold with a toast saying why.
//
// WHO WRITES (pages/returns: `canWrite`): every warehouse role — Owner, Admin, Staff — accepts and receives; only a
// MONITOR (the admin team reading a warehouse it is not in) reads without Accept or Receive a Return.
//
// GROUND (setup, as root through the API): seller T returns to warehouse R; R and S each ship T's orders.
//   A — shipped from R, 2 units, claimed back: addressed to R (R shipped it AND is the return warehouse);
//   B — shipped from S, 3 units, claimed back: addressed to R (its return warehouse), shipped from S;
//   C — shipped from R, 1 unit, claimed back and then lost: on no tab.
// R and S are this file's own warehouses, so their lists hold only these orders — and every read is still narrowed by
// the orders' shared ref (TOKEN, `return-list-search`), since the database is shared by the whole run.

const SUFFIX = Date.now().toString().slice(-6);
const TOKEN = `RZL${SUFFIX}`;
const SELLER_NAME = `E2E RetList Seller ${SUFFIX}`;
const SELLER_CODE = `RZS${SUFFIX}`;
const R_NAME = `E2E RetList Return WH ${SUFFIX}`;
const S_NAME = `E2E RetList Ship WH ${SUFFIX}`;
const STAFF = `e2erzstaff${SUFFIX}`;
const MONITOR = `e2erzmon${SUFFIX}`;
const PASSWORD = "e2e-retur-list-1";
const RESI = { A: `RZRESIA${SUFFIX}`, B: `RZRESIB${SUFFIX}`, C: `RZRESIC${SUFFIX}` };

const WIDE = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
// MARKETPLACE_TOKOPEDIA — the Filter panel's chip is `return-list-marketplace-chip-<enum value>`.
const TOKOPEDIA = 2;

// Made in the setup, read by the tests after it — the file runs serially, in one worker.
const state = {
  seller: "",
  r: "",
  s: "",
  rRack: "",
  // The one product every order carries — the accept page keys its lines by it (terima-retur-is-terimas-own-body).
  product: "",
  a: "",
  b: "",
  c: "",
};

// An RPC as the signed-in person — the status and the JSON body.
async function call(page: Page, method: string, body: unknown) {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const bearer =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");

      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
        body: JSON.stringify(b),
      });

      return { status: res.status, body: await res.json() };
    },
    [method, body, API_URL] as const,
  );
}

// A seed call that must succeed — its JSON body.
async function ok<T = Record<string, any>>(page: Page, method: string, body: unknown): Promise<T> {
  const res = await call(page, method, body);
  expect(res.status, `${method}: ${JSON.stringify(res.body)}`).toBe(200);

  return res.body as T;
}

// One status move that must land, as `teamId`'s side of the order.
async function move(page: Page, teamId: string, orderId: string, to: string) {
  const res = await ok<{ results: { moved?: boolean; refusedReason?: string }[] }>(
    page,
    "selling.v1.OrderService/OrderStatusChange",
    { teamId, orderIds: [orderId], to },
  );
  expect(res.results[0]?.moved, `${orderId} → ${to}: ${res.results[0]?.refusedReason}`).toBe(true);
}

async function asTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

/** The Retur list, narrowed to this file's orders (and `extra` query parameters), its page landed. */
async function openList(page: Page, extra = "") {
  await page.goto(`/inventories/returns?q=${TOKEN}${extra}`);
  await expect(page.getByTestId("return-list-page")).toBeVisible();
  await expect(page.getByTestId("return-list-loading")).toHaveCount(0, { timeout: 15_000 });
}

const row = (page: Page, id: string) => page.getByTestId(`return-list-row-${id}`);

/** The rows' order ids, top to bottom. */
const rowIds = (page: Page) =>
  page
    .locator('[data-testid^="return-list-row-"]')
    .evaluateAll((els) => els.map((el) => (el.getAttribute("data-testid") ?? "").replace("return-list-row-", "")));

// the-cards-count-the-returns-not-the-tabs: the tabs carry no count any more — the two cards count every return waiting
// here, and of those the ones past a week, following the Team filter ALONE (never the tab, the search, the date or the
// Filter panel). R and S are this file's own warehouses, so the cards hold only this file's returns.
async function cards(page: Page, waiting: string, late: string) {
  await expect(page.getByTestId("return-list-stat-waiting-value")).toHaveText(waiting);
  await expect(page.getByTestId("return-list-stat-late-value")).toHaveText(late);
}

// a-phones-return-card-is-held-for-terima: a phone's card draws no button — HELD (lib/useHold: a press kept past its
// long-press time) it opens its acts, or a toast saying why it has none. Pressed until `held` shows the hold was heard,
// then let go; the click that ends a hold is swallowed, so the card opens nothing.
async function holdCard(card: Locator, held: () => Promise<void>) {
  const box = await card.boundingBox();
  expect(box, "the card is on screen").toBeTruthy();
  const at = { button: 0, clientX: box!.x + 12, clientY: box!.y + 12, isPrimary: true };
  await card.dispatchEvent("pointerdown", at);
  await held();
  await card.dispatchEvent("pointerup", at);
  await card.dispatchEvent("click", at);
}

const toast = (page: Page, text: string) => page.locator('[data-scope="toast"][data-part="root"]').filter({ hasText: text });

test.describe.configure({ mode: "serial" });

test("setup: a seller returning to warehouse R, a second warehouse S, the crew, a monitor, three returns (one lost)", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);

  state.seller = await team(SELLER_NAME, SELLER_CODE, "TEAM_TYPE_SELLING");
  const shop = (
    await ok(page, "selling.v1.ShopService/ShopCreate", {
      teamId: state.seller,
      name: `E2E RetList Shop ${SUFFIX}`,
      shopCode: `RZP${SUFFIX}`,
      marketplace: "MARKETPLACE_SHOPEE",
    })
  ).shop.id;
  await ok(page, "selling.v1.ShopService/ShopUserAdd", { teamId: state.seller, shopId: shop, userId: ROOT_USER_ID });

  state.r = await team(R_NAME, `RZR${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  state.s = await team(S_NAME, `RZW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");

  // The seller's returns come back to R, wherever they shipped from (a-team-may-pick-any-return-warehouse) — set before
  // the orders: create refuses a team with none (create-refuses-a-team-with-no-return-warehouse).
  await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: state.seller,
    warehouseId: state.r,
  });

  // STOCK FOR THE ORDERS: a rack in each warehouse, one product, a restock of 3 accepted onto each rack (paid from an
  // active account of the seller's own), and each warehouse's rate. R's rack also takes the accepted return.
  state.rRack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: state.r, code: `rz-r-${SUFFIX}` })).rack.id);
  const sRack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: state.s, code: `rz-s-${SUFFIX}` })).rack.id);
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E RetList ${SUFFIX}` })).category.id;
  const product = (
    await ok(page, "product.v1.ProductService/ProductCreate", {
      teamId: state.seller,
      productCodePart: `RZK${SUFFIX}`,
      name: "Kaos Daftar Retur",
      categoryId: category,
    })
  ).product;
  state.product = String(product.id);
  const account = (
    await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: state.seller,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E retur list restock ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `E2E-RZL-${SUFFIX}`,
      openingBalance: 0,
      openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
    })
  ).account.id;
  for (const [warehouseId, rack] of [
    [state.r, state.rRack],
    [state.s, sRack],
  ] as const) {
    const restock = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: state.seller,
      warehouseId,
      financeAccountId: account,
      items: [{ productId: product.id, productCode: product.productCode, name: "Kaos Daftar Retur", count: 3, total: 30000 }],
    });
    await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: warehouseId,
      requestId: restock.request.id,
      lines: [{ itemId: restock.request.items[0].id, receivedCount: 3, placements: [{ placementId: rack, quantity: 3 }] }],
    });
    await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: warehouseId, feePercent: 1, minFee: 0 });
  }

  // THE CREW: a STAFF member of R. THE MONITOR: an admin team's owner, a member of no warehouse.
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: state.r,
    username: STAFF,
    password: PASSWORD,
    name: STAFF,
    role: "ROLE_WAREHOUSE_STAFF",
  });
  const admin = await team(`E2E RetList Admin ${SUFFIX}`, `RZA${SUFFIX}`, "TEAM_TYPE_ADMIN");
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: admin,
    username: MONITOR,
    password: PASSWORD,
    name: MONITOR,
    role: "ROLE_ADMIN_OWNER",
  });

  // THREE ORDERS, in this order (newest first puts B above A): each walked to the courier by the warehouse that ships
  // it, then claimed back by the seller.
  for (const [key, warehouseId, quantity] of [
    ["A", state.r, 2],
    ["B", state.s, 3],
    ["C", state.r, 1],
  ] as const) {
    const placed = await ok(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-retur-list-${key}-${SUFFIX}`,
      // Every order names its courier (no-order-without-a-courier).
      shipmentChannelId: "1",
      teamId: state.seller,
      shopId: shop,
      warehouseId,
      customerName: `E2E RetList Buyer ${key} ${SUFFIX}`,
      platformTotal: 175000,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: `${TOKEN}${key}`,
      receiptCode: RESI[key],
      items: [{ productId: product.id, productCode: product.productCode, name: "Kaos Daftar Retur", quantity }],
    });
    const id = String(placed.order.id);
    state[key === "A" ? "a" : key === "B" ? "b" : "c"] = id;

    for (const to of ["ORDER_STATUS_PROCESSED", "ORDER_STATUS_PACKED", "ORDER_STATUS_SHIPPING"]) {
      await move(page, warehouseId, id, to);
    }
    await move(page, state.seller, id, "ORDER_STATUS_RETURN");
  }

  // C never arrives: the seller marks it lost (a-return-that-never-arrives-goes-lost) — it leaves the list.
  await move(page, state.seller, state.c, "ORDER_STATUS_LOST");
});

test("R's owner: both returns addressed here wait under Awaiting acceptance — resi, unit count, newest first, no money; the lost one is on no tab", async ({
  page,
}) => {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await asTeam(page, state.r);
  await page.goto("/inventories/returns");
  await expect(page.getByTestId("return-list-page")).toBeVisible();

  // The search narrows by the orders' ref and lands in the URL.
  await page.getByTestId("return-list-search").fill(TOKEN);
  await expect(page).toHaveURL(new RegExp(`[?&]q=${TOKEN}(&|$)`));

  // Waiting is the first tab. the-cards-count-the-returns-not-the-tabs: the tabs carry no count (the Accepted / All
  // counts are gone with them; each tab's rows are read below) — the waiting figure is the card's: A and B wait here
  // (C, lost, is no return), and none has waited past a week.
  await expect(page.getByTestId("return-list-tab-waiting")).toHaveAttribute("aria-selected", "true");
  await cards(page, "2", "0");

  // A (R shipped it) and B (R is its return warehouse) — newest first; C, lost, is not here.
  await expect.poll(() => rowIds(page)).toEqual([state.b, state.a]);
  await expect(row(page, state.c)).toHaveCount(0);

  for (const [id, resi, units] of [
    [state.a, RESI.A, "2"],
    [state.b, RESI.B, "3"],
  ] as const) {
    await expect(page.getByTestId(`return-list-order-${id}`)).toHaveText(`#${id}`);
    // the-retur-lists-columns: the resi is a copy pill in the Shipping column, and *Jumlah* is gone — the unit count is
    // the product cell's pieces, as the restock list says them (one product here).
    await expect(page.getByTestId(`return-list-receipt-${id}`)).toContainText(resi);
    await expect(page.getByTestId(`return-list-items-${id}`)).toContainText(`1 product · ${units} pcs`);
    await expect(page.getByTestId(`return-list-qty-${id}`)).toHaveCount(0);
    await expect(page.getByTestId(`return-list-seller-${id}`)).toContainText(SELLER_NAME);
    // the-retur-lists-columns: the status is *Waiting* or *Accepted* (was *Awaiting acceptance*).
    await expect(page.getByTestId(`return-list-state-${id}`)).toHaveText("Waiting");
    // When the return was asked is filled (date_field ENTERED_RETURN), not the "—" of an empty date.
    await expect(page.getByTestId(`return-list-asked-${id}`)).toBeVisible();
    // Addressed here: no "Returns to …", and the Accept is offered.
    await expect(page.getByTestId(`return-list-goes-to-${id}`)).toHaveCount(0);
    await expect(page.getByTestId(`return-list-accept-${id}`)).toBeVisible();
    // The Accepted column is the Accepted / All tabs' only.
    await expect(page.getByTestId(`return-list-accepted-${id}`)).toHaveCount(0);
  }

  // No money anywhere on the list (a-warehouse-sees-no-seller-money): the orders' Rp 175.000 is not drawn.
  await expect(page.getByTestId("return-list-page")).not.toContainText("Rp");
  await expect(page.getByTestId("return-list-page")).not.toContainText("175.000");

  // All: the same two — the lost return is on no tab.
  await page.getByTestId("return-list-tab-all").click();
  await expect(page).toHaveURL(/[?&]state=all(&|$)/);
  await expect.poll(() => rowIds(page)).toEqual([state.b, state.a]);
  await expect(row(page, state.c)).toHaveCount(0);

  // Receive a Return (the receive dialog) is in the header.
  await page.getByTestId("return-list-receive").click();
  await expect(page.getByTestId("receive-return-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("receive-return-dialog")).toBeHidden();
});

test("R's owner: Accept opens the accept page with the list's address; accepted, the return moves to Accepted and its row opens the return's page", async ({
  page,
}) => {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await asTeam(page, state.r);
  await openList(page);
  await expect(row(page, state.a)).toBeVisible();

  // A WAITING row opens the return's own page, not the accept (a-retur-row-opens-the-order-terima-is-its-button,
  // a-return-has-its-own-address) — its Back comes home to the same narrowed list.
  await row(page, state.a).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/returns/${state.a}$`));
  await expect(page.getByTestId("warehouse-order-page")).toBeVisible();
  await expect(page.getByTestId("warehouse-order-title")).toContainText("Return");
  await expect(page.getByTestId("warehouse-order-title")).toContainText(`#${state.a}`);
  await expect(page.getByTestId("warehouse-order-accept-return")).toBeVisible();
  await page.getByTestId("warehouse-order-back").click();
  await expect(page).toHaveURL(new RegExp(`/inventories/returns\\?q=${TOKEN}$`));

  // Accept — a button — opens Retur's accept page (returns-are-handled-by-retur-not-the-order-list).
  await page.getByTestId(`return-list-accept-${state.a}`).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/returns/${state.a}/accept$`));

  // A whole parcel: both units good, onto R's rack. The line reads Ordered and its pcs mark
  // (the-return-accept-is-accept-deliverys: *Dipesan [N pcs]*). terima-retur-is-terimas-own-body: the shared accept
  // body's line, keyed by the PRODUCT — it opens whole, so only the rack is asked; ready = the body's ready line.
  await expect(page.getByTestId(`accept-ordered-${state.product}`)).toContainText("Ordered");
  await expect(page.getByTestId(`accept-ordered-${state.product}-pcs`)).toHaveText("2 pcs");
  await pickRack(page.getByTestId(`accept-placement-${state.product}-0`), state.rRack);
  await expect(page.getByTestId("accept-ready-line-ready")).toBeVisible();
  await page.getByTestId("accept-submit").click();
  await page.getByTestId("confirm-action").click();

  // The accept comes back to the list it was opened from — the same narrowed address.
  await expect(page).toHaveURL(new RegExp(`/inventories/returns\\?q=${TOKEN}$`));
  await expect(page.getByTestId("return-list-tab-waiting")).toHaveAttribute("aria-selected", "true");

  // The waiting card moves: one waiting (B) — the accepted A has left it (the-cards-count-the-returns-not-the-tabs: no
  // tab counts; the Accepted tab's rows are read below).
  await cards(page, "1", "0");
  await expect.poll(() => rowIds(page)).toEqual([state.b]);

  // Accepted: A, with when it was accepted, the tab's state, no Accept.
  await page.getByTestId("return-list-tab-accepted").click();
  await expect(page).toHaveURL(/[?&]state=accepted(&|$)/);
  await expect.poll(() => rowIds(page)).toEqual([state.a]);
  await expect(page.getByTestId(`return-list-state-${state.a}`)).toContainText("Accepted");
  await expect(page.getByTestId(`return-list-accepted-${state.a}`)).toBeVisible();
  await expect(page.getByTestId(`return-list-accept-${state.a}`)).toHaveCount(0);

  // An accepted row opens the return's own page too (a-return-has-its-own-address) — the warehouse order page drawn as
  // the return's, its Retur section saying it is accepted.
  await row(page, state.a).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/returns/${state.a}$`));
  await expect(page.getByTestId("warehouse-order-page")).toBeVisible();
  await expect(page.getByTestId("warehouse-order-return")).toHaveAttribute("data-state", "accepted");
  await expect(page.getByTestId("warehouse-order-accept-return")).toHaveCount(0);
});

test("S's crew: the return it shipped back to R carries R's badge with no Accept; the badge explains, its row opens the return's page, the accept address refuses", async ({
  page,
}) => {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await asTeam(page, state.s);
  await openList(page);

  // Only B is S's (it shipped it); A and C never were — the waiting card counts it alone
  // (the-cards-count-the-returns-not-the-tabs: no tab counts).
  await cards(page, "1", "0");
  await expect.poll(() => rowIds(page)).toEqual([state.b]);
  // the-retur-lists-columns: the resi in the Shipping column's copy pill; the units in the product cell (no *Jumlah*).
  await expect(page.getByTestId(`return-list-receipt-${state.b}`)).toContainText(RESI.B);
  await expect(page.getByTestId(`return-list-items-${state.b}`)).toContainText("1 product · 3 pcs");
  await expect(page.getByTestId(`return-list-accept-${state.b}`)).toHaveCount(0);

  // The badge: the return warehouse's name alone, its accessible name *Sent to R* (another-warehouses-return-is-a-badge,
  // …-explains-in-a-popover). A click opens the popover saying why — and the row stays shut.
  const badge = page.getByTestId(`return-list-goes-to-${state.b}`);
  await expect(badge).toHaveText(R_NAME);
  await expect(badge).toHaveAccessibleName(`Sent to ${R_NAME}`);
  await badge.click();
  const why = page.getByTestId(`return-list-goes-to-${state.b}-why`);
  await expect(why).toBeVisible();
  await expect(why).toContainText(`Sent to ${R_NAME}`);
  await expect(why).toContainText(`only ${R_NAME} can accept it`);
  await expect(page).toHaveURL(new RegExp(`/inventories/returns\\?q=${TOKEN}$`));
  await page.keyboard.press("Escape");
  await expect(why).toBeHidden();

  // The row opens the return's own page; its Back returns to the same list.
  await row(page, state.b).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/returns/${state.b}$`));
  await expect(page.getByTestId("warehouse-order-page")).toBeVisible();
  // #361: S SHIPPED B but B goes back to R — the return's page offers S no Terima Retur (neither the header's nor its
  // sticky copy), as Retur's row offers no Accept (only-the-return-warehouse-accepts-a-return). The title reading
  // *Return #B* proves the order has loaded before the absence is read.
  await expect(page.getByTestId("warehouse-order-title")).toContainText("Return");
  await expect(page.getByTestId("warehouse-order-title")).toContainText(`#${state.b}`);
  await expect(page.locator('[data-testid^="warehouse-order-accept-return"]')).toHaveCount(0);
  await page.getByTestId("warehouse-order-back").click();
  await expect(page).toHaveURL(new RegExp(`/inventories/returns\\?q=${TOKEN}$`));
  await expect(row(page, state.b)).toBeVisible();

  // #361: the older warehouse order page /orders/:id (the crew that shipped an order reads it there) asks the
  // same gate — no Accept Return for S on B either.
  await page.goto(`/orders/${state.b}`);
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
  await expect(page.getByTestId("order-detail-title")).toContainText(`#${state.b}`);
  await expect(page.getByTestId("order-accept-return")).toHaveCount(0);

  // The accept page, reached by its address, says where the parcel goes and offers no Accept
  // (only-the-return-warehouse-accepts-a-return).
  await page.goto(`/inventories/returns/${state.b}/accept`);
  await expect(page.getByTestId("return-accept-refused-title")).toHaveText(`This return goes to ${R_NAME}`);
  // terima-retur-is-terimas-own-body: Terima is the shared body's `accept-submit` — and the refusal draws no body.
  await expect(page.getByTestId("accept-submit")).toHaveCount(0);
});

test("R's staff: a writer — Accept on the return waiting here, and Receive a Return", async ({ page }) => {
  await signIn(page, STAFF, PASSWORD);
  await asTeam(page, state.r);
  await openList(page);

  await expect.poll(() => rowIds(page)).toEqual([state.b]);
  await expect(page.getByTestId(`return-list-accept-${state.b}`)).toBeVisible();
  await expect(page.getByTestId("return-list-receive")).toBeVisible();

  // #361: R is B's return warehouse though S shipped it — its own page offers R's writer Terima Retur (the gate asks the
  // RETURN warehouse, never the shipper; only-the-return-warehouse-accepts-a-return).
  await row(page, state.b).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/returns/${state.b}$`));
  await expect(page.getByTestId("warehouse-order-title")).toContainText(`#${state.b}`);
  await expect(page.getByTestId("warehouse-order-accept-return")).toBeVisible();
});

test("Monitor: the admin team reads R's returns with no Accept and no Receive a Return; a waiting row opens the return's page", async ({
  page,
}) => {
  await signIn(page, MONITOR, PASSWORD);
  await asTeam(page, state.r);
  await openList(page, "&state=all");

  await expect.poll(() => rowIds(page)).toEqual([state.b, state.a]);
  await expect(page.getByTestId(`return-list-accept-${state.b}`)).toHaveCount(0);
  await expect(page.locator('[data-testid^="return-list-accept-"]')).toHaveCount(0);
  await expect(page.getByTestId("return-list-receive")).toHaveCount(0);

  // Every row opens the return's own page — for a monitor too, and its page offers no Terima Retur (a write).
  await row(page, state.b).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/returns/${state.b}$`));
  await expect(page.getByTestId("warehouse-order-page")).toBeVisible();
  await expect(page.getByTestId("warehouse-order-accept-return")).toHaveCount(0);
});

test("A selling team has no Retur list: the page says it is a warehouse's", async ({ page }) => {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await asTeam(page, state.seller);
  await page.goto("/inventories/returns");

  await expect(page.getByTestId("returns-not-warehouse")).toBeVisible();
  await expect(page.getByTestId("return-list-page")).toHaveCount(0);
});

test("The tab, the search and the seller survive a reload; a marketplace of none empties it, Clear filters brings it back", async ({
  page,
}) => {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await asTeam(page, state.r);
  await page.goto("/inventories/returns");
  await expect(page.getByTestId("return-list-page")).toBeVisible();

  await page.getByTestId("return-list-search").fill(TOKEN);
  await page.getByTestId("return-list-tab-all").click();
  await pickTeam(page, page.getByTestId("return-list-team-filter"), SELLER_CODE);

  await expect(page).toHaveURL(new RegExp(`[?&]q=${TOKEN}(&|$)`));
  await expect(page).toHaveURL(/[?&]state=all(&|$)/);
  await expect(page).toHaveURL(new RegExp(`[?&]team=${state.seller}(&|$)`));
  await expect.poll(() => rowIds(page)).toEqual([state.b, state.a]);

  // THE RELOAD keeps all three: the box, the tab, the picked seller — and the list they narrow.
  await page.reload();
  await expect(page.getByTestId("return-list-page")).toBeVisible();
  await expect(page.getByTestId("return-list-search")).toHaveValue(TOKEN);
  await expect(page.getByTestId("return-list-tab-all")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("return-list-team-filter").getByTestId("team-select-selected")).toContainText(SELLER_NAME);
  // the-cards-count-the-returns-not-the-tabs: the cards follow the picked seller — its one return waiting (B).
  await cards(page, "1", "0");
  await expect.poll(() => rowIds(page)).toEqual([state.b, state.a]);

  // A marketplace none of them came from: on a desktop it is a chip in the Filter panel, a draft until Terapkan
  // (retur-filters-are-the-order-lists) — then the list empties; the cards do not (the-cards-count-the-returns-not-the-tabs:
  // what the warehouse owes does not shrink with the panel — only the team narrows them).
  const bar = "return-list-filters";
  await page.getByTestId(`${bar}-open`).click();
  const panel = page.getByTestId(`${bar}-sheet`);
  await expect(panel.getByTestId("return-list-marketplace-filter")).toBeVisible();
  await panel.getByTestId(`return-list-marketplace-chip-${TOKOPEDIA}`).click();
  await expect(panel.getByTestId(`return-list-marketplace-chip-${TOKOPEDIA}`)).toHaveAttribute("aria-pressed", "true");
  await expect(page).not.toHaveURL(/[?&]marketplace=/);
  await panel.getByTestId(`${bar}-apply`).click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/[?&]marketplace=/);
  await expect(page.getByTestId(`${bar}-applied-marketplace`)).toContainText("Tokopedia");
  await expect(page.getByTestId(`${bar}-count`)).toHaveText("1");
  await expect(page.getByTestId("return-list-empty")).toBeVisible();
  await expect(page.locator('[data-testid^="return-list-row-"]')).toHaveCount(0);
  await cards(page, "1", "0");

  // Clear filters: every filter goes, the tab stays.
  await page.getByTestId("return-list-filters-clear").click();
  await expect(page).not.toHaveURL(/[?&](q|team|marketplace)=/);
  await expect(page.getByTestId("return-list-tab-all")).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => rowIds(page)).toEqual([state.b, state.a]);
});

test("Phone: one block per return — Accept on the waiting one, the accepted one dated; Receive a Return in the header", async ({
  page,
}) => {
  // Signed in wide (the phone shell has no `current-user`), then the phone.
  await page.setViewportSize(WIDE);
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await asTeam(page, state.r);
  await page.setViewportSize(PHONE);
  await openList(page, "&state=all");

  const blocks = page.locator('[data-testid^="return-list-block-"]');
  await expect(blocks).toHaveCount(2);
  await expect(page.getByTestId("return-list-table")).toHaveCount(0);
  await expect(page.locator('[data-testid^="return-list-row-"]')).toHaveCount(0);

  const blockB = page.getByTestId(`return-list-block-${state.b}`);
  await expect(blockB.getByTestId(`return-list-qty-${state.b}`)).toContainText("3");
  await expect(blockB).toContainText(RESI.B);
  // a-phones-return-card-is-held-for-terima: the card draws no Terima — a line over the cards says a hold opens it, and
  // HELD, B (waiting here) opens a sheet whose item is its Accept (the sheet is a portal: read from the page).
  await expect(blockB.getByTestId(`return-list-accept-${state.b}`)).toHaveCount(0);
  await expect(page.getByTestId("return-list-hold-hint")).toBeVisible();
  const sheetB = page.getByTestId(`return-list-row-menu-${state.b}`);
  await holdCard(blockB, () => expect(sheetB).toBeVisible());
  await expect(sheetB.getByTestId(`return-list-accept-${state.b}`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheetB).toBeHidden();
  // The click that ended the hold was swallowed: the card did not open the return.
  await expect(page).toHaveURL(/\/inventories\/returns\?/);

  const blockA = page.getByTestId(`return-list-block-${state.a}`);
  await expect(blockA.getByTestId(`return-list-accepted-${state.a}`)).toBeVisible();
  await expect(blockA.getByTestId(`return-list-qty-${state.a}`)).toContainText("2");
  await expect(blockA).toContainText(RESI.A);
  // a-phones-return-card-is-held-for-terima: A, accepted, offers no Accept — HELD, it answers with a toast saying why,
  // and no sheet.
  const noAct = toast(page, `No actions for return #${state.a}`);
  await holdCard(blockA, () => expect(noAct).toBeVisible());
  await expect(noAct).toContainText("It is already accepted.");
  await expect(page.getByTestId(`return-list-row-menu-${state.a}`)).toHaveCount(0);
  await expect(page.getByTestId(`return-list-accept-${state.a}`)).toHaveCount(0);
  // The toast lies over the list's last card (a-toast-can-be-closed): closed by its ×.
  await noAct.locator('[data-part="close-trigger"]').click();
  await expect(noAct).toHaveCount(0);

  await expect(page.getByTestId("return-list-receive")).toBeVisible();

  // The accepted block opens the return's own page too (a-return-has-its-own-address).
  await blockA.getByTestId(`return-list-order-${state.a}`).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/returns/${state.a}$`));
});
