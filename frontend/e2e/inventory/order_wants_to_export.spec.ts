import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { readXlsx } from "../shared/xlsx";

// ── export order — the checks behind docs/acceptances/inventory/order.md (## export) ─────────────────────────────────────
//
// export order's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the checks for
// its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows' statuses are the
// owner's, set by hand — never by this file.
//
// ONE role (e2e-tests-one-role: an e2e given runs as its role cell): doc given 135 as selling:owner — Orders › Shipped,
// multi pages, each order Product 1 at Rp 10.000 with Warehouse 1's fee Rp 1.000. Its test also reads the lower given
// 136's then `file shows money columns`. Removed, each proven by a cheaper test:
// - given 135 as selling:admin / selling:cs — who may act is backend/services/selling_service/selling_v1/
//   order_acceptance_test.go (A) › TestInventoryOrderAcceptance_136_TheSellersFileCarriesTheMoney, a subtest per
//   selling role.
// - the `warehouse:all … (status tab: picked · search filter)` tests, one per warehouse role = given 137 (unittest ✅)
//   — A › TestInventoryOrderAcceptance_137_TheWarehousesFileHonoursTheSearchAndHidesTheMoney. Their step
//   `regression #183: the Status column reads packed` is pinned by no Go test (none reads the file's Status cell), so it
//   stays as its own top-level `regression #183` test, as warehouse:owner, on two packed orders of its own.
//
// Seed words: Selling 1 = the "E2E Export Seller" team · Shop 1 = its "E2E Ekspor Shop" · Product 1 = the "Sabun
// Ekspor" product, Rp 10.000 a unit (UNIT_COST) · Warehouse 1 = "E2E Export WH", its fee 10% of the goods = Rp 1.000 an
// order (FEE_PERCENT) · Rack 1 = its `ex-` rack · Account 1 = the "E2E export" BCA account (Rp 0).
//
// Business rules:
// - one-export-is-the-list-as-a-file (docs/technical/frontend/warehouse_order_list_decision.md): ONE OrderExport serves
//   the seller's list and the warehouse's. It takes the list's OWN filter — the status tab included — so the file holds
//   exactly the rows the list holds, EVERY page of them; the columns are the reader's side; .xlsx; a server stream that
//   reports progress and ends with a download link (both lists show it on their Export button: "Exporting 200 / 456").
// - the reader's columns (order_export.go): the seller's carry its money — Goods cost, Warehouse fee, Platform total —
//   the warehouse's row carries none of it (a warehouse sees no seller money).
//
// The WHEN — the owner's Orders › Shipped — 25 orders, so the list is TWO pages at its default 20 — and the header's
// Export (orders-export).
//
// How each then is read:
// - `file holds every order of the tab, all pages` — the downloaded .xlsx's Order ID column is exactly the 25 shipped
//   orders (page 1's 20 and page 2's 5), and none of the team's pending orders.
// - `file shows money columns` — the seller's header carries Goods cost, Warehouse fee and Platform total, and every row
//   reads its order's own figures as the server keeps them (OrderDetail).
// - `progress shown while exporting` — while the stream runs, the Export button reads its progress, "<done> / <total>":
//   0 / 25 when the count is known, then 25 / 25 once the rows are written, and gives the download after. The stream's
//   messages are the server's own; only their DELIVERY is slowed (each envelope re-emitted 1.5 s after the last, as on a
//   slow line), since on localhost the whole stream lands within one frame and no screen could be seen counting.
//
// GROUND (beforeAll, as root, through the API): a selling team of its own with a selling:owner user, a warehouse it
// ships from (its fee 10% of the goods), one Shopee shop (root on it), 40 units of one product at Rp 10.000 a unit
// accepted onto a rack there. Orders of 1 unit: 25 walked to `shipped` (the warehouse confirms, packs and hands over;
// the seller marks shipped), 2 left `pending`. Each order's platform total is its own, so a cell is told apart by its
// figure.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-export-pass-1";
const PRODUCT = `Sabun Ekspor ${SUFFIX}`;
const SKU = `EXP${SUFFIX}`;
const STOCK = 40;
const UNIT_COST = 10_000; // Product 1's unit price — each order's goods cost (1 unit)
const FEE_PERCENT = 10; // Warehouse 1's fee: 10% of the goods — Rp 1.000 an order
const SHIPPED = 25;
const PAGE_SIZE = 20; // the seller list's default page (SellerOrders.tsx)

