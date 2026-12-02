import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX } from "../shared/restock_helpers";
import { asRoot, signInAs, today } from "../shared/metric_ground";
import { listLanded, pickTeam } from "../shared/pickers";

// ── the root team's Akun and Biaya pick a team, and Root's writes there are badged — #177 ─────────────────────────────
//
// No acceptance row covers #177 (nothing in financial_account/*.md or teams/*.md): every check is a step named
// `regression: …`.
//
// Decision: docs/business/financial_account/context_decision.md#the-root-team-manages-its-own-and-every-teams-money —
// on the ROOT team (team 1), Daftar Akun, an account's page, Laporan Akun and Biaya draw a bar (`root-money-scope-bar`)
// with a team picker (`root-money-team-picker`): *Root team* first and the DEFAULT (the root team's own money, no
// `?team=`), then every selling team and warehouse. Picking one sets `?team=<id>` and the screens read and write THAT
// team's accounts and expenses under the *Not a member of this team — acting as Root.* strip (`root-money-acting-as`);
// Root's writes there are overrides, badged *by Root team* (`root-team-badge`). Root only here (not the Administrator).
//
// GROUND (beforeAll, as root, through the API from the test runner): a helper warehouse H (root its owner) holding a
// hand, who owns the selling team K and the warehouse W — so Root holds NO role in K or W and each of its writes there
// is an override; K's two BCA accounts (Rp 300.000 and Rp 0) and W's operational BCA (Rp 500.000). The UI under test is
// English.

const PASSWORD = "e2e-jmh-pass-1";
const ROOT_TEAM = "1";
const HAND = { username: `e2ejmhhand${SUFFIX}`, name: `RootMoney Hand ${SUFFIX}` };
// At most 10 characters: three letters and the 6-digit SUFFIX.
const CODE = { h: `JMH${SUFFIX}`, k: `JMK${SUFFIX}`, w: `JMW${SUFFIX}` };
const TEAM_NAME = { h: `E2E RootMoney Hand WH ${SUFFIX}`, k: `E2E RootMoney Seller ${SUFFIX}`, w: `E2E RootMoney WH ${SUFFIX}` };
const ACCOUNT = { k1: `E2E RootMoney K BCA ${SUFFIX}`, k2: `E2E RootMoney K Kas ${SUFFIX}`, w1: `E2E RootMoney W BCA ${SUFFIX}` };
const ACTING_AS_ROOT = "Not a member of this team — acting as Root.";
const MOVED = 45_000;

const ground = { h: "", k: "", w: "", k1: "", k2: "", w1: "" };

// The browser keeps Jakarta's clock (the dialogs pre-fill the BROWSER's day; the e2e PC's runner is UTC).
test.use({ timezoneId: "Asia/Jakarta" });
test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(120_000);

  const team = async (name: string, teamCode: string, type: string, ownerUserId: string) =>
    String((await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId })).team.id);
  const account = async (teamId: string, name: string, digit: number, openingBalance: number) =>
    String(
      (
        await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name,
          holderName: "E2E",
          accountNumber: `64${SUFFIX}${digit}`,
          openingBalance,
          openingOn: today(),
        })
      ).account.id,
    );

  // K's and W's owner — made first, in H, so Root holds no role in K or W (TeamCreate names an existing person).
  ground.h = await team(TEAM_NAME.h, CODE.h, "TEAM_TYPE_WAREHOUSE", ROOT_USER_ID);
  const hand = String(
    (
      await asRoot<{ user: { id: string } }>("user.v1.UserService/CreateUser", {
        teamId: ground.h,
        username: HAND.username,
        password: PASSWORD,
        name: HAND.name,
        role: "ROLE_WAREHOUSE_STAFF",
      })
    ).user.id,
  );
  ground.k = await team(TEAM_NAME.k, CODE.k, "TEAM_TYPE_SELLING", hand);
  ground.w = await team(TEAM_NAME.w, CODE.w, "TEAM_TYPE_WAREHOUSE", hand);

  ground.k1 = await account(ground.k, ACCOUNT.k1, 1, 300_000);
  ground.k2 = await account(ground.k, ACCOUNT.k2, 2, 0);
  ground.w1 = await account(ground.w, ACCOUNT.w1, 3, 500_000);
  // Biaya pays from an operational account only (operational-accounts-pay-for-operations).
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
    teamId: ground.w,
    accountId: ground.w1,
    operational: true,
  });
});

