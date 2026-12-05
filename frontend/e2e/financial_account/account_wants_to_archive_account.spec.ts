import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants to close an account — the e2e test of docs/acceptances/financial_account/account.md, section
// *account actions*: test id 26, when *open menu Accounts ▸ Accounts* (the side menu's Accounts group, then its
// Accounts item — never the address typed in), action *Archive*. It runs as ONE role, the given's (the owner's decision
// *e2e-tests-one-role*): the team's selling owner, signed in, in a team of its own (an-account-is-archived-only-at-zero:
// an account is archived only when its balance is zero — the money is moved out, or found missing, first).
//
//   26 (Account 1 Rp 0) — Account 1 opened at Rp 100.000 and emptied by a transfer to BCA Utama, so it has a history to
//      keep. The list opened from the side menu, the row's Account actions (⋯) → Archive, the confirm, Archive.
//      then: gone from the list and every account picker, its history kept —
//            · the list: no row after a reload; the Archived view lists it, badged
//            · the pickers: every FinancialAccountSelect reads ONE feed (useFinancialAccountOptions →
//              FinancialAccountList — a restock's and an expense's Paid from too, any active account paying since
//              any-active-account-pays). The feed offered Account 1 before the archive, asked with the owner's
//              own token; after it, it does not. On screen: the Transfer dialog's To and the unknown account's
//              "Which account is this?" → Move into picker offer the team's other accounts and not Account 1
//            · its history: the account's own page still opens, Archived, Rp 0, both rows — the opening balance
//              and the transfer to BCA Utama
//
// Account 1 = this test's "BCA Tutup" (bank BCA; "BCA Utama" and "BCA Simpanan", bank BCA, are the team's other accounts the pickers keep offering) · User 1 = the team's selling owner.
//
// Not here — each proven by a cheaper test (FA = backend/services/financial_account_service/financial_account_v1/
// account_acceptance_test.go, FL = frontend/src/pages/financial-accounts/stories/):
//   · 28 (Account 1 Rp 100.000 — archive in the ⋯ menu disabled, "only at zero" beside it) — checked cheaper (frontend, FL Actions.stories.tsx "Archive at zero"; the server's refusal above zero: FA TestAccountAcceptance_25_ArchiveRefusedAboveZero)
//   · 26 as selling:admin, warehouse:owner, warehouse:admin — the doc's unittest 27, FA
//     TestAccountAcceptance_24_ArchiveAtZero (every owner/admin)
//
// The ground (root, once): a selling team of its own, its owner, and in it BCA Tutup (Rp 100.000 → transferred to BCA
// Utama), BCA Simpanan (Rp 100.000), and an unknown account made by a withdrawal pushed for a
// shop that names no account.

const PASSWORD = "e2e-acct-archive-pass-1";
// A username is lowercase letters and digits only.
const USERNAME = `e2eacarchsown${SUFFIX}`;
const TEAM_NAME = `E2E Akun Arsip sown ${SUFFIX}`;
// At most 10 characters: "AV1", the 6-digit SUFFIX.
const TEAM_CODE = `AV1${SUFFIX}`;
// Ten digits, like a BCA number: "33", the SUFFIX, the account's digit, "1". Unique app-wide
// (a-real-account-is-recorded-once) — no other spec's numbers start "33".
const number = (tag: number) => `33${SUFFIX}${tag}1`;
// A shop id no shop has: its withdrawal makes the team an unknown account (a-shop-with-no-account-gets-an-unknown-one).
const ORPHAN_SHOP = String(9_000_000 + Number(SUFFIX.slice(-5)) * 10 + 1);

const CLOSING = "BCA Tutup";
const MAIN = "BCA Utama";
const SAVINGS = "BCA Simpanan";

// The case's text, verbatim from account.md with the tags removed — the marking script finds the test by it.
const C26 = "Account 1 Rp 0";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

type Accounts = { closing: string; main: string; savings: string; unknown: string };
const ground = {
  team: "",
  account: { closing: "", main: "", savings: "", unknown: "" } as Accounts,
};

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

