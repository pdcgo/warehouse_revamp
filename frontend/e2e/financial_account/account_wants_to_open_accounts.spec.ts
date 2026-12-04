import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { API_URL } from "../env";

// selling:owner wants to know where the money is — the e2e tests of docs/acceptances/financial_account/account.md,
// section *accounts*: test ids 1, 3, 5, 10 and 12, each when *open menu Accounts ▸ Accounts* — the side menu's
// Accounts group, then its Accounts item (never the address typed in). The section's other ids are `unittest`s on the
// RPC, not here.
//
// The rule since 2026-11-30 (owner — docs/acceptances/guide.md *e2e-tests-one-role*, *the-seed-comes-before-the-givens*):
// an e2e test runs as ONE role, the example its given names (selling:owner) — every role's check moved to Go
// unittests on the RPC; a filter has no e2e (search, type, archived, operational only and shop are unittests 7–9,
// 14–15); and every given starts from the file's `## seed`, its items named by number, never made-up names.
//
// The seed, once per test id, in a team of its own (the totals and the rows are the WHOLE team's): team Selling 1 with
// its owner — the person signed in —, Shop 1 and Shop 2, Account 1 bank BCA · Account 2 bank BNI · Account 3 wallet
// ShopeePay · Account 4 cash, every account opened at Rp 0; the case then adds only what differs. The seed's admin,
// cs and Warehouse 1 are no role of these tests, so they are not made. The names are the seed's verbatim: a team's
// and a shop's name may repeat in the database, an account's only within its team. The codes, the account numbers
// (one real account, one row, across every team) and the usernames carry SUFFIX.
//
//   1 (Account 1 Rp 1.000.000 · Account 3 Rp 200.000 · Account 4 Rp 50.000) — each figure put in as capital
//     then: total balance Rp 1.250.000 — the Total balance card (the-total-saldo-comes-first)
//     then: bank, wallet and cash each with its own total — one card per type, asked of the server
//           (FinancialAccountOverview TYPE_TOTAL), never summed from the rows: bank Rp 1.000.000 over 2 accounts
//           (Account 2 stays at Rp 0), wallet Rp 200.000, cash Rp 50.000, and no Other card
//   3 (Account 1 −Rp 50.000) — 50.000 taken out of it as capital (below zero is warned, never refused —
//     below-zero-is-warned-never-refused)
//     then: "below zero" on its row, saying to check it against the bank — the red figure and the line under it,
//           ⚠ *Below zero · check it against the bank* (a-balance-below-zero-says-to-check-the-bank); Accounts 2–4,
//           at Rp 0, have no such line
//   5 (Shop 1 names no account · Rp 300.000 withdrawn by Shop 1 · unknown account, created by system in withdrawal) —
//     settlement's withdrawal row pushed to the listener's route as Pub/Sub would deliver it
//     (a-shop-with-no-account-gets-an-unknown-one)
//     then: it says the withdrawal came before its bank was named — on the row, the account shown by the shop's name
//           with its Rp 300.000 and ⚠ *No account set yet* (the-unknown-row-warns-and-sets-from-the-menu); opened
//           from that row, its page says *A withdrawal from Shop 1 arrived before anyone named its bank*
//   10 (Account 1 operational · Shop 1 withdraws into it) — Account 1 marked operational
//      (FinancialAccountOperationalSet — the API keeps it until #248), Shop 1 pointed at it (FinancialAccountShopSet)
//      then: operational and Shop 1 under linked to — Account 1's cell under the *Linked to* heading holds the
//            *Operational* badge, then Shop 1's (AccountLinks, the-linked-column-shows-three-then-more), and nothing else
//      ⚠ A CONFLICT since #247: docs/business/financial_account/context_decision.md#any-active-account-pays (owner,
//      2026-12-04) dropped the operational mark, and the Operational badge with it. The then is its own test, a
//      `test.fail(true, "conflict: any-active-account-pays — …")` dying in its `then:` step on the missing badge; what
//      IS drawn — Shop 1 alone under Linked to — is the `regression: … (#247)` describe after it (same seat, read-only).
//   12 (Account 1 below zero · Account 2 below zero · Account 3 above zero) — 50.000 and 70.000 moved out of
//      Account 1 and Account 2 into Account 3
//      then: bank total says 2 below zero — the Bank accounts card's line *2 accounts · 2 below zero*, in red
//            (the-accounts-page-has-no-banners), its total −Rp 120.000; the wallet's card, above zero, says none

