import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login, signInAs, today } from "../shared/metric_ground";
import { openShops, pickTeam } from "../shared/pickers";

// #169 — the order form's two date-and-time fields are JAKARTA TIME: a typed clock is that clock in WIB whatever the
// viewer's machine says, and both calendars' limits are Jakarta's today.
//
// Business rule: docs/technical/frontend/context_decision.md#a-table-date-is-short-and-every-time-is-wib (rule 2 — every
// date and time is Jakarta time). Built in #169: `dateTimeInputToUnix` / `unixToDateTimeInput` read and write Jakarta's
// wall clock; the ORDER DATE (never in the future — its `max`) and the DEADLINE (never in the past — its `min`) are both
// capped at `todayWibDateInput()`; a date-and-time picker's button reads back the typed clock. No acceptance then names
// this (none in docs/acceptances/) — these are regression checks.
//
// THE CHECK BITES AT ANY HOUR (account_selling_wants_to_open_money_dialogs_on_jakartas_day.spec.ts's trick): the browser runs in a zone whose
// day is NOT Jakarta's at the moment the file loads — before 17:00 WIB `Etc/GMT+12` (WIB − 19 h, still yesterday until
// 19:00 WIB), from 17:00 `Pacific/Kiritimati` (WIB + 7 h, already tomorrow). A form reading the browser's clock would send
// a typed 09:05 as 09:05 in THAT zone (19 h late, or 7 h early), and cap its calendars a day off. Every expected value is
// computed from Jakarta.
//
// GROUND (beforeAll, as root through the API): a selling team and its owner, a shop the owner is on, a warehouse holding
// one unit of the team's product (restocked at Rp 0), the warehouse's fee, the team's return warehouse.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-wib-clock-pass-1";
const USERNAME = `e2ewib${SUFFIX}`;
const SELLER_NAME = `E2E WIB Seller ${SUFFIX}`;
const SHOP_NAME = `E2E WIB Shop ${SUFFIX}`;
const WH_CODE = `WIBW${SUFFIX}`;

const WIB_HOUR = Number(
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "numeric", hourCycle: "h23" }).format(new Date()),
);
const BROWSER_ZONE = WIB_HOUR < 17 ? "Etc/GMT+12" : "Pacific/Kiritimati";
test.use({ timezoneId: BROWSER_ZONE });

const ground = { seller: "", productCode: "" };

/** `yyyy-mm-dd` moved by `n` calendar days. */
function shiftDay(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);

  return d.toISOString().slice(0, 10);
}

