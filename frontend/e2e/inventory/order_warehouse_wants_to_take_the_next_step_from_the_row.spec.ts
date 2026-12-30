import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ORDER GUDANG'S ROW: ONLY ITS ⋯ — EVERY ACT OF ITS STATUS IN IT (hfrada 61b116a7, warehouse_order_list_decision.md
// #a-rows-acts-are-all-in-its-menu-by-status, which REPLACES #the-rows-button-is-its-steps-main-action and
// #a-rows-button-shows-only-from-1440 — no width has the row's button; the general rule is context_decision.md
// #a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, this list its exception):
//
//   step (status)                 the ⋯: what changes nothing · after a line, Ubah status's acts (pick-is-one-act)
//   To confirm (pending)          View Detail · Print Label (greyed *No Receipt File* without a label file) · Edit Tags
//                                 · Move forward to Picking · Pick List · Force Packed
//   Picking (processed)           View Detail · Print Label · Edit Tags · Pick List · Validate · Force Packed · Move back
//                                 to To confirm (red, last)
//   Packed                        View Detail · Print Label · Edit Tags · Move forward to Handed over · Move back to …
//   Handed over (shipping)        View Detail · Find Parcel · Edit Tags — no move left
//
// A move forward asks first (a-move-confirms-first-and-a-bulk-one-lists-its-orders; one order keeps the small dialog with
// its identity card — a-bulk-dialog-lists-its-orders-with-a-box-each) and moves the order with one OrderStatusChange,
// never opening it; Pick List opens the pick OVER the list (ambil-pesanan-is-a-dialog-and-its-page-stays); Print Label the
// print page. A right-click on the row opens nothing of ours (owner "B"). The two test titles read the rule above (reworded
// with it, #574 — neither is an acceptance given).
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
// The resi of the two orders a confirm is read for — a single move's confirm names its order by its identity card, the
// resi (a-bulk-dialog-lists-its-orders-with-a-box-each: one order alone keeps its identity card), no longer by a sentence
// with its Order ID. A resi alone is no label file: their ⋯'s label item stays the greyed *No Receipt File*.
const resiOf = (key: Key) => `NXR${key.toUpperCase()}${SUFFIX}`;
const onTheList = /\/warehouse-orders(\?[^/]*)?$/;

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
        : key === "confirmMe" || key === "packed"
          ? { receiptCode: resiOf(key) }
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

test("warehouse:owner: at 1280 every step's row has only its ⋯; a To Confirm row's ⋯ Move forward to Picking asks, then moves it without opening it; its ⋯ ends with Move back to …; a right-click opens no menu of ours", async ({
  page,
}) => {
  // Playwright's default desktop, 1280 — no width has the row's button now (a-rows-acts-are-all-in-its-menu-by-status).
  expect(page.viewportSize()?.width).toBe(1280);
  await asOwner(page);
  const moves = countMoves(page);

  // Every step's row on Semua: none has its step button, each ends with its ⋯.
  await page.goto("/warehouse-orders?step=all");
  await expect(page.getByTestId("pick-tab-all")).toHaveAttribute("aria-selected", "true");
  for (const key of KEYS) {
    await expect(page.getByTestId(`pick-queue-row-${ground.o[key]}`)).toBeVisible();
    await expect(page.getByTestId(`pick-queue-actions-${ground.o[key]}`)).toBeVisible();
  }
  await expect(page.locator('[data-testid^="pick-queue-step-"]')).toHaveCount(0);

  // To Confirm, the order the ⋯ moves.
  const id = ground.o.confirmMe;
  await page.goto("/warehouse-orders");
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

  // The move forward stays in the ⋯ — every act a row's status has is there, after a line, in Ubah status's words
  // (a-rows-acts-are-all-in-its-menu-by-status, ubah-status-is-boxes-with-their-counts; pick-is-one-act: Perlu konfirmasi's
  // are Move forward to Picking · Pick List · Force Packed), after View Detail, the label item and Edit Tags. Pressed, it
  // asks first (hfrada's 3fd4427b, a-move-confirms-first-and-a-bulk-one-lists-its-orders: *Move forward to Picking*, the
  // order named by its identity card — a-bulk-dialog-lists-its-orders-with-a-box-each — nothing sent before the yes);
  // yes — one OrderStatusChange, and the page stays on the list.
  await page.getByTestId(`pick-queue-actions-${id}`).click();
  await expectMenu(page, id, [
    `pick-queue-detail-${id}`,
    `pick-queue-print-${id}`,
    `pick-queue-tags-${id}`,
    `pick-queue-move-${id}-confirm`,
    `pick-queue-open-${id}`,
    `pick-queue-force-${id}`,
  ]);
  await expect(page.getByTestId(`pick-queue-row-menu-${id}-group-rule`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-move-${id}-confirm`)).toHaveText("Move forward to Picking");
  await page.getByTestId(`pick-queue-move-${id}-confirm`).click();
  const ask = page.getByRole("alertdialog", { name: "Move forward to Picking" });
  await expect(ask).toBeVisible();
  await expect(ask.getByTestId("pick-queue-move-confirm-order")).toContainText(resiOf("confirmMe"));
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

  // On Picking (Pengambilan — picked-stands-between-confirmed-and-packed: processed reads Picking): the row says so; no
  // step button at any width; its ⋯ lists View Detail, the label item, Edit Tags (#233,
  // ubah-tag-is-in-every-tagged-lists-row-menu: for whoever may tag — the owner of the warehouse that ships it), then —
  // after a line — Ubah status's acts: Pick List (pick-is-one-act: *Ambil Pesanan* is *Pick List*), Validate, Force
  // Packed and, red, last, Move back to To confirm.
  await page.getByTestId("pick-tab-confirm").click();
  await expect(page.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true");
  await expect(row).toBeVisible();
  await expect(row.getByTestId("order-status-2")).toHaveText("Picking");
  await expect(page.getByTestId(`pick-queue-step-${id}`)).toHaveCount(0);

  await page.getByTestId(`pick-queue-actions-${id}`).click();
  const menu = page.getByTestId(`pick-queue-row-menu-${id}`);
  await expectMenu(page, id, [
    `pick-queue-detail-${id}`,
    `pick-queue-print-${id}`,
    `pick-queue-tags-${id}`,
    `pick-queue-open-${id}`,
    `pick-queue-validate-${id}`,
    `pick-queue-force-${id}`,
    `pick-queue-move-${id}-toConfirm`,
  ]);
  await expect(page.getByTestId(`pick-queue-tags-${id}`)).toHaveText("Edit Tags");
  await expect(page.getByTestId(`pick-queue-open-${id}`)).toHaveText("Pick List");
  await expect(menu.getByTestId(`pick-queue-row-menu-${id}-group-rule`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-move-${id}-toConfirm`)).toHaveText("Move back to To confirm");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(page).toHaveURL(onTheList);
  expect(moves.sent).toBe(1);
});

