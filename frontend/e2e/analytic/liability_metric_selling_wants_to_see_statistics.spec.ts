import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login, rupiah, signInAs, slugOf, today } from "../shared/metric_ground";

// ── add analytic metric, Hutang & Piutang — the wire behind docs/acceptances/analytic/liability_metric.md ─────────────
//
// #506 (docs/business/analytic/rpc_provide_decision.md — analytic-gains-a-hutang-and-piutang-category,
// the-hutang-piutang-prototype-is-accepted): Analitik's category Hutang & Piutang after Finance, served by
// liability_service's LiabilityAnalyticService (MetricSearch / MetricData). Hutang = `metrics/liabilities/payable`
// (payable_opening · payable_closing · payable_change), grouped daily · weekly · monthly · yearly or by *Tim*
// (`counterparty` — the other team of each pair).
//
// GIVEN 1 — the doc's one `e2e` given — as the owner reworded it (A, 2026-12-22, #515; 🔄 under
// analytic-gains-a-hutang-and-piutang-category): *Selling 1 owes Warehouse 1 Rp 1.000.000, posted today · a warehouse
// fee Rp 200.000 posts today* → Hutang Awal Rp 0 · Hutang Akhir Rp 1.200.000 · Perubahan Hutang +Rp 1.200.000. No RPC
// back-dates a ledger leg (`liability_logs.created_at` is the insert time), so both postings land today; the day-edge
// rule itself (Awal = the position at yesterday's end) is proven with back-dated legs in Go:
// backend/services/liability_service/liability_v1/liability_metric_acceptance_test.go (givens 2, 4, 5, 13).
// One test.describe named as the given (its case VERBATIM, · is U+00B7), one test for the `e2e` row's one role
// (selling:owner), one test.step("then: …") per then — acceptance_mark.py marks the thens from it.
// Analytic writes a positive figure bare and a negative with − (on every metric — the accepted prototype,
// the-hutang-piutang-prototype-is-accepted), so the then's *+Rp 1.200.000* is read as the cell's positive Rp 1.200.000.
// Beside the thens, regression steps keep what #506 proved on the wire:
//   - the picker offers Hutang & Piutang right after Finance (given 12 is its story), and adding Hutang asks
//     LiabilityAnalyticService/MetricData for the seller's own team, daily;
//   - every drawn cell is MetricData's own answer (a day opens where the one before closed), the headline too;
//   - grouped by *Tim*, Warehouse 1 is the row (the other team of the pair), Hutang Akhir Rp 1.200.000.
// The fee moving today's Akhir by exactly +Rp 200.000 is waited for through MetricData in the seed (Akhir Rp 1.000.000
// after the debt, then Rp 1.200.000 after the fee).
//
// GROUND (beforeAll, as root, from the test runner): Selling 1 = "E2E Liability Metric S1 <SUFFIX>" with its owner;
// Warehouse 1 = "E2E Liability Metric W1 <SUFFIX>", a flat warehouse fee of Rp 200.000 an order (fee 0 %, floor = cap =
// 200.000). The Rp 1.000.000 debt is a restock Warehouse 1 accepts with a door charge of Rp 1.000.000 (Restock Accepted
// → liability, by the e2e's own Pub/Sub); the fee is an order Selling 1 places from Warehouse 1 (Order Placed →
// liability). Both post in beforeAll — the given's ground, before the when — each waited for through MetricData.

const DIGITS = Date.now().toString().slice(-6);
// This spec's own letter: usernames, names and account numbers carry it, so no other spec collides.
const SUFFIX = `${DIGITS}l`;
const PASSWORD = "e2e-liability-metric-pass-1";
const PAYABLE = "metrics/liabilities/payable";
const PRODUCT = `E2E Liability Metric Widget ${SUFFIX}`;

const DEBT = 1_000_000;
const FEE = 200_000;

const OWNER_USERNAME = `e2elmso${SUFFIX}`;

