import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { SUFFIX } from "../shared/restock_helpers";
import { asRoot, signInAs, today } from "../shared/metric_ground";

// ── the Akun list's row: Transfer and Match Balance on the row, the rest in its ⋯ — #216 ──────────────────────────────
//
// No acceptance row changed (financial_account/account.md #25 — "only at zero" beside Archive — is kept as drawn), so
// every check is a step named `regression: …`.
//
// Decisions: docs/technical/frontend/context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click
// (its ✅ Built (#216) paragraph) and docs/technical/frontend/financial_accounts_decision.md#transfer-and-reconcile-sit-on-the-row
// (🔄 2026-12-01: the frequent pair stays on the row, never twice):
//   desktop  active    [Transfer] [Match Balance] ⋯  Add / Withdraw Capital · Edit · Mark Operational ─ Archive
//            archived  [Restore]  — no ⋯
//   Archive last, red, after a rule; greyed with "only at zero" beside it while the balance is not zero, live at zero
//   (an-account-is-archived-only-at-zero). The ⋯'s menu (`account-row-menu-<id>`) is titled with the account's name.
//   A right-click on the row opens nothing of ours. A phone block's ⋯ is a bottom sheet holding EVERY action.
// The Lainnya row (Transfer Out + ⋯ Set Account · Archive) is opened by the server only — not seeded here.
//
// GROUND (beforeAll, as root, through the API from the test runner): one selling team of this spec's own, its Owner, and
// two BCA accounts — FULL (Rp 250.000) and ZERO (Rp 0). The UI under test is English.

const PASSWORD = "e2e-jrm-pass-1";
const OWNER = { username: `e2ejrmown${SUFFIX}`, name: `RowMenu Owner ${SUFFIX}` };
const TEAM_NAME = `E2E RowMenu Seller ${SUFFIX}`;
const TEAM_CODE = `JRM${SUFFIX}`; // at most 10 characters
const FULL = `E2E RowMenu Full ${SUFFIX}`;
const ZERO = `E2E RowMenu Zero ${SUFFIX}`;

const ground = { team: "", full: "", zero: "" };

test.describe.configure({ timeout: 90_000 });

test.beforeAll(async () => {
  test.setTimeout(90_000);

  const team = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
    type: "TEAM_TYPE_SELLING",
    name: TEAM_NAME,
    teamCode: TEAM_CODE,
    ownerUserId: ROOT_USER_ID,
  });
  ground.team = String(team.team.id);
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: OWNER.username,
    password: PASSWORD,
    name: OWNER.name,
    role: "ROLE_SELLING_OWNER",
  });

  const open = async (name: string, digit: number, openingBalance: number) =>
    String(
      (
        await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.team,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name,
          holderName: "PT Melati",
          accountNumber: `63${SUFFIX}${digit}`,
          openingBalance,
          openingOn: today(),
        })
      ).account.id,
    );
  ground.full = await open(FULL, 1, 250_000);
  ground.zero = await open(ZERO, 2, 0);
});

/** The Owner, in the spec's team, on the Akun list (desktop unless the viewport was sized first). */
async function openAccounts(page: Page) {
  await signInAs(page, OWNER.username, PASSWORD, ground.team);
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId(`account-row-${ground.full}`)).toContainText(FULL);
}

const menuOf = (page: Page, id: string) => page.getByTestId(`account-row-menu-${id}`);

/** The row's ⋯ clicked: its menu, open. */
async function openMenu(page: Page, id: string): Promise<Locator> {
  await page.getByTestId(`account-actions-${id}`).click();
  const menu = menuOf(page, id);
  await expect(menu).toBeVisible();

  return menu;
}

/** The test ids of what `scope` holds that match `selector`, in reading order. */
const idsIn = (scope: Locator, selector: string) =>
  scope.locator(selector).evaluateAll((els) => els.map((el) => el.getAttribute("data-testid") ?? ""));

