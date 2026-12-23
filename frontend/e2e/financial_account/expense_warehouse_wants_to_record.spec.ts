import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX } from "../shared/restock_helpers";
import { asRoot, login, signInAs, today } from "../shared/metric_ground";
import { expenseCard, expenseCardValue, inExpenseDetails } from "../shared/expense_strip";

// ── a warehouse records its expenses on Biaya — regression of #174 (+ #175's warehouse card and filter) ─────────────
//
// No acceptance row covers a warehouse's Biaya yet: every check is a step named `regression: …`, and no title carries
// a given's `(case)`.
//
// Business rules (docs/business/financial_account/context_decision.md):
// - a-warehouse-records-its-expenses — a warehouse team records its expenses on the same Biaya screen as a selling team,
//   in its Finance menu, for its owner and admin (its staff, like a selling CS, never): Gaji, Operasional and Lainnya;
//   no Iklan (it sells nothing, has no shops — so no shop field) and no Prive / Setoran modal (its Setor / Tarik Modal
//   stays on its account page). The server refuses either (InvalidArgument, naming why); the record / list / adjust /
//   cancel policies admit the warehouse owner and admin, refuse its staff (PermissionDenied).
// - biaya-is-a-menu-of-its-own (docs/technical/frontend/context_decision.md, #461) — Biaya is a line of the Finance
//   section of its own, right after the Accounts group (no longer its child); on /expenses that line is lit and no group
//   opens.
// - five-types-for-a-warehouses-costs — Sewa tempat, Bahan packing, Transport, Perbaikan (Operasional) and Upah harian
//   (Gaji) join the one list; a warehouse's Biaya draws no Iklan card and no Modal card on its card strip, and its
//   filter no longer offers the Iklan group, Prive or Setoran modal (`recordableTypes` — the strip reads it too).
// - the-expenses-list-takes-the-list-shape (docs/technical/frontend/financial_accounts_decision.md, #460) — the month
//   card is gone: the period's figures are READ-ONLY cards (`expenses-strip`: Total · Biaya · Uang masuk, then one card
//   per group the team may use), a group's type lines sit behind its card's Rincian › (a-breakdown-opens-from-rincian),
//   and Jenis is the filter bar's `expenses-filter-kind`. Read through ../shared/expense_strip.
//
// GROUND (beforeAll, as root, through the API from the test runner): ONE WAREHOUSE TEAM of this spec's own — its owner,
// admin and staff — with one BCA opened today at Rp 10.000.000, active (the account it pays from; the
// dialog picks it by itself). The tests run in this file's order (one worker, not fully parallel): the owner's figures
// are still read before its record, so the checks hold in any order.
//
// The people sign in with their own Login token (metric_ground's signInAs — no form). The UI under test is English:
// *Expenses* (nav.expenses), *Rent* (expenses.types…rent), *Daily wages · overtime*.

const PASSWORD = "e2e-wh-biaya-pass-1";
const TEAM_NAME = `E2E Biaya Warehouse ${SUFFIX}`;
const ACCOUNT_NAME = `E2E BYW BCA ${SUFFIX}`;
const OPENING = 10_000_000;
const CREATE = "expense.v1.ExpenseService/ExpenseCreate";
const LIST = "expense.v1.ExpenseService/ExpenseList";

// ExpenseKind — the group ids the picker's and the filter's test ids carry (a group card's id carries its word —
// expense_strip's `expenseCard(page, kind)` maps the number).
const KIND = { ads: 1, payroll: 2, operational: 3, other: 4 } as const;
// What a warehouse never records (a-warehouse-records-its-expenses): the Iklan group's types and the capital pair.
const NEVER = ["adsMarketplace", "contentEndorse", "prive", "capitalDeposit"] as const;
// #175's five types — in a warehouse's picker.
const NEW_TYPES = ["rent", "packingMaterial", "transport", "repairs", "dailyWages"] as const;

const ROLES = {
  owner: { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "own", word: "Owner" },
  admin: { given: "warehouse:admin", role: "ROLE_WAREHOUSE_ADMIN", key: "adm", word: "Admin" },
  staff: { given: "warehouse:staff", role: "ROLE_WAREHOUSE_STAFF", key: "stf", word: "Staff" },
} as const;
type Role = (typeof ROLES)[keyof typeof ROLES];

// A username is lowercase letters and digits only.
const username = (r: Role) => `e2ebyw${r.key}${SUFFIX}`;
const personName = (r: Role) => `Biaya WH ${r.word} ${SUFFIX}`;

