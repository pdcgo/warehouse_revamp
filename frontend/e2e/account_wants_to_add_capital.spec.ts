import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { API_URL } from "./env";
import { asRoot, call, root, login as tokenOf, signInAs, today } from "./metric_ground";

// selling owner · admin · warehouse owner want to record the owner's capital — the checks behind
// docs/acceptances/financial_account/capital.md, when *add capital* (givens 1–8). An acceptance has no test file of its
// own (docs/acceptances/guide.md): one test.describe per given (its case in parentheses VERBATIM), per role a test, one
// test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text — a then's `<i>…</i>,`
// reads "… , …" there, so given 1's expense then carries that space). A step that is no then is named `regression: …`.
//
// Business rules (docs/business/financial_account/context_decision.md):
// - capital-joins-the-types — Add / Withdraw Capital is the owner's own money: one `capital` row on the account, signed
//   by the direction picked (the amount is typed positive), never revenue, an expense or an adjustment.
// - prive-and-deposit-on-pengeluaran-are-the-accounts-capital — on a SELLING team's account the same act is Expenses'
//   Deposit (in) / Prive (out): one record shown on both pages (through FinancialAccountCapitalRecorded, polled), marked
//   *Recorded on the account page*, the month total moving and Spending untouched. A WAREHOUSE team has no expense page:
//   its capital stays on the account.
// - the-log-keeps-the-day-the-money-moved — the row carries the picked day; a day after today cannot be picked (the
//   DatePicker's max) and the server refuses one (errFutureDay); an amount of 0 cannot be saved (errNoAmount).
// - an unknown account takes no row by hand but a transfer out (errUnknownHandRow) — its menu offers Set Account and
//   Archive, its button Transfer Out (the-unknown-row-warns-and-sets-from-the-menu).
// - the-warehouse-admin-equals-the-owner-except-money — the warehouse Admin keeps the accounts and reconciles (Match
//   Balance) but adds no capital; selling CS and warehouse Staff only read (seeing-is-team-wide-moving-is-admin-and-up).
// - Analytic: Account changes (metrics/financial_accounts) carries a `capital` column per account; Expenses
//   (metrics/expenses) its `capital_deposit` field and `total`, signed as the month card shows them (a deposit minus).
//
// THE WHEN, as the person does it: on the account's page (/financial-accounts/<id>), ⋯ (account-actions-<id>) → Add /
// Withdraw Capital (account-capital-<id>) → the dialog (`capital`): Add capital (`capital-in`), the amount
// (`capital-amount`), the day the money moved (`capital-on`, today by default), the note (`capital-note`), Save
// (`capital-save`).
//
// GROUND (beforeAll, as root, through the API from the test runner): one selling team and one warehouse team with a
// person of every role; given 1 gives each selling role a team of ITS OWN (the month's Expenses totals and the Expenses
// metric are the team's, so they read exactly this test's deposit). Per role and given a BCA of its own (names carry the
// given and the role): Rp 1.000.000 where the given says so, else Rp 500.000. Given 6's unknown account is the side's:
// the selling team's from a withdrawal of its shop Melati, which names no account; ⚠ a WAREHOUSE owns no shop, so its
// unknown account comes from a withdrawal of a shop id no shop has (account_wants_to_transfer.spec.ts's door) — both
// pushed to the withdrawal listener's route as Pub/Sub would deliver them.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-add-capital-pass-1";

type Side = "selling" | "warehouse";
type Role = { given: string; role: string; key: string; side: Side; code: string };

const SOWN: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown", side: "selling", code: "O" };
const SADM: Role = { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "sadm", side: "selling", code: "A" };
const WOWN: Role = { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "wown", side: "warehouse", code: "W" };
const WADM: Role = { given: "warehouse:admin", role: "ROLE_WAREHOUSE_ADMIN", key: "wadm", side: "warehouse", code: "D" };
const SCS: Role = { given: "selling:cs", role: "ROLE_SELLING_CS", key: "scs", side: "selling", code: "C" };
const WSTF: Role = { given: "warehouse:staff", role: "ROLE_WAREHOUSE_STAFF", key: "wstf", side: "warehouse", code: "T" };

