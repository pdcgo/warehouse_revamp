import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, call, root, login as tokenOf, signInAs, today } from "../shared/metric_ground";
import { expenseCardValue, inExpenseDetails } from "../shared/expense_strip";

// selling:owner wants to record the owner's capital — the e2e givens of docs/acceptances/financial_account/capital.md,
// when *add capital*, run as ONE role, selling:owner (decision e2e-tests-one-role: who may do what is proven by the Go
// tests): given 1 (Account 1 Rp 1.000.000 · add Rp 20.000.000 — its steps for the lower thens of givens 2–4 ride along)
// and given 9 (the unknown account offers no capital). One test.describe per given (its case in parentheses VERBATIM),
// one test.step("then: …") per then (acceptance_mark.py matches the literal text — a then's `<code>…</code>,` reads
// "… , …" there). A step that is no then is named `regression: …`.
// Seed words → data: Account 1 = this test's "E2E KAP BCA 1 sown <SUFFIX>" (bank BCA) · Shop 1 = shop "E2E Melati Capital <SUFFIX>".
//
// Removed, each proven by a cheaper test: the selling:admin tests of 1 and 9; given 5 (warehouse:owner) → FA
// TestCapitalAcceptance_5_WarehouseOwnerAdds (its "no Expenses line" step → account_wants_to_see_capital_on_expenses.spec.ts
// › "a warehouse team's Setor Modal stays on the account page — no line, nothing on Biaya" + expense_v1
// TestCapitalFromAccount_AWarehouseTeamsStaysOffBiaya); 6 (money moved yesterday) → FA
// TestCapitalAcceptance_6_RowOnTheDayTheMoneyMoved (its "recorded today" step → FD RowOrigin.stories.tsx › "account 44 ·
// dated yesterday, recorded today"); 7 (day tomorrow) → FD Capital.stories.tsx › "capital 7 · no day after today"; 8
// (amount Rp 0) → FA TestCapitalAcceptance_8_ZeroIsRefused; 10 (warehouse:admin) → FL Actions.stories.tsx › "Warehouse
// admin" (its server refusal → AI); 11 (selling:cs · warehouse:staff) → FD Members.stories.tsx › "capital 11 · transfer 12
// · reconcile 13 — selling CS" / "… — warehouse staff" — their server refusal stays here as its own `regression:` test.
// FA = backend/services/financial_account_service/financial_account_v1/capital_acceptance_test.go · AI =
// backend/services/user_service/access_interceptors/warehouse_admin_money_test.go ›
// TestWarehouseAdmin_HoldsEverythingButTheOwnersMoneyActs · FL / FD = frontend/src/pages/financial-accounts/stories/ ·
// frontend/src/pages/financial-account-detail/stories/.
//
// Business rules (docs/business/financial_account/context_decision.md): capital-joins-the-types (one `capital` row,
// signed by the direction picked); prive-and-deposit-on-pengeluaran-are-the-accounts-capital (on a SELLING team's account
// the act is Expenses' Deposit: one record on both pages, marked *Recorded on the account page*, the month total moving,
// Spending untouched); an unknown account takes no row by hand but a transfer out (errUnknownHandRow); selling CS and
// warehouse Staff only read (seeing-is-team-wide-moving-is-admin-and-up).
//
// THE WHEN, as the person does it: on the account's page (/financial-accounts/<id>), ⋯ (account-actions-<id>) → Add /
// Withdraw Capital (account-capital-<id>) → the dialog (`capital`): Add capital (`capital-in`), the amount
// (`capital-amount`), the day the money moved (`capital-on`, today by default), the note (`capital-note`), Save
// (`capital-save`).
//
// GROUND (beforeAll, as root, through the API from the test runner): given 1 gets a selling team of ITS OWN (the month's
// Expenses totals and the Expenses metric are the team's, so they read exactly this test's deposit) with the owner and
// Account 1 at Rp 1.000.000. One selling team (the owner, a CS, Shop 1 — its withdrawal names no account, so an unknown
// one holds its Rp 300.000; pushed to the withdrawal listener's route as Pub/Sub would deliver it) and one warehouse team
// (a Staff); the CS and the Staff a BCA of Rp 1.000.000 each, for the regression test.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-add-capital-pass-1";

type Side = "selling" | "warehouse";
type Role = { given: string; role: string; key: string; side: Side; code: string };

