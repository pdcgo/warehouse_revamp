import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants to fix an account's details — the e2e test of docs/acceptances/financial_account/account.md,
// section *account actions*: test id 24, when *open menu Accounts ▸ Accounts* (the side menu's Accounts group, then
// its Accounts item — never the address typed in), action *Edit*. It runs as ONE role, the given's (the owner's
// decision *e2e-tests-one-role*): the team's selling owner, signed in, in a team of its own holding one active bank BCA
// account whose holder is Holder 1 (an-account-has-a-name-and-a-holder: the holder is the name on the real account,
// fixable later, while the type, provider and number stay as recorded).
//
//   24 (Account 1 · holder: Holder 1 → Holder 2) — the list opened from the side menu, the row's Account actions →
//      Edit, the dialog opens on the account's own holder, Holder 2 typed over it, Save
//      then: Holder 2 under the account's name, in the list and on its page — the list row's line under the name
//            reads Holder 2 (read afresh after a reload, so it is the server's answer and not the dialog's echo); the
//            account's page draws it in the identity line under its heading
//
// Account 1 = this test's "BCA Operasional" (bank BCA, opened at Rp 0, number `32<SUFFIX>11`) · Holder 1 → Holder 2 = the doc's holders, literally · User 1 = the team's selling owner.
//
// Removed: the selling:admin, warehouse:owner and warehouse:admin tests of 24 and the teams seeded for them — who may
// edit is the doc's unittest 25, proven by FA TestAccountAcceptance_23_UpdateHolder (backend/services/
// financial_account_service/financial_account_v1/account_acceptance_test.go, every owner and admin).
//
// The ground (root, once): a selling team of its own, its owner, and Account 1 opened at Rp 0, its holder Holder 1.

const PASSWORD = "e2e-acct-edit-pass-1";
// A username is lowercase letters and digits only.
const USERNAME = `e2eaceditsown${SUFFIX}`;
const TEAM_NAME = `E2E Akun Ubah sown ${SUFFIX}`;
// At most 10 characters: "AJ1", the 6-digit SUFFIX.
const TEAM_CODE = `AJ1${SUFFIX}`;
// Ten digits, like a BCA number: "32", the SUFFIX, "11". Unique app-wide (a-real-account-is-recorded-once) — no other
// spec's numbers start "32".
const NUMBER = `32${SUFFIX}11`;

const NAME = "BCA Operasional";
// The doc's holders, literally — a holder is no key (only the number is unique app-wide, the name within a team).
const HOLDER = "Holder 1";
const NEW_HOLDER = "Holder 2";

// The case's text, verbatim from account.md with the tags removed — the marking script finds the test by it.
const C24 = "Account 1 · holder: Holder 1 → Holder 2";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

const ground = { team: "", account: "" };

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = await api(page, "team.v1.TeamService/TeamCreate", {
    name: TEAM_NAME,
    teamCode: TEAM_CODE,
    type: "TEAM_TYPE_SELLING",
    ownerUserId: ROOT_USER_ID,
  });
  const teamId = String(team.team.id);
  ground.team = teamId;

  await api(page, "user.v1.UserService/CreateUser", {
    teamId,
    username: USERNAME,
    password: PASSWORD,
    name: `Akun Ubah selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  // The given: Account 1, an ACTIVE bank BCA account whose holder is Holder 1.
  const made = await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: NAME,
    accountNumber: NUMBER,
    holderName: HOLDER,
    openingBalance: 0,
    openingOn: today(),
  });
  ground.account = String(made.account.id);

  await page.close();
});

// The owner signs in, works in the team (the active team is per tab, in sessionStorage — TeamContext), and opens the
// Akun list as a person does — the WHEN, open menu Accounts ▸ Accounts: the sidebar's Accounts group, then its
// Accounts item (the group's children stay mounted while it is shut, hidden — open it first).
async function openMenuAccounts(page: Page) {
  await login(page, USERNAME, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);
  await page.goto("/");
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);

  const group = page.getByTestId("nav-group-toggle-nav.financialAccounts");
  await expect(group).toContainText("Accounts");
  const item = page.getByTestId("nav-group-nav.financialAccounts").locator('a[href="/financial-accounts"]');
  await expect(item).toHaveCount(1);
  if (!(await item.isVisible())) await group.click();
  await expect(item).toHaveText("Accounts");
  await item.click();

  await expect(page).toHaveURL(/\/financial-accounts$/);
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
}

// The row's first cell: the account's name, and the line under it (its holder).
const nameCell = (page: Page, id: string) => page.getByTestId(`account-row-${id}`).locator("td").first();

test.describe(`selling:owner wants to fix an account's details (${C24})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C24})`, async ({ page }) => {
    const id = ground.account;
    await openMenuAccounts(page);

    // The given on screen: Account 1 active, Holder 1 under its name.
    const cell = nameCell(page, id);
    await expect(cell.locator("p").first()).toHaveText(NAME);
    await expect(cell.locator("p").nth(1)).toHaveText(HOLDER);
    await expect(page.getByTestId(`account-archived-${id}`)).toHaveCount(0);

    // The WHEN's action: the row's Account actions → Edit, Holder 2 typed over Holder 1.
    await page.getByTestId(`account-actions-${id}`).click();
    const edit = page.getByTestId(`account-edit-${id}`);
    await expect(edit).toBeVisible();
    await edit.click();
    const form = page.getByTestId("account-form");
    await expect(form).toBeVisible();
    await expect(form.getByTestId("account-holder")).toHaveValue(HOLDER);
    // An existing account keeps its type, provider and number — shown, not offered.
    await expect.soft(form.getByTestId("account-fixed-identity")).toContainText(NUMBER);
    await expect.soft(form.getByTestId("account-number")).toHaveCount(0);
    await form.getByTestId("account-holder").fill(NEW_HOLDER);

    const answered = page.waitForResponse((res: Response) =>
      res.url().endsWith("FinancialAccountService/FinancialAccountUpdate"),
    );
    await form.getByTestId("account-form-save").click();
    const answer = await answered;
    expect(answer.status()).toBe(200);
    await expect(form).toBeHidden();

    // A template literal, so the source holds the then's words with no escape (acceptance_coverage reads the source).
    await test.step(`then: Holder 2 under the account's name, in the list and on its page`, async () => {
      // In the list — read afresh, so it is what the server holds now.
      await page.reload();
      await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
      const row = nameCell(page, id);
      await expect(row.locator("p").first()).toHaveText(NAME);
      await expect(row.locator("p").nth(1)).toHaveText(NEW_HOLDER);

      // On its page — the identity line under the heading ends with the new holder.
      await page.getByTestId(`account-row-${id}`).click();
      await expect(page).toHaveURL(new RegExp(`/financial-accounts/${id}(\\?|$)`));
      const heading = page.getByTestId("account-name-heading");
      const identity = page.getByTestId("account-identity");
      await expect(heading).toHaveText(NAME);
      await expect(identity).toHaveText(new RegExp(`${NUMBER} · ${NEW_HOLDER}$`));
      const h = await heading.boundingBox();
      const i = await identity.boundingBox();
      expect(h && i && i.y >= h.y + h.height - 1).toBeTruthy();
    });
  });
});
