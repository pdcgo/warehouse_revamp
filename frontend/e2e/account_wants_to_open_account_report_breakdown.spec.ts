import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import {
  DIGITS,
  SELLING,
  SUFFIX,
  WAREHOUSE,
  type Role,
  type Side,
  account,
  accountName,
  accountsOfShop,
  balance,
  day,
  expense,
  figure,
  openReport,
  pickAccount,
  posted,
  sideOf,
  sign,
  signed,
  team,
  transfer,
  withdrawal,
} from "./account_report_ground";
import { asRoot } from "./metric_ground";

// ── open report breakdown — the check behind docs/acceptances/financial_account/report.md § detail (given 25) ─────────
//
// An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given + when (named as
// the given, its case in parentheses VERBATIM), per role a test — selling:all = owner, admin, cs; warehouse:all = owner,
// admin, staff — and one test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text).
// A step that is no then is named `regression: …`. The report as it opens is account_wants_to_open_account_report.spec.ts;
// the family shares account_report_ground.ts.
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
// - a transfer between two of the team's own accounts nets to nothing for the team (given 1's *transfer nets to zero for
//   the team*): for the whole team it is no type that moved, so the bridge does not list it.
//
// GROUND (beforeAll, as root, through the API from the test runner — given 23's, the same case): per side a team of its
// own, the side's three roles in it; accounts opened 40 days ago, before the default window (the last 1 month). BCA opens
// with Rp 2.000.000, ShopeePay with Rp 500.000. In the window: a withdrawal of Rp 400.000 into BCA 12 days ago, an
// expense of Rp 650.000 from BCA 8 days ago, and Rp 900.000 from BCA to ShopeePay 3 days ago.
//   Selling: the team's shop Melati points at BCA (FinancialAccountShopSet) and its withdrawal is pushed as settlement
//   would. Warehouse (a warehouse links no shop): a withdrawal of Rp 2.000.000 from a shop id no shop has, 40 days ago,
//   lands an unknown account; it is filled in as bank BCA (FinancialAccountIdentify — same account, link kept), so the
//   in-window withdrawal from that shop lands in BCA too. The expense is typed by root (ExpenseCreate takes either team).
//   → BCA (provider and account): 2.000.000 · −1.150.000 · 850.000
//   → ShopeePay (provider and account): 500.000 · +900.000 · 1.400.000
//   → Total: 2.500.000 · −250.000 · 2.250.000
//   → the bridge: Opening balance Rp 2.500.000 · Money in: Withdrawal +Rp 400.000 · Money out: Expense −Rp 650.000 ·
//     Closing balance Rp 2.250.000 (the transfer nets to zero)
//
// THE WHEN, as the person does it: on the Account Report (/financial-accounts/report), on its defaults, the Breakdown tab.

// The report's days are Jakarta days; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

const G25 = {
  case: "active bank BCA · active wallet ShopeePay · in the last 1 month: withdrawal, expense and transfer",
  thenWhere: "then: balance by provider and account, each account under its provider, with a total row",
  thenWhat: "then: movements by type, from opening balance to closing balance",
};

const ROLES: readonly Role[] = [...SELLING, ...WAREHOUSE];
const SIDES: Side[] = ["S", "W"];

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

// A shop id no shop has — the warehouse's withdrawals come from it (given 1 takes 800000+, given 23 900000+; this one
// 600000+).
const ORPHAN = String(600_000 + Number(DIGITS.slice(-5)));

const ground = {} as Record<Side, { team: string; bca: string; pay: string }>;

/** Given 25's ground on one side — given 23's case, on a team of its own. */
async function seed(side: Side) {
  const teamId = await team("25", side);
  const tag = `25${side}`;
  let bca: string;
  let shop: string;
  if (side === "S") {
    bca = await account(teamId, tag, "bca", BCA_OPEN, day(40));
    shop = String(
      (
        await asRoot("selling.v1.ShopService/ShopCreate", {
          teamId,
          name: `E2E Melati ${tag} ${SUFFIX}`,
          shopCode: `GM25${DIGITS}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountShopSet", { teamId, shopId: shop, accountId: bca });
  } else {
    shop = ORPHAN;
    await withdrawal(teamId, shop, BCA_OPEN, day(40), `${tag}-before`);
    const landed = await accountsOfShop(teamId, shop);
    expect(landed, "given 25: the warehouse's unknown account").toHaveLength(1);
    bca = landed[0]!;
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountIdentify", {
      teamId,
      accountId: bca,
      fillIn: {
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        accountNumber: `E2E-GR-${tag}-bca-${SUFFIX}`,
        holderName: "E2E",
        name: accountName("bca", tag),
      },
    });
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", { teamId, accountId: bca, operational: true });
  }
  const pay = await account(teamId, tag, "shopeepay", PAY_OPEN, day(40));
  await withdrawal(teamId, shop, WITHDRAWAL, day(AGO.withdrawal), `${tag}-window`);
  await expense(teamId, bca, "EXPENSE_KIND_OPERATIONAL", "EXPENSE_TYPE_ELECTRICITY", EXPENSE, day(AGO.expense));
  await transfer(teamId, bca, pay, TRANSFER, day(AGO.transfer));

  return { team: teamId, bca, pay };
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  for (const side of SIDES) ground[side] = await seed(side);

  // The money a listener posts, waited for: every role then reads the settled figure.
  for (const side of SIDES) {
    const g = ground[side];
    await posted(`given 25 ${side} withdrawal`, () => figure(g.team, g.bca, "withdrawal", day(20)), WITHDRAWAL);
    await posted(`given 25 ${side} expense`, () => figure(g.team, g.bca, "expense", day(20)), -EXPENSE);
  }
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

/** The balance table's rows in the order it draws them — their test ids. */
const whereRows = (page: Page) =>
  page
    .getByTestId("breakdown-table-where")
    .locator("tbody > tr")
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

// ── 25 · the breakdown — where the money is, and what moved it ──────────────────────────────────────────────────────

test.describe(`selling:all · warehouse:all wants to see what the change is made of (${G25.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} open report breakdown`, async ({ page }) => {
      const g = ground[sideOf(r)];
      const tag = `25${sideOf(r)}`;
      await sign(page, "25", r, g.team);
      await openReport(page, "25", r);

      // The cards the breakdown answers for: the whole team's.
      await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(OPEN));
      await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(NET));
      await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(CLOSE));

      // WHEN — the Breakdown tab.
      await openBreakdown(page);

      await test.step(G25.thenWhere, async () => {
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
          .toEqual([accountName("bca", tag), bare(BCA_OPEN), bareSigned(BCA_NET), bare(BCA_CLOSE)]);
        expect
          .soft(await cells(accountPay))
          .toEqual([accountName("shopeepay", tag), bare(PAY_OPEN), bareSigned(PAY_NET), bare(PAY_CLOSE)]);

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
        const totalCells = await cells(total);
        expect.soft(totalCells).toEqual(["Total", bare(OPEN), bareSigned(NET), bare(CLOSE)]);
        const [bcaCells, payCells] = [await cells(accountBca), await cells(accountPay)];
        const sums = [1, 2, 3].map((i) => parseBare(bcaCells[i] ?? "") + parseBare(payCells[i] ?? ""));
        expect.soft(sums, "the total is the sum of the accounts").toEqual(totalCells.slice(1).map(parseBare));
      });

      await test.step(G25.thenWhat, async () => {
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
  }
});
