import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { openShops } from "../shared/pickers";
import { expenseCardValue, inExpenseDetails } from "../shared/expense_strip";

// ── record expense — docs/acceptances/financial_account/expense.md (§ record), its e2e given as selling:owner ─────────
//
// Decision e2e-tests-one-role: an e2e given runs as its ONE role cell — selling:owner. Who else may record is proven by
// the Go tests; the givens typed lower by their own cheaper tests. This spec checks:
// - given 1 (e2e) — payroll Rp 1.000.000 · Account 1 operational → record expense → `payroll and month total increase
//   by the amount`. The same test reads the lower thens of that case: given 2's `expense shown with who recorded it`
//   (frontend), given 3's `recorded in expense analytic metric` (unittest), given 4's `operational account decreases
//   by the amount` (integration).
// - given 10 (unittest, still ⬜ untested — so its e2e test stays, at one role) — ads · no shop → `cannot record
//   expense`: a CONFLICT test (test.fail) — its then is the rule the owner reversed (see it below).
// - `regression:` an Iklan marketplace with no shop is recorded (#173) — the owner's and the admin's seat.
// - `regression:` any active account pays a Biaya (#247) — the owner on a seat of its own (prefix VH1): the dialog
//   offers every active account, none marked, never an archived or the `unknown` one; the server refuses those two.
// Removed — each proven by a cheaper test (EU = backend/services/expense_service/expense_v1/expense_acceptance_test.go,
// AD = backend/cmd/app_development/expense_acceptance_test.go, EX = frontend/src/pages/expenses/stories/Rows.stories.tsx):
// - selling:admin's given-1 test — doc 3 → EU TestExpenseAcceptance_3_PayrollInTheExpenseMetric, doc 4 → AD
//   TestExpenseAcceptance_4_PayrollLeavesTheAccount.
// - (October payroll recorded on 5 Nov · date 31 Oct), both roles — doc 5 → EU
//   TestExpenseAcceptance_5_PayrollCountedInItsOwnMonth, doc 6 → AD TestExpenseAcceptance_6_HistoryShowsItOnItsOwnDay.
// - (ads · shop), both roles — doc 7 → EX TheShopSitsUnderTheKind, doc 8 → EU
//   TestExpenseAcceptance_8_AdsInTheAdsMetricByShop, doc 9 → AD TestExpenseAcceptance_9_HistoryShowsItAsAdsExpense.
// - (team with no operational account), both roles — doc 11 → EU TestExpenseAcceptance_11_NoOperationalAccountRefused.
// - the eleven types' 22 tests (adjustment · uncovered transaction, bank fee, content · endorsement, tools · camera,
//   equipment · office chair, electricity, kitchen · team meals, internet · data package, basic salary, bonus · target
//   reached, contributions) — docs 12–33 → EU TestExpenseAcceptance_12_Discrepancy … _32_Contributions and AD
//   TestExpenseAcceptance_13_DiscrepancyLeavesTheAccount … _33_ContributionsLeaveTheAccount.
//
// Seed words → this spec's data: Account 1 = the seat's "E2E Rec BCA <tag> V<suffix>" (bank BCA, opened at
// Rp 10.000.000, active) · Shop 1 = the seat's "E2E Rec Shop <tag> V<suffix>" · User 1 = the seat's
// selling:owner user ("Rec <tag> Owner V<suffix>").
//
// Business rules (docs/business/financial_account/context_decision.md):
// - an-expense-must-name-the-account-that-paid — every expense names an ACTIVE account of the team, which goes down by
//   the amount; since any-active-account-pays (owner, 2026-12-04, #247) any active one, none marked operational (the
//   givens' "Account 1 operational" seat is still marked by its fixture, which the API keeps until #248).
// - an-expense-names-a-shop-only-for-ads (read per type) — Iklan marketplace names the team's shop; since its 🔄 of
//   2026-11-30 (owner: *"shop in selling expense should optional"*, #173) the shop is optional there — given 10's
//   *cannot record expense* is the old rule (its conflict test), the built one is the `regression:` describe after it.
// - expense-types-sit-under-groups — each type under its group (Iklan, Gaji, Operasional, Lainnya); Biaya's group cards
//   (each type's line behind its card's Rincian ›) and the Total card — the read-only card strip since #460
//   (the-expenses-list-takes-the-list-shape); the Expenses metric counts each type in its GROUP's field and in `total`.
//
// The WHEN, as the person does it: /expenses → Catat biaya (`open-record-cost`) → the type, the amount, Paid from (the
// one operational account is picked by itself), a note → Save. Recorded THROUGH THE DIALOG by the seat's user.
//
// GROUND (beforeAll, as root, through the API): one SELLING TEAM per seat — root its owner, the role user its member —
// so the cards and the metric read exactly this test's amount: given 1 (the owner), given 10 (the owner, with a
// shop), the #173 regression (seat 90: the owner and the admin, a shop each). Each team has one BCA account opened at
// Rp 10.000.000 on the first day of last month (any active account pays).
//
// How the thens are read:
// - `payroll and month total increase by the amount` — Biaya's card strip on this month (the page opens on it), Rp 0
//   before the WHEN: the Payroll card (`expenses-card-payroll-value`) and the Total card (`expenses-card-total-value`)
//   each read Rp 1.000.000 after (#460, the-expenses-list-takes-the-list-shape — the month card is gone).
// - `expense shown with who recorded it` — the new row, its Recorded by (`expense-by-<id>`) the owner's name.
// - `recorded in expense analytic metric` — MetricData (metrics/expenses, the summary over today) as the owner: its
//   `payroll` field and `total` read the amount.
// - `operational account decreases by the amount` — the account's own page, POLLED (the post is event-driven: expense
//   service publishes, the Pub/Sub emulator pushes, financial_account's listener posts): Rp 10.000.000 − the amount.
// - `cannot record expense` (given 10) — on BOTH layers: the form holds (Save disabled, the shop listed as missing),
//   the same ExpenseCreate sent anyway with the owner's token is refused, and ExpenseList holds nothing.