// Rupiah as the app prints it: "Rp 1.250.000", "−Rp 50.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;
// …and back: a figure's text as a number.
const valueOf = (text: string) => {
  const digits = text.replace(/[^\d]/g, "");
  const v = digits === "" ? 0 : Number(digits);

  return /^\s*[-−]/.test(text) ? -v : v;
};
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A type's line in its group's Rincian (its `-type-<key>` line): its words, then its figure.
const endsWith = (n: number) => new RegExp(`(^|[^\\d.])${escapeRe(rp(n))}$`);

const ground = { team: "", account: "" };

// The browser keeps Jakarta's clock (the dialog pre-fills the BROWSER's day; the e2e PC's runner is UTC).
test.use({ timezoneId: "Asia/Jakarta" });
test.describe.configure({ timeout: 120_000 });

// ── the API ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** An RPC that may be refused, as `token`: its HTTP status and JSON body, never a throw. */
async function send(token: string, method: string, body: unknown): Promise<{ status: number; json: Record<string, any> }> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });

  return { status: res.status, json: (await res.json()) as Record<string, any> };
}

/** How many expense rows the team holds, any day (an empty period = every expense ever), asked as `token`. */
async function storedRows(token: string): Promise<number> {
  const res = await send(token, LIST, { teamId: ground.team, filter: {}, page: { page: 1, limit: 50 } });
  expect(res.status, `ExpenseList ${JSON.stringify(res.json)}`).toBe(200);

  return ((res.json.ids as string[] | undefined) ?? []).length;
}

// ── the ground ───────────────────────────────────────────────────────────────────────────────────────────────────────

test.beforeAll(async () => {
  test.setTimeout(120_000);

  const team = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
    type: "TEAM_TYPE_WAREHOUSE",
    name: TEAM_NAME,
    teamCode: `BYW${SUFFIX}`, // at most 10 characters
    ownerUserId: ROOT_USER_ID,
  });
  ground.team = String(team.team.id);

  for (const r of Object.values(ROLES)) {
    await asRoot("user.v1.UserService/CreateUser", {
      teamId: ground.team,
      username: username(r),
      password: PASSWORD,
      name: personName(r),
      role: r.role,
    });
  }

  // ⚠ Seeded BEFORE any Biaya page opens: Paid from reads the operational accounts once, as reference data.
  const account = await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: ground.team,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: ACCOUNT_NAME,
    holderName: "E2E",
    accountNumber: `BYW-${SUFFIX}-1`,
    openingBalance: OPENING,
    openingOn: today(),
  });
  ground.account = String(account.account.id);
});

// ── the screen ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** The role, signed in with its own token, in the warehouse team, on the app's home. */
async function enter(page: Page, r: Role) {
  await signInAs(page, username(r), PASSWORD, ground.team);
  await page.goto("/");
  await expect(page.getByTestId("current-user")).toHaveText(username(r));
}

const accountsGroup = (page: Page) => page.getByTestId("nav-group-nav.financialAccounts");
// Biaya — the Finance section's own line, RIGHT AFTER the Accounts group (biaya-is-a-menu-of-its-own, #461).
const biayaLink = (page: Page) =>
  page.getByTestId("nav-section-nav.sectionFinance").locator('[data-testid="nav-group-nav.financialAccounts"] + a[href="/expenses"]');

/** Biaya opened as a person does: its own line in the Finance section — shown with every group shut, no group click. */
async function openBiayaFromMenu(page: Page) {
  const link = biayaLink(page);
  await expect(link, "Biaya — the Finance line right after the Accounts group").toBeVisible();
  await expect(accountsGroup(page).locator('a[href="/expenses"]'), "no Biaya inside the Accounts group").toHaveCount(0);
  await expect(link).toContainText("Expenses");
  await link.click();
  await expect(page).toHaveURL(/\/expenses(\?|$)/);
  await expect(page.getByTestId("expenses-strip")).toBeVisible();
}

/** A figure on the screen, once drawn, as a number. */
async function figure(page: Page, testId: string): Promise<number> {
  const el = page.getByTestId(testId);
  await expect(el).toHaveText(/Rp/);

  return valueOf((await el.textContent()) ?? "");
}

