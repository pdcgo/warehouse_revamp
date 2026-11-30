import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  COLUMN,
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
  cell,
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

// ── open change detail — the check behind docs/acceptances/financial_account/report.md § detail (given 23) ───────────
//
// An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given + when (named as
// the given, its case in parentheses VERBATIM), per role a test — selling:all = owner, admin, cs; warehouse:all = owner,
// admin, staff — and one test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text).
// A step that is no then is named `regression: …`. The report as it opens is account_wants_to_open_account_report.spec.ts;
// the family shares account_report_ground.ts.
//
// Business rules:
// - WHAT THE NET CHANGE IS MADE OF (ChangeDetailDialog.tsx, the owner's *"perubahan bersih, kasih modal detail"*): opened
//   from "Details ›" on the Net change card (`account-report-change-detail` — a card is not a control), it lists every
//   change type that moved — what came in first, then what went out, each the largest first — then the net change, and
//   ends with the arithmetic it closes: opening balance → closing balance.
// - a transfer between two of the team's own accounts nets to nothing for the team (given 1's *transfer nets to zero for
//   the team*): for the whole team it is no type that moved, so the breakdown does not list it.
//
// GROUND (beforeAll, as root, through the API from the test runner — given 1's, account_wants_to_open_account_report):
// per side a team of its own, the side's three roles in it; accounts opened 40 days ago, before the default window (the
// last 1 month). BCA opens with Rp 2.000.000, ShopeePay with Rp 500.000. In the window: a withdrawal of Rp 400.000 into
// BCA 12 days ago, an expense of Rp 650.000 from BCA 8 days ago (larger than the withdrawal, so "money in first" is not
// "the largest first" overall), and Rp 900.000 from BCA to ShopeePay 3 days ago.
//   Selling: the team's shop Melati points at BCA (FinancialAccountShopSet) and its withdrawal is pushed as settlement
//   would. Warehouse (a warehouse links no shop): a withdrawal of Rp 2.000.000 from a shop id no shop has, 40 days ago,
//   lands an unknown account; it is filled in as bank BCA (FinancialAccountIdentify — same account, link kept), so the
//   in-window withdrawal from that shop lands in BCA too. The expense is typed by root (ExpenseCreate takes either team).
//   → the team: opening Rp 2.500.000 · Withdrawal +Rp 400.000 · Expense −Rp 650.000 · net change −Rp 250.000 · closing
//     Rp 2.250.000 (the transfer nets to zero)
//   → BCA alone (the regression step): Withdrawal +Rp 400.000 · Transfer −Rp 900.000 · Expense −Rp 650.000 · net change
//     −Rp 1.150.000 · opening Rp 2.000.000 → closing Rp 850.000 — two money-out types, so "the largest first" is seen.
//
// THE WHEN, as the person does it: on the Account Report (/financial-accounts/report), on its defaults, "Details ›" on
// the Net change card.

// The report's days are Jakarta days; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

