import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { addMetric, asRoot, rupiah, signInAs, today } from "../shared/metric_ground";

// ── add analytic metric, the Settlement metric — the e2e check behind docs/acceptances/analytic/settlement_metric.md ──
//
// add analytic metric's check for the SETTLEMENT metric on Analytic › Settlement — sales, received, withdrawn, gap, take
// rate, position to date — read by a selling team only (proto/warehouse/settlement/v1/settlement_analytic.proto;
// docs/business/settlement/analytic_context.md). They are the figures the settlement report shows, so the two screens
// must agree. Run as ONE role — selling:owner (decision e2e-tests-one-role; who may read what is proven by the Go
// tests): doc given 1 (e2e), sale Rp 1.000.000 · payout Rp 900.000. An acceptance has no test file of its own
// (docs/acceptances/guide.md): one test.describe per given + when (named as the given, its case in parentheses
// VERBATIM) and one test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text).
//
// Removed: given 1's selling:admin and selling:cs tests, and every role's tests of
// - doc given 2 (group: shop · 2 shops → each shop's position shown; unittest ✅) →
//   backend/services/settlement_service/settlement_v1/settlement_metric_acceptance_test.go ›
//   TestSettlementMetricAcceptance_2_EachShopsPositionShown
// - doc given 3 (settlement per type · payout and ads fee on one order → payout and ads fee shown in their own columns;
//   frontend ✅) → frontend/src/pages/analytic/stories/SettlementMetric.stories.tsx › PayoutAndAdsFeeInTheirOwnColumns
//
// Business rules (settlement_analytic.proto, settlement-serves-its-headline-and-its-breakdown):
// - sales = what buyers paid (the order's Estimate, its marketplace total); received = Σ the ten settlement types (a
//   payout, a fee …); gap = sales − received; take rate = gap ÷ sales; position to date = what buyers paid less
//   everything the platform moved, at the period's END.
// - posted-on-buckets-the-report — a row counts on the day it was LEARNED (posted), so every row here is today's.
//
// GROUND (beforeAll, as root, through the API from the test runner): one warehouse W (fee 10%) and one selling team with
// its owner, its own product stocked into W and its own Shopee shop; ONE order placed by root, sold Rp 1.000.000 — its
// Estimate posted by the order's own event (polled) — then root posts a Payout of Rp 900.000 on it by hand: gap
// Rp 100.000, take rate 10%. Nothing is written after the seed.
// Seed words: `Selling 1` = the E2E "E2E Settlement Figures A …" team, `Shop 1` = the E2E "E2E Settlement Figures Shop
// A1 …" shop.
//
// THE WHEN, as the person does it: Analytic by day over the last 7 days, Add Metric › Settlement › Settlement, Done. The
// fold is asynchronous (settlement's own webhook), so the page is reloaded until the figures land. How each then is read:
// - `sales, received, gap and take rate shown on the day learned` — today's row: Selling price Rp 1.000.000, Received
//   Rp 900.000, Gap Rp 100.000, Take rate 10%; yesterday's row (a quiet day of the window) carries none of it.
// - `figures match the settlement report for the same dates` — the report, opened by the owner on the SAME window
//   (`?range=7d`, the Analytic page's `r=7d`, both resolved by jakartaWindowOf): its six summary tiles equal the
//   Analytic headline's six cards, and its Over time table holds the same seven days with the same six figures on each.

const DIGITS = Date.now().toString().slice(-6);
const SUFFIX = `${DIGITS}s`;
const PASSWORD = "e2e-settlement-figures-pass-1";
const UNIT_COST = 10_000;

const SALE = 1_000_000;
const PAYOUT = 900_000;

// The one role the test runs as.
const OWNER = { role: "ROLE_SELLING_OWNER", key: "own" } as const;

const G1 = {
  case: "group: daily · add type: settlement · sale Rp 1.000.000 · payout Rp 900.000",
  thenDay: "then: sales, received, gap and take rate shown on the day learned",
  thenReport: "then: figures match the settlement report for the same dates",
};

// The Settlement metric's six fields, in the order the report draws its tiles and its Over time columns.
const FIELDS = ["sales", "received", "withdrawn", "gap", "take_rate", "position_to_date"] as const;
const TILES = ["sales", "received", "withdrawn", "gap", "take-rate", "position"] as const;

const username = (team: string) => `e2esm${team.toLowerCase()}${OWNER.key}${SUFFIX}`;

type TeamGround = { tag: string; team: string; productId: string; productCode: string; shops: string[] };
const ground = { warehouse: "", a: undefined as TeamGround | undefined };

