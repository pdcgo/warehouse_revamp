import { expect, test } from "@playwright/test";
import type { Browser, Page, Request } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// ── resolve dispute order — the checks behind docs/acceptances/inventory/order.md (## problem and lost) ─────────────────
//
// resolve dispute order's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the
// checks for its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows'
// statuses are the owner's, set by hand — never by this file.
//
// ONE role (e2e-tests-one-role: an e2e given runs as its role cell): doc given 126 as selling:owner, on an order of its
// own. Its test also reads the lower given 127's thens `resolve recorded in order timeline` and `warehouse sees order
// completed` (by one warehouse role, warehouse:staff — the crew — on a second page of the same test). Removed, each
// proven by a cheaper test:
// - given 126 as selling:admin / selling:cs — who may act is backend/services/selling_service/selling_v1/
//   order_acceptance_test.go (A) › TestInventoryOrderAcceptance_127_ResolveADispute, a subtest per selling role.
// - given 127's `resolve recorded in analytic metric` tests, one per role (unittest ✅) — A ›
//   TestInventoryOrderAcceptance_127_ResolveADispute.
// - the regression "The warehouse cannot resolve a dispute — refused, it stays a problem" — A (selling_v1/
//   order_acceptance_test.go) › TestInventoryOrderAcceptance_0b_EveryMoveByItsEndAndEveryOtherPairRefused: the owner's
//   status-move table, every status × every target as each role of each end — each move by its end, every other pair
//   refused with its exact reason ("only the selling team moves problem to completed"), the status kept.
//
// Seed words: Selling 1 = the "E2E Resolve Seller" team · Shop 1 = its "E2E Sengketa Shop" · Product 1 = the "Sabun
// Sengketa" product · Warehouse 1 = "E2E Resolve WH" · Rack 1 = its `rd-` rack · Account 1 = the "E2E resolve" BCA
// account (Rp 0).
//
// Business rules:
// - the status diagram (docs/business/order/context_decision.md): `problem` is a holding state — `problem → completed`,
//   `lost` or `return`. Resolving the dispute is `problem → completed`.
// - customer-service-sets-shipped-and-problem-by-hand (same file): every move after the handover is a person's, and each
//   move is ONE order_timeline_logs row, `from = selling`. The server's table (orderMoves, order_transition.go) gives
//   `problem → completed` to the selling team only: the warehouse is refused ("only the selling team moves problem to
//   completed").
// - the order's action table (features/orders/rowActions.ts, #11): `problem` offers Resolve Dispute (to completed), Return
//   Goods, Mark as Lost. Since #262 (docs/technical/frontend/order_list_decision.md
//   #jadikan-dikirim-and-selesaikan-order-confirm-first, its 🔄) Resolve Dispute asks first, in the main tone (not a
//   destructive confirm).
//
// The WHEN — customer service works down Orders › Problem: the order's row (the list narrowed by its Order ID), its row
// menu, Resolve Dispute, and the confirm: Batal once, then the item again and the yes. (The order page's own Resolve
// Dispute button is pressed by order_selling_wants_to_mark_problem's `dispute can be resolved`.)
//
// How each then is read:
// - `needs confirm in frontend` — Resolve Dispute opens a confirm titled Resolve Dispute: its sentence names the order's
//   Order ID and the move Problem → Completed (order-move-confirm-from / -to); Batal closes it with NO OrderStatusChange
//   sent and the order still a problem; only the yes sends the move.
// - `status changed from problem to completed` — the order's own record says ORDER_STATUS_COMPLETED; on Orders it has
//   left the Problem tab and stands on the Completed tab with the Completed badge (order-status-8).
// - `resolve recorded in order timeline` — the order's page › Timeline: ONE "Order completed" row
//   (order-timeline-completed), from the Seller, naming the role's user, and the problem step still on it; the record's
//   timeline has ONE completed row, from selling, by that user, written AFTER its problem row.
// - `warehouse sees order completed` — the crew: its order page (WarehouseOrderDetail) shows the Completed badge and, on
//   its Timeline tab, ONE completed step by the seller's user; on its Orders › Semua the order carries the Completed
//   badge; the order as the warehouse reads it is ORDER_STATUS_COMPLETED.
//
// GROUND (beforeAll, as root, through the API): a selling team of its own (root owns it) with a selling:owner user, a
// Shopee shop (root on it), a warehouse it returns to with a warehouse:staff user, 14 units of one product accepted onto
// a rack there. The owner's order of 1 unit, walked by the warehouse to `shipping` (processed → packed → shipping) and by
// the selling team on to `shipped` and `problem`. Seeded in beforeAll so a worker restarted after a failure seeds its own.

const RPC = "/warehouse.selling.v1.OrderService";
const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-resolve-pass-1";
const PRODUCT = `Sabun Sengketa ${SUFFIX}`;
const SKU = `RDK${SUFFIX}`;
const STOCK = 14;