const PASSWORD = "e2e-acct-open-pass-1";

// The e2e tests of the section, by their id in account.md.
const TESTS = [1, 3, 5, 10, 12] as const;
type Id = (typeof TESTS)[number];

// The cases' texts, verbatim from account.md with the tags removed — the marking script finds the tests by them.
const C1 = "Account 1 Rp 1.000.000 · Account 3 Rp 200.000 · Account 4 Rp 50.000";
const C3 = "Account 1 −Rp 50.000";
const C5 = "Shop 1 names no account · Rp 300.000 withdrawn by Shop 1 · unknown account, created by system in withdrawal";
const C10 = "Account 1 operational · Shop 1 withdraws into it";
const C12 = "Account 1 below zero · Account 2 below zero · Account 3 above zero";

// The seed (account.md, `## seed`).
const TEAM = "Selling 1";
const SHOPS = ["Shop 1", "Shop 2"] as const;
type ShopName = (typeof SHOPS)[number];
const ACCOUNTS = [
  { name: "Account 1", type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT", provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA" },
  { name: "Account 2", type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT", provider: "FINANCIAL_ACCOUNT_PROVIDER_BNI" },
  { name: "Account 3", type: "FINANCIAL_ACCOUNT_TYPE_WALLET", provider: "FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY" },
  { name: "Account 4", type: "FINANCIAL_ACCOUNT_TYPE_CASH", provider: "FINANCIAL_ACCOUNT_PROVIDER_CASH" },
] as const;
type AccountName = (typeof ACCOUNTS)[number]["name"];

const pad = (id: Id) => String(id).padStart(2, "0");
// A username is lowercase letters and digits only.
const username = (id: Id) => `e2eacopen${pad(id)}${SUFFIX}`;
// At most 10 characters: "FO", the id in two digits, the 6-digit SUFFIX.
const teamCode = (id: Id) => `FO${pad(id)}${SUFFIX}`;

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// Rupiah as the app prints it: "Rp 1.250.000", "−Rp 50.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;

// FinancialAccountType on the cards' test ids: WALLET 1 · BANK_ACCOUNT 2 · CASH 3 · UNKNOWN 4.
const TYPE = { wallet: 1, bank: 2, cash: 3, unknown: 4 } as const;

type Seeded = { team: string; shop: Record<ShopName, string>; account: Record<AccountName, string> };
const ground = {} as Record<Id, Seeded>;

// Settlement's withdrawal row, as the broker pushes it to financial_account's listener route
// (account_selling_wants_to_manage_accounts.spec.ts's pushWithdrawal, the team a parameter).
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

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  const accounts = (method: string, body: Record<string, unknown>) =>
    api(page, `financial_account.v1.FinancialAccountService/${method}`, body);

  // The seed, once per test id: the team, its owner, its two shops and its four accounts at Rp 0.
  for (const id of TESTS) {
    const team = String(
      (
        await api(page, "team.v1.TeamService/TeamCreate", {
          name: TEAM,
          teamCode: teamCode(id),
          type: "TEAM_TYPE_SELLING",
          ownerUserId: ROOT_USER_ID,
        })
      ).team.id,
    );
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: team,
      username: username(id),
      password: PASSWORD,
      name: `Owner ${pad(id)} ${SUFFIX}`,
      role: "ROLE_SELLING_OWNER",
    });

    const shop = {} as Record<ShopName, string>;
    for (const [i, name] of SHOPS.entries()) {
      shop[name] = String(
        (
          await api(page, "selling.v1.ShopService/ShopCreate", {
            teamId: team,
            name,
            shopCode: `FO${pad(id)}S${i + 1}${SUFFIX}`,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
    }

    const account = {} as Record<AccountName, string>;
    for (const [i, a] of ACCOUNTS.entries()) {
      account[a.name] = String(
        (
          await accounts("FinancialAccountCreate", {
            teamId: team,
            type: a.type,
            provider: a.provider,
            name: a.name,
            // Unique app-wide per provider (a-real-account-is-recorded-once); a cash box carries none.
            ...(a.type === "FINANCIAL_ACCOUNT_TYPE_CASH" ? {} : { accountNumber: `E2E-FOPEN-${pad(id)}-A${i + 1}-${SUFFIX}` }),
            openingBalance: 0,
            openingOn: today(),
          })
        ).account.id,
      );
    }

    ground[id] = { team, shop, account };
  }

  const capital = (id: Id, name: AccountName, direction: "IN" | "OUT", amount: number) =>
    accounts("FinancialAccountCapital", {
      teamId: ground[id].team,
      accountId: ground[id].account[name],
      direction: `CAPITAL_DIRECTION_${direction}`,
      amount,
      occurredOn: today(),
      note: `E2E open accounts ${id} ${SUFFIX}`,
    });

  // 1 — Account 1 Rp 1.000.000 · Account 3 Rp 200.000 · Account 4 Rp 50.000, each put in as capital.
  await capital(1, "Account 1", "IN", 1_000_000);
  await capital(1, "Account 3", "IN", 200_000);
  await capital(1, "Account 4", "IN", 50_000);

  // 3 — Account 1 at −Rp 50.000: 50.000 taken out of it as capital.
  await capital(3, "Account 1", "OUT", 50_000);

  // 5 — Rp 300.000 withdrawn by Shop 1, which names no account.
  const pushed = await page.request.post(`${API_URL}/event/financial-account-withdrawal/push`, {
    data: withdrawal(`e2e-acct-open-5-${SUFFIX}`, ground[5].team, ground[5].shop["Shop 1"], -300_000),
  });
  expect(pushed.status(), "withdrawal push for Shop 1").toBe(200);

  // 10 — Account 1 operational, Shop 1 withdrawing into it.
  await accounts("FinancialAccountShopSet", {
    teamId: ground[10].team,
    shopId: ground[10].shop["Shop 1"],
    accountId: ground[10].account["Account 1"],
  });
  await accounts("FinancialAccountOperationalSet", {
    teamId: ground[10].team,
    accountId: ground[10].account["Account 1"],
    operational: true,
  });

  // 12 — Account 1 and Account 2 below zero, Account 3 above it: 50.000 and 70.000 moved out of the two banks into it.
  for (const [from, amount] of [
    ["Account 1", 50_000],
    ["Account 2", 70_000],
  ] as const) {
    await accounts("FinancialAccountTransfer", {
      teamId: ground[12].team,
      fromAccountId: ground[12].account[from],
      toAccountId: ground[12].account["Account 3"],
      amount,
      occurredOn: today(),
      note: `E2E two below zero ${SUFFIX}`,
    });
  }

  await page.close();
});

// The owner signs in, works in the test's team (the active team is per tab, in sessionStorage — TeamContext), and
// opens the list as a person does — the WHEN, open menu Accounts ▸ Accounts: the sidebar's Accounts group, then its
// Accounts item (the group's children stay mounted while it is shut, hidden — open it first).
async function openMenuAccounts(page: Page, id: Id) {
  await login(page, username(id), PASSWORD);
  await page.evaluate((team) => window.sessionStorage.setItem("warehouse_revamp.team", team), ground[id].team);
  await page.goto("/");
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM);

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

const rowsOf = (page: Page) =>
  page.getByTestId("financial-accounts-table").locator('[data-testid^="account-row-"]');

test.describe(`selling:owner wants to know where the money is (${C1})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C1})`, async ({ page }) => {
    await openMenuAccounts(page, 1);

    await test.step("then: total balance Rp 1.250.000", async () => {
      await expect(page.getByTestId("account-total-team")).toContainText("Total balance");
      await expect(page.getByTestId("account-total-team-value")).toHaveText(rp(1_250_000));
      await expect.soft(page.getByTestId("account-total-team")).toContainText("4 accounts");
    });

    await test.step("then: bank, wallet and cash each with its own total", async () => {
      const cards = [
        { type: TYPE.bank, label: "Bank accounts", count: "2 accounts", total: 1_000_000 },
        { type: TYPE.wallet, label: "Digital wallets", count: "1 account", total: 200_000 },
        { type: TYPE.cash, label: "Cash", count: "1 account", total: 50_000 },
      ];
      for (const c of cards) {
        const card = page.getByTestId(`account-total-${c.type}`);
        await expect.soft(card).toContainText(c.label);
        await expect.soft(card).toContainText(c.count);
        await expect.soft(page.getByTestId(`account-total-${c.type}-value`)).toHaveText(rp(c.total));
      }
      // No unknown account in this team, so no Other card.
      await expect.soft(page.getByTestId(`account-total-${TYPE.unknown}`)).toHaveCount(0);
    });
  });
});

