import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ── warehouse:owner wants to pick goods for many orders — bulk pick order's givens of docs/acceptances/inventory/order.md
//
// bulk pick order's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the checks
// for its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows' statuses are
// the owner's, set by hand — never by this file.
//
// Checks doc 61 (e2e) as warehouse:owner only — an e2e given runs as its ONE role (e2e-tests-one-role); who else may act
// is proven by the Go acceptance tests. Its test also reads doc 62's then (order stays processed).
// Removed: warehouse:admin / warehouse:staff of doc 61; doc 63 `(… grouped by order)` (frontend ✅) — proven by
// frontend/src/pages/warehouse-order-pick/stories/Products.stories.tsx › ByAwb (the retired bulk pick page's
// ByOrder story went with it, #238).
// Seed words: Selling 1 = the E2E "Obp Seller" team · Warehouse 1 = the E2E "Obp Warehouse" team · Shop 1 = the E2E
// "Obp Shop" · the case names no product or rack (P / Q and racks A, B, C are this file's own).
//
// Business rules:
// - docs/business/inventory/order.md, How Warehouse Process The Order › Order Picked Process — the crew walks the racks
//   and takes the goods ("All Goods Taken From Placement"), then checks each parcel on its order's page and sets Packed.
// - docs/technical/frontend/warehouse_order_list_decision.md — the-bulk-pick-list-prototype-is-accepted: Daftar Ambil
//   (Pick List) on the Dikonfirmasi tab's bulk bar opens the ticked orders' pick list; Per Produk (first) gives each
//   product's total and each rack's quantity, Per Pesanan each order's products with the racks ITS take used — 🔄 folded
//   into ONE pick page (docs/technical/frontend/warehouse_order_pick_decision.md, the-pick-page-takes-any-number-of-orders,
//   #238): /warehouse-orders/pick?ids=… (`pick-order-page`), its view switch Produk (`pick-view-product`, first) | Per
//   AWB (`pick-view-awb`); a product card `pick-line-<p>` (data-total, its count `pick-scan-line-<p>` *0 / N*, *for N
//   orders*, a pill per rack `pick-shelf-<p>-<rack>`). The page moves an order only by its box and Mark N Orders Packed
//   (checked-orders-are-marked-picked) — opening and reading it moves nothing; the old page's *the orders stay
//   Confirmed* note went with it.
//   🔄 hfrada 61b116a7: the bulk card is *Ubah Status* and *Cetak Resi* only (ubah-status-is-boxes-with-their-counts), the
//   pick a box of Ubah Status's popup, *Daftar Ambil* / Pick List (`pick-queue-bulk-pick`, pick-is-one-act), which opens
//   the pick OVER the list as a dialog (`order-pick-dialog`, ambil-pesanan-is-a-dialog-and-its-page-stays — the page's
//   address still draws the same body); the count is two figures, Asked and Scanned (`pick-scan-line-<p>`'s data-need /
//   data-have, a-pick-card-shows-asked-and-scanned); the foot has two marks, *Picked* then *Packed* (pick-is-one-act).
//   The tab Dikonfirmasi (`step=confirm`, processed) reads Pengambilan / Picking (picked-stands-between-confirmed-and-packed).
// - docs/business/inventory/context_decision.md — an-order-takes-from-the-lowest-shelf-first: an order's take lowers the
//   shelf holding the FEWEST of the product first, so which racks each order's take drew from is known from the ground.
//
// The ground (beforeAll, root): one warehouse with three racks (A, B, C); one seller (return warehouse = it) with a shop.
// Two products: P restocked 1 onto rack A and 3 onto rack B (its whole stock), Q restocked 2 onto rack C. Three orders
// placed by root, in this order, and confirmed by root (each stands processed):
//   (1) P ×2 — the take empties A first (it holds fewest): A ×1, then B ×1
//   (2) P ×1 + Q ×1 — P from B ×1, Q from C ×1
//   (3) P ×1 — B ×1
// So P is shared by all three orders (total 4 = 2 + 1 + 1, on 2 racks: A ×1, B ×3) and Q is in one (total 1, C ×1 — the
// take's units, not the 2 the shelf holds). The orders' refs share a stem, so the list's search narrows to them.
//
// The WHEN — the owner opens the bulk pick list: Orders › Dikonfirmasi, the three orders ticked (narrowed by their ref),
// the bulk card's Ubah Status › Pick List (Daftar Ambil) — the one pick, over the list; (… grouped by product) reads the
// view it opens on, Produk.
//
// How each then is read:
// - `each product shown with total quantity and its racks` — Produk is the open view and lists exactly the two
//   products; each card's total is the sum over the ticked orders (P 4, Q 1 — the summary's Total 5) and its racks are
//   exactly the racks the takes drew from, each with the units to take there (P: A ×1, B ×3; Q: C ×1), nothing left
//   unrecorded (Tanpa rak 0); P is for 3 orders, Q for 1.
// - `order stays processed` — no status change is sent while the page is used, nothing is ticked and Mark Packed is
//   off, every order's own record still says ORDER_STATUS_PROCESSED, and on Orders each still stands on the Dikonfirmasi
//   tab.
test.describe("warehouse:owner wants to pick goods for many orders", () => {
  test.describe.configure({ timeout: 180_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  // The one role the e2e given runs as.
  const OWNER = { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "own" } as const;

  const COND_BY_PRODUCT = "status: processed · multi orders · grouped by product";

  // What each order holds, and the racks its take draws (lowest shelf first — see the ground above).
  const ON_A = 1; // P on rack A
  const ON_B = 3; // P on rack B
  const ON_C = 2; // Q on rack C
  const UNIT_COST = 10_000;
  const PLATFORM_TOTAL = 100_000;

  const USERNAME = `e2eobp${OWNER.key}${SUFFIX}`;
  // Team codes are at most 10 characters. SUFFIX is ONE per worker, shared by every spec file the worker runs, so each
  // code's prefix must be this file's alone: the YB… ones are.
  const SELLER_CODE = `YBS${SUFFIX}`;
  const WH_CODE = `YBW${SUFFIX}`;
  const SKU_P = `YBP${SUFFIX}${OWNER.key.toUpperCase()}`;
  const SKU_Q = `YBQ${SUFFIX}${OWNER.key.toUpperCase()}`;
  const RACK_A = `yba-${SUFFIX}`;
  const RACK_B = `ybb-${SUFFIX}`;
  const RACK_C = `ybc-${SUFFIX}`;
  // The marketplace ref. The orders share a stem, so the list's search narrows to exactly them.
  const STEM = `YBO${SUFFIX}${OWNER.key.toUpperCase()}`;
  const refOf = (n: number) => `${STEM}${n}`;

  type Ground = {
    seller: string;
    warehouse: string;
    racks: { a: string; b: string; c: string };
    p: string;
    q: string;
    orders: string[];
  };
  const ground: Ground = { seller: "", warehouse: "", racks: { a: "", b: "", c: "" }, p: "", q: "", orders: [] };

  // The order's own record, read with the page's signed-in token — its status, as the server keeps it.
  async function statusOf(page: Page, team: string, orderId: string): Promise<string> {
    const res = await api(page, "selling.v1.OrderService/OrderDetail", { teamId: team, orderId });
    return String(res.order?.status ?? "");
  }

  async function signIn(page: Page, user: string, team: string) {
    await login(page, user, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
  }

  // Watch the page for a status change being sent.
  function countMoves(page: Page) {
    const sent = { n: 0 };
    page.on("request", (req) => {
      if (req.url().endsWith("/warehouse.selling.v1.OrderService/OrderStatusChange")) sent.n += 1;
    });
    return sent;
  }

  // Orders › Dikonfirmasi, narrowed to the file's orders by their ref stem.
  async function openConfirmedTab(page: Page) {
    await page.goto(`/warehouse-orders?step=confirm&q=${STEM}`);
    await expect(page.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("pick-queue-table")).toBeVisible();
  }

  // THE WHEN — the three orders ticked on Dikonfirmasi, the bulk card's Ubah Status › Pick List (Daftar Ambil): the one
  // pick. ubah-status-is-boxes-with-their-counts: the card's own Pick List button is gone — *Ubah Status* opens the boxes,
  // and the pick is the *Daftar Ambil* box (`pick-queue-bulk-pick`, pick-is-one-act's kept test id);
  // ambil-pesanan-is-a-dialog-and-its-page-stays: it opens over the list, a dialog with no address of its own.
  async function openBulkPick(page: Page) {
    const ids = ground.orders;
    await openConfirmedTab(page);
    for (const id of ids) await expect(page.getByTestId(`pick-queue-row-${id}`)).toBeVisible();
    for (const id of ids) await page.getByTestId(`pick-queue-select-${id}`).click();
    await expect(page.getByTestId("pick-queue-bulk-count")).toContainText(`${ids.length} selected`);
    await page.getByTestId("pick-queue-bulk-move").click();
    const popup = page.getByTestId("pick-queue-bulk-popup");
    await expect(popup).toBeVisible();
    const pickBox = popup.getByTestId("pick-queue-bulk-pick");
    await expect(pickBox).toContainText("Pick List");
    await pickBox.click();
    await expect(page.getByTestId("order-pick-dialog")).toBeVisible();
    await expect(page.getByTestId("pick-order-page")).toBeVisible({ timeout: 15_000 });
    // Over the list: the page is still Orders.
    await expect(page).toHaveURL(/\/warehouse-orders\?/);
    // The pick holds exactly the ticked orders (was: its one address's ids).
    for (const id of ids) await expect(page.getByTestId(`pick-order-row-${id}`)).toBeVisible();
    await expect(page.getByTestId(/^pick-order-row-\d+$/)).toHaveCount(ids.length);
  }

  type Rack = { id: string; code: string; quantity: number };

  // A product card's racks (RackStack): exactly these pills, each with its own quantity, and no *no recorded rack* pill
  // (`pick-line-noshelf-<p>`) — the pills share the prefix `pick-shelf-<p>-`, so an exact count proves there is no other.
  async function expectRacks(page: Page, productId: string, racks: Rack[], what: string) {
    const card = page.getByTestId(`pick-line-${productId}`);
    const prefix = `pick-shelf-${productId}`;
    // Only the pills: each RackPill's rack name carries `<its id>-name` under the same prefix (hfrada's 85946fe4), and its
    // units circle `<its id>-count` (a-rack-is-a-pill-with-the-rack-icon, 🔄 2026-12-18: the units are a filled circle).
    await expect
      .soft(
        card.locator(`[data-testid^='${prefix}-']:not([data-testid$='-name']):not([data-testid$='-count'])`),
        `${what}: its racks, no more`,
      )
      .toHaveCount(racks.length);
    await expect.soft(page.getByTestId(`pick-line-noshelf-${productId}`), `${what}: nothing unrecorded`).toHaveCount(0);
    for (const rack of racks) {
      const cell = page.getByTestId(`${prefix}-${rack.id}`);
      await expect.soft(cell, `${what}: rack ${rack.code}`).toHaveAttribute("data-rack-code", rack.code);
      await expect.soft(cell, `${what}: rack ${rack.code}'s quantity`).toHaveAttribute("data-quantity", String(rack.quantity));
      await expect.soft(cell, `${what}: rack ${rack.code} as read`).toContainText(rack.code);
      // a-rack-is-a-pill-with-the-rack-icon (🔄 2026-12-18): the units read in the pill's filled circle, not as ×n.
      await expect
        .soft(cell.getByTestId(`${prefix}-${rack.id}-count`), `${what}: rack ${rack.code} as read`)
        .toHaveText(String(rack.quantity));
    }
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);

    ground.seller = await team(`E2E Obp Seller ${SUFFIX}`, SELLER_CODE, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E Obp Warehouse ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
    const rack = async (code: string, name: string) =>
      String((await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code, name })).rack.id);
    ground.racks.a = await rack(RACK_A, "E2E obp shelf A");
    ground.racks.b = await rack(RACK_B, "E2E obp shelf B");
    ground.racks.c = await rack(RACK_C, "E2E obp shelf C");
    await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
    await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
    });

    // The owner's user.
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: ground.warehouse,
      username: USERNAME,
      password: PASSWORD,
      name: `Obp ${OWNER.given} ${SUFFIX}`,
      role: OWNER.role,
    });

    // The seller's products: P (1 on rack A, 3 on rack B — its whole stock) and Q (2 on rack C).
    const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Obp Cat ${SUFFIX}` });
    const product = async (sku: string) =>
      String(
        (
          await api(page, "product.v1.ProductService/ProductCreate", {
            teamId: ground.seller,
            productCodePart: sku,
            name: `E2E ${sku}`,
            categoryId: category.category.id,
          })
        ).product.id,
      );
    ground.p = await product(SKU_P);
    ground.q = await product(SKU_Q);

    const supplier = String(
      (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: ground.seller, name: `E2E Obp Supplier ${SUFFIX}` }))
        .supplier.id,
    );
    const account = String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.seller,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E Obp BCA ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-OBP-${SUFFIX}`,
          openingBalance: 10_000_000,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );

    const lines = [
      {
        productId: ground.p,
        sku: SKU_P,
        count: ON_A + ON_B,
        placements: [
          { placementId: ground.racks.a, quantity: ON_A },
          { placementId: ground.racks.b, quantity: ON_B },
        ],
      },
      { productId: ground.q, sku: SKU_Q, count: ON_C, placements: [{ placementId: ground.racks.c, quantity: ON_C }] },
    ];
    const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.warehouse,
      financeAccountId: account,
      items: lines.map((l) => ({
        productId: l.productId,
        productCode: l.sku,
        name: `E2E ${l.sku}`,
        count: l.count,
        total: UNIT_COST * l.count,
        supplierId: supplier,
      })),
    });
    await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.warehouse,
      requestId: raised.request.id,
      lines: (raised.request.items as { id: string; productId: string }[]).map((item) => {
        const line = lines.find((l) => l.productId === String(item.productId))!;
        return { itemId: item.id, receivedCount: line.count, placements: line.placements };
      }),
    });

    const shop = String(
      (
        await api(page, "selling.v1.ShopService/ShopCreate", {
          teamId: ground.seller,
          name: `E2E Obp Shop ${SUFFIX}`,
          shopCode: `YBH${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );

    // GIVEN — three orders placed by root in this order (the takes draw as the ground says), then confirmed by root: each
    // stands processed.
    const P = { productId: ground.p, productCode: SKU_P, name: `E2E ${SKU_P}` };
    const Q = { productId: ground.q, productCode: SKU_Q, name: `E2E ${SKU_Q}` };
    const items = [[{ ...P, quantity: 2 }], [{ ...P, quantity: 1 }, { ...Q, quantity: 1 }], [{ ...P, quantity: 1 }]];
    for (const [i, orderItems] of items.entries()) {
      const made = await api(page, "selling.v1.OrderService/OrderCreate", {
        idempotencyKey: `e2e-obp-${SUFFIX}-${OWNER.key}-${i + 1}`,
        shipmentChannelId: "1",
        teamId: ground.seller,
        shopId: shop,
        warehouseId: ground.warehouse,
        customerName: `E2E Obp Buyer ${OWNER.key} ${i + 1}`,
        platformTotal: PLATFORM_TOTAL,
        platformCreatedAtUnix: Math.floor(Date.now() / 1000),
        orderExternalRefId: refOf(i + 1),
        items: orderItems,
      });
      ground.orders.push(String(made.order.id));
    }
    const confirmed = await api(page, "selling.v1.OrderService/OrderStatusChange", {
      teamId: ground.warehouse,
      orderIds: ground.orders,
      to: "ORDER_STATUS_PROCESSED",
    });
    for (const x of confirmed.results as { orderId: string; moved?: boolean; refusedReason?: string }[]) {
      if (!x.moved) throw new Error(`confirm #${x.orderId}: ${x.refusedReason}`);
    }

    await page.close();
  });

  test(`${OWNER.given} bulk pick order (${COND_BY_PRODUCT})`, async ({ page }) => {
    await signIn(page, USERNAME, ground.warehouse);
    const ids = ground.orders;
    const p = ground.p;
    const q = ground.q;
    for (const id of ids) expect(await statusOf(page, ground.warehouse, id)).toBe("ORDER_STATUS_PROCESSED");
    const sent = countMoves(page);

    // WHEN — Orders › Dikonfirmasi, the three orders ticked, Ubah Status › Pick List: the pick opens on Produk.
    await openBulkPick(page);

    await test.step("then: each product shown with total quantity and its racks", async () => {
      await expect.soft(page.getByTestId("pick-view-product")).toHaveAttribute("data-state", "checked");
      const list = page.getByTestId("pick-list-table");
      await expect(list).toBeVisible();
      await expect.soft(list, "the Produk view").toHaveAttribute("data-layout", "products");
      await expect.soft(list.locator("[data-total]"), "one card per product, no more").toHaveCount(2);
      await expect.soft(page.getByTestId("pick-summary-total"), "every unit to take: 4 + 1").toHaveText("5");
      await expect.soft(page.getByTestId("pick-summary-unplaced"), "no unit without a rack").toHaveText("0");

      const rowP = page.getByTestId(`pick-line-${p}`);
      await expect.soft(rowP).toContainText(`E2E ${SKU_P}`);
      await expect.soft(rowP, "P's total: 2 + 1 + 1").toHaveAttribute("data-total", "4");
      // a-pick-card-shows-asked-and-scanned: the count is two figures, Asked and Scanned (data-need / data-have — was
      // the text *0 / 4*).
      const countP = page.getByTestId(`pick-scan-line-${p}`);
      await expect.soft(countP, "P's count: 4 asked").toHaveAttribute("data-need", "4");
      await expect.soft(countP, "P's count: none taken").toHaveAttribute("data-have", "0");
      await expectRacks(
        page,
        p,
        [
          { id: ground.racks.a, code: RACK_A, quantity: ON_A },
          { id: ground.racks.b, code: RACK_B, quantity: ON_B },
        ],
        "P",
      );
      await expect.soft(rowP).toContainText("for 3 orders");

      const rowQ = page.getByTestId(`pick-line-${q}`);
      await expect.soft(rowQ).toContainText(`E2E ${SKU_Q}`);
      await expect.soft(rowQ, "Q's total: one order's 1").toHaveAttribute("data-total", "1");
      const countQ = page.getByTestId(`pick-scan-line-${q}`);
      await expect.soft(countQ, "Q's count: 1 asked").toHaveAttribute("data-need", "1");
      await expect.soft(countQ, "Q's count: none taken").toHaveAttribute("data-have", "0");
      await expectRacks(page, q, [{ id: ground.racks.c, code: RACK_C, quantity: 1 }], "Q");
      await expect.soft(rowQ).toContainText("for 1 order");
    });

    await test.step("then: order stays processed", async () => {
      // The retired bulk pick page said so in a note (`bulk-pick-stays-note`); the one pick page has none — it moves an
      // order only by its box and Mark N Orders Packed (checked-orders-are-marked-picked). Opened and read: no box is
      // ticked, the button is off.
      test.info().annotations.push({
        type: "seen while testing (#238)",
        description: "the pick page has no 'the orders stay Confirmed' note (bulkPick.staysNote unused) — the page moves ticked orders now",
      });
      for (const id of ids) {
        await expect.soft(page.getByTestId(`pick-order-row-${id}`), `#${id} on the page's orders`).toBeVisible();
        await expect.soft(page.getByTestId(`pick-order-check-${id}`), `#${id} not ticked`).toHaveAttribute("data-state", "unchecked");
      }
      await expect.soft(page.getByTestId("pick-order-set-packed"), "nothing ticked, nothing to mark").toBeDisabled();
      // pick-is-one-act: the foot's other mark, *Picked* (to Pengemasan), first — off too.
      await expect.soft(page.getByTestId("pick-order-set-picked"), "nothing ticked, nothing to mark").toBeDisabled();
      expect.soft(sent.n, "no status change sent").toBe(0);
      for (const id of ids) expect.soft(await statusOf(page, ground.warehouse, id), `#${id}`).toBe("ORDER_STATUS_PROCESSED");
      await openConfirmedTab(page);
      for (const id of ids) await expect.soft(page.getByTestId(`pick-queue-row-${id}`), `#${id} on Dikonfirmasi`).toBeVisible();
      expect.soft(sent.n, "no status change sent").toBe(0);
    });
  });
});
