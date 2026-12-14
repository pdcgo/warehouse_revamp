import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, call, root, login as tokenOf, signInAs, today } from "../shared/metric_ground";

// selling:owner wants to move money between accounts — the e2e givens of docs/acceptances/financial_account/transfer.md,
// run as ONE role, selling:owner (decision e2e-tests-one-role: who may do what is proven by the Go tests): when
// *transfer*, given 1 (Rp 200.000 from Account 1 to Account 3 — its steps for the lower thens of given 2 ride along) and
// given 5 (day tomorrow); when *transfer out*, given 9 (the unknown account's Rp 300.000 into Account 2 — its step for
// given 10's then rides along). One test.describe per given (its case in parentheses VERBATIM), one
// test.step("then: …") per then (acceptance_mark.py matches the literal text). A step that is no then is `regression: …`.
// Seed words → data: Account 1 = this test's "E2E BCA 1|5 sown <SUFFIX>" (bank BCA) · Account 3 = "E2E ShopeePay 1|5 sown <SUFFIX>" (wallet ShopeePay) · Account 2 = "E2E BCA TikTok <SUFFIX>" (bank BCA; the seed's is BNI) · Shop 1 = shop "E2E Melati Transfer <SUFFIX>".
//
// Removed, each proven by a cheaper test: the selling:admin and warehouse:owner tests of 1, 5 and 9; given 3 (below
// zero) → FL Transfer.stories.tsx › "transfer 3 · warned, saved, marked below zero"; 4 (money moved yesterday) → FA
// TestTransferAcceptance_4_BothRowsOnTheDayTheMoneyMoved; 6 (amount Rp 0) → FA TestTransferAcceptance_6_ZeroIsRefused; 7
// (Account 3 archived) → FA TestTransferAcceptance_7_AnArchivedAccountIsNotOffered; 8 (an unknown account as To) → FL
// Transfer.stories.tsx › "transfer 8 · no unknown account in To"; 11 (warehouse:admin) → FL Actions.stories.tsx ›
// "Warehouse admin" (its server refusal → AI); 12 (selling:cs · warehouse:staff) → FD Members.stories.tsx › "capital 11 ·
// transfer 12 · reconcile 13 — selling CS" / "… — warehouse staff" — their server refusal stays here as its own
// `regression:` test. FA = backend/services/financial_account_service/financial_account_v1/transfer_acceptance_test.go ·
// AI = backend/services/user_service/access_interceptors/warehouse_admin_money_test.go ›
// TestWarehouseAdmin_HoldsEverythingButTheOwnersMoneyActs · FL / FD = frontend/src/pages/financial-accounts/stories/ ·
// frontend/src/pages/financial-account-detail/stories/.
//
// Business rules (docs/business/financial_account/context_decision.md):
// - opening-transfer-and-team-payment-join-the-types — a transfer is two rows in one act: `transfer` out of one of the
//   team's accounts and `transfer` into another; the team's total nets to zero.
// - the-log-keeps-the-day-the-money-moved — a day after today cannot be picked (the DatePicker's max), and the server
//   refuses one too (errFutureDay).
// - an-unknown-account-is-filled-in-or-moved-in — an unknown account comes only from the listener and is only ever
//   transferred out of (its page's one button reads *Transfer Out*).
// - seeing-is-team-wide-moving-is-admin-and-up — selling CS and warehouse Staff only read.
// - financial-accounts-serve-their-changes-and-their-types (analytic) — Account changes carries a `transfer` column per
//   account: Analytic writes the out leg −Rp …, the in leg bare Rp ….
//
// THE WHEN, as the person does it: on the From account's page (/financial-accounts/<id>), Transfer — on an unknown
// account Transfer Out — (account-transfer-button-<id>) → the dialog (`transfer`): To (`transfer-to` →
// `transfer-to-option-<id>`), the amount (`transfer-amount`), the day the money moved (`transfer-on`, today by default),
// the note (`transfer-note`), Transfer (`transfer-save`).
//
// GROUND (beforeAll, as root, through the API from the test runner): one selling team (the owner, a CS) and one
// warehouse team (a Staff). The owner's accounts per given: given 1 Account 1 at Rp 1.000.000 and Account 3 at Rp 0;
// given 5 Account 1 at Rp 500.000 (the given names no balance) and Account 3 at Rp 0; given 9 the unknown account —
// Shop 1's withdrawal of Rp 300.000 names no account (pushed to the withdrawal listener's route as Pub/Sub would deliver
// it) — and Account 2 at Rp 500.000 (the given names no balance). The regression test: a BCA of Rp 1.000.000 per refused
// role; the CS sends to the owner's given-1 Account 1, the Staff to a second warehouse BCA.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-acct-transfer-pass-1";