const SOWN: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown", side: "selling", code: "O" };
const SCS: Role = { given: "selling:cs", role: "ROLE_SELLING_CS", key: "scs", side: "selling", code: "C" };
const WSTF: Role = { given: "warehouse:staff", role: "ROLE_WAREHOUSE_STAFF", key: "wstf", side: "warehouse", code: "T" };

// The roles with no capital act — the regression test's.
const LOOKERS: Role[] = [SCS, WSTF];
const SIDES: Side[] = ["selling", "warehouse"];

// The givens' cases, verbatim from capital.md — the marking script finds the tests by them.
const C1 = `Account 1 Rp 1.000.000 · add Rp 20.000.000 · today · note "first capital"`; // givens 1 and 2
const C9 = "unknown account holding Rp 300.000 withdrawn by Shop 1 · its bank not named yet";

const NOTE = "first capital";
const ADD = 20_000_000;
const BCA_1M = 1_000_000;
const MELATI_WITHDRAWAL = 300_000;

const CAPITAL_RPC = "financial_account.v1.FinancialAccountService/FinancialAccountCapital";
const CHANGES = "metrics/financial_accounts";
const EXPENSES = "metrics/expenses";
const OTHER = 4; // ExpenseKind.OTHER — Lainnya

// A username is lowercase letters and digits only.
const username = (key: string) => `e2ekap${key}${SUFFIX}`;
const teamName = (s: Side) => `E2E Add Capital ${s} ${SUFFIX}`;
const g1TeamName = (r: Role) => `E2E Add Capital 1 ${r.key} ${SUFFIX}`;
const bcaName = (g: number | string, key: string) => `E2E KAP BCA ${g} ${key} ${SUFFIX}`;
const MELATI = `E2E Melati Capital ${SUFFIX}`;

// Rupiah as the app prints it: "Rp 21.000.000", "−Rp 20.000.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;
// A figure as Expenses and Analytic write it: a negative carries a minus before Rp (typographic or plain).
const money = (n: number) => new RegExp(`^${n < 0 ? "[-−]" : ""}Rp ${Math.abs(n).toLocaleString("id-ID").replace(/\./g, "\\.")}$`);
// proto3 JSON leaves a zero out — read it as 0.
const z = (v: number | undefined) => v ?? 0;

const ground = {
  team: {} as Record<Side, string>,
  // given 1: the owner's own team and its Account 1
  g1Team: "",
  g1Account: "",
  // given 9's, the selling team's
  unknown: "",
  // the regression test: each refused role's BCA, by its key
  bca: {} as Record<string, string>,
};
// Given 1's owner signs in as a person of its own team; everybody else as the side team's person.
const g1User = (r: Role) => username(`g1${r.key}`);

// The browser keeps Jakarta's clock, as every person using the warehouse does: the dialog pre-fills the BROWSER's day
// while the checks ask for Jakarta's today, and the e2e PC's runner is UTC (the two differ from 00:00 to 07:00 WIB).
test.use({ timezoneId: "Asia/Jakarta" });
test.describe.configure({ timeout: 150_000 });

// ── the API ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** An RPC that may be refused: its HTTP status and body, never a throw. */
async function send(token: string, method: string, body: unknown): Promise<{ status: number; text: string }> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

  return { status: res.status, text: await res.text() };
}

type LogRow = { id: string; changeType?: string; change?: number; balanceAfter?: number; description?: string; occurredAt?: string };

/** Every row of an account's statement, newest entry first, asked as `token`. */
async function rowsOf(token: string, teamId: string, accountId: string): Promise<LogRow[]> {
  const res = await call<{ items?: { log?: { mapData?: Record<string, LogRow> } }[] }>(
    token,
    "financial_account.v1.FinancialAccountService/FinancialAccountLogList",
    { teamId, filter: { accountId }, dataRequest: ["FINANCIAL_ACCOUNT_LOG_LIST_DATA_TYPE_LOG"], page: { page: 1, limit: 50 } },
  );
  const rows: LogRow[] = [];
  for (const item of res.items ?? []) rows.push(...Object.values(item.log?.mapData ?? {}));

  return rows.sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : BigInt(b.id) < BigInt(a.id) ? -1 : 0));
}

const capitalsOf = async (token: string, teamId: string, accountId: string) =>
  (await rowsOf(token, teamId, accountId)).filter((r) => r.changeType === "FINANCIAL_ACCOUNT_CHANGE_TYPE_CAPITAL");

