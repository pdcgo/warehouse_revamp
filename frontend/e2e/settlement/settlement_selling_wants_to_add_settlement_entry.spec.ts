import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { PASSWORD, ROLES, entriesOfType, orderOf, rp, sellingGround, settled, shopOf } from "../shared/settlement_import_helpers";
import type { Ground, Role } from "../shared/settlement_import_helpers";
import { today } from "../shared/settlement_statements";

// ── add settlement entry — the e2e check behind docs/acceptances/settlement/order_settlement.md ──────────────────────
//
// order_settlement.md · 5 · selling:owner · add settlement entry — `wants to record money on an order (order on Shop 1 ,
// sale Rp 100.000 · payout Rp 60.000, reached us)`: ONE test, as the selling team's Owner (e2e-tests-one-role), one
// test.step("then: …") per then. Its step for 6's then of the same case (`recorded in settlement analytic metric`,
// unittest) stays. The rows' statuses are set from this file's green results (scripts/acceptance_mark.py), never by the
// file itself.
//
// Case words → seeded data (names made unique by the run SUFFIX): `Shop 1` = the owner's own `E2E AE metric own …` shop
// (AEM1…), the order its only one — so the shop's Settlement metric is that order alone · the order = one unit of the
// ground's product placed by root, its sale (an Estimate of Rp 100.000) posted by the order's own event · payout
// Rp 60.000, reached us = a Payout typed on the Add Entry dialog, direction Reached us.
//
// Removed — proved by cheaper tests (settlement_v1 = backend/services/settlement_service/settlement_v1/
// order_settlement_acceptance_test.go; AddEntry.stories = frontend/src/pages/order-settlement/stories/AddEntry.stories.tsx):
// 5 as selling:admin and selling:cs — an e2e given runs as its role cell only (who may do what is the Go tests'); 7 `ads
// fee Rp 5.000, taken from us` — AddEntry.stories › "7 · an ads fee taken from us lowers the balance"; 8 (its `row added
// as manual`) — settlement_v1 › TestOrderSettlementAcceptance_8_AnAdsFeeIsAddedAsManual; 9 `ads fee returned Rp 3.000,
// reached us` — _9_AReturnedAdsFeeRaisesTheBalance; 10 `submitted twice by double click` — AddEntry.stories › "10 · a
// double click records once"; 11 `with no estimate` — AddEntry.stories › "11 · the owner records a missing estimate";
// 13 `already has an estimate` — AddEntry.stories › "13 · no second estimate" (the server's refusal:
// _12_SellingAdminCannotAddAnEstimate and the precondition in the Go tests); 14 `estimate Rp 100.000 reversed` —
// _14_OwnerAndCsRecordTheRightEstimate. 14's step `regression: the wrong estimate stays shown, as reversed` is pinned by
// settlement_selling_wants_to_reverse_settlement_entry.spec.ts (`then: original shown as reversed`: the reversed row
// keeps its badge, no Reverse on it or its reversal), _17_AnImportedPayoutIsReversed (a second reversal refused) and
// frontend/src/pages/order-settlement/OrderLedgerPanel.stories.tsx › ManualAndReversal.
//
// The WHEN, as the person does it: on the order's page, the ledger's Add Entry → the Add Settlement Entry dialog — the
// type, the direction (Reached us / Taken from us), the amount — then Post Entry.
//
// Where each then is read:
// - `row added as manual with who added it` — the new row (its id from the SettlementPost answer) is a Payout of the
//   amount, and its source badge reads *Manual · <the owner's name>* (the-source-is-a-badge).
// - `order balance increases by the amount` — the new row's running balance is the account's balance before (read from
//   OrderSettlementDetail) plus the amount, and the Received card moves by the same amount.
// - `recorded in settlement analytic metric` — Analytic › Settlement by shop, narrowed to Shop 1 (7 days): Received reads
//   the payout, Gap the sale less it.
//
// The `regression:` test stays: the Add Entry form does not offer the sale (Estimate) to selling:admin — read on an
// order of the `E2E AE shop …` whose placement Estimate root's reversal took down before the admin opens it.
test.describe.configure({ timeout: 120_000 });

const OWNER = ROLES[0];
const C5 = "order on Shop 1 , sale Rp 100.000 · payout Rp 60.000, reached us";
const SALE = 100_000; // settlement_import_helpers' PLATFORM_TOTAL — every order's Estimate
const PAYOUT = 60_000;
const ref = (k: string) => `AE${SUFFIX}${k}`;

