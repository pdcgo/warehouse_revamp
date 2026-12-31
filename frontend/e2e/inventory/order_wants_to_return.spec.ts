import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { readyAt } from "../shared/restock_helpers";
import { pickRack } from "../shared/pickers";

// ── return order — the checks behind docs/acceptances/inventory/order.md (## return) ─────────────────────────────────────
//
// return order's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the checks for
// its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows' statuses are the
// owner's, set by hand — never by this file.
//
// Checks, each as ONE role (an e2e given runs as its role cell — e2e-tests-one-role; who else may act is proven by the
// Go acceptance tests):
// - doc 101 (e2e) as selling:owner — its test also reads doc 102's thens (return warehouse sees order return, return
//   recorded in analytic metric, return can be accepted);
// - doc 106 (e2e) as warehouse:owner — its test also reads doc 107's thens (selling team sees order return, stock
//   unchanged until the return is accepted, return can be accepted) and keeps its `regression:` step.
// Removed: selling:admin / selling:cs of doc 101 and warehouse:admin / warehouse:staff of doc 106; the per-role tests of
// `(status: shipping · 1 order)` = doc 103, `(status: problem · 1 order)` = doc 104, `(status: completed · 1 order)` =
// doc 105 and `(status: picked · 1 order)` = doc 108 — proven by selling_v1/order_acceptance_test.go ›
// _103_ReturnAShippingOrder, _104_ReturnAProblemOrder, _105_ReturnACompletedOrder, _108_APickedOrderCannotBeReturned —
// with their orders, shops and users. Regression kept: the warehouse's Receive a Return on a packed order.
// Seed words: doc 101 — Selling 1 = seller A (the E2E "Return Seller A"), Warehouse 1 = warehouse R (the E2E "Return
// Back WH", its return warehouse; seller A ships from S), Shop 1 = the E2E "Retur Shop", Product 1 = Sabun Retur ·
// doc 106 — Selling 1 = seller B (the E2E "Return Seller B"), Warehouse 1 = warehouse S (the E2E "Return Ship WH", which
// ships the parcel and is seller B's return warehouse), Product 1 = Sampo Retur, Rack 1 = S's rack (`rn-s-…`).
//
// #183 (2026-12-01): the order status `picked` is now `packed` — Packed / Dikemas on screen, ORDER_STATUS_PACKED, the
// warehouse step and tab `packed` (docs/business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too).
// The regression's packed order is the acceptance rows' *picked*.
//
// Business rules (docs/business/order/context_decision.md):
// - a-forced-return-follows-the-status-move: a return leaves `shipping`, `shipped`, `problem` or `completed` — never
//   `pending`, `processed` or `picked` (the goods never left) and never an end status. Customer service claims it back,
//   or the warehouse forces it; both are the plain move to `return`.
// - the seller's action table (features/orders/rowActions.ts, every-allowed-move-has-a-button): Return Goods on
//   `shipping`, `shipped`, `problem` and `completed`, behind a confirm.
// - a-return-is-received-by-search-then-forced: the shipping warehouse's crew receives a parcel whose return nobody has
//   claimed — Receive a Return, the label scanned, Force Return, confirmed, then straight on to Accept Return.
// - a-return-may-land-in-another-warehouse + only-the-return-warehouse-accepts-a-return: the return goes to the selling
//   team's CONFIGURED return warehouse — that warehouse reads the order once it is in `return`, and only it accepts.
// - returns-are-handled-by-retur-not-the-order-list (hfrada's 3a8d1755, #359 — it narrows
//   the-warehouse-list-has-a-returns-tab, docs/technical/frontend/warehouse_order_list_decision.md): a warehouse's
//   returns are listed, received and accepted on Inventaris › Retur (/inventories/returns) — its Awaiting acceptance tab
//   lists the returns addressed to it, its header carries Receive a Return (`return-list-receive`), and the accept page is
//   Retur's (/inventories/returns/<id>/accept). The order list has no Retur tab and no Receive a Return any more.
// - the return metric: metrics/orders/return_created counts each order on its move to `return`.
//
// Each given runs in its own browser session, on an order of its own. A then seen by the other team is read by one role
// there: the return warehouse's crew (warehouse:staff), the selling team's owner (selling:owner).
//
// The WHENs:
// - selling — customer service works down Orders › Shipped: the order's row (the list narrowed by its Order ID), its row
//   menu, Return Goods, confirmed. (The order page's own Return Goods button is pressed by orders.spec's return test.)
// - warehouse — the parcel is in the crew's hands before anyone claimed it back: Retur › Receive a Return (Barang
//   Masuk › Retur — the order list has no Receive a Return since hfrada's 3a8d1755), Input Manual pressed (the dialog
//   opens listening with no field since hfrada's cca28d773 — terima-retur-answers-with-one-card), the label's resi typed
//   and Enter, the found order's Force Return, confirmed — which opens Retur's accept page.
//
// How each then is read:
// - `status changed from <s> to return` — the order's own record says ORDER_STATUS_RETURN; on the seller's Orders it has
//   left the <s> tab and stands on the Return tab with the Return badge (order-status-11). For the warehouse's return: the
//   record, and the order on the warehouse's own Retur list (Awaiting acceptance) with the badge.
// - `return recorded in order timeline` — ONE "Return started" step (order-timeline-return), from the side that returned
//   it, naming its user — on the page that side reads (the seller's order page; the crew's order page, Timeline tab) — and
//   the record's timeline has ONE return row, from that side, by that user.
// - `return warehouse sees order return` — the configured return warehouse (NOT the one that shipped it): its crew finds
//   the order on its Retur list (Awaiting acceptance) with the Return badge, opens it with the badge, and reads it as
//   ORDER_STATUS_RETURN.
// - `selling team sees order return` — selling:owner: the order page's stepper at Return with the badge, one "Return
//   started" step from the Warehouse, and the order on Orders › Return.
// - `return recorded in analytic metric` — Analytic › Return created, last 7 days, by shop, seller A's shop (its only
//   returned order): 1. The figure lands on a fold, so it is re-read until it does.
// - `return can be accepted` — the return warehouse's crew: the order's page (/warehouse-orders/<id>/detail) offers
//   Accept Return, Retur's accept page (/inventories/returns/<id>/accept) opens
//   on the order's line, the unit goes onto the warehouse's rack, Accept is confirmed, and the order reads
//   ORDER_STATUS_RETURN_COMPLETED. (What the accept itself records — stock, history, metric — is accept return's spec.)
// - `stock unchanged until the return is accepted` — a forced return has no stock effect, the units move at the accept
//   (docs/business/inventory/return_decision.md, a-forced-return-follows-the-status-move; only the accept moves stock,
//   both-cs-and-the-warehouse-can-return-an-order). The two figures the accept moves, read before the WHEN and twice
//   after the return (seconds apart, once its other thens are read): seller B's product on S's rack, as the warehouse
//   owner reads the rack's page, and seller B's Ready of it at S, as its owner reads it (the restock form's picker, as
//   restock's specs read it) — both as before. A `regression:` step after the accept reads them one up, so the reads see
//   a move.
//
// GROUND (beforeAll, as root, through the API):
// - SELLER A, with a selling:owner user and one shop (its one shipped order — so the shop counts ONE return), root on
//   it. It ships from warehouse S and RETURNS TO warehouse R (a second building, with a rack and a warehouse:staff user).
// - SELLER B, with a selling:owner user and one shop: it ships from S and returns to S — the warehouse that holds the
//   parcel is the one that accepts it. S has a warehouse:owner user, a warehouse:staff user (the regression's crew) and
//   a rack.
// - One product per seller, its units accepted onto S's rack. Orders of 1 unit, walked to their given by the warehouse
//   (processed → packed → shipping) and the seller (→ shipped): seller A's one shipped; seller B's one shipped and one
//   packed (the regression). Seeded in beforeAll so a worker restarted after a failure seeds its own.

