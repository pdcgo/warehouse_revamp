import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, signInAs, today } from "../shared/metric_ground";

// #167 — the money dialogs pre-fill and cap their day at JAKARTA's today, never the browser's, and a date-only
// DatePicker marks Jakarta's today and opens on its month.
//
// Business rule: docs/technical/frontend/context_decision.md#a-table-date-is-short-and-every-time-is-wib (rule 2 — every
// day the app files is a Jakarta day). Built in #167: Setor / Tarik Modal (`capital-on`) and Match Balance
// (`reconcile-as-of`) on the account page, Transfer (`transfer-on`) and New Account (`account-opening-on`) — each
// `todayWibDateInput()` for its pre-fill and its `max`; the date-only DatePicker got `timeZone="Asia/Jakarta"` (its
// library defaulted to UTC, so 00:00–07:00 WIB it marked yesterday). Date-and-time pickers (the order form) are #169,
// NOT checked here. No acceptance then names this (none in docs/acceptances/) — these are regression checks.
//
// THE CHECK BITES AT ANY HOUR: the browser runs in a zone whose day is NOT Jakarta's at the moment the file loads —
// before 17:00 WIB `Etc/GMT+12` (WIB − 19 h, still yesterday until 19:00 WIB), from 17:00 `Pacific/Kiritimati`
// (WIB + 7 h, already tomorrow). A dialog reading the browser's day would then pre-fill yesterday (and refuse today
// as past its cap) or tomorrow (and let tomorrow be picked). The today mark only differs from UTC's between 00:00 and
// 07:00 WIB, so that read bites in that window alone. Every expected day is computed from Jakarta (`today()`).
//
// GROUND (beforeAll, as root through the API): one selling team, its owner, one BCA account.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-jakarta-day-pass-1";
const USERNAME = `e2ejday${SUFFIX}`;
const TEAM_NAME = `E2E Jakarta Day ${SUFFIX}`;
const ACCOUNT_NAME = `E2E BCA Jakarta Day ${SUFFIX}`;

const WIB_HOUR = Number(
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "numeric", hourCycle: "h23" }).format(new Date()),
);
const BROWSER_ZONE = WIB_HOUR < 17 ? "Etc/GMT+12" : "Pacific/Kiritimati";
test.use({ timezoneId: BROWSER_ZONE });

const ground = { team: "", account: "" };

/** `yyyy-mm-dd` + one calendar day. */
function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);

  return d.toISOString().slice(0, 10);
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(180_000);

  const team = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
    name: TEAM_NAME,
    teamCode: `JD${SUFFIX}`,
    type: "TEAM_TYPE_SELLING",
    ownerUserId: ROOT_USER_ID,
  });
  ground.team = String(team.team.id);

  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: USERNAME,
    password: PASSWORD,
    name: `Jakarta Day ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  const account = await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: ground.team,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: ACCOUNT_NAME,
    holderName: "E2E",
    accountNumber: `E2E-JDAY-${SUFFIX}`,
    openingBalance: 1_000_000,
    openingOn: today(),
  });
  ground.account = String(account.account.id);
});

/** Signed in as the selling owner, on the account's page. */
async function openAccount(page: Page) {
  await signInAs(page, USERNAME, PASSWORD, ground.team);
  await page.goto(`/financial-accounts/${ground.account}`);
  await expect(page.getByTestId("account-name-heading")).toHaveText(ACCOUNT_NAME);
}

/** The dialog's day picker, opened: pre-filled, marked and capped at Jakarta's today. */
async function checkJakartaDay(page: Page, pickerId: string) {
  const jakarta = today();
  const browserDay = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
  test.info().annotations.push({
    type: "days",
    description: `browser ${browserDay} (${BROWSER_ZONE}) · Jakarta ${jakarta}${browserDay === jakarta ? " — the same day: this run does not bite" : ""}`,
  });

  const trigger = page.getByTestId(pickerId);
  await expect(trigger).toBeVisible();
  await trigger.click();
  const content = page.getByTestId(`${pickerId}-content`);
  await expect(content).toBeVisible();
  const cells = (attr: string) =>
    content.locator(`[data-part="table-cell-trigger"]${attr}:not([data-outside-range])`).filter({ visible: true });

  await test.step("regression: the day is pre-filled with Jakarta's today, not the browser's", async () => {
    await expect(cells("[data-selected]")).toHaveCount(1);
    await expect(cells("[data-selected]")).toHaveAttribute("data-value", jakarta);
  });

  await test.step("regression: Jakarta's today can be picked and nothing after it", async () => {
    await expect(cells(`[data-value="${jakarta}"]`)).not.toHaveAttribute("data-disabled");
    const tomorrow = nextDay(jakarta);
    if (tomorrow.slice(0, 7) === jakarta.slice(0, 7)) {
      await expect(cells(`[data-value="${tomorrow}"]`)).toHaveAttribute("data-disabled");
    } else {
      // Tomorrow is next month's: the calendar's › stays disabled while the cap is today.
      await expect(content.locator('[data-part="next-trigger"]').filter({ visible: true })).toBeDisabled();
    }
  });

  await test.step("regression: the calendar marks Jakarta's today", async () => {
    await expect(cells("[data-today]")).toHaveCount(1);
    await expect(cells("[data-today]")).toHaveAttribute("data-value", jakarta);
  });
}

test.describe("the money dialogs open on Jakarta's day (#167)", () => {
  test("Setor / Tarik Modal pre-fills and caps Jakarta's today", async ({ page }) => {
    await openAccount(page);
    await page.getByTestId(`account-actions-${ground.account}`).click();
    await page.getByTestId(`account-capital-${ground.account}`).click();
    await expect(page.getByTestId("capital")).toBeVisible();
    await checkJakartaDay(page, "capital-on");
  });

  test("Match Balance pre-fills and caps Jakarta's today", async ({ page }) => {
    await openAccount(page);
    await page.getByTestId(`account-reconcile-button-${ground.account}`).click();
    await expect(page.getByTestId("reconcile")).toBeVisible();
    await checkJakartaDay(page, "reconcile-as-of");
  });

  test("Transfer pre-fills and caps Jakarta's today", async ({ page }) => {
    await openAccount(page);
    await page.getByTestId(`account-transfer-button-${ground.account}`).click();
    await expect(page.getByTestId("transfer")).toBeVisible();
    await checkJakartaDay(page, "transfer-on");
  });

  test("New Account pre-fills and caps Jakarta's today", async ({ page }) => {
    await signInAs(page, USERNAME, PASSWORD, ground.team);
    await page.goto("/financial-accounts");
    await expect(page.getByTestId(`account-row-${ground.account}`)).toBeVisible();
    await page.getByTestId("open-create-account").click();
    await expect(page.getByTestId("account-form")).toBeVisible();
    await checkJakartaDay(page, "account-opening-on");
  });
});
