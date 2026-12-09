import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { openShops } from "../shared/pickers";
import { rp, settled } from "../shared/settlement_import_helpers";
import { today } from "../shared/settlement_statements";

// ── selling:owner wants to add a shop entry by hand — Entri Toko's Tambah Entri (#297) ─────────────────────────────
//
// The rule: docs/technical/frontend/settlement_report_decision.md#a-shop-entry-is-added-by-hand (owner A, 2026-12-08) —
// Entri Toko (`/settlement/shop-entries`) gets Tambah Entri for the same people who Reverse (the-write-set-is-cs-and-up),
// never the admin team's monitor. It opens the order page's own form (AddEntryDialog) with a SHOP picker in place of
// the order and the 11 shop kinds (never the sale or its cancel); the write is SettlementPost with no order, source
// Manual; after it the list, the cards and the Saldo read again, and the row reads Manual · Posted by hand · who, and can
// be reversed. A withdrawal by hand is allowed (one of the 11) and reaches the shop's financial account as an imported
// withdrawal does.
//
// No acceptance row covers this action yet (docs/acceptances/settlement/shop_entry.md has none), so every check here
// is a `regression:` step — the marker reads none of them.
//
// The ground (root, once): a selling team of its own with an owner and a CS, Shop 1 and Shop 2 (each granted to both,
// each holding root's hand payout of Rp 100.000 — the shop's money before), Shop 2 pointed at a bank account opened at
// Rp 0, and an admin team whose owner monitors the selling team.
test.describe.configure({ timeout: 180_000 });

const PASSWORD = "e2e-hand-entry-pass-1";
const OWNER = { username: `e2ehnown${SUFFIX}`, name: `HN Owner ${SUFFIX}`, role: "ROLE_SELLING_OWNER" };
const CS = { username: `e2ehncs${SUFFIX}`, name: `HN Cs ${SUFFIX}`, role: "ROLE_SELLING_CS" };
const MONITOR = { username: `e2ehnmon${SUFFIX}`, name: `HN Monitor ${SUFFIX}`, role: "ROLE_ADMIN_OWNER" };

const BEFORE = 100_000; // each shop's money before — root's hand payout
const FEE = 25_000; // the ads fee the owner adds by hand on Shop 1
const WITHDRAWN = 40_000; // the withdrawal the owner adds by hand on Shop 2

// The 11 shop kinds, by the form's option words (SHOP_ENTRY_KINDS), and the two an order's sale owns.
const SHOP_KINDS = [
  "withdrawal",
  "fund",
  "external_ads_fee",
  "affiliate_fee",
  "marketplace_adjustment",
  "shipment_adjustment",
  "logistic_reimbursement",
  "platform_reimbursement",
  "marketplace_program",
  "system_adjustment",
  "other",
];
const SALE_KINDS = ["initial_total", "initial_total_cancel"];

const ground = {
  team: "",
  admin: "",
  shop1: { id: "", name: `E2E HN Shop 1 ${SUFFIX}` },
  shop2: { id: "", name: `E2E HN Shop 2 ${SUFFIX}` },
  account: "",
};

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.team = await team(`E2E HN Seller ${SUFFIX}`, `HNS${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.admin = await team(`E2E HN Admin ${SUFFIX}`, `HNA${SUFFIX}`, "TEAM_TYPE_ADMIN");

  const users: string[] = [];
  for (const [teamId, u] of [
    [ground.team, OWNER],
    [ground.team, CS],
    [ground.admin, MONITOR],
  ] as const) {
    const made = await api(page, "user.v1.UserService/CreateUser", { teamId, username: u.username, password: PASSWORD, name: u.name, role: u.role });
    users.push(String(made.user.id));
  }

  for (const [shop, code] of [
    [ground.shop1, `HN1${SUFFIX}`],
    [ground.shop2, `HN2${SUFFIX}`],
  ] as const) {
    shop.id = String(
      (await api(page, "selling.v1.ShopService/ShopCreate", { teamId: ground.team, name: shop.name, shopCode: code, marketplace: "MARKETPLACE_SHOPEE" }))
        .shop.id,
    );
    for (const userId of users.slice(0, 2)) {
      await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: shop.id, userId });
    }
    // The shop's money before: root's hand payout, a shop row with no order.
    await api(page, "settlement.v1.SettlementWriteService/SettlementPost", {
      teamId: ground.team,
      shopId: shop.id,
      uniqueId: `manual-hn-${SUFFIX}-${code}`,
      settlementType: "SETTLEMENT_TYPE_FUND",
      sourceType: "SOURCE_TYPE_MANUAL",
      change: BEFORE,
      occurredOn: today(),
    });
  }

  // Shop 2 withdraws into a bank account opened at Rp 0.
  ground.account = String(
    (
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E HN BCA ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-HN-${SUFFIX}`,
        openingBalance: 0,
        openingOn: today(),
      })
    ).account.id,
  );
  await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountShopSet", {
    teamId: ground.team,
    shopId: ground.shop2.id,
    accountId: ground.account,
  });
  await page.close();
});