const RPC = "/warehouse.selling.v1.OrderService";
const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-return-pass-1";
const PRODUCT_A = `Sabun Retur ${SUFFIX}`;
const PRODUCT_B = `Sampo Retur ${SUFFIX}`;
const STOCK_A = 20;
const STOCK_B = 6;

// The one role each e2e given runs as (the warehouse:staff of S only drives the regression test).
const SELLING_OWNER = { key: "own", role: "ROLE_SELLING_OWNER", label: "selling:owner" } as const;
const WAREHOUSE_OWNER = { key: "whown", role: "ROLE_WAREHOUSE_OWNER", label: "warehouse:owner" } as const;

const userOf = (key: string) => `e2ern${key}${SUFFIX}`;
const nameOf = (key: string) => `Return ${key} ${SUFFIX}`;
const S_CODE = `RNS${SUFFIX}`; // warehouse S's team code — what the restock form's warehouse picker finds it by
const RC_USER = `e2ernrc${SUFFIX}`; // the return warehouse's crew
const B_OWNER = `e2ernbo${SUFFIX}`; // seller B's owner
// The marketplace's Order ID and the label's resi — both carry the run's suffix (a repeat within a team is refused).
const refOf = (slot: string) => `RN${SUFFIX}${slot.toUpperCase()}`;
const resiOf = (slot: string) => `JR${SUFFIX}${slot.toUpperCase()}`;