/** The account ids of the team's list, filtered as `filter`, asked as `token`. */
async function listIds(token: string, teamId: string, filter: Record<string, unknown>): Promise<string[]> {
  const res = await call<{ ids?: string[] }>(token, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    filter,
    dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
    page: { page: 1, limit: 200 },
  });

  return (res.ids ?? []).map(String);
}

/** A BCA of the team's, opened today at `opening`. */
async function bca(teamId: string, name: string, number: string, opening: number) {
  const res = await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name,
    holderName: "E2E",
    accountNumber: number,
    openingBalance: opening,
    openingOn: today(),
  });

  return String(res.account.id);
}

// A Pub/Sub push as the broker delivers it to a listener's route.
function pushBody(eventType: string, subscription: string, event: Record<string, unknown>) {
  return {
    message: {
      data: Buffer.from(JSON.stringify(event)).toString("base64"),
      attributes: { event_type: `warehouse.events.v1.${eventType}` },
      messageId: `${String(event.eventId)}-${Date.now()}`,
    },
    subscription: `projects/warehouse-dev/subscriptions/${subscription}`,
  };
}

// Settlement's withdrawal row for `shopId` (negative there: money arriving at the account the shop withdraws into —
// here none, so an unknown one is made).
async function pushWithdrawal(eventId: string, teamId: string, shopId: string, change: number) {
  const res = await fetch(`${API_URL}/event/financial-account-withdrawal/push`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      pushBody("SettlementLogPosted", "financial-account-withdrawal", {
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
      }),
    ),
  });
  expect(res.status, `withdrawal push ${eventId}`).toBe(200);
}

// ── the ground ───────────────────────────────────────────────────────────────────────────────────────────────────────