// The one role this spec runs as (e2e-tests-one-role) — and the warehouse's owner, for the #183 regression test only.
const OWNER = { key: "own", role: "ROLE_SELLING_OWNER" } as const;
const WH_OWNER = { key: "wown", role: "ROLE_WAREHOUSE_OWNER" } as const;
type Key = typeof OWNER.key | typeof WH_OWNER.key;
// The #183 regression's search term: in its two packed orders' Order IDs, nowhere else.
const TERM = `EXQ${SUFFIX}`;

const userOf = (key: Key) => `e2eex${key}${SUFFIX}`;
const nameOf = (key: Key) => `Export ${key} ${SUFFIX}`;

// The seller's money columns (order_export.go › sellerColumns).
const MONEY_COLUMNS = ["Goods cost", "Warehouse fee", "Platform total"];

type Money = { goodsCost: number; warehouseFee?: number; platformTotal: number };

const ground = {
  team: "",
  warehouse: "",
  shop: "",
  // the 25 shipped orders, newest last
  shipped: [] as string[],
  pending: [] as string[],
  // the #183 regression's two packed orders, carrying TERM
  packed: [] as string[],
  // order id → its money as the server keeps it
  money: {} as Record<string, Money>,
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

// Many orders moved in one call (OrderStatusChange takes up to 200) — every one must move.
async function moveAll(page: Page, teamId: string, orderIds: string[], to: string) {
  const res = await ok<{ results: { orderId?: string; moved?: boolean; refusedReason?: string }[] }>(
    page,
    "selling.v1.OrderService/OrderStatusChange",
    { teamId, orderIds, to: `ORDER_STATUS_${to}` },
  );
  const refused = res.results.filter((r) => !r.moved);
  expect(refused, `→ ${to}: ${JSON.stringify(refused)}`).toEqual([]);
  expect(res.results.length).toBe(orderIds.length);
}

// Work in the given team: the active team is per tab, in sessionStorage (TeamContext).
async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

async function signInAs(page: Page, key: Key, teamId: string) {
  await signIn(page, userOf(key), PASSWORD);
  await useTeam(page, teamId);
}

// AS ON A SLOW LINE — the OrderExport stream's envelopes (flag byte, 4-byte big-endian length, the message) are handed
// to the app one at a time, 1.5 s apart. Every message is the server's own, unchanged; only when it arrives moves.
// connect-web reads `globalThis.fetch` on each call, so wrapping it before the page loads reaches the app's transport.
async function slowExportStream(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const res = await real(input, init);
      if (!url.endsWith("/OrderExport") || !res.body) return res;

      const reader = res.body.getReader();
      let buf = new Uint8Array(0);
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          for (;;) {
            if (buf.length >= 5) {
              const length = new DataView(buf.buffer, buf.byteOffset + 1, 4).getUint32(0);
              if (buf.length >= 5 + length) {
                const envelope = buf.slice(0, 5 + length);
                buf = buf.slice(5 + length);
                await new Promise((resolve) => setTimeout(resolve, 1_500));
                controller.enqueue(envelope);

                return;
              }
            }

            const { done, value } = await reader.read();
            if (done) {
              if (buf.length > 0) controller.enqueue(buf);
              controller.close();

              return;
            }
            const next = new Uint8Array(buf.length + value.length);
            next.set(buf);
            next.set(value, buf.length);
            buf = next;
          }
        },
      });

      return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
    };
  });
}

// The downloaded file's first sheet, and its header's column index by name.
async function fileOf(download: import("@playwright/test").Download) {
  expect(download.suggestedFilename()).toMatch(/^orders-.*\.xlsx$/);
  const sheets = readXlsx(await download.path());
  const [rows = []] = [...sheets.values()];
  const [header = [], ...body] = rows;
  const col = (name: string) => header.indexOf(name);
  expect(col("Order ID"), `the header: ${JSON.stringify(header)}`).toBeGreaterThanOrEqual(0);

  return { header, body, col, ids: body.map((r) => r[col("Order ID")] ?? "") };
}

const sorted = (ids: string[]) => [...ids].sort((a, b) => Number(a) - Number(b));

// ── the ground ──────────────────────────────────────────────────────────────────────────────────────────────────────────

