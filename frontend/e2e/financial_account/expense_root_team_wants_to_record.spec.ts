import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX } from "../shared/restock_helpers";
import { asRoot, root, signInAs, today } from "../shared/metric_ground";
import { expenseCard, expenseCardValue } from "../shared/expense_strip";

// ── the root team holds its own accounts and records its own expenses — #176 ─────────────────────────────────────────
//
// No acceptance row covers the root team's money yet: every check is a step named `regression: …`, and no title
// carries a given's `(case)`.
//
// Business rules (docs/business/financial_account/context_decision.md):
// - the-root-team-manages-its-own-and-every-teams-money, its FIRST row (✅ Built #176) — the root team (team 1, head
//   office) holds accounts and records expenses as a team, on the same screens as a warehouse's: *Akun Keuangan* ▸
//   *Daftar Akun* · *Laporan Akun*, then *Biaya* — a line of its own right after that group since #461
//   (docs/technical/frontend/context_decision.md#biaya-is-a-menu-of-its-own) — in its Finance section, for Root and
//   the Administrator; no *Kewajiban*
//   (no liability names the root team); the admin team (TEAM_TYPE_ADMIN) is left as it is. Root in its OWN team holds
//   its role there, so nothing it writes is an override (no *by Root team* badge). Its expense types are a
//   warehouse's: Gaji, Operasional, Lainnya — no Iklan (head office has no shops), no Prive / Setoran modal (its
//   capital stays on its account page); the server refuses those from a team that does not sell (InvalidArgument,
//   "only a selling team records …"). The team picker (#177) is NOT in this slice.
// - a-warehouse-records-its-expenses / five-types-for-a-warehouses-costs — the picker, the card strip and the filter
//   a warehouse's Biaya draws (recordableTypes), with the five new types.
// - the-expenses-list-takes-the-list-shape (docs/technical/frontend/financial_accounts_decision.md, #460) — the month
//   card is gone: the period's figures are READ-ONLY cards (`expenses-strip`: Total · Biaya · Uang masuk, then one card
//   per group the team may use — no Iklan here, no Modal at Rp 0), and Jenis is the filter bar's `expenses-filter-kind`.
//   Read through ../shared/expense_strip.
//
// ⚠ TEAM 1 IS SHARED by every spec of a batch (statement_wants_to_read_day_by_day.spec.ts records its costs there, restock_helpers' payingAccount
// opens operational accounts there): every read
// is scoped to this spec's own account / expense ids, or is a figure read before AND after this spec's own write in
// the same test (a worker runs one spec at a time). The amounts are small and odd so nobody else's sum meets them.
//
// GROUND (beforeAll, as root, through the API from the test runner): ONE team-1 bank account of this spec's own, never
// marked operational — any active account pays (any-active-account-pays, #247) — (the Administrator's and the server
// test's Paid from); the Administrator — a person with ROLE_ADMINISTRATOR in team 1; and an ADMIN team with its owner.
// The account Root records against in the first test is opened on the screen by the test itself and paid from as it
// is, with no mark. The UI under test is English: *Accounts* (nav.accountsList), *Account Report*, *Expenses*.

const PASSWORD = "e2e-kpusat-pass-1";
const ROOT_TEAM = "1";
const ROOT_TEAM_NAME = "Root Team";
const SEEDED_ACCOUNT = `E2E Kantor Pusat BCA ${SUFFIX}`;
const SCREEN_ACCOUNT = `E2E Kantor Pusat Kas Kecil ${SUFFIX}`;
const SCREEN_OPENING = 2_000_000;
const ADMIN_TEAM_NAME = `E2E Kantor Pusat Admin Team ${SUFFIX}`;
const CREATE = "expense.v1.ExpenseService/ExpenseCreate";
const LIST = "expense.v1.ExpenseService/ExpenseList";

// A username is lowercase letters and digits only.
const ADMINISTRATOR = { username: `e2ekpadm${SUFFIX}`, name: `Kantor Pusat Administrator ${SUFFIX}` };
const ADMIN_OWNER = { username: `e2ekpmon${SUFFIX}`, name: `Kantor Pusat Admin Owner ${SUFFIX}` };