test.beforeAll(async () => {
  test.setTimeout(300_000);

  for (const s of SIDES) {
    const team = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
      name: teamName(s),
      teamCode: s === "selling" ? `KPSL${SUFFIX}` : `KPWH${SUFFIX}`, // at most 10 characters
      type: s === "selling" ? "TEAM_TYPE_SELLING" : "TEAM_TYPE_WAREHOUSE",
      ownerUserId: ROOT_USER_ID,
    });
    const teamId = String(team.team.id);
    ground.team[s] = teamId;

    for (const r of [SOWN, ...LOOKERS].filter((x) => x.side === s)) {
      await asRoot("user.v1.UserService/CreateUser", {
        teamId,
        username: username(r.key),
        password: PASSWORD,
        name: `Capital ${r.given} ${SUFFIX}`,
        role: r.role,
      });
    }
  }

  // Given 9's unknown account: a withdrawal of the selling team's Shop 1 (shop Melati), which names no account.
  const selling = ground.team.selling;
  const shop = String(
    (
      await asRoot<{ shop: { id: string } }>("selling.v1.ShopService/ShopCreate", {
        teamId: selling,
        name: MELATI,
        shopCode: `KPM${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await pushWithdrawal(`e2e-kap-melati-selling-${SUFFIX}`, selling, shop, -MELATI_WITHDRAWAL);
  await expect
    .poll(async () => (await listIds(await root(), selling, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] }))[0] ?? "", {
      timeout: 30_000,
      message: "selling's unknown account",
    })
    .not.toBe("");
  ground.unknown = (await listIds(await root(), selling, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] }))[0]!;

  // Given 1: the owner's own team, its person, Account 1 at Rp 1.000.000.
  const g1 = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
    name: g1TeamName(SOWN),
    teamCode: `KP1${SOWN.code}${SUFFIX}`,
    type: "TEAM_TYPE_SELLING",
    ownerUserId: ROOT_USER_ID,
  });
  ground.g1Team = String(g1.team.id);
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.g1Team,
    username: g1User(SOWN),
    password: PASSWORD,
    name: `Capital 1 ${SOWN.given} ${SUFFIX}`,
    role: SOWN.role,
  });
  ground.g1Account = await bca(ground.g1Team, bcaName(1, SOWN.key), `E2E-KAP-1-${SOWN.key}-${SUFFIX}`, BCA_1M);

  // The regression test: a BCA of Rp 1.000.000 per refused role, in its side's team.
  for (const r of LOOKERS) {
    ground.bca[r.key] = await bca(ground.team[r.side], bcaName("r", r.key), `E2E-KAP-R-${r.key}-${SUFFIX}`, BCA_1M);
  }
});

// ── the screen ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Signed in as `who`, in `teamId` (named `team`), on the account's page. */
async function openAccount(page: Page, who: string, teamId: string, team: string, accountId: string) {
  await signInAs(page, who, PASSWORD, teamId);
  await page.goto(`/financial-accounts/${accountId}`);
  await expect(page.getByTestId("team-switcher")).toContainText(team);
  await expect(page.getByTestId("financial-account-page")).toBeVisible();
}

/** The account's page again, re-read until its balance reads `n`. */
async function balanceIs(page: Page, accountId: string, n: number) {
  await expect(async () => {
    await page.goto(`/financial-accounts/${accountId}`);
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(n), { timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
}

/** THE WHEN's door: ⋯ → Add / Withdraw Capital on the account's page, the dialog open. */
async function openCapital(page: Page, accountId: string): Promise<Locator> {
  await page.getByTestId(`account-actions-${accountId}`).click();
  await page.getByTestId(`account-capital-${accountId}`).click();
  const dialog = page.getByTestId("capital");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("capital-amount")).toBeVisible();

  return dialog;
}

/** Save pressed — the answer awaited (200) and the dialog closed. */
async function save(page: Page) {
  const answered = page.waitForResponse((res) => res.url().endsWith(`/warehouse.${CAPITAL_RPC}`));
  await page.getByTestId("capital-save").click();
  expect((await answered).status()).toBe(200);
  await expect(page.getByTestId("capital")).toBeHidden();
}

/** A statement row's cells: Date · Type · Description · Change · Balance. */
const cellsOf = (page: Page, logId: string) => page.getByTestId(`account-log-row-${logId}`).locator("td");

/** Expenses (/expenses), re-read until the row noted `note` has come through the event: its id. */
async function expenseRowOf(page: Page, note: string): Promise<string> {
  const rows = () => page.getByTestId("expenses-table").locator('[data-testid^="expense-row-"]').filter({ hasText: note });
  await expect(async () => {
    await page.goto("/expenses");
    await expect(rows()).toHaveCount(1, { timeout: 3_000 });
  }).toPass({ timeout: 60_000 });

  return ((await rows().getAttribute("data-testid")) ?? "").replace("expense-row-", "");
}

/** The account's ⋯ menu opened: the menu itself (the one holding `item`). */
async function openMenu(page: Page, accountId: string, item: string): Promise<Locator> {
  await page.getByTestId(`account-actions-${accountId}`).click();
  const menu = page.getByRole("menu").filter({ has: page.getByTestId(item) });
  await expect(menu).toBeVisible();

  return menu;
}

// ── 1 · a selling team: Rp 20.000.000 into Account 1 (Rp 1.000.000), today, note "first capital" ─────────────────────

test.describe(`selling:owner wants to record the owner's capital (${C1})`, () => {
  test(`selling:owner add capital (${C1})`, async ({ page }) => {
    const account = ground.g1Account;
    const teamId = ground.g1Team;
    const token = await tokenOf(g1User(SOWN), PASSWORD);

    // GIVEN — BCA at Rp 1.000.000, the team's month on Expenses still empty (the team is this test's own).
    await openAccount(page, g1User(SOWN), teamId, g1TeamName(SOWN), account);
    await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName(1, SOWN.key));
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_1M));
    await test.step("regression: before the WHEN Expenses' month reads Rp 0, its Spending Rp 0", async () => {
      // The card strip (#460, the-expenses-list-takes-the-list-shape): the Total and Spending cards of this month. No
      // Deposit line yet: the Other card reads Rp 0 and, with no type line at all, carries no Rincian › to open one.
      await page.goto("/expenses");
      await expect(page.getByTestId("expenses-empty")).toBeVisible();
      await expect(expenseCardValue(page, "total")).toHaveText(money(0));
      await expect(expenseCardValue(page, "spending")).toHaveText(money(0));
      await expect(expenseCardValue(page, OTHER)).toHaveText(money(0));
      await expect(page.getByTestId("expenses-card-other-detail")).toHaveCount(0);
      await page.goto(`/financial-accounts/${account}`);
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_1M));
    });

    // THE WHEN — Add capital, Rp 20.000.000, today (the dialog's default), the note.
    const dialog = await openCapital(page, account);
    await test.step("regression: the dialog says the act shows on Expenses too", async () => {
      await expect.soft(dialog.getByTestId("capital-on-expenses-hint")).toBeVisible();
    });
    await dialog.getByTestId("capital-in").click();
    await dialog.getByTestId("capital-amount").fill(String(ADD));
    await dialog.getByTestId("capital-note").fill(NOTE);
    await save(page);

    await test.step("then: Account 1 Rp 21.000.000", async () => {
      await balanceIs(page, account, BCA_1M + ADD);
    });

    await test.step("then: a capital row in Account 1 , with the note", async () => {
      const capitals = await capitalsOf(token, teamId, account);
      expect(capitals).toHaveLength(1);
      expect(capitals[0]!.change).toBe(ADD);
      expect(capitals[0]!.description ?? "").toContain(NOTE);
      expect(capitals[0]!.balanceAfter).toBe(BCA_1M + ADD);
      const cells = cellsOf(page, capitals[0]!.id);
      await expect(cells.nth(1)).toHaveText("Capital");
      await expect(cells.nth(2)).toContainText(NOTE);
      await expect(cells.nth(3)).toHaveText(`+${rp(ADD)}`);
    });

    let expenseId = "";
    await test.step("then: recorded on expense as deposit · owner adds capital , marked recorded on the account page", async () => {
      expenseId = await expenseRowOf(page, NOTE);
      await expect(page.getByTestId(`expense-type-${expenseId}`)).toHaveText("Other › Deposit · owner adds capital");
      await expect(page.getByTestId(`expense-origin-${expenseId}`)).toHaveText("Recorded on the account page");
      await expect.soft(page.getByTestId(`expense-mark-${expenseId}-capital`)).toBeVisible();
      await expect.soft(page.getByTestId(`expense-mark-${expenseId}-in`)).toBeVisible();
      await expect.soft(page.getByTestId(`expense-amount-${expenseId}`)).toHaveText(rp(ADD));
      await expect.soft(page.getByTestId(`expense-account-${expenseId}`)).toHaveAttribute("data-account-id", account);
    });

    await test.step("then: deposit and month total on expense decrease", async () => {
      // From Rp 0 (the GIVEN above) down by the amount: the Deposit line, the Other group and the month. Since #460
      // (the-expenses-list-takes-the-list-shape, a-breakdown-opens-from-rincian) the type line sits behind the Other
      // card's Rincian › (the dialog also holds the group's own figure); the group and the month are the Other and
      // Total cards.
      await inExpenseDetails(page, OTHER, async (dialog) => {
        const line = dialog.getByTestId("expenses-total-type-capitalDeposit");
        await expect(line).toContainText("Deposit · owner adds capital");
        await expect(line.locator(":scope > p")).toHaveText(money(-ADD));
        await expect.soft(dialog.getByTestId("expenses-breakdown-total")).toHaveText(money(-ADD));
      });
      await expect(expenseCardValue(page, "total")).toHaveText(money(-ADD));
      await expect.soft(expenseCardValue(page, OTHER)).toHaveText(money(-ADD));
    });

    await test.step("then: spending on expense unchanged", async () => {
      await expect(expenseCardValue(page, "spending")).toHaveText(money(0));
    });

    await test.step("regression: the account still holds ONE capital row — Expenses posted nothing back", async () => {
      expect((await capitalsOf(token, teamId, account)).map((c) => c.change)).toEqual([ADD]);
    });

    await test.step("then: recorded in finance analytic metric", async () => {
      // Analytic › Account changes by account over the last 7 days, narrowed to the account: its Capital column.
      await expect(async () => {
        await page.goto(`/analytic?g=account&m=${CHANGES}&r=7d&acc=${account}`);
        await expect(page.getByTestId(`analytic-cell-${account}-capital`)).toHaveText(money(ADD), { timeout: 3_000 });
      }).toPass({ timeout: 40_000 });
      await expect(page.getByTestId(`analytic-row-${account}`)).toContainText(bcaName(1, SOWN.key));
    });

    await test.step("then: recorded in expense analytic metric", async () => {
      // ExpensesMetric: the Deposit field and the month's total read the amount signed as the card shows it (minus);
      // `other` stays the group's spending (0); the #99 summary capitalIn keeps its positive figure in the answer.
      await expect(async () => {
        const answer = await call<{ metricDatas: { expensesSummary?: Record<string, number | undefined> }[] }>(
          token,
          "expense.v1.ExpenseAnalyticService/MetricData",
          {
            teamId,
            groupBy: "GROUP_TYPE_SUMMARY",
            filters: [{ dateRangeFilter: { dateMin: today(), dateMax: today() } }],
            metricIds: [EXPENSES],
          },
        );
        const head = answer.metricDatas[0]!.expensesSummary ?? {};
        expect({ capitalDeposit: z(head.capitalDeposit), total: z(head.total), other: z(head.other), capitalIn: z(head.capitalIn) }).toEqual({
          capitalDeposit: -ADD,
          total: -ADD,
          other: 0,
          capitalIn: ADD,
        });
      }).toPass({ timeout: 30_000 });

      // …and on the Analytic screen: Expenses by day, today's row — the Deposit column and the total.
      await expect(async () => {
        await page.goto(`/analytic?g=daily&m=${EXPENSES}&r=7d`);
        await expect(page.getByTestId(`analytic-cell-${today()}-capital_deposit`)).toHaveText(money(-ADD), { timeout: 5_000 });
        await expect(page.getByTestId(`analytic-cell-${today()}-total`)).toHaveText(money(-ADD), { timeout: 5_000 });
      }).toPass({ timeout: 30_000 });
    });
  });
});

