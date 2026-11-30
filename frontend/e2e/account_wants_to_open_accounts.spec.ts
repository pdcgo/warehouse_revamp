import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "./global-setup";
import { SUFFIX, api, login } from "./restock_helpers";
import { API_URL } from "./env";

// selling:all · warehouse:all wants to know where the money is — the check behind
// docs/acceptances/financial_account/account.md, section *accounts*, when *open accounts* (givens 1–3, 7–8). One test per
// role of each team type (selling owner/admin/cs, warehouse owner/admin/staff), each signed in as a person of that
// role, opening the Akun list (/financial-accounts) of a team of the given's own: the totals and the rows are the
// WHOLE team's, so no other spec's money may sit in it.
//
//   1 (3 active accounts: bank BCA Rp 1.000.000 · wallet ShopeePay Rp 200.000 · cash Rp 50.000)
//     then: total balance Rp 1.250.000 — the Total balance card (the-total-saldo-comes-first)
//     then: bank, wallet and cash each with its own total — one card per type, asked of the server
//           (FinancialAccountOverview TYPE_TOTAL), never summed from the rows
//   2 (active bank BCA · balance −Rp 50.000) — opened at 0, then 50.000 transferred out to a cash box (below zero is
//     warned, never refused — below-zero-is-warned-never-refused)
//     then: "below zero" on its row, saying to check it against the bank — the red figure and the line under it,
//           ⚠ *Below zero · check it against the bank* (a-balance-below-zero-says-to-check-the-bank); the cash box
//           beside it, above zero, has no such line
//   3 (unknown account · Rp 300.000 withdrawn by shop Melati · Melati names no account) — settlement's withdrawal row
//     pushed to the listener's route as Pub/Sub would deliver it (a-shop-with-no-account-gets-an-unknown-one)
//     then: it says the withdrawal came before its bank was named — on the row, the account shown by the shop's name
//           with its Rp 300.000 and ⚠ *No account set yet* (the-unknown-row-warns-and-sets-from-the-menu); opened
//           from that row, its page says *A withdrawal from <shop> arrived before anyone named its bank*
//   7 (active bank BCA · operational · shop Melati withdraws into it) — BCA Terhubung, marked operational
//     (FinancialAccountOperationalSet), the shop Melati pointed at it (FinancialAccountShopSet)
//     then: operational and Melati under linked to — the row's cell under the *Linked to* heading holds the
//           *Operational* badge, then Melati's (AccountLinks, the-linked-column-shows-three-then-more), and nothing else
//   8 (active bank BCA below zero · active bank BNI below zero · active wallet ShopeePay above zero) — the two banks
//     opened at 0, then 50.000 and 70.000 transferred out of them into the ShopeePay (opened at 300.000)
//     then: bank total says 2 below zero — the Bank accounts card's line *2 accounts · 2 below zero*, in red
//           (the-accounts-page-has-no-banners), its total −Rp 120.000; the wallet's card, above zero, says none
//
// ⚠ Given 3 for a WAREHOUSE team: a warehouse owns no shop (ShopCreate is the selling team's), so no withdrawal can
// land in its accounts — the account page says so too ("a warehouse has none, so its accounts take no withdrawals").
// The warehouse roles' case is seeded by pushing the withdrawal for the warehouse team with a shop id no shop has (the
// listener does not need the shop to exist), so the screen those roles would read is the one checked. Named in the
// report for the owner.
//
// ⚠ Given 7 for a WAREHOUSE team, the same way: FinancialAccountShopSet refuses any shop id for a warehouse (it asks
// the shop of its own service), so the warehouse's "Melati" is a shop id no shop has, whose withdrawal lands an
// unknown account for it — filled in as bank BCA Terhubung (FinancialAccountIdentify: the same account, the shop's
// link kept) and marked operational. The list's *Linked to* draws the links of any team (AccountLinks), the shop then
// read `#<id>` — no shop of the team to name it by. Named in the report for the owner.
//
// The ground (root, once): ten teams — given 1, 2, 3, 7 and 8 × selling and warehouse — and a person of every role of
// each type, made in the given-1 team and added to the other four with the same role.