/** A Jakarta day `ago` days before today — the day a person picks. */
const day = (ago: number) =>
  new Date(Date.now() - ago * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
// A figure as Analytic writes it: a negative carries the typographic minus before Rp, a positive is bare.
const money = (n: number) => (n < 0 ? `−${rupiah(-n)}` : rupiah(n));
// proto3 JSON leaves a zero out — read it as 0.
const num = (v: unknown) => Number(v ?? 0);

type Payable = { payableOpening?: number; payableClosing?: number; payableChange?: number };

const ground = {
  seller: "",
  warehouse: "",
  warehouseName: `E2E Liability Metric W1 ${SUFFIX}`,
  shop: "",
  product: { id: "", productCode: "" },
  ownerToken: "",
};

/** The window the page asks for `r=7d`: the last 7 Jakarta days, oldest first. */
const WINDOW = () => Array.from({ length: 7 }, (_, i) => day(6 - i));

/** Hutang by day over the window, as the selling owner reads it — the answer the screen must draw. */
async function payableByDay(): Promise<Record<string, Payable>> {
  const days = WINDOW();
  const res = await call(ground.ownerToken, "liability.v1.LiabilityAnalyticService/MetricData", {
    teamId: ground.seller,
    groupBy: "GROUP_TYPE_DAILY",
    filters: [{ dateRangeFilter: { dateMin: days[0], dateMax: days[days.length - 1] } }],
    keys: { days: { days } },
    metricIds: [PAYABLE],
  });

  return (res.metricDatas?.[0]?.payableByDay?.items ?? {}) as Record<string, Payable>;
}

/** Today's Hutang Akhir, as the owner reads it — the wait on a posting. */
const closingToday = async () => num((await payableByDay())[today()]?.payableClosing);

async function seed() {
  const team = async (name: string, teamCode: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.seller = await team(`E2E Liability Metric S1 ${SUFFIX}`, `LMS${DIGITS}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(ground.warehouseName, `LMW${DIGITS}`, "TEAM_TYPE_WAREHOUSE");
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.seller,
    warehouseId: ground.warehouse,
  });
  // A flat Rp 200.000 an order: floor = cap (warehouse_fee.proto: "equal is a flat fee").
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", {
    teamId: ground.warehouse,
    feePercent: 0,
    minFee: FEE,
    maxFee: FEE,
  });
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.seller,
    username: OWNER_USERNAME,
    password: PASSWORD,
    name: `Liability Metric owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });
  ground.ownerToken = await login(OWNER_USERNAME, PASSWORD);

  // Before anything posts, the pair owes nothing — today's Akhir is Rp 0.
  expect(await closingToday()).toBe(0);

  // THE DEBT — Selling 1 owes Warehouse 1 Rp 1.000.000: a restock accepted with a door charge of that amount. Its two
  // units go on Warehouse 1's rack, the stock the order below takes.
  const rack = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `lm-${DIGITS}` })).rack.id);
  const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Liability Metric ${SUFFIX}` })).category.id;
  const product = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.seller,
      productCodePart: `LMK${DIGITS}`,
      name: PRODUCT,
      categoryId: category,
    })
  ).product;
  ground.product = { id: String(product.id), productCode: String(product.productCode) };
  const account = (
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: ground.seller,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E liability metric ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `E2E-LM-${SUFFIX}`,
      openingBalance: 10_000_000,
      openingOn: day(10),
    })
  ).account.id;
  const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.seller,
    warehouseId: ground.warehouse,
    financeAccountId: account,
    items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, count: 2, total: 20_000 }],
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    warehouseAdditionalCost: DEBT,
    warehouseAdditionalCostNote: "E2E liability metric — the debt",
    lines: [{ itemId: restock.request.items[0].id, receivedCount: 2, placements: [{ placementId: rack, quantity: 2 }] }],
  });
  await expect
    .poll(closingToday, { timeout: 60_000, message: "the Rp 1.000.000 door charge posted to Hutang" })
    .toBe(DEBT);

  // The shop the fee's order is placed in — root first (the shop's primary CS), so root may place it.
  ground.shop = String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId: ground.seller,
        name: `E2E Liability Metric Shop ${SUFFIX}`,
        shopCode: `LM${DIGITS}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.seller, shopId: ground.shop, userId: ROOT_USER_ID });

  await postTheFee();
}

