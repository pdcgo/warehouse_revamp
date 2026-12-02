import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants to name where a withdrawal landed — the e2e given 33 of
// docs/acceptances/financial_account/account.md, section *set up*, as selling:owner (the decision
// e2e-tests-one-role), in a selling team of the owner's own.
//
// The unknown account is the listener's (a-shop-with-no-account-gets-an-unknown-one): settlement's withdrawal row
// for a shop that names no account, pushed to the listener's route as Pub/Sub would deliver it. It becomes the real
// one through one action, Set Account (an-unknown-account-is-filled-in-or-moved-in):
//
//   33 (unknown account Rp 300.000 from Shop 1 · Shop 1's bank not registered · details filled as Account 5)
//      when *set account*: the row's Account actions → Set Account → *Complete details*: bank, BCA, a number,
//      PT Melati, "BCA TikTok".
//      then: it becomes Account 5, its Rp 300.000 row kept — the SAME account (same id) reads BCA TikTok on the list,
//            the *No account set yet* warning gone, still Rp 300.000 and still the team's one account, counted under
//            Bank accounts; its own page is headed BCA TikTok with no unknown notice, and its one row is still the
//            Withdrawal of +Rp 300.000
//
// Removed, proven cheaper (FA = backend/services/financial_account_service/financial_account_v1/
// account_acceptance_test.go, AD = backend/cmd/app_development/financial_account_acceptance_test.go):
// selling:admin's test of 33 → FA TestAccountAcceptance_33_IdentifyFillIn (owner and admin); both tests of the move
// into an account registered already, doc 34 (unittest) → FA TestAccountAcceptance_34_IdentifyMoveIn, and its next
// withdrawal, doc 35 (integration) → AD TestAccountAcceptance_35_AfterAMoveInTheShopWithdrawsThere.
//
// Shop 1 = this test's shop "E2E Melati 16sown <SUFFIX>" · Account 5 = "BCA TikTok" (bank BCA), filled in by the test.
//
// The ground (root, once): a selling team, its owner, Melati (naming no account) and its Rp 300.000 withdrawal.

const PASSWORD = "e2e-acct-set-pass-1";
// The given's one role (e2e-tests-one-role).
const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown" };

const TIKTOK = "BCA TikTok";

// A username is lowercase letters and digits only.
const USERNAME = `e2eacset${OWNER.key}${SUFFIX}`;
const TEAM_NAME = `E2E Akun Tentukan 16 ${OWNER.key} ${SUFFIX}`;
// At most 10 characters: "NB11", the 6-digit SUFFIX — the team's code and the shop's.
const CODE = `NB11${SUFFIX}`;
const MELATI = `E2E Melati 16${OWNER.key} ${SUFFIX}`;
// Ten digits, like a BCA number: "36", the SUFFIX, "11". Unique app-wide (a-real-account-is-recorded-once) — no
// other spec's numbers start "36".
const NUMBER = `36${SUFFIX}11`;

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// Rupiah as the app prints it: "Rp 300.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;

// FinancialAccountType on the cards' test ids: WALLET 1 · BANK_ACCOUNT 2 · CASH 3 · UNKNOWN 4.
const TYPE = { bank: 2, unknown: 4 } as const;

const ground = { team: "", shop: "", unknown: "" };

// Settlement's withdrawal row, as the broker pushes it to financial_account's listener route
// (account_wants_to_open_accounts.spec.ts's withdrawal).
function withdrawal(eventId: string, teamId: string, shopId: string, change: number) {
  const event = {
    eventId,
    occurredAt: new Date().toISOString(),
    aggregateId: `settlement-log:${eventId}`,
    settlementLogPosted: {
      teamId,
      shopId,
      settlementType: "SETTLEMENT_TYPE_WITHDRAWAL",
      sourceType: "SOURCE_TYPE_IMPORTER",
      change: String(change),
      postedOn: today(),
      occurredOn: today(),
    },
  };

  return {
    message: {
      data: Buffer.from(JSON.stringify(event)).toString("base64"),
      attributes: { event_type: "warehouse.events.v1.SettlementLogPosted" },
      messageId: `${eventId}-${Date.now()}`,
    },
    subscription: "projects/warehouse-dev/subscriptions/financial-account-withdrawal",
  };
}

