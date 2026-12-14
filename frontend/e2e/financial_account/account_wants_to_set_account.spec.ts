import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants to name where a withdrawal landed — the e2e tests of docs/acceptances/financial_account/account.md,
// section *account actions*: test ids 36 and 38, as selling:owner (the decision e2e-tests-one-role), each in a selling
// team of its own with an owner of its own. The when of both: *open menu Accounts ▸ Accounts* — the side menu's
// Accounts group, then its Accounts item (never the address typed in) — · action *Set Account*: the unknown row's
// Account actions → Set Account.
//
// The unknown account is the listener's (a-shop-with-no-account-gets-an-unknown-one): settlement's withdrawal row
// for a shop that names no account, pushed to the listener's route as Pub/Sub would deliver it. It becomes the real
// one through one action, Set Account (an-unknown-account-is-filled-in-or-moved-in):
//
//   36 (unknown account Rp 300.000 from Shop 1 · Shop 1 's bank not registered · details filled: type: bank ,
//      provider: BCA , name: Account 5)
//      when open menu Accounts ▸ Accounts · action: Set Account → *Complete details*: bank, BCA, a number, PT Melati,
//      "BCA TikTok".
//      then: it becomes Account 5 , its Rp 300.000 row kept — the SAME account (same id) reads BCA TikTok on the list,
//            the *No account set yet* warning gone, still Rp 300.000 and still the team's one account, counted under
//            Bank accounts; its own page is headed BCA TikTok with no unknown notice, and its one row is still the
//            Withdrawal of +Rp 300.000
//   38 (unknown account Rp 300.000 from Shop 1 · moved into Account 1) — Account 1 (bank BCA) registered at Rp 0
//      when open menu Accounts ▸ Accounts · action: Set Account → *Move balance* (the dialog's "the real account is
//      already in the list" choice) → Account 1 → Save.
//      then: Rp 300.000 moves into Account 1 — Account 1 at Rp 300.000 on the list (the team's total unchanged), and
//            its page holds the moved money as a Transfer row of +Rp 300.000
//      then: the unknown account archived — gone from the active list read afresh, in the Archived view with its
//            badge at Rp 0, and FinancialAccountList archivedOnly (the owner's own token) names it
//
// Below e2e: 37 and 39 are unittests on FinancialAccountIdentify (revamp_dev's; FA TestAccountAcceptance_33_IdentifyFillIn
// and _34_IdentifyMoveIn hold them under their old numbers — FA = backend/services/financial_account_service/
// financial_account_v1/account_acceptance_test.go).
// Checked cheaper: 38's then *Shop 1 withdraws there from now on* — integration,
// backend/cmd/app_development TestAccountAcceptance_35_AfterAMoveInTheShopWithdrawsThere.
//
// The data, by doc name:
//   36 — Shop 1 = the shop "E2E Melati 16sown <SUFFIX>" · Account 5 = "BCA TikTok" (bank BCA), filled in by the test.
//   38 — Shop 1 = the shop "E2E Melati 38sown <SUFFIX>" · Account 1 = "Account 1" (bank BCA, Rp 0), in a team of its own.
//
// The ground (root, once): per given a selling team, its owner, Melati (naming no account) and its Rp 300.000
// withdrawal; given 38 also Account 1.

const PASSWORD = "e2e-acct-set-pass-1";
// The givens' one role (e2e-tests-one-role).
const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown" };

// The cases' texts, verbatim from account.md with the tags removed — the marking script finds the tests by them
// (`Shop 1 's` and `bank ,` are how the doc's <code>…</code> strips).
const C36 =
  "unknown account Rp 300.000 from Shop 1 · Shop 1 's bank not registered · details filled: type: bank , provider: BCA , name: Account 5";
const C38 = "unknown account Rp 300.000 from Shop 1 · moved into Account 1";

const GIVENS = [36, 38] as const;
type Given = (typeof GIVENS)[number];

const TIKTOK = "BCA TikTok";
const ACCOUNT_1 = "Account 1";

// Per given: its team, its owner, its shop (Shop 1) and its account number. Given 36 keeps the names it had as 16.
// A username is lowercase letters and digits only. A code is at most 10 characters: "NB1", the given's digit (1 for
// 36, 2 for 38), the 6-digit SUFFIX — the team's code and the shop's. A number is ten digits, like a BCA number:
// "36", the SUFFIX, "11" / "12" — unique app-wide (a-real-account-is-recorded-once); no other spec's numbers start "36".
const SEAT: Record<Given, { team: string; code: string; username: string; shop: string; number: string }> = {
  36: {
    team: `E2E Akun Tentukan 16 ${OWNER.key} ${SUFFIX}`,
    code: `NB11${SUFFIX}`,
    username: `e2eacset${OWNER.key}${SUFFIX}`,
    shop: `E2E Melati 16${OWNER.key} ${SUFFIX}`,
    number: `36${SUFFIX}11`,
  },
  38: {
    team: `E2E Akun Tentukan 38 ${OWNER.key} ${SUFFIX}`,
    code: `NB12${SUFFIX}`,
    username: `e2eacset${OWNER.key}38${SUFFIX}`,
    shop: `E2E Melati 38${OWNER.key} ${SUFFIX}`,
    number: `36${SUFFIX}12`,
  },
};

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// Rupiah as the app prints it: "Rp 300.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;

