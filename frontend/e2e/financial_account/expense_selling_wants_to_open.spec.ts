import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { expenseCard, expenseCardValue } from "../shared/expense_strip";

// ── open expenses — docs/acceptances/financial_account/expense.md (§ read), its e2e given as selling:owner ────────────
//
// Decision e2e-tests-one-role: an e2e given runs as its ONE role cell — selling:owner. This spec checks given 54 (e2e)
// — ads and payroll · payroll Rp 500.000 reduced to Rp 400.000 → open menu Accounts ▸ Expenses → `totals shown per kind
// and for the month`. The same test reads the lower thens of that case: given 55's `corrected expense shows Rp 500.000
// and now Rp 400.000` and `adjustment shown muted with no actions` (frontend).
// Removed — each proven by a cheaper test (EX = frontend/src/pages/expenses/stories/Rows.stories.tsx):
// - selling:admin's given-54 test (who may read Biaya is proven by the Go tests).
// - (electricity and internet), both roles — doc 56 (frontend) → EX EachTypesTotal.
//
// Seed words → this spec's data: Shop 1 = the seat's shop "E2E Open Shop 54o <suffix>" · the paying account = the
// seat's "E2E Open BCA 54o <suffix>" (bank BCA, operational) · User 1 = the seat's selling:owner user.
//
// Business rules (docs/business/financial_account/context_decision.md):
// - expense-types-sit-under-groups / the-expense-types-prototype-is-accepted (*as drawn*), drawn since #460 in the list
//   shape (docs/technical/frontend/financial_accounts_decision.md#the-expenses-list-takes-the-list-shape): Biaya's
//   read-only card strip reads the period's Total and one card per group (Iklan / Ads, Gaji / Payroll, Operasional /
//   Operational, Lainnya / Other), each group's types behind its Rincian ›; every figure is the server's
//   (ExpenseList.totals). The month card that drew the groups and their types in one block is gone.
// - every-correction-is-a-signed-adjustment: the expense keeps the amount typed and says what it counts for now; the
//   correction is a row of its own, muted, with no actions (a mistaken one is fixed by correcting the expense again).
//
// The WHEN, as the person does it — open menu Accounts ▸ Expenses: from the app's home, the sidebar's Expenses line
// (`a[href="/expenses"]`). Since #461 (docs/technical/frontend/context_decision.md#biaya-is-a-menu-of-its-own) it is a
// line of the Finance section of its own, right after the Accounts group (`nav-group-nav.financialAccounts`) — no group
// to open, and no longer inside it. Biaya opens on this month.
//
// GROUND (beforeAll, as root, through the API) — its OWN selling team (the month's totals are the whole team's), owned
// by root, the selling:owner user added to it, one operational account, a shop; Iklan › Iklan marketplace Rp 300.000 on
// that shop; Gaji › Gaji pokok Rp 500.000; ExpenseAdjust −Rp 100.000 on the payroll — all today (Jakarta).
//
// How each then is read:
// - `totals shown per kind and for the month` — this month's card strip (#460, the-expenses-list-takes-the-list-shape):
//   each group's card (`expenses-card-<ads|payroll|operational|other>`, its figure `-value`) — Ads Rp 300.000, Payroll
//   Rp 400.000 (the net after the correction), Operational and Other Rp 0, each card named by its group — and the Total
//   card (`expenses-card-total-value`) Rp 700.000.
// - `corrected expense shows Rp 500.000 and now Rp 400.000` — the payroll row: `expense-amount-<id>` Rp 500.000,
//   `expense-net-<id>` "now Rp 400.000".
// - `adjustment shown muted with no actions` — the adjustment's own row carries the Adjustment badge
//   (`expense-adjustment-<id>`) and its signed −Rp 100.000; it has no ⋯ (`expense-actions-<id>`) while the expense it
//   corrects has one; MUTED as the screen renders it: the row's computed text colour is the theme's `fg.muted` token
//   (`--chakra-colors-fg-muted`), and the expense's own row is not.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-acceptance-pass-1";

// The given's one role cell — selling:owner.
const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER" } as const;

const ADS = 300_000;
const PAYROLL = 500_000;
const PAYROLL_CUT = 100_000; // 500.000 → 400.000

