import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { addMetric, asRoot, call, login, rupiah, signInAs, slugOf, today } from "../shared/metric_ground";
import { SUFFIX } from "../shared/restock_helpers";

// ── the Ads expense metric shows the ads that name no shop — backlog #178 (key 0 is a group's own row) ──
//
// Regression coverage of what #178 built; no acceptance row names the no-shop row (docs/acceptances/analytic/
// expense_metric.md given 2, *ads for 2 shops*, is expense_metric_wants_to_see_the_kinds_and_fee.spec.ts — its seeding and its
// Analytic reading are copied here), so every step is `regression: …`.
//
// Business rules:
// - docs/business/analytic/rpc_provide_decision.md#the-headline-is-the-sum-of-its-rows (🔄 2026-11-30, owner "A") —
//   key 0 is a group's own row for "none": a fact with no group (an ads expense naming no shop, every *Konten ·
//   endorse*) is a row of its own, in the rows AND in the headline; the screen labels a shop row keyed 0 *Tanpa toko* /
//   *No shop* (`expenses.noShop`); a filter on a real shop leaves them out; by Seller / Created by 0 is never a row.
// - docs/business/financial_account/context_decision.md#an-expense-names-a-shop-only-for-ads (🔄 2026-11-30, #173) —
//   Iklan Marketplace's shop is optional (shop 0 accepted); every other type, Konten · endorse among them, names none.
//
// GROUND (beforeAll, from the test runner): a selling team of its own (root makes it), its owner, one operational
// account and two shops. Today, recorded by the OWNER with the owner's own token:
//   Shop 1  Iklan Marketplace Rp 200.000
//   —       Iklan Marketplace Rp 300.000 naming NO shop (accepted since #173)
//   —       Konten · endorse Rp 100.000 (it never names a shop)
//   Shop 2  Iklan Marketplace Rp 50.000 (the copied two-shop pattern)
// So the Ads expense by shop reads: No shop Rp 400.000 · Shop 1 Rp 200.000 · Shop 2 Rp 50.000 — headline Rp 650.000.
// Nothing is written after the seed: every test only reads.
//
// THE WHEN, as the owner does it: Analytic over the last 7 days, grouped by shop (or filtered / regrouped by address),
// Add Metric › Expense › Ads expense, Done.

const PASSWORD = "e2e-kzero-no-shop-pass-1";
const ADS = "metrics/ads";
const OWNER = `e2ekzown${SUFFIX}`;

const SHOP1_ADS = 200_000;
const NO_SHOP_ADS = 300_000;
const ENDORSE = 100_000;
const SHOP2_ADS = 50_000;
const NO_SHOP_ROW = NO_SHOP_ADS + ENDORSE; // Rp 400.000
const ALL_ADS = SHOP1_ADS + NO_SHOP_ROW + SHOP2_ADS; // Rp 650.000

const day = (ago: number) =>
  new Date(Date.now() - ago * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
// A figure as Analytic writes it back to a number: "Rp 400.000" → 400000 (a negative carries U+2212).
const figure = (text: string) => (text.includes("−") ? -1 : 1) * Number(text.replace(/[^\d]/g, "") || "NaN");

const ground = { team: "", owner: "", account: "", shop1: "", shop2: "", token: "" };

async function shop(code: string): Promise<string> {
  const id = String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId: ground.team,
        name: `E2E No Shop Ads Shop ${code} ${SUFFIX}`,
        shopCode: `KZ${code}${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  // Root first (the first grant is the shop's primary CS) — as the copied spec does.
  await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: id, userId: ROOT_USER_ID });

  return id;
}

/** An ads expense recorded today by the OWNER, with the owner's own token; `shopId` left out = no shop (shop 0). */
async function ad(type: string, amount: number, shopId?: string) {
  const made = await call(ground.token, "expense.v1.ExpenseService/ExpenseCreate", {
    teamId: ground.team,
    kind: "EXPENSE_KIND_ADS",
    type,
    amount,
    occurredAt: today(),
    ...(shopId ? { shopId } : {}),
    note: `E2E no shop ads ${SUFFIX}`,
    financeAccountId: ground.account,
  });
  // The expense keeps exactly the shop it was given — none reads as shop 0 (proto3 JSON drops it).
  expect(String(made.expense.shopId ?? "0"), `${type} ${amount}: its shop`).toBe(shopId ?? "0");
}

async function seed() {
  ground.team = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E No Shop Ads ${SUFFIX}`,
        teamCode: `KZ${SUFFIX}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  ground.owner = String(
    (
      await asRoot("user.v1.UserService/CreateUser", {
        teamId: ground.team,
        username: OWNER,
        password: PASSWORD,
        name: `No Shop Ads Owner ${SUFFIX}`,
        role: "ROLE_SELLING_OWNER",
      })
    ).user.id,
  );
  ground.account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E KZ ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-KZ-${SUFFIX}`,
        openingBalance: 50_000_000,
        openingOn: day(6),
      })
    ).account.id,
  );
  ground.shop1 = await shop("1");
  ground.shop2 = await shop("2");

  ground.token = await login(OWNER, PASSWORD);
  await ad("EXPENSE_TYPE_ADS_MARKETPLACE", SHOP1_ADS, ground.shop1);
  await ad("EXPENSE_TYPE_ADS_MARKETPLACE", NO_SHOP_ADS);
  await ad("EXPENSE_TYPE_CONTENT_ENDORSE", ENDORSE);
  await ad("EXPENSE_TYPE_ADS_MARKETPLACE", SHOP2_ADS, ground.shop2);
}