const MOVERS: Role[] = [SOWN, SADM, WOWN];
const LOOKERS: Role[] = [SCS, WSTF];
const EVERYONE: Role[] = [SOWN, SADM, SCS, WOWN, WADM, WSTF];
const SIDES: Side[] = ["selling", "warehouse"];

// The givens' cases, verbatim from capital.md — the marking script finds the tests by them.
const C1 = `active bank BCA Rp 1.000.000 · add Rp 20.000.000 · today · note "first capital"`; // givens 1 and 2
const C3 = "active bank BCA · add Rp 20.000.000 · added today · money moved yesterday";
const C4 = "active bank BCA · add Rp 20.000.000 · day tomorrow";
const C5 = "active bank BCA · amount Rp 0";
const C6 = "unknown account holding Rp 300.000 withdrawn by shop Melati · its bank not named yet";
const C7 = "active bank BCA Rp 1.000.000"; // givens 7 and 8

const NOTE = "first capital";
const ADD = 20_000_000;
const BCA_1M = 1_000_000;
const OPENING = 500_000; // a BCA whose given names no balance
const MELATI_WITHDRAWAL = 300_000;

const CAPITAL_RPC = "financial_account.v1.FinancialAccountService/FinancialAccountCapital";
const CHANGES = "metrics/financial_accounts";
const EXPENSES = "metrics/expenses";
const OTHER = 4; // ExpenseKind.OTHER — Lainnya

// A username is lowercase letters and digits only.
const username = (key: string) => `e2ekap${key}${SUFFIX}`;
const teamName = (s: Side) => `E2E Add Capital ${s} ${SUFFIX}`;
const g1TeamName = (r: Role) => `E2E Add Capital 1 ${r.key} ${SUFFIX}`;
const bcaName = (g: number, key: string) => `E2E KAP BCA ${g} ${key} ${SUFFIX}`;
const MELATI = `E2E Melati Capital ${SUFFIX}`;
// The warehouse's shop: a shop id no shop has (the ⚠ above). Its own base, clear of the other account specs' ids.
const ORPHAN_SHOP = String(52_000_000 + Number(SUFFIX.slice(-5)) * 10 + 1);

// The business's day (Jakarta), `n` days from today.
const dayFrom = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// Rupiah as the app prints it: "Rp 21.000.000", "−Rp 20.000.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;
// A figure as Expenses and Analytic write it: a negative carries a minus before Rp (typographic or plain).
const money = (n: number) => new RegExp(`^${n < 0 ? "[-−]" : ""}Rp ${Math.abs(n).toLocaleString("id-ID").replace(/\./g, "\\.")}$`);
// proto3 JSON leaves a zero out — read it as 0.
const z = (v: number | undefined) => v ?? 0;