/** The unix second at which Jakarta's clocks read `day` `hh:mm` (WIB = UTC+7, no daylight saving). */
function wibUnix(day: string, hh: number, mm: number): number {
  const [y, m, d] = day.split("-").map(Number);

  return Date.UTC(y!, m! - 1, d!, hh, mm) / 1000 - 7 * 3600;
}

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(180_000);

  ground.seller = String(
    (
      await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
        name: SELLER_NAME,
        teamCode: `WIBS${SUFFIX}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  const warehouse = String(
    (
      await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
        name: `E2E WIB Warehouse ${SUFFIX}`,
        teamCode: WH_CODE,
        type: "TEAM_TYPE_WAREHOUSE",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  const owner = await asRoot<{ user: { id: string } }>("user.v1.UserService/CreateUser", {
    teamId: ground.seller,
    username: USERNAME,
    password: PASSWORD,
    name: `WIB Clock ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  const rack = await asRoot<{ rack: { id: string } }>("inventory.v1.RackService/RackCreate", {
    teamId: warehouse,
    code: "e2e-wib",
    name: "e2e-wib",
  });
  const category = await asRoot<{ category: { id: string } }>("category.v1.CategoryService/CategoryCreate", {
    name: `E2E WIB Clock ${SUFFIX}`,
  });
  const product = await asRoot<{ product: { id: string; productCode: string } }>("product.v1.ProductService/ProductCreate", {
    teamId: ground.seller,
    productCodePart: `WB${SUFFIX}`,
    name: "Kaos Jam",
    categoryId: category.category.id,
  });
  ground.productCode = product.product.productCode;

  // The restock is paid from an operational account (a-restock-names-its-paying-account), at Rp 0 — it stays at 0.
  const account = await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: ground.seller,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: `E2E WIB ${SUFFIX}`,
    holderName: "E2E",
    accountNumber: `E2E-WIB-${SUFFIX}`,
    openingBalance: 0,
    openingOn: today(),
  });
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
    teamId: ground.seller,
    accountId: account.account.id,
    operational: true,
  });
  const restock = await asRoot<{ request: { id: string; items: { id: string; count: string }[] } }>(
    "inventory.v1.RestockRequestService/RestockRequestCreate",
    {
      teamId: ground.seller,
      warehouseId: warehouse,
      financeAccountId: account.account.id,
      items: [{ productId: product.product.id, productCode: product.product.productCode, name: "Kaos Jam", count: 1, total: 0 }],
    },
  );
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: warehouse,
    requestId: restock.request.id,
    lines: restock.request.items.map((item) => ({
      itemId: item.id,
      receivedCount: item.count,
      placements: [{ placementId: rack.rack.id, quantity: item.count }],
    })),
  });
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: warehouse, feePercent: 1, minFee: 0 });
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.seller,
    warehouseId: warehouse,
  });

  const shop = await asRoot<{ shop: { id: string } }>("selling.v1.ShopService/ShopCreate", {
    teamId: ground.seller,
    name: SHOP_NAME,
    shopCode: `WIBH${SUFFIX}`,
    marketplace: "MARKETPLACE_SHOPEE",
  });
  await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.seller, shopId: shop.shop.id, userId: owner.user.id });
});

/** Signed in as the selling owner, on an empty order form. */
async function openForm(page: Page) {
  await signInAs(page, USERNAME, PASSWORD, ground.seller);
  await page.goto("/orders/new");
  await expect(page.getByTestId("order-create-page")).toBeVisible();

  const browserDay = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
  test.info().annotations.push({
    type: "days",
    description: `browser ${browserDay} (${BROWSER_ZONE}) · Jakarta ${today()}${browserDay === today() ? " — the same day: this run does not bite" : ""}`,
  });
}

/** A picker's calendar, opened — its day cells of the month in view. */
async function openCalendar(page: Page, pickerId: string): Promise<(attr: string) => Locator> {
  await page.getByTestId(pickerId).click();
  const content = page.getByTestId(`${pickerId}-content`);
  await expect(content).toBeVisible();

  return (attr: string) =>
    content.locator(`[data-part="table-cell-trigger"]${attr}:not([data-outside-range])`).filter({ visible: true });
}

/** Picks `day` on the picker's calendar, types `hh:mm` into its time row, and closes it. */
async function pickDayAndClock(page: Page, pickerId: string, day: string, clock: string) {
  const cells = await openCalendar(page, pickerId);
  await cells(`[data-value="${day}"]`).click();
  const time = page.getByTestId(`${pickerId}-time`);
  await expect(time).toBeEnabled();
  await time.fill(clock);
  await expect(time).toHaveValue(clock);
  await page.keyboard.press("Escape");
}

