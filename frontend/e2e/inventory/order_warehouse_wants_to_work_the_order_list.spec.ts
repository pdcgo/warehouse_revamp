import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// THE WAREHOUSE ORDER LIST, LIVE (docs/technical/frontend/warehouse_order_list_decision.md
// #the-warehouse-order-list-is-accepted), END TO END on the real server:
//
//   · a plain Move to Packed is offered nowhere on the list — not in a row's menu, not as a plain move in the bulk Change
//     Step, not in a row's status popup (the-item-scans-live-on-the-page); Change Step offers only *Paksa Selesai Dikemas*
//     (#182, a-warehouse-may-force-an-order-to-picked-without-scanning — the forced move, one confirm);
//   · Kemas Pesanan (the pick station, a writer's door in Scan Label's place since #182; *Pindai untuk Kemas* / Scan to Pack
//     since 3fd4427b) finds the order on the server by its tracking number and puts it INTO ITS LIST — since hfrada's
//     688b32d2 a list for the pick page, nothing packed in the station (the-pick-scan-lists-orders-for-the-pick-page);
//     *Pick Orders 1* opens the pick page with it — the racks for the walk, then the count (a
//     scanner heard without a field since #238): a wrong item refused, too many refused, every line exact, the order's
//     box ticked, Mark 1 Order Packed (the-pick-station-design-is-accepted, which amends scan-label-opens-the-pick-page;
//     the-pick-page-opens-first-by-the-label; a-product-is-fulfilled-by-scan-or-by-hand, checked-orders-are-marked-picked);
//   · a row's one button beside its ⋯ is its step's main action — Dikemas *Pick*, Selesai dikemas *Hand Over* — and is
//     drawn only on a window at least 1440 wide; at Playwright's 1280 the row has its ⋯ alone
//     (the-rows-button-is-its-steps-main-action, a-rows-button-shows-only-from-1440); the row's cells: the #id right of the
//     box, *Items* for the units, the shop's logo and name (no marketplace name), no tag a dash (the-order-id-is-right-of-
//     the-box, the-quantity-column-is-barang, a-shop-cell-is-its-logo-and-its-name, no-tag-is-a-dash);
//   · no Retur tab and no Receive a Return — every return is Retur's (returns-are-handled-by-retur-not-the-order-list,
//     hfrada's 3a8d1755, which narrowed the-warehouse-list-has-a-returns-tab); a return is still found under Semua;
//   · a monitoring team reads the list, the order's page and the pick page and is offered no write — it keeps Scan Label,
//     its status badge stays plain (the-admin-team-monitors-read-only, the-pick-station-prototype-is-accepted).
//
// #183: the status picked is packed now (ORDER_STATUS_PACKED, step key `packed`); #239 its words: processed reads
// Dikemas / Packing, packed Selesai dikemas / Packed (the-steps-read-dikemas-then-selesai-dikemas).
// #238 (hfrada's pages): a row opens the order's own page `/warehouse-orders/<id>/detail`; the row's ⋯ *Ambil Pesanan*
// (Pick Order, `pick-queue-open-<id>`) and the page's own open the pick page (ambil-pesanan-opens-the-pick-page).
//
// Printing from the bulk bar by clicking is order_warehouse_wants_to_print_receipts_together.spec.ts's (it carries real label files).
//
// A SELLING TEAM, A WAREHOUSE AND AN ADMIN TEAM OF ITS OWN, named to sort after orders.spec.ts and statement_wants_to_read_day_by_day.spec.ts (they
// assert an empty start on the one shared database); the restock is paid from this seller's own account, so root's team
// — whose totals financial_accounts.spec checks — is never touched.

const SUFFIX = Date.now().toString().slice(-6);
const STAFF = `e2ewlstaff${SUFFIX}`;
const MONITOR = `e2ewlmon${SUFFIX}`;
const PASSWORD = "e2e-warehouse-list-1";
const RACK = `wl-a-${SUFFIX}`;