async function pushWithdrawal(page: Page, eventId: string, teamId: string, shopId: string, change: number) {
  const res = await page.request.post(`${API_URL}/event/financial-account-withdrawal/push`, {
    data: withdrawal(eventId, teamId, shopId, change),
  });
  expect(res.status(), `withdrawal push ${eventId}`).toBe(200);
}

// The team's ACTIVE unknown accounts, asked with the signed-in user's own token.
async function unknownIds(page: Page, teamId: string): Promise<string[]> {
  const list = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    filter: { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] },
    dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
    page: { page: 1, limit: 10 },
  })) as { ids?: string[] };

  return (list.ids ?? []).map(String);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = await api(page, "team.v1.TeamService/TeamCreate", {
    name: TEAM_NAME,
    teamCode: CODE,
    type: "TEAM_TYPE_SELLING",
    ownerUserId: ROOT_USER_ID,
  });
  const teamId = String(team.team.id);

  // The owner, made in the team.
  await api(page, "user.v1.UserService/CreateUser", {
    teamId,
    username: USERNAME,
    password: PASSWORD,
    name: `Akun Tentukan ${OWNER.given} ${SUFFIX}`,
    role: OWNER.role,
  });

  // Melati (Shop 1), naming no account: the team's own shop.
  const shop = String(
    (
      await api(page, "selling.v1.ShopService/ShopCreate", {
        teamId,
        name: MELATI,
        shopCode: CODE,
        marketplace: "MARKETPLACE_TIKTOK",
      })
    ).shop.id,
  );

  // Rp 300.000 withdrawn by Melati: the listener makes the unknown account and posts it there.
  await pushWithdrawal(page, `e2e-acct-set-16-${OWNER.key}-${SUFFIX}`, teamId, shop, -300_000);
  let unknown = "";
  await expect
    .poll(
      async () => {
        unknown = (await unknownIds(page, teamId))[0] ?? "";

        return unknown;
      },
      { timeout: 30_000 },
    )
    .not.toBe("");

  Object.assign(ground, { team: teamId, shop, unknown });

  await page.close();
});

// The owner signs in, works in the team (the active team is per tab, in sessionStorage — TeamContext), and opens the
// Akun list.
async function openAccounts(page: Page) {
  await login(page, USERNAME, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);
  await gotoAccounts(page);
}

async function gotoAccounts(page: Page) {
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);
  await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
}

// The given on screen: the unknown account, Rp 300.000, *No account set yet*. Then the WHEN's first half — its row's
// Account actions → Set Account opens the dialog.
async function openSetAccount(page: Page) {
  const u = ground.unknown;
  const row = page.getByTestId(`account-row-${u}`);
  // Named by the shop whose withdrawal it holds (the-unknown-account-reads-lainnya).
  await expect(row).toContainText(MELATI);
  await expect(page.getByTestId(`account-balance-${u}`)).toHaveText(rp(300_000));
  await expect(page.getByTestId(`account-not-set-${u}`)).toHaveText("No account set yet");

  await page.getByTestId(`account-actions-${u}`).click();
  await page.getByTestId(`account-identify-${u}`).click();
  const dialog = page.getByTestId("identify");
  await expect(dialog).toBeVisible();
  await expect.soft(dialog).toContainText("Set Account");
  await expect.soft(dialog).toContainText("Rp 300.000");

  return dialog;
}

async function save(page: Page) {
  const answered = page.waitForResponse((res: Response) =>
    res.url().endsWith("FinancialAccountService/FinancialAccountIdentify"),
  );
  await page.getByTestId("identify-save").click();
  expect((await answered).status()).toBe(200);
  await expect(page.getByTestId("identify")).toBeHidden();
}

