import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "./global-setup";
import { SUFFIX, api, login } from "./restock_helpers";
import { API_URL } from "./env";

// selling:all · warehouse:all wants to know where the money is — the check behind
// docs/acceptances/financial_account/account.md, section *accounts*, when *filter accounts* (givens 4–6, 9–10). One test per
// role of each team type (selling owner/admin/cs, warehouse owner/admin/staff), each signed in as a person of that
// role, narrowing the Akun list (/financial-accounts) of a team of the given's own: the list is the WHOLE team's, so
// no other spec's account may sit in it.
//
//   4 (active bank BCA and wallet ShopeePay · search "BCA") — the search box (`account-search`); the server matches
//     the name, the holder and the number (FinancialAccountList's `q`)
//     then: only matching accounts listed — the BCA row alone, ShopeePay gone, both listed before the search
//   5 (active bank BCA, wallet ShopeePay and cash · type: digital wallet) — the type is a TAB row over the table
//     (the-accounts-type-is-a-tab-row), the wallet tab `account-type-tab-1`
//     then: only wallets listed — the ShopeePay row alone, BCA and the cash box gone, all three listed before
//   6 (1 active and 1 archived account · archive opened) — the Archive button turns the same screen into the archived
//     list (the-archive-is-its-own-view), the server listing the archived alone (`archivedOnly`)
//     then: only archived accounts listed — the archived account alone, badged Archived, the active one gone; on the
//           active list before, the other way round
//   9 (active bank BCA operational · active bank BNI not operational · operational only) — the Filter panel's
//     *Operational only* box (`account-options-trigger` → `account-operational-only`, the server's `operationalOnly`)
//     then: only BCA listed — the BCA row alone, BNI gone; both listed before, the Operational badge on BCA's alone
//   10 (shop Melati withdraws into active bank BCA · shop Kenanga into active bank BNI · shop: Melati) — the shop
//     filter (`account-shop-filter`, *All shops*, the server's `shopId`: the account the shop withdraws into)
//     then: only BCA listed — the BCA row alone, BNI gone; both listed before, each with its shop's badge
//
// Each then also waits for the list's answer to the narrowed question (the request body carrying the filter), so the
// rows read are the server's narrowing, not the old page's.
//
// ⚠ CONFLICT — given 10 for a WAREHOUSE team: a warehouse team has no shop. Shops are the selling team's
// (docs/business/shop/context.md: *Manage Shop for Selling Team*; ShopCreate and ShopList are selling roles only), and
// the list draws its shop filter only where the team runs shops (financial_accounts_decision.md,
// the-accounts-list-has-every-filter-the-contract-has: *ShopSelect, Semua toko · shown only where the team runs
// shops*), so a warehouse has no Melati to pick and no filter to pick it in. The warehouse roles keep the then as their
// own `test.fail(true, "conflict: …")` test — the given seeded as for set account (each shop id's withdrawal lands an
// unknown account, filled in as BCA / BNI; FinancialAccountShopSet refuses any shop id for a warehouse), proven by
// what the warehouse's list draws (both accounts, each with its shop's `#<id>` badge), the WHEN tried on its own
// screen inside the then — and a normal `regression:` test of what IS built for them: no shop filter drawn, and the
// list narrowed by a shop id in the address (`?shop=`). Named in the report for the owner.
//
// The ground (root, once): ten teams — given 4, 5, 6, 9 and 10 × selling and warehouse — and a person of every role of
// each type, made in the given-4 team and added to the other four with the same role.

const PASSWORD = "e2e-acct-filter-pass-1";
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
const C4 = 'active bank BCA and wallet ShopeePay · search "BCA"';
const C5 = "active bank BCA, wallet ShopeePay and cash · type: digital wallet";
const C6 = "1 active and 1 archived account · archive opened";
const C9 = "active bank BCA operational · active bank BNI not operational · operational only";
const C10 = "shop Melati withdraws into active bank BCA · shop Kenanga into active bank BNI · shop: Melati";
const GIVENS = [4, 5, 6, 9, 10] as const;
type Given = (typeof GIVENS)[number];