const ground = {
  team: {} as Record<Side, string>,
  // given 1: each selling role's own team
  g1Team: {} as Record<string, string>,
  // `${given}-${key}` → that role's BCA for the given
  bca: {} as Record<string, string>,
  unknown: {} as Record<Side, string>,
};
const slot = (g: number, r: Role) => `${g}-${r.key}`;
// Given 1's selling roles sign in as a person of their own team; everybody else as the side team's person.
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

    for (const r of EVERYONE.filter((x) => x.side === s)) {
      await asRoot("user.v1.UserService/CreateUser", {
        teamId,
        username: username(r.key),
        password: PASSWORD,
        name: `Capital ${r.given} ${SUFFIX}`,
        role: r.role,
      });
    }

    // Given 6's unknown account: a withdrawal of a shop that names no account (the ⚠ above for the warehouse).
    let shop = ORPHAN_SHOP;
    if (s === "selling") {
      shop = String(
        (
          await asRoot<{ shop: { id: string } }>("selling.v1.ShopService/ShopCreate", {
            teamId,
            name: MELATI,
            shopCode: `KPM${SUFFIX}`,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
    }
    await pushWithdrawal(`e2e-kap-melati-${s}-${SUFFIX}`, teamId, shop, -MELATI_WITHDRAWAL);
    await expect
      .poll(async () => (await listIds(await root(), teamId, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] }))[0] ?? "", {
        timeout: 30_000,
        message: `${s}'s unknown account`,
      })
      .not.toBe("");
    ground.unknown[s] = (await listIds(await root(), teamId, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] }))[0]!;
  }

  // Given 1: each selling role's own team, its person, its BCA of Rp 1.000.000.
  for (const r of [SOWN, SADM]) {
    const team = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
      name: g1TeamName(r),
      teamCode: `KP1${r.code}${SUFFIX}`,
      type: "TEAM_TYPE_SELLING",
      ownerUserId: ROOT_USER_ID,
    });
    const teamId = String(team.team.id);
    ground.g1Team[r.key] = teamId;
    await asRoot("user.v1.UserService/CreateUser", {
      teamId,
      username: g1User(r),
      password: PASSWORD,
      name: `Capital 1 ${r.given} ${SUFFIX}`,
      role: r.role,
    });
    ground.bca[slot(1, r)] = await bca(teamId, bcaName(1, r.key), `E2E-KAP-1-${r.key}-${SUFFIX}`, BCA_1M);
  }

  // Given 2: the warehouse owner's BCA of Rp 1.000.000. Givens 3–5: a BCA of Rp 500.000 per moving role.
  ground.bca[slot(2, WOWN)] = await bca(ground.team.warehouse, bcaName(2, WOWN.key), `E2E-KAP-2-${WOWN.key}-${SUFFIX}`, BCA_1M);
  for (const r of MOVERS) {
    for (const g of [3, 4, 5]) {
      ground.bca[slot(g, r)] = await bca(ground.team[r.side], bcaName(g, r.key), `E2E-KAP-${g}-${r.key}-${SUFFIX}`, OPENING);
    }
  }
  // Givens 7 and 8: a BCA of Rp 1.000.000 per refused role.
  for (const r of [WADM, ...LOOKERS]) {
    const g = r === WADM ? 7 : 8;
    ground.bca[slot(g, r)] = await bca(ground.team[r.side], bcaName(g, r.key), `E2E-KAP-${g}-${r.key}-${SUFFIX}`, BCA_1M);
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

/** The day picker opened on the dialog's day. */
async function openCalendar(page: Page): Promise<Locator> {
  await page.getByTestId("capital-on").click();
  const content = page.getByTestId("capital-on-content");
  await expect(content).toBeVisible();

  return content;
}

const dayCell = (content: Locator, iso: string) =>
  content.locator(`[data-part="table-cell-trigger"][data-value="${iso}"]:not([data-outside-range])`).filter({ visible: true });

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

// ── 1 · a selling team: Rp 20.000.000 into BCA (Rp 1.000.000), today, note "first capital" ───────────────────────────

test.describe(`selling owner · admin wants to record the owner's capital (${C1})`, () => {
  for (const r of [SOWN, SADM]) {
    test(`${r.given} add capital (${C1})`, async ({ page }) => {
      const account = ground.bca[slot(1, r)]!;
      const teamId = ground.g1Team[r.key]!;
      const token = await tokenOf(g1User(r), PASSWORD);

      // GIVEN — BCA at Rp 1.000.000, the team's month on Expenses still empty (the team is this test's own).
      await openAccount(page, g1User(r), teamId, g1TeamName(r), account);
      await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName(1, r.key));
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_1M));
      await test.step("regression: before the WHEN Expenses' month reads Rp 0, its Spending Rp 0", async () => {
        await page.goto("/expenses");
        await expect(page.getByTestId("expenses-empty")).toBeVisible();
        await expect(page.getByTestId("expenses-total")).toHaveText(money(0));
        await expect(page.getByTestId("expenses-total-spending")).toHaveText(money(0));
        await expect(page.getByTestId("expenses-total-type-capitalDeposit")).toHaveCount(0);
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

      await test.step("then: BCA Rp 21.000.000", async () => {
        await balanceIs(page, account, BCA_1M + ADD);
      });

      await test.step("then: a capital row in BCA, with the note", async () => {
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
        // From Rp 0 (the GIVEN above) down by the amount: the Deposit line under Other, the group and the month.
        const line = page.getByTestId("expenses-total-type-capitalDeposit");
        await expect(line).toContainText("Deposit · owner adds capital");
        await expect(line.locator(":scope > p")).toHaveText(money(-ADD));
        await expect(page.getByTestId("expenses-total")).toHaveText(money(-ADD));
        await expect.soft(page.getByTestId(`expenses-total-kind-${OTHER}`)).toHaveText(money(-ADD));
      });

      await test.step("then: spending on expense unchanged", async () => {
        await expect(page.getByTestId("expenses-total-spending")).toHaveText(money(0));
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
        await expect(page.getByTestId(`analytic-row-${account}`)).toContainText(bcaName(1, r.key));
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
  }
});

// ── 2 · a warehouse team: the same act stays on the account ──────────────────────────────────────────────────────────

test.describe(`warehouse owner wants to record the owner's capital (${C1})`, () => {
  test(`${WOWN.given} add capital (${C1})`, async ({ page }) => {
    const account = ground.bca[slot(2, WOWN)]!;
    const teamId = ground.team.warehouse;
    const token = await tokenOf(username(WOWN.key), PASSWORD);

    await openAccount(page, username(WOWN.key), teamId, teamName("warehouse"), account);
    await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName(2, WOWN.key));
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_1M));

    // THE WHEN — Add capital, Rp 20.000.000, today, the note.
    const dialog = await openCapital(page, account);
    await test.step("regression: a warehouse's dialog has no Expenses line — it has no expense page", async () => {
      await expect.soft(dialog.getByTestId("capital-on-expenses-hint")).toHaveCount(0);
    });
    await dialog.getByTestId("capital-in").click();
    await dialog.getByTestId("capital-amount").fill(String(ADD));
    await dialog.getByTestId("capital-note").fill(NOTE);
    await save(page);

    await test.step("then: BCA Rp 21.000.000", async () => {
      await balanceIs(page, account, BCA_1M + ADD);
    });

    await test.step("then: a capital row in BCA, with the note", async () => {
      const capitals = await capitalsOf(token, teamId, account);
      expect(capitals).toHaveLength(1);
      expect(capitals[0]!.change).toBe(ADD);
      expect(capitals[0]!.description ?? "").toContain(NOTE);
      const cells = cellsOf(page, capitals[0]!.id);
      await expect(cells.nth(1)).toHaveText("Capital");
      await expect(cells.nth(2)).toContainText(NOTE);
      await expect(cells.nth(3)).toHaveText(`+${rp(ADD)}`);
    });

    await test.step("then: recorded in finance analytic metric", async () => {
      await expect(async () => {
        await page.goto(`/analytic?g=account&m=${CHANGES}&r=7d&acc=${account}`);
        await expect(page.getByTestId(`analytic-cell-${account}-capital`)).toHaveText(money(ADD), { timeout: 3_000 });
      }).toPass({ timeout: 40_000 });
      await expect(page.getByTestId(`analytic-row-${account}`)).toContainText(bcaName(2, WOWN.key));
    });
  });
});

// ── 3 · added today, the money moved yesterday ──────────────────────────────────────────────────────────────────────

test.describe(`selling owner · admin · warehouse owner wants to record the owner's capital (${C3})`, () => {
  for (const r of MOVERS) {
    test(`${r.given} add capital (${C3})`, async ({ page }) => {
      const account = ground.bca[slot(3, r)]!;
      const teamId = ground.team[r.side];
      const token = await tokenOf(username(r.key), PASSWORD);
      const yesterday = dayFrom(-1);

      await openAccount(page, username(r.key), teamId, teamName(r.side), account);
      await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName(3, r.key));

      // THE WHEN — Add capital, Rp 20.000.000, yesterday picked on the calendar.
      const dialog = await openCapital(page, account);
      await dialog.getByTestId("capital-in").click();
      await dialog.getByTestId("capital-amount").fill(String(ADD));
      const trigger = page.getByTestId("capital-on");
      const todayLabel = (await trigger.innerText()).trim();
      const content = await openCalendar(page);
      if (yesterday.slice(0, 7) !== today().slice(0, 7)) {
        await content.locator('[data-part="prev-trigger"]').filter({ visible: true }).click();
      }
      await dayCell(content, yesterday).click();
      await expect(content).toBeHidden();
      await expect(trigger).not.toHaveText(todayLabel);
      const yesterdayLabel = (await trigger.innerText()).trim();
      await save(page);

      await test.step("then: the capital row on yesterday's date", async () => {
        const [row] = await capitalsOf(token, teamId, account);
        const jakartaDay = (stamp?: string) => (stamp ? new Date(stamp).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }) : "");
        expect(jakartaDay(row?.occurredAt), "the capital row's day").toBe(yesterday);
        expect(row!.change).toBe(ADD);

        // On the page the row's date is yesterday's, as the picker wrote it.
        await balanceIs(page, account, OPENING + ADD);
        const cells = cellsOf(page, row!.id);
        await expect(cells.nth(0).locator("p").first()).toHaveText(yesterdayLabel);
        await expect(cells.nth(1)).toHaveText("Capital");
      });

      await test.step("regression: the row says it was recorded today (added today)", async () => {
        const [row] = await capitalsOf(token, teamId, account);
        await expect(page.getByTestId(`account-log-recorded-${row!.id}`)).toBeVisible();
      });
    });
  }
});