/** On the team's Analytic at `query` (group, range, filter), then Add Metric › Expense › Ads expense — signed in first. */
async function when(page: Page, query: string, signedIn = false) {
  if (!signedIn) await signInAs(page, OWNER, PASSWORD, ground.team);
  await page.goto(`/analytic?${query}`);
  await expect(page.getByTestId("current-user")).toHaveText(OWNER);
  await addMetric(page, "expense", ADS);
  // Under its metric's name the one figure reads only "Amount" (the-analytic-table-heads-each-metric-over-its-fields, #417).
  await expect(page.getByTestId(`analytic-head-metric-${slugOf(ADS)}`)).toHaveText("Ads expense");
  await expect(page.getByTestId("analytic-sort-amount")).toHaveText("Amount");
}

/** Every row's Ads spend on the table, by its key. */
async function rowFigures(page: Page): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const row of await page.getByTestId(/^analytic-row-/).all()) {
    const key = String(await row.getAttribute("data-testid")).replace("analytic-row-", "");
    out[key] = figure(await page.getByTestId(`analytic-cell-${key}-amount`).innerText());
  }

  return out;
}

const sum = (figures: Record<string, number>) => Object.values(figures).reduce((a, b) => a + b, 0);

// The runner's browser is UTC on the e2e PC: read "the last 7 days" on the business's own day.
test.use({ timezoneId: "Asia/Jakarta" });
test.describe.configure({ timeout: 90_000 });

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await seed();
});

test.describe("selling owner wants to see the ads that name no shop (Ads expense by shop)", () => {
  test("selling:owner the no-shop ads are their own No shop row, counted in the headline", async ({ page }) => {
    await when(page, "g=shop&r=7d");
    // The team's two shops drawn first: the table is up before the no-shop row is looked for.
    await expect(page.getByTestId(`analytic-cell-${ground.shop1}-amount`)).toHaveText(rupiah(SHOP1_ADS));

    await test.step("regression: the ads naming no shop are one row keyed 0, No shop, carrying the no-shop Iklan and the Konten", async () => {
      await expect.soft(page.getByTestId("analytic-row-0")).toContainText("No shop");
      await expect.soft(page.getByTestId("analytic-cell-0-amount")).toHaveText(rupiah(NO_SHOP_ROW));
    });

    await test.step("regression: each shop keeps its own ads, never the no-shop ones", async () => {
      await expect.soft(page.getByTestId(`analytic-row-${ground.shop1}`)).toContainText(`E2E No Shop Ads Shop 1 ${SUFFIX}`);
      await expect.soft(page.getByTestId(`analytic-cell-${ground.shop1}-amount`)).toHaveText(rupiah(SHOP1_ADS));
      await expect.soft(page.getByTestId(`analytic-row-${ground.shop2}`)).toContainText(`E2E No Shop Ads Shop 2 ${SUFFIX}`);
      await expect.soft(page.getByTestId(`analytic-cell-${ground.shop2}-amount`)).toHaveText(rupiah(SHOP2_ADS));
      await expect.soft(page.getByTestId(/^analytic-row-/)).toHaveCount(3);
    });

    await test.step("regression: the headline is the sum of the rows, the no-shop row included", async () => {
      const headline = page.getByTestId("analytic-headline-amount-value");
      await expect.soft(headline).toHaveText(rupiah(ALL_ADS));
      const rows = await rowFigures(page);
      expect.soft(sum(rows), `the rows' sum ${JSON.stringify(rows)}`).toBe(figure(await headline.innerText()));
    });
  });

  test("selling:owner a filter on Shop 1 leaves the no-shop row out", async ({ page }) => {
    await when(page, `g=shop&r=7d&shop=${ground.shop1}`);
    await expect(page.getByTestId(`analytic-cell-${ground.shop1}-amount`)).toHaveText(rupiah(SHOP1_ADS));

    await test.step("regression: filtered on Shop 1, Shop 1's row alone — no row 0, no Shop 2", async () => {
      await expect.soft(page.getByTestId("analytic-row-0")).toHaveCount(0);
      await expect.soft(page.getByTestId(`analytic-row-${ground.shop2}`)).toHaveCount(0);
      await expect.soft(page.getByTestId(/^analytic-row-/)).toHaveCount(1);
    });

    await test.step("regression: the headline is Shop 1's figure only", async () => {
      await expect.soft(page.getByTestId("analytic-headline-amount-value")).toHaveText(rupiah(SHOP1_ADS));
    });
  });

  test("selling:owner by seller and by created by, 0 is never a row", async ({ page }) => {
    await signInAs(page, OWNER, PASSWORD, ground.team);
    for (const [group, key, label] of [
      ["team", () => ground.team, "seller"],
      ["user", () => ground.owner, "created by"],
    ] as const) {
      await test.step(`regression: by ${label}, every ad in one row of its own, no row 0, the headline its sum`, async () => {
        await when(page, `g=${group}&r=7d`, true);
        await expect.soft(page.getByTestId(`analytic-cell-${key()}-amount`)).toHaveText(rupiah(ALL_ADS));
        await expect.soft(page.getByTestId("analytic-row-0")).toHaveCount(0);
        await expect.soft(page.getByTestId(/^analytic-row-/)).toHaveCount(1);
        await expect.soft(page.getByTestId("analytic-headline-amount-value")).toHaveText(rupiah(ALL_ADS));
      });
    }
  });
});