// FinancialAccountType on the cards' test ids: WALLET 1 · BANK_ACCOUNT 2 · CASH 3 · UNKNOWN 4.
const TYPE = { bank: 2, unknown: 4 } as const;

// `account1` is given 38's Account 1 (empty for 36).
type Ground = { team: string; shop: string; unknown: string; account1: string };
const ground = {} as Record<Given, Ground>;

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

// The team's accounts' ids, asked with the signed-in user's own token: the ACTIVE unknown ones, or the archived ones.
async function listIds(page: Page, teamId: string, filter: Record<string, unknown>): Promise<string[]> {
  const list = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    filter,
    dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
    page: { page: 1, limit: 10 },
  })) as { ids?: string[] };

  return (list.ids ?? []).map(String);
}

const unknownIds = (page: Page, teamId: string) => listIds(page, teamId, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  for (const g of GIVENS) {
    const s = SEAT[g];
    const team = await api(page, "team.v1.TeamService/TeamCreate", {
      name: s.team,
      teamCode: s.code,
      type: "TEAM_TYPE_SELLING",
      ownerUserId: ROOT_USER_ID,
    });
    const teamId = String(team.team.id);

    // The owner, made in the team.
    await api(page, "user.v1.UserService/CreateUser", {
      teamId,
      username: s.username,
      password: PASSWORD,
      name: `Akun Tentukan ${g} ${OWNER.given} ${SUFFIX}`,
      role: OWNER.role,
    });

    // Melati (Shop 1), naming no account: the team's own shop.
    const shop = String(
      (
        await api(page, "selling.v1.ShopService/ShopCreate", {
          teamId,
          name: s.shop,
          shopCode: s.code,
          marketplace: "MARKETPLACE_TIKTOK",
        })
      ).shop.id,
    );

    // Given 38: Account 1, the real account, registered already (bank BCA, at Rp 0).
    let account1 = "";
    if (g === 38) {
      account1 = String(
        (
          await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
            teamId,
            type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
            provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
            name: ACCOUNT_1,
            accountNumber: s.number,
            holderName: "PT Melati",
            openingBalance: 0,
            openingOn: today(),
          })
        ).account.id,
      );
    }

    // Rp 300.000 withdrawn by Melati: the listener makes the unknown account and posts it there. Given 36 keeps its
    // event id from when it was 16.
    await pushWithdrawal(page, `e2e-acct-set-${g === 36 ? 16 : g}-${OWNER.key}-${SUFFIX}`, teamId, shop, -300_000);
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

    ground[g] = { team: teamId, shop, unknown, account1 };
  }

  await page.close();
});

