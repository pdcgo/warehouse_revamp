import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { PASSWORD, ROLES, importThroughDialog, rp, sellingGround, settled, shopOf } from "../shared/settlement_import_helpers";
import type { Ground } from "../shared/settlement_import_helpers";
import { SHOPEE_INCOME, SHOPEE_WITHDRAWAL, shopeeStatement, today } from "../shared/settlement_statements";
import { pastHalfYear } from "../shared/table_date";

// ── selling:owner wants to see money not tied to an order — the e2e check behind docs/acceptances/settlement/
// shop_entry.md given 1 (e2e), run as selling:owner alone (e2e-tests-one-role: who may open the page is proven by the
// Go tests). The WHEN is `open menu Settlement ▸ Shop Entries`: the sidebar's Settlement group, then its Shop Entries
// item. The rows' statuses are set from this file's green results (scripts/acceptance_mark.py), never by the file itself.
//
// Shop 1 = the owner's E2E EN shop, on a selling team of its own (so the page, as it opens — no shop chosen, Last 1
// month — lists only this test's rows). The team's OWNER imports the day's Shopee statement through the Import File
// dialog: a successful *Penarikan Dana* of Rp 300.000 (a withdrawal names no order) and a *Penghasilan dari Pesanan* of
// Rp 75.000 whose No. Pesanan no order carries; root posts a shop-level ads fee of Rp 20.000 by hand (no Shopee row is
// ever an ads fee — san_excel_readers).
//
// How each then is read:
// - `withdrawal, ads fee and unmatched row shown as rows` — exactly three rows, kinds Withdrawal (−Rp 300.000), Ads fee
//   (−Rp 20.000) and Payout (+Rp 75.000); the cards count 3.
// - `withdrawal counted in withdrawn, not in received` (doc 3, unittest — kept as a step) — Withdrawn reads Rp 300.000,
//   Received +Rp 55.000 (the payout less the ads fee), never the −Rp 245.000 a withdrawal counted in it would make.
// - `unmatched row shows its Order ID with order not found` (doc 2, frontend — kept as a step) — the payout's Reference
//   reads "Ref <Order ID> · no order found".
// - `imported row links to its statement` — each imported row's From cell is a link "Statement <day>" to the import it
//   came from, by its uploader; following it opens that import's page on the shop. The hand-posted ads fee reads
//   "Posted by hand", no link.
//
// Removed (each proven by a cheaper test): selling:admin's run of given 1; doc 4 (imported row matching 2 active orders)
// — integration backend/cmd/app_development/shop_entry_acceptance_test.go › …_4_ARowMatchingTwoOrdersShowsBoth; doc 5
// (entry belongs to 3 Nov · learned 10 Nov) — frontend pages/settlement-shop-entries/stories/Acceptance.stories.tsx ›
// "5 · shown on the learned day, for its own day". Filtering has no e2e: doc 6 — Acceptance.stories › "6 · the filters
// are written to the address" + "6 · a reload keeps the filters"; doc 7 — settlement_v1/shop_entry_acceptance_test.go ›
// TestShopEntryAcceptance_7_TheCardsTotalOnlyTheFilteredRows.
test.describe("selling:owner wants to see money not tied to an order (withdrawal Rp 300.000 imported on Shop 1 · shop ads fee Rp 20.000 on Shop 1 · imported row with no order: payout Rp 75.000 on Shop 1)", () => {
  test.describe.configure({ timeout: 120_000 });

  const OWNER = ROLES[0];

  const WITHDRAWN = 300_000; // the imported withdrawal
  const UNMATCHED = 75_000; // the imported payout no order carries
  const ADS = 20_000; // the hand-posted shop ads fee
  const ref = (k: string) => `OSE${SUFFIX}${k}`;

  const ground = {
    rows: undefined as { g: Ground; shop: string; name: string; file: string; ads: string; ownerName: string } | undefined,
  };

  // A day as the page writes it (formatDayShort): "15 Nov", the year only past the 6-month line — more than 183 Jakarta
  // days from today, either way (shared/table_date.ts, #397).
  const dayShort = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
    const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
    return `${d} ${month}${pastHalfYear(iso) ? ` ${y}` : ""}`;
  };

  // A shop-addressed row (no order), posted by hand by root — its id from the SettlementPost answer.
  async function postToShop(page: Page, g: Ground, shopId: string, key: string, settlementType: string, change: number) {
    return String(
      (
        await api(page, "settlement.v1.SettlementWriteService/SettlementPost", {
          teamId: g.team,
          shopId,
          uniqueId: `manual-ose-${SUFFIX}-${key}`,
          settlementType,
          sourceType: "SOURCE_TYPE_MANUAL",
          change,
          occurredOn: today(),
        })
      ).entry.id,
    );
  }

  // The team's owner imports a statement through the dialog; returns the import's file id (the page it opens).
  async function ownerImports(page: Page, shop: string, file: Buffer, posted: number): Promise<string> {
    const dialog = await importThroughDialog(page, shop, file);
    await expect(dialog.getByTestId("import-summary")).toBeVisible({ timeout: 45_000 });
    await expect(dialog.getByTestId("tally-posted-value")).toHaveText(String(posted));
    await dialog.getByTestId("open-imported-file").click();
    await expect(page.getByTestId("import-detail-shop")).toBeVisible({ timeout: 10_000 });
    return new URL(page.url()).pathname.split("/").pop()!;
  }

  // GIVEN — a withdrawal and an unmatched payout imported by the owner, a shop ads fee posted by hand, on Shop 1.
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const g = await sellingGround(page, "EN", 1);
    const name = `E2E EN shop ${SUFFIX}`;
    // The owner's grant: the shop's primary CS, so its statements import.
    const shop = await shopOf(page, g, name, `ENO${SUFFIX}`, "MARKETPLACE_SHOPEE", [g.users.own]);
    const ads = await postToShop(page, g, shop, "ads", "SETTLEMENT_TYPE_EXTERNAL_ADS_FEE", -ADS);

    const owner = await browser.newPage();
    await login(owner, g.usernames.own, PASSWORD);
    const file = await ownerImports(
      owner,
      shop,
      shopeeStatement([
        { kind: SHOPEE_WITHDRAWAL, description: `Penarikan Dana ${SUFFIX} ose`, amount: -WITHDRAWN },
        { kind: SHOPEE_INCOME, description: `Penghasilan dari Pesanan #${ref("N")}`, ref: ref("N"), amount: UNMATCHED },
      ]),
      2,
    );
    await owner.close();

    ground.rows = { g, shop, name, file, ads, ownerName: `Imp EN selling:owner ${SUFFIX}` };
    await page.close();
  });

  // WHEN — open menu Settlement ▸ Shop Entries: from the home page, the sidebar's Settlement group, then its Shop
  // Entries item (the group's children stay mounted while it is shut, hidden — open it first); once its list has answered.
  async function openShopEntriesByMenu(page: Page): Promise<void> {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const group = page.getByTestId("nav-group-toggle-nav.settlement");
    const item = page.getByTestId("nav-group-nav.settlement").locator('a[href="/settlement/shop-entries"]');
    await expect(item).toHaveCount(1);
    // Under a full run's load the item's click can land while the home page is still settling and leave the address on
    // `/` (gate 20261222-230357, w4): retry the open-and-click until the address moves — the steadying the other menu
    // walks use (account_wants_to_create_account's).
    await expect(async () => {
      if (!(await item.isVisible())) await group.click();
      await item.click();
      await expect(page).toHaveURL(/\/settlement\/shop-entries/, { timeout: 5_000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByTestId("shop-entries-page")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("shop-entries-count")).toHaveText(/^\d+$/, { timeout: 10_000 });
    await settled(page);
  }

  const listRows = (page: Page): Locator => page.locator('[data-testid="shop-entries-table"] tbody tr[data-testid^="shop-entry-"]');
  // The list's one row of a kind, by its business word.
  const rowOfKind = (page: Page, kind: string): Locator =>
    listRows(page).filter({ has: page.locator('[data-testid^="shop-entry-kind-"]', { hasText: new RegExp(`^${kind}$`) }) });
  const idOf = async (row: Locator) => (await row.getAttribute("data-testid"))!.replace("shop-entry-", "");

  test("selling:owner open menu Settlement ▸ Shop Entries (withdrawal Rp 300.000 imported on Shop 1 · shop ads fee Rp 20.000 on Shop 1 · imported row with no order: payout Rp 75.000 on Shop 1)", async ({ page }) => {
    const e = ground.rows!;
    await login(page, e.g.usernames[OWNER.key], PASSWORD);

    // WHEN — the owner opens the page by the side menu.
    await openShopEntriesByMenu(page);

    const withdrawal = rowOfKind(page, "Withdrawal");
    const ads = rowOfKind(page, "Ads fee");
    const payout = rowOfKind(page, "Payout");

    await test.step("then: withdrawal, ads fee and unmatched row shown as rows", async () => {
      await expect(listRows(page)).toHaveCount(3);
      await expect(page.getByTestId("shop-entries-count")).toHaveText("3");
      for (const row of [withdrawal, ads, payout]) await expect(row).toHaveCount(1);
      await expect(page.getByTestId(`shop-entry-amount-${await idOf(withdrawal)}`)).toHaveText(`−${rp(WITHDRAWN)}`);
      await expect(page.getByTestId(`shop-entry-amount-${e.ads}`)).toHaveText(`−${rp(ADS)}`);
      expect(await idOf(ads)).toBe(e.ads);
      await expect(page.getByTestId(`shop-entry-amount-${await idOf(payout)}`)).toHaveText(`+${rp(UNMATCHED)}`);
      // Each on its shop.
      for (const row of [withdrawal, ads, payout]) await expect(row.locator("td").nth(1)).toContainText(e.name);
    });

    await test.step("then: withdrawal counted in withdrawn, not in received", async () => {
      await expect(page.getByTestId("shop-entries-withdrawn")).toHaveText(rp(WITHDRAWN));
      // Received = the payout less the ads fee; a withdrawal counted in it would read −Rp 245.000.
      await expect(page.getByTestId("shop-entries-received")).toHaveText(`+${rp(UNMATCHED - ADS)}`);
      await expect(page.getByTestId("shop-entries-received")).not.toHaveText(`−${rp(WITHDRAWN - UNMATCHED + ADS)}`);
    });

    await test.step("then: unmatched row shows its Order ID with order not found", async () => {
      await expect(page.getByTestId(`shop-entry-ref-${await idOf(payout)}`)).toHaveText(`Ref ${ref("N")} · no order found`);
    });

    // #289 (shop-entries-show-the-shop-balance — no acceptance row names it yet, so a regression step, never marked):
    // each row's Saldo is its shop's money after it — the running total of every row of the shop by id, the estimate
    // left out (the-log-keeps-an-order-balance-and-a-shop-balance, #288) — and the Saldo card is the shop's balance
    // today. Root's ads fee is the shop's first row (−Rp 20.000); the statement's two rows follow in the order the
    // import posted them, so whichever came later ends at the card's figure, −Rp 245.000.
    await test.step("regression: Saldo — each row's shop balance after it, and the card the shop's balance today (#289)", async () => {
      const wId = await idOf(withdrawal);
      const pId = await idOf(payout);
      const total = UNMATCHED - ADS - WITHDRAWN;
      const money = (n: number) => (n < 0 ? `−${rp(-n)}` : rp(n));
      expect(Number(e.ads), "the ads fee was posted before the import").toBeLessThan(Math.min(Number(wId), Number(pId)));
      await expect(page.getByTestId(`shop-entry-balance-${e.ads}`)).toHaveText(money(-ADS));
      const withdrawalFirst = Number(wId) < Number(pId);
      await expect(page.getByTestId(`shop-entry-balance-${wId}`)).toHaveText(money(withdrawalFirst ? -ADS - WITHDRAWN : total));
      await expect(page.getByTestId(`shop-entry-balance-${pId}`)).toHaveText(money(withdrawalFirst ? total : UNMATCHED - ADS));
      // The card: no shop picked → every shop the owner reads, and this team has only Shop 1's rows.
      await expect(page.getByTestId("shop-entries-balance")).toHaveText(money(total));
      await expect(page.getByTestId("shop-entries-balance-card")).toContainText("Today, every shop");
    });

    await test.step("then: imported row links to its statement", async () => {
      const statement = `Statement ${dayShort(today())}`;
      for (const row of [withdrawal, payout]) {
        const id = await idOf(row);
        const link = page.getByTestId(`shop-entry-import-${id}`);
        await expect(link).toHaveText(statement);
        await expect(link).toHaveAttribute("href", `/settlement/imports/${e.file}`);
        // By who uploaded the statement — the team's owner.
        await expect(page.getByTestId(`shop-entry-by-${id}`)).toContainText(e.ownerName);
      }
      // The hand-posted row has no statement: it says so, and links nowhere.
      await expect(page.getByTestId(`shop-entry-import-${e.ads}`)).toHaveText("Posted by hand");
      await expect(page.getByTestId(`shop-entry-import-${e.ads}`)).not.toHaveAttribute("href", /./);

      // Following the link opens the import the row came from, on its shop.
      await page.getByTestId(`shop-entry-import-${await idOf(payout)}`).click();
      await expect(page).toHaveURL(new RegExp(`/settlement/imports/${e.file}(\\?|$)`));
      await expect(page.getByTestId("import-detail-shop")).toContainText(e.name, { timeout: 10_000 });
    });
  });
});
