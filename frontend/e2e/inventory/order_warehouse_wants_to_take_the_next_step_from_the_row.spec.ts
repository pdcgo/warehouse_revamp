import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ORDER GUDANG'S ROW: ONE BUTTON — ITS STEP'S MAIN ACTION — + THE ⋯ (#208 — docs/technical/frontend/context_decision.md
// #a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click; hfrada 688b32d2, warehouse_order_list_decision.md
// #the-rows-button-is-its-steps-main-action and #a-rows-button-shows-only-from-1440):
//
//   step (status)                       the row's end at >= 1440       does
//   To confirm (pending), a label file  [Print Label] [⋯]              the print page with this order
//   To confirm, no label file           [⋯]                            — its main action cannot run; the ⋯'s greyed
//                                                                        *No Receipt File* says why
//   Packing (processed)                 [Pick] [⋯]                     the pick page with this order
//   Packed                              [Hand Over] [⋯]                asks, then moves it to Handed over (shipping)
//   Handed over (shipping)              [⋯]                            —
//
// *Confirm* is no row button any more: the move to Packing stays in the ⋯ (*Move to Packing*), asks first
// (a-move-confirms-first-and-a-bulk-one-lists-its-orders) and moves the order with one OrderStatusChange, never opening
// it. The button shows ONLY when the WINDOW is at least 1440 wide (`useIsWide`): at Playwright's default 1280 every row
// has its ⋯ alone. The ⋯ ends with the risky *Back to …*, after a rule; a right-click on the row opens nothing of ours
// (owner "B").
//
// One role (warehouse:owner), six orders on its warehouse — seeded as order_warehouse_wants_to_confirm.spec.ts does
// (root: a seller + a warehouse, the seller's product restocked onto the warehouse's rack, a shop, the orders), one of
// them carrying a real uploaded label file (the seller's two-phase upload, as
// order_warehouse_wants_to_print_receipts_together.spec.ts does), then walked to their steps by OrderStatusChange. The
// 1280 test runs first: its one move (the ⋯'s, on `confirmMe`) leaves every row the 1440 test reads at its seeded step.

test.describe.configure({ timeout: 180_000 });

const PASSWORD = "e2e-next-step-1";
const OWNER = `e2enxsown${SUFFIX}`;
const SKU = `NXP${SUFFIX}`;
const STOCK = 8;
const UNIT_COST = 10_000;
const SAMPLES = new URL("../../../examples/receipt_file_samples/", import.meta.url);
const LABEL = "shopee_reg_01.pdf";

// printable: To confirm with a label file · bare: To confirm without one · confirmMe: To confirm, moved by the ⋯ in the
// 1280 test · packing: Packing · packed: Packed (handed over by its button in the 1440 test) · handed: Handed over.
const KEYS = ["printable", "bare", "confirmMe", "packing", "packed", "handed"] as const;
type Key = (typeof KEYS)[number];

const ground = { warehouse: "", o: {} as Record<Key, string> };
const refOf = (key: Key) => `NXREF${SUFFIX}${key}`;
const onTheList = /\/outbound\/warehouse-orders(\?[^/]*)?$/;

async function statusOf(page: Page, orderId: string): Promise<string> {
  const res = await api(page, "selling.v1.OrderService/OrderDetail", { teamId: ground.warehouse, orderId });
  return String(res.order?.status ?? "");
}

async function asOwner(page: Page) {
  await login(page, OWNER, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.warehouse);
}

// The OrderStatusChange calls the page sends — none before a confirm's yes.
function countMoves(page: Page): { sent: number } {
  const moves = { sent: 0 };
  page.on("request", (req) => {
    if (req.url().includes("OrderService/OrderStatusChange")) moves.sent += 1;
  });
  return moves;
}

// The row's open ⋯ menu: titled with the order, its items exactly these, in order, by test id.
async function expectMenu(page: Page, id: string, items: string[]) {
  const menu = page.getByTestId(`pick-queue-row-menu-${id}`);
  await expect(menu).toBeVisible();
  await expect(menu.getByTestId(`pick-queue-row-menu-${id}-title`)).toHaveText(`Order #${id}`);
  await expect(menu.getByRole("menuitem")).toHaveCount(items.length);
  expect(await menu.getByRole("menuitem").evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")))).toEqual(items);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);

  const seller = await team(`E2E Nxs Seller ${SUFFIX}`, `NXL${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E Nxs Warehouse ${SUFFIX}`, `NXW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  const rack = String(
    (await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `nxs-${SUFFIX}`, name: "E2E nxs shelf" })).rack.id,
  );
  await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
  await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId: seller, warehouseId: ground.warehouse });
  await api(page, "user.v1.UserService/CreateUser", {
    teamId: ground.warehouse,
    username: OWNER,
    password: PASSWORD,
    name: `Nxs warehouse:owner ${SUFFIX}`,
    role: "ROLE_WAREHOUSE_OWNER",
  });

  // The seller's product, restocked from its supplier and accepted onto the warehouse's rack.
  const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Nxs Cat ${SUFFIX}` });
  const product = String(
    (
      await api(page, "product.v1.ProductService/ProductCreate", {
        teamId: seller,
        productCodePart: SKU,
        name: `E2E ${SKU}`,
        categoryId: category.category.id,
      })
    ).product.id,
  );
  const supplier = String(
    (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: seller, name: `E2E Nxs Supplier ${SUFFIX}` })).supplier.id,
  );
  const account = String(
    (
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E Nxs BCA ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `64${SUFFIX}37`,
        openingBalance: 1_000_000,
        openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
      })
    ).account.id,
  );
  const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: seller,
    warehouseId: ground.warehouse,
    financeAccountId: account,
    items: [{ productId: product, productCode: SKU, name: `E2E ${SKU}`, count: STOCK, total: UNIT_COST * STOCK, supplierId: supplier }],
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

  // The seller's label file — its real two-phase upload: RequestUpload, the PUT of the bytes, ConfirmUpload.
  const content = readFileSync(new URL(LABEL, SAMPLES));
  const up = await api(page, "document.v1.DocumentService/RequestUpload", {
    teamId: seller,
    resourceType: "DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT",
    contentType: "application/pdf",
    sizeBytes: content.length,
    filename: LABEL,
  });
  const put = await page.request.fetch(up.uploadUrl, { method: up.method, headers: up.headers, data: content });
  expect(put.status(), `PUT ${LABEL}`).toBe(200);
  const label = String((await api(page, "document.v1.DocumentService/ConfirmUpload", { uploadToken: up.uploadToken })).document.id);

  // GIVEN — six orders on the warehouse, placed by root on the seller's shop, one carrying the label file …
  const shop = String(
    (
      await api(page, "selling.v1.ShopService/ShopCreate", {
        teamId: seller,
        name: `E2E Nxs Shop ${SUFFIX}`,
        shopCode: `NXH${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  for (const key of KEYS) {
    const made = await api(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-nxs-${SUFFIX}-${key}`,
      shipmentChannelId: "1",
      teamId: seller,
      shopId: shop,
      warehouseId: ground.warehouse,
      customerName: `E2E Nxs Buyer ${key} ${SUFFIX}`,
      platformTotal: 100_000,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: refOf(key),
      items: [{ productId: product, productCode: SKU, name: `E2E ${SKU}`, quantity: 1 }],
      ...(key === "printable"
        ? { receiptCode: `NXRESI${SUFFIX}`, receipt: { documentId: label, filename: LABEL, mimeType: "application/pdf" } }
        : {}),
    });
    ground.o[key] = String(made.order.id);
  }

  // … walked to their steps by the warehouse's moves.
  const move = async (keys: Key[], to: string) => {
    const res = await api(page, "selling.v1.OrderService/OrderStatusChange", {
      teamId: ground.warehouse,
      orderIds: keys.map((k) => ground.o[k]),
      to,
    });
    for (const x of res.results as { orderId: string; moved?: boolean; refusedReason?: string }[]) {
      if (!x.moved) throw new Error(`${to} #${x.orderId}: ${x.refusedReason}`);
    }
  };
  await move(["packing", "packed", "handed"], "ORDER_STATUS_PROCESSED");
  await move(["packed", "handed"], "ORDER_STATUS_PACKED");
  await move(["handed"], "ORDER_STATUS_SHIPPING");

  await page.close();
});

