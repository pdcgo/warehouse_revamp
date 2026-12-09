import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { PASSWORD, ROLES, entriesOfType, importThroughDialog, ledgerOf, orderOf, rp, sellingGround, settled, shopOf } from "../shared/settlement_import_helpers";
import type { Ground } from "../shared/settlement_import_helpers";
import { SHOPEE_INCOME, shopeeStatement, today } from "../shared/settlement_statements";

// ── open order settlement — the e2e check behind docs/acceptances/settlement/order_settlement.md ─────────────────────
//
// order_settlement.md · 1 · selling:owner · open order settlement — `wants to see what an order earned (order on Shop 1 ,
// sale Rp 100.000 from the order · payout Rp 85.000 from import · ads fee Rp 5.000 added manually by User 1)`: ONE test,
// as the selling team's Owner (e2e-tests-one-role), one test.step("then: …") per then. The rows' statuses are set from
// this file's green results (scripts/acceptance_mark.py), never by the file itself.
//
// Case words → seeded data (names made unique by the run SUFFIX): `Shop 1` = `E2E SO shop …` (SO1…), on Shopee ·
// `User 1` = the ADDER, `SO Adder …` (e2esoadd…), a selling:admin member of the team and the shop's primary CS (a shop
// with none cannot import) — so "who added it" names somebody other than the owner reading · the order = one unit of
// the ground's product placed by root, its sale (an Estimate of Rp 100.000) posted by the order's own event · payout
// Rp 85.000 from import = a Shopee statement paying it, imported by User 1 through the Import File dialog · ads fee
// Rp 5.000 added manually by User 1 = an Ads fee User 1 posts by hand.
//
// Removed — proved by cheaper tests: 1 as selling:admin and selling:cs — an e2e given runs as its role cell only (who
// may do what is the Go tests'); 2 `product with no recorded cost` — frontend/src/pages/order-settlement/stories/
// OrderPage.stories.tsx › "2 · no recorded cost, no margin"; its step `regression: an order whose cost is recorded shows
// both margins` — OrderPage.stories › "2 · every cost known shows the margins".
//
// The WHEN, as the person does it: Penyelesaian › Daftar narrowed to the shop, the order's row clicked — it opens the
// order's page, whose Settlement section is the order's ledger (order-detail-manages-the-ledger).
//
// Where each then is read, on the order's ledger:
// - `sale, payout and ads fee shown as rows` — exactly three rows: Estimate, Payout, Ads fee, one each.
// - `sale shown as order` — the Estimate row carries the Order source badge, and the selling price.
// - `payout shown as import` — the Payout row carries the Import badge, and the statement's amount.
// - `ads fee shown as manual with who added it` — the Ads fee row's Manual badge names User 1 (*Manual · <name>*), and
//   the amount.
test.describe.configure({ timeout: 120_000 });

const OWNER = ROLES[0];
const C1 = "order on Shop 1 , sale Rp 100.000 from the order · payout Rp 85.000 from import · ads fee Rp 5.000 added manually by User 1";
const PAYOUT = 85_000;
const ADS_FEE = 5_000;
const SALE = 100_000; // settlement_import_helpers' PLATFORM_TOTAL — every order's Estimate
const ref = (k: string) => `SO${SUFFIX}${k}`;
const SHOP_NAME = `E2E SO shop ${SUFFIX}`;