const ground = {
  sellerA: "",
  sellerB: "",
  ship: "", // warehouse S — ships every order; seller B's return warehouse
  ret: "", // warehouse R — seller A's return warehouse
  shipRack: "",
  retRack: "",
  shop: "", // seller A's shop
  shopB: "",
  // seller B's product (its units on S's rack) — what a warehouse's return would move at the accept
  productB: "",
  codeB: "",
  // slot → order id / its one item's id
  orders: {} as Record<string, string>,
  items: {} as Record<string, string>,
  // order id → its one line's product id — Terima Retur's shared accept body keys its lines by the product
  // (terima-retur-is-terimas-own-body)
  products: {} as Record<string, string>,
  // user key → user id
  users: {} as Record<string, string>,
};

// ── the session ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// An RPC as the signed-in person — the status and the JSON body, never thrown.
async function call(page: Page, method: string, body: unknown) {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");

      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });
      const text = await res.text();
      let json: any = {};
      try {
        json = JSON.parse(text);
      } catch {
        json = { raw: text };
      }

      return { status: res.status, body: json };
    },
    [method, body, API_URL] as const,
  );
}

// A call that must succeed — its JSON body.
async function ok<T = any>(page: Page, method: string, body: unknown): Promise<T> {
  const res = await call(page, method, body);
  expect(res.status, `${method}: ${JSON.stringify(res.body)}`).toBe(200);

  return res.body as T;
}

type MoveResult = { orderId?: string; moved?: boolean; refusedReason?: string };

async function tryMove(page: Page, teamId: string, orderId: string, to: string): Promise<MoveResult> {
  const res = await ok<{ results: MoveResult[] }>(page, "selling.v1.OrderService/OrderStatusChange", {
    teamId,
    orderIds: [orderId],
    to: `ORDER_STATUS_${to}`,
  });

  return res.results[0] ?? {};
}

async function move(page: Page, teamId: string, orderId: string, to: string) {
  const res = await tryMove(page, teamId, orderId, to);
  expect(res.moved, `${orderId} → ${to}: ${res.refusedReason}`).toBe(true);
}

// Work in the given team: the active team is per tab, in sessionStorage (TeamContext).
async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