test("warehouse:owner: at 1280 every step's row has only its ⋯; a To Confirm row's ⋯ Move to Packing asks, then moves it without opening it; its ⋯ ends with Back to …; a right-click opens no menu of ours", async ({
  page,
}) => {
  // Playwright's default desktop — under 1440 (a-rows-button-shows-only-from-1440).
  expect(page.viewportSize()?.width).toBe(1280);
  await asOwner(page);
  const moves = countMoves(page);

  // Every step's row on Semua: none has its step button, each ends with its ⋯.
  await page.goto("/outbound/warehouse-orders?step=all");
  await expect(page.getByTestId("pick-tab-all")).toHaveAttribute("aria-selected", "true");
  for (const key of KEYS) {
    await expect(page.getByTestId(`pick-queue-row-${ground.o[key]}`)).toBeVisible();
    await expect(page.getByTestId(`pick-queue-actions-${ground.o[key]}`)).toBeVisible();
  }
  await expect(page.locator('[data-testid^="pick-queue-step-"]')).toHaveCount(0);

  // To Confirm, the order the ⋯ moves.
  const id = ground.o.confirmMe;
  await page.goto("/outbound/warehouse-orders");
  await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
  const row = page.getByTestId(`pick-queue-row-${id}`);
  await expect(row).toBeVisible();
  await expect(page.getByTestId(`pick-queue-step-${id}`)).toHaveCount(0);

  // A right-click on the row is the browser's own: no menu of ours, and the order is not opened.
  await row.locator("td").nth(2).click({ button: "right" });
  await page.waitForTimeout(500);
  await expect(page.getByTestId(`pick-queue-row-menu-${id}`)).toHaveCount(0);
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page).toHaveURL(onTheList);

  // The move to Packing stays in the ⋯ (the-rows-button-is-its-steps-main-action), first — pressed, it asks first
  // (hfrada's 3fd4427b, a-move-confirms-first-and-a-bulk-one-lists-its-orders: *Move to Packing*, nothing sent before the
  // yes); yes — one OrderStatusChange, and the page stays on the list.
  await page.getByTestId(`pick-queue-actions-${id}`).click();
  await expectMenu(page, id, [`pick-queue-move-${id}-confirm`, `pick-queue-print-${id}`, `pick-queue-tags-${id}`, `pick-queue-open-${id}`]);
  await expect(page.getByTestId(`pick-queue-move-${id}-confirm`)).toHaveText("Move to Packing");
  await page.getByTestId(`pick-queue-move-${id}-confirm`).click();
  const ask = page.getByRole("alertdialog", { name: "Move to Packing" });
  await expect(ask).toBeVisible();
  await expect(ask.getByTestId("pick-queue-move-confirm-message")).toContainText(refOf("confirmMe"));
  await expect(page).toHaveURL(onTheList);
  expect(moves.sent, "nothing is sent before the confirm's yes").toBe(0);
  const answer = page.waitForResponse((res) => res.url().includes("OrderService/OrderStatusChange"));
  await ask.getByTestId("confirm-action").click();
  expect((await answer).ok()).toBe(true);
  await expect(ask).toBeHidden();
  expect(moves.sent).toBe(1);
  await expect(row).toHaveCount(0);
  await expect(page).toHaveURL(onTheList);
  await expect(page.getByTestId("pick-list-table")).toHaveCount(0);
  expect(await statusOf(page, id)).toBe("ORDER_STATUS_PROCESSED");

  // On Packing (Dikemas, #239): the row says so; at 1280 it has no step button (its *Pick* shows from 1440); its ⋯ lists
  // the label item, then Edit Tags (#233, ubah-tag-is-in-every-tagged-lists-row-menu: after Cetak Resi, on every step, for
  // whoever may tag — the owner of the warehouse that ships it), then Pick Order (Ambil Pesanan — the pick page with this
  // order, #238 ambil-pesanan-opens-the-pick-page: every menu ends its plain items with it), then — after a rule — Back to
  // To confirm, red, last.
  await page.getByTestId("pick-tab-confirm").click();
  await expect(page.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true");
  await expect(row).toBeVisible();
  await expect(row.getByTestId("order-status-2")).toHaveText("Packing");
  await expect(page.getByTestId(`pick-queue-step-${id}`)).toHaveCount(0);

  await page.getByTestId(`pick-queue-actions-${id}`).click();
  const menu = page.getByTestId(`pick-queue-row-menu-${id}`);
  await expectMenu(page, id, [`pick-queue-print-${id}`, `pick-queue-tags-${id}`, `pick-queue-open-${id}`, `pick-queue-move-${id}-toConfirm`]);
  await expect(page.getByTestId(`pick-queue-tags-${id}`)).toHaveText("Edit Tags");
  await expect(page.getByTestId(`pick-queue-open-${id}`)).toHaveText("Pick Order");
  await expect(menu.getByTestId(`pick-queue-row-menu-${id}-rule`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-move-${id}-toConfirm`)).toHaveText("Back to To confirm");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(page).toHaveURL(onTheList);
  expect(moves.sent).toBe(1);
});

test("warehouse:owner: at 1440 a row's one button is its step's main action — To Confirm with a label Print Label (the print page with it), none without one; Packing Pick (the pick page with it); Packed Hand Over (asks, then Handed over); Handed over none, only the ⋯", async ({
  page,
}) => {
  // From 1440 wide the row has its step button beside its ⋯ (a-rows-button-shows-only-from-1440).
  await page.setViewportSize({ width: 1440, height: 900 });
  await asOwner(page);
  const moves = countMoves(page);
  const o = ground.o;
  const step = (key: Key) => page.getByTestId(`pick-queue-step-${o[key]}`);
  const onAll = async () => {
    await page.goto("/outbound/warehouse-orders?step=all");
    await expect(page.getByTestId("pick-tab-all")).toHaveAttribute("aria-selected", "true");
    for (const key of KEYS) await expect(page.getByTestId(`pick-queue-row-${o[key]}`)).toBeVisible();
  };

  // Each step's row on Semua: its one button — the step's main action — and every row's ⋯.
  await onAll();
  await expect(step("printable")).toHaveText("Print Label");
  await expect(step("packing")).toHaveText("Pick");
  await expect(step("packed")).toHaveText("Hand Over");
  for (const key of KEYS) await expect(page.getByTestId(`pick-queue-actions-${o[key]}`)).toBeVisible();
  // To confirm with no label file: no button — its main action cannot run.
  await expect(step("bare")).toHaveCount(0);
  // Handed over: nothing but the ⋯.
  await expect(step("handed")).toHaveCount(0);
  // The button stands before its ⋯.
  for (const key of ["printable", "packing", "packed"] as const) {
    const [stepBox, dotsBox] = [await step(key).boundingBox(), await page.getByTestId(`pick-queue-actions-${o[key]}`).boundingBox()];
    expect(stepBox && dotsBox, `${key}: step and ⋯ drawn`).toBeTruthy();
    expect(dotsBox!.x, `${key}: the ⋯ after the step`).toBeGreaterThan(stepBox!.x + stepBox!.width - 1);
  }

  // The bare To Confirm row's ⋯: its move to Packing first (the move stays in the ⋯), the label item greyed — No Receipt
  // File says why the row has no button.
  await page.getByTestId(`pick-queue-actions-${o.bare}`).click();
  await expectMenu(page, o.bare, [
    `pick-queue-move-${o.bare}-confirm`,
    `pick-queue-print-${o.bare}`,
    `pick-queue-tags-${o.bare}`,
    `pick-queue-open-${o.bare}`,
  ]);
  await expect(page.getByTestId(`pick-queue-move-${o.bare}-confirm`)).toHaveText("Move to Packing");
  await expect(page.getByTestId(`pick-queue-print-${o.bare}`)).toHaveText("No Receipt File");
  await expect(page.getByTestId(`pick-queue-print-${o.bare}`)).toHaveAttribute("data-disabled");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`pick-queue-row-menu-${o.bare}`)).toHaveCount(0);

  // The Handed over row's ⋯ holds no move — Find Parcel, the label item, Edit Tags, Pick Order.
  await page.getByTestId(`pick-queue-actions-${o.handed}`).click();
  await expectMenu(page, o.handed, [
    `pick-queue-find-${o.handed}`,
    `pick-queue-print-${o.handed}`,
    `pick-queue-tags-${o.handed}`,
    `pick-queue-open-${o.handed}`,
  ]);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`pick-queue-row-menu-${o.handed}`)).toHaveCount(0);

  // Pick — the pick page with that one order (the ⋯'s Pick Order).
  await step("packing").click();
  await expect(page).toHaveURL(new RegExp(`/outbound/warehouse-orders/pick\\?ids=${o.packing}$`));
  await expect(page.getByTestId("pick-list-table")).toBeVisible();
  expect(moves.sent, "opening the pick page moves nothing").toBe(0);

  // Hand Over — asks first (*Move to Handed over*, the order named, nothing sent before the yes); yes — one
  // OrderStatusChange, the page stays on the list, the order is not opened, and the row (Handed over now) has no button.
  await onAll();
  await step("packed").click();
  const ask = page.getByRole("alertdialog", { name: "Move to Handed over" });
  await expect(ask).toBeVisible();
  await expect(ask.getByTestId("pick-queue-move-confirm-message")).toContainText(refOf("packed"));
  await expect(page).toHaveURL(onTheList);
  expect(moves.sent, "nothing is sent before the confirm's yes").toBe(0);
  const answer = page.waitForResponse((res) => res.url().includes("OrderService/OrderStatusChange"));
  await ask.getByTestId("confirm-action").click();
  expect((await answer).ok()).toBe(true);
  await expect(ask).toBeHidden();
  expect(moves.sent).toBe(1);
  await expect(page).toHaveURL(onTheList);
  await expect(page.getByTestId("pick-list-table")).toHaveCount(0);
  expect(await statusOf(page, o.packed)).toBe("ORDER_STATUS_SHIPPING");
  await expect(step("packed")).toHaveCount(0);
  await expect(page.getByTestId(`pick-queue-actions-${o.packed}`)).toBeVisible();

  // Print Label — the print page with that one order (a-rows-print-label-opens-the-print-page); opening it moves nothing.
  // Last: the print page is the one that loads pdf.js, and a fresh e2e dev server re-bundles its deps when it first
  // meets it — a page opened right after can mix the two bundles (React's useContext of null): the runner's, not the app's.
  await step("printable").click();
  await expect(page).toHaveURL(new RegExp(`/outbound/warehouse-orders/print\\?ids=${o.printable}$`));
  await expect(page.getByTestId(`print-receipts-row-${o.printable}`)).toBeVisible({ timeout: 15_000 });
  expect(moves.sent, "opening the print page moves nothing more").toBe(1);
  expect(await statusOf(page, o.printable)).toBe("ORDER_STATUS_PENDING");
});
