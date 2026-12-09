import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { PASSWORD, ROLES, entriesOfType, orderOf, rp, sellingGround, settled, shopOf } from "../shared/settlement_import_helpers";
import type { Ground } from "../shared/settlement_import_helpers";
import { today } from "../shared/settlement_statements";

// ── reverse settlement entry — the e2e check behind docs/acceptances/settlement/order_settlement.md ──────────────────
//
// order_settlement.md · 15 · selling:owner · reverse settlement entry — `wants to undo a wrong entry (order on Shop 1 ,
// sale Rp 100.000 · manual payout Rp 65.000 with wrong amount)`: ONE test, as the selling team's Owner
// (e2e-tests-one-role), one test.step("then: …") per then. Its steps for 16's thens of the same case (`order balance back
// to before`, `settlement analytic metric back to before`, unittest) stay. The rows' statuses are set from this file's
// green results (scripts/acceptance_mark.py), never by the file itself.
//
// Case words → seeded data (names made unique by the run SUFFIX): `Shop 1` = the owner's own `E2E XR metric own …` shop
// (XRM1…), the order its only one — so the shop's Settlement metric is that order alone · the order = one unit of the
// ground's product placed by root, its sale (an Estimate of Rp 100.000) posted by the order's own event · manual payout
// Rp 65.000 with wrong amount = a Payout the owner posts with its own token in the test, seen counted on the metric
// before it is reversed on the ledger.
//
// Removed — proved by cheaper tests (settlement_v1 = backend/services/settlement_service/settlement_v1/
// order_settlement_acceptance_test.go): 15 as selling:admin and selling:cs — an e2e given runs as its role cell only (who
// may do what is the Go tests'); 17 `payout Rp 85.000 imported on the wrong order` — settlement_v1 ›
// TestOrderSettlementAcceptance_17_AnImportedPayoutIsReversed. 17's step `regression: the order's balance loses the
// imported amount` is pinned by TestOrderSettlementAcceptance_16_AReversalPutsTheBalanceAndTheMetricBack and this test's
// `then: order balance back to before` (the same reversal arithmetic whatever the original row's source).
//
// The WHEN, as the person does it: on the order's page, the ledger row's Reverse → the "Reverse This Entry" confirm →
// Post Reversal. A row is never edited or deleted (a-correction-is-a-new-row): the reversal is a further row of the same
// type, the exact opposite amount, pointing back at the row it undoes.
//
// Where each then is read, on the order's ledger:
// - `reversing row added` — a new row (its id from the SettlementPost answer, which names the row it reverses) of the
//   same type, the opposite amount, with the Manual badge and the line "reverses +Rp … of <day>"; the account holds
//   one more entry.
// - `original shown as reversed` — the original row stays on the ledger with its amount and its source badge, drawn
//   muted (opacity 0.5 — an unreversed row beside it is not), and offers no Reverse any more; nor does the reversal.
// - `order balance back to before` — the reversal's running balance and the Received card read what they read before
//   the wrong payout; OrderSettlementDetail's lastBalance too.
// - `settlement analytic metric back to before` — Analytic › Settlement by shop, narrowed to Shop 1 (7 days): Sales,
//   Received and Gap read what they read before the wrong payout, after Received was seen counting it.
test.describe.configure({ timeout: 120_000 });

const OWNER = ROLES[0];
const C15 = "order on Shop 1 , sale Rp 100.000 · manual payout Rp 65.000 with wrong amount";
const SALE = 100_000; // settlement_import_helpers' PLATFORM_TOTAL — every order's Estimate
const WRONG = 65_000; // the payout, typed with the wrong amount
const ref = (k: string) => `XR${SUFFIX}${k}`;

