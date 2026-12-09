import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// ── mark shipped order — the checks behind docs/acceptances/inventory/order.md (### process: delivery) ─────────────────
//
// mark shipped order's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the checks
// for its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows' statuses are
// the owner's, set by hand — never by this file.
//
// ONE role (e2e-tests-one-role: an e2e given runs as its role cell): doc given 96 as selling:owner, on an order of its
// own. Its test also reads the thens of the lower givens 97 (`parcel tracking shown on order`) and 98 (`shipped
// recorded in order timeline`, `warehouse sees order shipped` — by one warehouse role, warehouse:staff, the crew, on a
// second page of the same test — and `order can be completed`). Kept beside it, unchanged: the regression "A shipping
// order's row button Ship marks it shipped without opening the order". Removed, each proven by a cheaper test:
// - given 96 as selling:admin / selling:cs — who may act is backend/services/selling_service/selling_v1/
//   order_acceptance_test.go (A) › TestInventoryOrderAcceptance_98_MarkShipped, a subtest per selling role.
// - given 98's `shipped recorded in analytic metric` tests, one per role (unittest ✅) — A ›
//   TestInventoryOrderAcceptance_98_MarkShipped.
// - the regression "The warehouse cannot mark an order shipped — refused, it stays shipping" — A (selling_v1/
//   order_acceptance_test.go) › TestInventoryOrderAcceptance_0b_EveryMoveByItsEndAndEveryOtherPairRefused: the owner's
//   status-move table, every status × every target as each role of each end — each move by its end, every other pair
//   refused with its exact reason ("only the selling team moves shipping to shipped"), the status kept.
//
// Seed words: Selling 1 = the "E2E Mark Shipped Seller" team · Shop 1 = its "E2E Kirim Shop" · Product 1 = the "Sabun
// Kirim" product · Warehouse 1 = "E2E Mark Shipped WH" · Rack 1 = its `mk-` rack · Account 1 = the "E2E mark shipped"
// BCA account (Rp 0).
//
// Business rules:
// - customer-service-sets-shipped-and-problem-by-hand (docs/business/order/context_decision.md): customer service reads
//   the platform and marks `shipping → shipped` BY HAND; `shipping` (the warehouse handed the parcel over) and `shipped`
//   (seen moving on the platform) stay two statuses; each move is ONE order_timeline_logs row, `from = selling`. The move
//   is the selling team's: the server refuses the warehouse ("only the selling team moves shipping to shipped").
// - the order's action table (features/orders/rowActions.ts, every-allowed-move-has-a-button): `shipping` offers Mark as
//   Shipped; `shipped` offers Complete Order (the status diagram's `shipped → completed`).
// - the order page's Pengiriman: the courier's trail is read through Biteship since #229
//   (an-orders-tracking-is-read-through-biteship); this spec's courier has no Biteship code, so the trail's place says
//   it is not tracked, with the courier's ↗. What the order offers is the courier's own page
//   (an-orders-resi-links-to-the-couriers-tracking-page, a-tracking-link-must-carry-the-resi).
//
// The WHEN — customer service works down Orders › Shipping: the order's row (the list narrowed by its Order ID), its row
// menu, Mark as Shipped. (The order page's own Mark as Shipped is pressed by order_warehouse_wants_to_hand_over.spec.ts's
// `order can be marked shipped`.)
//
// How each then is read:
// - `status changed from shipping to shipped` — the order's own record says ORDER_STATUS_SHIPPED; on Orders it has left
//   the Shipping tab and stands on the Shipped tab with the Shipped badge (order-status-7).
// - `shipped recorded in order timeline` — the order's page › Timeline: ONE "On its way" row (order-timeline-shipped),
//   from the Seller, naming the role's user; the record's timeline has ONE shipped row, from selling, by that user.
// - `warehouse sees order shipped` — the crew: its order page (WarehouseOrderDetail) shows the Shipped badge and, on its
//   Timeline tab, ONE shipped step; on its Orders the order has left Sudah diserahkan and is on Semua with the Shipped
//   badge; the order as the warehouse reads it is ORDER_STATUS_SHIPPED.
// - `order can be completed` — the order's page offers Complete Order; pressing it makes the order ORDER_STATUS_COMPLETED.
// - `parcel tracking shown on order` — NOW the resi links to the courier's own tracking page
//   (an-orders-resi-links-to-the-couriers-tracking-page, docs/business/shipment/context_decision.md — the owner's answer
//   to this row: "later we add A, but now B"; the aggregator that would draw the trail ON the order is the Later part,
//   not built and not checked here). Built by #103: the owner's shipped order, on a courier whose link root keeps
//   (`https://…{resi}…`), shows ↗ beside its resi on its page — in the Info reference (order-reference-track) and in
//   Pengiriman's leg (shipment-outbound-track) — opening the courier's page for THIS resi (URL-encoded), in a new tab.
//   Read in the owner's test, on the order it marked shipped. (Until #103 it was a 🚧 test.fail of its own,
//   asking for a trail.)
//
// GROUND (beforeAll, as root, through the API): a selling team of its own (root owns it) with a selling:owner user, a
// Shopee shop (root on it), a warehouse it returns to with a warehouse:staff user, 14 units of one product accepted onto
// a rack there, and a courier of its own whose tracking link root keeps (ShipmentChannelCreate with `trackingUrl`).
// Orders of 1 unit on that courier, each walked by the warehouse to `shipping` (processed → packed → shipping): the
// owner's and one for the row's step button. Seeded in beforeAll so a worker restarted after a failure seeds its own.

