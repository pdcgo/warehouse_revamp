import { expect, test } from "@playwright/test";
import type { Locator, Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants to add an account — the e2e tests of docs/acceptances/financial_account/account.md, section
// *create account*: test ids 14 and 16, each when *open menu Accounts ▸ Accounts* · action *New Account* — the side
// menu's Accounts group, then its Accounts item (never the address typed in), then New Account on that list. Each runs
// as ONE role, the given's (the owner's decision *e2e-tests-one-role*): the team's selling owner, signed in, in a team
// of its own (the list is the whole team's).
//
//   14 (type: bank · provider: BCA · name: Account 5 · number: 1234567890 · holder: Holder 1 · opening: Rp 500.000 ·
//      true on: 1 Nov) — the New Account dialog filled as the given says, the opening day picked in its calendar
//      then: account listed with Rp 500.000 — its row, its name and holder, its number, its balance, the only row
//      then: its first row: opening balance Rp 500.000 on 1 Nov — the account's page, one row, Opening balance,
//            +Rp 500.000, dated 1 Nov (an-account-opens-with-a-log-row)
//   16 (type: bank · provider: BCA · number: 1234567890 · number already on an account of another team) — another
//      selling team holds a bank BCA account with that number; the owner fills New Account with it
//      then: cannot create, message says one real account is recorded once — the dialog stays open with the server's
//            refusal (*this account is already recorded — one real account, one row, in one team*,
//            a-real-account-is-recorded-once), and the team's list gains no account
//
// Account 5 and Holder 1 are typed as written (a name is unique only within a team, and each test has a team of its
// own) · 1234567890 = the run's own ten digits — 14's `31<SUFFIX>71`, 16's `31<SUFFIX>72` (a number is recorded once
// app-wide, so the given's literal digits would collide run after run) · 1 Nov = the most recent 1 November on or
// before today in Jakarta (2026-11-01 on 2026-12-04) · User 1 = each team's selling owner · another team = a selling
// team of root's, `ANA3<SUFFIX>`, whose bank BCA account (Rp 0) holds 16's number.
//
// Checked cheaper (not here):
//   · 22 (selling:cs, Account 1 to Account 4 active — cannot add) — frontend:
//     frontend/src/pages/financial-accounts/stories/Members.stories.tsx "account 40 · selling CS reads, cannot add"
//   · 15, 17–21, 23 — unittests on FinancialAccountCreate (revamp_dev's Go tests,
//     backend/services/financial_account_service/financial_account_v1/account_acceptance_test.go)
//
// The ground (root, once): per test a selling team of its own and its owner — the account is the test's to make — and,
// for 16, the other team with its account.

const PASSWORD = "e2e-acct-create-pass-1";

// The cases' texts, verbatim from account.md with the tags removed — the marking script finds the tests by them.
const C14 = "type: bank · provider: BCA · name: Account 5 · number: 1234567890 · holder: Holder 1 · opening: Rp 500.000 · true on: 1 Nov";
const C16 = "type: bank · provider: BCA · number: 1234567890 · number already on an account of another team";

type Id = 14 | 16;

// Each test's seat: its team and the team's selling owner. A username is lowercase letters and digits only; a team code
// is at most 10 characters: "ANA" and a digit, the 6-digit SUFFIX.
const SEAT = {
  14: { username: `e2eacnewsown${SUFFIX}`, teamName: `E2E Akun Baru sown ${SUFFIX}`, teamCode: `ANA1${SUFFIX}`, who: "Akun Baru" },
  16: { username: `e2eacnew16own${SUFFIX}`, teamName: `E2E Akun Baru 16 ${SUFFIX}`, teamCode: `ANA2${SUFFIX}`, who: "Akun Baru 16" },
} as const;

// 16's other team, root's, holding the number already.
const OTHER_TEAM_NAME = `E2E Akun Baru lain ${SUFFIX}`;
const OTHER_TEAM_CODE = `ANA3${SUFFIX}`;

// Ten digits, like the given's 1234567890: "31", the SUFFIX, then "71" (14) or "72" (16). Unique app-wide
// (a-real-account-is-recorded-once).
const NUMBER = `31${SUFFIX}71`;
const NUMBER_16 = `31${SUFFIX}72`;

const NAME = "Account 5";
const HOLDER = "Holder 1";

// The business's day (Jakarta), never the runner's or the browser's.
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// "1 Nov": the most recent 1 November on or before today in Jakarta — the opening day cannot be in the future.
function lastFirstOfNovember(): string {
  const day = today();
  const thisYear = `${day.slice(0, 4)}-11-01`;

  return day >= thisYear ? thisYear : `${Number(day.slice(0, 4)) - 1}-11-01`;
}

// 1 Nov as a table cell or the picker prints it, in either language: "Nov 1, 2026" (English), "1 Nov 2026" (Indonesian).
const ON_1_NOV = /\b(?:Nov 1|0?1 Nov)\b/;

const ground = {} as Record<Id, string>;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  // Each test's team — a selling one of its own, empty — and its owner, the person signed in.
  for (const id of [14, 16] as const) {
    const seat = SEAT[id];
    const team = await api(page, "team.v1.TeamService/TeamCreate", {
      name: seat.teamName,
      teamCode: seat.teamCode,
      type: "TEAM_TYPE_SELLING",
      ownerUserId: ROOT_USER_ID,
    });
    ground[id] = String(team.team.id);
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: ground[id],
      username: seat.username,
      password: PASSWORD,
      name: `${seat.who} selling:owner ${SUFFIX}`,
      role: "ROLE_SELLING_OWNER",
    });
  }

  // 16 — another team, whose bank BCA account already holds the number.
  const other = await api(page, "team.v1.TeamService/TeamCreate", {
    name: OTHER_TEAM_NAME,
    teamCode: OTHER_TEAM_CODE,
    type: "TEAM_TYPE_SELLING",
    ownerUserId: ROOT_USER_ID,
  });
  await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: String(other.team.id),
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: "Account 1",
    holderName: HOLDER,
    accountNumber: NUMBER_16,
    openingBalance: 0,
    openingOn: today(),
  });

  await page.close();
});

