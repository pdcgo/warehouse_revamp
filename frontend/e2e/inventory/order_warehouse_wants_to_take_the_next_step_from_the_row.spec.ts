import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ORDER GUDANG'S ROW: ONE STEP BUTTON + THE ⋯ (#208 — docs/technical/frontend/context_decision.md
// #a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, its ✅ Built table): a To Confirm row carries
// `pick-queue-step-<id>` *Confirm*; pressing it asks first (3fd4427b, a-move-confirms-first-and-a-bulk-one-lists-its-orders
// — the alertdialog *Move to Packing*), and its yes moves the order to Packing (Dikemas — #239,
// the-steps-read-dikemas-then-selesai-dikemas; the title's "Confirmed" is the step's old name) with one
// OrderStatusChange and never opens the order; the row's ⋯ `pick-queue-actions-<id>` opens its items with the risky
// *Back to …* last, after a rule; a right-click on the row opens nothing of ours (owner "B").
//
// One role (warehouse:owner), one pending order on its warehouse — seeded as order_warehouse_wants_to_confirm.spec.ts
// does (root: a seller + a warehouse, the seller's product restocked onto the warehouse's rack, a shop, the order).

test.describe.configure({ timeout: 180_000 });

const PASSWORD = "e2e-next-step-1";
const OWNER = `e2enxsown${SUFFIX}`;
const SKU = `NXP${SUFFIX}`;
const STOCK = 4;
const UNIT_COST = 10_000;

const ground = { warehouse: "", order: "" };

async function statusOf(page: Page, orderId: string): Promise<string> {
  const res = await api(page, "selling.v1.OrderService/OrderDetail", { teamId: ground.warehouse, orderId });
  return String(res.order?.status ?? "");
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
  await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", { teamId: seller, accountId: account, operational: true });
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

  // GIVEN — one pending order on the warehouse, placed by root on the seller's shop.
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
  const made = await api(page, "selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-nxs-${SUFFIX}`,
    shipmentChannelId: "1",
    teamId: seller,
    shopId: shop,
    warehouseId: ground.warehouse,
    customerName: `E2E Nxs Buyer ${SUFFIX}`,
    platformTotal: 100_000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    orderExternalRefId: `NXREF${SUFFIX}`,
    items: [{ productId: product, productCode: SKU, name: `E2E ${SKU}`, quantity: 1 }],
  });
  ground.order = String(made.order.id);

  await page.close();
});

test("warehouse:owner: a To Confirm row's Confirm moves the order to Confirmed without opening it; its ⋯ ends with Back to …; a right-click opens no menu of ours", async ({ page }) => {
  await login(page, OWNER, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.warehouse);
  const id = ground.order;
  const onTheList = /\/warehouse-orders(\?[^/]*)?$/;

  await page.goto("/warehouse-orders");
  await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
  const row = page.getByTestId(`pick-queue-row-${id}`);
  await expect(row).toBeVisible();

  // A right-click on the row is the browser's own: no menu of ours, and the order is not opened.
  await row.locator("td").nth(2).click({ button: "right" });
  await page.waitForTimeout(500);
  await expect(page.getByTestId(`pick-queue-row-menu-${id}`)).toHaveCount(0);
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page).toHaveURL(onTheList);

  // The row's one step: Confirm — pressed, it asks first (hfrada's 3fd4427b, warehouse_order_list_decision.md
  // a-move-confirms-first-and-a-bulk-one-lists-its-orders: every move on the list confirms, *Move to Packing*, nothing
  // sent before the yes); yes — one OrderStatusChange, and the page stays on the list.
  const step = page.getByTestId(`pick-queue-step-${id}`);
  await expect(step).toHaveText("Confirm");
  let sent = 0;
  page.on("request", (req) => {
    if (req.url().includes("OrderService/OrderStatusChange")) sent += 1;
  });
  await step.click();
  const ask = page.getByRole("alertdialog", { name: "Move to Packing" });
  await expect(ask).toBeVisible();
  await expect(ask.getByTestId("pick-queue-move-confirm-message")).toContainText(`NXREF${SUFFIX}`);
  await expect(page).toHaveURL(onTheList);
  expect(sent, "nothing is sent before the confirm's yes").toBe(0);
  const answer = page.waitForResponse((res) => res.url().includes("OrderService/OrderStatusChange"));
  await ask.getByTestId("confirm-action").click();
  expect((await answer).ok()).toBe(true);
  await expect(ask).toBeHidden();
  expect(sent).toBe(1);
  await expect(row).toHaveCount(0);
  await expect(page).toHaveURL(onTheList);
  await expect(page.getByTestId("pick-list-table")).toHaveCount(0);
  expect(await statusOf(page, id)).toBe("ORDER_STATUS_PROCESSED");

  // On Packing (Dikemas, #239): the row says so; with no label file it has no step button; its ⋯ lists the label item,
  // then Edit Tags (#233, ubah-tag-is-in-every-tagged-lists-row-menu: after Cetak Resi, on every step, for whoever may
  // tag — the owner of the warehouse that ships it), then Pick Order (Ambil Pesanan — the pick page with this order,
  // #238 ambil-pesanan-opens-the-pick-page: every menu ends its plain items with it), then — after a rule — Back to To
  // confirm, red, last.
  await page.getByTestId("pick-tab-confirm").click();
  await expect(page.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true");
  await expect(row).toBeVisible();
  await expect(row.getByTestId("order-status-2")).toHaveText("Packing");
  await expect(page.getByTestId(`pick-queue-step-${id}`)).toHaveCount(0);

  await page.getByTestId(`pick-queue-actions-${id}`).click();
  const menu = page.getByTestId(`pick-queue-row-menu-${id}`);
  await expect(menu).toBeVisible();
  await expect(menu.getByTestId(`pick-queue-row-menu-${id}-title`)).toHaveText(`Order #${id}`);
  await expect(menu.getByRole("menuitem")).toHaveCount(4);
  expect(await menu.getByRole("menuitem").evaluateAll((items) => items.map((item) => item.getAttribute("data-testid")))).toEqual([
    `pick-queue-print-${id}`,
    `pick-queue-tags-${id}`,
    `pick-queue-open-${id}`,
    `pick-queue-move-${id}-toConfirm`,
  ]);
  await expect(page.getByTestId(`pick-queue-tags-${id}`)).toHaveText("Edit Tags");
  await expect(page.getByTestId(`pick-queue-open-${id}`)).toHaveText("Pick Order");
  await expect(menu.getByTestId(`pick-queue-row-menu-${id}-rule`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-move-${id}-toConfirm`)).toHaveText("Back to To confirm");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(page).toHaveURL(onTheList);
});