const PASSWORD = "e2e-acct-open-pass-1";
type Side = "selling" | "warehouse";
const SIDES: Side[] = ["selling", "warehouse"];
const ROLES: Record<Side, { given: string; role: string; key: string }[]> = {
  selling: [
    { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown" },
    { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "sadm" },
    { given: "selling:cs", role: "ROLE_SELLING_CS", key: "scs" },
  ],
  warehouse: [
    { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "wown" },
    { given: "warehouse:admin", role: "ROLE_WAREHOUSE_ADMIN", key: "wadm" },
    { given: "warehouse:staff", role: "ROLE_WAREHOUSE_STAFF", key: "wstf" },
  ],
};

// The givens' case texts, verbatim from account.md — the marking script finds the tests by them.
const C1 = "3 active accounts: bank BCA Rp 1.000.000 · wallet ShopeePay Rp 200.000 · cash Rp 50.000";
const C2 = "active bank BCA · balance −Rp 50.000";
const C3 = "unknown account · Rp 300.000 withdrawn by shop Melati · Melati names no account";
const C7 = "active bank BCA · operational · shop Melati withdraws into it";
const C8 = "active bank BCA below zero · active bank BNI below zero · active wallet ShopeePay above zero";
const GIVENS = [1, 2, 3, 7, 8] as const;
type Given = (typeof GIVENS)[number];

// A username is lowercase letters and digits only.
const username = (key: string) => `e2eacopen${key}${SUFFIX}`;
const teamName = (g: Given, s: Side) => `E2E Akun Buka ${g} ${s} ${SUFFIX}`;
// At most 10 characters: 2 letters, the given, the side's letter, the 6-digit SUFFIX. Givens 7–8 mark the selling
// side L, not S: a new code's prefix never ends in O, A or S (other specs key codes by role so).
const teamCode = (g: Given, s: Side) => `FO${g}${s === "selling" ? (g < 7 ? "S" : "L") : "W"}${SUFFIX}`;

const MELATI = `E2E Melati ${SUFFIX}`;
// A shop id no shop has, for the warehouse's case (see the ⚠ above).
const ORPHAN_SHOP = 800_000 + Number(SUFFIX.slice(-5));

// Given 7: the shop Melati of the selling team, and the warehouse's shop id no shop has (the ⚠ above) — its own range
// (other specs' orphan shops sit under 46 million).
const MELATI7 = `E2E Melati Terhubung ${SUFFIX}`;
const ORPHAN7 = String(46_000_000 + Number(SUFFIX.slice(-5)) * 10 + 7);
const linkedName = (s: Side) => `E2E BCA Terhubung ${s === "selling" ? "S" : "W"} ${SUFFIX}`;

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// Rupiah as the app prints it: "Rp 1.250.000", "−Rp 50.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;

// FinancialAccountType on the cards' test ids: WALLET 1 · BANK_ACCOUNT 2 · CASH 3 · UNKNOWN 4.
const TYPE = { wallet: 1, bank: 2, cash: 3, unknown: 4 } as const;

const ground = {
  team: {} as Record<string, string>,
  // given 2: the bank below zero and the cash box beside it, per side
  bca: {} as Record<Side, string>,
  cash: {} as Record<Side, string>,
  // given 7: BCA Terhubung, and the shop withdrawing into it, per side
  linked: {} as Record<Side, string>,
  shop7: {} as Record<Side, string>,
  // given 8: the two banks below zero and the wallet above it, per side
  g8: {} as Record<Side, { bca: string; bni: string; spay: string }>,
};
const teamOf = (g: Given, s: Side) => ground.team[`${g}${s}`];

// The account a shop withdraws into (FinancialAccountList's `shopId` — a-shop-has-one-account), asked by root.
async function accountOfShop(page: Page, teamId: string, shopId: string): Promise<string[]> {
  const list = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    filter: { shopId },
    dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
    page: { page: 1, limit: 10 },
  })) as { ids?: string[] };

  return (list.ids ?? []).map(String);
}