const SUFFIX = Date.now().toString().slice(-6);
// This spec's own letter, beside the suffix, in every team code, account number, username and name.
const MARK = "V";
const PASSWORD = "e2e-record-pass-1";
const OPENING = 10_000_000;
const ADS_METRIC = "metrics/ads";
const EXPENSES_METRIC = "metrics/expenses";
const CREATE = "expense.v1.ExpenseService/ExpenseCreate";

const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// proto3 JSON leaves a zero out — read it as 0.
const n = (v: number | undefined) => v ?? 0;

/** Today, as a Jakarta day — the business's day. */
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

/** The last day of the previous Jakarta month. */
function lastDayOfPreviousMonth(): string {
  const [y, m] = today().split("-").map(Number) as [number, number];

  return new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
}
// The accounts open on the first day of last month — before anything this spec records.
const OPENING_ON = `${lastDayOfPreviousMonth().slice(0, 7)}-01`;

const ROLES = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "O", word: "Owner" },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "A", word: "Admin" },
] as const;
type Role = (typeof ROLES)[number];
// The e2e givens' one role cell — selling:owner; selling:admin keeps only its seat in the #173 regression.
const OWNER = ROLES[0];

// Given 1 (payroll Rp 1.000.000 · Account 1 operational) — the owner's seat.
const PAYROLL_GIVEN = 1;
// Given 10 (ads · no shop) is the owner's alone: its then is the rule the owner reversed on 2026-11-30 (its conflict test).
const ADS_NO_SHOP = 10;
// The seats of the no-shop Iklan regression (#173) — a number no given uses, so no acceptance id reads into it.
const NO_SHOP = 90;
const WITH_SHOP = new Set([ADS_NO_SHOP, NO_SHOP]);

// One (given, role)'s ground.
interface Seat {
  tag: string;
  team: string;
  account: string;
  accountName: string;
  shop: string;
  shopName: string;
  username: string;
  name: string;
}
const seats = new Map<string, Seat>();
const seatOf = (given: number, r: Role): Seat => {
  const s = seats.get(`${given}${r.key}`);
  if (!s) throw new Error(`no ground for given ${given} · ${r.given}`);

  return s;
};

test.describe.configure({ timeout: 120_000 });

// An RPC as the signed-in person — the status and the JSON, so a refusal is asserted as well as a success.
async function send(page: Page, method: string, body: unknown): Promise<{ status: number; json: Record<string, any> }> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });

      return { status: res.status, json: (await res.json()) as Record<string, any> };
    },
    [method, body, API_URL] as const,
  );
}