const RPC = "/warehouse.selling.v1.OrderService";
const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-markshipped-pass-1";
const PRODUCT = `Sabun Kirim ${SUFFIX}`;
const SKU = `MKK${SUFFIX}`;
const STOCK = 14;

// The one role this spec runs as (e2e-tests-one-role).
const OWNER = { key: "own", role: "ROLE_SELLING_OWNER" } as const;
type Key = typeof OWNER.key;

// The orders, by slot: the owner's (its key) and the row step button's.
const SLOTS = [OWNER.key, "step"] as const;

const userOf = (key: Key) => `e2emk${key}${SUFFIX}`;
const nameOf = (key: Key) => `Mark Shipped ${key} ${SUFFIX}`;
const WH_USER = `e2emkwh${SUFFIX}`;
// The marketplace's Order ID — carries the run's suffix (a repeat within a team is refused).
const refOf = (slot: string) => `MK${SUFFIX}${slot.toUpperCase()}`;
const resiOf = (slot: string) => `JM${SUFFIX}${slot.toUpperCase()}`;

// The run's own courier and the tracking link root keeps on it — `{resi}` where the number goes (a-tracking-link-must-
// carry-the-resi). The order page opens it with the order's resi URL-encoded in place of `{resi}`.
const COURIER = `mkc_${SUFFIX}`;
const TRACKING_URL = `https://lacak.e2e-kurir.example/cek?awb={resi}&src=mk${SUFFIX}`;
const trackOf = (resi: string) => TRACKING_URL.split("{resi}").join(encodeURIComponent(resi));