// Made in the setup, read by the tests after it — the file runs serially, in one worker.
const state = {
  seller: "",
  warehouse: "",
  productCode: "",
  // Processed, two units — scanned and Mark Packed.
  pickMe: "",
  pickMeResi: `WLRESI${SUFFIX}`,
  // Processed, one unit — stays confirmed: the menu and Change Step are read on it.
  stillConfirmed: "",
  // Claimed back by the seller — on its way to the warehouse.
  returned: "",
};

async function login(page: Page, username: string, password: string) {
  await signIn(page, username, password);
}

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

// A scanner: the whole code, then Enter.
async function scan(page: Page, testId: string, code: string) {
  const field = page.getByTestId(testId);
  await field.fill(code);
  await field.press("Enter");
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

test.describe.configure({ mode: "serial" });

test("setup: a seller, its warehouse with stock, the crew, a monitor, three orders", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  state.seller = (
    await ok(page, "team.v1.TeamService/TeamCreate", {
      name: `E2E List Seller ${SUFFIX}`,
      teamCode: `WS${SUFFIX}`,
      type: "TEAM_TYPE_SELLING",
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;
  const shop = (
    await ok(page, "selling.v1.ShopService/ShopCreate", {
      teamId: state.seller,
      name: `E2E List Shop ${SUFFIX}`,
      shopCode: `WSS${SUFFIX}`,
      marketplace: "MARKETPLACE_SHOPEE",
    })
  ).shop.id;
  await ok(page, "selling.v1.ShopService/ShopUserAdd", { teamId: state.seller, shopId: shop, userId: ROOT_USER_ID });

  state.warehouse = (
    await ok(page, "team.v1.TeamService/TeamCreate", {
      name: `E2E List WH ${SUFFIX}`,
      teamCode: `WW${SUFFIX}`,
      type: "TEAM_TYPE_WAREHOUSE",
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;

  // STOCK FOR THE ORDERS: a rack, a product, a restock accepted onto the rack (paid from an active account of the
  // seller's own), and the warehouse's rate.
  const rack = (await ok(page, "inventory.v1.RackService/RackCreate", { teamId: state.warehouse, code: RACK })).rack.id;
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E List ${SUFFIX}` })).category.id;
  const product = (
    await ok(page, "product.v1.ProductService/ProductCreate", {
      teamId: state.seller,
      productCodePart: `WL${SUFFIX}`,
      name: "Kaos Daftar",
      categoryId: category,
    })
  ).product;
  state.productCode = product.productCode;
  const account = (
    await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: state.seller,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E list restock ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `E2E-WL-${SUFFIX}`,
      openingBalance: 0,
      openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
    })
  ).account.id;
  const restock = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: state.seller,
    warehouseId: state.warehouse,
    financeAccountId: account,
    items: [{ productId: product.id, productCode: product.productCode, name: "Kaos Daftar", count: 10, total: 100000 }],
  });
  await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: state.warehouse,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: 10, placements: [{ placementId: rack, quantity: 10 }] }],
  });
  await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: state.warehouse, feePercent: 1, minFee: 0 });
  // The seller's return warehouse — order create refuses a team that has none (create-refuses-a-team-with-no-return-warehouse).
  await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: state.seller,
    warehouseId: state.warehouse,
  });

  // THE CREW: a STAFF member of the warehouse. THE MONITOR: an admin team's owner, a member of no warehouse.
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: state.warehouse,
    username: STAFF,
    password: PASSWORD,
    name: STAFF,
    role: "ROLE_WAREHOUSE_STAFF",
  });
  const admin = (
    await ok(page, "team.v1.TeamService/TeamCreate", {
      name: `E2E List Admin ${SUFFIX}`,
      teamCode: `WA${SUFFIX}`,
      type: "TEAM_TYPE_ADMIN",
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: admin,
    username: MONITOR,
    password: PASSWORD,
    name: MONITOR,
    role: "ROLE_ADMIN_OWNER",
  });

  for (const [key, quantity, resi] of [
    ["pickMe", 2, state.pickMeResi],
    ["stillConfirmed", 1, `WLRESIB${SUFFIX}`],
    ["returned", 1, `WLRESIC${SUFFIX}`],
  ] as const) {
    const placed = await ok(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-wlist-${key}-${SUFFIX}`,
      // Every order names its courier (no-order-without-a-courier).
      shipmentChannelId: "1",
      teamId: state.seller,
      shopId: shop,
      warehouseId: state.warehouse,
      customerName: `E2E List Buyer ${key}`,
      platformTotal: 15000,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: `WLREF${key}${SUFFIX}`,
      receiptCode: resi,
      items: [{ productId: product.id, productCode: product.productCode, name: "Kaos Daftar", quantity }],
    });
    state[key] = placed.order.id;
  }

  // The warehouse confirms the first two; the third walks to the courier and the seller claims it back.
  for (const id of [state.pickMe, state.stillConfirmed, state.returned]) {
    await move(page, state.warehouse, id, "ORDER_STATUS_PROCESSED");
  }
  await move(page, state.warehouse, state.returned, "ORDER_STATUS_PACKED");
  await move(page, state.warehouse, state.returned, "ORDER_STATUS_SHIPPING");
  await move(page, state.seller, state.returned, "ORDER_STATUS_RETURN");
});

test("List: a plain Move to Packed is offered nowhere — not in a row's menu, not in Change Step (only Force Packed)", async ({ page }) => {
  await login(page, STAFF, PASSWORD);
  await page.goto("/warehouse-orders?step=confirm");

  const id = state.stillConfirmed;
  const row = page.getByTestId(`pick-queue-row-${id}`);
  await expect(row).toBeVisible();

  // The row's cells (hfrada's 688b32d2): the #id right of the box (the-order-id-is-right-of-the-box), the units under
  // *Items* — not *Qty* (the-quantity-column-is-barang), the shop as its logo and its name, the marketplace named only on
  // the logo's hover (a-shop-cell-is-its-logo-and-its-name), and no tag a dash (no-tag-is-a-dash).
  const table = page.getByTestId("pick-queue-table");
  await expect(row.locator("td").nth(1)).toHaveAttribute("data-testid", `pick-queue-id-${id}`);
  await expect(page.getByTestId(`pick-queue-id-${id}`)).toHaveText(`#${id}`);
  await expect(table.getByRole("columnheader", { name: "Items", exact: true })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Qty", exact: true })).toHaveCount(0);
  await expect(page.getByTestId(`pick-queue-qty-${id}`)).toHaveText("1");
  const shopCell = row.locator("td").filter({ has: page.getByTestId("order-shop-name") });
  await expect(shopCell.getByTestId("order-shop-name")).toHaveText(`E2E List Shop ${SUFFIX}`);
  await expect(shopCell).not.toContainText("Shopee");
  await expect(shopCell.locator('[title="Shopee"]')).toHaveCount(1);
  await expect(page.getByTestId(`order-tags-${id}-none`)).toHaveText("—");

  // The row's one button is its step's main action (the-rows-button-is-its-steps-main-action) — on Dikemas *Pick*, the
  // pick page, never a move to Packed (*Konfirmasi* is no row button any more) — drawn only from 1440 wide
  // (a-rows-button-shows-only-from-1440): at Playwright's 1280 the row has its ⋯ alone; widened to 1440 the button shows.
  await expect(page.getByTestId(`pick-queue-actions-${id}`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-step-${id}`)).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId(`pick-queue-step-${id}`)).toHaveText("Pick");
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.getByTestId(`pick-queue-step-${id}`)).toHaveCount(0);

  // The row's menu: back to the queue — no packed. Ambil Pesanan (Pick Order) is in it since hfrada's pages (#238,
  // ambil-pesanan-opens-the-pick-page): the row's own click opens the order's page, this item the pick page.
  await page.getByTestId(`pick-queue-actions-${id}`).click();
  await expect(page.getByTestId(`pick-queue-move-${id}-toConfirm`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-open-${id}`)).toHaveText("Pick Order");
  await expect(page.getByTestId(`pick-queue-move-${id}-packed`)).toHaveCount(0);
  await page.keyboard.press("Escape");

  // The row's status popup (#182): Packed only two ways — with the scan, or forced — never a plain move to it.
  await page.getByTestId(`pick-queue-status-${id}`).click();
  await expect(page.getByTestId(`pick-queue-status-popup-${id}`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-status-scan-${id}`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-status-force-${id}`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-status-move-${id}-toConfirm`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-status-move-${id}-packed`)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`pick-queue-status-popup-${id}`)).toHaveCount(0);

  // The bulk card above the table (hfrada's 642c852c): nothing ticked, an instruction and no buttons
  // (the-bulk-bar-instructs-until-a-tick).
  const card = page.getByTestId("pick-queue-bulk-bar");
  await expect(card.getByTestId("pick-queue-bulk-hint")).toHaveText("Tick the orders to process together.");
  await expect(card.getByRole("button")).toHaveCount(0);

  // The bulk Change Step — *Change Status* since 642c852c — over the ticked order: no plain packed — only Force Packed
  // (one confirm, the forced move; the pick station spec presses it). With a tick the card counts it of the tab's two
  // Dikemas orders, and offers what takes it, uncounted when it takes every ticked order
  // (a-bulk-action-counts-the-orders-it-takes).
  await page.getByTestId(`pick-queue-select-${id}`).click();
  await expect(page.getByTestId("pick-queue-bulk-count")).toHaveText("1 selected");
  await expect(card.getByTestId("pick-queue-bulk-of")).toHaveText("of 2 orders");
  await expect(card.getByTestId("pick-queue-bulk-hint")).toHaveCount(0);
  // a-lists-ticked-rows-act-from-the-bulk-card (2026-12-24): on a desktop the card has no Clear Selection — ticks are let
  // go by their boxes; the phone's foot bar keeps it.
  await expect(card.getByTestId("pick-queue-bulk-clear")).toHaveCount(0);
  await expect(card.getByTestId("pick-queue-bulk-pick-list")).toHaveText("Pick Orders");
  await expect(card.getByTestId("pick-queue-bulk-print")).toHaveText("Print Labels");
  await expect(card.getByTestId("pick-queue-bulk-move")).toHaveText("Change Status");
  await page.getByTestId("pick-queue-bulk-move").click();
  await expect(page.getByTestId("pick-queue-bulk-move-toConfirm")).toBeVisible();
  await expect(page.getByTestId("pick-queue-bulk-move-packed")).toHaveCount(0);
  await expect(page.getByTestId("pick-queue-bulk-force")).toContainText("Force Packed");
});

test("Pack Orders: the label lists the order in the station, Pick Orders opens its pick page — a wrong item refused, every line exact, Mark Packed", async ({
  page,
}) => {
  await login(page, STAFF, PASSWORD);
  await page.goto("/warehouse-orders");

  // A writer's door is Pack Orders (the pick station), in Scan Label's place — *Scan to Pack* since 3fd4427b
  // (both-scans-listen-with-a-pulse-under-the-manual-field). Nothing listed yet: the scanner's icon, Pick Orders off
  // (the-scan-icon-shows-only-before-a-list).
  await expect(page.getByTestId("warehouse-orders-scan-label")).toHaveCount(0);
  await expect(page.getByTestId("warehouse-orders-pick-station")).toHaveText("Scan to Pack");
  await page.getByTestId("warehouse-orders-pick-station").click();
  await expect(page.getByTestId("pick-station")).toBeVisible();
  await expect(page.getByTestId("pick-station-scan-hint")).toBeVisible();
  const pick = page.getByTestId("pick-station-pick");
  await expect(pick).toBeDisabled();

  // A label of no order here: the station says so and lists nothing.
  await scan(page, "pick-station-label", `NO-SUCH-${SUFFIX}`);
  await expect(page.getByTestId("pick-station-result")).toHaveAttribute("data-state", "none");
  await expect(page.getByTestId("pick-station-list")).toHaveCount(0);
  await expect(pick).toBeDisabled();
  await expect(page).toHaveURL(/\/warehouse-orders$/);

  // The parcel's tracking number, asked of the server: its one Dikemas order goes into the station's list — its AWB, its
  // Order ID — the icon gone, and Pick Orders 1 opens the pick page with it (hfrada's 688b32d2,
  // the-pick-scan-lists-orders-for-the-pick-page: the goods are scanned there, not in the station).
  await scan(page, "pick-station-label", state.pickMeResi);
  await expect(page.getByTestId(`pick-station-order-${state.pickMe}`)).toBeVisible();
  await expect(page.getByTestId(`pick-station-awb-${state.pickMe}`)).toContainText(state.pickMeResi);
  await expect(page.getByTestId(`pick-station-ref-${state.pickMe}`)).toContainText(`WLREFpickMe${SUFFIX}`);
  await expect(page.getByTestId("pick-station-scan-hint")).toHaveCount(0);
  await expect(pick).toBeEnabled();
  await expect(pick).toHaveText("Pick Orders 1");
  await pick.click();
  await expect(page).toHaveURL(new RegExp(`/warehouse-orders/pick\\?ids=${state.pickMe}(&|$)`));

  // THE RACKS FIRST — the walk reads the shelf the take drew from.
  await expect(page.getByTestId("pick-list-table")).toContainText(RACK);
  // No Mark Packed before the count: the button under the orders waits for a fulfilled order, ticked; the order's box
  // waits for every product of it counted (checked-orders-are-marked-picked).
  const setPicked = page.getByTestId("pick-order-set-packed");
  await expect(setPicked).toBeDisabled();
  const box = page.getByTestId(`pick-order-check-${state.pickMe}`);
  await expect(box.locator("input")).toBeDisabled();

  // A wrong item is refused.
  await scanItem(page, `NOT-${SUFFIX}`);
  await expect(page.getByTestId("pick-scan-problem")).toContainText("Not on this order");
  await expect(setPicked).toBeDisabled();

  // Both units, exact — then a third is one too many.
  await scanItem(page, state.productCode);
  await expect(page.getByTestId(`pick-order-count-${state.pickMe}`)).toHaveText("1 / 2");
  await expect(box.locator("input")).toBeDisabled();
  await scanItem(page, state.productCode);
  await expect(page.getByTestId("pick-scan-complete")).toBeVisible();
  await scanItem(page, state.productCode);
  await expect(page.getByTestId("pick-scan-problem")).toContainText("more than ordered");

  // Fulfilled: its box turns on; ticked, the button marks that one order.
  await expect(box.locator("input")).toBeEnabled();
  await box.click();
  await expect(setPicked).toBeEnabled();
  // *Packed* and the count in a circle (a-button-says-its-act-and-counts-in-a-circle, #489).
  await expect(setPicked).toContainText("Packed");
  await expect(page.getByTestId("pick-order-set-count")).toHaveText("1");
  await setPicked.click();

  // Packed: the order leaves the walk (listed under its new step, no count), and the server says so too; on the list
  // its next step is the handover — the row's one button on Packed, *Hand Over* (the-rows-button-is-its-steps-main-action),
  // drawn only from 1440 wide (a-rows-button-shows-only-from-1440): at 1280 the row has its ⋯ alone.
  await expect(page.getByTestId(`pick-order-row-${state.pickMe}`).getByTestId("order-status-5")).toBeVisible();
  await expect(page.getByTestId("pick-scan-hint")).toHaveCount(0);
  const detail = await ok(page, "selling.v1.OrderService/OrderDetail", { teamId: state.warehouse, orderId: state.pickMe });
  expect(detail.order.status).toBe("ORDER_STATUS_PACKED");
  await page.goto("/warehouse-orders?step=packed");
  await expect(page.getByTestId(`pick-queue-row-${state.pickMe}`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-actions-${state.pickMe}`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-step-${state.pickMe}`)).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId(`pick-queue-step-${state.pickMe}`)).toHaveText("Hand Over");
});

test("No Retur here: no Retur tab and no Receive a Return — an old ?step=return opens the first tab, the return is found under Semua", async ({
  page,
}) => {
  // returns-are-handled-by-retur-not-the-order-list (hfrada's 3a8d1755, #359 — it narrows
  // the-warehouse-list-has-a-returns-tab): every return is handled on Inventaris › Retur; this list only finds one.
  await login(page, STAFF, PASSWORD);
  await page.goto("/warehouse-orders?step=return");

  await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("pick-tab-return")).toHaveCount(0);
  await expect(page.getByTestId("pick-tab-count-return")).toHaveCount(0);
  await expect(page.getByTestId(`pick-queue-row-${state.returned}`)).toHaveCount(0);

  // A return is still listed under Semua — a lookup, not where it is worked.
  await page.getByTestId("pick-tab-all").click();
  await expect(page).toHaveURL(/step=all/);
  await expect(page.getByTestId(`pick-queue-row-${state.returned}`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-row-${state.returned}`).getByTestId("order-status-11")).toBeVisible();

  // The header keeps the two scans as buttons; behind its ⋯ Export and Cari di Tumpukan — no Receive a Return
  // (a-desktop-header-shows-three-actions, the-two-scans-stay-on-the-desktop-header; Terima Retur is Retur's now).
  await expect(page.getByTestId("warehouse-orders-pick-station")).toBeVisible();
  await expect(page.getByTestId("warehouse-orders-handover")).toBeVisible();
  await page.getByTestId("warehouse-orders-actions").click();
  await expect(page.getByTestId("pick-queue-bulk-export")).toBeVisible();
  await expect(page.getByTestId("warehouse-orders-pile")).toBeVisible();
  await expect(page.getByTestId("pick-queue-receive")).toHaveCount(0);
  await page.keyboard.press("Escape");
});

test("Monitor: the admin team reads the list and the pick page, and is offered no write", async ({ page }) => {
  await login(page, MONITOR, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), state.warehouse);
  await page.goto("/warehouse-orders?step=confirm");

  await expect(page.getByTestId(`pick-queue-row-${state.stillConfirmed}`)).toBeVisible();

  // What reads stays: Scan Label (a monitor keeps it — Pack Orders is a writer's door, #182), Export — the monitor's
  // header holds the two as buttons, no ⋯ (the-two-scans-stay-on-the-desktop-header); and, once a row is ticked, Print
  // Labels and Pick Orders on the bulk card — nothing ticked, the card is its instruction and no button
  // (hfrada's 642c852c, the-bulk-bar-instructs-until-a-tick).
  await expect(page.getByTestId("warehouse-orders-scan-label")).toBeVisible();
  await expect(page.getByTestId("warehouse-orders-pick-station")).toHaveCount(0);
  await expect(page.getByTestId("pick-queue-bulk-export")).toBeVisible();
  await expect(page.getByTestId("warehouse-orders-actions")).toHaveCount(0);
  const card = page.getByTestId("pick-queue-bulk-bar");
  await expect(card.getByTestId("pick-queue-bulk-hint")).toBeVisible();
  await expect(card.getByRole("button")).toHaveCount(0);
  await page.getByTestId(`pick-queue-select-${state.stillConfirmed}`).click();
  await expect(page.getByTestId("pick-queue-bulk-count")).toHaveText("1 selected");
  await expect(card.getByTestId("pick-queue-bulk-print")).toBeVisible();
  await expect(card.getByTestId("pick-queue-bulk-pick-list")).toBeVisible();

  // What writes is not there at all — not on the card with a tick either; the row's status badge stays a plain badge (no
  // status popup).
  await expect(page.getByTestId("warehouse-orders-handover")).toHaveCount(0);
  await expect(page.getByTestId("pick-queue-receive")).toHaveCount(0);
  await expect(page.getByTestId("pick-queue-bulk-move")).toHaveCount(0);
  await expect(page.getByTestId("pick-queue-bulk-handover")).toHaveCount(0);
  await expect(page.getByTestId(`pick-queue-row-${state.stillConfirmed}`).getByTestId("order-status-2")).toBeVisible();
  await expect(page.getByTestId(`pick-queue-status-${state.stillConfirmed}`)).toHaveCount(0);
  // a-lists-ticked-rows-act-from-the-bulk-card (2026-12-24): no Clear Selection on a desktop — the tick is let go by its box.
  await page.getByTestId(`pick-queue-select-${state.stillConfirmed}`).click();
  await expect(card.getByTestId("pick-queue-bulk-hint")).toBeVisible();

  // The row's ⋯ offers only what reads — the label, and Ambil Pesanan (Pick Order: the pick page, to read; #238
  // ambil-pesanan-opens-the-pick-page) — no move and no Edit Tags (#233: every role but a monitor may tag,
  // ubah-tag-is-in-every-tagged-lists-row-menu); the row's own click opens the order's page.
  await page.getByTestId(`pick-queue-actions-${state.stillConfirmed}`).click();
  await expect(page.getByTestId(`pick-queue-print-${state.stillConfirmed}`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-open-${state.stillConfirmed}`)).toBeVisible();
  await expect(page.locator(`[data-testid^="pick-queue-move-${state.stillConfirmed}-"]`)).toHaveCount(0);
  await expect(page.getByTestId(`pick-queue-tags-${state.stillConfirmed}`)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`pick-queue-row-menu-${state.stillConfirmed}`)).toHaveCount(0);
  // The #id right of the box opens the order, as the row (the-order-id-is-right-of-the-box).
  await page.getByTestId(`pick-queue-id-${state.stillConfirmed}`).click();

  // The order's page: its goods and racks, to read.
  await expect(page).toHaveURL(new RegExp(`/warehouse-orders/${state.stillConfirmed}/detail$`));
  await expect(page.getByTestId("warehouse-order-items")).toContainText(RACK);

  // Its Ambil Pesanan opens the pick page — the racks, and no count, no box, no Mark Packed (a monitor reads the walk).
  await page.getByTestId("warehouse-order-open-pick").click();
  await expect(page).toHaveURL(new RegExp(`/warehouse-orders/pick\\?ids=${state.stillConfirmed}(&|$)`));
  await expect(page.getByTestId("pick-list-table")).toContainText(RACK);
  await expect(page.getByTestId("pick-scan-hint")).toHaveCount(0);
  await expect(page.getByTestId("pick-progress")).toHaveCount(0);
  await expect(page.locator("[data-testid^='pick-order-check-']")).toHaveCount(0);
  await expect(page.getByTestId("pick-order-set-packed")).toHaveCount(0);

  // The monitor's Scan Label reads a label the old way: the order's tracking number opens its pick page, to read.
  await page.goto("/warehouse-orders");
  await page.getByTestId("warehouse-orders-scan-label").click();
  await scan(page, "scan-label-input", `WLRESIB${SUFFIX}`);
  await expect(page).toHaveURL(new RegExp(`/warehouse-orders/${state.stillConfirmed}$`));
  await expect(page.getByTestId("pick-list-table")).toContainText(RACK);
  await expect(page.getByTestId("pick-scan-hint")).toHaveCount(0);
});