// ── 4 · tomorrow ─────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe(`selling owner · admin · warehouse owner wants to record the owner's capital (${C4})`, () => {
  for (const r of MOVERS) {
    test(`${r.given} add capital (${C4})`, async ({ page }) => {
      const account = ground.bca[slot(4, r)]!;
      const teamId = ground.team[r.side];
      const token = await tokenOf(username(r.key), PASSWORD);
      const tomorrow = dayFrom(1);

      await openAccount(page, username(r.key), teamId, teamName(r.side), account);
      await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName(4, r.key));

      // THE WHEN — Add capital, Rp 20.000.000, tomorrow tried on the calendar.
      const dialog = await openCapital(page, account);
      await dialog.getByTestId("capital-in").click();
      await dialog.getByTestId("capital-amount").fill(String(ADD));
      const trigger = page.getByTestId("capital-on");
      const todayLabel = (await trigger.innerText()).trim();
      const content = await openCalendar(page);

      await test.step("then: cannot pick a day after today", async () => {
        if (tomorrow.slice(0, 7) !== today().slice(0, 7)) {
          // Today is the month's last day: the calendar cannot page into next month.
          await expect(content.locator('[data-part="next-trigger"]').filter({ visible: true })).toBeDisabled();
        } else {
          const cell = dayCell(content, tomorrow);
          await expect(cell).toHaveCount(1);
          expect(await cell.evaluate((el) => el.hasAttribute("data-disabled") || el.getAttribute("aria-disabled") === "true")).toBe(true);
          await cell.click({ force: true });
          await expect(trigger).toHaveText(todayLabel);
        }
        // The server refuses the day too, under the role's own token — and nothing is posted.
        const refused = await send(token, CAPITAL_RPC, {
          teamId,
          accountId: account,
          direction: "CAPITAL_DIRECTION_IN",
          amount: ADD,
          occurredOn: tomorrow,
          note: "",
        });
        expect(refused.status, refused.text).toBe(400);
        expect(refused.text).toContain("future");
        expect(await capitalsOf(token, teamId, account)).toHaveLength(0);
      });
    });
  }
});