const G23 = {
  case: "active bank BCA · active wallet ShopeePay · in the last 1 month: withdrawal, expense and transfer",
  thenTypes: "then: each type that moved, money in first then money out, the largest first",
  thenBridge: "then: ends with opening balance + net change = closing balance",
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

// The change types' enum numbers (FinancialAccountChangeType) — the breakdown's rows are `change-detail-<number>`.
const TYPE = { expense: 1, withdrawal: 4, transfer: 7 } as const;

// A shop id no shop has — the warehouse's withdrawals come from it (given 1 takes 800000+; this one 900000+).
const ORPHAN = String(900_000 + Number(DIGITS.slice(-5)));

const ground = {} as Record<Side, { team: string; bca: string; pay: string }>;

/** Given 23's ground on one side. */
async function seed(side: Side) {
  const teamId = await team("23", side);
  const tag = `23${side}`;
  let bca: string;
  let shop: string;
  if (side === "S") {
    bca = await account(teamId, tag, "bca", BCA_OPEN, day(40));
    shop = String(
      (
        await asRoot("selling.v1.ShopService/ShopCreate", {
          teamId,
          name: `E2E Melati ${tag} ${SUFFIX}`,
          shopCode: `GM23${DIGITS}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountShopSet", { teamId, shopId: shop, accountId: bca });
  } else {
    shop = ORPHAN;
    await withdrawal(teamId, shop, BCA_OPEN, day(40), `${tag}-before`);
    const landed = await accountsOfShop(teamId, shop);
    expect(landed, "given 23: the warehouse's unknown account").toHaveLength(1);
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
    await posted(`given 23 ${side} withdrawal`, () => figure(g.team, g.bca, "withdrawal", day(20)), WITHDRAWAL);
    await posted(`given 23 ${side} expense`, () => figure(g.team, g.bca, "expense", day(20)), -EXPENSE);
  }
});

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** THE WHEN — "Details ›" on the Net change card; the breakdown open. */
async function openChangeDetail(page: Page) {
  await page.getByTestId("account-report-change-detail").click();
  const dialog = page.getByTestId("change-detail");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Net Change Breakdown");

  return dialog;
}

/** The breakdown's parts in the order it draws them — a type row's id, then `total`, then `bridge`. */
async function parts(page: Page): Promise<string[]> {
  return page
    .getByTestId("change-detail")
    .locator('[data-testid^="change-detail-"]')
    .evaluateAll((els) => els.map((el) => (el.getAttribute("data-testid") ?? "").replace("change-detail-", "")));
}

/** A type row's text: its badge, then its signed amount. */
const typeRow = (page: Page, type: number) => page.getByTestId(`change-detail-${type}`);

/** The rupiah figures a text carries, in order, signed: "Opening balance Rp 2.500.000 → …" → [2500000, …]. */
const figures = (text: string) =>
  [...norm(text).matchAll(/([−-]?)Rp\s?([\d.]+)/g)].map(([, sign, n]) => (sign ? -1 : 1) * Number(n!.replace(/\./g, "")));

// ── 23 · what the team's net change is made of ───────────────────────────────────────────────────────────────────────

test.describe(`selling:all · warehouse:all wants to see what the change is made of (${G23.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} open change detail`, async ({ page }) => {
      const g = ground[sideOf(r)];
      await sign(page, "23", r, g.team);
      await openReport(page, "23", r);

      // The cards the breakdown answers for: the whole team's.
      await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(OPEN));
      await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(NET));
      await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(CLOSE));

      // WHEN — Details › on the Net change card.
      const dialog = await openChangeDetail(page);
      await expect.soft(dialog).toContainText("The whole team");

      await test.step(G23.thenTypes, async () => {
        // The types that moved, in order: what came in (the withdrawal) first, then what went out (the expense) — though
        // the expense is the larger, money in comes first.
        await expect.soft(typeRow(page, TYPE.withdrawal)).toHaveText(/Withdrawal\s*\+Rp\s?400\.000$/);
        await expect.soft(typeRow(page, TYPE.expense)).toHaveText(/Expense\s*−Rp\s?650\.000$/);
        expect.soft(await parts(page)).toEqual([String(TYPE.withdrawal), String(TYPE.expense), "total", "bridge"]);
        // The transfer moved nothing for the team (+ on ShopeePay, − on BCA): not a type that moved, so no row — and the
        // periods table agrees, its Transfer cell on that day reads "—".
        await expect.soft(typeRow(page, TYPE.transfer)).toHaveCount(0);
      });

      await test.step(G23.thenBridge, async () => {
        // The net change, then — last — opening balance → closing balance; the three are the cards' own figures and add up.
        await expect.soft(page.getByTestId("change-detail-total")).toHaveText(signed(NET));
        const bridge = page.getByTestId("change-detail-bridge");
        await expect.soft(bridge).toHaveText(`Opening balance ${balance(OPEN)} → Closing balance ${balance(CLOSE)}`);
        expect.soft((await parts(page)).at(-1), "the breakdown ends with the bridge").toBe("bridge");
        const [open, close] = figures(await bridge.innerText());
        const [change] = figures(await page.getByTestId("change-detail-total").innerText());
        expect.soft([open, change, close]).toEqual([OPEN, NET, CLOSE]);
        expect.soft(open! + change!, "opening balance + net change = closing balance").toBe(close);
      });

      await page.getByTestId("change-detail").getByRole("button", { name: "Close" }).first().click();
      await expect(page.getByTestId("change-detail")).toBeHidden();
      await expect.soft(await cell(page, day(AGO.transfer), COLUMN.transfer)).toHaveText("—");

      await test.step("regression: one account picked — money in first, then the outs, the largest first", async () => {
        // BCA alone: the withdrawal came in; the transfer out (Rp 900.000) and the expense (Rp 650.000) went out.
        await pickAccount(page, g.bca);
        await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(BCA_NET));
        await openChangeDetail(page);
        await expect.soft(page.getByTestId("change-detail")).toContainText(accountName("bca", `23${sideOf(r)}`));
        await expect.soft(typeRow(page, TYPE.withdrawal)).toHaveText(/Withdrawal\s*\+Rp\s?400\.000$/);
        await expect.soft(typeRow(page, TYPE.transfer)).toHaveText(/Transfer\s*−Rp\s?900\.000$/);
        await expect.soft(typeRow(page, TYPE.expense)).toHaveText(/Expense\s*−Rp\s?650\.000$/);
        expect
          .soft(await parts(page))
          .toEqual([String(TYPE.withdrawal), String(TYPE.transfer), String(TYPE.expense), "total", "bridge"]);
        await expect.soft(page.getByTestId("change-detail-total")).toHaveText(signed(BCA_NET));
        await expect
          .soft(page.getByTestId("change-detail-bridge"))
          .toHaveText(`Opening balance ${balance(BCA_OPEN)} → Closing balance ${balance(BCA_CLOSE)}`);
      });
    });
  }
});
