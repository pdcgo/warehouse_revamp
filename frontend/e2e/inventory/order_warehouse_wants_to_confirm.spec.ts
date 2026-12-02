import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ── warehouse:owner wants to confirm an order — confirm order's givens of docs/acceptances/inventory/order.md ────────
//
// confirm order's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the checks for
// its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows' statuses are
// the owner's, set by hand — never by this file.
//
// Checks docs 54 and 56 (e2e) as warehouse:owner only — an e2e given runs as its ONE role (e2e-tests-one-role); who
// else may act is proven by the Go acceptance tests. Their tests also read docs 55 / 57's thens (selling team sees,
// package can be validated, each order timeline).
// Removed: warehouse:admin / warehouse:staff of docs 54 and 56; the per-role `confirm recorded in analytic metric`
// tests (doc 55, ✅) with their metric shops — proven by order_acceptance_test.go › _55_TheConfirm.
// Seed words: Selling 1 = the E2E "Ocf Seller" team · Warehouse 1 = the E2E "Ocf Warehouse" team · Shop 1 = the E2E
// "Ocf Shop" · Product 1 = the E2E `CFP…` product · Rack 1 = the `ocf-…` shelf.
//
// Business rules:
// - docs/business/inventory/order.md, How Warehouse Process The Order — the warehouse's first step: staff open the web,
//   print the receipt and set the order Processed; picking starts from a processed order.
// - docs/business/order/context_decision.md — pending → processed is the WAREHOUSE's move ("the warehouse confirms, the
//   label printed"); one OrderStatusChange carries a whole list (one-status-change-for-every-plain-move), each order with
//   its own result; every move is written to the order's timeline with who made it.
// - the warehouse's tabs are its steps (the-warehouse-tabs-are-the-processed-steps): To Confirm is pending, Dikonfirmasi
//   (Confirmed) is processed; Mark Packed is the pick page's item scan (the-item-scans-live-on-the-page) — #183 renamed
//   the status picked → packed (the-picked-status-is-renamed-packed-inside-too), so the order reads Packed after it.
//
// The ground (beforeAll, root): one warehouse (10% fee) with a rack; one seller (its return warehouse = that warehouse)
// with a shop and a product restocked onto the rack; THREE orders placed by root on that shop, 2 units each, left
// pending — one for the 1-order given, two for the multi-orders given. A selling:owner of the seller reads the selling
// team's side.
//
// The WHEN:
//   (status: pending · 1 order)     — the owner opens the order from the To Confirm tab of Orders and presses Confirm
//                                    Order on its page (the business flow: open the web, set Processed).
//   (status: pending · multi orders) — the owner ticks its two orders on To Confirm and moves them with the bulk bar's
//                                    Change Step › Confirmed — ONE OrderStatusChange for both. (#182: Change Step adds
//                                    *Paksa Dikemas* only when every ticked order is Dikonfirmasi — never for these
//                                    pending ones.)
//
// How each then is read:
// - `status changed from pending to processed` — the order's page now reads Processed (the status badge) and the order's
//   own record says ORDER_STATUS_PROCESSED; on Orders it has left To Confirm and stands on the Confirmed tab.
// - `confirm recorded in order timeline` — the warehouse's order detail › Timeline: a Processed step, by the owner's user.
// - `selling team sees order processed` — the seller (selling:owner) opens the order: its stepper stands on processed and
//   its timeline shows the Processed step.
// - `package can be validated` — before the confirm the pick page offered no item scan; after it, the scan is there,
//   every line scans exact, Mark Packed presses and the order is packed (the file's when "validate package order", which
//   was "pick order" when this check was first written as `order can be picked`).
// - multi orders: the same three, for EACH of the two orders; the bulk move's one answer moved both.
test.describe("warehouse:owner wants to confirm an order", () => {
  test.describe.configure({ timeout: 180_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  // The one role the e2e givens run as.
  const OWNER = { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "own" } as const;

  const ONE_COND = "status: pending · 1 order";
  const MULTI_COND = "status: pending · multi orders";

  const QTY = 2;
  const ORDERS = 3;
  const STOCK = ORDERS * QTY + 4;
  const UNIT_COST = 10_000;
  const PLATFORM_TOTAL = 100_000;

  const username = (key: string) => `e2eocf${key}${SUFFIX}`;
  const OWNER_USER = username(OWNER.key);
  const SELLER_OWNER = username("sel");
  // Team codes are at most 10 characters.
  const SELLER_CODE = `CS${SUFFIX}`;
  const WH_CODE = `CW${SUFFIX}`;
  const SKU = `CFP${SUFFIX}`;

  const ground = {
    seller: "",
    warehouse: "",
    product: "",
    shop: "",
    // [the 1-order given's order, the multi-orders given's two].
    orders: [] as string[],
  };

  // The order's own record, read with the page's signed-in token — its status, as the server keeps it.
  async function statusOf(page: Page, team: string, orderId: string): Promise<string> {
    const res = await api(page, "selling.v1.OrderService/OrderDetail", { teamId: team, orderId });
    return String(res.order?.status ?? "");
  }

  async function signIn(page: Page, user: string, team: string) {
    await login(page, user, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);

    ground.seller = await team(`E2E Ocf Seller ${SUFFIX}`, SELLER_CODE, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E Ocf Warehouse ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
    const rack = String(
      (await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `ocf-${SUFFIX}`, name: "E2E ocf shelf" }))
        .rack.id,
    );
    await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
    await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
    });

    // The owner's user, and the seller's owner who reads the selling team's side.
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: ground.warehouse,
      username: OWNER_USER,
      password: PASSWORD,
      name: `Ocf ${OWNER.given} ${SUFFIX}`,
      role: OWNER.role,
    });
    const sellerOwner = String(
      (
        await api(page, "user.v1.UserService/CreateUser", {
          teamId: ground.seller,
          username: SELLER_OWNER,
          password: PASSWORD,
          name: `Ocf selling:owner ${SUFFIX}`,
          role: "ROLE_SELLING_OWNER",
        })
      ).user.id,
    );

    // The seller's product, restocked from its supplier and accepted onto the warehouse's rack.
    const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Ocf Cat ${SUFFIX}` });
    ground.product = String(
      (
        await api(page, "product.v1.ProductService/ProductCreate", {
          teamId: ground.seller,
          productCodePart: SKU,
          name: `E2E ${SKU}`,
          categoryId: category.category.id,
        })
      ).product.id,
    );
    const supplier = String(
      (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: ground.seller, name: `E2E Ocf Supplier ${SUFFIX}` }))
        .supplier.id,
    );
    const account = String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.seller,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E Ocf BCA ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `87${SUFFIX}01`,
          openingBalance: 10_000_000,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );
    await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId: ground.seller,
      accountId: account,
      operational: true,
    });
    const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
      financeAccountId: account,
      items: [{ productId: ground.product, productCode: SKU, name: `E2E ${SKU}`, count: STOCK, total: UNIT_COST * STOCK, supplierId: supplier }],
    });
    await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.warehouse,
      requestId: raised.request.id,
      lines: (raised.request.items as { id: string }[]).map((item) => ({
        itemId: item.id,
        receivedCount: STOCK,
        placements: [{ placementId: rack, quantity: STOCK }],
      })),
    });

    // The seller's shop, its owner on it.
    ground.shop = String(
      (
        await api(page, "selling.v1.ShopService/ShopCreate", {
          teamId: ground.seller,
          name: `E2E Ocf Shop ${SUFFIX}`,
          shopCode: `CF${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.seller, shopId: ground.shop, userId: sellerOwner });

    // GIVEN — three pending orders on the warehouse, placed by root.
    for (let n = 1; n <= ORDERS; n += 1) {
      const orderRef = `OCF${SUFFIX}${OWNER.key.toUpperCase()}${n}`;
      const made = await api(page, "selling.v1.OrderService/OrderCreate", {
        idempotencyKey: `e2e-ocf-${SUFFIX}-${OWNER.key}-${n}`,
        shipmentChannelId: "1",
        teamId: ground.seller,
        shopId: ground.shop,
        warehouseId: ground.warehouse,
        customerName: `E2E Ocf Buyer ${OWNER.key} ${n}`,
        platformTotal: PLATFORM_TOTAL,
        platformCreatedAtUnix: Math.floor(Date.now() / 1000),
        orderExternalRefId: orderRef,
        items: [{ productId: ground.product, productCode: SKU, name: `E2E ${SKU}`, quantity: QTY }],
      });
      ground.orders.push(String(made.order.id));
    }

    await page.close();
  });

  // On Orders: the order has left To Confirm and stands on the Confirmed tab.
  async function expectOnConfirmedTab(page: Page, orderIds: string[]) {
    await page.goto("/warehouse-orders");
    await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("pick-queue-table")).toBeVisible();
    for (const id of orderIds) await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toHaveCount(0);
    await page.getByTestId("pick-tab-confirm").click();
    await expect(page.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true");
    for (const id of orderIds) await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toBeVisible();
  }

  // The warehouse's order detail › Timeline: a Processed step, by the owner's user.
  async function expectConfirmInTimeline(page: Page, orderId: string) {
    await page.goto(`/orders/${orderId}`);
    await expect(page.getByTestId("order-detail-page")).toBeVisible();
    await page.getByTestId("order-detail-tab-timeline").click();
    await expect(page.getByTestId("order-detail-timeline")).toBeVisible();
    await expect.soft(page.getByTestId("order-timeline-processed")).toHaveCount(1);
    await expect.soft(page.getByTestId("order-timeline-processed-by")).toContainText(OWNER_USER);
  }

  // The seller (selling:owner) opens the order: its stepper stands on processed, its timeline shows the Processed step.
  async function expectSellerSeesProcessed(seller: Page, orderId: string) {
    await seller.goto(`/orders/${orderId}`);
    await expect(seller.getByTestId("order-detail-page")).toBeVisible();
    await expect.soft(seller.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "processed");
    await expect.soft(seller.getByTestId("section-timeline").getByTestId("order-timeline-processed")).toBeVisible();
  }

  test(`${OWNER.given} confirm order (${ONE_COND})`, async ({ page, browser }) => {
    await signIn(page, OWNER_USER, ground.warehouse);
    const orderId = ground.orders[0]!;
    expect(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PENDING");

    // WHEN — the order opened from To Confirm, and Confirm Order pressed on its page.
    await page.goto("/warehouse-orders");
    await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
    await page.getByTestId(`pick-queue-row-${orderId}`).locator("td").nth(1).click();
    await expect(page).toHaveURL(new RegExp(`/warehouse-orders/${orderId}$`));
    await expect(page.getByTestId("pick-list-table")).toContainText(SKU);
    await expect(page.getByTestId("order-status-1")).toBeVisible();
    // Pending: nothing to scan yet — the scan is a processed order's.
    const scanBefore = await page.getByTestId("pick-scan-input").count();
    const advance = page.getByTestId("pick-order-advance");
    await expect(advance).toContainText("Confirm Order");
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
      advance.click(),
    ]);

    await test.step("then: status changed from pending to processed", async () => {
      expect.soft(answer.status()).toBe(200);
      await expect.soft(page.getByTestId("order-status-2")).toBeVisible();
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PROCESSED");
      await expectOnConfirmedTab(page, [orderId]);
    });

    await test.step("then: confirm recorded in order timeline", async () => {
      await expectConfirmInTimeline(page, orderId);
    });

    await test.step("then: selling team sees order processed", async () => {
      const seller = await browser.newPage();
      await signIn(seller, SELLER_OWNER, ground.seller);
      await expectSellerSeesProcessed(seller, orderId);
      await seller.close();
    });

    await test.step("then: package can be validated", async () => {
      expect.soft(scanBefore).toBe(0);
      await page.goto(`/warehouse-orders/${orderId}`);
      const scan = page.getByTestId("pick-scan-input");
      await expect(scan).toBeVisible();
      const lines = page.locator("[data-testid^='pick-scan-line-']");
      await expect(lines).toHaveCount(1);
      const line = lines.first();
      await expect.soft(line).toHaveAttribute("data-code", SKU);
      await expect.soft(line).toHaveAttribute("data-quantity", String(QTY));
      for (let n = 0; n < QTY; n += 1) {
        await scan.fill(SKU);
        await scan.press("Enter");
      }
      await expect(line).toHaveAttribute("data-exact", "true");
      await page.getByTestId("pick-order-set-packed").click();
      await expect.soft(page.getByTestId("pick-order-advance")).toContainText("Mark Handed Over");
      await expect.soft(page.getByTestId("order-status-5")).toBeVisible();
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PACKED");
    });
  });

  test(`${OWNER.given} confirm order (${MULTI_COND})`, async ({ page, browser }) => {
    await signIn(page, OWNER_USER, ground.warehouse);
    const orderIds = ground.orders.slice(1);
    expect(orderIds).toHaveLength(2);
    for (const id of orderIds) expect(await statusOf(page, ground.warehouse, id)).toBe("ORDER_STATUS_PENDING");

    // WHEN — both ticked on To Confirm and moved with the bulk bar's Change Step › Confirmed.
    await page.goto("/warehouse-orders");
    await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
    for (const id of orderIds) {
      await expect(page.getByTestId(`pick-queue-row-${id}`)).toBeVisible();
      await page.getByTestId(`pick-queue-select-${id}`).click();
    }
    await expect(page.getByTestId("pick-queue-bulk-count")).toContainText("2");
    await page.getByTestId("pick-queue-bulk-move").click();
    // Change Step over two pending orders: Confirmed — and no Paksa Dikemas (#182 offers it for Dikonfirmasi orders).
    await expect(page.getByTestId("pick-queue-bulk-move-confirm")).toBeVisible();
    await expect.soft(page.getByTestId("pick-queue-bulk-force")).toHaveCount(0);
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
      page.getByTestId("pick-queue-bulk-move-confirm").click(),
    ]);

    await test.step("then: status of every order changed from pending to processed", async () => {
      expect.soft(answer.status()).toBe(200);
      const results = ((await (answer as Response).json()) as { results: { orderId: string; moved?: boolean; status?: string }[] })
        .results;
      // ONE call carried both, and each came back moved.
      expect.soft(results.map((x) => x.orderId).sort()).toEqual([...orderIds].sort());
      for (const x of results) {
        expect.soft(x.moved).toBe(true);
        expect.soft(x.status).toBe("ORDER_STATUS_PROCESSED");
      }
      for (const id of orderIds) expect.soft(await statusOf(page, ground.warehouse, id)).toBe("ORDER_STATUS_PROCESSED");
      await expectOnConfirmedTab(page, orderIds);
    });

    await test.step("then: confirm recorded in each order timeline", async () => {
      for (const id of orderIds) await expectConfirmInTimeline(page, id);
    });

    await test.step("then: selling team sees every order processed", async () => {
      const seller = await browser.newPage();
      await signIn(seller, SELLER_OWNER, ground.seller);
      for (const id of orderIds) await expectSellerSeesProcessed(seller, id);
      await seller.close();
    });
  });
});