// The order's live sale on its settlement account; −1 while the account has not opened (a 404 until the order's event
// posts the Estimate) — expect.poll does not retry a callback that throws.
async function liveSale(teamId: string, orderId: string): Promise<number> {
  try {
    const res = await asRoot("settlement.v1.SettlementService/OrderSettlementDetail", { teamId, orderId });
    return Number(res.settlement?.initialTotal ?? 0);
  } catch {
    return -1;
  }
}

async function seed() {
  const team = async (name: string, teamCode: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);

  ground.warehouse = await team(`E2E Settlement Figures WH ${SUFFIX}`, `SMW${DIGITS}`, "TEAM_TYPE_WAREHOUSE");
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
  const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Settlement Figures ${SUFFIX}` })).category.id;

  // A selling team of its own: its owner, its product stocked into W, `shops` Shopee shops (root on each — the first
  // grant is the shop's primary CS).
  const sellingTeam = async (tag: string, shops: number): Promise<TeamGround> => {
    const g: TeamGround = {
      tag,
      team: await team(`E2E Settlement Figures ${tag} ${SUFFIX}`, `SM${tag}${DIGITS}`, "TEAM_TYPE_SELLING"),
      productId: "",
      productCode: "",
      shops: [],
    };
    await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId: g.team, warehouseId: ground.warehouse });
    await asRoot("user.v1.UserService/CreateUser", {
      teamId: g.team,
      username: username(tag),
      password: PASSWORD,
      name: `Settlement Figures ${tag} ${OWNER.key} ${SUFFIX}`,
      role: OWNER.role,
    });

    const product = (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId: g.team,
        productCodePart: `SMK${tag}${DIGITS}`,
        name: `Sabun Penyelesaian ${tag} ${SUFFIX}`,
        categoryId: category,
      })
    ).product;
    g.productId = String(product.id);
    g.productCode = product.productCode;
    const account = (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: g.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E settlement figures ${tag} ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-STM-${tag}-${SUFFIX}`,
        openingBalance: 0,
        openingOn: today(),
      })
    ).account.id;
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId: g.team,
      accountId: account,
      operational: true,
    });
    const rack = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `sm${tag.toLowerCase()}-${DIGITS}` })).rack.id);
    const count = shops + 1;
    const name = `Sabun Penyelesaian ${tag} ${SUFFIX}`;
    const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: g.team,
      warehouseId: ground.warehouse,
      financeAccountId: account,
      items: [{ productId: g.productId, productCode: g.productCode, name, count, total: count * UNIT_COST }],
    });
    await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.warehouse,
      requestId: restock.request.id,
      lines: [{ itemId: restock.request.items[0].id, receivedCount: count, placements: [{ placementId: rack, quantity: count }] }],
    });

    for (let n = 1; n <= shops; n++) {
      const shopName = `E2E Settlement Figures Shop ${tag}${n} ${SUFFIX}`;
      const shop = String(
        (
          await asRoot("selling.v1.ShopService/ShopCreate", {
            teamId: g.team,
            name: shopName,
            shopCode: `SM${tag}${n}${DIGITS}`,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
      await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: g.team, shopId: shop, userId: ROOT_USER_ID });
      g.shops.push(shop);
    }

    return g;
  };

  // One order of `total` on the shop (1 unit), placed by root; returns once its Estimate has opened the account.
  const order = async (g: TeamGround, shop: string, key: string, total: number) => {
    const ref = `SM${DIGITS}${key}`;
    const placed = await asRoot("selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-settlement-figures-${key}-${SUFFIX}`,
      shipmentChannelId: "1",
      teamId: g.team,
      shopId: shop,
      warehouseId: ground.warehouse,
      customerName: `E2E Settlement Buyer ${key} ${SUFFIX}`,
      platformTotal: total,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: ref,
      receiptCode: `J${ref}`,
      items: [{ productId: g.productId, productCode: g.productCode, name: `Sabun Penyelesaian ${g.tag} ${SUFFIX}`, quantity: 1 }],
    });
    const orderId = String(placed.order.id);
    await expect.poll(() => liveSale(g.team, orderId), { timeout: 30_000 }).toBe(total);

    return orderId;
  };
  // A row posted by hand by root on an order of the shop — a payout or a fee.
  const post = (g: TeamGround, shop: string, orderId: string, key: string, settlementType: string, change: number) =>
    asRoot("settlement.v1.SettlementWriteService/SettlementPost", {
      teamId: g.team,
      orderId,
      shopId: shop,
      uniqueId: `manual-sm-${SUFFIX}-${key}`,
      settlementType,
      sourceType: "SOURCE_TYPE_MANUAL",
      change,
      occurredOn: today(),
    });

  // Given 1 — one order sold Rp 1.000.000, Rp 900.000 paid out on it.
  const a = await sellingTeam("A", 1);
  const a1 = await order(a, a.shops[0]!, "a1", SALE);
  await post(a, a.shops[0]!, a1, "a1-fund", "SETTLEMENT_TYPE_FUND", PAYOUT);
  ground.a = a;
}