// Settlement's withdrawal row, as the broker pushes it to financial_account's listener route
// (financial_accounts.spec.ts's pushWithdrawal, the team a parameter).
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

  for (const g of GIVENS) {
    for (const s of SIDES) {
      const type = s === "selling" ? "TEAM_TYPE_SELLING" : "TEAM_TYPE_WAREHOUSE";
      const res = await api(page, "team.v1.TeamService/TeamCreate", {
        name: teamName(g, s),
        teamCode: teamCode(g, s),
        type,
        ownerUserId: ROOT_USER_ID,
      });
      ground.team[`${g}${s}`] = String(res.team.id);
    }
  }

  // A person of every role, in all three of the side's teams with that role.
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      const made = await api(page, "user.v1.UserService/CreateUser", {
        teamId: teamOf(1, s),
        username: username(r.key),
        password: PASSWORD,
        name: `Akun Buka ${r.given} ${SUFFIX}`,
        role: r.role,
      });
      for (const g of GIVENS.filter((x) => x !== 1)) {
        await api(page, "user.v1.UserService/TeamUserUpdate", {
          teamId: teamOf(g, s),
          add: { userId: String(made.user.id), role: r.role },
        });
      }
    }
  }

  const account = async (teamId: string, body: Record<string, unknown>) =>
    String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          holderName: "E2E",
          openingOn: today(),
          ...body,
        })
      ).account.id,
    );

  for (const s of SIDES) {
    const tag = s === "selling" ? "S" : "W";

    // given 1 — bank BCA Rp 1.000.000 · wallet ShopeePay Rp 200.000 · cash Rp 50.000.
    await account(teamOf(1, s), {
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E BCA Buka ${tag} ${SUFFIX}`,
      accountNumber: `E2E-FOPEN-1${tag}-BCA-${SUFFIX}`,
      openingBalance: 1_000_000,
    });
    await account(teamOf(1, s), {
      type: "FINANCIAL_ACCOUNT_TYPE_WALLET",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY",
      name: `E2E ShopeePay Buka ${tag} ${SUFFIX}`,
      accountNumber: `E2E-FOPEN-1${tag}-SPAY-${SUFFIX}`,
      openingBalance: 200_000,
    });
    await account(teamOf(1, s), {
      type: "FINANCIAL_ACCOUNT_TYPE_CASH",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_CASH",
      name: `E2E Kas Buka ${tag} ${SUFFIX}`,
      openingBalance: 50_000,
    });

    // given 2 — bank BCA at −Rp 50.000: opened at 0, then 50.000 moved out to a cash box.
    ground.bca[s] = await account(teamOf(2, s), {
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E BCA Minus ${tag} ${SUFFIX}`,
      accountNumber: `E2E-FOPEN-2${tag}-BCA-${SUFFIX}`,
      openingBalance: 0,
    });
    ground.cash[s] = await account(teamOf(2, s), {
      type: "FINANCIAL_ACCOUNT_TYPE_CASH",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_CASH",
      name: `E2E Kas Minus ${tag} ${SUFFIX}`,
      openingBalance: 0,
    });
    await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountTransfer", {
      teamId: teamOf(2, s),
      fromAccountId: ground.bca[s],
      toAccountId: ground.cash[s],
      amount: 50_000,
      occurredOn: today(),
      note: `E2E below zero ${SUFFIX}`,
    });
  }

  // given 3 — Rp 300.000 withdrawn by a shop that names no account: the selling team's own shop Melati; for the
  // warehouse, a shop id no shop has (the ⚠ in the header).
  const melati = String(
    (
      await api(page, "selling.v1.ShopService/ShopCreate", {
        teamId: teamOf(3, "selling"),
        name: MELATI,
        shopCode: `FOM${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  const route = `${API_URL}/event/financial-account-withdrawal/push`;
  for (const [s, shop] of [
    ["selling", melati],
    ["warehouse", String(ORPHAN_SHOP)],
  ] as const) {
    const res = await page.request.post(route, {
      data: withdrawal(`e2e-acct-open-${s}-${SUFFIX}`, teamOf(3, s), shop, -300_000),
    });
    expect(res.status(), `withdrawal push for the ${s} team`).toBe(200);
  }

  const BANK = "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT";
  const BCA = "FINANCIAL_ACCOUNT_PROVIDER_BCA";
  const operational = (teamId: string, accountId: string) =>
    api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId,
      accountId,
      operational: true,
    });

  // given 7 — active bank BCA, operational, the shop Melati withdrawing into it. Selling: BCA Terhubung opened at
  // Rp 300.000, the team's shop Melati pointed at it. Warehouse (the ⚠ in the header): the shop id's Rp 300.000
  // withdrawal lands an unknown account for it, filled in as bank BCA Terhubung — the same account, its link kept.
  const melati7 = String(
    (
      await api(page, "selling.v1.ShopService/ShopCreate", {
        teamId: teamOf(7, "selling"),
        name: MELATI7,
        shopCode: `FO7M${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  ground.shop7 = { selling: melati7, warehouse: ORPHAN7 };
  ground.linked.selling = await account(teamOf(7, "selling"), {
    type: BANK,
    provider: BCA,
    name: linkedName("selling"),
    accountNumber: `E2E-FOPEN-7S-BCA-${SUFFIX}`,
    openingBalance: 300_000,
  });
  await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountShopSet", {
    teamId: teamOf(7, "selling"),
    shopId: melati7,
    accountId: ground.linked.selling,
  });
  const pushed = await page.request.post(route, {
    data: withdrawal(`e2e-acct-open-7-warehouse-${SUFFIX}`, teamOf(7, "warehouse"), ORPHAN7, -300_000),
  });
  expect(pushed.status(), "given 7's withdrawal push for the warehouse team").toBe(200);
  const landed = await accountOfShop(page, teamOf(7, "warehouse"), ORPHAN7);
  expect(landed, "given 7: the warehouse's unknown account").toHaveLength(1);
  await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountIdentify", {
    teamId: teamOf(7, "warehouse"),
    accountId: landed[0],
    fillIn: {
      type: BANK,
      provider: BCA,
      accountNumber: `E2E-FOPEN-7W-BCA-${SUFFIX}`,
      holderName: "E2E",
      name: linkedName("warehouse"),
    },
  });
  ground.linked.warehouse = landed[0];
  for (const s of SIDES) await operational(teamOf(7, s), ground.linked[s]);

  // given 8 — bank BCA and bank BNI below zero, wallet ShopeePay above it: the banks opened at 0, then 50.000 and
  // 70.000 moved out of them into the ShopeePay, opened at 300.000.
  for (const s of SIDES) {
    const tag = s === "selling" ? "S" : "W";
    const team = teamOf(8, s);
    const g8 = {
      bca: await account(team, {
        type: BANK,
        provider: BCA,
        name: `E2E BCA Minus Dua ${tag} ${SUFFIX}`,
        accountNumber: `E2E-FOPEN-8${tag}-BCA-${SUFFIX}`,
        openingBalance: 0,
      }),
      bni: await account(team, {
        type: BANK,
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BNI",
        name: `E2E BNI Minus Dua ${tag} ${SUFFIX}`,
        accountNumber: `E2E-FOPEN-8${tag}-BNI-${SUFFIX}`,
        openingBalance: 0,
      }),
      spay: await account(team, {
        type: "FINANCIAL_ACCOUNT_TYPE_WALLET",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY",
        name: `E2E ShopeePay Plus ${tag} ${SUFFIX}`,
        accountNumber: `E2E-FOPEN-8${tag}-SPAY-${SUFFIX}`,
        openingBalance: 300_000,
      }),
    };
    for (const [from, amount] of [
      [g8.bca, 50_000],
      [g8.bni, 70_000],
    ] as const) {
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountTransfer", {
        teamId: team,
        fromAccountId: from,
        toAccountId: g8.spay,
        amount,
        occurredOn: today(),
        note: `E2E two below zero ${SUFFIX}`,
      });
    }
    ground.g8[s] = g8;
  }

  await page.close();
});