// ExpenseKind — the group ids the picker's and the filter's test ids carry (a group card's id carries its word —
// expense_strip's `expenseCard(page, kind)` maps the number).
const KIND = { ads: 1, payroll: 2, operational: 3, other: 4 } as const;
// What the root team never records (its types are a warehouse's): the Iklan group's types and the capital pair.
const NEVER = ["adsMarketplace", "contentEndorse", "prive", "capitalDeposit"] as const;
// #175's five types — in a team that sells nothing's picker too.
const NEW_TYPES = ["rent", "packingMaterial", "transport", "repairs", "dailyWages"] as const;

// Rupiah as the app prints it: "Rp 1.250.000", "−Rp 50.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;
// …and back: a figure's text as a number.
const valueOf = (text: string) => {
  const digits = text.replace(/[^\d]/g, "");
  const v = digits === "" ? 0 : Number(digits);

  return /^\s*[-−]/.test(text) ? -v : v;
};

const ground = { account: "", adminTeam: "" };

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

/** Since #530 (each-service-declares-its-refusals-as-one-error-oneof): a refusal carries ONE ExpenseServiceError
 *  detail whose case, read from its protojson `debug`, is `kase` — the code and the English message stay as before. */
function refusedAs(json: Record<string, any>, kase: string) {
  const details = ((json.details ?? []) as { type?: string; debug?: Record<string, unknown> }[]).filter(
    (d) => d.type === "warehouse.expense.v1.ExpenseServiceError",
  );
  expect(details, `one ExpenseServiceError detail — ${JSON.stringify(json)}`).toHaveLength(1);
  expect(details[0]!.debug, `its case is ${kase}`).toEqual({ [kase]: {} });
}

/** How many expense rows the root team holds, any day (an empty period = every expense ever), asked as root. */
async function storedRows(): Promise<number> {
  const res = await send(await root(), LIST, { teamId: ROOT_TEAM, filter: {}, page: { page: 1, limit: 1 } });
  expect(res.status, `ExpenseList ${JSON.stringify(res.json)}`).toBe(200);

  return Number(res.json.pageInfo?.totalItems ?? 0);
}

/** One root-team expense as the list reads it: who made it and whether it is an override (proto3 JSON drops a false). */
async function listedRow(id: string): Promise<{ createdBy?: string; isOverride?: boolean } | undefined> {
  const res = await send(await root(), LIST, {
    teamId: ROOT_TEAM,
    filter: { from: today(), to: today() },
    page: { page: 1, limit: 100 },
  });
  expect(res.status, `ExpenseList ${JSON.stringify(res.json)}`).toBe(200);
  const items = (res.json.items ?? []) as { expense?: { mapData: Record<string, { createdBy?: string; isOverride?: boolean }> } }[];

  return items.find((item) => item.expense)?.expense?.mapData?.[id];
}

// ── the ground ───────────────────────────────────────────────────────────────────────────────────────────────────────

test.beforeAll(async () => {
  test.setTimeout(120_000);

  // The root team's own bank account, active and never marked — what the Administrator and the server test pay from.
  const account = await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: ROOT_TEAM,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: SEEDED_ACCOUNT,
    holderName: "E2E",
    accountNumber: `76${SUFFIX}02`,
    openingBalance: 5_000_000,
    openingOn: today(),
  });
  ground.account = String(account.account.id);

  // The Administrator — the root team's other role.
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ROOT_TEAM,
    username: ADMINISTRATOR.username,
    password: PASSWORD,
    name: ADMINISTRATOR.name,
    role: "ROLE_ADMINISTRATOR",
  });

  // An ADMIN team and its owner — not named by the decision, left as it was.
  const team = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
    type: "TEAM_TYPE_ADMIN",
    name: ADMIN_TEAM_NAME,
    teamCode: `HB${SUFFIX}`, // at most 10 characters
    ownerUserId: ROOT_USER_ID,
  });
  ground.adminTeam = String(team.team.id);
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.adminTeam,
    username: ADMIN_OWNER.username,
    password: PASSWORD,
    name: ADMIN_OWNER.name,
    role: "ROLE_ADMIN_OWNER",
  });
});

