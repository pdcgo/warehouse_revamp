import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import {
  DIGITS,
  SELLING,
  SUFFIX,
  account,
  accountName,
  balance,
  day,
  expense,
  figure,
  openReport,
  pickAccount,
  posted,
  sign,
  signed,
  team,
  transfer,
  withdrawal,
} from "../shared/account_report_ground";
import { asRoot } from "../shared/metric_ground";

// ── open report breakdown — the check behind docs/acceptances/financial_account/report.md, given 31 ──────────────────
//
// Given 31 (e2e · selling:owner · open report breakdown), realigned to ONE sample role (docs/acceptances/guide.md,
// e2e-tests-one-role): one test.describe per given + when, its case in parentheses, one test.step("then: …") per then,
// stored verbatim (acceptance_mark.py matches the literal text); a step that is no then is named `regression: …`. The
// report as it opens is account_wants_to_open_account_report.spec.ts; the family shares account_report_ground.ts.
//
// The doc's case words → this spec's data (each made unique by SUFFIX): Account 1 = "BCA 25S …" (bank BCA) · Account 3 =
// "ShopeePay 25S …" (wallet ShopeePay) · Shop 1 = shop "E2E Melati 25S …", which withdraws into Account 1 · User 1 = the
// team's selling:owner `e2egr25so…` (the tag 25S is the data's own name, not the doc's id).
//
// Removed, ✅ by a cheaper test (unittest = backend/services/financial_account_service/financial_account_v1/
// report_acceptance_test.go): given 31 as selling:admin and selling:cs (who may read the breakdown: unittest
// TestReportAcceptance_32_MovementsByTypeFromOpeningToClosing, every selling role). Report 32's then "movements by type,
// from opening balance to closing balance" is the RPC's (MetricData, that same Go test) — its on-screen checks stay
// below as a `regression:` step.
//
// Business rules (frontend/src/pages/financial-account-report/components/Breakdown.tsx):
// - THE REPORT IS TWO VIEWS (`the-report-is-two-views-periode-and-rincian`): tabs over the filters — Periods, and
//   Breakdown (`account-report-view-breakdown`). The view is picked on screen; the address does not carry it.
// - THE BREAKDOWN ANSWERS TWO QUESTIONS (`rincian-answers-two-questions`, named by what they group —
//   `rincian-cards-are-named-by-what-they-group`):
//   · Balance by Provider and Account — one table: each provider's row its subtotal, its accounts indented under it, and
//     a Total that is the whole team; Opening balance · Net change · Closing balance, the figures without their "Rp"
//     (said once at the title's right, `the-rincian-says-rp-once`). Not drawn while one account is picked.
//   · Movements by Type — the bridge: Opening balance, Money in (its types), Money out (its types), Closing balance.
// - a transfer between two of the team's own accounts nets to nothing for the team (*transfer nets to zero for the
//   team*): for the whole team it is no type that moved, so the bridge does not list it.
//
// GROUND (beforeAll, as root, through the API from the test runner — the same case as the change detail's): a selling
// team of its own, its selling:owner in it; accounts opened 40 days ago, before the default window (the last 1 month).
// BCA opens with Rp 2.000.000, ShopeePay with Rp 500.000. In the window: a withdrawal of Rp 400.000 into BCA 12 days
// ago, an expense of Rp 650.000 from BCA 8 days ago, and Rp 900.000 from BCA to ShopeePay 3 days ago.
//   The team's shop Melati points at BCA (FinancialAccountShopSet) and its withdrawal is pushed as settlement would.
//   → BCA (provider and account): 2.000.000 · −1.150.000 · 850.000
//   → ShopeePay (provider and account): 500.000 · +900.000 · 1.400.000
//   → Total: 2.500.000 · −250.000 · 2.250.000
//   → the bridge: Opening balance Rp 2.500.000 · Money in: Withdrawal +Rp 400.000 · Money out: Expense −Rp 650.000 ·
//     Closing balance Rp 2.250.000 (the transfer nets to zero)
//
// THE WHEN, as the person does it: on the Account Report (/financial-accounts/report), on its defaults, the Breakdown tab.

