import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, call, login as tokenOf, signInAs, today } from "../shared/metric_ground";

// selling:owner wants the books to match the bank — the e2e given of docs/acceptances/financial_account/reconcile.md,
// when *match balance* (Cocokkan Saldo), run as ONE role, selling:owner (decision e2e-tests-one-role: who may do what is
// proven by the Go tests): given 1 (Account 1's books agree with the bank app — its step for given 2's then "nothing
// posted" rides along). One test.describe for the given (its case in parentheses VERBATIM), one test.step("then: …") per
// then (acceptance_mark.py matches the literal text). A step that is no then is named `regression: …`.
// Seed words → data: Account 1 = this test's "E2E BCA 1 sown <SUFFIX>" (bank BCA).
//
// Removed, each proven by a cheaper test: the selling:admin, warehouse:owner and warehouse:admin tests of 1; given 3
// (bank app shows Rp 990.000 · "bank fee") → FD Match.stories.tsx › "reconcile 3 · difference shown before saving" + 4 →
// FA TestReconcileAcceptance_4_ADifferenceIsAnAdjustment; 5 (Rp 1.050.000 · "transfer in not recorded") → FA
// TestReconcileAcceptance_5_MoreInTheBankIsAPlusAdjustment; 6 (no reason) → FD Match.stories.tsx › "reconcile 6 · a
// difference needs a reason" (its "the books and the last check stay as they were" step → FA
// financial_account_reconcile_test.go › TestFinancialAccountReconcile_ADifferenceNeedsANote); 7 (a cash box) → FD
// Match.stories.tsx › "reconcile 7 · a cash box asks what it counts" + 8 → FA TestReconcileAcceptance_8_ACashBoxCountedShort;
// 9 (below zero) → FL Match.stories.tsx › "reconcile 9 · below zero gone after a match" + 10 → FA
// TestReconcileAcceptance_10_BelowZeroBooksBackToZero; 11 (bank app read on 3 Nov) → FA
// TestReconcileAcceptance_11_TheRowOnTheDayTheBankWasRead; 12 (an unknown account) → FL Match.stories.tsx › "reconcile
// 12 · unknown: Set Account, Transfer Out, Archive only" + FA financial_account_reconcile_test.go ›
// TestFinancialAccountReconcile_AnUnknownAccountHasNoStatement; 13 (selling:cs · warehouse:staff) → FD Members.stories.tsx
// › "capital 11 · transfer 12 · reconcile 13 — selling CS" / "… — warehouse staff" — their server refusal stays here as
// its own `regression:` test.
// FA = backend/services/financial_account_service/financial_account_v1/ (reconcile_acceptance_test.go unless named) ·
// FL / FD = frontend/src/pages/financial-accounts/stories/ · frontend/src/pages/financial-account-detail/stories/.
//
// Business rules (docs/business/financial_account/context_decision.md): adjustment-is-for-reconciling-only — the person
// types what the bank app SHOWS, the difference posts as an `adjustment`; agreeing books post nothing and still mark the
// account checked (`reconciled_at`). seeing-is-team-wide-moving-is-admin-and-up — selling CS and warehouse Staff only
// read: no Match Balance.
//
// THE WHEN, as the person does it: on the account's page (/financial-accounts/<id>), Match Balance
// (account-reconcile-button-<id>) → the dialog (`reconcile`): the books (`reconcile-books`), what the bank app shows
// (`reconcile-actual`), the live difference (`reconcile-difference`), the day it was read (`reconcile-as-of`, today by
// default), why (`reconcile-note`), Match (`reconcile-save`).
//
// GROUND (beforeAll, as root, through the API from the test runner): one selling team (the owner, a CS) and one
// warehouse team (a Staff); the owner's Account 1 at Rp 1.000.000, never checked; a BCA of Rp 1.000.000 per refused
// role, for the regression test.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-acct-match-pass-1";

type Side = "selling" | "warehouse";
type Role = { given: string; role: string; key: string; side: Side };

const SOWN: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown", side: "selling" };
// The roles with no money act — the regression test's.
const LOOKERS: Role[] = [
  { given: "selling:cs", role: "ROLE_SELLING_CS", key: "scs", side: "selling" },
  { given: "warehouse:staff", role: "ROLE_WAREHOUSE_STAFF", key: "wstf", side: "warehouse" },
];
const SIDES: Side[] = ["selling", "warehouse"];