async function seed(browser: Browser) {
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.team = await team(`E2E Export Seller ${SUFFIX}`, `EXS${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E Export WH ${SUFFIX}`, `EXW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
  });
  await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: FEE_PERCENT, minFee: 0 });

  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: userOf(OWNER.key),
    password: PASSWORD,
    name: nameOf(OWNER.key),
    role: OWNER.role,
  });
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: ground.warehouse,
    username: userOf(WH_OWNER.key),
    password: PASSWORD,
    name: nameOf(WH_OWNER.key),
    role: WH_OWNER.role,
  });

  ground.shop = String(
    (
      await ok(page, "selling.v1.ShopService/ShopCreate", {
        teamId: ground.team,
        name: `E2E Ekspor Shop ${SUFFIX}`,
        shopCode: `EXP${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  // Root on it — the first grant is the shop's primary CS.
  await ok(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: ground.shop, userId: ROOT_USER_ID });

  // The product's units on the warehouse's rack, paid from the seller's operational account.
  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `ex-${SUFFIX}` })).rack.id);
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Export ${SUFFIX}` })).category.id;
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
      name: `E2E export ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `E2E-EXP-${SUFFIX}`,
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
    items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, count: STOCK, total: STOCK * UNIT_COST }],
  });
  await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: STOCK, placements: [{ placementId: rack, quantity: STOCK }] }],
  });

  // GIVEN — every order placed by root on the one shop, 1 unit, its platform total its own.
  let n = 0;
  const place = async (ref: string) => {
    n++;
    const placed = await ok(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-export-${ref}`,
      shipmentChannelId: "1",
      teamId: ground.team,
      shopId: ground.shop,
      warehouseId: ground.warehouse,
      customerName: `E2E Ekspor Buyer ${n} ${SUFFIX}`,
      platformTotal: 150_000 + n * 1_013,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: ref,
      receiptCode: `JEX${SUFFIX}R${n}`,
      items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, quantity: 1 }],
    });

    return String(placed.order.id);
  };
  for (let i = 1; i <= SHIPPED; i++) ground.shipped.push(await place(`EXS${SUFFIX}S${String(i).padStart(2, "0")}`));
  for (let i = 1; i <= 2; i++) ground.pending.push(await place(`EXS${SUFFIX}P${i}`));
  for (let i = 1; i <= 2; i++) ground.packed.push(await place(`${TERM}M${i}`));

  // The warehouse confirms, packs and hands over; the seller marks the handed-over ones shipped. The #183 regression's
  // two stop at packed.
  await moveAll(page, ground.warehouse, [...ground.shipped, ...ground.packed], "PROCESSED");
  await moveAll(page, ground.warehouse, [...ground.shipped, ...ground.packed], "PACKED");
  await moveAll(page, ground.warehouse, ground.shipped, "SHIPPING");
  await moveAll(page, ground.team, ground.shipped, "SHIPPED");

  // Each order's money as the server keeps it — what the seller's file must read.
  for (const id of ground.shipped) {
    const order = (await ok(page, "selling.v1.OrderService/OrderDetail", { teamId: ground.team, orderId: id })).order;
    ground.money[id] = {
      goodsCost: Number(order.goodsCost ?? 0),
      warehouseFee: order.warehouseFee === undefined ? undefined : Number(order.warehouseFee),
      platformTotal: Number(order.platformTotal ?? 0),
    };
  }

  await page.close();
}

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  await seed(browser);
});

// ── selling:owner (status tab: shipped · multi pages) ───────────────────────────────────────────────────────────────────

test.describe("selling:owner wants to take orders to a spreadsheet (status tab: shipped · multi pages · each order Product 1 Rp 10.000, Warehouse 1 fee Rp 1.000)", () => {
  test("selling:owner export order", async ({ page }) => {
    await slowExportStream(page);
    await signInAs(page, OWNER.key, ground.team);

    // GIVEN — Orders › Shipped: 25 orders, two pages at the list's 20.
    await page.goto("/orders?status=shipped");
    await expect(page.getByTestId("orders-tab-shipped")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("orders-table")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-testid^="order-row-"]')).toHaveCount(PAGE_SIZE, { timeout: 15_000 });
    // The pager says two pages ("1 of 2"), the next one reachable.
    await expect(page.getByTestId("page-text")).toHaveText(/^\s*1\s*\D+\s*2\s*$/);
    await expect(page.getByTestId("page-next")).toBeEnabled();

    // WHEN — the header's Export.
    const button = page.getByTestId("orders-export");
    const [download, request] = await Promise.all([
      page.waitForEvent("download", { timeout: 60_000 }),
      page.waitForRequest((req) => req.url().endsWith("/OrderExport")),
      (async () => {
        await button.click();

        await test.step("then: progress shown while exporting", async () => {
          // The count known, nothing written yet — then every row written.
          await expect.soft(button).toContainText(new RegExp(`(^|\\D)0 / ${SHIPPED}(\\D|$)`), { timeout: 10_000 });
          await expect.soft(button).toContainText(`${SHIPPED} / ${SHIPPED}`, { timeout: 10_000 });
        });
      })(),
    ]);
    // The list's own tab went with it.
    expect.soft(request.postData() ?? "").toContain("ORDER_STATUS_SHIPPED");

    const file = await fileOf(download);

    await test.step("then: file holds every order of the tab, all pages", async () => {
      expect.soft(file.body.length, "rows under the header").toBe(SHIPPED);
      expect.soft(sorted(file.ids)).toEqual(sorted(ground.shipped));
      for (const id of ground.pending) expect.soft(file.ids, `pending #${id}`).not.toContain(id);
    });

    await test.step("then: file shows money columns", async () => {
      for (const name of MONEY_COLUMNS) expect.soft(file.header, `column ${name}`).toContain(name);
      const [cost, fee, total] = MONEY_COLUMNS.map(file.col);
      for (const row of file.body) {
        const id = row[file.col("Order ID")] ?? "";
        const money = ground.money[id];
        if (!money) continue; // not ours — already failed above
        expect.soft(Number(row[total!]), `#${id} platform total`).toBeCloseTo(money.platformTotal, 2);
        expect.soft(money.goodsCost, `#${id} has a goods cost`).toBeGreaterThan(0);
        expect.soft(Number(row[cost!]), `#${id} goods cost`).toBeCloseTo(money.goodsCost, 2);
        if (money.warehouseFee === undefined) {
          expect.soft(row[fee!] ?? "", `#${id} warehouse fee (never priced)`).toBe("");
        } else {
          expect.soft(Number(row[fee!]), `#${id} warehouse fee`).toBeCloseTo(money.warehouseFee, 2);
        }
      }
    });

    // The export over, the button is itself again.
    await expect.soft(button).not.toContainText(" / ");
  });
});

