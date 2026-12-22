import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { openShops, pickTeam } from "../shared/pickers";

// ORDER CREATE REFUSES A TEAM WITH NO RETURN WAREHOUSE
// (docs/business/order/context_decision.md#create-refuses-a-team-with-no-return-warehouse), END TO END, on the order form.
//
// A selling team of its own — a shop, a product with one unit on a warehouse's shelf, the warehouse's fee — but NO return
// warehouse. Its order, filled in full on the form, is refused with the server's sentence naming the team; once the team
// has a return warehouse the SAME form, as typed, places it.
//
// And (#531) the order form's other refusal of a warehouse: one that never set its fee is refused by
// WarehouseFeeCalculate as a typed `feeNotSet`, said under the warehouse picker in en and id.
//
// ⚠ NAMED TO SORT AFTER orders.spec.ts AND statement_wants_to_read_day_by_day.spec.ts: the suite shares one database, and orders.spec counts the
// orders root can read — this spec places one. Its money stays in its own team: the restock is at Rp 0 from an account
// opened at 0.

const SUFFIX = Date.now().toString().slice(-6);
const SELLER_NAME = `E2E Return Seller ${SUFFIX}`;

async function login(page: Page, username: string, password: string) {
  await signIn(page, username, password);
}

// The real contract under the signed-in token; a refusal fails here, by name.
async function rpc<T = Record<string, unknown>>(page: Page, method: string, body: unknown): Promise<T> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ??
        window.localStorage.getItem("warehouse_revamp.token");

      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });
      if (!res.ok) throw new Error(`${m as string}: ${res.status} ${await res.text()}`);

      return res.json();
    },
    [method, body, API_URL] as const,
  ) as Promise<T>;
}

async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

const state = {
  seller: "",
  warehouse: "",
  whCode: `RWW${SUFFIX}`.slice(0, 10),
  shopName: `E2E Return Shop ${SUFFIX}`,
  productCode: "",
  // A second warehouse that never sets its fee — the order form's fee refusal (#531).
  noFeeWarehouse: "",
  noFeeCode: `RWN${SUFFIX}`.slice(0, 10),
  noFeeName: `E2E No Fee Warehouse ${SUFFIX}`,
};

test.describe.configure({ mode: "serial" });

test("Return warehouse: a seller with a shop, a unit on a warehouse's shelf and its fee — and no return warehouse", async ({
  page,
}) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  state.seller = (
    await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
      name: SELLER_NAME,
      teamCode: `RWS${SUFFIX}`.slice(0, 10),
      type: "TEAM_TYPE_SELLING",
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;
  state.warehouse = (
    await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
      name: `E2E Return Warehouse ${SUFFIX}`,
      teamCode: state.whCode,
      type: "TEAM_TYPE_WAREHOUSE",
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;
  state.noFeeWarehouse = (
    await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
      name: state.noFeeName,
      teamCode: state.noFeeCode,
      type: "TEAM_TYPE_WAREHOUSE",
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;
  const rack = await rpc<{ rack: { id: string } }>(page, "inventory.v1.RackService/RackCreate", {
    teamId: state.warehouse,
    code: "e2e-rw",
    name: "e2e-rw",
  });

  const category = await rpc<{ category: { id: string } }>(page, "category.v1.CategoryService/CategoryCreate", {
    name: `E2E Return Warehouse ${SUFFIX}`,
  });
  const product = await rpc<{ product: { id: string; productCode: string } }>(page, "product.v1.ProductService/ProductCreate", {
    teamId: state.seller,
    productCodePart: `RW${SUFFIX}`,
    name: "Kaos Retur",
    categoryId: category.category.id,
  });
  state.productCode = product.product.productCode;

  // The restock is paid from an active account (a-restock-names-its-paying-account), at Rp 0 — it stays at 0.
  const account = await rpc<{ account: { id: string } }>(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: state.seller,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: `E2E return ${SUFFIX}`,
    holderName: "E2E",
    accountNumber: `E2E-RW-${SUFFIX}`,
    openingBalance: 0,
    openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
  });

  const restock = await rpc<{ request: { id: string; items: { id: string; count: string }[] } }>(
    page,
    "inventory.v1.RestockRequestService/RestockRequestCreate",
    {
      teamId: state.seller,
      warehouseId: state.warehouse,
      financeAccountId: account.account.id,
      items: [{ productId: product.product.id, productCode: product.product.productCode, name: "Kaos Retur", count: 1, total: 0 }],
    },
  );
  await rpc(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: state.warehouse,
    requestId: restock.request.id,
    lines: restock.request.items.map((item) => ({
      itemId: item.id,
      receivedCount: item.count,
      placements: [{ placementId: rack.rack.id, quantity: item.count }],
    })),
  });
  await rpc(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: state.warehouse, feePercent: 1, minFee: 0 });

  const shop = await rpc<{ shop: { id: string } }>(page, "selling.v1.ShopService/ShopCreate", {
    teamId: state.seller,
    name: state.shopName,
    shopCode: `RWH${SUFFIX}`,
    marketplace: "MARKETPLACE_SHOPEE",
  });
  await rpc(page, "selling.v1.ShopService/ShopUserAdd", { teamId: state.seller, shopId: shop.shop.id, userId: ROOT_USER_ID });

  // No return warehouse: the read answers none.
  const configuration = await rpc<{ configuration?: unknown }>(
    page,
    "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationDetail",
    { teamId: state.seller },
  );
  expect(configuration.configuration).toBeUndefined();
});