// ── 5 · Rp 0 ─────────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe(`selling owner · admin · warehouse owner wants to record the owner's capital (${C5})`, () => {
  for (const r of MOVERS) {
    test(`${r.given} add capital (${C5})`, async ({ page }) => {
      const account = ground.bca[slot(5, r)]!;
      const teamId = ground.team[r.side];
      const token = await tokenOf(username(r.key), PASSWORD);

      await openAccount(page, username(r.key), teamId, teamName(r.side), account);
      await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName(5, r.key));

      // THE WHEN — Add capital, Rp 0.
      const dialog = await openCapital(page, account);
      await dialog.getByTestId("capital-in").click();
      await dialog.getByTestId("capital-amount").fill("0");

      await test.step("then: cannot add capital", async () => {
        await expect(dialog.getByTestId("capital-save")).toBeDisabled();
        // Typed past the form, the server refuses it under the role's own token — and nothing is posted.
        const refused = await send(token, CAPITAL_RPC, {
          teamId,
          accountId: account,
          direction: "CAPITAL_DIRECTION_IN",
          amount: 0,
          occurredOn: today(),
          note: "",
        });
        expect(refused.status, refused.text).toBe(400);
        expect(await capitalsOf(token, teamId, account)).toHaveLength(0);
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(OPENING));
      });
    });
  }
});