const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;
/** Today in the business's month — Jakarta's. */
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// The seat's names. A username is lowercase letters and digits only; a team code at most 10 characters.
const USERNAME = `e2eop54o${SUFFIX}`;
const TEAM_NAME = `E2E Open 54O ${SUFFIX}`;

interface Ground {
  team: string;
  ads: string;
  payroll: string;
  adjustment: string;
}
let ground: Ground | undefined;
const theGround = (): Ground => {
  if (!ground) throw new Error(`no ground for given 54 · ${OWNER.given}`);

  return ground;
};

test.describe.configure({ timeout: 120_000 });

// The real contract under the page's signed-in token; a refusal fails here, by name.
async function rpc<T = Record<string, unknown>>(page: Page, method: string, body: unknown): Promise<T> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });
      if (!res.ok) throw new Error(`${m as string}: ${res.status} ${await res.text()}`);

      return res.json();
    },
    [method, body, API_URL] as const,
  ) as Promise<T>;
}

// A selling team of its own (root its owner), the owner's user in it, and one operational account to pay from.
async function teamFor(page: Page) {
  const team = (
    await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
      name: TEAM_NAME,
      teamCode: `OP54${SUFFIX}`,
      type: "TEAM_TYPE_SELLING",
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;
  await rpc(page, "user.v1.UserService/CreateUser", {
    teamId: team,
    username: USERNAME,
    password: PASSWORD,
    name: `Open 54 o ${SUFFIX}`,
    role: OWNER.role,
  });
  const account = (
    await rpc<{ account: { id: string } }>(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: team,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E Open BCA 54o ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `OPN54o${SUFFIX}`,
      openingBalance: 10_000_000,
      openingOn: today(),
    })
  ).account.id;

  return { team, account };
}

async function expense(page: Page, body: Record<string, unknown>): Promise<string> {
  return (await rpc<{ expense: { id: string } }>(page, "expense.v1.ExpenseService/ExpenseCreate", { occurredAt: today(), ...body }))
    .expense.id;
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  // Given 54 — ads and payroll · payroll Rp 500.000 reduced to Rp 400.000.
  const t54 = await teamFor(page);
  const shop = (
    await rpc<{ shop: { id: string } }>(page, "selling.v1.ShopService/ShopCreate", {
      teamId: t54.team,
      name: `E2E Open Shop 54o ${SUFFIX}`,
      shopCode: `OS54${SUFFIX}`,
      marketplace: "MARKETPLACE_SHOPEE",
    })
  ).shop.id;
  const ads = await expense(page, {
    teamId: t54.team,
    kind: "EXPENSE_KIND_ADS",
    type: "EXPENSE_TYPE_ADS_MARKETPLACE",
    amount: ADS,
    shopId: shop,
    note: `e2e open ads ${SUFFIX}`,
    financeAccountId: t54.account,
  });
  const payroll = await expense(page, {
    teamId: t54.team,
    kind: "EXPENSE_KIND_PAYROLL",
    type: "EXPENSE_TYPE_BASIC_SALARY",
    amount: PAYROLL,
    note: `e2e open payroll ${SUFFIX}`,
    financeAccountId: t54.account,
  });
  const adjusted = await rpc<{ adjustment: { id: string } }>(page, "expense.v1.ExpenseService/ExpenseAdjust", {
    teamId: t54.team,
    expenseId: payroll,
    amount: -PAYROLL_CUT,
    note: `e2e open payroll cut ${SUFFIX}`,
  });
  ground = { team: t54.team, ads, payroll, adjustment: adjusted.adjustment.id };

  await page.close();
});

// The role signs in and works in its team (the active team is per tab, in sessionStorage — TeamContext).
async function signInAs(page: Page, user: string, teamId: string) {
  await signIn(page, user, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

// WHEN — open menu Accounts ▸ Expenses: from the app's home, the Finance section's Expenses line — since #461
// (biaya-is-a-menu-of-its-own) a line of its own RIGHT AFTER the Accounts group, shown with every group shut, so no
// group is opened to reach it. Biaya opens on this month (its default).
async function openMenuExpenses(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);

  const finance = page.getByTestId("nav-section-nav.sectionFinance");
  const item = finance.locator('[data-testid="nav-group-nav.financialAccounts"] + a[href="/expenses"]');
  await expect(item, "Expenses — the Finance line right after the Accounts group").toBeVisible();
  await expect(page.getByTestId("nav-group-nav.financialAccounts").locator('a[href="/expenses"]'), "no Expenses inside the group").toHaveCount(0);
  await expect(item).toContainText("Expenses");
  await item.click();

  await expect(page).toHaveURL(/\/expenses(\?|$)/);
  await expect(page.getByTestId("expenses-table")).toBeVisible();
  // The period's card strip — the month card's place since #460.
  await expect(page.getByTestId("expenses-strip")).toBeVisible();
}

/** The computed text colour of an element. */
const colourOf = (loc: Locator) => loc.evaluate((el) => getComputedStyle(el).color);

/** The theme's `fg.muted` token, resolved to a colour by the browser — what `color="fg.muted"` renders. */
async function mutedColour(page: Page): Promise<string> {
  return page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--chakra-colors-fg-muted)";
    document.body.appendChild(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();

    return colour;
  });
}