test("warehouse:owner: at 1440 too a row has only its ⋯, each step's main act a line of it — To Confirm with a label Print Label (the print page with it), none without one; Picking Pick List (the pick over the list); Packed Move forward to Handed over (asks, then Handed over); Handed over no move", async ({
  page,
}) => {
  // a-rows-acts-are-all-in-its-menu-by-status (hfrada 61b116a7) REPLACES the-rows-button-is-its-steps-main-action and
  // a-rows-button-shows-only-from-1440: no width has the button — at 1440 too every row ends with its ⋯ alone, and each
  // step's main action is a line of that ⋯ (the same acts: Print Label, Pick List, Move forward to Handed over). (The title
  // was the removed rule's — reworded with it, #574.)
  await page.setViewportSize({ width: 1440, height: 900 });
  await asOwner(page);
  const moves = countMoves(page);
  const o = ground.o;
  const dots = (key: Key) => page.getByTestId(`pick-queue-actions-${o[key]}`);
  const onAll = async () => {
    await page.goto("/warehouse-orders?step=all");
    await expect(page.getByTestId("pick-tab-all")).toHaveAttribute("aria-selected", "true");
    for (const key of KEYS) await expect(page.getByTestId(`pick-queue-row-${o[key]}`)).toBeVisible();
  };

  // Each step's row on Semua at 1440: no step button, and the row's last cell holds its ⋯ and nothing else.
  await onAll();
  await expect(page.locator('[data-testid^="pick-queue-step-"]')).toHaveCount(0);
  for (const key of KEYS) {
    const last = page.getByTestId(`pick-queue-row-${o[key]}`).locator("td").last();
    await expect(last.getByTestId(`pick-queue-actions-${o[key]}`)).toBeVisible();
    await expect(last.locator("button, a"), `${key}: only the ⋯ at the row's end`).toHaveCount(1);
  }

  // To Confirm with a label file: its ⋯ — View Detail, Print Label (live), Edit Tags; after a line Ubah status's acts.
  await dots("printable").click();
  await expectMenu(page, o.printable, [
    `pick-queue-detail-${o.printable}`,
    `pick-queue-print-${o.printable}`,
    `pick-queue-tags-${o.printable}`,
    `pick-queue-move-${o.printable}-confirm`,
    `pick-queue-open-${o.printable}`,
    `pick-queue-force-${o.printable}`,
  ]);
  await expect(page.getByTestId(`pick-queue-print-${o.printable}`)).toHaveText("Print Label");
  await expect(page.getByTestId(`pick-queue-print-${o.printable}`)).not.toHaveAttribute("data-disabled");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`pick-queue-row-menu-${o.printable}`)).toHaveCount(0);

  // The bare To Confirm row's ⋯: the same lines, the label item greyed — No Receipt File (a-rows-acts-are-all-in-its-menu-by-status:
  // *no label file — Tidak Ada File Resi, off*); its move forward reads Move forward to Picking.
  await dots("bare").click();
  await expectMenu(page, o.bare, [
    `pick-queue-detail-${o.bare}`,
    `pick-queue-print-${o.bare}`,
    `pick-queue-tags-${o.bare}`,
    `pick-queue-move-${o.bare}-confirm`,
    `pick-queue-open-${o.bare}`,
    `pick-queue-force-${o.bare}`,
  ]);
  await expect(page.getByTestId(`pick-queue-move-${o.bare}-confirm`)).toHaveText("Move forward to Picking");
  await expect(page.getByTestId(`pick-queue-print-${o.bare}`)).toHaveText("No Receipt File");
  await expect(page.getByTestId(`pick-queue-print-${o.bare}`)).toHaveAttribute("data-disabled");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`pick-queue-row-menu-${o.bare}`)).toHaveCount(0);

  // The Handed over row's ⋯ holds no move and no label — View Detail, Find Parcel, Edit Tags (Cari Paket only once handed
  // over; Sudah diserahkan has no Cetak Resi and no Daftar Ambil).
  await dots("handed").click();
  await expectMenu(page, o.handed, [`pick-queue-detail-${o.handed}`, `pick-queue-find-${o.handed}`, `pick-queue-tags-${o.handed}`]);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`pick-queue-row-menu-${o.handed}`)).toHaveCount(0);

  // Picking: the ⋯'s Pick List — the pick with that one order, opened OVER the list (ambil-pesanan-is-a-dialog-and-its-page-stays,
  // pick-is-one-act); opening it moves nothing.
  await dots("packing").click();
  await expectMenu(page, o.packing, [
    `pick-queue-detail-${o.packing}`,
    `pick-queue-print-${o.packing}`,
    `pick-queue-tags-${o.packing}`,
    `pick-queue-open-${o.packing}`,
    `pick-queue-validate-${o.packing}`,
    `pick-queue-force-${o.packing}`,
    `pick-queue-move-${o.packing}-toConfirm`,
  ]);
  await expect(page.getByTestId(`pick-queue-open-${o.packing}`)).toHaveText("Pick List");
  await page.getByTestId(`pick-queue-open-${o.packing}`).click();
  const pick = page.getByTestId("order-pick-dialog");
  await expect(pick).toBeVisible();
  await expect(pick.getByTestId(`pick-order-row-${o.packing}`)).toBeVisible();
  await expect(pick.getByTestId("pick-list-table")).toBeVisible();
  await expect(page).toHaveURL(onTheList);
  expect(moves.sent, "opening the pick moves nothing").toBe(0);
  await pick.getByTestId("order-pick-dialog-close").click();
  await expect(pick).toHaveCount(0);

  // Packed: the ⋯'s Move forward to Handed over — asks first (the order named by its identity card, nothing sent before the
  // yes); yes — one OrderStatusChange, the page stays on the list, the order is not opened, and the row (Handed over now)
  // has no move left in its ⋯.
  await onAll();
  await dots("packed").click();
  await expectMenu(page, o.packed, [
    `pick-queue-detail-${o.packed}`,
    `pick-queue-print-${o.packed}`,
    `pick-queue-tags-${o.packed}`,
    `pick-queue-move-${o.packed}-handover`,
    `pick-queue-move-${o.packed}-toConfirm`,
  ]);
  await expect(page.getByTestId(`pick-queue-move-${o.packed}-handover`)).toHaveText("Move forward to Handed over");
  await page.getByTestId(`pick-queue-move-${o.packed}-handover`).click();
  const ask = page.getByRole("alertdialog", { name: "Move forward to Handed over" });
  await expect(ask).toBeVisible();
  await expect(ask.getByTestId("pick-queue-move-confirm-order")).toContainText(resiOf("packed"));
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
  await expect(page.getByTestId(`pick-queue-row-${o.packed}`).getByTestId("order-status-6")).toBeVisible();
  await dots("packed").click();
  await expectMenu(page, o.packed, [`pick-queue-detail-${o.packed}`, `pick-queue-find-${o.packed}`, `pick-queue-tags-${o.packed}`]);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`pick-queue-row-menu-${o.packed}`)).toHaveCount(0);

  // Print Label — the print page with that one order (a-rows-print-label-opens-the-print-page); opening it moves nothing.
  // Last: the print page is the one that loads pdf.js, and a fresh e2e dev server re-bundles its deps when it first
  // meets it — a page opened right after can mix the two bundles (React's useContext of null): the runner's, not the app's.
  await dots("printable").click();
  await page.getByTestId(`pick-queue-print-${o.printable}`).click();
  await expect(page).toHaveURL(new RegExp(`/warehouse-orders/print\\?ids=${o.printable}$`));
  await expect(page.getByTestId(`print-receipts-row-${o.printable}`)).toBeVisible({ timeout: 15_000 });
  expect(moves.sent, "opening the print page moves nothing more").toBe(1);
  expect(await statusOf(page, o.printable)).toBe("ORDER_STATUS_PENDING");
});