// The one role this spec runs as (e2e-tests-one-role).
const OWNER = { key: "own", role: "ROLE_SELLING_OWNER" } as const;
type Key = typeof OWNER.key;

// The orders, by slot: the owner's (its key).
const SLOTS = [OWNER.key] as const;

const userOf = (key: Key) => `e2erd${key}${SUFFIX}`;
const nameOf = (key: Key) => `Resolve ${key} ${SUFFIX}`;
const WH_USER = `e2erdwh${SUFFIX}`;
// The marketplace's Order ID — carries the run's suffix (a repeat within a team is refused).
const refOf = (slot: string) => `RD${SUFFIX}${slot.toUpperCase()}`;
const resiOf = (slot: string) => `JRD${SUFFIX}${slot.toUpperCase()}`;

const ground = {
  team: "",
  warehouse: "",
  shop: "",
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
async function openOrdersTab(page: Page, status: "problem" | "completed", ref: string) {
  await page.goto(`/orders?status=${status}&q=${ref}`);
  await expect(page.getByTestId(`orders-tab-${status}`)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("orders-table").or(page.getByTestId("orders-empty")).first()).toBeVisible({ timeout: 15_000 });
}

// THE WHEN — Orders › Problem, the order's row menu, Resolve Dispute, then the confirm (#262): Batal once (nothing may be
// sent), the item again, the yes. Returns the OrderStatusChange the yes sent and what the confirm showed before it.
async function resolveDispute(page: Page, orderId: string, ref: string) {
  await openOrdersTab(page, "problem", ref);
  await expect(page.getByTestId(`order-row-${orderId}`)).toBeVisible({ timeout: 15_000 });
  let early = 0;
  const countMoves = (req: Request) => {
    if (req.url().endsWith(`${RPC}/OrderStatusChange`)) early++;
  };
  page.on("request", countMoves);
  const confirm = page.getByRole("alertdialog", { name: "Resolve Dispute" });
  const item = page.getByTestId(`order-resolveDispute-${orderId}`);
  const press = async () => {
    await page.getByTestId(`order-actions-${orderId}`).click();
    await expect(item).toBeVisible();
    await expect.soft(item).toContainText("Resolve Dispute");
    await item.click();
    await expect(confirm).toBeVisible();
  };
  const read = async (id: string) =>
    ((await confirm.getByTestId(id).textContent({ timeout: 5_000 }).catch(() => null)) ?? "").trim();

  // First press — the confirm, answered Batal.
  await press();
  const asked = {
    message: await read("order-move-confirm-message"),
    from: await read("order-move-confirm-from"),
    to: await read("order-move-confirm-to"),
    statusAfterBatal: "",
    sentBeforeYes: 0,
  };
  await confirm.getByTestId("confirm-dismiss").click();
  await expect(confirm).toBeHidden();
  await page.waitForTimeout(500);
  asked.statusAfterBatal = (await orderOf(page, orderId)).status ?? "";

  // Second press — the yes.
  await press();
  page.off("request", countMoves);
  asked.sentBeforeYes = early;
  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderStatusChange`)),
    confirm.getByTestId("confirm-action").click(),
  ]);
  expect(answer.status(), await answer.text()).toBe(200);
  const body = (await answer.json()) as { results: MoveResult[] };
  expect(body.results[0]?.moved, `resolve #${orderId}: ${body.results[0]?.refusedReason}`).toBe(true);
  await expect.soft(confirm).toBeHidden();

  return {
    sent: JSON.parse(answer.request().postData() ?? "{}") as { orderIds?: string[]; to?: string },
    asked,
  };
}

// ── the ground ──────────────────────────────────────────────────────────────────────────────────────────────────────────

async function seed(browser: Browser) {
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.team = await team(`E2E Resolve Seller ${SUFFIX}`, `RDS${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E Resolve WH ${SUFFIX}`, `RDW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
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
    name: `Resolve crew ${SUFFIX}`,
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
  ground.shop = await shop(`E2E Sengketa Shop ${SUFFIX}`, `RDP${SUFFIX}`);

  // The product's units on the warehouse's rack, paid from the seller's operational account.
  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `rd-${SUFFIX}` })).rack.id);
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Resolve ${SUFFIX}` })).category.id;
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
      name: `E2E resolve ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `E2E-RSD-${SUFFIX}`,
      openingBalance: 0,
      openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
    })
  ).account.id;
  await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
    teamId: ground.team,
    accountId: account,
    operational: true,
  });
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

  // GIVEN — the order placed by root, walked by the warehouse to the courier (confirmed, packed, handed over), then
  // marked shipped and a problem by the selling team.
  const place = async (slot: string, shopId: string) => {
    const placed = await ok(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-resolve-${slot}-${SUFFIX}`,
      shipmentChannelId: "1",
      teamId: ground.team,
      shopId,
      warehouseId: ground.warehouse,
      customerName: `E2E Resolve Buyer ${slot} ${SUFFIX}`,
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
    for (const to of ["SHIPPED", "PROBLEM"]) {
      await move(page, ground.team, id, to);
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

// ── (status: problem · 1 order) ─────────────────────────────────────────────────────────────────────────────────────────

test.describe("selling:owner wants to resolve a dispute (status: problem · 1 order)", () => {
  test("selling:owner resolve dispute order", async ({ page, browser }) => {
    const orderId = ground.orders[OWNER.key]!;
    const ref = refOf(OWNER.key);
    await signInAs(page, OWNER.key);

    // GIVEN — problem: something went wrong on the platform, and the dispute is open.
    expect((await orderOf(page, orderId)).status).toBe("ORDER_STATUS_PROBLEM");

    // WHEN — Orders › Problem, the row's menu, Resolve Dispute; the confirm (Batal once, then the yes).
    const { sent, asked } = await resolveDispute(page, orderId, ref);
    expect.soft(sent.orderIds?.map(String)).toEqual([orderId]);
    expect.soft(sent.to).toBe("ORDER_STATUS_COMPLETED");

    await test.step("then: status changed from problem to completed", async () => {
      expect.soft((await orderOf(page, orderId)).status).toBe("ORDER_STATUS_COMPLETED");
      await openOrdersTab(page, "problem", ref);
      await expect.soft(page.getByTestId(`order-row-${orderId}`)).toHaveCount(0);
      await openOrdersTab(page, "completed", ref);
      const row = page.getByTestId(`order-row-${orderId}`);
      await expect.soft(row).toBeVisible();
      await expect.soft(row.getByTestId("order-status-8")).toBeVisible();
    });

    await test.step("then: needs confirm in frontend", async () => {
      expect.soft(asked.message, "the confirm names the order").toContain(ref);
      expect.soft(asked.from, "the move's from badge").toBe("Problem");
      expect.soft(asked.to, "the move's to badge").toBe("Completed");
      expect.soft(asked.statusAfterBatal, "Batal moved nothing").toBe("ORDER_STATUS_PROBLEM");
      expect.soft(asked.sentBeforeYes, "OrderStatusChange calls before the yes").toBe(0);
    });

    await test.step("then: resolve recorded in order timeline", async () => {
      await page.goto(`/orders/${orderId}`);
      await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 15_000 });
      await expect.soft(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "completed");
      const timeline = page.getByTestId("section-timeline");
      const step = timeline.getByTestId("order-timeline-completed");
      await expect.soft(step).toHaveCount(1);
      await expect.soft(step).toContainText("Order completed");
      await expect.soft(step).toContainText("Seller");
      await expect.soft(step).toContainText(nameOf(OWNER.key));
      // The dispute it closed stays on the timeline.
      await expect.soft(timeline.getByTestId("order-timeline-problem")).toHaveCount(1);

      const logs = (await orderOf(page, orderId)).timelineLogs ?? [];
      const rows = logs.filter((l) => l.status === "ORDER_STATUS_COMPLETED");
      expect.soft(rows.length, "completed rows on the record's timeline").toBe(1);
      expect.soft(rows[0]?.from).toBe("ORDER_TIMELINE_FROM_SELLING");
      expect.soft(String(rows[0]?.actorId ?? "")).toBe(ground.users[OWNER.key]);
      // Written after the problem row (the timeline reads oldest first).
      const at = (status: string) => logs.findIndex((l) => l.status === status);
      expect.soft(at("ORDER_STATUS_COMPLETED"), "the resolve follows the problem").toBeGreaterThan(at("ORDER_STATUS_PROBLEM"));
      expect.soft(at("ORDER_STATUS_PROBLEM")).toBeGreaterThan(-1);
    });

    const wh = await crewPage(browser);
    try {
      await test.step("then: warehouse sees order completed", async () => {
        await wh.goto(`/orders/${orderId}`);
        const detail = wh.getByTestId("order-detail-page");
        await expect(detail).toBeVisible({ timeout: 15_000 });
        await expect.soft(detail.getByTestId("order-status-8").first()).toBeVisible();
        await wh.getByTestId("order-detail-tab-timeline").click();
        await expect(wh.getByTestId("order-detail-timeline")).toBeVisible();
        await expect.soft(wh.getByTestId("order-timeline-completed")).toHaveCount(1);
        await expect.soft(wh.getByTestId("order-timeline-completed-by")).toContainText(userOf(OWNER.key));

        // Its Orders › Semua: the order, with the Completed badge.
        await wh.goto(`/warehouse-orders?step=all&q=${ref}`);
        await expect(wh.getByTestId("pick-tab-all")).toHaveAttribute("aria-selected", "true");
        const row = wh.getByTestId(`pick-queue-row-${orderId}`);
        await expect.soft(row).toBeVisible({ timeout: 15_000 });
        await expect.soft(row.getByTestId("order-status-8")).toBeVisible();

        expect.soft((await orderOf(wh, orderId, ground.warehouse)).status, "the order as the warehouse reads it").toBe(
          "ORDER_STATUS_COMPLETED",
        );
      });
    } finally {
      await wh.close();
    }
  });
});