type Side = "selling" | "warehouse";
type Role = { given: string; role: string; key: string; side: Side };

const SOWN: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown", side: "selling" };
// The roles with no transfer act — the regression test's.
const LOOKERS: Role[] = [
  { given: "selling:cs", role: "ROLE_SELLING_CS", key: "scs", side: "selling" },
  { given: "warehouse:staff", role: "ROLE_WAREHOUSE_STAFF", key: "wstf", side: "warehouse" },
];
const SIDES: Side[] = ["selling", "warehouse"];

// The givens' cases, verbatim from transfer.md — the marking script finds the tests by them.
const C1 = `Account 1 Rp 1.000.000 · Account 3 Rp 0 · Rp 200.000 from Account 1 to Account 3 · today · note "ShopeePay top-up"`;
const C5 = "from Account 1 to Account 3 · day tomorrow";
const C9 = "unknown account Rp 300.000 from Shop 1 · from the unknown account to Account 2";

const NOTE = "ShopeePay top-up";
const OPENING = 500_000; // an account whose given names no balance
const MOVED = 50_000; // given 5's amount
const MELATI_WITHDRAWAL = 300_000;

const TRANSFER_RPC = "financial_account.v1.FinancialAccountService/FinancialAccountTransfer";
const CHANGES = "metrics/financial_accounts";

// A username is lowercase letters and digits only.
const username = (key: string) => `e2eftrf${key}${SUFFIX}`;
const teamName = (s: Side) => `E2E Transfer Akun ${s} ${SUFFIX}`;
// At most 10 characters: "FT", the side's letter, the 6-digit SUFFIX.
const tag = (s: Side) => (s === "selling" ? "S" : "W");
const bcaName = (g: number | string, key: string) => `E2E BCA ${g} ${key} ${SUFFIX}`;
const spName = (g: number, key: string) => `E2E ShopeePay ${g} ${key} ${SUFFIX}`;
const MELATI = `E2E Melati Transfer ${SUFFIX}`;
const TIKTOK = `E2E BCA TikTok ${SUFFIX}`;

// The business's day (Jakarta), `n` days from today.
const dayFrom = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// Rupiah as the app prints it: "Rp 1.400.000", "−Rp 200.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;