const ground = {
  g: undefined as Ground | undefined,
  shop: "",
  order: "",
};

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const g = await sellingGround(page, "XR", 2);
  ground.g = g;

  // Shop 1 — the owner's own shop, the order its only one: the shop's metric is that order alone.
  ground.shop = await shopOf(page, g, `E2E XR metric ${OWNER.key} ${SUFFIX}`, `XRM${OWNER.n}${SUFFIX}`, "MARKETPLACE_SHOPEE", [g.users.own]);
  ground.order = await orderOf(page, g, ground.shop, ref(`12${OWNER.key}`));

  // The order's Estimate is posted by the order's listener — wait for its account to open on it.
  const detail = (orderId: string) => api(page, "settlement.v1.SettlementService/OrderSettlementDetail", { teamId: g.team, orderId });
  // 404 "no settlement account" until the listener ran — caught, or expect.poll stops on the throw.
  await expect.poll(async () => Number((await detail(ground.order).catch(() => ({ settlement: { initialTotal: -1 } }))).settlement?.initialTotal ?? 0), { timeout: 30_000 }).toBe(SALE);
  await page.close();
});

// A signed figure as the ledger writes a balance ("+Rp 4.000", "−Rp 10.000", "Rp 0"), and an unsigned one as a card
// writes it (a minus only).
const signed = (n: number) => (n === 0 ? rp(0) : n > 0 ? `+${rp(n)}` : `−${rp(-n)}`);
const money = (n: number) => (n < 0 ? `−${rp(-n)}` : rp(n));

// The account as the owner reads it, through the contract.
async function account(page: Page, orderId: string): Promise<{ lastBalance: number; initialTotal: number; entries: number }> {
  const res = await api(page, "settlement.v1.SettlementService/OrderSettlementDetail", { teamId: ground.g!.team, orderId });
  return {
    lastBalance: Number(res.settlement?.lastBalance ?? 0),
    initialTotal: Number(res.settlement?.initialTotal ?? 0),
    entries: (res.entries ?? []).length,
  };
}

// The order's page, its ledger loaded (the sale's row drawn).
async function openLedger(page: Page, orderId: string): Promise<Locator> {
  await page.goto(`/outbound/orders/${orderId}`);
  const panel = page.getByTestId("order-ledger-panel");
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(entriesOfType(panel, "Estimate").first()).toBeVisible({ timeout: 10_000 });
  await settled(page);
  return panel;
}

// Analytic › Settlement by shop, narrowed to one shop: its Sales, Received and Gap cells as drawn.
async function metricOf(page: Page, shop: string): Promise<{ sales: string; received: string; gap: string }> {
  await page.goto(`/analytic?g=shop&m=metrics/settlement&r=7d&shop=${shop}`);
  await settled(page);
  const cell = (field: string) => page.getByTestId(`analytic-cell-${shop}-${field}`);
  await expect(cell("sales")).toBeVisible({ timeout: 3_000 });
  return {
    sales: (await cell("sales").innerText()).trim(),
    received: (await cell("received").innerText()).trim(),
    gap: (await cell("gap").innerText()).trim(),
  };
}

// WHEN — the row's Reverse, the confirm read, Post Reversal. Returns the reversal's id from the answer.
async function reverse(page: Page, panel: Locator, entryId: string, o: { type: string; amount: number }): Promise<{ id: string; reversesId: string }> {
  await panel.getByTestId(`ledger-reverse-${entryId}`).click();
  const confirm = page.getByRole("alertdialog", { name: "Reverse This Entry" });
  await expect(confirm).toBeVisible({ timeout: 3_000 });
  // WHICH row it undoes, not only by how much: the opposite amount and the row's type.
  await expect(confirm).toContainText(`−${rp(o.amount)}`);
  await expect(confirm).toContainText(o.type);

  const posted = page.waitForResponse((res) => res.url().endsWith("/warehouse.settlement.v1.SettlementWriteService/SettlementPost"));
  await confirm.getByTestId("confirm-action").click();
  const answer = await posted;
  expect(answer.ok()).toBeTruthy();
  const entry = (await answer.json()).entry;
  const id = String(entry.id);
  await expect(confirm).toBeHidden({ timeout: 3_000 });
  await expect(panel.getByTestId(`entry-${id}`)).toBeVisible({ timeout: 10_000 });
  return { id, reversesId: String(entry.reversesId ?? "") };
}

const typeOf = (panel: Locator, id: string) => panel.getByTestId(`ledger-type-${id}`);
const rowOf = (panel: Locator, id: string) => panel.getByTestId(`entry-${id}`);
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const reversalLine = (amount: number) => new RegExp(`^\\s*reverses \\+${escaped(rp(amount))} of .+$`);