// A username is lowercase letters and digits only.
const username = (key: string) => `e2eacfilt${key}${SUFFIX}`;
const teamName = (g: Given, s: Side) => `E2E Akun Saring ${g} ${s} ${SUFFIX}`;
// At most 10 characters: 2 letters, the given (10 as X), the side's letter, the 6-digit SUFFIX. Givens 9–10 mark the
// selling side L, not S: a new code's prefix never ends in O, A or S (other specs key codes by role so).
const teamCode = (g: Given, s: Side) =>
  `FF${g === 10 ? "X" : g}${s === "selling" ? (g < 9 ? "S" : "L") : "W"}${SUFFIX}`;

// Given 10's shops: Melati and Kenanga of the selling team; for the warehouse, shop ids no shop has (the ⚠ above) — in
// their own range (other specs' orphan shops sit under 46 million, open accounts' given 7 at 46 million).
const MELATI10 = `E2E Melati Saring ${SUFFIX}`;
const KENANGA10 = `E2E Kenanga Saring ${SUFFIX}`;
const orphan10 = (k: 1 | 2) => String(48_000_000 + Number(SUFFIX.slice(-5)) * 10 + k);

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

type Accounts = { bca: string; spay: string; cash: string; active: string; archived: string };
const ground = {
  team: {} as Record<string, string>,
  acct: { selling: {} as Accounts, warehouse: {} as Accounts } as Record<Side, Accounts>,
  name: { selling: {} as Accounts, warehouse: {} as Accounts } as Record<Side, Accounts>,
  // given 5's three, in its own team
  g5: {} as Record<Side, { bca: string; spay: string; cash: string }>,
  // given 9's operational BCA and plain BNI, per side
  g9: {} as Record<Side, { bca: string; bni: string }>,
  // given 10's BCA and BNI, and the shops withdrawing into them (Melati → BCA, Kenanga → BNI), per side
  g10: {} as Record<Side, { bca: string; bni: string; melati: string; kenanga: string }>,
};
const teamOf = (g: Given, s: Side) => ground.team[`${g}${s}`];

const bcaName = (g: 9 | 10, s: Side) => `E2E BCA ${g === 9 ? "Operasional" : "Toko"} ${s === "selling" ? "S" : "W"} ${SUFFIX}`;
const bniName = (g: 9 | 10, s: Side) => `E2E BNI ${g === 9 ? "Biasa" : "Toko"} ${s === "selling" ? "S" : "W"} ${SUFFIX}`;