/** THE FEE — a warehouse fee Rp 200.000 posts today: Selling 1 places one order from Warehouse 1. */
async function postTheFee() {
  const ref = `LM${DIGITS}F`;
  await asRoot("selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-liability-metric-fee-${SUFFIX}`,
    shipmentChannelId: "1",
    teamId: ground.seller,
    shopId: ground.shop,
    warehouseId: ground.warehouse,
    customerName: `E2E Liability Metric Buyer ${SUFFIX}`,
    platformTotal: 100_000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    orderExternalRefId: ref,
    receiptCode: `J${ref}`,
    items: [{ productId: ground.product.id, productCode: ground.product.productCode, name: PRODUCT, quantity: 1 }],
  });
  await expect
    .poll(closingToday, { timeout: 60_000, message: "the Rp 200.000 warehouse fee posted to Hutang" })
    .toBe(DEBT + FEE);
}

const cell = (page: Page, key: string, field: string) => page.getByTestId(`analytic-cell-${key}-${field}`);

/** Every drawn day of the window reads MetricData's own answer, field by field. */
async function drawsTheAnswer(page: Page) {
  const answer = await payableByDay();
  for (const d of WINDOW()) {
    const row = answer[d];
    for (const f of ["payable_opening", "payable_closing", "payable_change"] as const) {
      const key = ({ payable_opening: "payableOpening", payable_closing: "payableClosing", payable_change: "payableChange" } as const)[f];
      await expect.soft(cell(page, d, f), `${d} ${f}`).toHaveText(row ? money(num(row[key])) : "—");
    }
  }
  // A day opens where the one before closed (the positions are never summed).
  const days = WINDOW();
  for (let i = 1; i < days.length; i++) {
    expect.soft(num(answer[days[i]]?.payableOpening), `${days[i]} opens on ${days[i - 1]}'s close`).toBe(num(answer[days[i - 1]]?.payableClosing));
  }
}

test.describe.configure({ mode: "serial", timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  await seed();
});

// The given's role and case, VERBATIM (· is U+00B7), as acceptance_mark.case_of reads the doc's list.
const G1 = {
  role: "selling:owner",
  case: "group: daily · add type: hutang · Selling 1 owes Warehouse 1 Rp 1.000.000, posted today · a warehouse fee Rp 200.000 posts today",
};