// The given's case, verbatim from reconcile.md — the marking script finds the test by it.
const C1 = "Account 1 books Rp 1.000.000 · bank app shows Rp 1.000.000";

const BOOKS = 1_000_000;

const RECONCILE_RPC = "financial_account.v1.FinancialAccountService/FinancialAccountReconcile";
const ADJUSTMENT = "FINANCIAL_ACCOUNT_CHANGE_TYPE_ADJUSTMENT";

const BANK_LABEL = "What does the bank app show? (Rp)";

// A username is lowercase letters and digits only.
const username = (key: string) => `e2emb${key}${SUFFIX}`;
const teamName = (s: Side) => `E2E Match Balance ${s} ${SUFFIX}`;
// At most 10 characters: "MB", the side's letter, the 6-digit SUFFIX.
const tag = (s: Side) => (s === "selling" ? "S" : "W");
const bcaName = (g: number | string, key: string) => `E2E BCA ${g} ${key} ${SUFFIX}`;
const numberOf = (g: number | string, key: string) => `E2E-MBAL-${g}-${key}-${SUFFIX}`;

// Rupiah as the app prints it: "Rp 1.000.000", "−Rp 10.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;
const jakartaDay = (stamp?: string) => (stamp ? new Date(stamp).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }) : "");

const ground = {
  team: {} as Record<Side, string>,
  // given 1: the owner's Account 1
  account1: "",
  // the regression test: each refused role's BCA, by its key
  looker: {} as Record<string, string>,
};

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

const adjustmentsOf = async (token: string, teamId: string, accountId: string) =>
  (await rowsOf(token, teamId, accountId)).filter((r) => r.changeType === ADJUSTMENT);

const KIND = {
  bank: { type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT", provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA" },
} as const;

/** An account of the team's, opened on `on` (today by default) at `opening`. */
async function account(teamId: string, name: string, number: string, opening: number, kind: keyof typeof KIND, on = today()) {
  const res = await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId,
    ...KIND[kind],
    name,
    holderName: "E2E",
    ...(number ? { accountNumber: number } : {}),
    openingBalance: opening,
    openingOn: on,
  });

  return String(res.account.id);
}

// ── the ground ───────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  for (const s of SIDES) {
    const team = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
      name: teamName(s),
      teamCode: `MB${tag(s)}${SUFFIX}`,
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
        name: `Match ${r.given} ${SUFFIX}`,
        role: r.role,
      });
    }
  }

  // Given 1: the owner's Account 1 (BCA) at Rp 1.000.000.
  ground.account1 = await account(ground.team.selling, bcaName(1, SOWN.key), numberOf(1, SOWN.key), BOOKS, "bank");

  // The regression test: a BCA of Rp 1.000.000 per refused role.
  for (const r of LOOKERS) {
    ground.looker[r.key] = await account(ground.team[r.side], bcaName("r", r.key), numberOf("r", r.key), BOOKS, "bank");
  }
});

// ── the screen ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Signed in as the role, in its side's team, on the account's page. */
async function openAccount(page: Page, r: Role, accountId: string, name: string) {
  await signInAs(page, username(r.key), PASSWORD, ground.team[r.side]);
  await page.goto(`/financial-accounts/${accountId}`);
  await expect(page.getByTestId("team-switcher")).toContainText(teamName(r.side));
  await expect(page.getByTestId("account-name-heading")).toHaveText(name);
}

/** THE WHEN's door: Match Balance on the account, the dialog open with the books loaded. */
async function openMatch(page: Page, accountId: string, books: number): Promise<Locator> {
  await page.getByTestId(`account-reconcile-button-${accountId}`).click();
  const dialog = page.getByTestId("reconcile");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("reconcile-books")).toHaveText(rp(books));

  return dialog;
}

type Answer = { difference?: number; log?: LogRow; reconciledAt?: string };