const ground = {
  g: undefined as Ground | undefined,
  shop: "",
  earned: "",
  adderName: `SO Adder ${SUFFIX}`,
};

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const g = await sellingGround(page, "SO", 4);
  ground.g = g;

  // User 1, the ADDER — a member of the team who imports the statement and types the ads fee.
  const adderUsername = `e2esoadd${SUFFIX}`;
  const adder = String(
    (
      await api(page, "user.v1.UserService/CreateUser", {
        teamId: g.team,
        username: adderUsername,
        password: PASSWORD,
        name: ground.adderName,
        role: "ROLE_SELLING_ADMIN",
      })
    ).user.id,
  );

  // Shop 1, granted to the adder first (its primary CS — a shop with none cannot import) and to the owner.
  ground.shop = await shopOf(page, g, SHOP_NAME, `SO1${SUFFIX}`, "MARKETPLACE_SHOPEE", [adder, g.users.own]);

  // The order — the ground's product, restocked at Rp 10.000 a unit, so its cost is known.
  ground.earned = await orderOf(page, g, ground.shop, ref("E"));
  await page.close();

  // The adder imports the day's statement paying the order, then types its ads fee — the payout from import and the
  // ads fee added manually.
  const adderPage = await browser.newPage();
  await login(adderPage, adderUsername, PASSWORD);
  const dialog = await importThroughDialog(
    adderPage,
    ground.shop,
    shopeeStatement([{ kind: SHOPEE_INCOME, description: `Penghasilan ${ref("E")}`, ref: ref("E"), amount: PAYOUT }]),
  );
  await expect(dialog.getByTestId("import-summary")).toBeVisible({ timeout: 45_000 });
  await expect(dialog.getByTestId("tally-posted-value")).toHaveText("1");
  await dialog.getByTestId("import-close").click();

  await api(adderPage, "settlement.v1.SettlementWriteService/SettlementPost", {
    teamId: g.team,
    orderId: ground.earned,
    shopId: ground.shop,
    uniqueId: `manual-so-${SUFFIX}`,
    settlementType: "SETTLEMENT_TYPE_EXTERNAL_ADS_FEE",
    sourceType: "SOURCE_TYPE_MANUAL",
    change: -ADS_FEE,
    occurredOn: today(),
    note: "ads for the order",
  });

  // Both have landed before the owner reads: the ledger holds the payout and the ads fee.
  await expect(async () => {
    const panel = await ledgerOf(adderPage, ground.earned);
    await expect(entriesOfType(panel, "Payout")).toHaveCount(1, { timeout: 2_000 });
    await expect(entriesOfType(panel, "Ads fee")).toHaveCount(1, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await adderPage.close();
});

// WHEN — Penyelesaian › Daftar narrowed to the shop, the order's row clicked: the order's page, its ledger loaded.
// Since #232 the row names the order by its marketplace ref and its shop (the-settlement-list-reads-each-orders-ref-and-
// shop) — the ref the person finds it by, no longer our order id.
async function openOrderSettlement(page: Page, orderId: string, orderRef: string): Promise<Locator> {
  await page.goto(`/settlement?shop=${ground.shop}`);
  const row = page.getByTestId(`settlement-row-${orderId}`);
  await expect(row).toBeVisible({ timeout: 10_000 });
  await test.step("regression: the row reads the order's marketplace ref and its shop's name (#232)", async () => {
    await expect.soft(page.getByTestId(`settlement-cell-ref-${orderId}`)).toHaveText(orderRef);
    await expect.soft(page.getByTestId(`settlement-cell-shop-${orderId}`)).toHaveText(SHOP_NAME);
  });
  await settled(page);
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/outbound/orders/${orderId}(?!\\d)`));

  const panel = page.getByTestId("order-ledger-panel");
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(entriesOfType(panel, "Estimate")).toHaveCount(1, { timeout: 10_000 });
  await settled(page);
  return panel;
}

test.describe(`${OWNER.given} wants to see what an order earned (${C1})`, () => {
  test(`${OWNER.given} open order settlement (${C1})`, async ({ page }) => {
    await login(page, ground.g!.usernames[OWNER.key], PASSWORD);
    const panel = await openOrderSettlement(page, ground.earned, ref("E"));

    await test.step("then: sale, payout and ads fee shown as rows", async () => {
      await expect.soft(panel.locator('[data-testid^="ledger-type-"]')).toHaveCount(3);
      await expect.soft(entriesOfType(panel, "Estimate")).toHaveCount(1);
      await expect.soft(entriesOfType(panel, "Payout")).toHaveCount(1);
      await expect.soft(entriesOfType(panel, "Ads fee")).toHaveCount(1);
    });

    await test.step("then: sale shown as order", async () => {
      const sale = entriesOfType(panel, "Estimate");
      await expect.soft(sale.getByTestId("source-badge-order")).toBeVisible();
      await expect.soft(sale.locator('[data-testid^="source-badge-"]')).toHaveCount(1);
      // The ledger writes the sale as the line the payouts are measured against: −Rp 100.000, the balance the
      // payouts bring back (a-residual-balance-is-normal) — so the amount is read, not its sign.
      await expect.soft(sale).toContainText(rp(SALE));
    });

    await test.step("then: payout shown as import", async () => {
      const payout = entriesOfType(panel, "Payout");
      await expect.soft(payout.getByTestId("source-badge-importer")).toBeVisible();
      await expect.soft(payout.locator('[data-testid^="source-badge-"]')).toHaveCount(1);
      await expect.soft(payout).toContainText(`+${rp(PAYOUT)}`);
    });

    // The badge reads User 1's NAME, not the user id (#117 — OrderSettlementDetail names each row's actor;
    // the-source-is-a-badge: *Manual · <who typed it>*).
    await test.step("then: ads fee shown as manual with who added it", async () => {
      const fee = entriesOfType(panel, "Ads fee");
      const badge = fee.getByTestId("source-badge-manual");
      await expect.soft(badge).toBeVisible();
      await expect.soft(fee.locator('[data-testid^="source-badge-"]')).toHaveCount(1);
      await expect.soft(badge).toHaveText(new RegExp(`^\\s*Manual\\s*·\\s*${ground.adderName}\\s*$`));
      await expect.soft(fee).toContainText(`−${rp(ADS_FEE)}`);
    });
  });
});