test("Return warehouse: the order form is refused naming the team, then places the same order once one is set", async ({
  page,
}) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await useTeam(page, state.seller);

  await page.goto("/orders/new");
  await expect(page.getByTestId("order-create-page")).toBeVisible();
  await page.getByTestId("order-create-customer-name").fill(`E2E Return ${SUFFIX}`);
  await openShops(page);
  await page.getByRole("option").filter({ hasText: state.shopName }).click();
  await pickTeam(page, page.getByTestId("order-warehouse"), state.whCode);

  await page.getByTestId("order-create-add-line").click();
  await page.getByTestId("product-picker-search").fill(state.productCode);
  const row = page
    .getByTestId("product-picker-list")
    .locator('[data-testid^="product-picker-option-"]')
    .filter({ hasText: state.productCode });
  await expect(row).toHaveCount(1);
  await row.locator('[data-part="control"]').click();
  await page.getByTestId("product-picker-confirm").click();
  await page.getByTestId("order-line-qty-0").fill("1");

  await page.getByTestId("order-marketplace-total").fill("15000");
  await page.getByTestId("order-external-ref-id").fill(`RW-${SUFFIX}`);
  await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
  await page.getByTestId("shipment-channel-option-jne").click();

  await page.getByTestId("order-create-order-date").click();
  // Jakarta's day, never the browser's: the e2e PC's browser runs on UTC, a day behind from 00:00 to 07:00 WIB,
  // and the order form's calendar opens on Jakarta's day (todayWibDateInput).
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  await page
    .getByTestId("order-create-order-date-content")
    .locator(`[data-part="table-cell-trigger"][data-value="${today}"]`)
    .click();
  await page.keyboard.press("Escape");

  // REFUSED — under Create: the team named, the return warehouse not set, where to set it. The form stays as typed.
  // Since #528 (each-service-declares-its-refusals-as-one-error-oneof) the refusal is TYPED: on the wire the code and
  // the server's English are as before, plus ONE SellingServiceError detail whose case is `orderNoReturnWarehouse`
  // naming the team; the form says the case's own sentence (serviceError.selling.orderNoReturnWarehouse), never the
  // server's English.
  await expect(page.getByTestId("order-create-save")).toBeEnabled();
  const [refused] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderCreate")),
    page.getByTestId("order-create-save").click(),
  ]);
  const body = (await refused.json()) as { code?: string; message?: string; details?: { type?: string; debug?: unknown }[] };
  expect(refused.status(), JSON.stringify(body)).toBe(400);
  expect(body.code).toBe("failed_precondition");
  expect(body.message).toBe(`${SELLER_NAME} has no return warehouse set — set it on Settings › Return Warehouse before creating an order`);
  const details = (body.details ?? []).filter((d) => d.type === "warehouse.selling.v1.SellingServiceError");
  expect(details, `one SellingServiceError detail — ${JSON.stringify(body)}`).toHaveLength(1);
  expect(details[0]!.debug, "its case is orderNoReturnWarehouse, naming the team").toEqual({
    orderNoReturnWarehouse: { teamId: state.seller, teamName: SELLER_NAME },
  });
  await expect(page.getByTestId("order-create-error")).toHaveText(
    `${SELLER_NAME} has no return warehouse — set one in Settings › Return Warehouse before creating an order.`,
  );
  await expect(page.getByTestId("order-create-error")).not.toContainText("has no return warehouse set");
  await expect(page).toHaveURL(/\/orders\/new$/);
  await expect(page.getByTestId("order-create-customer-name")).toHaveValue(`E2E Return ${SUFFIX}`);

  // The team sets one — any warehouse will do (a-team-may-pick-any-return-warehouse) — and the same form places it.
  await rpc(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: state.seller,
    warehouseId: state.warehouse,
  });

  await page.getByTestId("order-create-save").click();
  await expect(page).toHaveURL(/\/orders\/\d+$/);
  const order = /\/orders\/(\d+)$/.exec(page.url())![1]!;

  const detail = await rpc<{ order: { teamId: string; warehouseId: string } }>(page, "selling.v1.OrderService/OrderDetail", {
    teamId: state.seller,
    orderId: order,
  });
  expect(detail.order.teamId).toBe(state.seller);
  expect(detail.order.warehouseId).toBe(state.warehouse);
});