// ── 9 · an unknown account (Rp 300.000 withdrawn by Shop 1, its bank not named yet) ──────────────────────────────────

test.describe(`selling:owner wants to record the owner's capital (${C9})`, () => {
  test(`selling:owner add capital (${C9})`, async ({ page }) => {
    const unknown = ground.unknown;
    const teamId = ground.team.selling;
    const token = await tokenOf(username(SOWN.key), PASSWORD);

    // The given: the selling team's unknown account, made by the withdrawal (Rp 300.000 in it), its bank not named.
    expect(await listIds(token, teamId, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] })).toContain(unknown);
    await openAccount(page, username(SOWN.key), teamId, teamName("selling"), unknown);
    await expect(page.getByTestId("account-unknown-explained")).toBeVisible();
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(MELATI_WITHDRAWAL));

    await test.step("then: no Add / Withdraw Capital on the unknown account, only Set Account, Transfer Out and Archive", async () => {
      // On the page: Transfer Out, the one button (no Match Balance — there is no statement to read).
      await expect(page.getByTestId(`account-transfer-button-${unknown}`)).toHaveText(/Transfer Out/);
      await expect(page.getByTestId(`account-reconcile-button-${unknown}`)).toHaveCount(0);
      // In its ⋯ menu: Set Account and Archive, and nothing else.
      const menu = await openMenu(page, unknown, `account-identify-${unknown}`);
      await expect(page.getByTestId(`account-identify-${unknown}`)).toBeVisible();
      await expect(page.getByTestId(`account-archive-${unknown}`)).toBeVisible();
      await expect(page.getByTestId(`account-capital-${unknown}`)).toHaveCount(0);
      await expect(menu.getByRole("menuitem")).toHaveCount(2);
      await expect(menu.getByRole("menuitem").nth(0)).toContainText("Set Account");
      await expect(menu.getByRole("menuitem").nth(1)).toContainText("Archive");
      await page.keyboard.press("Escape");
    });

    await test.step("regression: the server refuses capital on the unknown account", async () => {
      const refused = await send(token, CAPITAL_RPC, {
        teamId,
        accountId: unknown,
        direction: "CAPITAL_DIRECTION_IN",
        amount: ADD,
        occurredOn: today(),
        note: "",
      });
      expect(refused.status, refused.text).toBe(400);
      expect(refused.text).toContain("unknown account");
      expect(await capitalsOf(token, teamId, unknown)).toHaveLength(0);
    });
  });
});

// ── regression · selling CS and warehouse Staff only read: the server refuses their capital ────────────────────────────

test.describe("regression: the server refuses capital to the roles with no capital act", () => {
  test("regression: the server refuses selling:cs's and warehouse:staff's capital", async () => {
    // API only, no page: under each role's own token, Add capital on a BCA of its team is refused and posts nothing (the
    // screens' side — no Add / Withdraw Capital for them — is FD Members.stories.tsx, given 11).
    for (const r of LOOKERS) {
      const account = ground.bca[r.key]!;
      const teamId = ground.team[r.side];
      const token = await tokenOf(username(r.key), PASSWORD);

      await test.step(`regression: the server refuses the ${r.given.replace(":", " ")}'s capital`, async () => {
        const refused = await send(token, CAPITAL_RPC, {
          teamId,
          accountId: account,
          direction: "CAPITAL_DIRECTION_IN",
          amount: ADD,
          occurredOn: today(),
          note: "",
        });
        expect(refused.status, refused.text).toBe(403);
        expect(await capitalsOf(token, teamId, account)).toHaveLength(0);
      });
    }
  });
});
