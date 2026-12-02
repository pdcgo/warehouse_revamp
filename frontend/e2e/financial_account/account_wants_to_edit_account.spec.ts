import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants to fix an account's details — the e2e test of docs/acceptances/financial_account/account.md,
// section *set up*: test id 23, when *edit account*. It runs as ONE role, the given's (the owner's decision
// *e2e-tests-one-role*): the team's selling owner, signed in, in a team of its own holding one active bank BCA account
// whose holder is PT Melati (an-account-has-a-name-and-a-holder: the holder is the name on the real account, fixable
// later, while the type, provider and number stay as recorded).
//
//   23 (Account 1 holder changed from PT Melati to PT Melati Jaya) — the row's Account actions → Edit, the dialog
//      opens on the account's own holder, PT Melati Jaya typed over it, Save
//      then: PT Melati Jaya under the account's name, in the list and on its page — the list row's line under the
//            name reads PT Melati Jaya (read afresh after a reload, so it is the server's answer and not the dialog's
//            echo); the account's page draws it in the identity line under its heading
//
// Account 1 = this test's "BCA Operasional" (bank BCA, opened at Rp 0, number `32<SUFFIX>11`) · User 1 = the team's selling owner.
//
// Removed: the selling:admin, warehouse:owner and warehouse:admin tests of 23 and the teams seeded for them — who may
// edit is proven by FA TestAccountAcceptance_23_UpdateHolder (backend/services/financial_account_service/
// financial_account_v1/account_acceptance_test.go, every owner and admin).
//
// The ground (root, once): a selling team of its own, its owner, and Account 1 opened at Rp 0.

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
const HOLDER = "PT Melati";
const NEW_HOLDER = "PT Melati Jaya";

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

  // The given: Account 1, an ACTIVE bank BCA account whose holder is PT Melati.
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
// Akun list.
async function openAccounts(page: Page) {
  await login(page, USERNAME, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);
  await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
}

// The row's first cell: the account's name, and the line under it (its holder).
const nameCell = (page: Page, id: string) => page.getByTestId(`account-row-${id}`).locator("td").first();

test.describe("selling:owner wants to fix an account's details (Account 1 holder changed from PT Melati to PT Melati Jaya)", () => {
  test("selling:owner edit account (Account 1 holder changed from PT Melati to PT Melati Jaya)", async ({ page }) => {
    const id = ground.account;
    await openAccounts(page);

    // The given on screen: Account 1 active, PT Melati under its name.
    const cell = nameCell(page, id);
    await expect(cell.locator("p").first()).toHaveText(NAME);
    await expect(cell.locator("p").nth(1)).toHaveText(HOLDER);
    await expect(page.getByTestId(`account-archived-${id}`)).toHaveCount(0);

    // The WHEN: Account actions → Edit, the holder typed over.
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

    await test.step("then: PT Melati Jaya under the account's name, in the list and on its page", async () => {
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