// The same, failing by name when refused.
async function rpc<T = Record<string, any>>(page: Page, method: string, body: unknown): Promise<T> {
  const res = await send(page, method, body);
  if (res.status !== 200) throw new Error(`${method}: ${res.status} ${JSON.stringify(res.json)}`);

  return res.json as T;
}

// GROUND for one (given, role): its selling team, its role user, its operational account, its shop (WITH_SHOP seats).
async function makeSeat(page: Page, given: number, r: Role): Promise<Seat> {
  const tag = `${String(given).padStart(2, "0")}${r.key}`;
  const team = (
    await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
      type: "TEAM_TYPE_SELLING",
      name: `E2E Rec ${tag} ${MARK}${SUFFIX}`,
      teamCode: `${MARK}${tag}${SUFFIX}`,
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;

  // A username is lowercase letters and digits only.
  const username = `e2e${MARK}${tag}${SUFFIX}`.toLowerCase();
  const name = `Rec ${tag} ${r.word} ${MARK}${SUFFIX}`;
  await rpc(page, "user.v1.UserService/CreateUser", { teamId: team, username, password: PASSWORD, name, role: r.role });

  // ⚠ Seeded BEFORE the Biaya page opens: Paid from reads the operational accounts once, as reference data
  // (expense_selling_wants_to_see_a_months_spending.spec.ts says why). One account, so the form picks it by itself.
  const accountName = `E2E Rec BCA ${tag} ${MARK}${SUFFIX}`;
  const account = (
    await rpc<{ account: { id: string } }>(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: team,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: accountName,
      holderName: "E2E",
      accountNumber: `${MARK}${SUFFIX}${tag}`,
      openingBalance: OPENING,
      openingOn: OPENING_ON,
    })
  ).account.id;

  let shop = "";
  let shopName = "";
  if (WITH_SHOP.has(given)) {
    shopName = `E2E Rec Shop ${tag} ${MARK}${SUFFIX}`;
    shop = (
      await rpc<{ shop: { id: string } }>(page, "selling.v1.ShopService/ShopCreate", {
        teamId: team,
        name: shopName,
        shopCode: `${MARK}${tag}${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id;
  }

  return { tag, team, account, accountName, shop, shopName, username, name };
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  // Givens 1 and 10: the owner's seat alone. The #173 regression: a seat per role (each reads the other's shop as
  // another team's).
  const jobs: (readonly [number, Role])[] = [
    [PAYROLL_GIVEN, OWNER],
    [ADS_NO_SHOP, OWNER],
    ...ROLES.map((r) => [NO_SHOP, r] as const),
  ];
  // A few at a time — each seat's own calls stay in order.
  for (let i = 0; i < jobs.length; i += 4) {
    await Promise.all(
      jobs.slice(i, i + 4).map(async ([g, r]) => {
        seats.set(`${g}${r.key}`, await makeSeat(page, g, r));
      }),
    );
  }

  await page.close();
});

// The role user, signed in, on its team's Biaya page — nothing recorded yet.
async function openExpenses(page: Page, s: Seat) {
  await signIn(page, s.username, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), s.team);
  await page.goto("/expenses");
  await expect(page.getByTestId("expenses-empty")).toBeVisible();
  await expect(expenseCardValue(page, "total")).toHaveText("Rp 0");
}

// The dialog filled up to Save: the type, the amount, (the shop), Paid from read, a note.
async function fillForm(page: Page, s: Seat, o: { type: string; amount: number; note: string; shop?: boolean }) {
  await page.getByTestId("open-record-cost").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.getByTestId("expense-type-select").click();
  await page.getByTestId(`expense-type-select-${o.type}`).click();
  await page.getByTestId("expense-amount").fill(String(o.amount));
  if (o.shop) {
    await openShops(dialog);
    await dialog.getByTestId(`shop-select-option-${s.shop}`).click();
  }
  await page.getByTestId("expense-note").fill(o.note);

  return dialog;
}

// WHEN — record expense: the filled dialog saved; the expense ExpenseCreate answered with.
async function record(
  page: Page,
  s: Seat,
  o: { type: string; amount: number; note: string; shop?: boolean },
): Promise<{ id: string; occurredAt: string }> {
  const dialog = await fillForm(page, s, o);
  // The team's one operational account, picked by itself.
  await expect(page.getByTestId("expense-paid-from")).toContainText(s.accountName);
  await expect(page.getByTestId("submit-cost")).toBeEnabled();

  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`/warehouse.${CREATE}`)),
    page.getByTestId("submit-cost").click(),
  ]);
  expect(answer.status(), "ExpenseCreate").toBe(200);
  const body = (await answer.json()) as { expense: { id: string; occurredAt: string } };
  await expect(dialog).toBeHidden();

  return body.expense;
}

// The account's own page, re-read until the listener's post has landed.
async function balanceIs(page: Page, account: string, text: string) {
  await expect
    .soft(async () => {
      await page.goto(`/financial-accounts/${account}`);
      await expect(page.getByTestId("account-detail-balance")).toHaveText(text, { timeout: 3_000 });
    })
    .toPass({ timeout: 45_000 });
}

type Figures = Record<string, number | undefined>;
interface MetricDataAnswer {
  metricDatas: { adsSummary?: Figures; expensesSummary?: Figures }[];
}

// The team's analytic figures over one day, as the signed-in person reads them (every member reads its team's).
async function figures(page: Page, teamId: string, day: string) {
  const res = await rpc<MetricDataAnswer>(page, "expense.v1.ExpenseAnalyticService/MetricData", {
    teamId,
    groupBy: "GROUP_TYPE_SUMMARY",
    filters: [{ dateRangeFilter: { dateMin: day, dateMax: day } }],
    metricIds: [ADS_METRIC, EXPENSES_METRIC],
  });

  return { ads: res.metricDatas[0]?.adsSummary ?? {}, expenses: res.metricDatas[1]?.expensesSummary ?? {} };
}

// The Expenses metric's group field and total read the amount today.
async function expenseMetricReads(page: Page, teamId: string, field: string, amount: number) {
  await expect
    .soft(async () => {
      const f = await figures(page, teamId, today());
      expect({ [field]: n(f.expenses[field]), total: n(f.expenses.total) }).toEqual({ [field]: amount, total: amount });
    })
    .toPass({ timeout: 30_000 });
}

// How many expense rows the team holds, any day — the "nothing stored" of a refused record.
async function storedRows(page: Page, teamId: string): Promise<number> {
  const listed = await rpc<{ ids?: string[] }>(page, "expense.v1.ExpenseService/ExpenseList", {
    teamId,
    filter: {},
    page: { page: 1, limit: 10 },
  });

  return (listed.ids ?? []).length;
}

// Given 1 (e2e) — the owner records a payroll of Rp 1.000.000, paid from Account 1, the team's operational account.
test.describe("selling:owner wants to record a cost (payroll Rp 1.000.000 · Account 1 operational)", () => {
  test("selling:owner record expense (payroll Rp 1.000.000 · Account 1 operational)", async ({ page }) => {
    const s = seatOf(PAYROLL_GIVEN, OWNER);
    const amount = 1_000_000;
    const note = `E2E payroll ${s.tag} ${SUFFIX}`;
    await openExpenses(page, s);
    await expect(expenseCardValue(page, "payroll")).toHaveText("Rp 0");

    // WHEN — Gaji › Gaji pokok, Rp 1.000.000, today, paid from the operational account.
    const expense = await record(page, s, { type: "basicSalary", amount, note });

    await test.step("then: expense shown with who recorded it", async () => {
      await expect.soft(page.getByTestId(`expense-row-${expense.id}`)).toContainText(note);
      await expect.soft(page.getByTestId(`expense-by-${expense.id}`)).toContainText(s.name);
    });

    await test.step("then: payroll and month total increase by the amount", async () => {
      await expect.soft(expenseCardValue(page, "payroll")).toHaveText(rp(amount));
      await expect.soft(expenseCardValue(page, "total")).toHaveText(rp(amount));
    });

    await test.step("then: recorded in expense analytic metric", async () => {
      await expenseMetricReads(page, s.team, "payroll", amount);
    });

    await test.step("then: operational account decreases by the amount", async () => {
      await balanceIs(page, s.account, rp(OPENING - amount));
    });
  });
});

// CONFLICT — given 10's then is the rule of 2026-11-04 (an ADS expense MUST name a shop). The owner reversed it on
// 2026-11-30 (an-expense-names-a-shop-only-for-ads 🔄: *"shop in selling expense should optional"*, built as #173): an
// Iklan marketplace with no shop now saves, reading *No shop*. The then is still checked word for word, the owner's role
// alone — it fails, as expected, until the row is rewritten; what IS built is the `regression:` describe below.
test.describe("selling:owner wants to record a cost (ads · no shop)", () => {
  const r = ROLES[0];
  test("selling:owner record expense (ads · no shop)", async ({ page }) => {
    test.fail(
      true,
      "conflict: an-expense-names-a-shop-only-for-ads (🔄 2026-11-30, owner: shop in selling expense should optional) — an Iklan Marketplace with no shop now saves; the row's then is the old rule",
    );
    const s = seatOf(ADS_NO_SHOP, r);
    const amount = 400_000;
    const note = `E2E ads no shop ${s.tag} ${SUFFIX}`;
    await openExpenses(page, s);

    // WHEN — Iklan › Iklan marketplace, Rp 400.000, no shop picked.
    const dialog = await fillForm(page, s, { type: "adsMarketplace", amount, note });
    await expect(page.getByTestId("expense-paid-from")).toContainText(s.accountName);
    await expect(dialog.getByTestId("expense-shop-field")).toBeVisible();

    await test.step("then: cannot record expense", async () => {
      // The form holds — the shop listed as the one thing missing; Save disabled. The dialog is drawn by now: short waits.
      await expect.soft(page.getByTestId("expense-form-missing-shop")).toBeVisible({ timeout: 2_000 });
      await expect.soft(page.locator('[data-testid^="expense-form-missing-"]')).toHaveCount(1, { timeout: 2_000 });
      await expect.soft(page.getByTestId("submit-cost")).toBeDisabled({ timeout: 2_000 });

      // The same record sent anyway with the role's token, no shop: refused.
      const refused = await send(page, CREATE, {
        teamId: s.team,
        kind: "EXPENSE_KIND_ADS",
        type: "EXPENSE_TYPE_ADS_MARKETPLACE",
        amount,
        occurredAt: today(),
        note,
        financeAccountId: s.account,
      });
      expect.soft(refused.status).not.toBe(200);
      expect.soft(refused.json.code).toBe("invalid_argument");
      expect.soft(String(refused.json.message)).toContain("shop");

      // Nothing stored — on the server and on the screen.
      expect.soft(await storedRows(page, s.team)).toBe(0);
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toBeHidden();
      await page.reload();
      await expect.soft(page.getByTestId("expenses-empty")).toBeVisible({ timeout: 5_000 });
      await expect.soft(expenseCardValue(page, "total")).toHaveText("Rp 0", { timeout: 5_000 });
    });
  });
});

// ── regression: an Iklan marketplace with no shop is recorded (#173) ─────────────────────────────────────────────────
//
// What the 🔄 of an-expense-names-a-shop-only-for-ads built, per role, on a team of its own that HAS a shop (seat 90):
// the record dialog keeps the shop field on Iklan marketplace, labelled *Shop (optional)* (en.json
// `expenses.shopOptional`), never lists it as missing, and Save sends shop 0; the Biaya row reads *No shop*
// (`expenses.noShop`, `data-shop-id="0"`); the Iklan card, its Iklan marketplace line (behind the card's Rincian › since
// #460, the-expenses-list-takes-the-list-shape) and the Total card rise by the amount. The server (the role's token)
// takes ExpenseCreate on Iklan marketplace with no shop, and still refuses
// a shop on any other type (InvalidArgument, `errShopIsForAdsOnly`) and another team's shop on ads (NotFound,
// `errShopNotTheTeams` — another team's shop reads as one that does not exist). No acceptance row covers it: every
// step is `regression: …`, and no title carries given 10's case.
test.describe("regression: selling owner · admin record an Iklan Marketplace with no shop (#173)", () => {
  for (const r of ROLES) {
    test(`${r.given} records an Iklan Marketplace naming no shop`, async ({ page }) => {
      const s = seatOf(NO_SHOP, r);
      // Another team's shop: the other role's seat, a team of its own.
      const other = seatOf(NO_SHOP, ROLES.find((x) => x.key !== r.key)!);
      const amount = 425_000;
      const byApi = 175_000;
      const note = `E2E ads no shop regression ${s.tag} ${SUFFIX}`;
      await openExpenses(page, s);
      await expect(expenseCardValue(page, "ads")).toHaveText("Rp 0");

      // Iklan › Iklan marketplace, Rp 425.000, no shop picked — the team's one shop is left out on purpose.
      const dialog = await fillForm(page, s, { type: "adsMarketplace", amount, note });
      await expect(page.getByTestId("expense-paid-from")).toContainText(s.accountName);

      await test.step("regression: the record dialog offers the shop as optional", async () => {
        const field = dialog.getByTestId("expense-shop-optional");
        await expect(field).toBeVisible();
        await expect(field.locator("label").first()).toHaveText("Shop (optional)");
        await expect(field.getByTestId("expense-shop-field")).toBeVisible();
      });

      await test.step("regression: no shop is listed as missing and Save is enabled", async () => {
        await expect(page.getByTestId("expense-form-missing-shop")).toHaveCount(0);
        await expect(page.locator('[data-testid^="expense-form-missing-"]')).toHaveCount(0);
        await expect(page.getByTestId("submit-cost")).toBeEnabled();
      });

      const expense = await test.step("regression: it saves, sending shop 0", async () => {
        const [answer] = await Promise.all([
          page.waitForResponse((res) => res.url().endsWith(`/warehouse.${CREATE}`)),
          page.getByTestId("submit-cost").click(),
        ]);
        expect(answer.status(), "ExpenseCreate").toBe(200);
        // proto3 JSON leaves a 0 out: absent reads as 0.
        const sent = answer.request().postDataJSON() as { shopId?: string };
        expect(String(sent.shopId ?? "0"), "the shop the dialog sent").toBe("0");
        const body = (await answer.json()) as { expense: { id: string; shopId?: string } };
        expect(String(body.expense.shopId ?? "0"), "the shop stored").toBe("0");
        await expect(dialog).toBeHidden();

        return body.expense;
      });

      await test.step("regression: the Biaya row reads No shop", async () => {
        await expect(page.getByTestId(`expense-row-${expense.id}`)).toContainText(note);
        const shop = page.getByTestId(`expense-shop-${expense.id}`);
        await expect(shop).toHaveText("No shop");
        await expect(shop).toHaveAttribute("data-shop-id", "0");
      });

      await test.step("regression: the month's Ads figure and total rise by the amount", async () => {
        await expect(expenseCardValue(page, "ads")).toHaveText(rp(amount));
        // The type line sits behind the Iklan card's Rincian › (a-breakdown-opens-from-rincian, #460).
        await inExpenseDetails(page, "ads", async (dialog) => {
          const line = dialog.getByTestId("expenses-total-type-adsMarketplace");
          await expect(line).toHaveText(new RegExp(`(^|[^\\d.])${escapeRe(rp(amount))}$`));
        });
        await expect(expenseCardValue(page, "total")).toHaveText(rp(amount));
      });

      const base = {
        teamId: s.team,
        amount: byApi,
        occurredAt: today(),
        note: `${note} api`,
        financeAccountId: s.account,
      };

      await test.step("regression: the server takes an Iklan marketplace with no shop from the role", async () => {
        const taken = await send(page, CREATE, { ...base, kind: "EXPENSE_KIND_ADS", type: "EXPENSE_TYPE_ADS_MARKETPLACE" });
        expect(taken.status, JSON.stringify(taken.json)).toBe(200);
        expect(String(taken.json.expense?.shopId ?? "0")).toBe("0");
        expect(await storedRows(page, s.team)).toBe(2);
      });

      await test.step("regression: the server still refuses a shop on any other type", async () => {
        // Operasional › Listrik naming the team's OWN shop.
        const refused = await send(page, CREATE, {
          ...base,
          kind: "EXPENSE_KIND_OPERATIONAL",
          type: "EXPENSE_TYPE_ELECTRICITY",
          shopId: s.shop,
        });
        expect(refused.status, JSON.stringify(refused.json)).toBe(400);
        expect(refused.json.code).toBe("invalid_argument");
        expect(String(refused.json.message)).toContain("only an ads expense names a shop");
      });

      await test.step("regression: the server refuses another team's shop on an Iklan marketplace", async () => {
        const refused = await send(page, CREATE, {
          ...base,
          kind: "EXPENSE_KIND_ADS",
          type: "EXPENSE_TYPE_ADS_MARKETPLACE",
          shopId: other.shop,
        });
        expect(refused.status, JSON.stringify(refused.json)).toBe(404);
        expect(refused.json.code).toBe("not_found");
        expect(String(refused.json.message)).toContain(`shop #${other.shop} is not one of this team's shops`);
        // Neither refusal stored a row.
        expect(await storedRows(page, s.team)).toBe(2);
      });
    });
  }
});