// The role signs in, works in the given's team (the active team is per tab, in sessionStorage — TeamContext), and
// opens the Akun list: the WHEN.
async function openAccounts(page: Page, key: string, g: Given, s: Side) {
  await login(page, username(key), PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamOf(g, s));
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(teamName(g, s));
}

test.describe(`acct wants to know where the money is (${C1})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} open accounts (${C1})`, async ({ page }) => {
        await openAccounts(page, r.key, 1, s);

        await test.step("then: total balance Rp 1.250.000", async () => {
          await expect(page.getByTestId("account-total-team")).toContainText("Total balance");
          await expect(page.getByTestId("account-total-team-value")).toHaveText(rp(1_250_000));
          await expect.soft(page.getByTestId("account-total-team")).toContainText("3 accounts");
        });

        await test.step("then: bank, wallet and cash each with its own total", async () => {
          const cards = [
            { type: TYPE.bank, label: "Bank accounts", total: 1_000_000 },
            { type: TYPE.wallet, label: "Digital wallets", total: 200_000 },
            { type: TYPE.cash, label: "Cash", total: 50_000 },
          ];
          for (const c of cards) {
            const card = page.getByTestId(`account-total-${c.type}`);
            await expect.soft(card).toContainText(c.label);
            await expect.soft(card).toContainText("1 account");
            await expect.soft(page.getByTestId(`account-total-${c.type}-value`)).toHaveText(rp(c.total));
          }
          // No unknown account in this team, so no Other card.
          await expect.soft(page.getByTestId(`account-total-${TYPE.unknown}`)).toHaveCount(0);
          // The three rows below, one per account.
          await expect
            .soft(page.getByTestId("financial-accounts-table").locator('[data-testid^="account-row-"]'))
            .toHaveCount(3);
        });
      });
    }
  }
});

