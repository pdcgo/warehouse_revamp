import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants a shop's withdrawals to land in an account — the e2e given 41 of
// docs/acceptances/financial_account/account.md, section *account actions*, as selling:owner (the decision
// e2e-tests-one-role), in a selling team of the owner's own (the withdrawals and the balance are the team's).
//
//   41 (Shop 1 withdraws into Account 1 · Shop 1 pointed at Account 2) — when *open menu Accounts ▸ Accounts*,
//      action *Point a Shop*
//      BCA and BCA TikTok, bank BCA accounts opened at Rp 0; Melati pointed at BCA by the contract and its first
//      withdrawal (Rp 100.000) landed there. The WHEN: the side menu's Accounts group, then its Accounts item (never
//      the address typed in), BCA TikTok's row on the list to its page, then Linked shops → Point a Shop → Melati →
//      Save.
//      then: says Shop 1 moves from Account 1 to Account 2 — the dialog, once Melati is picked: "Melati withdraws
//            into BCA now — it moves to BCA TikTok." (a-shop-has-one-account)
//      then: Shop 1 gone from Account 1 's linked shops — BCA's page says no shop withdraws into it, its row on the
//            list names no shop (BCA TikTok's names Melati); BCA keeps the earlier withdrawal's row (`regression:`)
//
// The section's other ids of this want (FA = backend/services/financial_account_service/financial_account_v1/
// account_acceptance_test.go, AD = backend/cmd/app_development/financial_account_acceptance_test.go):
//   - 40 (Shop 1 names no account yet · pointed at Account 1), unittest → FA TestAccountAcceptance_36_PointAShop
//     (+ AD TestAccountAcceptance_36_APointedShopWithdrawsThere)
//   - 42 (the repoint, selling:owner and selling:admin), unittest → FA TestAccountAcceptance_38_RepointAShop
//   - 41's middle then (the withdrawals land in Account 2 from now on) — checked cheaper (integration, AD
//     TestAccountAcceptance_39_ARepointedShopWithdrawsThere)
//
// Shop 1 = this test's shop "E2E Melati Pindah sown <SUFFIX>" · Account 1 = "BCA" (bank BCA) · Account 2 = "BCA
// TikTok" (a bank BCA here, where the doc's seed has bank BNI — the provider plays no part in the given).
//
// The ground (root, once): a selling team, its owner, Melati (Shop 1), BCA and BCA TikTok.

const PASSWORD = "e2e-acct-point-pass-1";
// The given's one role (e2e-tests-one-role).
const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown" };

// The case's text, verbatim from account.md with the tags removed — the marking script finds the test by it.
const C41 = "Shop 1 withdraws into Account 1 · Shop 1 pointed at Account 2";

// The given's two accounts: Account 1 and Account 2.
const FROM = "BCA";
const TO = "BCA TikTok";

// A username is lowercase letters and digits only.
const USERNAME = `e2eacpoint${OWNER.key}${SUFFIX}`;
const TEAM_NAME = `E2E Akun Pindah ${OWNER.key} ${SUFFIX}`;
// At most 10 characters: "APM1", the 6-digit SUFFIX — the team's code and the shop's.
const CODE = `APM1${SUFFIX}`;
const MELATI = `E2E Melati Pindah ${OWNER.key} ${SUFFIX}`;
// Ten digits, like a BCA number: "37", the SUFFIX, the account's digit (2 BCA, 3 BCA TikTok), "1". Unique app-wide
// (a-real-account-is-recorded-once) — no other spec's numbers start "37".
const number = (tag: number) => `37${SUFFIX}${tag}1`;

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// Rupiah as the app prints it: "Rp 100.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;

// The given's team, Melati, BCA and BCA TikTok.
const ground = { team: "", shop: "", from: "", to: "" };

// Settlement's withdrawal row, as the broker pushes it to financial_account's listener route
// (account_wants_to_set_account.spec.ts's withdrawal).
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

// The account a shop withdraws into, as the Point a Shop dialog asks it (useAccountOfShop) — with the signed-in
// user's own token. Empty: the shop names no account.
async function accountOfShop(page: Page, teamId: string, shopId: string): Promise<string[]> {
  const list = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    filter: { shopId, includeArchived: true },
    dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
    page: { page: 1, limit: 10 },
  })) as { ids?: string[] };

  return (list.ids ?? []).map(String);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const makeTeam = async (name: string, teamCode: string) =>
    String(
      (
        await api(page, "team.v1.TeamService/TeamCreate", {
          name,
          teamCode,
          type: "TEAM_TYPE_SELLING",
          ownerUserId: ROOT_USER_ID,
        })
      ).team.id,
    );
  const makeShop = async (teamId: string, name: string, shopCode: string) =>
    String(
      (
        await api(page, "selling.v1.ShopService/ShopCreate", {
          teamId,
          name,
          shopCode,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
  // An active bank BCA, opened at Rp 0.
  const open = async (teamId: string, name: string, accountNumber: string) =>
    String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name,
          accountNumber,
          holderName: "PT Melati",
          openingBalance: 0,
          openingOn: today(),
        })
      ).account.id,
    );

  const teamId = await makeTeam(TEAM_NAME, CODE);
  await api(page, "user.v1.UserService/CreateUser", {
    teamId,
    username: USERNAME,
    password: PASSWORD,
    name: `Akun Arahkan ${OWNER.given} ${SUFFIX}`,
    role: OWNER.role,
  });

  // BCA and BCA TikTok, and Melati (pointed at BCA in the test, through the contract, before the WHEN).
  const shop = await makeShop(teamId, MELATI, CODE);
  const from = await open(teamId, FROM, number(2));
  const to = await open(teamId, TO, number(3));
  Object.assign(ground, { team: teamId, shop, from, to });

  await page.close();
});