test.describe("the order form's dates are Jakarta time (#169)", () => {
  test("both calendars are capped at Jakarta's today — the order date's ceiling, the deadline's floor", async ({ page }) => {
    await openForm(page);
    const jakarta = today();

    await test.step("regression: the order date can be Jakarta's today and nothing after it", async () => {
      const cells = await openCalendar(page, "order-create-order-date");
      await expect(cells(`[data-value="${jakarta}"]`)).not.toHaveAttribute("data-disabled");
      const tomorrow = shiftDay(jakarta, 1);
      if (tomorrow.slice(0, 7) === jakarta.slice(0, 7)) {
        await expect(cells(`[data-value="${tomorrow}"]`)).toHaveAttribute("data-disabled");
      } else {
        // Tomorrow is next month's: the calendar's › stays disabled while the cap is today.
        await expect(page.getByTestId("order-create-order-date-content").locator('[data-part="next-trigger"]').filter({ visible: true })).toBeDisabled();
      }
      await expect(cells("[data-today]")).toHaveAttribute("data-value", jakarta);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("order-create-order-date-content")).toBeHidden();
    });

    await test.step("regression: the deadline can be Jakarta's today and nothing before it", async () => {
      const cells = await openCalendar(page, "order-create-deadline");
      await expect(cells(`[data-value="${jakarta}"]`)).not.toHaveAttribute("data-disabled");
      const yesterday = shiftDay(jakarta, -1);
      if (yesterday.slice(0, 7) === jakarta.slice(0, 7)) {
        await expect(cells(`[data-value="${yesterday}"]`)).toHaveAttribute("data-disabled");
      } else {
        // Yesterday is last month's: the calendar's ‹ stays disabled while the floor is today.
        await expect(page.getByTestId("order-create-deadline-content").locator('[data-part="prev-trigger"]').filter({ visible: true })).toBeDisabled();
      }
      await expect(cells("[data-today]")).toHaveAttribute("data-value", jakarta);
      await page.keyboard.press("Escape");
    });
  });

  test("a typed clock is that clock in WIB — on the button, in what is stored, on the order page", async ({ page }) => {
    await openForm(page);
    const jakarta = today();
    const ordered = wibUnix(jakarta, 9, 5);
    const shipBy = wibUnix(jakarta, 23, 50);

    await page.getByTestId("order-create-customer-name").fill(`E2E WIB ${SUFFIX}`);
    await openShops(page);
    await page.getByRole("option").filter({ hasText: SHOP_NAME }).click();
    await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);
    await page.getByTestId("order-create-add-line").click();
    await page.getByTestId("product-picker-search").fill(ground.productCode);
    const row = page
      .getByTestId("product-picker-list")
      .locator('[data-testid^="product-picker-option-"]')
      .filter({ hasText: ground.productCode });
    await expect(row).toHaveCount(1);
    await row.locator('[data-part="control"]').click();
    await page.getByTestId("product-picker-confirm").click();
    await page.getByTestId("order-line-qty-0").fill("1");
    await page.getByTestId("order-marketplace-total").fill("15000");
    await page.getByTestId("order-external-ref-id").fill(`WIB-${SUFFIX}`);
    await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
    await page.getByTestId("shipment-channel-option-jne").click();

    await test.step("regression: the order date's button reads back the typed 09:05", async () => {
      await pickDayAndClock(page, "order-create-order-date", jakarta, "09:05");
      await expect(page.getByTestId("order-create-order-date")).toContainText(/09:05\sAM/);
    });

    await test.step("regression: the deadline's button reads back the typed 23:50", async () => {
      await pickDayAndClock(page, "order-create-deadline", jakarta, "23:50");
      await expect(page.getByTestId("order-create-deadline")).toContainText(/11:50\sPM/);
    });

    await expect(page.getByTestId("order-create-save")).toBeEnabled();
    await page.getByTestId("order-create-save").click();
    await expect(page).toHaveURL(/\/orders\/\d+$/);
    const orderId = /\/orders\/(\d+)$/.exec(page.url())![1]!;

    await test.step("regression: the order is stored at 09:05 WIB and due by 23:50 WIB", async () => {
      const token = await login(USERNAME, PASSWORD);
      const detail = await call<{ order: { platformCreatedAtUnix: string; platformShipmentDeadlineUnix: string } }>(
        token,
        "selling.v1.OrderService/OrderDetail",
        { teamId: ground.seller, orderId },
      );
      expect(Number(detail.order.platformCreatedAtUnix)).toBe(ordered);
      expect(Number(detail.order.platformShipmentDeadlineUnix)).toBe(shipBy);
    });

    await test.step("regression: the order page shows the marketplace's order time as 09:05", async () => {
      await expect(page.getByTestId("order-detail-page")).toBeVisible();
      const fact = page.getByText("Ordered on the marketplace", { exact: true }).locator("xpath=../..");
      await expect(fact).toContainText(/09:05\sAM/);
    });
  });
});