// regression (#531, each-service-declares-its-refusals-as-one-error-oneof): a warehouse that never set its fee is
// refused by WarehouseFeeCalculate — FailedPrecondition, the server's English as before, plus ONE WarehouseServiceError
// detail whose case is `feeNotSet` naming the warehouse — and the order form says the case's own sentence under the
// warehouse picker (serviceError.warehouse.feeNotSet, en and id), never the server's English. Picking a warehouse with a
// fee takes the line away.
test("regression: a warehouse with no fee — the order form says feeNotSet's sentence under the picker, en and id", async ({
  page,
}) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await useTeam(page, state.seller);
  const refusal = page.getByTestId("order-warehouse-fee-refused");
  const quoteOf = (warehouseId: string) =>
    page.waitForResponse(
      (res) =>
        res.url().endsWith("/warehouse.warehouse.v1.WarehouseFeeService/WarehouseFeeCalculate") &&
        String(res.request().postDataJSON()?.warehouseId) === warehouseId,
    );

  await page.goto("/orders/new");
  await expect(page.getByTestId("order-create-page")).toBeVisible();
  const [refused] = await Promise.all([quoteOf(state.noFeeWarehouse), pickTeam(page, page.getByTestId("order-warehouse"), state.noFeeCode)]);
  const body = (await refused.json()) as { code?: string; message?: string; details?: { type?: string; debug?: unknown }[] };
  expect(refused.status(), JSON.stringify(body)).toBe(400);
  expect(body.code).toBe("failed_precondition");
  expect(body.message).toBe(`${state.noFeeName} has not set its fee`);
  const details = (body.details ?? []).filter((d) => d.type === "warehouse.warehouse.v1.WarehouseServiceError");
  expect(details, `one WarehouseServiceError detail — ${JSON.stringify(body)}`).toHaveLength(1);
  expect(details[0]!.debug, "its case is feeNotSet, naming the warehouse").toEqual({
    feeNotSet: { warehouseId: state.noFeeWarehouse, warehouseName: state.noFeeName },
  });
  await expect(refusal).toHaveText(`${state.noFeeName} has not set its fee yet, so it takes no orders.`);
  await expect(refusal).not.toHaveText(`${state.noFeeName} has not set its fee`);

  // A warehouse with its fee set: the line goes.
  await pickTeam(page, page.getByTestId("order-warehouse"), state.whCode);
  await expect(refusal).toHaveCount(0);

  // In Indonesian, the same case in its own words.
  await page.evaluate(() => window.localStorage.setItem("warehouse.lang", "id"));
  try {
    await page.reload();
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await Promise.all([quoteOf(state.noFeeWarehouse), pickTeam(page, page.getByTestId("order-warehouse"), state.noFeeCode)]);
    await expect(refusal).toHaveText(`${state.noFeeName} belum mengatur biaya gudang, jadi belum bisa menerima pesanan.`);
  } finally {
    await page.evaluate(() => window.localStorage.setItem("warehouse.lang", "en"));
  }
});