// The account a shop withdraws into (FinancialAccountList's `shopId` — a-shop-has-one-account), asked with the
// signed-in user's own token.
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
        teamId: teamOf(4, s),
        username: username(r.key),
        password: PASSWORD,
        name: `Akun Saring ${r.given} ${SUFFIX}`,
        role: r.role,
      });
      for (const g of GIVENS.filter((x) => x !== 4)) {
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
    const n = ground.name[s];
    const a = ground.acct[s];
    n.bca = `E2E BCA Saring ${tag} ${SUFFIX}`;
    n.spay = `E2E ShopeePay Saring ${tag} ${SUFFIX}`;
    n.cash = `E2E Kas Saring ${tag} ${SUFFIX}`;
    n.active = `E2E BCA Aktif ${tag} ${SUFFIX}`;
    n.archived = `E2E Kas Arsip ${tag} ${SUFFIX}`;

    // given 4 — bank BCA and wallet ShopeePay. Only the BCA's name says "BCA": the wallet's name, holder and number
    // do not, so the search can only find the bank.
    a.bca = await account(teamOf(4, s), {
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: n.bca,
      accountNumber: `E2E-FFILT-4${tag}-B-${SUFFIX}`,
      openingBalance: 400_000,
    });
    a.spay = await account(teamOf(4, s), {
      type: "FINANCIAL_ACCOUNT_TYPE_WALLET",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY",
      name: n.spay,
      accountNumber: `E2E-FFILT-4${tag}-W-${SUFFIX}`,
      openingBalance: 150_000,
    });

    // given 5 — bank BCA, wallet ShopeePay and cash, in a team of its own (the ids differ from given 4's; the names are
    // the same, each team's list holding only its own).
    const g5 = {
      bca: await account(teamOf(5, s), {
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: n.bca,
        accountNumber: `E2E-FFILT-5${tag}-B-${SUFFIX}`,
        openingBalance: 400_000,
      }),
      spay: await account(teamOf(5, s), {
        type: "FINANCIAL_ACCOUNT_TYPE_WALLET",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY",
        name: n.spay,
        accountNumber: `E2E-FFILT-5${tag}-W-${SUFFIX}`,
        openingBalance: 150_000,
      }),
      cash: await account(teamOf(5, s), {
        type: "FINANCIAL_ACCOUNT_TYPE_CASH",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_CASH",
        name: n.cash,
        openingBalance: 25_000,
      }),
    };
    ground.g5[s] = g5;

    // given 6 — one active bank, and a cash box opened at zero and archived (archived only at zero —
    // an-account-is-archived-only-at-zero).
    a.active = await account(teamOf(6, s), {
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: n.active,
      accountNumber: `E2E-FFILT-6${tag}-B-${SUFFIX}`,
      openingBalance: 100_000,
    });
    a.archived = await account(teamOf(6, s), {
      type: "FINANCIAL_ACCOUNT_TYPE_CASH",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_CASH",
      name: n.archived,
      openingBalance: 0,
    });
    await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountArchive", {
      teamId: teamOf(6, s),
      accountId: a.archived,
    });
  }

  const BANK = "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT";
  const BCA = "FINANCIAL_ACCOUNT_PROVIDER_BCA";
  const BNI = "FINANCIAL_ACCOUNT_PROVIDER_BNI";

  // given 9 — bank BCA marked operational, bank BNI not.
  for (const s of SIDES) {
    const tag = s === "selling" ? "S" : "W";
    const g9 = {
      bca: await account(teamOf(9, s), {
        type: BANK,
        provider: BCA,
        name: bcaName(9, s),
        accountNumber: `E2E-FFILT-9${tag}-B-${SUFFIX}`,
        openingBalance: 200_000,
      }),
      bni: await account(teamOf(9, s), {
        type: BANK,
        provider: BNI,
        name: bniName(9, s),
        accountNumber: `E2E-FFILT-9${tag}-N-${SUFFIX}`,
        openingBalance: 100_000,
      }),
    };
    await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId: teamOf(9, s),
      accountId: g9.bca,
      operational: true,
    });
    ground.g9[s] = g9;
  }

  // given 10 — Melati withdraws into bank BCA, Kenanga into bank BNI. Selling: the team's own two shops, each
  // pointed at its bank (FinancialAccountShopSet). Warehouse (the ⚠ above): each shop id's Rp 100.000 withdrawal lands
  // an unknown account for it, filled in as the bank (FinancialAccountIdentify — the same account, its link kept).
  {
    const team = teamOf(10, "selling");
    const shop = async (name: string, code: string) =>
      String(
        (
          await api(page, "selling.v1.ShopService/ShopCreate", {
            teamId: team,
            name,
            shopCode: code,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
    const melati = await shop(MELATI10, `FFXM${SUFFIX}`);
    const kenanga = await shop(KENANGA10, `FFXK${SUFFIX}`);
    const bca = await account(team, {
      type: BANK,
      provider: BCA,
      name: bcaName(10, "selling"),
      accountNumber: `E2E-FFILT-10S-B-${SUFFIX}`,
      openingBalance: 100_000,
    });
    const bni = await account(team, {
      type: BANK,
      provider: BNI,
      name: bniName(10, "selling"),
      accountNumber: `E2E-FFILT-10S-N-${SUFFIX}`,
      openingBalance: 100_000,
    });
    for (const [shopId, accountId] of [
      [melati, bca],
      [kenanga, bni],
    ]) {
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountShopSet", {
        teamId: team,
        shopId,
        accountId,
      });
    }
    ground.g10.selling = { bca, bni, melati, kenanga };
  }
  {
    const team = teamOf(10, "warehouse");
    const landed = async (shopId: string, provider: string, name: string, number: string) => {
      const res = await page.request.post(`${API_URL}/event/financial-account-withdrawal/push`, {
        data: withdrawal(`e2e-acct-filt-10-${shopId}-${SUFFIX}`, team, shopId, -100_000),
      });
      expect(res.status(), `given 10's withdrawal push for shop #${shopId}`).toBe(200);
      const ids = await accountOfShop(page, team, shopId);
      expect(ids, `given 10: the unknown account of shop #${shopId}`).toHaveLength(1);
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountIdentify", {
        teamId: team,
        accountId: ids[0],
        fillIn: { type: BANK, provider, accountNumber: number, holderName: "E2E", name },
      });

      return ids[0];
    };
    const melati = orphan10(1);
    const kenanga = orphan10(2);
    const bca = await landed(melati, BCA, bcaName(10, "warehouse"), `E2E-FFILT-10W-B-${SUFFIX}`);
    const bni = await landed(kenanga, BNI, bniName(10, "warehouse"), `E2E-FFILT-10W-N-${SUFFIX}`);
    ground.g10.warehouse = { bca, bni, melati, kenanga };
  }

  await page.close();
});