const ground = {
  team: {} as Record<Side, string>,
  // the owner's Account 1 (BCA) and Account 3 (ShopeePay) per given (1 and 5)
  bca: {} as Record<number, string>,
  sp: {} as Record<number, string>,
  // given 9: the unknown account (Shop 1's withdrawal) and Account 2 (BCA TikTok)
  unknown: "",
  tiktok: "",
  // the regression test: each refused role's BCA, by its key, and the warehouse Staff's account to send to
  looker: {} as Record<string, string>,
  warehouseTo: "",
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

const transfersOf = async (token: string, teamId: string, accountId: string) =>
  (await rowsOf(token, teamId, accountId)).filter((r) => r.changeType === "FINANCIAL_ACCOUNT_CHANGE_TYPE_TRANSFER");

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

const KIND = {
  bank: { type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT", provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA" },
  wallet: { type: "FINANCIAL_ACCOUNT_TYPE_WALLET", provider: "FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY" },
} as const;

/** An account of the team's, opened today at `opening`. */
async function account(teamId: string, name: string, number: string, opening: number, kind: keyof typeof KIND) {
  const res = await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId,
    ...KIND[kind],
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

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  for (const s of SIDES) {
    const team = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
      name: teamName(s),
      teamCode: `FT${tag(s)}${SUFFIX}`,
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
        name: `Transfer ${r.given} ${SUFFIX}`,
        role: r.role,
      });
    }
  }

  // Given 9: the selling team's unknown account — Rp 300.000 withdrawn by Shop 1 (shop Melati), which names no
  // account — and Account 2 (BCA TikTok), active.
  const sellingTeam = ground.team.selling;
  const shop = String(
    (
      await asRoot<{ shop: { id: string } }>("selling.v1.ShopService/ShopCreate", {
        teamId: sellingTeam,
        name: MELATI,
        shopCode: `FTM${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await pushWithdrawal(`e2e-ftrf-melati-${tag("selling")}-${SUFFIX}`, sellingTeam, shop, -MELATI_WITHDRAWAL);
  await expect
    .poll(async () => (await listIds(await root(), sellingTeam, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] }))[0] ?? "", {
      timeout: 30_000,
      message: "selling's unknown account",
    })
    .not.toBe("");
  ground.unknown = (await listIds(await root(), sellingTeam, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] }))[0]!;
  ground.tiktok = await account(sellingTeam, TIKTOK, `E2E-FTRF-9T-${SOWN.key}-${SUFFIX}`, OPENING, "bank");

  // Givens 1 and 5: the owner's Account 1 (BCA) and Account 3 (ShopeePay, at Rp 0).
  const openings: [number, number][] = [
    [1, 1_000_000],
    [5, OPENING],
  ];
  for (const [g, opening] of openings) {
    ground.bca[g] = await account(sellingTeam, bcaName(g, SOWN.key), `E2E-FTRF-${g}B-${SOWN.key}-${SUFFIX}`, opening, "bank");
    ground.sp[g] = await account(sellingTeam, spName(g, SOWN.key), `E2E-FTRF-${g}P-${SOWN.key}-${SUFFIX}`, 0, "wallet");
  }

  // The regression test: a BCA of Rp 1.000.000 per refused role, and a second warehouse BCA for the Staff to send to
  // (the selling CS sends to the owner's given-1 Account 1).
  for (const r of LOOKERS) {
    ground.looker[r.key] = await account(ground.team[r.side], bcaName("r", r.key), `E2E-FTRF-RB-${r.key}-${SUFFIX}`, 1_000_000, "bank");
  }
  ground.warehouseTo = await account(ground.team.warehouse, `E2E BCA to ${SUFFIX}`, `E2E-FTRF-RT-${SUFFIX}`, 0, "bank");
});

// ── the screen ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Signed in as the role, in its side's team, on the account's page. */
async function openAccount(page: Page, r: Role, accountId: string, name: string) {
  await signInAs(page, username(r.key), PASSWORD, ground.team[r.side]);
  await page.goto(`/financial-accounts/${accountId}`);
  await expect(page.getByTestId("team-switcher")).toContainText(teamName(r.side));
  await expect(page.getByTestId("account-name-heading")).toHaveText(name);
}

/** The account's page again, as the signed-in role. */
async function revisit(page: Page, accountId: string, name: string) {
  await page.goto(`/financial-accounts/${accountId}`);
  await expect(page.getByTestId("account-name-heading")).toHaveText(name);
}

/** THE WHEN's door: Transfer on the From account's page, the dialog open. */
async function openTransfer(page: Page, from: string): Promise<Locator> {
  await page.getByTestId(`account-transfer-button-${from}`).click();
  const dialog = page.getByTestId("transfer");
  await expect(dialog).toBeVisible();

  return dialog;
}

/** The To picker opened — its options are inline in the dialog. */
async function openTo(page: Page) {
  await page.getByTestId("transfer-to").click();
}

async function pickTo(page: Page, to: string) {
  await openTo(page);
  const option = page.getByTestId(`transfer-to-option-${to}`);
  await expect(option).toBeVisible();
  await option.click();
  await expect(option).toBeHidden();
}

/** Transfer pressed — the answer awaited (200) and the dialog closed. */
async function save(page: Page) {
  const answered = page.waitForResponse((res) => res.url().endsWith(`/warehouse.${TRANSFER_RPC}`));
  await page.getByTestId("transfer-save").click();
  expect((await answered).status()).toBe(200);
  await expect(page.getByTestId("transfer")).toBeHidden();
}

/** The day picker opened on the dialog's day. */
async function openCalendar(page: Page): Promise<Locator> {
  await page.getByTestId("transfer-on").click();
  const content = page.getByTestId("transfer-on-content");
  await expect(content).toBeVisible();

  return content;
}

const dayCell = (content: Locator, iso: string) =>
  content.locator(`[data-part="table-cell-trigger"][data-value="${iso}"]:not([data-outside-range])`).filter({ visible: true });

/** A statement row's cells: Date · Type · Description · Change · Balance. */
const cellsOf = (page: Page, logId: string) => page.getByTestId(`account-log-row-${logId}`).locator("td");

/** The team's total on the Akun list, once it has answered. */
async function teamTotal(page: Page): Promise<string> {
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  const value = page.getByTestId("account-total-team-value");
  await expect(value).toHaveText(/Rp/);

  return (await value.innerText()).trim();
}

// ── 1 · Rp 200.000 from Account 1 (Rp 1.000.000) to Account 3 (Rp 0), today, note "ShopeePay top-up" ───────────────

test.describe(`selling:owner wants to move money between accounts (${C1})`, () => {
  test(`selling:owner transfer (${C1})`, async ({ page }) => {
    const [bca, sp] = [ground.bca[1]!, ground.sp[1]!];
    const teamId = ground.team.selling;
    const token = await tokenOf(username(SOWN.key), PASSWORD);

    // The given: ShopeePay at Rp 0, BCA at Rp 1.000.000 — and the team's total before.
    await openAccount(page, SOWN, sp, spName(1, SOWN.key));
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(0));
    const totalBefore = await teamTotal(page);
    await revisit(page, bca, bcaName(1, SOWN.key));
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(1_000_000));

    // The WHEN: Rp 200.000 to ShopeePay, today (the dialog's default day), with the note.
    await openTransfer(page, bca);
    await pickTo(page, sp);
    await page.getByTestId("transfer-amount").fill("200000");
    await page.getByTestId("transfer-note").fill(NOTE);
    await save(page);

    await test.step("then: Account 1 Rp 800.000, Account 3 Rp 200.000", async () => {
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(800_000));
      await revisit(page, sp, spName(1, SOWN.key));
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(200_000));
    });

    await test.step("then: a transfer row in each account, with the note", async () => {
      const [outLeg] = await transfersOf(token, teamId, bca);
      const [inLeg] = await transfersOf(token, teamId, sp);
      expect(outLeg, "BCA's transfer row").toBeTruthy();
      expect(inLeg, "ShopeePay's transfer row").toBeTruthy();
      expect((await transfersOf(token, teamId, bca)).length).toBe(1);
      expect((await transfersOf(token, teamId, sp)).length).toBe(1);

      // On ShopeePay's page (open now): Transfer, +Rp 200.000, the note.
      const inCells = cellsOf(page, inLeg!.id);
      await expect(inCells.nth(1)).toHaveText("Transfer");
      await expect(inCells.nth(2)).toContainText(NOTE);
      await expect(inCells.nth(3)).toHaveText(`+${rp(200_000)}`);

      // On BCA's page: Transfer, −Rp 200.000, the note.
      await revisit(page, bca, bcaName(1, SOWN.key));
      const outCells = cellsOf(page, outLeg!.id);
      await expect(outCells.nth(1)).toHaveText("Transfer");
      await expect(outCells.nth(2)).toContainText(NOTE);
      await expect(outCells.nth(3)).toHaveText(rp(-200_000));
    });

    await test.step("then: total balance unchanged", async () => {
      expect(await teamTotal(page)).toBe(totalBefore);
    });

    await test.step("then: recorded in finance analytic metric", async () => {
      // Analytic › Account changes by account over the last 7 days, narrowed to the two accounts: the out leg on BCA,
      // the in leg on ShopeePay (re-read until the figures land).
      await expect(async () => {
        await page.goto(`/analytic?g=account&m=${CHANGES}&r=7d&acc=${bca},${sp}`);
        await expect(page.getByTestId(`analytic-cell-${bca}-transfer`)).toHaveText(rp(-200_000), { timeout: 3_000 });
        await expect(page.getByTestId(`analytic-cell-${sp}-transfer`)).toHaveText(rp(200_000), { timeout: 3_000 });
      }).toPass({ timeout: 40_000 });
      await expect(page.getByTestId(`analytic-row-${sp}`)).toContainText(spName(1, SOWN.key));
    });
  });
});

// ── 5 · tomorrow ─────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe(`selling:owner wants to move money between accounts (${C5})`, () => {
  test(`selling:owner transfer (${C5})`, async ({ page }) => {
    const [bca, sp] = [ground.bca[5]!, ground.sp[5]!];
    const teamId = ground.team.selling;
    const token = await tokenOf(username(SOWN.key), PASSWORD);
    const tomorrow = dayFrom(1);

    await openAccount(page, SOWN, bca, bcaName(5, SOWN.key));

    // The WHEN: to ShopeePay, tomorrow tried on the calendar.
    await openTransfer(page, bca);
    await pickTo(page, sp);
    await page.getByTestId("transfer-amount").fill(String(MOVED));
    const trigger = page.getByTestId("transfer-on");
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
      const refused = await send(token, TRANSFER_RPC, { teamId, fromAccountId: bca, toAccountId: sp, amount: MOVED, occurredOn: tomorrow, note: "" });
      expect(refused.status, refused.text).toBe(400);
      expect(refused.text).toContain("future");
      expect(await transfersOf(token, teamId, bca)).toHaveLength(0);
    });
  });
});

// ── 9 · transfer out of the unknown account (Rp 300.000 from Shop 1) into Account 2 ──────────────────────────────────

test.describe(`selling:owner wants to move a withdrawal into its real account (${C9})`, () => {
  test(`selling:owner transfer out (${C9})`, async ({ page }) => {
    const { unknown, tiktok } = ground;
    const teamId = ground.team.selling;
    const token = await tokenOf(username(SOWN.key), PASSWORD);

    // The given: Account 2 (BCA TikTok) active (Rp 500.000), and the unknown account holding Shop 1's Rp 300.000.
    expect(await listIds(token, teamId, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] })).toContain(unknown);
    await openAccount(page, SOWN, tiktok, TIKTOK);
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(OPENING));
    await revisit(page, unknown, MELATI);
    await expect(page.getByTestId("account-unknown-explained")).toBeVisible();
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(MELATI_WITHDRAWAL));

    // The WHEN: Transfer Out on the unknown account's page → To BCA TikTok, the whole Rp 300.000, today.
    await expect(page.getByTestId(`account-transfer-button-${unknown}`)).toHaveText(/Transfer Out/);
    await openTransfer(page, unknown);
    await pickTo(page, tiktok);
    await page.getByTestId("transfer-amount").fill(String(MELATI_WITHDRAWAL));
    await save(page);

    await test.step("then: unknown account Rp 0", async () => {
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(0));
      // Its out leg: one transfer row, −Rp 300.000, nothing left after it.
      const out = await transfersOf(token, teamId, unknown);
      expect(out).toHaveLength(1);
      expect(out[0]!.change).toBe(-MELATI_WITHDRAWAL);
      expect(out[0]!.balanceAfter ?? 0).toBe(0); // proto3 JSON drops a zero
      const cells = cellsOf(page, out[0]!.id);
      await expect(cells.nth(1)).toHaveText("Transfer");
      await expect(cells.nth(3)).toHaveText(rp(-MELATI_WITHDRAWAL));
    });

    await test.step("then: Account 2 +Rp 300.000", async () => {
      await revisit(page, tiktok, TIKTOK);
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(OPENING + MELATI_WITHDRAWAL));
      // Its in leg: one transfer row, +Rp 300.000.
      const inLeg = await transfersOf(token, teamId, tiktok);
      expect(inLeg).toHaveLength(1);
      expect(inLeg[0]!.change).toBe(MELATI_WITHDRAWAL);
      expect(inLeg[0]!.balanceAfter).toBe(OPENING + MELATI_WITHDRAWAL);
      const cells = cellsOf(page, inLeg[0]!.id);
      await expect(cells.nth(1)).toHaveText("Transfer");
      await expect(cells.nth(3)).toHaveText(`+${rp(MELATI_WITHDRAWAL)}`);
    });
  });
});

// ── regression · selling CS and warehouse Staff only read: the server refuses their transfer ───────────────────────────

test.describe("regression: the server refuses a transfer to the roles with no transfer act", () => {
  test("regression: the server refuses selling:cs's and warehouse:staff's transfer", async () => {
    // API only, no page: under each role's own token, a transfer from a BCA of its team to another account of the team is
    // refused (the screens' side — no Transfer button for them — is FD Members.stories.tsx, given 12).
    for (const r of LOOKERS) {
      const bca = ground.looker[r.key]!;
      const teamId = ground.team[r.side];
      const token = await tokenOf(username(r.key), PASSWORD);

      await test.step(`regression: the server refuses the ${r.given.replace(":", " ")}'s transfer`, async () => {
        const other = r.side === "selling" ? ground.bca[1]! : ground.warehouseTo;
        const refused = await send(token, TRANSFER_RPC, { teamId, fromAccountId: bca, toAccountId: other, amount: MOVED, occurredOn: today(), note: "" });
        expect(refused.status, refused.text).toBe(403);
      });
    }
  });
});