const ground = {
  team: "",
  warehouse: "",
  shop: "",
  courier: "",
  // slot → order id
  orders: {} as Record<string, string>,
  // role key → user id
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

async function move(page: Page, teamId: string, orderId: string, to: string) {
  const res = await ok<{ results: MoveResult[] }>(page, "selling.v1.OrderService/OrderStatusChange", {
    teamId,
    orderIds: [orderId],
    to: `ORDER_STATUS_${to}`,
  });
  expect(res.results[0]?.moved, `${orderId} → ${to}: ${res.results[0]?.refusedReason}`).toBe(true);
}

// Work in the given team: the active team is per tab, in sessionStorage (TeamContext).
async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

async function signInAs(page: Page, key: Key) {
  await signIn(page, userOf(key), PASSWORD);
  await useTeam(page, ground.team);
}

// The crew, on a page of its own (a fresh context: the form sign-in), working in the warehouse.
async function crewPage(browser: Browser): Promise<Page> {
  const wh = await browser.newPage();
  await signIn(wh, WH_USER, PASSWORD);
  await useTeam(wh, ground.warehouse);

  return wh;
}

type OrderRecord = {
  status: string;
  timelineLogs?: { status?: string; from?: string; actorId?: string; note?: string }[];
};

// The order as the server keeps it, read in `teamId` (the seller's, or the warehouse's).
async function orderOf(page: Page, orderId: string, teamId = ground.team): Promise<OrderRecord> {
  return (await ok(page, "selling.v1.OrderService/OrderDetail", { teamId, orderId })).order as OrderRecord;
}

// The seller's Orders on one status tab, narrowed by the order's Order ID — the list has drawn its answer (rows or the
// empty state) once this returns.
async function openOrdersTab(page: Page, status: "shipping" | "shipped", ref: string) {
  await page.goto(`/outbound/orders?status=${status}&q=${ref}`);
  await expect(page.getByTestId(`orders-tab-${status}`)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("orders-table").or(page.getByTestId("orders-empty")).first()).toBeVisible({ timeout: 15_000 });
}

// THE WHEN — Orders › Shipping, the order's row menu, Mark as Shipped, and the confirm's yes (#260: a plain move asks
// first — the confirm itself is given 97's frontend story). Returns the OrderStatusChange the yes sent.
async function markShipped(page: Page, orderId: string, ref: string) {
  await openOrdersTab(page, "shipping", ref);
  await expect(page.getByTestId(`order-row-${orderId}`)).toBeVisible({ timeout: 15_000 });
  await page.getByTestId(`order-actions-${orderId}`).click();
  const item = page.getByTestId(`order-ship-${orderId}`);
  await expect(item).toBeVisible();
  await expect.soft(item).toContainText("Mark as Shipped");
  await item.click();
  const confirm = page.getByRole("alertdialog", { name: "Mark as Shipped" });
  await expect(confirm).toBeVisible();
  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderStatusChange`)),
    confirm.getByTestId("confirm-action").click(),
  ]);
  expect(answer.status(), await answer.text()).toBe(200);
  const body = (await answer.json()) as { results: MoveResult[] };
  expect(body.results[0]?.moved, `mark shipped #${orderId}: ${body.results[0]?.refusedReason}`).toBe(true);

  return JSON.parse(answer.request().postData() ?? "{}") as { orderIds?: string[]; to?: string };
}

// ── the ground ──────────────────────────────────────────────────────────────────────────────────────────────────────────

async function seed(browser: Browser) {
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.team = await team(`E2E Mark Shipped Seller ${SUFFIX}`, `MKS${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E Mark Shipped WH ${SUFFIX}`, `MKW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
  });
  await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 1, minFee: 0 });

  const made = await ok(page, "user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: userOf(OWNER.key),
    password: PASSWORD,
    name: nameOf(OWNER.key),
    role: OWNER.role,
  });
  ground.users[OWNER.key] = String(made.user.id);
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: ground.warehouse,
    username: WH_USER,
    password: PASSWORD,
    name: `Mark Shipped crew ${SUFFIX}`,
    role: "ROLE_WAREHOUSE_STAFF",
  });

  const shop = async (name: string, shopCode: string) => {
    const id = String(
      (await ok(page, "selling.v1.ShopService/ShopCreate", { teamId: ground.team, name, shopCode, marketplace: "MARKETPLACE_SHOPEE" }))
        .shop.id,
    );
    // Root on it — the first grant is the shop's primary CS.
    await ok(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: id, userId: ROOT_USER_ID });

    return id;
  };
  ground.shop = await shop(`E2E Kirim Shop ${SUFFIX}`, `MKP${SUFFIX}`);

  // The product's units on the warehouse's rack, paid from the seller's operational account.
  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `mk-${SUFFIX}` })).rack.id);
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Mark Shipped ${SUFFIX}` })).category.id;
  const product = (
    await ok(page, "product.v1.ProductService/ProductCreate", {
      teamId: ground.team,
      productCodePart: SKU,
      name: PRODUCT,
      categoryId: category,
    })
  ).product;
  const account = (
    await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: ground.team,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E mark shipped ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `E2E-MKS-${SUFFIX}`,
      openingBalance: 0,
      openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
    })
  ).account.id;
  const restock = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
    financeAccountId: account,
    items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, count: STOCK, total: STOCK * 10_000 }],
  });
  await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: STOCK, placements: [{ placementId: rack, quantity: STOCK }] }],
  });

  // GIVEN — every order placed by root and walked by the warehouse to the courier: confirmed, packed, handed over. On the
  // run's own courier, whose tracking link root keeps.
  ground.courier = String(
    (
      await ok(page, "shipment.v1.ShipmentChannelService/ShipmentChannelCreate", {
        code: COURIER,
        name: `E2E Kurir Lacak ${SUFFIX}`,
        trackingUrl: TRACKING_URL,
      })
    ).channel.id,
  );
  const place = async (slot: string, shopId: string) => {
    const placed = await ok(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-mkship-${slot}-${SUFFIX}`,
      shipmentChannelId: ground.courier,
      teamId: ground.team,
      shopId,
      warehouseId: ground.warehouse,
      customerName: `E2E Mark Shipped Buyer ${slot} ${SUFFIX}`,
      platformTotal: 100_000,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: refOf(slot),
      receiptCode: resiOf(slot),
      items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, quantity: 1 }],
    });
    const id = String(placed.order.id);
    for (const to of ["PROCESSED", "PACKED", "SHIPPING"]) {
      await move(page, ground.warehouse, id, to);
    }
    ground.orders[slot] = id;
  };
  for (const slot of SLOTS) await place(slot, ground.shop);

  await page.close();
}

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  await seed(browser);
});

// ── (status: shipping · 1 order) ────────────────────────────────────────────────────────────────────────────────────────

test.describe("selling:owner wants to mark an order shipped (status: shipping · 1 order)", () => {
  test("selling:owner mark shipped order", async ({ page, browser }) => {
    const orderId = ground.orders[OWNER.key]!;
    const ref = refOf(OWNER.key);
    await signInAs(page, OWNER.key);

    // GIVEN — handed to the courier by the warehouse.
    expect((await orderOf(page, orderId)).status).toBe("ORDER_STATUS_SHIPPING");

    // WHEN — Orders › Shipping, the row's menu, Mark as Shipped.
    const sent = await markShipped(page, orderId, ref);
    expect.soft(sent.orderIds?.map(String)).toEqual([orderId]);
    expect.soft(sent.to).toBe("ORDER_STATUS_SHIPPED");

    await test.step("then: status changed from shipping to shipped", async () => {
      expect.soft((await orderOf(page, orderId)).status).toBe("ORDER_STATUS_SHIPPED");
      await openOrdersTab(page, "shipping", ref);
      await expect.soft(page.getByTestId(`order-row-${orderId}`)).toHaveCount(0);
      await openOrdersTab(page, "shipped", ref);
      const row = page.getByTestId(`order-row-${orderId}`);
      await expect.soft(row).toBeVisible();
      await expect.soft(row.getByTestId("order-status-7")).toBeVisible();
    });

    await test.step("then: shipped recorded in order timeline", async () => {
      await page.goto(`/outbound/orders/${orderId}`);
      await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 15_000 });
      const step = page.getByTestId("section-timeline").getByTestId("order-timeline-shipped");
      await expect.soft(step).toHaveCount(1);
      await expect.soft(step).toContainText("On its way");
      await expect.soft(step).toContainText("Seller");
      await expect.soft(step).toContainText(nameOf(OWNER.key));
      const rows = ((await orderOf(page, orderId)).timelineLogs ?? []).filter((l) => l.status === "ORDER_STATUS_SHIPPED");
      expect.soft(rows.length, "shipped rows on the record's timeline").toBe(1);
      expect.soft(rows[0]?.from).toBe("ORDER_TIMELINE_FROM_SELLING");
      expect.soft(String(rows[0]?.actorId ?? "")).toBe(ground.users[OWNER.key]);
    });

    const wh = await crewPage(browser);
    try {
      await test.step("then: warehouse sees order shipped", async () => {
        await wh.goto(`/outbound/orders/${orderId}`);
        const detail = wh.getByTestId("order-detail-page");
        await expect(detail).toBeVisible({ timeout: 15_000 });
        await expect.soft(detail.getByTestId("order-status-7").first()).toBeVisible();
        await wh.getByTestId("order-detail-tab-timeline").click();
        await expect(wh.getByTestId("order-detail-timeline")).toBeVisible();
        await expect.soft(wh.getByTestId("order-timeline-shipped")).toHaveCount(1);
        await expect.soft(wh.getByTestId("order-timeline-shipped-by")).toContainText(userOf(OWNER.key));

        // Its Orders: no longer on Sudah diserahkan; on Semua, with the Shipped badge.
        await wh.goto(`/outbound/warehouse-orders?step=handover&q=${ref}`);
        await expect(wh.getByTestId("pick-tab-handover")).toHaveAttribute("aria-selected", "true");
        await expect(wh.getByTestId("pick-queue-table")).toBeVisible({ timeout: 15_000 });
        await expect.soft(wh.getByTestId(`pick-queue-row-${orderId}`)).toHaveCount(0);
        await wh.getByTestId("pick-tab-all").click();
        await expect(wh.getByTestId("pick-tab-all")).toHaveAttribute("aria-selected", "true");
        const row = wh.getByTestId(`pick-queue-row-${orderId}`);
        await expect.soft(row).toBeVisible({ timeout: 15_000 });
        await expect.soft(row.getByTestId("order-status-7")).toBeVisible();

        expect.soft((await orderOf(wh, orderId, ground.warehouse)).status, "the order as the warehouse reads it").toBe(
          "ORDER_STATUS_SHIPPED",
        );
      });
    } finally {
      await wh.close();
    }

    await test.step("then: parcel tracking shown on order", async () => {
      // NOW a link to the courier's own page for this parcel (an-orders-resi-links-to-the-couriers-tracking-page): ↗
      // beside the resi in the Info reference and in Pengiriman's leg, opening in a new tab.
      await page.goto(`/outbound/orders/${orderId}`);
      await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "shipped", { timeout: 15_000 });
      const href = trackOf(resiOf(OWNER.key));
      await expect.soft(page.getByTestId("order-reference-receipt")).toContainText(resiOf(OWNER.key));
      const reference = page.getByTestId("order-reference-track");
      await expect.soft(reference).toHaveAttribute("href", href);
      await expect.soft(reference).toHaveAttribute("target", "_blank");
      await expect.soft(reference).toHaveAttribute("rel", /noopener/);
      const leg = page.getByTestId("section-shipping").getByTestId("shipment-outbound");
      await expect.soft(leg).toContainText(resiOf(OWNER.key));
      await expect.soft(leg.getByTestId("shipment-outbound-track")).toHaveAttribute("href", href);
    });

    await test.step("regression: a shipped order draws no invented trail — its courier is not tracked, said in the trail's place (#229)", async () => {
      // the-biteship-tracking-design-is-accepted: the made-up 4-row history every Dikirim order showed is gone; this
      // spec's courier has no Biteship code, so the read answers *not trackable* — one line, with the courier's ↗.
      const leg = page.getByTestId("section-shipping").getByTestId("shipment-outbound");
      const line = leg.getByTestId("shipment-outbound-trail-message");
      await expect(line).toHaveAttribute("data-state", "notTrackable");
      await expect.soft(line.getByTestId("shipment-outbound-trail-courier-link")).toHaveAttribute("href", trackOf(resiOf(OWNER.key)));
      await expect(leg.locator('[data-testid^="shipment-outbound-trail-event-"]')).toHaveCount(0);
      await expect(page.getByTestId("tracking-chip")).toHaveCount(0);
    });

    await test.step("then: order can be completed", async () => {
      await page.goto(`/outbound/orders/${orderId}`);
      await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "shipped", { timeout: 15_000 });
      const complete = page.getByTestId("order-action-complete");
      await expect(complete).toBeVisible();
      await expect.soft(complete).toContainText("Complete Order");
      await complete.click();
      const confirm = page.getByRole("alertdialog", { name: "Complete Order" });
      await expect(confirm).toBeVisible();
      const [answer] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderStatusChange`)),
        confirm.getByTestId("confirm-action").click(),
      ]);
      expect.soft(answer.status()).toBe(200);
      await expect.soft(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "completed");
      expect.soft((await orderOf(page, orderId)).status).toBe("ORDER_STATUS_COMPLETED");
    });
  });

  // ── regression ────────────────────────────────────────────────────────────────────────────────────────────────────────

  // THE ROW'S ONE BUTTON (#208b, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): a shipping row
  // carries Ship (`order-step-<id>` — the ⋯'s Mark as Shipped by its short name, the full name its tooltip); pressed, the
  // order moves to shipped and the page stays on the list — the button never opens the order. On Shipped the row's
  // button is the next step, Complete.
  test("A shipping order's row button Ship marks it shipped without opening the order", async ({ page }) => {
    const orderId = ground.orders.step!;
    const ref = refOf("step");
    await signInAs(page, "own");
    expect((await orderOf(page, orderId)).status).toBe("ORDER_STATUS_SHIPPING");

    await openOrdersTab(page, "shipping", ref);
    const row = page.getByTestId(`order-row-${orderId}`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    const step = row.getByTestId(`order-step-${orderId}`);
    await expect(step).toBeVisible();
    await expect.soft(step).toHaveText("Ship");
    await step.click();
    // #260: the step asks first (main tone), then the yes moves it.
    const confirm = page.getByRole("alertdialog", { name: "Mark as Shipped" });
    await expect(confirm).toBeVisible();
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderStatusChange`)),
      confirm.getByTestId("confirm-action").click(),
    ]);
    expect(answer.status(), await answer.text()).toBe(200);
    const body = (await answer.json()) as { results: MoveResult[] };
    expect(body.results[0]?.moved, `step #${orderId}: ${body.results[0]?.refusedReason}`).toBe(true);
    const sent = JSON.parse(answer.request().postData() ?? "{}") as { orderIds?: string[]; to?: string };
    expect.soft(sent.orderIds?.map(String)).toEqual([orderId]);
    expect.soft(sent.to).toBe("ORDER_STATUS_SHIPPED");

    // Still the list — the button never opened the order.
    await page.waitForTimeout(500);
    expect.soft(new URL(page.url()).pathname, "the step button did not open the order").toBe("/outbound/orders");
    await expect.soft(page.getByTestId("order-detail-page")).toHaveCount(0);
    expect((await orderOf(page, orderId)).status).toBe("ORDER_STATUS_SHIPPED");

    await openOrdersTab(page, "shipped", ref);
    await expect.soft(page.getByTestId(`order-row-${orderId}`).getByTestId(`order-step-${orderId}`)).toHaveText("Complete");
  });
});