// Retur › Receive a Return — a full-size button in Retur's header (returns-are-handled-by-retur-not-the-order-list,
// retur-header-actions-are-full-size; the order list's ⋯ no longer carries it since hfrada's 3a8d1755); the dialog opens.
async function openReceiveReturn(page: Page) {
  await page.goto("/inventories/returns");
  await expect(page.getByTestId("return-list-page")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("return-list-receive").click();
  await expect(page.getByTestId("receive-return-dialog")).toBeVisible();
}

// The label's resi typed in Receive a Return. terima-retur-answers-with-one-card: the dialog opens LISTENING with no
// field — Input Manual is a button that brings the field; Enter searches and folds the field back to its button.
async function searchReceiveReturn(page: Page, code: string) {
  await page.getByTestId("receive-return-manual").click();
  const input = page.getByTestId("receive-return-input");
  await input.fill(code);
  await input.press("Enter");
  await expect(input).toHaveCount(0);
  await expect(page.getByTestId("receive-return-manual")).toBeVisible();
}

// A person on a page of their own (a fresh context: the form sign-in), working in `teamId`.
async function pageAs(browser: Browser, username: string, teamId: string): Promise<Page> {
  const p = await browser.newPage();
  await signIn(p, username, PASSWORD);
  await useTeam(p, teamId);

  return p;
}

type OrderRecord = {
  status: string;
  timelineLogs?: { status?: string; from?: string; actorId?: string; note?: string }[];
};

// The order as the server keeps it, read in `teamId` (the seller's, or a warehouse's).
async function orderOf(page: Page, orderId: string, teamId: string): Promise<OrderRecord> {
  return (await ok(page, "selling.v1.OrderService/OrderDetail", { teamId, orderId })).order as OrderRecord;
}

// The seller's Orders on one status tab, narrowed by the order's Order ID — the list has drawn its answer (rows or the
// empty state) once this returns.
async function openOrdersTab(page: Page, status: string, ref: string) {
  await page.goto(`/orders?status=${status}&q=${ref}`);
  await expect(page.getByTestId(`orders-tab-${status}`)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("orders-table").or(page.getByTestId("orders-empty")).first()).toBeVisible({ timeout: 15_000 });
}

// THE SELLING WHEN — Orders › <tab>, the order's row menu, Return Goods, confirmed. Returns the OrderStatusChange sent.
async function returnGoods(page: Page, orderId: string, ref: string, tab: string) {
  await openOrdersTab(page, tab, ref);
  await expect(page.getByTestId(`order-row-${orderId}`)).toBeVisible({ timeout: 15_000 });
  await page.getByTestId(`order-actions-${orderId}`).click();
  const item = page.getByTestId(`order-returnGoods-${orderId}`);
  await expect(item).toBeVisible();
  await expect.soft(item).toContainText("Return Goods");
  await item.click();

  // Destructive — it confirms first, and nothing moves until it is confirmed.
  const confirm = page.getByTestId("confirm-action");
  await expect(confirm).toBeVisible();
  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderStatusChange`)),
    confirm.click(),
  ]);
  expect(answer.status(), await answer.text()).toBe(200);
  const body = (await answer.json()) as { results: MoveResult[] };
  expect(body.results[0]?.moved, `return #${orderId}: ${body.results[0]?.refusedReason}`).toBe(true);

  return JSON.parse(answer.request().postData() ?? "{}") as { orderIds?: string[]; to?: string };
}

// `return can be accepted` — the return warehouse's crew on `p` (working in `warehouse`, whose rack is `rack`): the
// order's page (/warehouse-orders/<id>/detail — since #238 the pick page carries no order act) offers Accept Return,
// Retur's accept page (/inventories/returns/<id>/accept since hfrada's 3a8d1755) takes the one unit onto the rack, and the
// order is accepted — the accept going back to the order's page.
async function acceptReturn(p: Page, orderId: string, warehouse: string, rack: string) {
  await p.goto(`/warehouse-orders/${orderId}/detail`);
  const accept = p.getByTestId("warehouse-order-accept-return");
  await expect(accept).toBeVisible({ timeout: 15_000 });
  await accept.click();
  await expect(p).toHaveURL(new RegExp(`/inventories/returns/${orderId}/accept$`));

  const pid = ground.products[orderId]!;
  // terima-retur-is-terimas-own-body: Terima Retur is the shared accept body — its line keyed by the PRODUCT; it opens
  // whole (the one unit back and good), so only the rack is asked, and the body's ready line says it is done.
  await expect(p.getByTestId(`accept-line-${pid}`)).toBeVisible({ timeout: 15_000 });
  await expect.soft(p.getByTestId("return-accept-refused")).toHaveCount(0);
  await pickRack(p.getByTestId(`accept-placement-${pid}-0`), rack);
  await expect(p.getByTestId("accept-ready-line-ready")).toBeVisible();

  await p.getByTestId("accept-submit").click();
  const [answer] = await Promise.all([
    p.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderReturnAccept`)),
    p.getByTestId("confirm-action").click(),
  ]);
  expect(answer.status(), await answer.text()).toBe(200);
  await expect.soft(p).toHaveURL(new RegExp(`/warehouse-orders/${orderId}/detail$`));
  expect.soft((await orderOf(p, orderId, warehouse)).status, "the order once accepted").toBe("ORDER_STATUS_RETURN_COMPLETED");
}

// ── the ground ──────────────────────────────────────────────────────────────────────────────────────────────────────────

// The stock a return of seller B's would move at its accept: the product on S's rack, as the crew on `crew` reads the
// rack's page, and seller B's Ready of it at S, as its owner on `seller` reads it. Each read waits for its figure
// (the picker shows an em dash until Ready is known — a different claim from 0).
async function stockOfB(crew: Page, seller: Page) {
  await crew.goto(`/inventories/racks/${ground.shipRack}`);
  await expect(crew.getByTestId("rack-detail-stock")).toBeVisible({ timeout: 15_000 });
  const onRack = crew.getByTestId("rack-detail-stock").getByTestId(`rack-stock-onhand-${ground.productB}`);
  await expect(onRack).toHaveText(/^\d+$/, { timeout: 15_000 });

  // A cold picker under a busy run can keep its Ready at "—" past 15 s (12-01 full run, 6 workers): read it again on a
  // fresh form rather than wait out one load — the figure, once known, is what the check compares.
  let ready = await readyAt(seller, S_CODE, ground.codeB);
  let tries = 0;
  await expect(async () => {
    if (tries++ > 0) ready = await readyAt(seller, S_CODE, ground.codeB);
    await expect(ready).toHaveText(/^\d+$/, { timeout: 15_000 });
  }).toPass({ timeout: 60_000 });

  return { rack: Number(await onRack.textContent()), ready: Number(await ready.textContent()) };
}

async function seed(browser: Browser) {
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.sellerA = await team(`E2E Return Seller A ${SUFFIX}`, `RNA${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.sellerB = await team(`E2E Return Seller B ${SUFFIX}`, `RNB${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.ship = await team(`E2E Return Ship WH ${SUFFIX}`, S_CODE, "TEAM_TYPE_WAREHOUSE");
  ground.ret = await team(`E2E Return Back WH ${SUFFIX}`, `RNR${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");

  // Seller A's returns go to the OTHER building; seller B's come back to the one that ships.
  await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.sellerA,
    warehouseId: ground.ret,
  });
  await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.sellerB,
    warehouseId: ground.ship,
  });
  await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.ship, feePercent: 1, minFee: 0 });

  const user = async (teamId: string, key: string, username: string, role: string) => {
    const made = await ok(page, "user.v1.UserService/CreateUser", {
      teamId,
      username,
      password: PASSWORD,
      name: nameOf(key),
      role,
    });
    ground.users[key] = String(made.user.id);
  };
  await user(ground.sellerA, SELLING_OWNER.key, userOf(SELLING_OWNER.key), SELLING_OWNER.role);
  await user(ground.ship, WAREHOUSE_OWNER.key, userOf(WAREHOUSE_OWNER.key), WAREHOUSE_OWNER.role);
  await user(ground.ship, "whstf", userOf("whstf"), "ROLE_WAREHOUSE_STAFF"); // the regression's crew
  await user(ground.ret, "rc", RC_USER, "ROLE_WAREHOUSE_STAFF");
  await user(ground.sellerB, "bo", B_OWNER, "ROLE_SELLING_OWNER");

  const shop = async (teamId: string, name: string, shopCode: string) => {
    const id = String(
      (await ok(page, "selling.v1.ShopService/ShopCreate", { teamId, name, shopCode, marketplace: "MARKETPLACE_SHOPEE" })).shop
        .id,
    );
    // Root on it — the first grant is the shop's primary CS.
    await ok(page, "selling.v1.ShopService/ShopUserAdd", { teamId, shopId: id, userId: ROOT_USER_ID });

    return id;
  };
  ground.shop = await shop(ground.sellerA, `E2E Retur Shop ${SUFFIX}`, `RNP${SUFFIX}`);
  ground.shopB = await shop(ground.sellerB, `E2E Retur Shop B ${SUFFIX}`, `RNQ${SUFFIX}`);

  ground.shipRack = String(
    (await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.ship, code: `rn-s-${SUFFIX}` })).rack.id,
  );
  ground.retRack = String(
    (await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.ret, code: `rn-r-${SUFFIX}` })).rack.id,
  );
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Return ${SUFFIX}` })).category.id;

  // A product of each seller, its units on S's rack, paid from that seller's operational account.
  const stock = async (teamId: string, code: string, name: string, count: number, tag: string) => {
    const product = (
      await ok(page, "product.v1.ProductService/ProductCreate", { teamId, productCodePart: code, name, categoryId: category })
    ).product;
    const account = (
      await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E return ${tag} ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-RTN-${tag}-${SUFFIX}`,
        openingBalance: 0,
        openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
      })
    ).account.id;
    const restock = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId,
      warehouseId: ground.ship,
      financeAccountId: account,
      items: [{ productId: product.id, productCode: product.productCode, name, count, total: count * 10_000 }],
    });
    await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.ship,
      requestId: restock.request.id,
      lines: [
        { itemId: restock.request.items[0].id, receivedCount: count, placements: [{ placementId: ground.shipRack, quantity: count }] },
      ],
    });

    return product as { id: string; productCode: string };
  };
  const productA = await stock(ground.sellerA, `RNKA${SUFFIX}`, PRODUCT_A, STOCK_A, "A");
  const productB = await stock(ground.sellerB, `RNKB${SUFFIX}`, PRODUCT_B, STOCK_B, "B");
  ground.productB = String(productB.id);
  ground.codeB = productB.productCode;

  // GIVEN — every order placed by root, walked by the warehouse (processed → packed → shipping) and by the seller.
  const PATHS: Record<string, { warehouse: string[]; seller: string[] }> = {
    packed: { warehouse: ["PROCESSED", "PACKED"], seller: [] },
    shipped: { warehouse: ["PROCESSED", "PACKED", "SHIPPING"], seller: ["SHIPPED"] },
  };
  const place = async (slot: string, seller: string, shopId: string, product: { id: string; productCode: string }, name: string, to: string) => {
    const placed = await ok(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-return-${slot}-${SUFFIX}`,
      shipmentChannelId: "1",
      teamId: seller,
      shopId,
      warehouseId: ground.ship,
      customerName: `E2E Return Buyer ${slot} ${SUFFIX}`,
      platformTotal: 100_000,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: refOf(slot),
      receiptCode: resiOf(slot),
      items: [{ productId: product.id, productCode: product.productCode, name, quantity: 1 }],
    });
    const id = String(placed.order.id);
    ground.orders[slot] = id;
    ground.items[id] = String(placed.order.items[0].id);
    ground.products[id] = String(product.id);
    for (const s of PATHS[to]!.warehouse) await move(page, ground.ship, id, s);
    for (const s of PATHS[to]!.seller) await move(page, seller, id, s);
  };
  await place(`g1${SELLING_OWNER.key}`, ground.sellerA, ground.shop, productA, PRODUCT_A, "shipped");
  await place(`g5${WAREHOUSE_OWNER.key}`, ground.sellerB, ground.shopB, productB, PRODUCT_B, "shipped");
  await place("g5pick", ground.sellerB, ground.shopB, productB, PRODUCT_B, "packed");

  await page.close();
}

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  await seed(browser);
});

// ── (status: shipped · 1 order · Warehouse 1 return warehouse) ─────────────────────────────────────────────────────────

test.describe("selling:owner wants to return an order (status: shipped · 1 order · Warehouse 1 return warehouse)", () => {
  test(`${SELLING_OWNER.label} return order`, async ({ page, browser }) => {
    const slot = `g1${SELLING_OWNER.key}`;
    const orderId = ground.orders[slot]!;
    const ref = refOf(slot);
    const shop = ground.shop;
    await signIn(page, userOf(SELLING_OWNER.key), PASSWORD);
    await useTeam(page, ground.sellerA);

    // GIVEN — shipped: on its way, on the platform; the team returns to warehouse R, not the S that shipped it.
    expect((await orderOf(page, orderId, ground.sellerA)).status).toBe("ORDER_STATUS_SHIPPED");

    // WHEN — Orders › Shipped, the row's menu, Return Goods, confirmed.
    const sent = await returnGoods(page, orderId, ref, "shipped");
    expect.soft(sent.orderIds?.map(String)).toEqual([orderId]);
    expect.soft(sent.to).toBe("ORDER_STATUS_RETURN");

    await test.step("then: status changed from shipped to return", async () => {
      expect.soft((await orderOf(page, orderId, ground.sellerA)).status).toBe("ORDER_STATUS_RETURN");
      await openOrdersTab(page, "shipped", ref);
      await expect.soft(page.getByTestId(`order-row-${orderId}`)).toHaveCount(0);
      await openOrdersTab(page, "return", ref);
      const row = page.getByTestId(`order-row-${orderId}`);
      await expect.soft(row).toBeVisible();
      await expect.soft(row.getByTestId("order-status-11")).toBeVisible();
    });

    await test.step("then: return recorded in order timeline", async () => {
      await page.goto(`/orders/${orderId}`);
      await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 15_000 });
      await expect.soft(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "return");
      const step = page.getByTestId("section-timeline").getByTestId("order-timeline-return");
      await expect.soft(step).toHaveCount(1);
      await expect.soft(step).toContainText("Return started");
      await expect.soft(step).toContainText("Seller");
      await expect.soft(step).toContainText(nameOf(SELLING_OWNER.key));
      const rows = ((await orderOf(page, orderId, ground.sellerA)).timelineLogs ?? []).filter(
        (l) => l.status === "ORDER_STATUS_RETURN",
      );
      expect.soft(rows.length, "return rows on the record's timeline").toBe(1);
      expect.soft(rows[0]?.from).toBe("ORDER_TIMELINE_FROM_SELLING");
      expect.soft(String(rows[0]?.actorId ?? "")).toBe(ground.users[SELLING_OWNER.key]);
    });

    await test.step("then: return recorded in analytic metric", async () => {
      await expect
        .soft(async () => {
          await page.goto(`/analytic?g=shop&m=metrics/orders/return_created&r=7d&shop=${shop}`);
          await expect(page.getByTestId(`analytic-cell-${shop}-return_created_count`)).toHaveText("1", { timeout: 3_000 });
        })
        .toPass({ timeout: 30_000 });
    });

    const rc = await pageAs(browser, RC_USER, ground.ret);
    try {
      await test.step("then: return warehouse sees order return", async () => {
        // Its Retur list — Inventaris › Retur, whose Awaiting acceptance tab lists the returns addressed to it — narrowed
        // by the Order ID (the order list has no Retur tab since hfrada's 3a8d1755).
        await rc.goto(`/inventories/returns?q=${ref}`);
        await expect(rc.getByTestId("return-list-tab-waiting")).toHaveAttribute("aria-selected", "true");
        const row = rc.getByTestId(`return-list-row-${orderId}`);
        await expect.soft(row).toBeVisible({ timeout: 15_000 });
        await expect.soft(row.getByTestId("order-status-11")).toBeVisible();

        await rc.goto(`/orders/${orderId}`);
        const detail = rc.getByTestId("order-detail-page");
        await expect(detail).toBeVisible({ timeout: 15_000 });
        await expect.soft(detail.getByTestId("order-status-11").first()).toBeVisible();

        expect.soft((await orderOf(rc, orderId, ground.ret)).status, "the order as the return warehouse reads it").toBe(
          "ORDER_STATUS_RETURN",
        );
      });

      await test.step("then: return can be accepted", async () => {
        await acceptReturn(rc, orderId, ground.ret, ground.retRack);
      });
    } finally {
      await rc.close();
    }
  });
});

// ── (status: shipped · 1 order · parcel in Warehouse 1 before return claimed) ──────────────────────────────────────────

test.describe("warehouse:owner wants to return an order (status: shipped · 1 order · parcel in Warehouse 1 before return claimed)", () => {
  test(`${WAREHOUSE_OWNER.label} return order`, async ({ page, browser }) => {
    const slot = `g5${WAREHOUSE_OWNER.key}`;
    const orderId = ground.orders[slot]!;
    const ref = refOf(slot);
    await signIn(page, userOf(WAREHOUSE_OWNER.key), PASSWORD);
    await useTeam(page, ground.ship);
    // Seller B's owner, on a page of their own: what the selling team sees, and its Ready at S.
    const seller = await pageAs(browser, B_OWNER, ground.sellerB);

    // GIVEN — shipped, and nobody has claimed it back: the parcel is in the crew's hands.
    expect((await orderOf(page, orderId, ground.ship)).status).toBe("ORDER_STATUS_SHIPPED");
    // …and the stock the accept moves, as it stands before anything happens.
    const before = await stockOfB(page, seller);

    // WHEN — Retur › Receive a Return (its header), the label's resi, Force Return, confirmed.
    await openReceiveReturn(page);
    const dialog = page.getByTestId("receive-return-dialog");
    await expect(dialog).toBeVisible();
    await searchReceiveReturn(page, resiOf(slot));
    // terima-retur-answers-with-one-card: the found parcel is ONE card — its foot the one thing to do (Force Return here).
    const found = page.getByTestId(`receive-return-row-${orderId}`);
    await expect(found).toBeVisible({ timeout: 15_000 });
    await found.getByTestId(`receive-return-force-${orderId}`).click();
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderStatusChange`)),
      page.getByTestId("confirm-action").click(),
    ]);
    expect(answer.status(), await answer.text()).toBe(200);
    const body = (await answer.json()) as { results: MoveResult[] };
    expect(body.results[0]?.moved, `force return #${orderId}: ${body.results[0]?.refusedReason}`).toBe(true);
    // …and it goes straight on to Retur's accept page.
    await expect.soft(page).toHaveURL(new RegExp(`/inventories/returns/${orderId}/accept$`));

    await test.step("then: status changed from shipped to return", async () => {
      expect.soft((await orderOf(page, orderId, ground.ship)).status).toBe("ORDER_STATUS_RETURN");
      await page.goto(`/inventories/returns?q=${ref}`);
      await expect(page.getByTestId("return-list-tab-waiting")).toHaveAttribute("aria-selected", "true");
      const row = page.getByTestId(`return-list-row-${orderId}`);
      await expect.soft(row).toBeVisible({ timeout: 15_000 });
      await expect.soft(row.getByTestId("order-status-11")).toBeVisible();
    });

    await test.step("then: return recorded in order timeline", async () => {
      await page.goto(`/orders/${orderId}`);
      await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 15_000 });
      await page.getByTestId("order-detail-tab-timeline").click();
      await expect(page.getByTestId("order-detail-timeline")).toBeVisible();
      const step = page.getByTestId("order-timeline-return");
      await expect.soft(step).toHaveCount(1);
      await expect.soft(step).toContainText("Return started");
      await expect.soft(page.getByTestId("order-timeline-return-by")).toContainText(userOf(WAREHOUSE_OWNER.key));
      await expect.soft(page.getByTestId("order-timeline-return-when")).toContainText("Warehouse");
      const rows = ((await orderOf(page, orderId, ground.ship)).timelineLogs ?? []).filter(
        (l) => l.status === "ORDER_STATUS_RETURN",
      );
      expect.soft(rows.length, "return rows on the record's timeline").toBe(1);
      expect.soft(rows[0]?.from).toBe("ORDER_TIMELINE_FROM_WAREHOUSE");
      expect.soft(String(rows[0]?.actorId ?? "")).toBe(ground.users[WAREHOUSE_OWNER.key]);
    });

    try {
      await test.step("then: selling team sees order return", async () => {
        await seller.goto(`/orders/${orderId}`);
        const detail = seller.getByTestId("order-detail-page");
        await expect(detail).toBeVisible({ timeout: 15_000 });
        await expect.soft(seller.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "return");
        await expect.soft(detail.getByTestId("order-status-11").first()).toBeVisible();
        const step = seller.getByTestId("section-timeline").getByTestId("order-timeline-return");
        await expect.soft(step).toHaveCount(1);
        await expect.soft(step).toContainText("Warehouse");

        await openOrdersTab(seller, "return", ref);
        const row = seller.getByTestId(`order-row-${orderId}`);
        await expect.soft(row).toBeVisible();
        await expect.soft(row.getByTestId("order-status-11")).toBeVisible();
        expect.soft((await orderOf(seller, orderId, ground.sellerB)).status, "the order as its seller reads it").toBe(
          "ORDER_STATUS_RETURN",
        );
      });

      // A forced return has no stock effect — the units move at the accept. Read twice, seconds apart, after the
      // return's other thens: nothing on S's rack and nothing in seller B's Ready has moved.
      await test.step("then: stock unchanged until the return is accepted", async () => {
        for (const read of ["first", "second"]) {
          const now = await stockOfB(page, seller);
          expect.soft(now.rack, `on S's rack after the return, before the accept (${read} read)`).toBe(before.rack);
          expect.soft(now.ready, `seller B's Ready at S after the return, before the accept (${read} read)`).toBe(before.ready);
        }
      });

      await test.step("then: return can be accepted", async () => {
        await acceptReturn(page, orderId, ground.ship, ground.shipRack);
      });

      // The reads above see a move when there is one: the accept puts the unit back on S's rack and in Ready.
      await test.step("regression: the accept moves the stock — one more on S's rack and in seller B's Ready", async () => {
        await expect
          .poll(async () => JSON.stringify(await stockOfB(page, seller)), { timeout: 45_000, intervals: [1_000, 2_000, 4_000] })
          .toBe(JSON.stringify({ rack: before.rack + 1, ready: before.ready + 1 }));
      });
    } finally {
      await seller.close();
    }
  });
});

