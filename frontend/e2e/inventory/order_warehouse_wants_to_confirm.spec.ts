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
// - the warehouse's tabs are its steps (the-warehouse-tabs-are-the-processed-steps): To Confirm is pending, Dikemas
//   (Packing, #239 the-steps-read-dikemas-then-selesai-dikemas) is processed; Mark Packed is the pick page's count
//   (the-item-scans-live-on-the-page) — #183 renamed the status picked → packed
//   (the-picked-status-is-renamed-packed-inside-too), so the order reads Packed (Selesai dikemas) after it.
// - hfrada's pages (#238): a list row opens the order's own page `/warehouse-orders/<id>/detail` (a page to READ — no
//   step move on it); the pick page `/warehouse-orders/<id>` hears a scanner without a field and marks the ticked,
//   fulfilled orders packed (the-pick-page-takes-any-number-of-orders, a-product-is-fulfilled-by-scan-or-by-hand,
//   checked-orders-are-marked-picked); a step move lives on the list — the row's ⋯
//   (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click).
// - hfrada's 688b32d2 (warehouse_order_list_decision.md the-rows-button-is-its-steps-main-action,
//   a-rows-button-shows-only-from-1440): a row's one button is its step's MAIN action — on To confirm *Print Label*, the
//   print page — and shows only from 1440 wide; *Confirm* is no row button any more: the move pending → processed is the
//   row's ⋯ › *Move to Packing* (`pick-queue-move-<id>-confirm`) or the bar's Change Status.
// - hfrada's 3fd4427b (docs/technical/frontend/warehouse_order_list_decision.md
//   a-move-confirms-first-and-a-bulk-one-lists-its-orders): EVERY move on the warehouse list asks first — the shared
//   ConfirmDialog (an alertdialog) titled and answered with the act's words, *Move to Packing*; one order is named in
//   its sentence, a bulk move LISTS its orders (OrderConfirmList, `pick-queue-move-confirm-order-<id>`); nothing is sent
//   until its yes. 642c852c renamed the bar's Change Step → Change Status (its test ids kept).
//
// The ground (beforeAll, root): one warehouse (10% fee) with a rack; one seller (its return warehouse = that warehouse)
// with a shop and a product restocked onto the rack; THREE orders placed by root on that shop, 2 units each, left
// pending — one for the 1-order given, two for the multi-orders given. A selling:owner of the seller reads the selling
// team's side.
//
// The WHEN:
//   (status: pending · 1 order)     — the owner opens the order from the To Confirm tab of Orders (its own page), then,
//                                    on the list, confirms it from the row: its ⋯ › Move to Packing (the business flow:
//                                    open the web, set Processed — since #238 the order's page carries no step move, the
//                                    list does; since 688b32d2 Confirm is no row button, the ⋯ holds the move) and says
//                                    yes to its confirm (3fd4427b), which names the order.
//   (status: pending · multi orders) — the owner ticks its two orders on To Confirm and moves them with the bulk bar's
//                                    Change Status › Move to Packing, yes to the confirm that lists both — ONE
//                                    OrderStatusChange for both. (Change Status offers *Paksa Selesai Dikemas* only for
//                                    ticked Dikemas orders — never for these pending ones.)
//
// How each then is read:
// - `status changed from pending to processed` — the row leaves To Confirm, the order's page now reads Processed (the
//   status badge) and the order's own record says ORDER_STATUS_PROCESSED; on Orders it stands on the Packing tab.
// - `confirm recorded in order timeline` — the warehouse's order detail › Timeline: a Processed step, by the owner's user.
// - `selling team sees order processed` — the seller (selling:owner) opens the order: its stepper stands on processed and
//   its timeline shows the Processed step.
// - `package can be validated` — before the confirm the pick page left the order out (no count, no scan); after it, the
//   scan is heard, every product counts exact, the order's box ticks, Mark 1 Order Packed presses and the order is packed
//   (the file's when "validate package order", which was "pick order" when this check was first written as `order can be
//   picked`).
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

  // A HANDHELD SCANNER on the pick page — no field since #238 (useScannerEvents, a-product-is-fulfilled-by-scan-or-by-hand):
  // the code as a burst of keys and Enter, heard by the whole window from whatever is focused. Sent in one go from the
  // page, so a busy runner's gap between two keystrokes (over 100 ms starts the code again) can never split the burst.
  async function scanItem(page: Page, code: string) {
    await page.evaluate((c) => {
      const target = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
      for (const key of [...c, "Enter"]) target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }, code);
  }

  // The status changes this page has sent so far — so a confirm can be shown to have sent nothing before its yes.
  function watchMoves(page: Page) {
    const sent = { n: 0 };
    page.on("request", (req) => {
      if (req.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")) sent.n += 1;
    });
    return sent;
  }

  // A MOVE ON THE LIST CONFIRMS FIRST (3fd4427b, a-move-confirms-first-and-a-bulk-one-lists-its-orders): the
  // alertdialog titled with the act, its yes the act's own words; nothing sent before the yes, the yes sends ONE
  // OrderStatusChange (its answer returned) and the dialog closes.
  async function yesToTheMove(page: Page, act: string, sent: { n: number }): Promise<Response> {
    const dialog = page.getByRole("alertdialog", { name: act });
    await expect(dialog).toBeVisible();
    expect.soft(sent.n, "nothing is sent before the confirm's yes").toBe(0);
    const yes = dialog.getByTestId("confirm-action");
    await expect.soft(yes).toHaveText(act);
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
      yes.click(),
    ]);
    await expect(dialog).toBeHidden();
    return answer;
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

  // On Orders: the order has left To Confirm and stands on the Packing tab (Dikemas, #239).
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

    // WHEN — the order opened from To Confirm: its own page (#238, /warehouse-orders/<id>/detail) reads it pending, with
    // its goods. a-click-on-a-row-ticks-it-and-its-id-opens-it: a click on the row ticks it — its #id opens the order.
    await page.goto("/warehouse-orders");
    await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
    await page.getByTestId(`pick-queue-open-detail-${orderId}`).click();
    await expect(page).toHaveURL(new RegExp(`/warehouse-orders/${orderId}/detail$`));
    await expect(page.getByTestId("warehouse-order-items")).toContainText(SKU);
    // the-trail-and-the-notes-are-one-drawing: the page's trail draws each move's badges too, so the order's own status is
    // the one in its heading.
    await expect(page.getByTestId("warehouse-order-enter-heading").getByTestId("order-status-1")).toBeVisible();
    // picked-stands-between-confirmed-and-packed (pickable.ts): a Perlu konfirmasi order is no longer left out of the pick
    // — a pick from there confirms it on the way — so the pick page walks it already: in the walk, not left out, its
    // product's count at 0 of 2. (Was: left out, no count, no scan.)
    await page.goto(`/warehouse-orders/${orderId}`);
    await expect(page.getByTestId(`pick-scan-line-${ground.product}`)).toHaveAttribute("data-need", String(QTY));
    await expect(page.getByTestId(`pick-scan-line-${ground.product}`)).toHaveAttribute("data-have", "0");
    await expect(page.getByTestId(`pick-order-left-out-${orderId}`)).toHaveCount(0);
    // Back on the list, the row's ⋯ › Move forward to Picking — every act of a row is in its ⋯
    // (a-rows-acts-are-all-in-its-menu-by-status), in Ubah status's words (ubah-status-is-boxes-with-their-counts; processed
    // reads Picking — picked-stands-between-confirmed-and-packed) — then yes to its confirm (3fd4427b). One order alone
    // keeps the small dialog (a-bulk-dialog-lists-its-orders-with-a-box-each): its identity card and *Status changes*,
    // from To confirm to Picking.
    await page.goto("/warehouse-orders");
    await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId(`pick-queue-row-${orderId}`)).toBeVisible();
    await page.getByTestId(`pick-queue-actions-${orderId}`).click();
    const advance = page.getByTestId(`pick-queue-move-${orderId}-confirm`);
    await expect(advance).toHaveText("Move forward to Picking");
    const sent = watchMoves(page);
    await advance.click();
    const asked = page.getByRole("alertdialog");
    await expect.soft(asked.getByTestId("pick-queue-move-confirm-order")).toBeVisible();
    await expect.soft(asked.getByTestId("pick-queue-move-confirm-order").getByTestId("order-status-1")).toHaveText("To confirm");
    await expect.soft(asked.getByTestId("pick-queue-move-confirm-status-from")).toHaveText("To confirm");
    await expect.soft(asked.getByTestId("pick-queue-move-confirm-status-to")).toHaveText("Picking");
    const answer = await yesToTheMove(page, "Move forward to Picking", sent);

    await test.step("then: status changed from pending to processed", async () => {
      expect.soft(answer.status()).toBe(200);
      await expect.soft(page.getByTestId(`pick-queue-row-${orderId}`)).toHaveCount(0);
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PROCESSED");
      await page.goto(`/warehouse-orders/${orderId}/detail`);
      // the-trail-and-the-notes-are-one-drawing: the heading's badge (the trail draws the confirm's badges too).
      await expect.soft(page.getByTestId("warehouse-order-enter-heading").getByTestId("order-status-2")).toBeVisible();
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
      // (The check that a pending order was on no walk before the confirm is gone: picked-stands-between-confirmed-and-packed
      // walks it too now — read above, before the WHEN.)
      await page.goto(`/warehouse-orders/${orderId}`);
      await expect(page.getByTestId("pick-scan-hint")).toBeVisible();
      const cards = page.locator("[data-testid^='pick-line-'][data-total]");
      await expect(cards).toHaveCount(1);
      const card = page.getByTestId(`pick-line-${ground.product}`);
      await expect.soft(card).toContainText(SKU);
      await expect.soft(card).toHaveAttribute("data-total", String(QTY));
      for (let n = 0; n < QTY; n += 1) await scanItem(page, SKU);
      await expect(page.getByTestId(`pick-scan-line-${ground.product}`)).toHaveAttribute("data-exact", "true");
      // Every product counted: the order's box turns on — ticked, then Mark 1 Order Packed under the list.
      const box = page.getByTestId(`pick-order-check-${orderId}`);
      await expect(box.locator("input")).toBeEnabled();
      await box.click();
      const setPacked = page.getByTestId("pick-order-set-packed");
      await expect(setPacked).toBeEnabled();
      const [moved] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")),
        setPacked.click(),
      ]);
      expect.soft(moved.status()).toBe(200);
      // Packed: the order leaves the walk — listed under its new step — and the server says so.
      await expect.soft(page.getByTestId(`pick-order-row-${orderId}`).getByTestId("order-status-5")).toBeVisible();
      expect.soft(await statusOf(page, ground.warehouse, orderId)).toBe("ORDER_STATUS_PACKED");
    });
  });

  test(`${OWNER.given} confirm order (${MULTI_COND})`, async ({ page, browser }) => {
    await signIn(page, OWNER_USER, ground.warehouse);
    const orderIds = ground.orders.slice(1);
    expect(orderIds).toHaveLength(2);
    for (const id of orderIds) expect(await statusOf(page, ground.warehouse, id)).toBe("ORDER_STATUS_PENDING");

    // WHEN — both ticked on To Confirm and moved with the bulk card's Change Status › Move forward to Picking, then yes to
    // the confirm, which LISTS both orders and leaves none out. ubah-status-is-boxes-with-their-counts: Change Status opens
    // the boxes, each with how many of the ticked orders it takes; a-bulk-dialog-lists-its-orders-with-a-box-each: the
    // confirm is a table of them, each with its box, all ticked — the count reads *2 selected of 2 orders*.
    await page.goto("/warehouse-orders");
    await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
    for (const id of orderIds) {
      await expect(page.getByTestId(`pick-queue-row-${id}`)).toBeVisible();
      await page.getByTestId(`pick-queue-select-${id}`).click();
    }
    await expect(page.getByTestId("pick-queue-bulk-count")).toContainText("2");
    await page.getByTestId("pick-queue-bulk-move").click();
    // Change Status over two pending orders: Move forward to Picking, taking both. pick-is-one-act: Perlu konfirmasi's acts
    // are Maju ke Pengambilan · Daftar Ambil · Paksa Selesai Dikemas, so Force Packed IS offered for them now (was: for
    // Packing orders only).
    await expect(page.getByTestId("pick-queue-bulk-move-confirm")).toBeVisible();
    await expect.soft(page.getByTestId("pick-queue-bulk-move-confirm")).toContainText("Move forward to Picking");
    await expect.soft(page.getByTestId("pick-queue-bulk-move-confirm-count")).toHaveText("2");
    await expect.soft(page.getByTestId("pick-queue-bulk-force")).toContainText("Force Packed");
    const sent = watchMoves(page);
    await page.getByTestId("pick-queue-bulk-move-confirm").click();
    const dialog = page.getByRole("alertdialog", { name: "Move forward to Picking" });
    await expect(dialog).toBeVisible();
    // The count reads *2 selected of 2 orders* (its badge and its words side by side); the pill of the orders' status, To
    // confirm (1), counts the two.
    await expect.soft(dialog.getByTestId("pick-queue-move-confirm-count")).toHaveText(/^2 selected\s*of 2 orders$/);
    await expect.soft(dialog.getByTestId("pick-queue-move-confirm-from-1")).toHaveText("2");
    await expect.soft(dialog.getByTestId("pick-queue-move-confirm-to")).toContainText("Picking");
    for (const id of orderIds) {
      await expect.soft(dialog.getByTestId(`pick-queue-move-confirm-order-${id}`)).toBeVisible();
      await expect.soft(dialog.getByTestId(`pick-queue-move-confirm-take-${id}`)).toHaveAttribute("data-state", "checked");
    }
    await expect.soft(dialog.locator("[data-testid^='pick-queue-move-confirm-order-']")).toHaveCount(orderIds.length);
    await expect.soft(dialog.getByTestId("pick-queue-move-confirm-skipped")).toHaveCount(0);
    const answer = await yesToTheMove(page, "Move forward to Picking", sent);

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