test.describe(`${OWNER.given} wants to undo a wrong entry (${C15})`, () => {
  test(`${OWNER.given} reverse settlement entry (${C15})`, async ({ page }) => {
    await login(page, ground.g!.usernames[OWNER.key], PASSWORD);
    const orderId = ground.order;
    const shop = ground.shop;

    // BEFORE — the account and the shop's metric as they stand with the sale alone (its fold landed: Gap = sale).
    const before = await account(page, orderId);
    let metricBefore = { sales: "", received: "", gap: "" };
    await expect(async () => {
      metricBefore = await metricOf(page, shop);
      expect(metricBefore.gap).toBe(rp(SALE));
    }).toPass({ timeout: 45_000 });

    // GIVEN — the owner types a payout with the wrong amount, and the metric counts it.
    const wrong = await api(page, "settlement.v1.SettlementWriteService/SettlementPost", {
      teamId: ground.g!.team,
      orderId,
      shopId: shop,
      uniqueId: `manual-xr-${SUFFIX}-${OWNER.key}`,
      settlementType: "SETTLEMENT_TYPE_FUND",
      sourceType: "SOURCE_TYPE_MANUAL",
      change: WRONG,
      occurredOn: today(),
      note: "payout typed with the wrong amount",
    });
    const wrongId = String(wrong.entry.id);
    await expect(async () => {
      const m = await metricOf(page, shop);
      expect(m.received).toBe(rp(WRONG));
    }).toPass({ timeout: 45_000 });

    const panel = await openLedger(page, orderId);
    await expect(rowOf(panel, wrongId)).toContainText(`+${rp(WRONG)}`);
    await expect(panel.getByTestId(`ledger-balance-${wrongId}`)).toHaveText(signed(before.lastBalance + WRONG));

    const { id, reversesId } = await reverse(page, panel, wrongId, { type: "Payout", amount: WRONG });

    await test.step("then: reversing row added", async () => {
      expect.soft(reversesId).toBe(wrongId);
      await expect.soft(typeOf(panel, id)).toHaveText("Payout");
      await expect.soft(rowOf(panel, id).getByTestId("source-badge-manual")).toBeVisible();
      await expect.soft(rowOf(panel, id)).toContainText(`−${rp(WRONG)}`);
      await expect.soft(panel.getByTestId(`ledger-reversal-${id}`)).toHaveText(reversalLine(WRONG));
      await expect.soft(entriesOfType(panel, "Payout")).toHaveCount(2);
      expect.soft((await account(page, orderId)).entries).toBe(before.entries + 2);
    });

    await test.step("then: original shown as reversed", async () => {
      const original = rowOf(panel, wrongId);
      await expect.soft(original).toBeVisible();
      await expect.soft(original).toContainText(`+${rp(WRONG)}`);
      await expect.soft(original.getByTestId("source-badge-manual")).toBeVisible();
      await expect.soft(original).toHaveCSS("opacity", "0.5");
      await expect.soft(panel.getByTestId(`ledger-reverse-${wrongId}`)).toHaveCount(0);
      await expect.soft(panel.getByTestId(`ledger-reverse-${id}`)).toHaveCount(0);
      // The control: the sale's own row, never reversed, is drawn at full strength.
      const sale = entriesOfType(panel, "Estimate");
      await expect.soft(sale).toHaveCSS("opacity", "1");
    });

    await test.step("then: order balance back to before", async () => {
      await expect.soft(panel.getByTestId(`ledger-balance-${id}`)).toHaveText(signed(before.lastBalance));
      await expect.soft(panel.getByTestId("received-value")).toHaveText(money(before.lastBalance + before.initialTotal));
      expect.soft((await account(page, orderId)).lastBalance).toBe(before.lastBalance);
    });

    await test.step("then: settlement analytic metric back to before", async () => {
      await expect
        .soft(async () => {
          const m = await metricOf(page, shop);
          expect(m).toEqual(metricBefore);
        })
        .toPass({ timeout: 45_000 });
    });
  });
});