// The owner signs in, works in the given's team (the active team is per tab, in sessionStorage — TeamContext), and
// opens the Akun list as a person does — the WHEN, open menu Accounts ▸ Accounts: the sidebar's Accounts group, then
// its Accounts item (the group's children stay mounted while it is shut, hidden — open it first).
async function openMenuAccounts(page: Page, g: Given) {
  await login(page, SEAT[g].username, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground[g].team);
  await page.goto("/");
  await expect(page.getByTestId("team-switcher")).toContainText(SEAT[g].team);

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

// The list read afresh after the act (a check, not the when).
async function gotoAccounts(page: Page, g: Given) {
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(SEAT[g].team);
  await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
}

// The given on screen: the unknown account, Rp 300.000, *No account set yet*. Then the WHEN's action — its row's
// Account actions → Set Account opens the dialog.
async function openSetAccount(page: Page, g: Given) {
  const u = ground[g].unknown;
  const row = page.getByTestId(`account-row-${u}`);
  // Named by the shop whose withdrawal it holds (the-unknown-account-reads-lainnya).
  await expect(row).toContainText(SEAT[g].shop);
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

test.describe(`selling:owner wants to name where a withdrawal landed (${C36})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C36})`, async ({ page }) => {
    const a = ground[36];
    await openMenuAccounts(page, 36);

    // The WHEN's action: Set Account → Complete details, as the given fills it.
    const dialog = await openSetAccount(page, 36);
    await page.getByTestId("identify-fill").click();
    await dialog.getByTestId("identify-type-2").click(); // Bank account
    await dialog.getByTestId("identify-provider").click();
    await dialog.getByRole("option", { name: "BCA", exact: true }).click();
    await dialog.getByTestId("identify-number").fill(SEAT[36].number);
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
      await gotoAccounts(page, 36);
      const rows = page.getByTestId("financial-accounts-table").locator('[data-testid^="account-row-"]');
      await expect(rows).toHaveCount(1);
      const row = page.getByTestId(`account-row-${a.unknown}`);
      await expect(row).toContainText(TIKTOK);
      await expect(page.getByTestId(`account-not-set-${a.unknown}`)).toHaveCount(0);
      await expect(page.getByTestId(`account-balance-${a.unknown}`)).toHaveText(rp(300_000));
      await expect.soft(page.getByTestId(`account-number-${a.unknown}`)).toContainText(SEAT[36].number);
      // Counted as a bank account now, and no Other card left.
      await expect.soft(page.getByTestId(`account-total-${TYPE.bank}-value`)).toHaveText(rp(300_000));
      await expect.soft(page.getByTestId(`account-total-${TYPE.unknown}`)).toHaveCount(0);
      // Melati still withdraws into it.
      await expect.soft(row.getByTestId(`account-shop-${a.unknown}-${a.shop}`)).toHaveText(SEAT[36].shop);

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

test.describe(`selling:owner wants to name where a withdrawal landed (${C38})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C38})`, async ({ page }) => {
    const a = ground[38];
    await openMenuAccounts(page, 38);

    // The given: Account 1 registered, at Rp 0, beside the unknown account; the team holds Rp 300.000.
    await expect(page.getByTestId(`account-row-${a.account1}`)).toContainText(ACCOUNT_1);
    await expect(page.getByTestId(`account-balance-${a.account1}`)).toHaveText(rp(0));
    await expect.soft(page.getByTestId("account-total-team-value")).toHaveText(rp(300_000));

    // The WHEN's action: Set Account → Move balance (the real account is already in the list) → Account 1.
    const dialog = await openSetAccount(page, 38);
    await page.getByTestId("identify-move").click();
    await expect.soft(dialog.getByTestId("identify-when")).toContainText("already in the list");
    await dialog.getByTestId("identify-into").click();
    await dialog.getByTestId(`identify-into-option-${a.account1}`).click();
    await expect.soft(dialog.getByTestId("identify-move-summary")).toContainText("Rp 300.000");
    await expect(page.getByTestId("identify-save")).toBeEnabled();
    // Watched from BEFORE the save, and only NOTED (watchToast): it is no then.
    const toast = watchToast(page, `Moved into ${ACCOUNT_1}`);
    await save(page);
    await toast;

    await test.step("then: Rp 300.000 moves into Account 1", async () => {
      await gotoAccounts(page, 38);
      await expect(page.getByTestId(`account-balance-${a.account1}`)).toHaveText(rp(300_000));
      // Moved, not made: the team's money is the same Rp 300.000.
      await expect.soft(page.getByTestId("account-total-team-value")).toHaveText(rp(300_000));

      // Its page shows the moved money as a row.
      await page.goto(`/financial-accounts/${a.account1}`);
      await expect(page.getByTestId("account-name-heading")).toHaveText(ACCOUNT_1);
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(300_000));
      const moved = logRows(page).filter({ hasText: "Transfer" });
      await expect(moved).toHaveCount(1);
      await expect(moved).toContainText(`+${rp(300_000)}`);
    });

    await test.step("then: the unknown account archived", async () => {
      // Gone from the active list, read afresh (a new load of the page)…
      await gotoAccounts(page, 38);
      await expect(page.getByTestId(`account-row-${a.account1}`)).toBeVisible();
      await expect(page.getByTestId(`account-row-${a.unknown}`)).toHaveCount(0);
      await expect.soft(page.getByTestId(`account-total-${TYPE.unknown}`)).toHaveCount(0);

      // …in the Archived view, badged, at Rp 0.
      await page.getByTestId("open-archived-accounts").click();
      await expect(page.getByTestId("financial-accounts-heading")).toHaveText("Archived Accounts");
      await expect(page.getByTestId(`account-row-${a.unknown}`)).toBeVisible();
      await expect(page.getByTestId(`account-archived-${a.unknown}`)).toBeVisible();
      await expect.soft(page.getByTestId(`account-balance-${a.unknown}`)).toHaveText(rp(0));

      // The server says the same, asked with the owner's own token: the team's one archived account.
      expect(await listIds(page, a.team, { archivedOnly: true })).toEqual([a.unknown]);
      expect(await unknownIds(page, a.team)).toEqual([]);

      // Its own page: Archived at Rp 0.
      await page.goto(`/financial-accounts/${a.unknown}`);
      await expect.soft(page.getByTestId("financial-account-page")).toContainText("Archived");
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(0));
    });
  });
});
