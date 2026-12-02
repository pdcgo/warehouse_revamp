import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, rupiah, signInAs, today } from "./metric_ground";

// The ground of the Account Report acceptance specs (docs/acceptances/financial_account/report.md) — its e2e givens
// (1, 7, 22, 25, 28, 29, 31, 33), each as selling:owner (e2e-tests-one-role; the columns' givens 8–21 are Go tests,
// report_acceptance_test.go). Seeded from the TEST RUNNER as root (Node fetch, metric_ground.ts), each role signed in with its own
// Login token. The report is the WHOLE team's money, so every given gets a team of its own (a team per role where the
// role's own test makes the given's change), and every tag, code and account number carries the given's number — the
// two specs share this module (and its SUFFIX) when they run in one worker.
//
// The page (frontend/src/pages/financial-account-report): five cards `account-report-open|change|close` (`-value`,
// `-note`, the card's own line by text) and `account-report-by-account|provider` (the mover cards, not drawn while one
// account is picked); the periods table `account-report-series`, a row per period `account-report-series-row-<yyyy-mm-dd>`,
// its cells found by the column's heading (Period · the ten change types · Net change · Closing balance); a type cell reads
// "—" at zero and is signed otherwise (+Rp 1.000.000 / −Rp 300.000, U+2212).

export const DIGITS = Date.now().toString().slice(-6);
// This spec family's own letter: usernames, names and account numbers carry it, so no other spec collides.
export const SUFFIX = `${DIGITS}g`;
export const PASSWORD = "e2e-account-report-pass-1";

export const SELLING = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "so" },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "sa" },
  { given: "selling:cs", role: "ROLE_SELLING_CS", key: "sc" },
] as const;
export const WAREHOUSE = [
  { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "wo" },
  { given: "warehouse:admin", role: "ROLE_WAREHOUSE_ADMIN", key: "wa" },
  { given: "warehouse:staff", role: "ROLE_WAREHOUSE_STAFF", key: "ws" },
] as const;
export type Role = (typeof SELLING)[number] | (typeof WAREHOUSE)[number];
export type Side = "S" | "W";
export const sideOf = (r: Role): Side => (r.key.startsWith("w") ? "W" : "S");

/** A Jakarta day `ago` days before today (yyyy-mm-dd). */
export const day = (ago: number) =>
  new Date(Date.now() - ago * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

/** The report's default window — the last 1 month: the day after the same day a month back, to today (jakartaWindowOf). */
export function lastMonth(): { from: string; to: string; days: string[] } {
  const to = today();
  const [y, m, d] = to.split("-").map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 - 1, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const back = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, lastDay));
  const from = new Date(back + 86_400_000).toISOString().slice(0, 10);
  const days: string[] = [];
  for (let t = Date.parse(`${to}T00:00:00Z`); t >= Date.parse(`${from}T00:00:00Z`); t -= 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }

  return { from, to, days };
}

/** A balance as the cards write it: Rp 1.500.000, −Rp 500.000. */
export const balance = (n: number) => (n < 0 ? `−${rupiah(-n)}` : rupiah(n));
/** A movement as the cards and the Net change column write it: +Rp 1.300.000, −Rp 300.000, Rp 0. */
export const signed = (n: number) => (n === 0 ? rupiah(0) : n > 0 ? `+${rupiah(n)}` : `−${rupiah(-n)}`);
/** A change-type cell: "—" at zero, signed otherwise. */
export const typeCell = (n: number) => (n === 0 ? "—" : signed(n));
// proto3 JSON leaves a zero out — read it as 0; an int64 arrives as a string.
export const num = (v: unknown) => Number(v ?? 0);