test.describe("regression: the Akun list's row — Transfer and Match Balance on the row, the rest in its ⋯ (#216)", () => {
  test("selling:owner — an account with money: the ⋯ holds Capital, Edit, Mark Operational, then Archive greyed with its hint", async ({ page }) => {
    const id = ground.full;
    await openAccounts(page);
    const row = page.getByTestId(`account-row-${id}`);
    await expect(page.getByTestId(`account-balance-${id}`)).toHaveText("Rp 250.000");

    await test.step("regression: Transfer and Match Balance are buttons on the row", async () => {
      await expect(row.getByTestId(`account-transfer-button-${id}`)).toHaveText("Transfer");
      await expect(row.getByTestId(`account-reconcile-button-${id}`)).toHaveText("Match Balance");
      await expect(row.getByTestId(`account-actions-${id}`)).toBeVisible();
    });

    const menu = await openMenu(page, id);

    await test.step("regression: the ⋯ is titled with the account's name and holds the rest in order, Archive last", async () => {
      await expect(page.getByTestId(`account-row-menu-${id}-title`)).toHaveText(FULL);
      expect(await idsIn(menu, '[role="menuitem"]')).toEqual([
        `account-capital-${id}`,
        `account-edit-${id}`,
        `account-mark-operational-${id}`,
        `account-archive-${id}`,
      ]);
      await expect(menu.getByRole("menuitem")).toHaveText([/^Add \/ Withdraw Capital$/, /^Edit$/, /^Mark Operational$/, /^Archive/]);
      // Archive alone after the rule: the rule is the item's previous sibling, outside the plain items' group.
      await expect(page.getByTestId(`account-row-menu-${id}-rule`)).toBeAttached();
      const before = await page.getByTestId(`account-archive-${id}`).evaluate((el) => el.previousElementSibling?.getAttribute("data-testid"));
      expect(before, "what sits right before Archive").toBe(`account-row-menu-${id}-rule`);
    });

    await test.step("regression: Transfer and Match Balance are NOT repeated in the ⋯", async () => {
      await expect(page.getByTestId(`account-transfer-${id}`)).toHaveCount(0);
      await expect(page.getByTestId(`account-reconcile-${id}`)).toHaveCount(0);
      await expect(menu.getByRole("menuitem", { name: /Transfer|Match Balance/ })).toHaveCount(0);
    });

    await test.step('regression: Archive is greyed while the balance is not zero, "only at zero" beside it — a click opens nothing', async () => {
      const archive = page.getByTestId(`account-archive-${id}`);
      await expect(archive).toHaveAttribute("aria-disabled", "true");
      await expect(archive).toHaveAttribute("data-disabled");
      await expect(page.getByTestId(`account-archive-${id}-hint`)).toHaveText("only at zero");
      await archive.click({ force: true });
      // A dialog would mount on the select itself; give it a beat before reading its absence.
      await page.waitForTimeout(500);
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(menuOf(page, id)).toHaveCount(0);
    });

    await test.step("regression: a right-click on the row opens no menu of ours and does not open the account", async () => {
      await row.locator("td").first().click({ button: "right" });
      await page.waitForTimeout(500);
      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(menuOf(page, id)).toHaveCount(0);
      await expect(page).toHaveURL(/\/financial-accounts(\?|$)/);
    });
  });

  test("selling:owner — an account at zero: Archive is live and archives it; the archived row has Restore and no ⋯", async ({ page }) => {
    const id = ground.zero;
    await openAccounts(page);
    await expect(page.getByTestId(`account-balance-${id}`)).toHaveText("Rp 0");

    await test.step("regression: at zero Archive is live, with no hint, and archives the account", async () => {
      await openMenu(page, id);
      const archive = page.getByTestId(`account-archive-${id}`);
      await expect(archive).toBeVisible();
      await expect(archive).not.toHaveAttribute("aria-disabled", "true");
      await expect(page.getByTestId(`account-archive-${id}-hint`)).toHaveCount(0);
      await archive.click();
      const confirm = page.getByRole("alertdialog", { name: `Archive ${ZERO}` });
      await expect(confirm).toBeVisible();
      const [answer] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith("FinancialAccountService/FinancialAccountArchive")),
        confirm.getByTestId("confirm-action").click(),
      ]);
      expect(answer.status(), await answer.text()).toBe(200);
      await expect(confirm).toBeHidden();
      await expect(page.getByTestId(`account-row-${id}`)).toHaveCount(0);
      await expect(page.getByTestId(`account-row-${ground.full}`)).toBeVisible();
    });

    await test.step("regression: the archived row has Restore alone — no ⋯", async () => {
      await page.getByTestId("open-archived-accounts").click();
      await expect(page.getByTestId("financial-accounts-heading")).toHaveText("Archived Accounts");
      const row = page.getByTestId(`account-row-${id}`);
      await expect(row).toContainText(ZERO);
      await expect(row.getByTestId(`account-restore-button-${id}`)).toHaveText("Restore");
      await expect(page.getByTestId(`account-actions-${id}`)).toHaveCount(0);
      await expect(page.getByTestId(`account-transfer-button-${id}`)).toHaveCount(0);
      await expect(page.getByTestId(`account-reconcile-button-${id}`)).toHaveCount(0);
    });
  });

  test("selling:owner on a phone — the block's ⋯ is a sheet with every action, Transfer and Match Balance first", async ({ page }) => {
    const id = ground.full;
    await page.setViewportSize({ width: 390, height: 844 });
    await openAccounts(page);

    await test.step("regression: the phone block's ⋯ opens a bottom sheet titled with the account's name", async () => {
      await page.getByTestId(`account-actions-${id}`).click();
      await expect(menuOf(page, id)).toBeVisible();
      await expect(page.getByTestId(`account-row-menu-${id}-title`)).toHaveText(FULL);
      await expect(page.getByRole("menu")).toHaveCount(0);
    });

    await test.step("regression: the sheet holds every action in order — Archive greyed, \"only at zero\" beside it", async () => {
      expect(await idsIn(menuOf(page, id), "button[data-testid]")).toEqual([
        `account-transfer-${id}`,
        `account-reconcile-${id}`,
        `account-capital-${id}`,
        `account-edit-${id}`,
        `account-mark-operational-${id}`,
        `account-archive-${id}`,
      ]);
      await expect(page.getByTestId(`account-archive-${id}`)).toBeDisabled();
      await expect(page.getByTestId(`account-archive-${id}-hint`)).toHaveText("only at zero");
      await page.keyboard.press("Escape");
      await expect(menuOf(page, id)).toHaveCount(0);
    });
  });
});