test.describe(`selling:owner wants to know where the money is (${C3})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C3})`, async ({ page }) => {
    await openMenuAccounts(page, 3);

    await test.step('then: "below zero" on its row, saying to check it against the bank', async () => {
      const a = ground[3].account;
      const row = page.getByTestId(`account-row-${a["Account 1"]}`);
      await expect(row).toContainText("Account 1");
      const balance = row.getByTestId(`account-balance-${a["Account 1"]}`);
      await expect(balance).toContainText(rp(-50_000));
      await expect.soft(balance).toHaveAttribute("data-below-zero", /.*/);
      await expect(row.getByTestId(`account-balance-${a["Account 1"]}-below-zero`)).toHaveText(
        "Below zero · check it against the bank",
      );

      // The seed's other accounts beside it, at Rp 0: drawn, with no such line.
      for (const name of ["Account 2", "Account 3", "Account 4"] as const) {
        await expect.soft(page.getByTestId(`account-row-${a[name]}`)).toContainText(name);
        await expect.soft(page.getByTestId(`account-balance-${a[name]}-below-zero`)).toHaveCount(0);
      }
    });
  });
});

test.describe(`selling:owner wants to know where the money is (${C5})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C5})`, async ({ page }) => {
    await openMenuAccounts(page, 5);

    await test.step("then: it says the withdrawal came before its bank was named", async () => {
      // The seed's four accounts and the one the withdrawal made, shown by its shop's name
      // (the-unknown-account-reads-lainnya).
      const rows = rowsOf(page);
      await expect(rows).toHaveCount(5);
      const row = rows.filter({ hasText: "Shop 1" });
      await expect(row).toHaveCount(1);
      await expect.soft(row.locator('[data-testid^="account-balance-"]').first()).toHaveText(rp(300_000));
      await expect(row.locator('[data-testid^="account-not-set-"]')).toHaveText("No account set yet");
      await expect.soft(row).toContainText("Other");

      // Opened from its row (the name in its first cell — the shop's badge under Linked to reads the same), the
      // account's page says why it exists.
      await row.locator("td").first().getByText("Shop 1", { exact: true }).click();
      await expect(page.getByTestId("financial-account-page")).toBeVisible();
      await expect(page.getByTestId("account-unknown-explained")).toContainText(
        "A withdrawal from Shop 1 arrived before anyone named its bank",
      );
    });
  });
});