// The report's days are Jakarta days; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

const G31 = {
  case: "Account 1 Rp 2.000.000, before the last 1 month · Account 3 Rp 500.000, before the last 1 month · in the last 1 month: withdrawal Rp 400.000 into Account 1 · in the last 1 month: expense Rp 650.000 from Account 1 · in the last 1 month: transfer Rp 900.000 from Account 1 to Account 3",
  thenWhere: "then: balance by provider and account, each account under its provider, with a total row",
};

const OWNER = SELLING[0]; // selling:owner — the given's one role
const TAG = "25S"; // the team's tag — its accounts' names carry it

const BCA_OPEN = 2_000_000;
const PAY_OPEN = 500_000;
const WITHDRAWAL = 400_000; // 12 days ago, into BCA
const EXPENSE = 650_000; // 8 days ago, from BCA
const TRANSFER = 900_000; // 3 days ago, BCA → ShopeePay
const AGO = { withdrawal: 12, expense: 8, transfer: 3 };

const OPEN = BCA_OPEN + PAY_OPEN; // 2.500.000
const NET = WITHDRAWAL - EXPENSE; // −250.000 — the transfer nets to zero
const CLOSE = OPEN + NET; // 2.250.000
const BCA_NET = WITHDRAWAL - TRANSFER - EXPENSE; // −1.150.000
const BCA_CLOSE = BCA_OPEN + BCA_NET; // 850.000
const PAY_NET = TRANSFER; // +900.000
const PAY_CLOSE = PAY_OPEN + PAY_NET; // 1.400.000

// FinancialAccountProvider and FinancialAccountChangeType enum numbers — the breakdown's row ids carry them
// (`breakdown-row-provider-<n>`, `breakdown-row-type-<n>`); an account's row is `breakdown-row-accountId-<id>`.
const PROVIDER = { bca: 2, shopeepay: 5 } as const;
const TYPE = { expense: 1, withdrawal: 4, transfer: 7 } as const;

let ground: { team: string; bca: string; pay: string };