// ── given 1 · add analytic metric ─────────────────────────────────────────────────────────────────────────────────────
test.describe(`${G1.role} wants to see statistics (${G1.case})`, () => {
  test(`${G1.role} add analytic metric`, async ({ page }) => {
    const d = today();
    const asked: Record<string, unknown>[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST" && req.url().includes(".LiabilityAnalyticService/MetricData")) {
        asked.push(JSON.parse(req.postData() ?? "{}") as Record<string, unknown>);
      }
    });

    await signInAs(page, OWNER_USERNAME, PASSWORD, ground.seller);
    // group: daily — Analitik over the last 7 days, a row a day.
    await page.goto("/analytic?g=daily&r=7d");
    await expect(page.getByTestId("current-user")).toHaveText(OWNER_USERNAME);

    await test.step("regression: the picker offers Hutang & Piutang right after Finance, with Hutang and Piutang in it", async () => {
      await page.getByTestId("analytic-add-metric").click();
      const menu = page.getByTestId("analytic-metric-menu");
      await expect(menu).toBeVisible();
      const categories = await menu
        .locator('[data-testid^="analytic-category-"]')
        .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid") ?? "").filter((id) => /^analytic-category-[a-z]+$/.test(id)));
      expect(categories.indexOf("analytic-category-liability"), `the categories: ${categories.join(", ")}`).toBe(
        categories.indexOf("analytic-category-finance") + 1,
      );
      await menu.getByTestId("analytic-category-liability").click();
      const metrics = menu.getByTestId("analytic-category-liability-metrics");
      await expect(metrics.getByTestId(`analytic-metric-${slugOf(PAYABLE)}`)).toBeVisible();
      await expect(metrics.getByTestId("analytic-metric-metrics-liabilities-receivable")).toBeVisible();

      // THE WHEN — add analytic metric, type: hutang: Hutang ticked, its chip on the bar, Done.
      await metrics.getByTestId(`analytic-metric-${slugOf(PAYABLE)}`).click();
      await expect(page.getByTestId(`analytic-chip-${slugOf(PAYABLE)}`)).toBeVisible();
      await menu.getByTestId("analytic-metric-done").click();
      await expect(menu).toBeHidden();
    });

    await test.step("regression: the page asks LiabilityAnalyticService/MetricData for the seller's own team, daily, Hutang", async () => {
      await expect
        .poll(() =>
          asked.some(
            (b) =>
              String(b.teamId) === ground.seller &&
              b.groupBy === "GROUP_TYPE_DAILY" &&
              Array.isArray(b.metricIds) &&
              (b.metricIds as string[]).includes(PAYABLE),
          ),
        )
        .toBe(true);
    });

    // Today's row is drawn before the thens read it.
    await expect(cell(page, d, "payable_closing")).toBeVisible();

    await test.step("then: Hutang Awal Rp 0", async () => {
      // Nothing was owed before today: the day opens on Rp 0.
      await expect(cell(page, d, "payable_opening")).toHaveText(money(0));
    });

    await test.step("then: Hutang Akhir Rp 1.200.000", async () => {
      // The Rp 1.000.000 debt and the Rp 200.000 warehouse fee, both posted today.
      await expect(cell(page, d, "payable_closing")).toHaveText(money(DEBT + FEE));
    });

    await test.step("then: Perubahan Hutang +Rp 1.200.000", async () => {
      // Akhir − Awal, a rise — Analytic writes a positive bare (a negative carries −).
      await expect(cell(page, d, "payable_change")).toHaveText(money(DEBT + FEE));
    });

    await test.step("regression: every drawn day is MetricData's own answer, and the headline opens on Rp 0 and closes on Rp 1.200.000", async () => {
      // The headline is the whole window: it opens on the position 7 days ago and closes on today's.
      await expect.soft(page.getByTestId("analytic-headline-payable_opening-value")).toHaveText(money(0));
      await expect.soft(page.getByTestId("analytic-headline-payable_closing-value")).toHaveText(money(DEBT + FEE));
      await expect.soft(page.getByTestId("analytic-headline-payable_change-value")).toHaveText(money(DEBT + FEE));
      await drawsTheAnswer(page);
    });

    await test.step("regression: grouped by Tim, the row is Warehouse 1 — the other team of the pair — Hutang Akhir Rp 1.200.000, and the rows line says what a row is", async () => {
      await page.getByTestId("analytic-group").click();
      await page.getByTestId("analytic-group-option-counterparty").click();
      await expect(page).toHaveURL(/[?&]g=counterparty(&|$)/);
      const row = page.getByTestId(`analytic-row-${ground.warehouse}`);
      await expect(row).toContainText(ground.warehouseName);
      await expect(cell(page, ground.warehouse, "payable_closing")).toHaveText(money(DEBT + FEE));
      await expect.soft(cell(page, ground.warehouse, "payable_opening")).toHaveText(money(0));
      await expect.soft(cell(page, ground.warehouse, "payable_change")).toHaveText(money(DEBT + FEE));
      // The pair is the only one the seller has: one row.
      await expect.soft(page.locator('[data-testid^="analytic-row-"]')).toHaveCount(1);
      await expect.soft(page.getByTestId("analytic-rows-line")).toContainText(
        "teams with a payable or receivable record with yours up to the end of this range",
      );
      await expect
        .poll(() => asked.some((b) => String(b.teamId) === ground.seller && b.groupBy === "GROUP_TYPE_COUNTERPARTY"))
        .toBe(true);
    });
  });
});