// ── regression ──────────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe("regression: Receive a Return on a packed order", () => {
  // THE WAREHOUSE CANNOT FORCE ONE EITHER (a-forced-return-follows-the-status-move): Receive a Return finds the packed
  // order and says why, with no Force Return — and the move sent anyway is refused.
  test("The warehouse's Receive a Return finds a packed order and says why — no Force Return", async ({ browser }) => {
    const orderId = ground.orders.g5pick!;
    const wh = await pageAs(browser, userOf("whstf"), ground.ship);
    try {
      await openReceiveReturn(wh);
      await searchReceiveReturn(wh, resiOf("g5pick"));
      // terima-retur-answers-with-one-card: the found parcel is ONE card — its foot says why there is nothing to do.
      const found = wh.getByTestId(`receive-return-row-${orderId}`);
      await expect(found).toBeVisible({ timeout: 15_000 });
      await expect(found.getByTestId(`receive-return-reason-${orderId}`)).toBeVisible();
      await expect(wh.getByTestId(`receive-return-force-${orderId}`)).toHaveCount(0);
      await expect(wh.getByTestId(`receive-return-accept-${orderId}`)).toHaveCount(0);

      const sent = await tryMove(wh, ground.ship, orderId, "RETURN");
      expect(sent.moved ?? false).toBe(false);
      expect((await orderOf(wh, orderId, ground.ship)).status).toBe("ORDER_STATUS_PACKED");
    } finally {
      await wh.close();
    }
  });
});