/** Given 31's ground: the selling team with its owner, its BCA (Melati's account) and ShopeePay. */
async function seed() {
  const teamId = await team("25", "S", [OWNER]);
  const bca = await account(teamId, TAG, "bca", BCA_OPEN, day(40));
  const shop = String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId,
        name: `E2E Melati ${TAG} ${SUFFIX}`,
        shopCode: `GM25${DIGITS}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountShopSet", { teamId, shopId: shop, accountId: bca });
  const pay = await account(teamId, TAG, "shopeepay", PAY_OPEN, day(40));
  await withdrawal(teamId, shop, WITHDRAWAL, day(AGO.withdrawal), `${TAG}-window`);
  await expense(teamId, bca, "EXPENSE_KIND_OPERATIONAL", "EXPENSE_TYPE_ELECTRICITY", EXPENSE, day(AGO.expense));
  await transfer(teamId, bca, pay, TRANSFER, day(AGO.transfer));

  return { team: teamId, bca, pay };
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  ground = await seed();

  // The money a listener posts, waited for: the owner then reads the settled figure.
  const g = ground;
  await posted("given 31 withdrawal", () => figure(g.team, g.bca, "withdrawal", day(20)), WITHDRAWAL);
  await posted("given 31 expense", () => figure(g.team, g.bca, "expense", day(20)), -EXPENSE);
});

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** A figure as the balance table writes it — no "Rp": 2.000.000, −250.000. */
const bare = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("id-ID")}`;
/** A change as the balance table writes it — signed, no "Rp": +900.000, −1.150.000, 0. */
const bareSigned = (n: number) => (n === 0 ? "0" : `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("id-ID")}`);
/** A rupiah figure as a regex source, the space after "Rp" optional: Rp\s?2\.500\.000. */
const money = (text: string) => text.replace(/\./g, "\\.").replace(/\+/g, "\\+").replace("Rp ", "Rp\\s?");

/** The rupiah figures a text carries, in order, signed: "Opening balance Rp 2.500.000" → [2500000]. */
const figures = (text: string) =>
  [...norm(text).matchAll(/([−-]?)Rp\s?([\d.]+)/g)].map(([, sign, n]) => (sign ? -1 : 1) * Number(n!.replace(/\./g, "")));
/** A bare figure read back as a number: "−1.150.000" → −1150000, "+900.000" → 900000. */
const parseBare = (text: string) => (/^\s*[−-]/.test(text) ? -1 : 1) * Number(text.replace(/[^\d]/g, ""));

/** THE WHEN — the Breakdown tab, its two cards drawn and loaded. */
async function openBreakdown(page: Page) {
  await page.getByTestId("account-report-view-breakdown").click();
  await expect(page.getByTestId("account-report-breakdown")).toBeVisible();
  await expect(page.getByTestId("account-report-breakdown-where")).toBeVisible();
  await expect(page.getByTestId("account-report-breakdown-what")).toBeVisible();
  await expect(page.getByTestId("breakdown-close")).toBeVisible({ timeout: 15_000 });
}

/** A balance-table row's cells, as read: name · opening · net change · closing. */
const cells = async (row: Locator) => (await row.locator(":scope > td").allInnerTexts()).map(norm);

/** The balance table's rows in the order it draws them — their test ids: the body's rows, then the foot's total
 *  (#215 moved the total into Table.Footer, so it takes no band). */
const whereRows = (page: Page) =>
  page
    .getByTestId("breakdown-table-where")
    .locator("tbody > tr, tfoot > tr")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-testid") ?? ""));

/** The bridge's parts in the order it draws them: open, in, its types, out, its types, close. */
const bridgeParts = (page: Page) =>
  page
    .getByTestId("breakdown-bridge")
    .locator('[data-testid^="breakdown-"]')
    .evaluateAll((els) =>
      els
        .map((el) => el.getAttribute("data-testid") ?? "")
        .filter((id) => /^breakdown-(open|in|out|close|row-type-\d+)$/.test(id))
        .map((id) => id.replace("breakdown-", "")),
    );

/** A cell's padding at its start — an account's name is indented under its provider's. */
const indent = (row: Locator) =>
  row
    .locator(":scope > td")
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).paddingInlineStart || getComputedStyle(el).paddingLeft));

// ── 31 · the breakdown — where the money is, and what moved it ──────────────────────────────────────────────────────