const rowsOf = (page: Page) =>
  page.getByTestId("financial-accounts-table").locator('[data-testid^="account-row-"]');

// The list has answered: its rows, or its empty hint.
async function listAnswered(page: Page) {
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("financial-accounts-table").or(page.getByTestId("financial-accounts-empty")).first()).toBeVisible();
}

// The owner signs in, works in the test's team (the active team is per tab, in sessionStorage — TeamContext), and
// opens the list as a person does — the WHEN, open menu Accounts ▸ Accounts: the sidebar's Accounts group, then its
// Accounts item (the group's children stay mounted while it is shut, hidden — open it first).
async function openMenuAccounts(page: Page, id: Id) {
  await login(page, SEAT[id].username, PASSWORD);
  await page.evaluate((team) => window.sessionStorage.setItem("warehouse_revamp.team", team), ground[id]);
  await page.goto("/");
  await expect(page.getByTestId("team-switcher")).toContainText(SEAT[id].teamName);

  const group = page.getByTestId("nav-group-toggle-nav.financialAccounts");
  await expect(group).toContainText("Accounts");
  const item = page.getByTestId("nav-group-nav.financialAccounts").locator('a[href="/financial-accounts"]');
  await expect(item).toHaveCount(1);
  await expect(item).toHaveText("Accounts");
  // Under load the first click can land while the home page is still settling and leave the address on `/`: wait for
  // the load, then retry until the address moves — the group is opened only while the item is hidden, so a retry never
  // shuts it.
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    if (!(await item.isVisible())) await group.click();
    await item.click();
    await expect(page).toHaveURL(/\/financial-accounts$/, { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });

  await listAnswered(page);
}

// The create's answer — waited for before the click that sends it.
const createAnswer = (page: Page) =>
  page.waitForResponse((r: Response) => r.url().endsWith("FinancialAccountService/FinancialAccountCreate"));

// The action, New Account: bank BCA, as the given fills it.
async function fillBank(page: Page, args: { name: string; number: string; holder?: string; opening?: string }) {
  await page.getByTestId("open-create-account").click();
  const form = page.getByTestId("account-form");
  await expect(form).toBeVisible();

  await form.getByTestId("account-type-2").click(); // Bank account (the default, picked as the given says)
  await form.getByTestId("account-provider").click();
  await form.getByRole("option", { name: "BCA", exact: true }).click();
  await form.getByTestId("account-name").fill(args.name);
  await form.getByTestId("account-number").fill(args.number);
  if (args.holder !== undefined) await form.getByTestId("account-holder").fill(args.holder);
  if (args.opening !== undefined) await form.getByTestId("account-opening").fill(args.opening);

  return form;
}

// The opening day, picked in the dialog's calendar (the DatePicker's trigger is a button — a day cannot be typed): it
// opens on today's month; page back with the visible ‹ until the day is drawn, then click it.
async function pickOpeningDay(page: Page, form: Locator, iso: string) {
  await form.getByTestId("account-opening-on").click();
  const content = page.getByTestId("account-opening-on-content");
  await expect(content).toBeVisible();

  const cell = content
    .locator(`[data-part="table-cell-trigger"][data-value="${iso}"]:not([data-outside-range])`)
    .filter({ visible: true });
  const prev = content.locator('[data-part="prev-trigger"]').filter({ visible: true });
  const month = content.locator('[data-part="view-trigger"]').filter({ visible: true });
  for (let back = 0; !(await cell.isVisible()); back++) {
    expect(back, `${iso} lies within a year before today`).toBeLessThan(12);
    const shown = (await month.innerText()).trim();
    await prev.click();
    // The month moved before the next look — a stale read would page one month too far.
    await expect(month).not.toHaveText(shown);
  }
  await cell.click();
  await expect(content).toBeHidden();
}

// A day as the app prints it (formatUnixDate: the app's language, Jakarta's day) — "Nov 1, 2026" in English.
const dayLabel = (page: Page, iso: string) =>
  page.evaluate(
    (day) =>
      new Date(`${day}T00:00:00+07:00`).toLocaleDateString(document.documentElement.lang || undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Jakarta",
      }),
    iso,
  );