// The cell of Account 1's row (seed 10) under the Linked to heading — found by the heading's place in the table's head.
async function linkedToCell(page: Page) {
  const id = ground[10].account["Account 1"];
  const row = page.getByTestId(`account-row-${id}`);
  await expect(row).toContainText("Account 1");
  const heads = await page
    .getByTestId("financial-accounts-table")
    .locator("thead th")
    .evaluateAll((ths) => ths.map((th) => (th.textContent ?? "").trim()));
  const col = heads.indexOf("Linked to");
  expect(col, `the Linked to heading among: ${heads.join(" | ")}`).toBeGreaterThanOrEqual(0);

  return row.locator(":scope > td").nth(col);
}

// CONFLICT — given 10's then, as written, against the owner's later decision (any-active-account-pays, #247).
test.describe(`selling:owner wants to know where the money is (${C10})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C10})`, async ({ page }) => {
    await openMenuAccounts(page, 10);
    const id = ground[10].account["Account 1"];
    const shop = ground[10].shop["Shop 1"];
    const cell = await linkedToCell(page);
    test.fail(
      true,
      "conflict: any-active-account-pays (owner, 2026-12-04, #247) — the operational mark is dropped, and the Operational badge with it: Account 1's Linked to cell holds Shop 1 alone; account.md given 10's then is the owner's / hfrada's to reword",
    );

    await test.step("then: operational and Shop 1 under linked to", async () => {
      await expect(cell.getByTestId(`account-operational-${id}`)).toHaveText("Operational");
      await expect(cell.getByTestId(`account-shop-${id}-${shop}`)).toHaveText("Shop 1");
      // Operational first, then the shop — and nothing else linked.
      await expect.soft(cell.locator('[data-testid^="account-"]')).toHaveText(["Operational", "Shop 1"]);
    });
  });
});