export const username = (tag: string, key: string) => `e2egr${tag}${key}${SUFFIX}`.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * A team of its own for a given (tag "1", or "2-so" for one role's), with a user per role in `roles` — every role of
 * the side when none are named.
 */
export async function team(tag: string, side: Side, roles?: readonly Role[]): Promise<string> {
  const short = tag.replace(/-/g, "").toUpperCase();
  // A team code is at most 10 characters: G + the tag + the side (when the tag names no role) + digits.
  const code = /[A-Z]{2}$/.test(short) ? `G${short}${DIGITS.slice(-5)}` : `G${short}${side}${DIGITS}`;
  const id = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E Account Report ${side}${tag} ${SUFFIX}`,
        teamCode: code,
        type: side === "S" ? "TEAM_TYPE_SELLING" : "TEAM_TYPE_WAREHOUSE",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  for (const r of roles ?? (side === "S" ? SELLING : WAREHOUSE)) {
    const made = await asRoot("user.v1.UserService/CreateUser", {
      teamId: id,
      username: username(tag, r.key),
      password: PASSWORD,
      name: `Account Report ${tag} ${r.key} ${SUFFIX}`,
      role: r.role,
    });
    users[username(tag, r.key)] = String(made.user.id);
  }

  return id;
}

/** username → user id, of every user `team` made. */
export const users: Record<string, string> = {};

const KIND = {
  bca: { type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT", provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA", word: "BCA" },
  shopeepay: { type: "FINANCIAL_ACCOUNT_TYPE_WALLET", provider: "FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY", word: "ShopeePay" },
} as const;

/** An account's name: the provider's word, the tag, the suffix — "BCA 1S 123456g". */
export const accountName = (kind: keyof typeof KIND, tag: string) => `${KIND[kind].word} ${tag} ${SUFFIX}`;

/** An account of the team's, opened on `openingOn` with `opening` — a bank one is set operational (a payment needs one). */
export async function account(
  teamId: string,
  tag: string,
  kind: keyof typeof KIND,
  opening: number,
  openingOn: string,
  name = accountName(kind, tag),
) {
  const id = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: KIND[kind].type,
        provider: KIND[kind].provider,
        name,
        holderName: "E2E",
        accountNumber: `E2E-GR-${tag}-${kind}-${SUFFIX}`,
        openingBalance: opening,
        openingOn,
      })
    ).account.id,
  );
  if (kind === "bca") await operational(teamId, id);

  return id;
}

export const operational = (teamId: string, accountId: string) =>
  asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", { teamId, accountId, operational: true });

export const transfer = (teamId: string, fromAccountId: string, toAccountId: string, amount: number, occurredOn: string) =>
  asRoot("financial_account.v1.FinancialAccountService/FinancialAccountTransfer", {
    teamId,
    fromAccountId,
    toAccountId,
    amount,
    occurredOn,
    note: `E2E report transfer ${SUFFIX}`,
  });

export const reconcile = (teamId: string, accountId: string, actualBalance: number, asOf: string) =>
  asRoot("financial_account.v1.FinancialAccountService/FinancialAccountReconcile", {
    teamId,
    accountId,
    actualBalance,
    asOf,
    note: `E2E report counted ${SUFFIX}`,
  });

export const capital = (teamId: string, accountId: string, direction: "IN" | "OUT", amount: number, occurredOn: string) =>
  asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCapital", {
    teamId,
    accountId,
    direction: `CAPITAL_DIRECTION_${direction}`,
    amount,
    occurredOn,
    note: `E2E report capital ${SUFFIX}`,
  });

/** A Biaya row, typed by root (a CS or a warehouse role records none) — its account posted by the expense listener. */
export const expense = (
  teamId: string,
  accountId: string,
  kind: string,
  type: string,
  amount: number,
  occurredAt: string,
  shopId?: string,
) =>
  asRoot("expense.v1.ExpenseService/ExpenseCreate", {
    teamId,
    kind,
    type,
    amount,
    occurredAt,
    note: `E2E report expense ${SUFFIX}`,
    financeAccountId: accountId,
    ...(shopId ? { shopId } : {}),
  });

/** An event as the broker pushes it to `subscription`'s endpoint. */
export async function push(subscription: string, eventType: string, event: Record<string, unknown>) {
  const res = await fetch(`${API_URL}/event/${subscription}/push`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        data: Buffer.from(JSON.stringify(event)).toString("base64"),
        attributes: { event_type: eventType },
        messageId: `${String(event.eventId)}-${Date.now()}`,
      },
      subscription: `projects/warehouse-dev/subscriptions/${subscription}`,
    }),
  });
  expect(res.status, `push ${subscription}: ${await res.text()}`).toBe(200);
}

/** Settlement's withdrawal row for `shopId`, moved on `onDay`, as the broker pushes it to the account listener. */
export const withdrawal = (teamId: string, shopId: string, amount: number, onDay: string, key: string) =>
  push("financial-account-withdrawal", "warehouse.events.v1.SettlementLogPosted", {
    eventId: `e2e-report-withdrawal-${key}-${SUFFIX}`,
    occurredAt: new Date().toISOString(),
    aggregateId: `settlement-log:e2e-report-${key}-${SUFFIX}`,
    settlementLogPosted: {
      teamId,
      shopId,
      settlementType: "SETTLEMENT_TYPE_WITHDRAWAL",
      sourceType: "SOURCE_TYPE_IMPORTER",
      change: String(-amount),
      postedOn: onDay,
      occurredOn: onDay,
    },
  });

/** The accounts a shop withdraws into (FinancialAccountList's `shopId`) — the unknown one a withdrawal made, once there. */
export async function accountsOfShop(teamId: string, shopId: string): Promise<string[]> {
  const list = await asRoot<{ ids?: string[] }>("financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    filter: { shopId },
    dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
    page: { page: 1, limit: 10 },
  });

  return (list.ids ?? []).map(String);
}

export interface LogRow {
  id: string;
  changeType?: string;
  change?: number | string;
}

/** An account's rows, as root. */
export async function logRows(teamId: string, accountId: string): Promise<LogRow[]> {
  const res = await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountLogList", {
    teamId,
    filter: { accountId },
    dataRequest: ["FINANCIAL_ACCOUNT_LOG_LIST_DATA_TYPE_LOG"],
    page: { page: 1, limit: 50 },
  });
  const rows: LogRow[] = [];
  for (const item of res.items ?? []) rows.push(...(Object.values(item.log?.mapData ?? {}) as LogRow[]));

  return rows;
}

/** One account's `field` (camelCase, e.g. `expense`, `teamPayment`) over [from, to] — the daily rows the report reads. */
export async function figure(teamId: string, accountId: string, field: string, from = day(45), to = today()): Promise<number> {
  const res = await asRoot("financial_account.v1.FinancialAccountAnalyticService/MetricData", {
    teamId,
    groupBy: "GROUP_TYPE_ACCOUNT",
    filters: [{ dateRangeFilter: { dateMin: from, dateMax: to } }],
    keys: { ids: { ids: [accountId] } },
    metricIds: ["metrics/financial_accounts"],
  });

  return num(res.metricDatas?.[0]?.changesById?.items?.[accountId]?.[field]);
}

/** A listener's posting, waited for before any role reads it. */
export async function posted(what: string, read: () => Promise<number>, want: number) {
  await expect.poll(read, { timeout: 60_000, message: `${what} posted` }).toBe(want);
}

/** Signed in as the role of a given's team. */
export const sign = (page: Page, tag: string, r: Role, teamId: string) => signInAs(page, username(tag, r.key), PASSWORD, teamId);

/** THE WHEN — open account report (`query` = what the address carries besides, e.g. `?account=<id>`), loaded. */
export async function openReport(page: Page, tag: string, r: Role, query = "") {
  await page.goto(`/financial-accounts/report${query}`);
  await expect(page.getByTestId("account-report-page")).toBeVisible();
  await expect(page.getByTestId("current-user")).toHaveText(username(tag, r.key));
  // Loaded: the closing balance reads a figure, and the periods table (or its empty hint) is drawn.
  await expect(page.getByTestId("account-report-close-value")).toHaveText(/Rp/, { timeout: 15_000 });
  await expect(page.getByTestId("account-report-series").or(page.getByTestId("account-report-series-empty"))).toBeVisible();
}

export const seriesRows = (page: Page) =>
  page.getByTestId("account-report-series").locator('[data-testid^="account-report-series-row-"]');
export const seriesRow = (page: Page, at: string) => page.getByTestId(`account-report-series-row-${at}`);

/** The periods table's column headed `heading` (exact) — its index among the row's cells. */
export async function column(page: Page, heading: string): Promise<number> {
  const headers = page.getByTestId("account-report-series").locator("thead th");
  await expect(headers.first()).toBeVisible();
  const texts = (await headers.allTextContents()).map((t) => t.trim());
  const at = texts.indexOf(heading);
  expect(at, `column "${heading}" in ${JSON.stringify(texts)}`).toBeGreaterThanOrEqual(0);

  return at;
}

/** The cell of the period `at` in the column headed `heading`. */
export async function cell(page: Page, at: string, heading: string): Promise<Locator> {
  return seriesRow(page, at).locator(":scope > td").nth(await column(page, heading));
}

/** Pick a From–To on the period picker's calendar, as a person does — the end day, the start day, Apply. */
export async function pickRange(page: Page, from: string, to: string) {
  await page.getByTestId("account-report-range").click();
  await expect(page.getByTestId("account-report-range-panel")).toBeVisible();
  for (const d of [to, from]) {
    const dayCell = page.getByTestId(`account-report-range-day-${d}`);
    for (const step of ["prev", "next"] as const) {
      for (let i = 0; i < 24 && (await dayCell.count()) === 0; i++) {
        await page.getByTestId(`account-report-range-${step}`).click();
      }
    }
    await dayCell.click();
  }
  await page.getByTestId("account-report-range-apply").click();
  await expect(page.getByTestId("account-report-range-panel")).toBeHidden();
}

/** Pick an account in the report's account filter, as a person does — the field, the option, the address updated. */
export async function pickAccount(page: Page, accountId: string) {
  await page.getByTestId("account-report-account").click();
  const option = page.getByTestId(`account-report-account-option-${accountId}`);
  await expect(option).toBeVisible();
  await option.click();
  await expect(page).toHaveURL(new RegExp(`[?&]account=${accountId}(&|$)`));
  await expect(page.getByTestId("account-report-close-value")).toHaveText(/Rp/);
}

/** The column headings of the ten change types, as the e2e UI (English) writes them. */
export const COLUMN = {
  withdrawal: "Withdrawal",
  capital: "Capital",
  moneyIn: "Money in",
  restock: "Restock",
  expense: "Expense",
  ads: "Ads",
  teamPayment: "Team payment",
  transfer: "Transfer",
  adjustment: "Adjustment",
  openingBalance: "Opening balance",
  change: "Net change",
  close: "Closing balance",
} as const;