/** THE WHEN on the open Analytic page: the metric added, then the named cells re-read until the fold has landed. */
async function whenAdded(page: Page, metric: string, want: Record<string, string>) {
  await addMetric(page, "settlement", metric);
  await expect(async () => {
    await page.reload();
    for (const [cell, text] of Object.entries(want)) {
      await expect(page.getByTestId(`analytic-cell-${cell}`)).toHaveText(text, { timeout: 3_000 });
    }
  }).toPass({ timeout: 45_000 });
}

/** The keys of the Analytic table's rows, as drawn. */
async function rowKeys(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid^="analytic-row-"]')
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-testid")!.replace("analytic-row-", "")));
}

const yesterday = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
// The report writes a take rate "10% of the selling price" where Analytic writes "10%".
const rate = (text: string) => text.trim().replace(/ of the selling price$/, "");

test.describe.configure({ timeout: 90_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);
  await seed();
});

test.describe(`selling:owner wants to see statistics (${G1.case})`, () => {
  test("selling:owner add analytic metric", async ({ page }) => {
    const g = ground.a!;
    const day = today();
    const cell = (key: string, field: string) => page.getByTestId(`analytic-cell-${key}-${field}`);
    await signInAs(page, username(g.tag), PASSWORD, g.team);

    // WHEN — Analytic by day over the last 7 days (the team's whole), Settlement added.
    await page.goto("/analytic?g=daily&r=7d");
    await expect(page.getByTestId("current-user")).toHaveText(username(g.tag));
    await whenAdded(page, "metrics/settlement", { [`${day}-sales`]: rupiah(SALE), [`${day}-received`]: rupiah(PAYOUT) });

    await test.step(G1.thenDay, async () => {
      await expect.soft(cell(day, "sales")).toHaveText(rupiah(SALE));
      await expect.soft(cell(day, "received")).toHaveText(rupiah(PAYOUT));
      await expect.soft(cell(day, "gap")).toHaveText(rupiah(SALE - PAYOUT));
      await expect.soft(cell(day, "take_rate")).toHaveText("10%");
      // On the day learned and no other: the day before is a quiet row of the window.
      const before = yesterday(day);
      await expect.soft(cell(before, "sales")).toHaveText(rupiah(0));
      await expect.soft(cell(before, "received")).toHaveText(rupiah(0));
      await expect.soft(cell(before, "gap")).toHaveText(rupiah(0));
      await expect.soft(cell(before, "take_rate")).toHaveText("—");
    });

    await test.step(G1.thenReport, async () => {
      // Analytic, as drawn: the six headline cards and every day row's six cells.
      const headline: string[] = [];
      for (const f of FIELDS) headline.push(rate(await page.getByTestId(`analytic-headline-${f}-value`).innerText()));
      const days = (await rowKeys(page)).sort();
      expect.soft(days).toHaveLength(7);
      const analytic: Record<string, string[]> = {};
      for (const d of days) {
        analytic[d] = [];
        for (const f of FIELDS) analytic[d].push(rate(await cell(d, f).innerText()));
      }

      // The settlement report on the same window, read by the owner itself (its menu has it).
      await page.goto("/settlement/report?range=7d");
      await expect(page.getByTestId("settlement-report-page")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("report-sales-value")).toHaveText(rupiah(SALE), { timeout: 10_000 });
      const tiles: string[] = [];
      for (const tile of TILES) tiles.push(rate(await page.getByTestId(`report-${tile}-value`).innerText()));
      const rows = page.getByTestId("report-series-table").locator("tbody tr");
      await expect(rows).toHaveCount(7);
      const report: Record<string, string[]> = {};
      for (const row of await rows.all()) {
        const texts = (await row.locator("td").allInnerTexts()).map(rate);
        report[texts[0]!] = texts.slice(1);
      }

      expect.soft(tiles).toEqual(headline);
      expect.soft(Object.keys(report).sort()).toEqual(days);
      for (const d of days) expect.soft(report[d], `the ${d} row`).toEqual(analytic[d]);
      // And the figures themselves — so two screens agreeing on nothing cannot pass.
      expect.soft(report[day]).toEqual([rupiah(SALE), rupiah(PAYOUT), rupiah(0), rupiah(SALE - PAYOUT), "10%", rupiah(SALE - PAYOUT)]);
    });
  });
});