test.describe(`acct wants to know where the money is (${C2})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} open accounts (${C2})`, async ({ page }) => {
        await openAccounts(page, r.key, 2, s);

        await test.step('then: "below zero" on its row, saying to check it against the bank', async () => {
          const bca = ground.bca[s];
          const row = page.getByTestId(`account-row-${bca}`);
          await expect(row).toBeVisible();
          const balance = row.getByTestId(`account-balance-${bca}`);
          await expect(balance).toContainText(rp(-50_000));
          await expect.soft(balance).toHaveAttribute("data-below-zero", /.*/);
          await expect(row.getByTestId(`account-balance-${bca}-below-zero`)).toHaveText(
            "Below zero · check it against the bank",
          );

          // The cash box beside it holds +50.000: no warning on its row.
          const cash = ground.cash[s];
          await expect.soft(page.getByTestId(`account-balance-${cash}`)).toHaveText(rp(50_000));
          await expect.soft(page.getByTestId(`account-balance-${cash}-below-zero`)).toHaveCount(0);

          // The bank card counts it on its line, in red (the-accounts-page-has-no-banners).
          await expect.soft(page.getByTestId(`account-total-${TYPE.bank}-below-zero`)).toContainText("1 below zero");
        });
      });
    }
  }
});

test.describe(`acct wants to know where the money is (${C3})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} open accounts (${C3})`, async ({ page }) => {
        await openAccounts(page, r.key, 3, s);

        await test.step("then: it says the withdrawal came before its bank was named", async () => {
          // Shown by the shop whose withdrawal it holds (the-unknown-account-reads-lainnya). A warehouse holds no
          // shop to name it by, so its row keeps the stored name, prefix dropped.
          const shown = s === "selling" ? MELATI : `shop #${ORPHAN_SHOP}`;
          const rows = page.getByTestId("financial-accounts-table").locator('[data-testid^="account-row-"]');
          await expect(rows).toHaveCount(1);
          const row = rows.filter({ hasText: shown });
          await expect(row).toHaveCount(1);
          await expect.soft(row.locator('[data-testid^="account-balance-"]').first()).toHaveText(rp(300_000));
          await expect(row.locator('[data-testid^="account-not-set-"]')).toHaveText("No account set yet");
          await expect.soft(row).toContainText("Other");

          // Opened from its row (the name in its first cell — the shop's badge in the Shops cell reads the same), the
          // account's page says why it exists.
          await row.locator("td").first().getByText(shown, { exact: true }).click();
          await expect(page.getByTestId("financial-account-page")).toBeVisible();
          const from = s === "selling" ? MELATI : `#${ORPHAN_SHOP}`;
          await expect(page.getByTestId("account-unknown-explained")).toContainText(
            `A withdrawal from ${from} arrived before anyone named its bank`,
          );
        });
      });
    }
  }
});