// The orders: `${given}-${role key}` → order id — the owner's given-5 order and the admin regression's `g9-adm`.
const ground = {
  g: undefined as Ground | undefined,
  shop: "",
  metricShop: "",
  order: {} as Record<string, string>,
};
const orderOfCase = (given: string, r: { key: string }) => ground.order[`${given}-${r.key}`]!;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const g = await sellingGround(page, "AE", 4);
  ground.g = g;
  // The admin regression's shop, granted to selling:admin.
  ground.shop = await shopOf(page, g, `E2E AE shop ${SUFFIX}`, `AE0${SUFFIX}`, "MARKETPLACE_SHOPEE", [g.users.adm]);

  // Shop 1 — the owner's own shop, given 5's order its only one: the shop's metric is that order alone.
  ground.metricShop = await shopOf(page, g, `E2E AE metric ${OWNER.key} ${SUFFIX}`, `AEM${OWNER.n}${SUFFIX}`, "MARKETPLACE_SHOPEE", [g.users.own]);
  ground.order[`g5-${OWNER.key}`] = await orderOf(page, g, ground.metricShop, ref(`5${OWNER.key}`));
  ground.order["g9-adm"] = await orderOf(page, g, ground.shop, ref("g9adm"));

  // Every order's Estimate is posted by the order's listener — wait for each account to open on it.
  const detail = (orderId: string) => api(page, "settlement.v1.SettlementService/OrderSettlementDetail", { teamId: g.team, orderId });
  for (const orderId of Object.values(ground.order)) {
    // 404 "no settlement account" until the listener ran — caught, or expect.poll stops on the throw.
    await expect.poll(async () => Number((await detail(orderId).catch(() => ({ settlement: { initialTotal: -1 } }))).settlement?.initialTotal ?? 0), { timeout: 30_000 }).toBe(SALE);
  }

  // The admin regression's order: its placement Estimate taken down by root's reversal — the account holds no live
  // sale, so the page says no selling price was recorded.
  const key = "g9-adm";
  const orderId = ground.order[key]!;
  const entries = ((await detail(orderId)).entries ?? []) as Array<{ id: string; settlementType: string }>;
  const estimate = entries.find((e) => e.settlementType === "SETTLEMENT_TYPE_INITIAL_TOTAL");
  expect(estimate).toBeTruthy();
  await api(page, "settlement.v1.SettlementWriteService/SettlementPost", {
    teamId: g.team,
    orderId,
    shopId: ground.shop,
    uniqueId: `reverse-ae-${SUFFIX}-${key}`,
    settlementType: "SETTLEMENT_TYPE_INITIAL_TOTAL",
    sourceType: "SOURCE_TYPE_MANUAL",
    change: SALE,
    occurredOn: today(),
    reversesId: estimate!.id,
    note: "estimate taken down",
  });
  // proto3 JSON leaves a zero out: an account whose sale is down reads no `initialTotal` at all.
  await expect.poll(async () => Number((await detail(orderId)).settlement?.initialTotal ?? 0), { timeout: 30_000 }).toBe(0);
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

// The order's page, its ledger loaded (a sale row drawn, whatever it now reads).
async function openLedger(page: Page, orderId: string): Promise<Locator> {
  await page.goto(`/outbound/orders/${orderId}`);
  const panel = page.getByTestId("order-ledger-panel");
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(entriesOfType(panel, "Estimate").first()).toBeVisible({ timeout: 10_000 });
  await settled(page);
  return panel;
}

// Add Entry → the dialog, the type picked from its list.
async function openAddEntry(page: Page, panel: Locator): Promise<Locator> {
  await panel.getByTestId("add-entry").click();
  const dialog = page.getByTestId("add-entry-dialog");
  await expect(dialog).toBeVisible({ timeout: 3_000 });
  await expect(dialog).toContainText("Add Settlement Entry");
  return dialog;
}

async function openTypes(dialog: Locator): Promise<void> {
  await dialog.getByTestId("entry-type").click();
  await expect(dialog.getByTestId("entry-type-option-fund")).toBeVisible({ timeout: 3_000 });
}