// Given 54 (e2e) — the owner opens Biaya from the menu on a month holding an ad and a corrected payroll.
test.describe("selling:owner wants to see what was spent in a month (ads and payroll · payroll Rp 500.000 reduced to Rp 400.000)", () => {
  test("selling:owner open menu Accounts ▸ Expenses (ads and payroll · payroll Rp 500.000 reduced to Rp 400.000)", async ({ page }) => {
    const g = theGround();
    await signInAs(page, USERNAME, g.team);

    // WHEN — open menu Accounts ▸ Expenses.
    await openMenuExpenses(page);

    await test.step("then: totals shown per kind and for the month", async () => {
      // Per kind — each group's card (the-expenses-list-takes-the-list-shape): its figure, and the card named by its group.
      await expect.soft(expenseCardValue(page, "ads")).toHaveText(rp(ADS));
      await expect.soft(expenseCardValue(page, "payroll")).toHaveText(rp(PAYROLL - PAYROLL_CUT));
      await expect.soft(expenseCardValue(page, "operational")).toHaveText(rp(0));
      await expect.soft(expenseCardValue(page, "other")).toHaveText(rp(0));
      await expect.soft(expenseCard(page, "ads")).toContainText("Ads");
      await expect.soft(expenseCard(page, "payroll")).toContainText("Payroll");
      await expect.soft(expenseCard(page, "operational")).toContainText("Operational");
      await expect.soft(expenseCard(page, "other")).toContainText("Other");
      // For the month — the Total card.
      await expect.soft(expenseCardValue(page, "total")).toHaveText(rp(ADS + PAYROLL - PAYROLL_CUT));
    });

    await test.step("then: corrected expense shows Rp 500.000 and now Rp 400.000", async () => {
      const row = page.getByTestId(`expense-row-${g.payroll}`);
      await expect.soft(row.getByTestId(`expense-amount-${g.payroll}`)).toHaveText(rp(PAYROLL));
      await expect.soft(row.getByTestId(`expense-net-${g.payroll}`)).toHaveText(`now ${rp(PAYROLL - PAYROLL_CUT)}`);
      // The untouched ad stays one line: no "now".
      await expect.soft(page.getByTestId(`expense-net-${g.ads}`)).toHaveCount(0);
    });

    await test.step("then: adjustment shown muted with no actions", async () => {
      const adjustment = page.getByTestId(`expense-row-${g.adjustment}`);
      await expect.soft(adjustment.getByTestId(`expense-adjustment-${g.adjustment}`)).toHaveText("Adjustment");
      await expect.soft(adjustment.getByTestId(`expense-amount-${g.adjustment}`)).toHaveText(/^[-−]Rp 100\.000$/);
      // No ⋯ on the correction — while the expense it corrects keeps its own (so the role IS offered actions).
      await expect.soft(page.getByTestId(`expense-actions-${g.adjustment}`)).toHaveCount(0);
      await expect.soft(adjustment.getByLabel("Actions")).toHaveCount(0);
      await expect.soft(page.getByTestId(`expense-actions-${g.payroll}`)).toBeVisible();
      // Muted: the row reads in the theme's fg.muted colour; the expense's own row does not.
      const muted = await mutedColour(page);
      expect.soft(await colourOf(adjustment)).toBe(muted);
      expect.soft(await colourOf(adjustment.getByTestId(`expense-date-${g.adjustment}`))).toBe(muted);
      expect.soft(await colourOf(page.getByTestId(`expense-row-${g.payroll}`))).not.toBe(muted);
    });
  });
});