// The role signs in, works in the given's team (the active team is per tab, in sessionStorage — TeamContext), and
// opens the Akun list — the ground before the WHEN.
async function openAccounts(page: Page, key: string, g: Given, s: Side) {
  await login(page, username(key), PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamOf(g, s));
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(teamName(g, s));
}

const rowsOf = (page: Page) =>
  page.getByTestId("financial-accounts-table").locator('[data-testid^="account-row-"]');

// The list's answer to the narrowed question: FinancialAccountList whose request carries the filter.
const listAnswer = (page: Page, has: string) =>
  page.waitForResponse(
    (r: Response) =>
      r.url().endsWith("FinancialAccountService/FinancialAccountList") &&
      (r.request().postData() ?? "").includes(has) &&
      r.ok(),
  );

test.describe(`acct wants to know where the money is (${C4})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} filter accounts (${C4})`, async ({ page }) => {
        await openAccounts(page, r.key, 4, s);
        const a = ground.acct[s];

        // Before: both accounts listed.
        await expect(rowsOf(page)).toHaveCount(2);
        await expect(page.getByTestId(`account-row-${a.bca}`)).toBeVisible();
        await expect(page.getByTestId(`account-row-${a.spay}`)).toBeVisible();

        const answered = listAnswer(page, '"q":"BCA"');
        await page.getByTestId("account-search").fill("BCA");
        await answered;

        await test.step("then: only matching accounts listed", async () => {
          await expect(rowsOf(page)).toHaveCount(1);
          await expect(page.getByTestId(`account-row-${a.bca}`)).toBeVisible();
          await expect(page.getByTestId(`account-row-${a.bca}`)).toContainText(ground.name[s].bca);
          await expect(page.getByTestId(`account-row-${a.spay}`)).toHaveCount(0);
          // The search lives in the address (a-lists-filters-live-in-the-url).
          await expect.soft(page).toHaveURL(/[?&]q=BCA(&|$)/);
        });
      });
    }
  }
});

test.describe(`acct wants to know where the money is (${C5})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} filter accounts (${C5})`, async ({ page }) => {
        await openAccounts(page, r.key, 5, s);
        const a = ground.g5[s];

        // Before: all three listed, every type.
        await expect(rowsOf(page)).toHaveCount(3);
        for (const id of [a.bca, a.spay, a.cash]) await expect(page.getByTestId(`account-row-${id}`)).toBeVisible();

        // FinancialAccountType WALLET = 1.
        const answered = listAnswer(page, '"types":["FINANCIAL_ACCOUNT_TYPE_WALLET"]');
        await page.getByTestId("account-type-tab-1").click();
        await answered;

        await test.step("then: only wallets listed", async () => {
          await expect(rowsOf(page)).toHaveCount(1);
          await expect(page.getByTestId(`account-row-${a.spay}`)).toBeVisible();
          await expect(page.getByTestId(`account-row-${a.spay}`)).toContainText(ground.name[s].spay);
          await expect(page.getByTestId(`account-row-${a.bca}`)).toHaveCount(0);
          await expect(page.getByTestId(`account-row-${a.cash}`)).toHaveCount(0);
          await expect.soft(page.getByTestId("account-type-tab-1")).toHaveAttribute("aria-selected", "true");
        });
      });
    }
  }
});

