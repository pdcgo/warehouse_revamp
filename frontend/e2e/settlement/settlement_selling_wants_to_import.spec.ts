import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, login } from "../shared/restock_helpers";
import { PASSWORD, ROLES, entriesOfType, importThroughDialog, ledgerOf, orderOf, rp, sellingGround, settled, shopOf } from "../shared/settlement_import_helpers";
import type { Ground } from "../shared/settlement_import_helpers";
import { SHOPEE_INCOME, shopeeStatement, today, yesterday } from "../shared/settlement_statements";

// ── selling:owner wants to record the platform's payouts — the e2e check behind docs/acceptances/settlement/settlement_importer.md
//
// An acceptance has no test file of its own (docs/acceptances/guide.md#acceptances-are-markdown): its checks live in the
// regression spec of the feature its WHEN belongs to — import settlement. settlement_selling_wants_to_import_a_statement.spec.ts
// is a serial chain on root and one fixture file; this is its own file beside it. The rows' statuses are the owner's, set
// by hand on the owner's instruction — never by this file.
//
// What it checks: given 1 (e2e), as selling:owner only (decision e2e-tests-one-role — who may do what is proven by the Go
// tests). Its lower thens stay as steps of its test: given 2 (frontend) `deductions shown after the payout arrives`, given
// 3 (integration) `report recorded by shop and period` and `recorded in settlement analytic metric`.
// Shop 1 = the owner's E2E Imp rf own shop, alone in a selling team of its own (tag IR); its 2 orders carry the refs
// SI…OWNRF1 / SI…OWNRF2. Every order: 1 unit, the marketplace paid Rp 100.000 (its Estimate), a known cost (Rp 10.000 a
// unit, restocked). The statement is BUILT for the test (settlement_statements.ts) and imported through the Import File
// dialog on Penyelesaian › Impor.
//
// Removed — the selling:admin and selling:cs runs of given 1, and every role's test of the givens now proven cheaper:
//   4 (ref with no order)                 app_development/settlement_importer_acceptance_test.go › TestSettlementImporterAcceptance_4_ARefWithNoOrderPostsToTheShop
//   5 (same file twice)                   settlement_importer_v1/settlement_importer_acceptance_test.go › TestSettlementImporterAcceptance_5_TheSameFileTwicePostsNothingTwice
//   6, 7 (ref on an order of another shop) frontend pages/settlement-imports/index.stories.tsx › AFileWithAnotherShopsOrdersIsRefused;
//                                         settlement_importer_v1 › TestSettlementImporterAcceptance_7_AFileWithAnotherShopsOrderPostsNothing
//   8 (failed withdrawal and its return)  settlement_importer_v1 › TestSettlementImporterAcceptance_8_AFailedWithdrawalAndItsReturnAreSkipped
// Givens 9–12 are all lower and ✅, so no e2e spec runs them: 9 settlement_importer_v1 › …_9_TiktokRowsMatchByRelatedOrderID,
// 10 › …_10_TheImportFinishesWithNobodyWatching, 11 › …_11_ATiktokStatementIsRefusedOnAShopeeShop, 12 app_development ›
// …_12_AWithdrawalReachesTheShopAndTheFinanceMetric.
//
// How each then is read (each its own step, named exactly as its row, checked SOFTLY so one failing then does not hide
// the next):
// - `payout shown in each order's settlement as from import` — each order's own page, its Settlement ledger: ONE Payout
//   row, carrying the Import badge, the statement's amount.
// - `deductions shown after the payout arrives` — the order's Margin Breakdown: no "Deducted at payout" line before the
//   statement; after, the selling price less the payout (the-unitemised-take-is-a-deduction).
// - `report recorded by shop and period` — Penyelesaian › Report by shop, today's period: the shop's row carries the two
//   sales and the two payouts; a period the statement is not in (yesterday) has no row for it.
// - `recorded in settlement analytic metric` — Analytic › Settlement grouped by shop and narrowed to it (7 days): the
//   shop's Received cell reads the two payouts, its Gap the two sales less them.
test.describe("selling:owner wants to record the platform's payouts — import settlement", () => {
  test.describe.configure({ timeout: 150_000 });

  const OWNER = ROLES[0];
  const CASE = "Shop 1 Shopee statement · refs on 2 orders of Shop 1 , each sold Rp 100.000 · payouts Rp 85.000 and Rp 90.000";

  const PAYOUT_A = 85_000;
  const PAYOUT_B = 90_000;

  // The marketplace's Order ID ("No. Pesanan") — unique per order, and per run.
  const ref = (i: number) => `SI${SUFFIX}${OWNER.key.toUpperCase()}RF${i}`;

  const ground = {
    g: undefined as Ground | undefined,
    shop: "",
    orders: [] as string[],
  };

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    // Shop 1, granted to the owner (its first grant makes the owner the shop's primary CS — a shop with none cannot
    // import), and its two orders — a unit each.
    const g = await sellingGround(page, "IR", 4);
    ground.g = g;
    ground.shop = await shopOf(page, g, `E2E Imp rf ${OWNER.key} ${SUFFIX}`, `IA1${SUFFIX}`, "MARKETPLACE_SHOPEE", [g.users[OWNER.key]]);
    for (const i of [1, 2]) ground.orders.push(await orderOf(page, g, ground.shop, ref(i)));
    await page.close();
  });

  // The dialog, once its stream has ended on its closing summary.
  async function finished(dialog: Locator) {
    await expect(dialog.getByTestId("import-summary")).toBeVisible({ timeout: 45_000 });
  }

  // The order's ledger, read until `check` holds (an entry lands a beat after the stream says posted).
  async function onLedger(page: Page, orderId: string, check: (panel: Locator) => Promise<void>) {
    await expect
      .soft(async () => {
        await check(await ledgerOf(page, orderId));
      })
      .toPass({ timeout: 30_000 });
  }

  // The Margin Breakdown of the order's settlement, opened.
  async function breakdownOf(page: Page, orderId: string): Promise<Locator> {
    await ledgerOf(page, orderId);
    await page.getByTestId("margin-breakdown-open").click();
    const breakdown = page.getByTestId("margin-breakdown");
    await expect(breakdown).toBeVisible({ timeout: 3_000 });
    return breakdown;
  }

  test(`${OWNER.given} import settlement (${CASE})`, async ({ page }) => {
    const g = ground.g!;
    const shop = ground.shop;
    const orders = [
      { id: ground.orders[0]!, ref: ref(1), payout: PAYOUT_A },
      { id: ground.orders[1]!, ref: ref(2), payout: PAYOUT_B },
    ];
    await login(page, g.usernames[OWNER.key], PASSWORD);

    // GIVEN — the orders are placed and nothing has arrived: no payout, and nothing deducted yet.
    for (const o of orders) {
      await expect(async () => {
        const panel = await ledgerOf(page, o.id);
        await expect(entriesOfType(panel, "Payout")).toHaveCount(0);
      }).toPass({ timeout: 30_000 });
      const breakdown = await breakdownOf(page, o.id);
      await expect(breakdown.getByTestId("breakdown-deducted")).toHaveCount(0);
    }

    // WHEN — the day's statement, one income row per order.
    const dialog = await importThroughDialog(
      page,
      shop,
      shopeeStatement(orders.map((o) => ({ kind: SHOPEE_INCOME, description: `Penghasilan ${o.ref}`, ref: o.ref, amount: o.payout }))),
    );
    await finished(dialog);
    await expect.soft(dialog.getByTestId("tally-posted-value")).toHaveText("2");
    await dialog.getByTestId("import-close").click();

    await test.step("then: payout shown in each order's settlement as from import", async () => {
      for (const o of orders) {
        await onLedger(page, o.id, async (panel) => {
          const payout = entriesOfType(panel, "Payout");
          await expect(payout).toHaveCount(1, { timeout: 2_000 });
          await expect(payout.getByTestId("source-badge-importer")).toBeVisible();
          await expect(payout).toContainText(rp(o.payout).replace("Rp ", ""));
        });
      }
    });

    await test.step("then: deductions shown after the payout arrives", async () => {
      for (const o of orders) {
        await expect
          .soft(async () => {
            const breakdown = await breakdownOf(page, o.id);
            await expect(breakdown.getByTestId("breakdown-deducted")).toContainText(rp(100_000 - o.payout), { timeout: 2_000 });
          })
          .toPass({ timeout: 30_000 });
      }
    });

    await test.step("then: report recorded by shop and period", async () => {
      // Today's period: the shop's row carries its two sales (Rp 200.000) and the two payouts (Rp 175.000).
      await expect
        .soft(async () => {
          await page.goto(`/settlement/report?grain=day&range=${today()}..${today()}`);
          const row = page.getByTestId(`report-group-row-${shop}`);
          await expect(row).toContainText(rp(PAYOUT_A + PAYOUT_B), { timeout: 3_000 });
          await expect(row).toContainText(rp(200_000));
          await expect(page.getByTestId(`report-series-row-${today()}`)).toBeVisible();
        })
        .toPass({ timeout: 45_000 });
      // A period the statement is not in has no row for the shop.
      await page.goto(`/settlement/report?grain=day&range=${yesterday()}..${yesterday()}`);
      await expect(page.getByTestId("report-summary")).toBeVisible({ timeout: 5_000 });
      await expect.soft(page.getByTestId(`report-group-row-${shop}`)).toHaveCount(0);
      await settled(page);
    });

    await test.step("then: recorded in settlement analytic metric", async () => {
      // Analytic › Settlement by shop, narrowed to the shop: Received carries the two payouts (Rp 175.000), and the
      // Gap is the two sales less them (Rp 25.000) — the import's rows folded into the metric.
      await expect
        .soft(async () => {
          await page.goto(`/analytic?g=shop&m=metrics/settlement&r=7d&shop=${shop}`);
          await settled(page);
          await expect(page.getByTestId(`analytic-cell-${shop}-received`)).toHaveText(rp(PAYOUT_A + PAYOUT_B), { timeout: 3_000 });
          await expect(page.getByTestId(`analytic-cell-${shop}-gap`)).toHaveText(rp(200_000 - PAYOUT_A - PAYOUT_B));
        })
        .toPass({ timeout: 45_000 });
    });
  });
});
