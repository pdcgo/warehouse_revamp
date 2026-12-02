import { expect, test } from "@playwright/test";
import type { Browser, Page, Request } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// ── THE WAREHOUSE'S ORDER PAGE HAS NO SETTLEMENT TAB (backlog #194) ──────────────────────────────────────────────────
//
// Business rules:
// - the-warehouse-order-page-has-no-settlement-tab (docs/technical/frontend/order_detail_decision.md): the warehouse's
//   order page (`/orders/:orderId` for a WAREHOUSE team — WarehouseOrderDetail) has two tabs, *Info* and *Timeline*. The
//   Settlement tab is gone (its test id `order-detail-tab-settlement` with it), and the page sends NO settlement read: a
//   warehouse never reads the seller's settlement (the read is refused anyway, so the tab could only say *Not settled
//   yet*). Not changed: the selling team's order page and the root team's keep their Settlement section.
// - #183 rides along: the order the warehouse opens is Packed (ORDER_STATUS_PACKED, its timeline step
//   `order-timeline-packed` reads *Packed*) — docs/business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too.
//
// No acceptance row covers it (the hand-off: none in docs/acceptances), so the steps are plain regression checks.
//
// How it is read:
// - the warehouse owner opens the order of a selling team that ships from its warehouse: `order-detail-tab-info` and
//   `order-detail-tab-timeline` drawn, the tab list holds exactly those two, no `order-detail-tab-settlement`, no
//   `section-settlement`; every request the page sends from the navigation on is collected (page.on("request")) and none
//   goes to settlement's `SettlementService` (a Connect URL: `…/warehouse.settlement.v1.SettlementService/<Method>` — a
//   DOT before the service, so the match is `.SettlementService/`, never `/SettlementService/`).
// - the positive control, the same collector on the selling team's own page of the same order: its Settlement section is
//   drawn, it DOES read `SettlementService/OrderSettlementDetail` (so the collector would have caught one), and the read
//   is not refused (no `settlement-read-error`).
//
// GROUND (beforeAll, as root, through the API): a selling team of its own (root owns it) with a selling:owner, a
// warehouse it ships from and returns to with a warehouse:owner, a Shopee shop (root and the selling owner on it), 5
// units of one product accepted onto a rack there, and ONE order of 1 unit the warehouse walked PROCESSED → PACKED.
// Every name, code and username carries this file's own prefix (WN… / e2ewnt…) and the run's SUFFIX.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-nosettle-pass-1";
const PRODUCT = `Kopi Tanpa Settlement ${SUFFIX}`;
const SKU = `WNK${SUFFIX}`;
const SELLER = "sown";
const WAREHOUSE = "wown";

const userOf = (key: string) => `e2ewnt${key}${SUFFIX}`;
const REF = `WN${SUFFIX}ORDER`;
// A settlement service read, as a Connect URL names it (`…/warehouse.settlement.v1.SettlementService/<Method>`).
const SETTLEMENT_READ = /\.SettlementService\//;

const ground = {
  team: "",
  warehouse: "",
  order: "",
};

// ── the session ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// An RPC as the signed-in person; it must answer 200 — its JSON body.
async function ok<T = any>(page: Page, method: string, body: unknown): Promise<T> {
  const res = await page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const answer = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });
      const text = await answer.text();
      let json: any = {};
      try {
        json = JSON.parse(text);
      } catch {
        json = { raw: text };
      }

      return { status: answer.status, body: json };
    },
    [method, body, API_URL] as const,
  );
  expect(res.status, `${method}: ${JSON.stringify(res.body)}`).toBe(200);

  return res.body as T;
}