test.describe(`acct wants to know where the money is (${C6})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} filter accounts (${C6})`, async ({ page }) => {
        await openAccounts(page, r.key, 6, s);
        const a = ground.acct[s];

        // Before, on the active list: the active account alone.
        await expect(page.getByTestId(`account-row-${a.active}`)).toBeVisible();
        await expect(rowsOf(page)).toHaveCount(1);
        await expect(page.getByTestId(`account-row-${a.archived}`)).toHaveCount(0);

        const answered = listAnswer(page, '"archivedOnly":true');
        await page.getByTestId("open-archived-accounts").click();
        await answered;

        await test.step("then: only archived accounts listed", async () => {
          await expect(page.getByTestId("financial-accounts-heading")).toHaveText("Archived Accounts");
          await expect(rowsOf(page)).toHaveCount(1);
          const row = page.getByTestId(`account-row-${a.archived}`);
          await expect(row).toBeVisible();
          await expect(row).toContainText(ground.name[s].archived);
          await expect.soft(row.getByTestId(`account-archived-${a.archived}`)).toBeVisible();
          await expect(page.getByTestId(`account-row-${a.active}`)).toHaveCount(0);
          await expect.soft(page).toHaveURL(/[?&]view=archived(&|$)/);
        });
      });
    }
  }
});

test.describe(`acct wants to know where the money is (${C9})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} filter accounts (${C9})`, async ({ page }) => {
        await openAccounts(page, r.key, 9, s);
        const a = ground.g9[s];

        // Before: both listed, the Operational badge on BCA's row alone.
        await expect(rowsOf(page)).toHaveCount(2);
        await expect(page.getByTestId(`account-row-${a.bca}`)).toBeVisible();
        await expect(page.getByTestId(`account-row-${a.bni}`)).toBeVisible();
        await expect(page.getByTestId(`account-operational-${a.bca}`)).toHaveText("Operational");
        await expect(page.getByTestId(`account-operational-${a.bni}`)).toHaveCount(0);

        // The WHEN: the Filter panel → Operational only.
        await page.getByTestId("account-options-trigger").click();
        const box = page.getByTestId("account-operational-only");
        await expect(box).toContainText("Operational only");
        const answered = listAnswer(page, '"operationalOnly":true');
        await box.click();
        await answered;

        await test.step("then: only BCA listed", async () => {
          await expect(rowsOf(page)).toHaveCount(1);
          await expect(page.getByTestId(`account-row-${a.bca}`)).toBeVisible();
          await expect(page.getByTestId(`account-row-${a.bca}`)).toContainText(bcaName(9, s));
          await expect(page.getByTestId(`account-row-${a.bni}`)).toHaveCount(0);
          // The panel counts the one switch on; the filter lives in the address (a-lists-filters-live-in-the-url).
          await expect.soft(page.getByTestId("account-options-count")).toHaveText("1");
          await expect.soft(page).toHaveURL(/[?&]operational=1(&|$)/);
        });
      });
    }
  }
});