// What #247 built on given 10's seat (any-active-account-pays): Account 1, still marked in the API (until #248), draws
// no Operational badge — its Linked to cell holds Shop 1 and nothing else. No given's case in the titles.
test.describe("regression: the Linked to column holds the shops alone (#247)", () => {
  test("regression: selling:owner opens Accounts ▸ Accounts — Account 1's Linked to cell (#247)", async ({ page }) => {
    await openMenuAccounts(page, 10);
    const id = ground[10].account["Account 1"];
    const shop = ground[10].shop["Shop 1"];

    await test.step("regression: Shop 1 under Linked to, no Operational badge (#247)", async () => {
      const cell = await linkedToCell(page);
      await expect(cell.getByTestId(`account-shop-${id}-${shop}`)).toHaveText("Shop 1");
      await expect(cell.locator('[data-testid^="account-"]')).toHaveText(["Shop 1"]);
      await expect(page.getByTestId(`account-operational-${id}`)).toHaveCount(0);
      await expect(cell).not.toContainText("Operational");
    });
  });
});

test.describe(`selling:owner wants to know where the money is (${C12})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C12})`, async ({ page }) => {
    await openMenuAccounts(page, 12);

    await test.step("then: bank total says 2 below zero", async () => {
      // The two the card counts: Account 1 and Account 2 below zero, Account 3 above it.
      const a = ground[12].account;
      await expect(page.getByTestId(`account-balance-${a["Account 1"]}`)).toContainText(rp(-50_000));
      await expect(page.getByTestId(`account-balance-${a["Account 2"]}`)).toContainText(rp(-70_000));
      await expect(page.getByTestId(`account-balance-${a["Account 3"]}`)).toHaveText(rp(120_000));

      const bank = page.getByTestId(`account-total-${TYPE.bank}`);
      await expect(bank).toContainText("Bank accounts");
      await expect(page.getByTestId(`account-total-${TYPE.bank}-below-zero`)).toContainText("2 below zero");
      await expect.soft(bank).toContainText("2 accounts · 2 below zero");
      await expect.soft(page.getByTestId(`account-total-${TYPE.bank}-value`)).toHaveText(rp(-120_000));
      // The wallet's card, above zero, says none.
      await expect.soft(page.getByTestId(`account-total-${TYPE.wallet}-value`)).toHaveText(rp(120_000));
      await expect.soft(page.getByTestId(`account-total-${TYPE.wallet}-below-zero`)).toHaveCount(0);
    });
  });
});