// ── the screen ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Signed in with the person's own token, in `team`, on the app's home. */
async function enter(page: Page, username: string, password: string, team: string, teamName: string) {
  await signInAs(page, username, password, team);
  await page.goto("/");
  await expect(page.getByTestId("current-user")).toHaveText(username);
  await expect(page.getByTestId("team-switcher")).toContainText(teamName);
}

const financeSection = (page: Page) => page.getByTestId("nav-section-nav.sectionFinance");
const accountsGroup = (page: Page) => page.getByTestId("nav-group-nav.financialAccounts");
// Biaya is no link of the group any more: the Finance section's own line, RIGHT AFTER it (biaya-is-a-menu-of-its-own).
const menuLink = (page: Page, href: string) =>
  href === "/expenses"
    ? financeSection(page).locator(`[data-testid="nav-group-nav.financialAccounts"] + a[href="${href}"]`)
    : accountsGroup(page).locator(`a[href="${href}"]`);

/** The Finance section holds the accounts group (Accounts, Account Report), then Expenses, its own line — no Liability. */
async function holdsTheAccountsGroup(page: Page) {
  await expect(financeSection(page), "the Finance section").toBeVisible();
  await expect(financeSection(page).getByTestId("nav-group-nav.financialAccounts"), "the accounts group").toHaveCount(1);
  // Expenses shows with every group shut — a line of the section, after the group, not one of its children.
  await expect(menuLink(page, "/expenses"), "Expenses — the line right after the accounts group").toBeVisible();
  await expect(menuLink(page, "/expenses")).toContainText("Expenses");
  await expect(accountsGroup(page).locator('a[href="/expenses"]'), "no Expenses inside the group").toHaveCount(0);
  if (!(await menuLink(page, "/financial-accounts").isVisible())) await page.getByTestId("nav-group-toggle-nav.financialAccounts").click();
  await expect(accountsGroup(page).locator("a[href]"), "the group's two items").toHaveCount(2);
  await expect(menuLink(page, "/financial-accounts")).toHaveText("Accounts");
  await expect(menuLink(page, "/financial-accounts/report")).toHaveText("Account Report");
  // No Kewajiban: no liability ever names the root team — not in the group, nor anywhere in the menu.
  await expect(page.locator('a[href="/liability"]'), "Liability").toHaveCount(0);
}

/** A link of the menu, followed as a person does (the accounts group opened when one of its items is hidden). */
async function follow(page: Page, href: string) {
  const link = menuLink(page, href);
  await expect(link).toHaveCount(1);
  // Under load the first click can land while the page's load is still settling and leave the address where it was
  // (full run 20261209-154944, w3: the address stayed on `/`; passes alone): wait for the load, then retry the click
  // until the address moves — the group is opened only while the link is hidden, so a retry never closes it.
  await page.waitForLoadState("networkidle");
  const landed = new RegExp(`${href.replaceAll("/", "\\/")}(\\?|$)`);
  await expect(async () => {
    if (!(await link.isVisible())) await page.getByTestId("nav-group-toggle-nav.financialAccounts").click();
    await link.click();
    await expect(page).toHaveURL(landed, { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
}

/** Biaya opened from the Finance section's Expenses line (right after the accounts group). */
async function openBiayaFromMenu(page: Page) {
  await follow(page, "/expenses");
  await expect(page).toHaveURL(/\/expenses(\?|$)/);
  await expect(page.getByTestId("expenses-strip")).toBeVisible();
}

/** A figure on the screen, once drawn, as a number. */
async function figure(page: Page, testId: string): Promise<number> {
  const el = page.getByTestId(testId);
  await expect(el).toHaveText(/Rp/);

  return valueOf((await el.textContent()) ?? "");
}

/** Record one expense through Biaya's dialog — type, amount, note, the named account — and return ExpenseCreate's. */
async function record(page: Page, typeKey: string, amount: number, note: string, accountId: string): Promise<{ id: string }> {
  await page.getByTestId("open-record-cost").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByTestId("expense-type-select").click();
  await page.getByTestId(`expense-type-select-${typeKey}`).click();
  await expect(page.getByTestId("expense-shop-field")).toHaveCount(0);
  await page.getByTestId("expense-amount").fill(String(amount));
  await page.getByTestId("expense-note").fill(note);
  // Team 1 holds other specs' accounts: this one is picked by its id.
  await expect(page.getByTestId("expense-paid-from")).toBeEnabled();
  await page.getByTestId("expense-paid-from").click();
  await page.getByTestId(`expense-paid-from-option-${accountId}`).click();
  await expect(page.getByTestId(`expense-paid-from-option-${accountId}`)).toBeHidden();

  await expect(page.getByTestId("submit-cost")).toBeEnabled();
  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`/warehouse.${CREATE}`)),
    page.getByTestId("submit-cost").click(),
  ]);
  expect(answer.status(), `ExpenseCreate ${await answer.text()}`).toBe(200);
  await expect(page.getByRole("dialog")).toBeHidden();

  return ((await answer.json()) as { expense: { id: string } }).expense;
}