// WHEN — Add Entry, the type, the direction, the amount, then Post Entry. Returns the new row's id from the answer.
async function addEntry(page: Page, panel: Locator, o: { type: string; direction: "in" | "out"; amount: number }): Promise<string> {
  const dialog = await openAddEntry(page, panel);
  await openTypes(dialog);
  await dialog.getByTestId(`entry-type-option-${o.type}`).click();
  await dialog.getByTestId(`direction-${o.direction}`).click();
  await dialog.getByTestId("entry-amount").fill(String(o.amount));
  await expect(dialog.getByTestId("entry-preview")).toContainText(
    o.direction === "in" ? `This will add ${rp(o.amount)} to the order.` : `This will take ${rp(o.amount)} from the order.`,
  );

  const posted = page.waitForResponse((res) => res.url().endsWith("/warehouse.settlement.v1.SettlementWriteService/SettlementPost"));
  await dialog.getByTestId("entry-submit").click();
  const answer = await posted;
  expect(answer.ok()).toBeTruthy();
  const id = String((await answer.json()).entry.id);
  await expect(dialog).toBeHidden({ timeout: 3_000 });
  await expect(panel.getByTestId(`entry-${id}`)).toBeVisible({ timeout: 10_000 });
  return id;
}

const typeOf = (panel: Locator, id: string) => panel.getByTestId(`ledger-type-${id}`);
const rowOf = (panel: Locator, id: string) => panel.getByTestId(`entry-${id}`);

test.describe(`${OWNER.given} wants to record money on an order (${C5})`, () => {
  test(`${OWNER.given} add settlement entry (${C5})`, async ({ page }) => {
    await login(page, ground.g!.usernames[OWNER.key], PASSWORD);
    const orderId = orderOfCase("g5", OWNER);
    const panel = await openLedger(page, orderId);
    const before = await account(page, orderId);
    await expect(panel.getByTestId("received-value")).toHaveText(money(before.lastBalance + before.initialTotal));

    const id = await addEntry(page, panel, { type: "fund", direction: "in", amount: PAYOUT });

    // The row the owner has just added reads the owner's own NAME, not the user id (#117 — the ledger names each row's
    // actor; the-source-is-a-badge: *Manual · <who typed it>*).
    await test.step("then: row added as manual with who added it", async () => {
      await expect.soft(typeOf(panel, id)).toHaveText("Payout");
      const badge = rowOf(panel, id).getByTestId("source-badge-manual");
      await expect.soft(badge).toBeVisible();
      await expect.soft(badge).toHaveText(new RegExp(`^\\s*Manual\\s*·\\s*Imp AE ${OWNER.given} ${SUFFIX}\\s*$`));
      await expect.soft(rowOf(panel, id)).toContainText(`+${rp(PAYOUT)}`);
    });

    await test.step("then: order balance increases by the amount", async () => {
      await expect.soft(panel.getByTestId(`ledger-balance-${id}`)).toHaveText(signed(before.lastBalance + PAYOUT));
      await expect.soft(panel.getByTestId("received-value")).toHaveText(money(before.lastBalance + before.initialTotal + PAYOUT));
      expect.soft((await account(page, orderId)).lastBalance).toBe(before.lastBalance + PAYOUT);
    });

    await test.step("then: recorded in settlement analytic metric", async () => {
      // Analytic › Settlement by shop, narrowed to Shop 1 (this order alone): Received is the payout, the Gap the sale
      // less it.
      const shop = ground.metricShop;
      await expect
        .soft(async () => {
          await page.goto(`/analytic?g=shop&m=metrics/settlement&r=7d&shop=${shop}`);
          await settled(page);
          await expect(page.getByTestId(`analytic-cell-${shop}-received`)).toHaveText(rp(PAYOUT), { timeout: 3_000 });
          await expect(page.getByTestId(`analytic-cell-${shop}-gap`)).toHaveText(rp(SALE - PAYOUT));
        })
        .toPass({ timeout: 45_000 });
    });
  });
});

test.describe("selling:admin wants to record a missing sale — regression", () => {
  test("selling:admin add settlement entry — regression: the sale is not offered to selling:admin", async ({ page }) => {
    const admin: Role = ROLES.find((r) => r.key === "adm")!;
    await login(page, ground.g!.usernames[admin.key], PASSWORD);
    const panel = await openLedger(page, orderOfCase("g9", admin));
    await expect(panel.getByTestId("no-estimate-notice")).toBeVisible();

    const dialog = await openAddEntry(page, panel);
    await openTypes(dialog);
    await test.step("regression: the ordinary five are offered to selling:admin, the sale is not", async () => {
      for (const type of ["fund", "external_ads_fee", "affiliate_fee", "marketplace_adjustment", "other"]) {
        await expect.soft(dialog.getByTestId(`entry-type-option-${type}`)).toBeVisible();
      }
      await expect.soft(dialog.getByTestId("entry-type-option-initial_total")).toHaveCount(0);
    });
  });
});