// ── regression: any active account pays a Biaya (#247) ─────────────────────────────────────────────────────────────
//
// any-active-account-pays (owner, 2026-12-04, reverses superseded-operational-accounts-pay-for-operations): Biaya's
// Paid from offers EVERY active account of the team — nobody marks one — and never an archived one or the team's
// `unknown` one (made by a shop's withdrawal before its bank was named; FinancialAccountSelect leaves it out), and Save
// pays from an account nobody marked. The server refuses an archived account and an unknown one (FailedPrecondition,
// errNotActive: "… is archived — it is not one of the team's active accounts" / "… has no bank named yet — …").
// Its own seat, prefix VH1 beside the spec's SUFFIX: a selling team, its owner, BCA Harian (Rp 10.000.000) and BCA Gaji
// (Rp 0) — active, never marked —, BCA Lama (opened at Rp 0, archived), and a shop whose withdrawal, pushed before any
// account names it, makes the team's unknown account. No acceptance row covers it (expense.md given 11 is the old
// rule's): no title carries a given's case.

const H1 = "H1";

// Settlement's withdrawal row, as the broker pushes it to financial_account's listener route
// (account_wants_to_archive_account.spec.ts's withdrawal).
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

test.describe("regression: any active account pays a Biaya (#247)", () => {
  // The seat (BCA Harian its `account`), and beside it BCA Gaji, the archived BCA Lama and the unknown account.
  const g = { seat: undefined as Seat | undefined, other: "", otherName: "", archived: "", archivedName: "", unknown: "" };
  const seat = (): Seat => {
    if (!g.seat) throw new Error("no ground for the #247 regression");

    return g.seat;
  };

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    const prefix = `${MARK}${H1}`;

    const team = String(
      (
        await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
          type: "TEAM_TYPE_SELLING",
          name: `E2E Rec ${H1} ${MARK}${SUFFIX}`,
          // At most 10 characters: "VH1", the 6-digit SUFFIX.
          teamCode: `${prefix}${SUFFIX}`,
          ownerUserId: ROOT_USER_ID,
        })
      ).team.id,
    );
    const username = `e2e${prefix}own${SUFFIX}`.toLowerCase();
    const name = `Rec ${H1} Owner ${MARK}${SUFFIX}`;
    await rpc(page, "user.v1.UserService/CreateUser", { teamId: team, username, password: PASSWORD, name, role: OWNER.role });

    // Bank BCA accounts, never marked operational; their numbers "VH1", the SUFFIX, the account's digit.
    const open = async (accountName: string, digit: number, openingBalance: number) =>
      String(
        (
          await rpc<{ account: { id: string } }>(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
            teamId: team,
            type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
            provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
            name: accountName,
            holderName: "E2E",
            accountNumber: `${prefix}${SUFFIX}${digit}`,
            openingBalance,
            openingOn: OPENING_ON,
          })
        ).account.id,
      );
    const accountName = `E2E Rec ${H1} BCA Harian ${MARK}${SUFFIX}`;
    const account = await open(accountName, 1, OPENING);
    g.otherName = `E2E Rec ${H1} BCA Gaji ${MARK}${SUFFIX}`;
    g.other = await open(g.otherName, 2, 0);
    g.archivedName = `E2E Rec ${H1} BCA Lama ${MARK}${SUFFIX}`;
    g.archived = await open(g.archivedName, 3, 0);
    await rpc(page, "financial_account.v1.FinancialAccountService/FinancialAccountArchive", {
      teamId: team,
      accountId: g.archived,
    });

    // The team's unknown account: its shop's withdrawal, pushed before any account names the shop
    // (a-shop-with-no-account-gets-an-unknown-one).
    const shopName = `E2E Rec ${H1} Shop ${MARK}${SUFFIX}`;
    const shop = String(
      (
        await rpc<{ shop: { id: string } }>(page, "selling.v1.ShopService/ShopCreate", {
          teamId: team,
          name: shopName,
          shopCode: `${prefix}S${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    const pushed = await page.request.post(`${API_URL}/event/financial-account-withdrawal/push`, {
      data: withdrawal(`e2e-rec-${prefix}-${SUFFIX}`, team, shop, -300_000),
    });
    expect(pushed.status(), "withdrawal push for the seat's shop").toBe(200);
    await expect
      .poll(
        async () => {
          const list = await rpc<{ ids?: string[] }>(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
            teamId: team,
            filter: { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] },
            dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
            page: { page: 1, limit: 10 },
          });
          g.unknown = String(list.ids?.[0] ?? "");

          return g.unknown;
        },
        { timeout: 30_000 },
      )
      .not.toBe("");

    g.seat = { tag: H1, team, account, accountName, shop, shopName, username, name };
    await page.close();
  });

  test("regression: selling owner records a Biaya paid from an account nobody marked (#247)", async ({ page }) => {
    const s = seat();
    const amount = 275_000;
    const note = `E2E any active account ${s.tag} ${SUFFIX}`;
    await openExpenses(page, s);
    // Gaji › Gaji pokok, Rp 275.000, a note — Paid from left to pick.
    const dialog = await fillForm(page, s, { type: "basicSalary", amount, note });

    await test.step("regression: Paid from offers every active account of the team, none of them marked (#247)", async () => {
      await expect(page.getByTestId("expense-no-account")).toHaveCount(0);
      const paidFrom = page.getByTestId("expense-paid-from");
      await expect(paidFrom).toBeEnabled();
      await paidFrom.click();
      await expect(page.getByTestId(`expense-paid-from-option-${s.account}`)).toContainText(s.accountName);
      await expect(page.getByTestId(`expense-paid-from-option-${g.other}`)).toContainText(g.otherName);
    });

    await test.step("regression: neither the archived account nor the team's unknown one is offered (#247)", async () => {
      await expect(page.getByTestId(`expense-paid-from-option-${g.archived}`)).toHaveCount(0);
      await expect(page.getByTestId(`expense-paid-from-option-${g.unknown}`)).toHaveCount(0);
      await expect(page.locator('[data-testid^="expense-paid-from-option-"]')).toHaveCount(2);
    });

    await test.step("regression: Save pays it from an account nobody marked — 200, the row listed (#247)", async () => {
      await page.getByTestId(`expense-paid-from-option-${s.account}`).click();
      await expect(page.getByTestId(`expense-paid-from-option-${s.account}`)).toBeHidden();
      await expect(page.getByTestId("expense-paid-from")).toContainText(s.accountName);
      await expect(page.getByTestId("submit-cost")).toBeEnabled();
      const [answer] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith(`/warehouse.${CREATE}`)),
        page.getByTestId("submit-cost").click(),
      ]);
      expect(answer.status(), `ExpenseCreate ${await answer.text()}`).toBe(200);
      const sent = answer.request().postDataJSON() as { financeAccountId?: string };
      expect(String(sent.financeAccountId), "the account the dialog sent").toBe(s.account);
      const body = (await answer.json()) as { expense: { id: string } };
      await expect(dialog).toBeHidden();
      await expect(page.getByTestId(`expense-row-${body.expense.id}`)).toContainText(note);
      await expect(expenseCardValue(page, "payroll")).toHaveText(rp(amount));
      await expect(expenseCardValue(page, "total")).toHaveText(rp(amount));
    });

    const base = {
      teamId: s.team,
      kind: "EXPENSE_KIND_PAYROLL",
      type: "EXPENSE_TYPE_BASIC_SALARY",
      amount: 125_000,
      occurredAt: today(),
      note: `${note} api`,
    };

    await test.step("regression: ExpenseCreate from an archived account is failed_precondition (#247)", async () => {
      const refused = await send(page, CREATE, { ...base, financeAccountId: g.archived });
      expect(refused.status, JSON.stringify(refused.json)).toBe(400);
      expect(refused.json.code).toBe("failed_precondition");
      expect(String(refused.json.message)).toContain(
        `${g.archivedName} is archived — it is not one of the team's active accounts`,
      );
    });

    await test.step("regression: ExpenseCreate from the team's unknown account is failed_precondition (#247)", async () => {
      const refused = await send(page, CREATE, { ...base, financeAccountId: g.unknown });
      expect(refused.status, JSON.stringify(refused.json)).toBe(400);
      expect(refused.json.code).toBe("failed_precondition");
      expect(String(refused.json.message)).toContain("has no bank named yet — it is not one of the team's active accounts");
      // Neither refusal stored a row: the dialog's expense is the team's only one.
      expect(await storedRows(page, s.team)).toBe(1);
    });
  });
});