/** The row lists with its note and type, names who recorded it, and carries no *by Root team* badge. */
async function listedWithoutBadge(page: Page, id: string, note: string, type: string, by: RegExp | string) {
  await expect(page.getByTestId(`expense-row-${id}`)).toContainText(note);
  await expect(page.getByTestId(`expense-type-${id}`)).toContainText(type);
  const recordedBy = page.getByTestId(`expense-by-${id}`);
  await expect(recordedBy).toContainText(by);
  await expect(recordedBy.getByTestId("root-team-badge"), "the by Root team badge").toHaveCount(0);
}

test.describe("regression: the root team holds its own accounts and records its own expenses (#176)", () => {
  test("root in the root team opens an account and records an Operational expense paid from it", async ({ page }) => {
    const amount = 17_600;
    const note = `E2E kantor pusat internet ${SUFFIX}`;
    await enter(page, ROOT_USERNAME, ROOT_PASSWORD, ROOT_TEAM, ROOT_TEAM_NAME);

    await test.step("regression: the root team's Finance section holds Accounts, Account Report and Expenses — no Liability", async () => {
      await holdsTheAccountsGroup(page);
    });

    const accountId = await test.step("regression: root opens an account on the root team's Accounts screen", async () => {
      await follow(page, "/financial-accounts");
      await expect(page).toHaveURL(/\/financial-accounts(\?|$)/);
      await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
      // Narrowed to this spec's account BEFORE it exists — team 1's list is shared — so its row can only come from the
      // write's own refresh.
      await page.getByTestId("account-search").fill(SCREEN_ACCOUNT);
      await expect(page).toHaveURL(/[?&]q=/);

      await page.getByTestId("open-create-account").click();
      const form = page.getByTestId("account-form");
      await expect(form).toBeVisible();
      await form.getByTestId("account-type-2").click(); // Bank account
      await form.getByTestId("account-provider").click();
      await form.getByRole("option", { name: "BCA", exact: true }).click();
      await form.getByTestId("account-name").fill(SCREEN_ACCOUNT);
      await form.getByTestId("account-number").fill(`76${SUFFIX}01`);
      await form.getByTestId("account-holder").fill("Kantor Pusat");
      await form.getByTestId("account-opening").fill(String(SCREEN_OPENING));
      const [answer] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith("FinancialAccountService/FinancialAccountCreate")),
        form.getByTestId("account-form-save").click(),
      ]);
      expect(answer.status(), `FinancialAccountCreate ${await answer.text()}`).toBe(200);
      const id = String(((await answer.json()) as { account: { id: string } }).account.id);
      await expect(form).toBeHidden();

      const row = page.getByTestId(`account-row-${id}`);
      await expect(row).toContainText(SCREEN_ACCOUNT);
      await expect(page.getByTestId(`account-balance-${id}`)).toHaveText(rp(SCREEN_OPENING));

      // No mark: any active account pays (any-active-account-pays, #247) — Biaya pays from it as it is.
      return id;
    });

    // The account before the record — its own page, so the decrease is read against what it held.
    await page.goto(`/financial-accounts/${accountId}`);
    const balanceBefore = await figure(page, "account-detail-balance");
    expect(balanceBefore, "the opening balance").toBe(SCREEN_OPENING);

    await test.step("regression: Expenses opens from the root team's Finance line after the accounts group", async () => {
      await openBiayaFromMenu(page);
    });
    const operationalBefore = await figure(page, "expenses-card-operational-value");

    const expense = await test.step("regression: root records Operational › Internet paid from the account it opened", async () => {
      return record(page, "internet", amount, note, accountId);
    });

    await test.step("regression: the row lists under root's name with no by Root team badge — not an override", async () => {
      await listedWithoutBadge(page, expense.id, note, "Internet", /root/i);
      // Operasional's figure — its card on the strip now (the-expenses-list-takes-the-list-shape, #460).
      await expect(expenseCardValue(page, KIND.operational)).toHaveText(rp(operationalBefore + amount));
      // The read the screen draws from says it too: root made it, and it is no override.
      const row = await listedRow(expense.id);
      expect(row?.createdBy).toBe(ROOT_USER_ID);
      expect(row?.isOverride ?? false).toBe(false);
    });

    await test.step("regression: the account it was paid from decreases by the amount", async () => {
      // The post is event-driven (expense publishes, financial_account's listener posts): re-read until it lands.
      await expect(async () => {
        await page.goto(`/financial-accounts/${accountId}`);
        await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(balanceBefore - amount), { timeout: 3_000 });
      }).toPass({ timeout: 45_000 });
    });
  });

  test("root in the root team — Biaya offers a warehouse's types: no Iklan, no Prive or Setoran modal", async ({ page }) => {
    await enter(page, ROOT_USERNAME, ROOT_PASSWORD, ROOT_TEAM, ROOT_TEAM_NAME);
    await openBiayaFromMenu(page);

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
      for (const key of [...NEW_TYPES, "basicSalary", "internet", "otherOut"]) {
        await expect(page.getByTestId(`expense-type-select-${key}`), key).toBeVisible();
      }
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("expense-type-select-internet")).toBeHidden();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
    });

    await test.step("regression: the card strip draws Gaji, Operasional and Lainnya — no Iklan card and no Modal", async () => {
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
      await expect(page.getByTestId("expenses-filter-kind-type-internet")).toBeVisible();
      await expect(page.getByTestId(`expenses-filter-kind-${KIND.operational}`)).toBeVisible();
      await expect(page.getByTestId(`expenses-filter-kind-group-${KIND.payroll}`)).toBeVisible();
      await expect(page.getByTestId(`expenses-filter-kind-group-${KIND.ads}`), "the Iklan heading").toHaveCount(0);
      await expect(page.getByTestId(`expenses-filter-kind-${KIND.ads}`), "the Iklan group option").toHaveCount(0);
      for (const key of NEVER) await expect(page.getByTestId(`expenses-filter-kind-type-${key}`), key).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("expenses-filter-kind-type-internet")).toBeHidden();
    });
  });

  test("root — the server refuses Iklan, Prive and Setoran modal from the root team", async () => {
    const token = await root();
    const base = {
      teamId: ROOT_TEAM,
      amount: 41_300,
      occurredAt: today(),
      note: `E2E kantor pusat refused ${SUFFIX}`,
      financeAccountId: ground.account,
    };

    const before = await test.step("regression: the server takes root's Operasional expense in the root team", async () => {
      // The positive control: root's token reaches the RPC in team 1, an Operasional › Listrik · air is taken.
      const rows = await storedRows();
      const taken = await send(token, CREATE, { ...base, kind: "EXPENSE_KIND_OPERATIONAL", type: "EXPENSE_TYPE_ELECTRICITY" });
      expect(taken.status, JSON.stringify(taken.json)).toBe(200);
      expect(await storedRows()).toBe(rows + 1);

      return rows + 1;
    });

    for (const type of ["EXPENSE_TYPE_ADS_MARKETPLACE", "EXPENSE_TYPE_CONTENT_ENDORSE"] as const) {
      await test.step(`regression: ${type} from the root team is invalid_argument — only a selling team records ads`, async () => {
        const refused = await send(token, CREATE, { ...base, kind: "EXPENSE_KIND_ADS", type });
        expect(refused.status, JSON.stringify(refused.json)).toBe(400);
        expect(refused.json.code).toBe("invalid_argument");
        expect(String(refused.json.message)).toContain(
          "only a selling team records an ads expense — this team sells nothing and has no shops",
        );
        refusedAs(refused.json, "onlySellingRecordsAds");
      });
    }

    for (const [type, words] of [
      ["EXPENSE_TYPE_PRIVE", "Prive"],
      ["EXPENSE_TYPE_CAPITAL_DEPOSIT", "Setoran modal"],
    ] as const) {
      await test.step(`regression: ${words} from the root team is invalid_argument — only a selling team records it on Biaya`, async () => {
        const refused = await send(token, CREATE, { ...base, kind: "EXPENSE_KIND_OTHER", type });
        expect(refused.status, JSON.stringify(refused.json)).toBe(400);
        expect(refused.json.code).toBe("invalid_argument");
        expect(String(refused.json.message)).toContain("only a selling team records Prive and Setoran modal on Biaya");
        refusedAs(refused.json, "onlySellingRecordsCapital");
      });
    }

    await test.step("regression: no refusal stored a row", async () => {
      expect(await storedRows()).toBe(before);
    });
  });

  test("the Administrator in the root team has the accounts group and records an Operational expense", async ({ page }) => {
    const amount = 23_900;
    const note = `E2E kantor pusat transport ${SUFFIX}`;
    await enter(page, ADMINISTRATOR.username, PASSWORD, ROOT_TEAM, ROOT_TEAM_NAME);

    await test.step("regression: the Administrator's Finance section holds Accounts, Account Report and Expenses — no Liability", async () => {
      await holdsTheAccountsGroup(page);
    });

    await test.step("regression: the root team's account is on the Administrator's Accounts screen", async () => {
      await follow(page, "/financial-accounts");
      await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
      await page.getByTestId("account-search").fill(SEEDED_ACCOUNT);
      await expect(page.getByTestId(`account-row-${ground.account}`)).toContainText(SEEDED_ACCOUNT);
    });

    await test.step("regression: Expenses opens from the Administrator's Finance line after the accounts group", async () => {
      await openBiayaFromMenu(page);
    });

    const expense = await test.step("regression: the Administrator records Operational › Transport", async () => {
      return record(page, "transport", amount, note, ground.account);
    });

    await test.step("regression: the row lists under the Administrator's name with no by Root team badge", async () => {
      await listedWithoutBadge(page, expense.id, note, "Transport", ADMINISTRATOR.name);
      const row = await listedRow(expense.id);
      expect(row?.isOverride ?? false).toBe(false);
    });
  });

  test("the admin team's owner has no accounts group — the admin team is left as it was", async ({ page }) => {
    await enter(page, ADMIN_OWNER.username, PASSWORD, ground.adminTeam, ADMIN_TEAM_NAME);

    await test.step("regression: an admin team's menu has no Finance section, no Accounts and no Expenses", async () => {
      // The menu is drawn — its operations (Teams) — before anything is read as absent.
      await expect(page.getByTestId("nav-section-nav.sectionOperations").locator('a[href="/teams"]')).toHaveCount(1);
      await expect(accountsGroup(page), "the accounts group").toHaveCount(0);
      await expect(financeSection(page), "the Finance section").toHaveCount(0);
      await expect(page.locator('a[href="/financial-accounts"]'), "Accounts").toHaveCount(0);
      await expect(page.locator('a[href="/expenses"]'), "Expenses").toHaveCount(0);
    });
  });
});