test.describe(`selling:owner wants to see what the change is made of (${G31.case})`, () => {
  test(`selling:owner open report breakdown (${G31.case})`, async ({ page }) => {
    const g = ground;
    await sign(page, "25", OWNER, g.team);
    await openReport(page, "25", OWNER);

    // The cards the breakdown answers for: the whole team's.
    await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(OPEN));
    await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(NET));
    await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(CLOSE));

    // WHEN — the Breakdown tab.
    await openBreakdown(page);

    await test.step(G31.thenWhere, async () => {
      const where = page.getByTestId("account-report-breakdown-where");
      await expect.soft(where).toContainText("Balance by Provider and Account");
      await expect.soft(page.getByTestId("account-report-breakdown-where-unit")).toHaveText("Amounts in rupiah (Rp)");
      const table = page.getByTestId("breakdown-table-where");
      await expect(table).toBeVisible();
      expect
        .soft((await table.locator("thead th").allInnerTexts()).map(norm))
        .toEqual(["Provider · account", "Opening balance", "Net change", "Closing balance"]);

      const providerBca = page.getByTestId(`breakdown-row-provider-${PROVIDER.bca}`);
      const providerPay = page.getByTestId(`breakdown-row-provider-${PROVIDER.shopeepay}`);
      const accountBca = page.getByTestId(`breakdown-row-accountId-${g.bca}`);
      const accountPay = page.getByTestId(`breakdown-row-accountId-${g.pay}`);
      const total = page.getByTestId("breakdown-total-where");
      await expect(total).toBeVisible();

      // By provider: each provider's row, its balance at the start, its change and at the end.
      await expect.poll(() => cells(providerBca)).toEqual(["BCA", bare(BCA_OPEN), bareSigned(BCA_NET), bare(BCA_CLOSE)]);
      expect.soft(await cells(providerPay)).toEqual(["ShopeePay", bare(PAY_OPEN), bareSigned(PAY_NET), bare(PAY_CLOSE)]);
      // By account: each account's own row — its name, its figures.
      expect
        .soft(await cells(accountBca))
        .toEqual([accountName("bca", TAG), bare(BCA_OPEN), bareSigned(BCA_NET), bare(BCA_CLOSE)]);
      expect
        .soft(await cells(accountPay))
        .toEqual([accountName("shopeepay", TAG), bare(PAY_OPEN), bareSigned(PAY_NET), bare(PAY_CLOSE)]);

      // Each account UNDER its provider: the row right after the provider's, its name indented further.
      const order = await whereRows(page);
      const at = (id: string) => order.indexOf(id);
      expect.soft(order, "two providers, an account each, then the total").toHaveLength(5);
      expect.soft(at(`breakdown-row-accountId-${g.bca}`), "BCA's account under BCA").toBe(at(`breakdown-row-provider-${PROVIDER.bca}`) + 1);
      expect
        .soft(at(`breakdown-row-accountId-${g.pay}`), "ShopeePay's account under ShopeePay")
        .toBe(at(`breakdown-row-provider-${PROVIDER.shopeepay}`) + 1);
      expect.soft(await indent(accountBca), "an account's name indented past its provider's").toBeGreaterThan(await indent(providerBca));
      expect.soft(await indent(accountPay), "an account's name indented past its provider's").toBeGreaterThan(await indent(providerPay));

      // With a total row: last, the whole team — the cards' own figures, and the sum of the accounts above it.
      expect.soft(order.at(-1), "the total closes the table").toBe("breakdown-total-where");
      await expect.soft(table.locator("tfoot > tr"), "the total sits in the table's foot (#215)").toHaveAttribute(
        "data-testid",
        "breakdown-total-where",
      );
      const totalCells = await cells(total);
      expect.soft(totalCells).toEqual(["Total", bare(OPEN), bareSigned(NET), bare(CLOSE)]);
      const [bcaCells, payCells] = [await cells(accountBca), await cells(accountPay)];
      const sums = [1, 2, 3].map((i) => parseBare(bcaCells[i] ?? "") + parseBare(payCells[i] ?? ""));
      expect.soft(sums, "the total is the sum of the accounts").toEqual(totalCells.slice(1).map(parseBare));
    });

    await test.step("regression: movements by type, from opening balance to closing balance", async () => {
      const what = page.getByTestId("account-report-breakdown-what");
      await expect.soft(what).toContainText("Movements by Type");
      await expect.soft(what).toContainText("From the opening to the closing balance: money in, then money out");

      // From the opening balance, the money in (the withdrawal), the money out (the expense), to the closing balance.
      await expect.soft(page.getByTestId("breakdown-open")).toHaveText(new RegExp(`^Opening balance\\s*${money(balance(OPEN))}$`));
      await expect.soft(page.getByTestId("breakdown-in")).toContainText("Money in");
      await expect.soft(page.getByTestId("breakdown-in-total")).toHaveText(signed(WITHDRAWAL));
      await expect
        .soft(page.getByTestId(`breakdown-row-type-${TYPE.withdrawal}`))
        .toHaveText(new RegExp(`^Withdrawal\\s*${money(signed(WITHDRAWAL))}$`));
      await expect.soft(page.getByTestId(`breakdown-bar-${TYPE.withdrawal}`)).toHaveAttribute("data-direction", "in");
      await expect.soft(page.getByTestId("breakdown-out")).toContainText("Money out");
      await expect.soft(page.getByTestId("breakdown-out-total")).toHaveText(signed(-EXPENSE));
      await expect
        .soft(page.getByTestId(`breakdown-row-type-${TYPE.expense}`))
        .toHaveText(new RegExp(`^Expense\\s*${money(signed(-EXPENSE))}$`));
      await expect.soft(page.getByTestId(`breakdown-bar-${TYPE.expense}`)).toHaveAttribute("data-direction", "out");
      // The transfer moved nothing for the team (+ on ShopeePay, − on BCA): no type that moved, so no row.
      await expect.soft(page.getByTestId(`breakdown-row-type-${TYPE.transfer}`)).toHaveCount(0);
      await expect.soft(page.getByTestId("breakdown-close")).toHaveText(new RegExp(`^Closing balance\\s*${money(balance(CLOSE))}$`));

      // In that order — the opening balance first, the closing balance last.
      expect
        .soft(await bridgeParts(page))
        .toEqual(["open", "in", `row-type-${TYPE.withdrawal}`, "out", `row-type-${TYPE.expense}`, "close"]);
      // And it adds up: opening + money in + money out = closing — the cards' own two ends.
      const [open] = figures(await page.getByTestId("breakdown-open").innerText());
      const [moneyIn] = figures(await page.getByTestId("breakdown-in-total").innerText());
      const [moneyOut] = figures(await page.getByTestId("breakdown-out-total").innerText());
      const [close] = figures(await page.getByTestId("breakdown-close").innerText());
      expect.soft([open, moneyIn, moneyOut, close]).toEqual([OPEN, WITHDRAWAL, -EXPENSE, CLOSE]);
      expect.soft(open! + moneyIn! + moneyOut!, "opening + money in + money out = closing").toBe(close);
    });

    await test.step("regression: the provider that moved most comes first", async () => {
      // BCA moved 1.150.000 (out), ShopeePay 900.000 (in): by SIZE, BCA leads (useAccountReportGroups).
      expect
        .soft(await whereRows(page))
        .toEqual([
          `breakdown-row-provider-${PROVIDER.bca}`,
          `breakdown-row-accountId-${g.bca}`,
          `breakdown-row-provider-${PROVIDER.shopeepay}`,
          `breakdown-row-accountId-${g.pay}`,
          "breakdown-total-where",
        ]);
    });

    await test.step("regression: one account picked — the balance table steps aside, the movements are BCA's", async () => {
      await pickAccount(page, g.bca);
      await expect.soft(page.getByTestId("account-report-breakdown")).toBeVisible();
      await expect.soft(page.getByTestId("account-report-breakdown-where")).toContainText("One account is picked");
      await expect.soft(page.getByTestId("breakdown-table-where")).toHaveCount(0);
      await expect.soft(page.getByTestId("account-report-breakdown-where-unit")).toHaveCount(0);
      await expect.soft(page.getByTestId("breakdown-open")).toHaveText(new RegExp(`^Opening balance\\s*${money(balance(BCA_OPEN))}$`));
      await expect
        .soft(page.getByTestId(`breakdown-row-type-${TYPE.transfer}`))
        .toHaveText(new RegExp(`^Transfer\\s*${money(signed(-TRANSFER))}$`));
      await expect.soft(page.getByTestId("breakdown-out-total")).toHaveText(signed(-(TRANSFER + EXPENSE)));
      await expect.soft(page.getByTestId("breakdown-close")).toHaveText(new RegExp(`^Closing balance\\s*${money(balance(BCA_CLOSE))}$`));
      // Money out the largest first: the transfer (900.000), then the expense (650.000).
      expect
        .soft(await bridgeParts(page))
        .toEqual([
          "open",
          "in",
          `row-type-${TYPE.withdrawal}`,
          "out",
          `row-type-${TYPE.transfer}`,
          `row-type-${TYPE.expense}`,
          "close",
        ]);
    });
  });
});