// The accounts a FinancialAccountSelect is offered — the one feed every picker reads (useFinancialAccountOptions),
// asked with the signed-in user's own token.
async function pickerFeed(page: Page, teamId: string): Promise<string[]> {
  const res = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
    page: { page: 1, limit: 200 },
  })) as { ids?: string[] };

  return (res.ids ?? []).map(String);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const open = async (teamId: string, name: string, accountNumber: string, openingBalance: number) =>
    String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name,
          accountNumber,
          holderName: "PT Melati",
          openingBalance,
          openingOn: today(),
        })
      ).account.id,
    );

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
    name: `Akun Arsip selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  // The given — Account 1 at Rp 0: BCA Tutup, Rp 100.000 moved out to BCA Utama — at zero, with a history. Both active,
  // so the Paid from feed offers BCA Tutup before the archive and still has BCA Utama after it.
  const closing = await open(teamId, CLOSING, number(1), 100_000);
  const main = await open(teamId, MAIN, number(2), 0);
  await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountTransfer", {
    teamId,
    fromAccountId: closing,
    toAccountId: main,
    amount: 100_000,
    occurredOn: today(),
    note: `E2E closing ${SUFFIX}`,
  });
  // BCA Simpanan, a further account the pickers keep offering (the Transfer dialog's To from BCA Utama).
  const savings = await open(teamId, SAVINGS, number(3), 100_000);

  // An unknown account — a shop's withdrawal with no account named — whose "Move into" picker is another picker.
  const res = await page.request.post(`${API_URL}/event/financial-account-withdrawal/push`, {
    data: withdrawal(`e2e-acct-archive-sown-${SUFFIX}`, teamId, ORPHAN_SHOP, -50_000),
  });
  expect(res.status(), "withdrawal push for selling:owner").toBe(200);
  let unknown = "";
  await expect
    .poll(
      async () => {
        const list = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
          teamId,
          filter: { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] },
          dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
          page: { page: 1, limit: 10 },
        })) as { ids?: string[] };
        unknown = String(list.ids?.[0] ?? "");

        return unknown;
      },
      { timeout: 30_000 },
    )
    .not.toBe("");

  ground.account = { closing, main, savings, unknown };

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

// The active list read afresh AFTER the act — to reach the pickers on it; not the when.
async function gotoAccounts(page: Page) {
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);
  await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
}

// An open picker's options: `shown` are offered, `gone` is not — read once the offered ones have drawn, so an
// absence is never read off a list still loading.
async function pickerOffers(page: Page, testId: string, shown: string[], gone: string) {
  await page.getByTestId(testId).click();
  for (const id of shown) {
    await expect(page.getByTestId(`${testId}-option-${id}`)).toBeVisible();
  }
  await expect(page.getByTestId(`${testId}-option-${gone}`)).toHaveCount(0);
}

test.describe(`selling:owner wants to close an account (${C26})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C26})`, async ({ page }) => {
    const a = ground.account;
    const teamId = ground.team;
    await openMenuAccounts(page);

    // Before: the picker feed offers BCA Tutup to the owner — so its absence afterwards means something.
    expect(await pickerFeed(page, teamId)).toContain(a.closing);

    // The given on screen: BCA Tutup active, at Rp 0.
    const row = page.getByTestId(`account-row-${a.closing}`);
    await expect(row).toContainText(CLOSING);
    await expect(page.getByTestId(`account-balance-${a.closing}`)).toHaveText("Rp 0");
    await expect(page.getByTestId(`account-archived-${a.closing}`)).toHaveCount(0);

    // The WHEN's action: the row's Account actions (⋯) → Archive, then the confirm.
    await page.getByTestId(`account-actions-${a.closing}`).click();
    const item = page.getByTestId(`account-archive-${a.closing}`);
    await expect(item).toBeVisible();
    await item.click();
    const confirm = page.getByRole("alertdialog", { name: `Archive ${CLOSING}` });
    await expect(confirm).toBeVisible();
    const answered = page.waitForResponse((res: Response) =>
      res.url().endsWith("FinancialAccountService/FinancialAccountArchive"),
    );
    await confirm.getByTestId("confirm-action").click();
    expect((await answered).status()).toBe(200);
    await expect(confirm).toBeHidden();

    await test.step("then: gone from the list and every account picker, its history kept", async () => {
      // The list — read afresh: BCA Utama still there, BCA Tutup gone.
      await page.reload();
      await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
      await expect(page.getByTestId(`account-row-${a.main}`)).toBeVisible();
      await expect(page.getByTestId(`account-row-${a.closing}`)).toHaveCount(0);
      // …and the Archived view holds it, badged.
      await page.getByTestId("open-archived-accounts").click();
      await expect(page.getByTestId("financial-accounts-heading")).toHaveText("Archived Accounts");
      await expect(page.getByTestId(`account-row-${a.closing}`)).toBeVisible();
      await expect.soft(page.getByTestId(`account-archived-${a.closing}`)).toBeVisible();

      // Every picker's feed (the Paid from one too), with the owner's token: it no longer offers it.
      const all = await pickerFeed(page, teamId);
      expect(all).not.toContain(a.closing);
      expect(all).toEqual(expect.arrayContaining([a.main, a.savings]));

      // On screen — the Transfer dialog's To, from BCA Utama.
      await gotoAccounts(page);
      await page.getByTestId(`account-transfer-button-${a.main}`).click();
      await expect(page.getByTestId("transfer")).toBeVisible();
      await pickerOffers(page, "transfer-to", [a.savings], a.closing);

      // On screen — the unknown account's "Which account is this?" → Move into.
      await gotoAccounts(page);
      await page.getByTestId(`account-actions-${a.unknown}`).click();
      await page.getByTestId(`account-identify-${a.unknown}`).click();
      await expect(page.getByTestId("identify")).toBeVisible();
      await page.getByTestId("identify-move").click();
      await pickerOffers(page, "identify-into", [a.main, a.savings], a.closing);

      // Its history kept: the account's own page still opens, archived at Rp 0, with both its rows.
      await page.goto(`/financial-accounts/${a.closing}`);
      await expect(page.getByTestId("account-name-heading")).toHaveText(CLOSING);
      await expect.soft(page.getByTestId("financial-account-page")).toContainText("Archived");
      await expect(page.getByTestId("account-detail-balance")).toHaveText("Rp 0");
      const logs = page.getByTestId("account-log-table").locator('[data-testid^="account-log-row-"]');
      await expect(logs).toHaveCount(2);
      await expect(logs.filter({ hasText: "Opening balance" })).toHaveCount(1);
      await expect(logs.filter({ hasText: `To ${MAIN}` })).toHaveCount(1);
    });
  });
});