test.describe(`selling:owner wants to add an account (${C14})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C14})`, async ({ page }) => {
    const openingOn = lastFirstOfNovember();
    await openMenuAccounts(page, 14);
    await expect(rowsOf(page)).toHaveCount(0);

    // The action: New Account, filled as the given says — the opening day picked as 1 Nov — Save.
    const form = await fillBank(page, { name: NAME, number: NUMBER, holder: HOLDER, opening: "500000" });
    await pickOpeningDay(page, form, openingOn);
    const label = await dayLabel(page, openingOn);
    const picked = form.getByTestId("account-opening-on");
    await expect(picked).toContainText(ON_1_NOV);
    await expect.soft(picked).toContainText(label);

    const answered = createAnswer(page);
    await form.getByTestId("account-form-save").click();
    const answer = await answered;
    expect(answer.status()).toBe(200);
    const id = String(((await answer.json()) as { account: { id: string } }).account.id);
    await expect(form).toBeHidden();

    await test.step("then: account listed with Rp 500.000", async () => {
      const row = page.getByTestId(`account-row-${id}`);
      await expect(row).toBeVisible();
      await expect(row).toContainText(NAME);
      await expect(page.getByTestId(`account-balance-${id}`)).toHaveText("Rp 500.000");
      await expect.soft(row).toContainText(HOLDER);
      await expect.soft(page.getByTestId(`account-number-${id}`)).toHaveText(NUMBER);
      await expect(rowsOf(page)).toHaveCount(1);
    });

    await test.step("then: its first row: opening balance Rp 500.000 on 1 Nov", async () => {
      await page.getByTestId(`account-row-${id}`).click();
      await expect(page).toHaveURL(new RegExp(`/financial-accounts/${id}(\\?|$)`));
      const logs = page.getByTestId("account-log-table").locator('[data-testid^="account-log-row-"]');
      await expect(logs).toHaveCount(1);
      const first = logs.first();
      const cells = first.locator("td");
      await expect(first).toContainText("Opening balance");
      await expect(cells.nth(3)).toContainText("Rp 500.000");
      await expect.soft(cells.nth(3)).toHaveText("+Rp 500.000");
      // Dated the day picked, not the day it was typed (a "recorded <today>" line may follow in the same cell).
      await expect(cells.first()).toContainText(ON_1_NOV);
      await expect.soft(cells.first()).toContainText(label);
      await expect.soft(cells.nth(4)).toHaveText("Rp 500.000");
      await expect.soft(page.getByTestId("account-detail-balance")).toHaveText("Rp 500.000");
    });
  });
});

test.describe(`selling:owner wants to add an account (${C16})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C16})`, async ({ page }) => {
    await openMenuAccounts(page, 16);
    await expect(rowsOf(page)).toHaveCount(0);

    // The action: New Account, bank BCA, with the number another team's account already holds — Save.
    const form = await fillBank(page, { name: NAME, number: NUMBER_16 });
    const answered = createAnswer(page);
    await form.getByTestId("account-form-save").click();
    const answer = await answered;

    await test.step("then: cannot create, message says one real account is recorded once", async () => {
      expect(answer.status(), "FinancialAccountCreate is refused").not.toBe(200);
      expect.soft(answer.status(), "already_exists").toBe(409);
      // Since #530 (each-service-declares-its-refusals-as-one-error-oneof) the refusal is TYPED: the server's English is
      // as before, plus ONE FinancialAccountServiceError detail whose case is `accountNumberRecorded`; the form says the
      // case's own sentence (serviceError.financialAccount.accountNumberRecorded), never the server's English.
      const body = (await answer.json()) as { code?: string; message?: string; details?: { type?: string; debug?: unknown }[] };
      expect.soft(body.message).toBe("this account is already recorded — one real account, one row, in one team");
      const details = (body.details ?? []).filter((d) => d.type === "warehouse.financial_account.v1.FinancialAccountServiceError");
      expect(details, `one FinancialAccountServiceError detail — ${JSON.stringify(body)}`).toHaveLength(1);
      expect(details[0]!.debug, "its case is accountNumberRecorded").toEqual({ accountNumberRecorded: {} });
      await expect(form).toBeVisible();
      const error = form.getByTestId("account-form-error");
      await expect(error).toHaveText("This account is already recorded — a real account is recorded once, in one team.");
      await expect(error).not.toContainText("one real account, one row");

      // The dialog closed, the team's list holds no account — none named Account 5, none with that number — and a
      // fresh read says the same.
      await form.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(form).toBeHidden();
      await expect(rowsOf(page)).toHaveCount(0);
      await page.reload();
      await listAnswered(page);
      await expect(rowsOf(page)).toHaveCount(0);
      await expect(page.getByTestId("financial-accounts-page")).not.toContainText(NUMBER_16);
      await expect(page.getByTestId("financial-accounts-page")).not.toContainText(NAME);
    });
  });
});