// `user` signed in, working in `team` (the active team is per tab, in sessionStorage).
async function as(page: Page, username: string, team = ground.team): Promise<void> {
  await login(page, username, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
}

// Penyelesaian › Entri Toko, narrowed to a shop (or the whole team), once its list has answered.
async function openShopEntries(page: Page, shopId = ""): Promise<void> {
  await page.goto(`/settlement/shop-entries${shopId ? `?shop=${shopId}` : ""}`);
  await expect(page.getByTestId("shop-entries-page")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("shop-entries-count")).toHaveText(/^\d+$/, { timeout: 10_000 });
  await settled(page);
}

// Tambah Entri → the Add Settlement Entry dialog.
async function openAdd(page: Page): Promise<Locator> {
  await page.getByTestId("shop-entries-add").click();
  const dialog = page.getByTestId("add-entry-dialog");
  await expect(dialog).toBeVisible({ timeout: 3_000 });
  await expect(dialog).toContainText("Add Settlement Entry");
  return dialog;
}

// The kind, picked from the form's list — checked landed (the trigger names it) and retried, as a Chakra Select's
// option click can be swallowed under load.
async function pickKind(dialog: Locator, word: string, label: string): Promise<void> {
  const trigger = dialog.getByTestId("entry-type");
  const option = dialog.getByTestId(`entry-type-option-${word}`);
  await expect(async () => {
    if ((await trigger.innerText()).includes(label)) return;
    if (!(await option.isVisible())) await trigger.click({ timeout: 2_000 });
    await option.click({ timeout: 2_000 });
    await expect(trigger).toContainText(label, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

// The amount typed, the direction chosen, the preview read — then Post Entry. Returns the SettlementPost answer's entry.
async function post(page: Page, dialog: Locator, direction: "in" | "out", amount: number): Promise<Record<string, any>> {
  await dialog.getByTestId(`direction-${direction}`).click();
  await dialog.getByTestId("entry-amount").fill(String(amount));
  await expect(dialog.getByTestId("entry-preview")).toContainText(
    direction === "in" ? `This will add ${rp(amount)} to the shop.` : `This will take ${rp(amount)} from the shop.`,
  );
  const answered = page.waitForResponse((res) => res.url().endsWith("/warehouse.settlement.v1.SettlementWriteService/SettlementPost"));
  await dialog.getByTestId("entry-submit").click();
  const answer = await answered;
  expect(answer.ok(), "SettlementPost answered").toBeTruthy();
  const entry = (await answer.json()).entry as Record<string, any>;
  await expect(dialog).toBeHidden({ timeout: 10_000 });
  return entry;
}

// The toast is read without failing the test on a slow paint — a missed one is an annotation, not a red.
function watchToast(page: Page, text: string): Promise<void> {
  return page
    .getByText(text)
    .first()
    .waitFor({ state: "visible", timeout: 20_000 })
    .then(
      () => undefined,
      () => {
        test.info().annotations.push({ type: "toast", description: `"${text}" not seen within 20 s` });
      },
    );
}

const rowOf = (page: Page, id: string) => page.getByTestId(`shop-entry-${id}`);
const money = (text: string) => Number(text.replace(/[^\d]/g, ""));

test.describe("selling:owner wants to add a shop entry by hand (Shop 1 holds a payout of Rp 100.000)", () => {
  test("selling:owner Tambah Entri — an ads fee of Rp 25.000 taken from Shop 1", async ({ page }) => {
    await as(page, OWNER.username);
    const shop = ground.shop1;

    // BEFORE — Shop 1 as it stands: its payout alone.
    await openShopEntries(page, shop.id);
    await expect(page.getByTestId("shop-entries-count")).toHaveText("1");
    await expect(page.getByTestId("shop-entries-received")).toHaveText(`+${rp(BEFORE)}`);
    await expect(page.getByTestId("shop-entries-balance")).toHaveText(rp(BEFORE));

    // WHEN — from the whole team's list (no shop filter): Tambah Entri, the shop picked, Ads fee, Taken from us,
    // Rp 25.000, Post Entry.
    await openShopEntries(page);
    const dialog = await openAdd(page);

    await test.step("regression: the form offers a shop picker and the 11 shop kinds, never the sale or its cancel", async () => {
      await expect.soft(dialog.getByTestId("entry-shop")).toBeVisible();
      // No filter → no shop picked, and Post Entry waits for one.
      await dialog.getByTestId("entry-amount").fill(String(FEE));
      await expect.soft(dialog.getByTestId("entry-submit")).toBeDisabled();
      await dialog.getByTestId("entry-amount").fill("");
      await dialog.getByTestId("entry-type").click();
      await expect(dialog.getByTestId("entry-type-option-withdrawal")).toBeVisible({ timeout: 3_000 });
      for (const word of SHOP_KINDS) {
        await expect.soft(dialog.getByTestId(`entry-type-option-${word}`)).toHaveCount(1);
      }
      for (const word of SALE_KINDS) {
        await expect.soft(dialog.getByTestId(`entry-type-option-${word}`)).toHaveCount(0);
      }
      await expect.soft(dialog.locator('[data-testid^="entry-type-option-"]')).toHaveCount(SHOP_KINDS.length);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeVisible();
    });

    const field = dialog.getByTestId("entry-shop");
    await openShops(field);
    await field.getByTestId(`shop-select-option-${shop.id}`).click();
    await expect(field.locator("input")).toHaveValue(shop.name);
    await pickKind(dialog, "external_ads_fee", "Ads fee");
    const toast = watchToast(page, `Entry posted to ${shop.name}`);
    const entry = await post(page, dialog, "out", FEE);
    const id = String(entry.id);
    await toast;

    await test.step("regression: the write is a Manual shop row with no order", async () => {
      expect.soft(String(entry.shopId ?? "")).toBe(shop.id);
      expect.soft(String(entry.orderId ?? "0")).toBe("0");
      expect.soft(entry.sourceType).toBe("SOURCE_TYPE_MANUAL");
      expect.soft(entry.settlementType).toBe("SETTLEMENT_TYPE_EXTERNAL_ADS_FEE");
      expect.soft(Number(entry.change)).toBe(-FEE);
    });

    await test.step("regression: the row reads Manual · Posted by hand · its writer, and offers Reverse", async () => {
      await expect.soft(rowOf(page, id)).toBeVisible({ timeout: 10_000 });
      await expect.soft(page.getByTestId(`shop-entry-kind-${id}`)).toHaveText("Ads fee");
      await expect.soft(page.getByTestId(`shop-entry-amount-${id}`)).toHaveText(`−${rp(FEE)}`);
      await expect.soft(rowOf(page, id).getByTestId("source-badge-manual")).toBeVisible();
      await expect.soft(page.getByTestId(`shop-entry-import-${id}`)).toHaveText("Posted by hand");
      await expect.soft(page.getByTestId(`shop-entry-by-${id}`)).toContainText(OWNER.name);
      await expect.soft(rowOf(page, id)).toContainText(shop.name);
      await expect.soft(page.getByTestId(`shop-entry-reverse-${id}`)).toBeVisible();
    });

    await test.step("regression: Received and the shop's Saldo drop by the fee", async () => {
      await openShopEntries(page, shop.id);
      await expect.soft(page.getByTestId("shop-entries-count")).toHaveText("2");
      await expect.soft(page.getByTestId("shop-entries-received")).toHaveText(`+${rp(BEFORE - FEE)}`);
      await expect.soft(page.getByTestId("shop-entries-balance")).toHaveText(rp(BEFORE - FEE));
      await expect.soft(page.getByTestId("shop-entries-withdrawn")).toHaveText(rp(0));
    });
  });

  test("selling:owner Tambah Entri — a withdrawal of Rp 40.000 by hand from Shop 2 reaches its account", async ({ page }) => {
    await as(page, OWNER.username);
    const shop = ground.shop2;

    // BEFORE — Shop 2's payout alone, its account at Rp 0.
    await page.goto(`/financial-accounts/${ground.account}`);
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(0), { timeout: 10_000 });
    await openShopEntries(page, shop.id);
    await expect(page.getByTestId("shop-entries-received")).toHaveText(`+${rp(BEFORE)}`);
    await expect(page.getByTestId("shop-entries-balance")).toHaveText(rp(BEFORE));
    const withdrawnBefore = money(await page.getByTestId("shop-entries-withdrawn").innerText());

    // WHEN — on Shop 2's own list: Tambah Entri (the filter's shop already picked), Withdrawal, Taken from us, Rp 40.000.
    const dialog = await openAdd(page);
    await test.step("regression: the form opens on the list's shop", async () => {
      await expect.soft(dialog.getByTestId("entry-shop").locator("input")).toHaveValue(shop.name);
    });
    await pickKind(dialog, "withdrawal", "Withdrawal");
    const entry = await post(page, dialog, "out", WITHDRAWN);
    const id = String(entry.id);
    expect.soft(entry.settlementType).toBe("SETTLEMENT_TYPE_WITHDRAWAL");
    expect.soft(Number(entry.change)).toBe(-WITHDRAWN);

    await test.step("regression: a withdrawal by hand moves Withdrawn and the Saldo, never Received", async () => {
      await openShopEntries(page, shop.id);
      await expect.soft(page.getByTestId(`shop-entry-kind-${id}`)).toHaveText("Withdrawal");
      await expect.soft(rowOf(page, id).getByTestId("source-badge-manual")).toBeVisible();
      await expect.soft(page.getByTestId("shop-entries-withdrawn")).toHaveText(rp(withdrawnBefore + WITHDRAWN));
      await expect.soft(page.getByTestId("shop-entries-received")).toHaveText(`+${rp(BEFORE)}`);
      await expect.soft(page.getByTestId("shop-entries-balance")).toHaveText(rp(BEFORE - WITHDRAWN));
    });

    await test.step("regression: the withdrawal by hand reaches the shop's financial account", async () => {
      await expect
        .soft(async () => {
          await page.goto(`/financial-accounts/${ground.account}`);
          await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(WITHDRAWN), { timeout: 3_000 });
        })
        .toPass({ timeout: 45_000 });
    });

    await test.step("regression: on the account the withdrawal by hand reads By hand · its writer, in bold — no source named (#316)", async () => {
      // a-statement-row-says-how-it-came-where-from-and-who (docs/business/financial_account/context_decision.md):
      // settlement's source Manual travels on SettlementLogPosted, the account keeps it, so a withdrawal typed on Entri
      // Toko reads By hand · who typed it, as a transfer does — never Automatic (the type alone would say).
      const row = page
        .getByTestId("account-log-table")
        .locator('[data-testid^="account-log-row-"]')
        .filter({ hasText: "Withdrawal" });
      await expect.soft(row).toHaveCount(1);
      const how = row.locator('[data-testid^="account-log-how-"]');
      await expect.soft(how).toHaveAttribute("data-how", "manual");
      await expect.soft(how).toHaveText("By hand");
      await expect.soft(how).toHaveCSS("font-weight", "700");
      await expect.soft(row.locator('[data-testid^="account-log-source-"]')).toHaveCount(0);
      await expect.soft(row.locator('[data-testid^="account-log-way-"]')).toHaveText(`By hand · ${OWNER.name}`);
    });
  });
});

test.describe("who sees Tambah Entri — regression", () => {
  test("selling:cs sees Tambah Entri; the admin team's monitor does not", async ({ page }) => {
    await test.step("regression: selling:cs — in the write set — sees Tambah Entri", async () => {
      await as(page, CS.username);
      await openShopEntries(page);
      await expect.soft(page.getByTestId("shop-entries-add")).toBeVisible();
    });

    await test.step("regression: the admin team's monitor reads Entri Toko with no Tambah Entri", async () => {
      // A second sign-in in the same page: signIn lets the first session settle, clears it and signs in again.
      await as(page, MONITOR.username);
      await openShopEntries(page);
      // The page is the selling team's (the monitor reads it) — its shops' rows are there, the button is not.
      await expect.soft(page.getByTestId("team-switcher")).toContainText(`E2E HN Seller ${SUFFIX}`);
      await expect.soft(page.getByTestId("shop-entries-add")).toHaveCount(0);
    });
  });
});