// The save's toast, watched from before the save and only NOTED (an annotation), never failed on: it is no then, and
// under a 6-worker load it was missed while the save answered 200 and every then passed (11-28, and the 11-30 full run).
function watchToast(page: Page, text: string): Promise<void> {
  return page
    .getByText(text)
    .waitFor({ state: "visible", timeout: 20_000 })
    .then(
      () => undefined,
      () => {
        test.info().annotations.push({ type: "toast", description: `"${text}" not seen within 20 s` });
      },
    );
}

const logRows = (page: Page) => page.getByTestId("account-log-table").locator('[data-testid^="account-log-row-"]');

test.describe("selling:owner wants to name where a withdrawal landed (unknown account Rp 300.000 from Shop 1 · Shop 1 's bank not registered · details filled as Account 5)", () => {
  test("selling:owner set account (unknown account Rp 300.000 from Shop 1 · Shop 1 's bank not registered · details filled as Account 5)", async ({ page }) => {
    const a = ground;
    await openAccounts(page);

    // The WHEN: Set Account → Complete details, as the given fills it.
    const dialog = await openSetAccount(page);
    await page.getByTestId("identify-fill").click();
    await dialog.getByTestId("identify-type-2").click(); // Bank account
    await dialog.getByTestId("identify-provider").click();
    await dialog.getByRole("option", { name: "BCA", exact: true }).click();
    await dialog.getByTestId("identify-number").fill(NUMBER);
    await dialog.getByTestId("identify-holder").fill("PT Melati");
    await dialog.getByTestId("identify-name").fill(TIKTOK);
    await expect(page.getByTestId("identify-save")).toBeEnabled();
    // The toast is watched from BEFORE the save: under parallel load it can come and go while the dialog is still
    // closing, and a read started after save() misses it (the move-in test's failed so in the 6- and 8-worker runs,
    // 11-28). Only NOTED (watchToast): it is no then — the thens below read the saved account itself.
    const toast = watchToast(page, `It is ${TIKTOK} now`);
    await save(page);
    await toast;

    await test.step("then: it becomes Account 5 , its Rp 300.000 row kept", async () => {
      // The list, read afresh: the SAME account, now BCA TikTok, and still the team's only one.
      await gotoAccounts(page);
      const rows = page.getByTestId("financial-accounts-table").locator('[data-testid^="account-row-"]');
      await expect(rows).toHaveCount(1);
      const row = page.getByTestId(`account-row-${a.unknown}`);
      await expect(row).toContainText(TIKTOK);
      await expect(page.getByTestId(`account-not-set-${a.unknown}`)).toHaveCount(0);
      await expect(page.getByTestId(`account-balance-${a.unknown}`)).toHaveText(rp(300_000));
      await expect.soft(page.getByTestId(`account-number-${a.unknown}`)).toContainText(NUMBER);
      // Counted as a bank account now, and no Other card left.
      await expect.soft(page.getByTestId(`account-total-${TYPE.bank}-value`)).toHaveText(rp(300_000));
      await expect.soft(page.getByTestId(`account-total-${TYPE.unknown}`)).toHaveCount(0);
      // Melati still withdraws into it.
      await expect.soft(row.getByTestId(`account-shop-${a.unknown}-${a.shop}`)).toHaveText(MELATI);

      // Its own page: BCA TikTok, no unknown notice, and its one row still the Rp 300.000 withdrawal.
      await page.goto(`/financial-accounts/${a.unknown}`);
      await expect(page.getByTestId("account-name-heading")).toHaveText(TIKTOK);
      await expect(page.getByTestId("account-unknown-explained")).toHaveCount(0);
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(300_000));
      await expect(logRows(page)).toHaveCount(1);
      const kept = logRows(page).filter({ hasText: "Withdrawal" });
      await expect(kept).toHaveCount(1);
      await expect(kept).toContainText(`+${rp(300_000)}`);
    });
  });
});