/** Root, signed in, working in the ROOT team (team 1). */
async function rootInRootTeam(page: Page) {
  await signInAs(page, ROOT_USERNAME, ROOT_PASSWORD, ROOT_TEAM);
}

const picker = (page: Page) => page.getByTestId("root-money-team-picker");

/** The bar on the root team's own screen: Root team picked (first in the picker), no `?team=`, no acting-as strip. */
async function barOnTheRootTeamsOwn(page: Page) {
  await expect(page.getByTestId("root-money-scope-bar")).toBeVisible();
  await expect(picker(page).getByTestId("team-select-selected")).toContainText("Root team");
  await expect(page.getByTestId("root-money-acting-as")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("team"), "no pick in the address").toBeNull();
  // The picker's list, landed: Root team first, then the teams — the seeded seller and warehouse among them.
  const options = page.locator('[data-testid^="team-select-option-"]');
  await listLanded(options);
  await expect(options.first()).toHaveAttribute("data-testid", "team-select-option-ROOT");
  await expect(page.getByTestId(`team-select-option-${CODE.k}`)).toBeAttached();
  await expect(page.getByTestId(`team-select-option-${CODE.w}`)).toBeAttached();
}

/** An address under the pick: `path` with `team=<id>` in its query. */
const scopedAt = (path: string, teamId: string) => new RegExp(`${path}\\?(.*&)?team=${teamId}(&|$)`);

/** The team id a write was SENT as, read off its request. */
const sentAs = (answer: Response) => (JSON.parse(answer.request().postData() ?? "{}") as { teamId?: string }).teamId;