test.describe(`acct wants to know where the money is (${C10})`, () => {
  for (const r of ROLES.selling) {
    test(`${r.given} filter accounts (${C10})`, async ({ page }) => {
      await openAccounts(page, r.key, 10, "selling");
      const a = ground.g10.selling;

      // Before: both listed, each with the shop that withdraws into it.
      await expect(rowsOf(page)).toHaveCount(2);
      await expect(page.getByTestId(`account-shop-${a.bca}-${a.melati}`)).toHaveText(MELATI10);
      await expect(page.getByTestId(`account-shop-${a.bni}-${a.kenanga}`)).toHaveText(KENANGA10);

      // The WHEN: the shop filter (All shops) → Melati, once its shops have landed (pickers.ts's listLanded: the
      // field remounts the moment its list arrives).
      const filter = page.getByTestId("account-shop-filter");
      await expect.soft(filter.getByTestId("shop-select")).toHaveAttribute("placeholder", "All shops");
      await expect(filter.locator('[data-testid^="shop-select-option-"]').first()).toBeAttached();
      await filter.getByTestId("shop-select").click();
      const answered = listAnswer(page, `"shopId":"${a.melati}"`);
      await filter.getByTestId(`shop-select-option-${a.melati}`).click();
      await answered;

      await test.step("then: only BCA listed", async () => {
        await expect(rowsOf(page)).toHaveCount(1);
        await expect(page.getByTestId(`account-row-${a.bca}`)).toBeVisible();
        await expect(page.getByTestId(`account-row-${a.bca}`)).toContainText(bcaName(10, "selling"));
        await expect(page.getByTestId(`account-row-${a.bni}`)).toHaveCount(0);
        await expect.soft(page).toHaveURL(new RegExp(`[?&]shop=${a.melati}(&|$)`));
      });
    });
  }

  // The warehouse half — see the CONFLICT note at the top.
  for (const r of ROLES.warehouse) {
    test(`${r.given} filter accounts (${C10}) — a warehouse's shop filter`, async ({ page }) => {
      test.fail(
        true,
        "conflict: a warehouse team has no shop — shops are the selling team's (docs/business/shop/context.md: " +
          "*Manage Shop for Selling Team*; ShopCreate and ShopList are selling roles only), and the accounts list " +
          "draws its shop filter only where the team runs shops (the-accounts-list-has-every-filter-the-contract-has) " +
          "— so a warehouse has no Melati to pick and no shop filter to pick it in",
      );
      await openAccounts(page, r.key, 10, "warehouse");
      const a = ground.g10.warehouse;

      // The given, as the warehouse's list draws it: both banks, each with its shop's link — `#<id>`, no shop of the
      // team to name it by.
      await expect(rowsOf(page)).toHaveCount(2);
      await expect(page.getByTestId(`account-shop-${a.bca}-${a.melati}`)).toHaveText(`#${a.melati}`);
      await expect(page.getByTestId(`account-shop-${a.bni}-${a.kenanga}`)).toHaveText(`#${a.kenanga}`);

      await test.step("then: only BCA listed", async () => {
        // The WHEN on the warehouse's own screen: the shop filter, which the list does not draw for a team with no
        // shops, and Melati among its options.
        const filter = page.getByTestId("account-shop-filter");
        await expect.soft(filter).toBeVisible({ timeout: 5_000 });
        if ((await filter.count()) > 0) {
          await filter.getByTestId("shop-select").click();
          await filter.getByTestId(`shop-select-option-${a.melati}`).click({ timeout: 5_000 });
        }

        await expect(rowsOf(page)).toHaveCount(1);
        await expect(page.getByTestId(`account-row-${a.bca}`)).toBeVisible();
        await expect(page.getByTestId(`account-row-${a.bni}`)).toHaveCount(0);
      });
    });

    test(`${r.given} filter accounts (${C10}) — what a warehouse's list does draw`, async ({ page }) => {
      await openAccounts(page, r.key, 10, "warehouse");
      const a = ground.g10.warehouse;

      await test.step("regression: both banks listed with their shops' links, and no shop filter drawn", async () => {
        await expect(rowsOf(page)).toHaveCount(2);
        await expect(page.getByTestId(`account-shop-${a.bca}-${a.melati}`)).toHaveText(`#${a.melati}`);
        await expect(page.getByTestId(`account-shop-${a.bni}-${a.kenanga}`)).toHaveText(`#${a.kenanga}`);
        // The strip's other filters are drawn; the shop's alone is not.
        await expect(page.getByTestId("account-search")).toBeVisible();
        await expect(page.getByTestId("account-options-trigger")).toBeVisible();
        await expect(page.getByTestId("account-shop-filter")).toHaveCount(0);
      });

      await test.step("regression: a shop id in the address narrows the list (?shop=)", async () => {
        const answered = listAnswer(page, `"shopId":"${a.melati}"`);
        await page.goto(`/financial-accounts?shop=${a.melati}`);
        await answered;
        await expect(rowsOf(page)).toHaveCount(1);
        await expect(page.getByTestId(`account-row-${a.bca}`)).toBeVisible();
        await expect(page.getByTestId(`account-row-${a.bni}`)).toHaveCount(0);
        // The contract says the same under the role's own token.
        expect(await accountOfShop(page, teamOf(10, "warehouse"), a.melati)).toEqual([a.bca]);
      });
    });
  }
});
