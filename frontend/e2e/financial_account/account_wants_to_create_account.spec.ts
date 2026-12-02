import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants to add an account — the e2e test of docs/acceptances/financial_account/account.md, section
// *set up*: test id 16, when *create account*. It runs as ONE role, the given's (the owner's decision
// *e2e-tests-one-role*): the team's selling owner, signed in, in a team of its own (the list is the whole team's).
//
//   16 (type bank · provider BCA · name Account 5 · number 1234567890 · holder PT Melati · opening Rp 500.000) — the
//      New Account dialog filled as the given says
//      then: account listed with Rp 500.000 — its row, its name and holder, its number, its balance, the only row
//      and, on the same case, unittest 17's then as a step: its first row: opening balance Rp 500.000 — the
//      account's page, one row, Opening balance, +Rp 500.000 (an-account-opens-with-a-log-row)
//
// Account 5 = this test's "BCA Operasional" (bank BCA) · 1234567890 = its run's own ten digits `31<SUFFIX>71` (a number is recorded once app-wide) · User 1 = the team's selling owner.
//
// Removed — each proven by a cheaper test (FA = backend/services/financial_account_service/financial_account_v1/
// account_acceptance_test.go, FL = frontend/src/pages/financial-accounts/stories/):
//   · 16 as selling:admin, warehouse:owner, warehouse:admin — FA TestAccountAcceptance_17_CreateBank (every owner/admin)
//   · 18 (type bank · provider BCA · number 1234567890 already in another team) — FA
//     TestAccountAcceptance_18_CreateNumberOfAnotherTeam
//   · 19 (name Account 1 already used in this team) — FA TestAccountAcceptance_19_CreateNameInUse
//   · 20 (type other · provider other · no number · opening Rp 0) — FA TestAccountAcceptance_20_CreateOther
//   · 21 (type bank · provider BCA · opening Rp 0) — FA TestAccountAcceptance_21_CreateOpensAtZeroWithARow
//   · 22 (type bank · provider BCA · opening Rp 500.000 · true on 1 Nov) — FA TestAccountAcceptance_22_CreateOpeningDated
//   · 40 (selling:cs · warehouse:staff, team with 2 active accounts — cannot add) — FL Members.stories.tsx
//     "account 40 · selling CS reads, cannot add" and "account 40 · warehouse staff reads, cannot add" (server side:
//     FA TestAccountAcceptance_40_CreateRefusedToCSAndStaff)
//
// The ground (root, once): a selling team of its own and its owner — the account is the test's to make.

const PASSWORD = "e2e-acct-create-pass-1";
// A username is lowercase letters and digits only.
const USERNAME = `e2eacnewsown${SUFFIX}`;
const TEAM_NAME = `E2E Akun Baru sown ${SUFFIX}`;
// At most 10 characters: "ANA1", the 6-digit SUFFIX.
const TEAM_CODE = `ANA1${SUFFIX}`;
// Ten digits, like the given's 1234567890: "31", the SUFFIX, "71". Unique app-wide (a-real-account-is-recorded-once).
const NUMBER = `31${SUFFIX}71`;

const NAME = "BCA Operasional";
const HOLDER = "PT Melati";

let teamId = "";

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  // The team — a selling one of its own, empty — and its owner, the person signed in.
  const team = await api(page, "team.v1.TeamService/TeamCreate", {
    name: TEAM_NAME,
    teamCode: TEAM_CODE,
    type: "TEAM_TYPE_SELLING",
    ownerUserId: ROOT_USER_ID,
  });
  teamId = String(team.team.id);
  await api(page, "user.v1.UserService/CreateUser", {
    teamId,
    username: USERNAME,
    password: PASSWORD,
    name: `Akun Baru selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  await page.close();
});

// The owner signs in, works in the team (the active team is per tab, in sessionStorage — TeamContext), and opens the
// Akun list — the ground before the WHEN.
async function openAccounts(page: Page) {
  await login(page, USERNAME, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);
  // The list has answered: its rows, or its empty hint.
  await expect(page.getByTestId("financial-accounts-table").or(page.getByTestId("financial-accounts-empty")).first()).toBeVisible();
}

const rowsOf = (page: Page) =>
  page.getByTestId("financial-accounts-table").locator('[data-testid^="account-row-"]');

// The create's answer — waited for before the click that sends it.
const createAnswer = (page: Page) =>
  page.waitForResponse((r: Response) => r.url().endsWith("FinancialAccountService/FinancialAccountCreate"));

// New Account, bank BCA, as the given fills it.
async function fillBank(page: Page, args: { name: string; number: string; holder: string; opening: string }) {
  await page.getByTestId("open-create-account").click();
  const form = page.getByTestId("account-form");
  await expect(form).toBeVisible();

  await form.getByTestId("account-type-2").click(); // Bank account (the default, picked as the given says)
  await form.getByTestId("account-provider").click();
  await form.getByRole("option", { name: "BCA", exact: true }).click();
  await form.getByTestId("account-name").fill(args.name);
  await form.getByTestId("account-number").fill(args.number);
  await form.getByTestId("account-holder").fill(args.holder);
  await form.getByTestId("account-opening").fill(args.opening);

  return form;
}

test.describe("selling:owner wants to add an account (type bank · provider BCA · name Account 5 · number 1234567890 · holder PT Melati · opening Rp 500.000)", () => {
  test("selling:owner create account (type bank · provider BCA · name Account 5 · number 1234567890 · holder PT Melati · opening Rp 500.000)", async ({ page }) => {
    await openAccounts(page);
    await expect(rowsOf(page)).toHaveCount(0);

    // The WHEN: New Account, filled as the given says, Save.
    const form = await fillBank(page, { name: NAME, number: NUMBER, holder: HOLDER, opening: "500000" });
    const answered = createAnswer(page);
    await form.getByTestId("account-form-save").click();
    const answer = await answered;
    expect(answer.status()).toBe(200);
    const id = String(((await answer.json()) as { account: { id: string } }).account.id);
    await expect(form).toBeHidden();

    await test.step("then: account listed with Rp 500.000", async () => {
      const row = page.getByTestId(`account-row-${id}`);
      await expect(row).toBeVisible();
      await expect(row).toContainText(NAME);
      await expect(page.getByTestId(`account-balance-${id}`)).toHaveText("Rp 500.000");
      await expect.soft(row).toContainText(HOLDER);
      await expect.soft(page.getByTestId(`account-number-${id}`)).toHaveText(NUMBER);
      await expect(rowsOf(page)).toHaveCount(1);
    });

    await test.step("then: its first row: opening balance Rp 500.000", async () => {
      await page.getByTestId(`account-row-${id}`).click();
      await expect(page).toHaveURL(new RegExp(`/financial-accounts/${id}(\\?|$)`));
      const logs = page.getByTestId("account-log-table").locator('[data-testid^="account-log-row-"]');
      await expect(logs).toHaveCount(1);
      const first = logs.first();
      await expect(first).toContainText("Opening balance");
      await expect(first.locator("td").nth(3)).toContainText("Rp 500.000");
      await expect.soft(first.locator("td").nth(4)).toHaveText("Rp 500.000");
      await expect.soft(page.getByTestId("account-detail-balance")).toHaveText("Rp 500.000");
    });
  });
});