// ── 6 · an unknown account (Rp 300.000 withdrawn by shop Melati, its bank not named yet) ────────────────────────────

test.describe(`selling owner · admin · warehouse owner wants to record the owner's capital (${C6})`, () => {
  for (const r of MOVERS) {
    test(`${r.given} add capital (${C6})`, async ({ page }) => {
      const unknown = ground.unknown[r.side];
      const teamId = ground.team[r.side];
      const token = await tokenOf(username(r.key), PASSWORD);

      // The given: the side's unknown account, made by the withdrawal (Rp 300.000 in it), its bank not named.
      expect(await listIds(token, teamId, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] })).toContain(unknown);
      await openAccount(page, username(r.key), teamId, teamName(r.side), unknown);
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
  }
});

// ── 7 · the warehouse Admin keeps the accounts, adds no capital ──────────────────────────────────────────────────────

test.describe(`warehouse admin wants to record the owner's capital (${C7})`, () => {
  test(`${WADM.given} add capital (${C7})`, async ({ page }) => {
    const account = ground.bca[slot(7, WADM)]!;
    const teamId = ground.team.warehouse;
    const token = await tokenOf(username(WADM.key), PASSWORD);

    // The given: the account's page, BCA at Rp 1.000.000.
    await openAccount(page, username(WADM.key), teamId, teamName("warehouse"), account);
    await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName(7, WADM.key));
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_1M));

    await test.step("then: no Add / Withdraw Capital in the account's menu, Match Balance still there", async () => {
      await expect(page.getByTestId(`account-reconcile-button-${account}`)).toBeVisible();
      await expect(page.getByTestId(`account-reconcile-button-${account}`)).toHaveText(/Match Balance/);
      // The menu opens and holds Edit (the accounts are still kept) — and no Capital.
      const menu = await openMenu(page, account, `account-edit-${account}`);
      await expect(page.getByTestId(`account-edit-${account}`)).toBeVisible();
      await expect(page.getByTestId(`account-capital-${account}`)).toHaveCount(0);
      await expect(menu).not.toContainText("Capital");
      await page.keyboard.press("Escape");
    });

    await test.step("regression: the server refuses the warehouse admin's capital", async () => {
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
  });
});

// ── 8 · selling CS and warehouse Staff only read ─────────────────────────────────────────────────────────────────────

test.describe(`selling cs · warehouse staff wants to record the owner's capital (${C7})`, () => {
  for (const r of LOOKERS) {
    test(`${r.given} add capital (${C7})`, async ({ page }) => {
      const account = ground.bca[slot(8, r)]!;
      const teamId = ground.team[r.side];
      const token = await tokenOf(username(r.key), PASSWORD);

      await openAccount(page, username(r.key), teamId, teamName(r.side), account);
      await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName(8, r.key));
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_1M));

      await test.step("then: no Add / Withdraw Capital on the account", async () => {
        await expect(page.getByTestId(`account-capital-${account}`)).toHaveCount(0);
        // No actions at all — not behind a menu either.
        await expect(page.getByTestId(`account-actions-${account}`)).toHaveCount(0);
        await expect(page.getByTestId(`account-reconcile-button-${account}`)).toHaveCount(0);
      });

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
    });
  }
});