// ── regression #183 — kept from the removed warehouse:all tests of given 137: no Go test reads the file's Status cell ──

test("regression #183: the warehouse's export of its Packed tab names the status packed", async ({ page }) => {
  await signInAs(page, WH_OWNER.key, ground.warehouse);

  // Warehouse Orders › Packed, narrowed by the search to this test's two packed orders.
  await page.goto("/warehouse-orders?step=packed");
  await expect(page.getByTestId("pick-tab-packed")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("warehouse-orders-search").fill(TERM);
  for (const id of ground.packed) await expect(page.getByTestId(`pick-queue-row-${id}`)).toBeVisible({ timeout: 15_000 });

  // The header's Export, nothing ticked: every row the filters show. A writer's header holds four actions, so on a desktop
  // Export is behind its ⋯ (hfrada's 642c852c — export-is-a-header-action, a-desktop-header-shows-three-actions).
  await page.getByTestId("warehouse-orders-actions").click();
  const [download, request] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }),
    page.waitForRequest((req) => req.url().endsWith("/OrderExport")),
    page.getByTestId("pick-queue-bulk-export").click(),
  ]);
  expect.soft(request.postData() ?? "", "the tab went with it").toContain("ORDER_STATUS_PACKED");

  const file = await fileOf(download);
  expect.soft(sorted(file.ids), "the file holds the two packed orders").toEqual(sorted(ground.packed));

  // #183: the file's Status column names the status as the server keeps it — packed, not picked.
  await test.step("regression #183: the Status column reads packed", async () => {
    const status = file.col("Status");
    expect.soft(status, `the header: ${JSON.stringify(file.header)}`).toBeGreaterThanOrEqual(0);
    for (const row of file.body) expect.soft(row[status] ?? "", `#${row[file.col("Order ID")]}`).toBe("packed");
  });
});