test.describe("regression: the root team's Akun and Biaya pick a team, and Root's writes there are badged (#177)", () => {
  test("root on the root team picks a selling team on Accounts and transfers between its accounts — the row badged by Root team", async ({ page }) => {
    await rootInRootTeam(page);
    await page.goto("/financial-accounts");
    await expect(page.getByTestId("financial-accounts-page")).toBeVisible();

    await test.step("regression: the bar shows, Root team picked by default, no ?team=", async () => {
      await barOnTheRootTeamsOwn(page);
    });

    await test.step("regression: picking the selling team sets ?team=, lists its accounts under the acting-as strip", async () => {
      await pickTeam(page, picker(page), CODE.k);
      await expect(page).toHaveURL(scopedAt("/financial-accounts", ground.k));
      await expect(page.getByTestId("root-money-acting-as")).toHaveText(ACTING_AS_ROOT);
      await expect(picker(page).getByTestId("team-select-selected")).toContainText(TEAM_NAME.k);
      await expect(page.getByTestId(`account-row-${ground.k1}`)).toContainText(ACCOUNT.k1);
      await expect(page.getByTestId(`account-row-${ground.k2}`)).toContainText(ACCOUNT.k2);
      await expect(page.getByTestId(`account-balance-${ground.k1}`)).toHaveText("Rp 300.000");
    });

    await test.step("regression: one of its accounts opens with the pick kept, the strip still there", async () => {
      await page.getByTestId(`account-row-${ground.k1}`).locator("td").first().click();
      await expect(page).toHaveURL(scopedAt(`/financial-accounts/${ground.k1}`, ground.k));
      await expect(page.getByTestId("account-name-heading")).toHaveText(ACCOUNT.k1);
      await expect(page.getByTestId("root-money-acting-as")).toHaveText(ACTING_AS_ROOT);
    });

    const outLeg = await test.step("regression: Root transfers between the team's two accounts — sent as that team", async () => {
      await page.getByTestId(`account-transfer-button-${ground.k1}`).click();
      const dialog = page.getByTestId("transfer");
      await expect(dialog).toBeVisible();
      await page.getByTestId("transfer-to").click();
      const option = page.getByTestId(`transfer-to-option-${ground.k2}`);
      await expect(option).toBeVisible();
      await option.click();
      await expect(option).toBeHidden();
      await page.getByTestId("transfer-amount").fill(String(MOVED));
      await page.getByTestId("transfer-note").fill(`E2E root money ${SUFFIX}`);
      const [answer] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith("FinancialAccountService/FinancialAccountTransfer")),
        page.getByTestId("transfer-save").click(),
      ]);
      expect(answer.status(), `FinancialAccountTransfer ${await answer.text()}`).toBe(200);
      expect(sentAs(answer), "the transfer's team").toBe(ground.k);
      await expect(dialog).toBeHidden();

      // [the out leg, the in leg].
      return String(((await answer.json()) as { logs: { id: string }[] }).logs[0]!.id);
    });

    await test.step("regression: the new row on the account carries the by Root team badge", async () => {
      await expect(page.getByTestId(`account-log-row-${outLeg}`)).toBeVisible();
      await expect(page.getByTestId(`account-log-way-${outLeg}`).getByTestId("root-team-badge")).toHaveCount(1);
      await expect(page.getByTestId("account-detail-balance")).toHaveText(`Rp ${(300_000 - MOVED).toLocaleString("id-ID")}`);
    });
  });

  test("root on the root team picks a warehouse on Expenses and records a cost — listed there, badged by Root team", async ({ page }) => {
    const amount = 31_700;
    const note = `E2E root money internet ${SUFFIX}`;
    await rootInRootTeam(page);
    await page.goto("/expenses");
    await expect(page.getByTestId("expenses-totals")).toBeVisible();

    await test.step("regression: the bar shows on Expenses, Root team picked by default, no ?team=", async () => {
      await barOnTheRootTeamsOwn(page);
    });

    await test.step("regression: picking the warehouse keeps Expenses, sets ?team=, under the acting-as strip", async () => {
      await pickTeam(page, picker(page), CODE.w);
      await expect(page).toHaveURL(scopedAt("/expenses", ground.w));
      await expect(page.getByTestId("root-money-acting-as")).toHaveText(ACTING_AS_ROOT);
      await expect(picker(page).getByTestId("team-select-selected")).toContainText(TEAM_NAME.w);
      await expect(page.getByTestId("expenses-totals")).toBeVisible();
    });

    const expense = await test.step("regression: Root records Operational › Internet paid from the warehouse's account — sent as the warehouse", async () => {
      await page.getByTestId("open-record-cost").click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await page.getByTestId("expense-type-select").click();
      await page.getByTestId("expense-type-select-internet").click();
      // A warehouse has no shops: no shop field.
      await expect(page.getByTestId("expense-shop-field")).toHaveCount(0);
      await page.getByTestId("expense-amount").fill(String(amount));
      await page.getByTestId("expense-note").fill(note);
      await expect(page.getByTestId("expense-paid-from")).toBeEnabled();
      await page.getByTestId("expense-paid-from").click();
      await page.getByTestId(`expense-paid-from-option-${ground.w1}`).click();
      await expect(page.getByTestId(`expense-paid-from-option-${ground.w1}`)).toBeHidden();
      await expect(page.getByTestId("submit-cost")).toBeEnabled();
      const [answer] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith("ExpenseService/ExpenseCreate")),
        page.getByTestId("submit-cost").click(),
      ]);
      expect(answer.status(), `ExpenseCreate ${await answer.text()}`).toBe(200);
      expect(sentAs(answer), "the expense's team").toBe(ground.w);
      await expect(dialog).toBeHidden();

      return ((await answer.json()) as { expense: { id: string } }).expense;
    });

    await test.step("regression: the cost is listed on the warehouse's Expenses, badged by Root team", async () => {
      await expect(page.getByTestId(`expense-row-${expense.id}`)).toContainText(note);
      await expect(page.getByTestId(`expense-by-${expense.id}`).getByTestId("root-team-badge")).toHaveCount(1);
    });
  });
});