const rowsOf = (page: Page) =>
  page.getByTestId("financial-accounts-table").locator('[data-testid^="account-row-"]');

test.describe(`acct wants to know where the money is (${C7})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} open accounts (${C7})`, async ({ page }) => {
        await openAccounts(page, r.key, 7, s);
        const id = ground.linked[s];
        const shop = ground.shop7[s];
        // Melati by its name; the warehouse's shop id, which no shop has, as `#<id>` (the ⚠ in the header).
        const melati = s === "selling" ? MELATI7 : `#${ORPHAN7}`;

        // The given on its row: the team's one account, bank BCA Terhubung.
        await expect(rowsOf(page)).toHaveCount(1);
        const row = page.getByTestId(`account-row-${id}`);
        await expect(row).toContainText(linkedName(s));
        await expect.soft(row).toContainText("BCA");

        await test.step("then: operational and Melati under linked to", async () => {
          // The cell under the Linked to heading — found by the heading's place in the table's head.
          const heads = await page
            .getByTestId("financial-accounts-table")
            .locator("thead th")
            .evaluateAll((ths) => ths.map((th) => (th.textContent ?? "").trim()));
          const col = heads.indexOf("Linked to");
          expect(col, `the Linked to heading among: ${heads.join(" | ")}`).toBeGreaterThanOrEqual(0);
          const cell = row.locator(":scope > td").nth(col);
          await expect(cell.getByTestId(`account-operational-${id}`)).toHaveText("Operational");
          await expect(cell.getByTestId(`account-shop-${id}-${shop}`)).toHaveText(melati);
          // Operational first, then the shop — and nothing else linked.
          await expect.soft(cell.locator('[data-testid^="account-"]')).toHaveText(["Operational", melati]);
        });
      });
    }
  }
});

test.describe(`acct wants to know where the money is (${C8})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} open accounts (${C8})`, async ({ page }) => {
        await openAccounts(page, r.key, 8, s);
        const a = ground.g8[s];

        // The given on the rows: BCA and BNI below zero, ShopeePay above it.
        await expect(rowsOf(page)).toHaveCount(3);
        await expect(page.getByTestId(`account-balance-${a.bca}`)).toContainText(rp(-50_000));
        await expect(page.getByTestId(`account-balance-${a.bni}`)).toContainText(rp(-70_000));
        await expect(page.getByTestId(`account-balance-${a.spay}`)).toHaveText(rp(420_000));

        await test.step("then: bank total says 2 below zero", async () => {
          const bank = page.getByTestId(`account-total-${TYPE.bank}`);
          await expect(bank).toContainText("Bank accounts");
          await expect(page.getByTestId(`account-total-${TYPE.bank}-below-zero`)).toContainText("2 below zero");
          await expect.soft(bank).toContainText("2 accounts · 2 below zero");
          await expect.soft(page.getByTestId(`account-total-${TYPE.bank}-value`)).toHaveText(rp(-120_000));
          // The wallet's card, above zero, says none.
          await expect.soft(page.getByTestId(`account-total-${TYPE.wallet}-value`)).toHaveText(rp(420_000));
          await expect.soft(page.getByTestId(`account-total-${TYPE.wallet}-below-zero`)).toHaveCount(0);
        });
      });
    }
  }
});