/** Save the filled dialog: ExpenseCreate's answer, the dialog gone. */
async function save(page: Page): Promise<{ id: string; shopId?: string }> {
  // a-picker-option-leads-with-its-kind: the account picker is a search field now — the pick is its value
  await expect(page.getByTestId("expense-paid-from")).toHaveValue(ACCOUNT_NAME);
  await expect(page.getByTestId("submit-cost")).toBeEnabled();
  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`/warehouse.${CREATE}`)),
    page.getByTestId("submit-cost").click(),
  ]);
  expect(answer.status(), `ExpenseCreate ${await answer.text()}`).toBe(200);
  await expect(page.getByRole("dialog")).toBeHidden();

  return ((await answer.json()) as { expense: { id: string; shopId?: string } }).expense;
}

test.describe("regression: a warehouse records its expenses on Biaya (#174 · #175)", () => {
  test("warehouse:owner records Operational › Rent on the menu's Biaya", async ({ page }) => {
    const amount = 1_250_000;
    const note = `E2E warehouse rent ${SUFFIX}`;
    await enter(page, ROLES.owner);

    // The account before the record — its own page, so the decrease is read against what it held.
    await page.goto(`/financial-accounts/${ground.account}`);
    const balanceBefore = await figure(page, "account-detail-balance");

    await test.step("regression: Biaya is a warehouse owner's Finance line of its own, after the Accounts group, and opens from it", async () => {
      await openBiayaFromMenu(page);
    });

    await test.step("regression: on Biaya its own line is lit and no group opens — the Accounts group stays shut (#461)", async () => {
      await expect(biayaLink(page)).toHaveAttribute("aria-current", "page");
      // The account page just before opened the Accounts group (the group you are IN opens), and an open group stays
      // open on a page no group owns — the sidebar's accordion (#123). So Biaya is read as it lands: a fresh load.
      await expect(accountsGroup(page).locator('a[href="/financial-accounts"]'), "the account page's link, unlit").not.toHaveAttribute("aria-current", "page");
      await page.reload();
      await expect(page.getByTestId("expenses-strip")).toBeVisible();
      await expect(biayaLink(page)).toHaveAttribute("aria-current", "page");
      await expect(accountsGroup(page).locator('a[href="/financial-accounts"]'), "the Accounts group's items, shut").toBeHidden();
      await expect(page.getByTestId("nav-group-nav.liability").locator('a[href="/liability"]'), "Kewajiban's items, shut").toBeHidden();
      await expect(page, "the browser tab, unchanged").toHaveTitle("Expenses · PDC Warehouse");
    });

    const totalBefore = await figure(page, "expenses-card-total-value");
    const operationalBefore = await figure(page, "expenses-card-operational-value");
    // No Rent line yet. The lines sit behind Operasional's Rincian ›, drawn only on a group that has lines (#460) — so
    // with none there is no line to find, and with some (another test's write ran first) Rent is not among them.
    if ((await page.getByTestId("expenses-card-operational-detail").count()) > 0) {
      await inExpenseDetails(page, KIND.operational, async (dialog) => {
        await expect(dialog.getByTestId("expenses-total-type-rent")).toHaveCount(0);
      });
    }

    await test.step("regression: the record dialog offers Gaji, Operasional and Lainnya only — no Iklan, Prive or Setoran modal", async () => {
      await page.getByTestId("open-record-cost").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByTestId("expense-type-select").click();
      for (const kind of [KIND.payroll, KIND.operational, KIND.other]) {
        await expect(page.getByTestId(`expense-type-select-group-${kind}`), `group ${kind}`).toBeVisible();
      }
      await expect(page.getByTestId(`expense-type-select-group-${KIND.ads}`), "the Iklan group").toHaveCount(0);
      for (const key of NEVER) await expect(page.getByTestId(`expense-type-select-${key}`), key).toHaveCount(0);
      // #175's five, and an older type of each group, are offered.
      for (const key of [...NEW_TYPES, "basicSalary", "electricity", "otherOut"]) {
        await expect(page.getByTestId(`expense-type-select-${key}`), key).toBeVisible();
      }
    });

    await test.step("regression: Operational › Rent asks no shop — the dialog has no shop field", async () => {
      await page.getByTestId("expense-type-select-rent").click();
      await expect(page.getByTestId("expense-type-select")).toContainText("Rent");
      await expect(page.getByTestId("expense-shop-optional")).toHaveCount(0);
      await expect(page.getByTestId("expense-shop-field")).toHaveCount(0);
    });

    // Rp 1.250.000, today, paid from the one operational account — Save.
    await page.getByTestId("expense-amount").fill(String(amount));
    await page.getByTestId("expense-note").fill(note);
    const expense = await save(page);

    await test.step("regression: the row lists, and rent's figure and the month total rise by the amount", async () => {
      await expect(page.getByTestId(`expense-row-${expense.id}`)).toContainText(note);
      await expect(page.getByTestId(`expense-type-${expense.id}`)).toContainText("Rent");
      await expect(page.getByTestId(`expense-by-${expense.id}`)).toContainText(personName(ROLES.owner));
      await expect(page.getByTestId(`expense-shop-${expense.id}`)).toHaveCount(0);
      // The cards first (Operasional's, then Total — the period's): they retry across the write's refetch. Then Rent's
      // line, behind Operasional's Rincian › (a-breakdown-opens-from-rincian, #460).
      await expect(expenseCardValue(page, KIND.operational)).toHaveText(rp(operationalBefore + amount));
      await expect(expenseCardValue(page, "total")).toHaveText(rp(totalBefore + amount));
      await inExpenseDetails(page, KIND.operational, async (dialog) => {
        await expect(dialog.getByTestId("expenses-total-type-rent")).toHaveText(endsWith(amount));
      });
    });

    await test.step("regression: the card strip draws no Iklan card and no Modal — Gaji, Operasional and Lainnya are drawn", async () => {
      // The month card's groups are the strip's group cards now (the-expenses-list-takes-the-list-shape, #460).
      for (const kind of [KIND.payroll, KIND.operational, KIND.other]) {
        await expect(expenseCard(page, kind), `group ${kind}`).toBeVisible();
        await expect(expenseCardValue(page, kind), `group ${kind}'s figure`).toBeVisible();
      }
      await expect(expenseCardValue(page, "spending")).toBeVisible();
      await expect(expenseCard(page, KIND.ads), "the Iklan card").toHaveCount(0);
      await expect(expenseCardValue(page, KIND.ads), "the Iklan figure").toHaveCount(0);
      await expect(expenseCard(page, "capital"), "Modal").toHaveCount(0);
    });

    await test.step("regression: the filter offers no Iklan group, Prive or Setoran modal", async () => {
      // Jenis — the filter bar's since #460 (the-expenses-list-takes-the-list-shape); the same groups and types.
      await page.getByTestId("expenses-filter-kind").click();
      await expect(page.getByTestId("expenses-filter-kind-type-rent")).toBeVisible();
      await expect(page.getByTestId(`expenses-filter-kind-${KIND.operational}`)).toBeVisible();
      await expect(page.getByTestId(`expenses-filter-kind-group-${KIND.payroll}`)).toBeVisible();
      await expect(page.getByTestId(`expenses-filter-kind-group-${KIND.ads}`), "the Iklan heading").toHaveCount(0);
      await expect(page.getByTestId(`expenses-filter-kind-${KIND.ads}`), "the Iklan group option").toHaveCount(0);
      for (const key of NEVER) await expect(page.getByTestId(`expenses-filter-kind-type-${key}`), key).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("expenses-filter-kind-type-rent")).toBeHidden();
    });

    await test.step("regression: the recorded row has its Adjust / Cancel menu", async () => {
      await page.getByTestId(`expense-actions-${expense.id}`).click();
      await expect(page.getByTestId(`expense-adjust-${expense.id}`)).toBeVisible();
      await expect(page.getByTestId(`expense-cancel-${expense.id}`)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId(`expense-adjust-${expense.id}`)).toBeHidden();
    });

    await test.step("regression: the account it was paid from decreases by the amount", async () => {
      // The post is event-driven (expense publishes, financial_account's listener posts): re-read until it lands.
      await expect(async () => {
        await page.goto(`/financial-accounts/${ground.account}`);
        await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(balanceBefore - amount), { timeout: 3_000 });
      }).toPass({ timeout: 45_000 });
    });
  });

  test("warehouse:admin records Payroll › Daily wages on Biaya", async ({ page }) => {
    const amount = 300_000;
    const note = `E2E warehouse day wages ${SUFFIX}`;
    await enter(page, ROLES.admin);

    await test.step("regression: Biaya is a warehouse admin's Finance line of its own, after the Accounts group, and opens from it", async () => {
      await openBiayaFromMenu(page);
    });

    await test.step("regression: the admin records through the dialog and the row lists", async () => {
      await page.getByTestId("open-record-cost").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByTestId("expense-type-select").click();
      await page.getByTestId("expense-type-select-dailyWages").click();
      await page.getByTestId("expense-amount").fill(String(amount));
      await page.getByTestId("expense-note").fill(note);
      const expense = await save(page);

      await expect(page.getByTestId(`expense-row-${expense.id}`)).toContainText(note);
      await expect(page.getByTestId(`expense-by-${expense.id}`)).toContainText(personName(ROLES.admin));
      // Daily wages' line, behind Gaji's Rincian › (#460) — drawn once the group has a line, after the write's refetch.
      await inExpenseDetails(page, KIND.payroll, async (dialog) => {
        await expect(dialog.getByTestId("expenses-total-type-dailyWages")).toHaveText(endsWith(amount));
      });
    });
  });

  test("warehouse:staff has no Biaya, and the server refuses its expense calls", async ({ page }) => {
    await enter(page, ROLES.staff);

    await test.step("regression: no Biaya in a warehouse staff's menu", async () => {
      // The accounts group is drawn for staff (its Accounts list) — Biaya is not in it, nor anywhere in the menu.
      await expect(accountsGroup(page).locator('a[href="/financial-accounts"]')).toHaveCount(1);
      await expect(page.locator('a[href="/expenses"]')).toHaveCount(0);
    });

    await test.step("regression: ExpenseCreate and ExpenseList with staff's token are permission_denied", async () => {
      const token = await login(username(ROLES.staff), PASSWORD);
      const created = await send(token, CREATE, {
        teamId: ground.team,
        kind: "EXPENSE_KIND_OPERATIONAL",
        type: "EXPENSE_TYPE_ELECTRICITY",
        amount: 50_000,
        occurredAt: today(),
        note: `E2E warehouse staff ${SUFFIX}`,
        financeAccountId: ground.account,
      });
      expect(created.status, JSON.stringify(created.json)).toBe(403);
      expect(created.json.code).toBe("permission_denied");

      const listed = await send(token, LIST, { teamId: ground.team, filter: {}, page: { page: 1, limit: 10 } });
      expect(listed.status, JSON.stringify(listed.json)).toBe(403);
      expect(listed.json.code).toBe("permission_denied");
    });
  });

  test("warehouse:owner — the server refuses Iklan, Prive and Setoran modal from a warehouse", async () => {
    const token = await login(username(ROLES.owner), PASSWORD);
    const base = {
      teamId: ground.team,
      amount: 80_000,
      occurredAt: today(),
      note: `E2E warehouse refused ${SUFFIX}`,
      financeAccountId: ground.account,
    };

    const before = await test.step("regression: the server takes a warehouse owner's Operasional expense", async () => {
      // The positive control: the owner's token reaches the RPCs, an Operasional › Listrik is taken.
      const rows = await storedRows(token);
      const taken = await send(token, CREATE, { ...base, kind: "EXPENSE_KIND_OPERATIONAL", type: "EXPENSE_TYPE_ELECTRICITY" });
      expect(taken.status, JSON.stringify(taken.json)).toBe(200);
      expect(await storedRows(token)).toBe(rows + 1);

      return rows + 1;
    });

    await test.step("regression: an Iklan marketplace from a warehouse is invalid_argument", async () => {
      const refused = await send(token, CREATE, { ...base, kind: "EXPENSE_KIND_ADS", type: "EXPENSE_TYPE_ADS_MARKETPLACE" });
      expect(refused.status, JSON.stringify(refused.json)).toBe(400);
      expect(refused.json.code).toBe("invalid_argument");
      expect(String(refused.json.message)).toContain("a warehouse records no ads expense");
    });

    for (const [type, words] of [
      ["EXPENSE_TYPE_PRIVE", "Prive"],
      ["EXPENSE_TYPE_CAPITAL_DEPOSIT", "Setoran modal"],
    ] as const) {
      await test.step(`regression: ${words} from a warehouse is invalid_argument`, async () => {
        const refused = await send(token, CREATE, { ...base, kind: "EXPENSE_KIND_OTHER", type });
        expect(refused.status, JSON.stringify(refused.json)).toBe(400);
        expect(refused.json.code).toBe("invalid_argument");
        expect(String(refused.json.message)).toContain("a warehouse records Prive and Setoran modal on its account page");
      });
    }

    await test.step("regression: no refusal stored a row", async () => {
      expect(await storedRows(token)).toBe(before);
    });
  });
});