// Sign in, and work in the given team (the active team is per tab, in sessionStorage — TeamContext).
async function signInAs(page: Page, key: string, teamId: string) {
  await signIn(page, userOf(key), PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

// Every settlement-service request the page sends from now on.
function watchSettlementReads(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (req: Request) => {
    if (SETTLEMENT_READ.test(req.url())) seen.push(req.url());
  });

  return seen;
}

// ── the ground ──────────────────────────────────────────────────────────────────────────────────────────────────────────

async function seed(browser: Browser) {
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.team = await team(`E2E No Settlement Seller ${SUFFIX}`, `WNT${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E No Settlement WH ${SUFFIX}`, `WNW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
  });
  await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 1, minFee: 0 });

  const seller = await ok(page, "user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: userOf(SELLER),
    password: PASSWORD,
    name: `No Settlement selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: ground.warehouse,
    username: userOf(WAREHOUSE),
    password: PASSWORD,
    name: `No Settlement warehouse:owner ${SUFFIX}`,
    role: "ROLE_WAREHOUSE_OWNER",
  });

  const shop = String(
    (
      await ok(page, "selling.v1.ShopService/ShopCreate", {
        teamId: ground.team,
        name: `E2E No Settlement Shop ${SUFFIX}`,
        shopCode: `WNP${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  // Root first — the first grant is the shop's primary CS; the seller's owner on it too.
  await ok(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: shop, userId: ROOT_USER_ID });
  await ok(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: shop, userId: String(seller.user.id) });

  // 5 units of the product on the warehouse's rack, paid from the seller's operational account.
  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `wnt-${SUFFIX}` })).rack.id);
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E No Settlement ${SUFFIX}` })).category.id;
  const product = (
    await ok(page, "product.v1.ProductService/ProductCreate", { teamId: ground.team, productCodePart: SKU, name: PRODUCT, categoryId: category })
  ).product;
  const account = (
    await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: ground.team,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E no settlement ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `E2E-WNT-${SUFFIX}`,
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
    items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, count: 5, total: 50_000 }],
  });
  await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: 5, placements: [{ placementId: rack, quantity: 5 }] }],
  });

  // The order, shipped from the warehouse; the warehouse confirms it and packs it (#183: PACKED).
  const placed = await ok(page, "selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-wnt-order-${SUFFIX}`,
    shipmentChannelId: "1",
    teamId: ground.team,
    shopId: shop,
    warehouseId: ground.warehouse,
    customerName: `E2E No Settlement Buyer ${SUFFIX}`,
    platformTotal: 100_000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    orderExternalRefId: REF,
    items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, quantity: 1 }],
  });
  ground.order = String(placed.order.id);
  for (const to of ["ORDER_STATUS_PROCESSED", "ORDER_STATUS_PACKED"]) {
    const moved = await ok<{ results: { moved?: boolean; refusedReason?: string }[] }>(page, "selling.v1.OrderService/OrderStatusChange", {
      teamId: ground.warehouse,
      orderIds: [ground.order],
      to,
    });
    expect(moved.results[0]?.moved, `→ ${to}: ${moved.results[0]?.refusedReason}`).toBe(true);
  }

  await page.close();
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  await seed(browser);
});

// ── the warehouse's order page ──────────────────────────────────────────────────────────────────────────────────────────

test("warehouse:owner opens a selling team's order — Info and Timeline only, no Settlement tab, no settlement read", async ({
  page,
  browser,
}) => {
  await signInAs(page, WAREHOUSE, ground.warehouse);
  const reads = watchSettlementReads(page);
  reads.length = 0;

  await page.goto(`/orders/${ground.order}`);
  await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 15_000 });
  // The warehouse's own page (the tabbed one), on the order it ships.
  await expect(page.getByTestId("order-detail-tabs")).toBeVisible();

  await test.step("the warehouse's page draws Info and Timeline, and no Settlement tab", async () => {
    await expect.soft(page.getByTestId("order-detail-tab-info")).toBeVisible();
    await expect.soft(page.getByTestId("order-detail-tab-info")).toHaveText("Info");
    await expect.soft(page.getByTestId("order-detail-tab-timeline")).toBeVisible();
    await expect.soft(page.getByTestId("order-detail-tab-timeline")).toHaveText("Timeline");
    await expect.soft(page.getByTestId("order-detail-tab-settlement")).toHaveCount(0);
    await expect.soft(page.getByTestId("order-detail-tabs").getByRole("tab"), "exactly two tabs").toHaveCount(2);
    await expect.soft(page.getByRole("tab", { name: /settlement/i })).toHaveCount(0);
    await expect.soft(page.getByTestId("section-settlement")).toHaveCount(0);
  });

  await test.step("regression #183: its Timeline shows the Packed step", async () => {
    await page.getByTestId("order-detail-tab-timeline").click();
    await expect(page.getByTestId("order-detail-timeline")).toBeVisible();
    await expect.soft(page.getByTestId("order-timeline-packed")).toHaveCount(1);
    await expect.soft(page.getByTestId("order-timeline-packed")).toContainText("Packed");
    await page.getByTestId("order-detail-tab-info").click();
  });

  await test.step("no settlement read while the page loads and its tabs are opened", async () => {
    // Every query of the page has gone out by now (both tabs were opened); a little longer for a late one.
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(1_500);
    expect.soft(reads, "requests to SettlementService").toEqual([]);
  });

  // The positive control: the same collector on the selling team's own page of the same order.
  const seller = await browser.newPage();
  try {
    await signInAs(seller, SELLER, ground.team);
    const sellerReads = watchSettlementReads(seller);
    sellerReads.length = 0;

    await test.step("regression: the selling team's own page of the same order keeps its Settlement section, and reads it", async () => {
      const read = seller.waitForResponse((res) => res.url().endsWith("/warehouse.settlement.v1.SettlementService/OrderSettlementDetail"), {
        timeout: 20_000,
      });
      await seller.goto(`/orders/${ground.order}`);
      await expect(seller.getByTestId("order-detail-page")).toBeVisible({ timeout: 15_000 });
      await expect.soft(seller.getByTestId("section-settlement")).toBeVisible();
      const answer = await read.catch(() => null);
      expect.soft(answer, "the seller's page reads its settlement").not.toBeNull();
      expect.soft(sellerReads.some((url) => url.endsWith("SettlementService/OrderSettlementDetail")), "the collector saw it").toBe(true);
      await expect.soft(seller.getByTestId("settlement-read-error"), "the seller's read is not refused").toHaveCount(0);
    });
  } finally {
    await seller.close();
  }
});