// The owner signs in and works in the team (the active team is per tab, in sessionStorage — TeamContext).
async function signIn(page: Page) {
  await login(page, USERNAME, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);
}

// The given's accounts: BCA's or BCA TikTok's page.
async function gotoAccount(page: Page, which: "from" | "to") {
  await page.goto(`/financial-accounts/${ground[which]}`);
  await expect(page.getByTestId("account-name-heading")).toHaveText(which === "from" ? FROM : TO);
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);
}

// The WHEN's way in, open menu Accounts ▸ Accounts: the sidebar's Accounts group, then its Accounts item (the group's
// children stay mounted while it is shut, hidden — open it first). Never the address typed in.
async function openMenuAccounts(page: Page) {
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
}

// From the list, an account's page as a person opens it: the account's name in the first cell of its row.
async function openFromRow(page: Page, which: "from" | "to") {
  const name = which === "from" ? FROM : TO;
  const row = page.getByTestId(`account-row-${ground[which]}`);
  await expect(row).toContainText(name);
  await row.locator("td").first().getByText(name, { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/financial-accounts/${ground[which]}$`));
  await expect(page.getByTestId("financial-account-page")).toBeVisible();
  await expect(page.getByTestId("account-name-heading")).toHaveText(name);
}

// An account page's balance, re-read until it reads `amount` (a withdrawal lands by event).
async function balanceReads(page: Page, amount: number) {
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(amount), { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

const logRows = (page: Page) => page.getByTestId("account-log-table").locator('[data-testid^="account-log-row-"]');

test.describe(`selling:owner wants a shop's withdrawals to land in an account (${C41})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C41})`, async ({ page }) => {
    const g = ground;
    const melati = MELATI;
    await signIn(page);

    // The given, through the contract: Melati pointed at BCA, and its first withdrawal (Rp 100.000) landed there.
    await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountShopSet", {
      teamId: g.team,
      shopId: g.shop,
      accountId: g.from,
    });
    await pushWithdrawal(page, `e2e-acct-move-${OWNER.key}-1-${SUFFIX}`, g.team, g.shop, -100_000);
    // On screen: BCA holds it, Melati on BCA's Linked shops.
    await gotoAccount(page, "from");
    await balanceReads(page, 100_000);
    await expect(page.getByTestId("account-shops")).toContainText(melati);
    await expect(page.getByTestId(`account-shop-${g.from}-${g.shop}`)).toBeVisible();
    expect(await accountOfShop(page, g.team, g.shop)).toEqual([g.from]);

    // The WHEN, open menu Accounts ▸ Accounts: the side menu to the list, BCA TikTok's row to its page (at Rp 0, no
    // shop withdrawing into it), then the action Point a Shop: Linked shops → Point a Shop → Melati → Save.
    await openMenuAccounts(page);
    await openFromRow(page, "to");
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(0));
    await expect(page.getByTestId("account-shops-none")).toBeVisible();

    await page.getByTestId("open-shop-set").click();
    const dialog = page.getByTestId("shop-set");
    await expect(dialog).toBeVisible();
    await expect.soft(dialog).toContainText(`Point a Shop at ${TO}`);
    await dialog.getByTestId("shop-select").click();
    await dialog.getByTestId(`shop-select-option-${g.shop}`).click();

    await test.step("then: says Shop 1 moves from Account 1 to Account 2", async () => {
      await expect(dialog.getByTestId("shop-set-current")).toHaveText(
        `${melati} withdraws into ${FROM} now — it moves to ${TO}.`,
      );
    });

    await expect(page.getByTestId("shop-set-save")).toBeEnabled();
    const answered = page.waitForResponse((res: Response) =>
      res.url().endsWith("FinancialAccountService/FinancialAccountShopSet"),
    );
    await page.getByTestId("shop-set-save").click();
    expect((await answered).status()).toBe(200);
    await expect(dialog).toBeHidden();
    await expect.soft(page.getByText(`${melati} withdraws into ${TO} now`)).toBeVisible();

    // A template literal, so the source holds the then's words with no escape (acceptance_coverage reads the source).
    await test.step(`then: Shop 1 gone from Account 1 's linked shops`, async () => {
      // BCA's page: no shop withdraws into it any more.
      await gotoAccount(page, "from");
      await expect(page.getByTestId("account-shops-none")).toBeVisible();
      await expect(page.getByTestId("account-shops")).not.toContainText(melati);
      await expect(page.getByTestId(`account-shop-${g.from}-${g.shop}`)).toHaveCount(0);

      // The list: BCA's row names no shop, BCA TikTok's names Melati.
      await page.goto("/financial-accounts");
      await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
      await expect(page.getByTestId(`account-row-${g.from}`)).toBeVisible();
      await expect(page.getByTestId(`account-shop-${g.to}-${g.shop}`)).toHaveText(melati);
      await expect(page.getByTestId(`account-shop-${g.from}-${g.shop}`)).toHaveCount(0);
    });

    await test.step("regression: BCA keeps Melati's earlier withdrawal", async () => {
      await gotoAccount(page, "from");
      const rows = logRows(page).filter({ hasText: "Withdrawal" });
      await expect(rows).toHaveCount(1);
      await expect(rows.filter({ hasText: `+${rp(100_000)}` })).toHaveCount(1);
    });
  });
});