/** Match pressed — the answer awaited (200), the dialog closed. */
async function save(page: Page): Promise<Answer> {
  const answered = page.waitForResponse((res) => res.url().endsWith(`/warehouse.${RECONCILE_RPC}`));
  await page.getByTestId("reconcile-save").click();
  const res = await answered;
  expect(res.status()).toBe(200);
  await expect(page.getByTestId("reconcile")).toBeHidden();

  return (await res.json()) as Answer;
}

/** The page's Last checked card reads today (as the app prints a date) — and the answer stamped today. */
async function checkedToday(page: Page, answer: Answer) {
  expect(jakartaDay(answer.reconciledAt), "the reconcile's stamp").toBe(today());
  await expect(page.getByTestId("account-detail-checked")).not.toHaveText("Never checked");
  const todayLabel = await page.evaluate(() =>
    new Date().toLocaleDateString(document.documentElement.lang || undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }),
  );
  await expect(page.getByTestId("account-detail-checked-card")).toContainText(todayLabel);
}

const statementRows = (page: Page) => page.locator('[data-testid^="account-log-row-"]');

const toast = (page: Page, text: string) =>
  page.locator('[data-scope="toast"][data-part="root"]').filter({ hasText: text });

// ── 1 · the books agree ──────────────────────────────────────────────────────────────────────────────────────────────

test.describe(`selling:owner wants the books to match the bank (${C1})`, () => {
  test(`selling:owner match balance (${C1})`, async ({ page }) => {
    const id = ground.account1;
    const name = bcaName(1, SOWN.key);
    const teamId = ground.team.selling;
    const token = await tokenOf(username(SOWN.key), PASSWORD);

    // The given: BCA's books at Rp 1.000.000, never checked.
    await openAccount(page, SOWN, id, name);
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BOOKS));
    await expect(page.getByTestId("account-detail-checked")).toHaveText("Never checked");
    const before = await rowsOf(token, teamId, id);
    await expect(statementRows(page)).toHaveCount(before.length);

    // The WHEN: Match Balance, the bank app's Rp 1.000.000 typed.
    const dialog = await openMatch(page, id, BOOKS);
    await test.step("regression: a bank account asks what the bank app shows", async () => {
      await expect(dialog.getByText(BANK_LABEL)).toBeVisible();
    });
    await dialog.getByTestId("reconcile-actual").fill(String(BOOKS));

    let answer: Answer = {};
    await test.step("then: says the books agree", async () => {
      await expect(dialog.getByTestId("reconcile-difference")).toHaveText(
        "The books agree — nothing is posted, the account is marked checked.",
      );
      // No reason is asked for when they agree: Match is offered with the note empty.
      await expect(dialog.getByTestId("reconcile-save")).toBeEnabled();
      answer = await save(page);
      await expect(toast(page, `${name} checked — the books agree`)).toBeVisible();
    });

    await test.step("then: nothing posted", async () => {
      expect(answer.difference ?? 0).toBe(0);
      expect(answer.log).toBeUndefined();
      const after = await rowsOf(token, teamId, id);
      expect(after.map((x) => x.id)).toEqual(before.map((x) => x.id));
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BOOKS));
      await expect(statementRows(page)).toHaveCount(before.length);
    });

    await test.step("then: last checked today", async () => {
      await checkedToday(page, answer);
    });
  });
});

// ── regression · selling CS and warehouse Staff only read: the server refuses their match balance ──────────────────────

test.describe("regression: the server refuses match balance to the roles with no money act", () => {
  test("regression: the server refuses selling:cs's and warehouse:staff's match balance", async () => {
    // API only, no page: under each role's own token, Match Balance on a BCA of its team (a difference, with a reason) is
    // refused and posts nothing (the screens' side — no Match Balance for them — is FD Members.stories.tsx, given 13).
    for (const r of LOOKERS) {
      const id = ground.looker[r.key]!;
      const teamId = ground.team[r.side];
      const token = await tokenOf(username(r.key), PASSWORD);

      await test.step(`regression: the server refuses the ${r.given.replace(":", " ")}'s match balance`, async () => {
        const refused = await send(token, RECONCILE_RPC, { teamId, accountId: id, actualBalance: 990_000, asOf: today(), note: "bank fee" });
        expect(refused.status, refused.text).toBe(403);
        expect(await adjustmentsOf(token, teamId, id)).toHaveLength(0);
      });
    }
  });
});
