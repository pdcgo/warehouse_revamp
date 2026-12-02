import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { PASSWORD, ROLES, importThroughDialog, rp, sellingGround, settled, shopOf } from "../shared/settlement_import_helpers";
import type { Ground } from "../shared/settlement_import_helpers";
import { tiktokStatement, today } from "../shared/settlement_statements";

// ── selling:owner wants to undo a wrong shop entry — the e2e check behind docs/acceptances/settlement/shop_entry.md
// given 8 (e2e), run as selling:owner alone (e2e-tests-one-role: who may reverse is proven by the Go tests). The rows'
// statuses are set from this file's green results (scripts/acceptance_mark.py), never by the file itself.
//
// The WHEN is what a person does: the row's Reverse → the "Reverse This Entry" confirm (it names the opposite amount, the
// row's kind and its shop) → Post Reversal. A row is never edited or deleted (a-correction-is-a-new-row): the reversal is
// a further row of the same kind, the exact opposite amount, on the same shop, pointing back at the row it undoes.
//
// Shop 2 = the owner's E2E YR wrong own shop (the wrong shop), granted to the owner (its primary CS, so the owner's
// import runs); the shop the fee belonged to is the team's E2E YR right shop. Shop 2 already holds root's hand payout of
// Rp 60.000 (its money before the mistake). In the test the owner reads the shop's figures, then imports a TikTok
// statement into it whose only line is a *GMV Payment for TikTok Ads* of −Rp 25.000 with no order (an ads fee that
// belonged to the right shop) and reverses that imported fee.
//
// How each then is read:
// - `reversing row added on the same shop` — the SettlementPost answer is a row on Shop 2 pointing back at the fee; the
//   shop's list (the server narrowed to it) gains it: Ads fee, +Rp 25.000, Manual, "Reverses #<fee>", its shop cell
//   naming Shop 2; the right shop still lists nothing.
// - `original shown as reversed` — the imported fee stays with its Import badge and −Rp 25.000, drawn muted (opacity 0.5,
//   the payout beside it 1), reads "Reversed" and offers no Reverse; nor does the reversal.
// - `received back to before` (doc 9, unittest — kept as a step) — the Received card on the shop's list reads what it
//   read before the import (and the server's total agrees).
// - `settlement analytic metric back to before` (doc 9, unittest — kept as a step) — Analytic › Settlement by shop,
//   narrowed to Shop 2 (7 days): every cell of its row reads what it read before the import, after Received was seen
//   counting the fee.
//
// Removed (each proven by a cheaper test): selling:admin's run of given 8; doc 10 (already reversed) — frontend
// pages/settlement-shop-entries/stories/Acceptance.stories.tsx › "10 · a reversed entry cannot be reversed again"; doc 11
// (reversed by 2 people at once) — unittest settlement_v1/shop_entry_acceptance_test.go ›
// TestShopEntryAcceptance_11_TwoPeopleReverseItOnce, real simultaneity post_entry_race_test.go ›
// TestRace_SettlementPost_AShopEntryIsReversedOnce — which also pins the dropped regression step (two reversals at once
// under different keys write one: half its racers reverse under a second key).
test.describe("selling:owner wants to undo a wrong shop entry (payout Rp 60.000 on Shop 2 · ads fee Rp 25.000 imported on Shop 2 , the wrong shop)", () => {
  test.describe.configure({ timeout: 180_000 });

  const OWNER = ROLES[0];

  const BEFORE_PAYOUT = 60_000; // Shop 2's money before the mistake
  const FEE = 25_000; // the imported ads fee, on Shop 2 (the wrong shop)

  // TikTok's adjustment ids are 19 digits — unique per run (a row's key is its content, across teams).
  const ADJUSTMENT_ID = `78${SUFFIX}${OWNER.n}05`.padEnd(19, "0");

  const ground = {
    g: undefined as Ground | undefined,
    right: { id: "", name: "" }, // the shop the fee belonged to
    wrong: { id: "", name: "" }, // Shop 2 — the wrong shop
  };

  // A shop-addressed row (no order), posted by hand under the page's token — its id from the SettlementPost answer.
  async function postToShop(page: Page, shopId: string, o: { key: string; type: string; change: number }): Promise<string> {
    const posted = await api(page, "settlement.v1.SettlementWriteService/SettlementPost", {
      teamId: ground.g!.team,
      shopId,
      uniqueId: o.key,
      settlementType: o.type,
      sourceType: "SOURCE_TYPE_MANUAL",
      change: o.change,
      occurredOn: today(),
    });
    return String(posted.entry.id);
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const g = await sellingGround(page, "YR", 1);
    ground.g = g;
    const own = g.users[OWNER.key];

    ground.right.name = `E2E YR right shop ${SUFFIX}`;
    ground.right.id = await shopOf(page, g, ground.right.name, `YRB${SUFFIX}`, "MARKETPLACE_TIKTOK", [own]);

    // Shop 2 — the owner's wrong shop, granted to the owner (its primary CS, so the owner's import runs), with the shop's
    // money before the mistake.
    ground.wrong.name = `E2E YR wrong ${OWNER.key} ${SUFFIX}`;
    ground.wrong.id = await shopOf(page, g, ground.wrong.name, `YRA${OWNER.n}${SUFFIX}`, "MARKETPLACE_TIKTOK", [own]);
    await postToShop(page, ground.wrong.id, {
      key: `manual-yr-${SUFFIX}-pay-${OWNER.key}`,
      type: "SETTLEMENT_TYPE_FUND",
      change: BEFORE_PAYOUT,
    });
    await page.close();
  });

  // The shop's rows as the server lists them to the owner (ShopSettlementEntryList, every day), and its Received total.
  async function serverRows(
    page: Page,
    shopId: string,
  ): Promise<{ rows: { id: string; change: number; reversesId: string; reversedById: string }[]; received: number }> {
    const res = await api(page, "settlement.v1.SettlementService/ShopSettlementEntryList", {
      teamId: ground.g!.team,
      filter: { shopId },
      page: { page: 1, limit: 50 },
    });
    const byId = (res.items?.[0]?.entry?.mapData ?? {}) as Record<string, any>;
    const rows = ((res.ids ?? []) as string[])
      .map((id) => byId[String(id)])
      .filter((row) => row !== undefined)
      .map((row) => ({
        id: String(row.entry.id),
        change: Number(row.entry.change ?? 0),
        reversesId: String(row.entry.reversesId ?? "0"),
        reversedById: String(row.reversedById ?? "0"),
      }));
    return { rows, received: Number(res.totalReceived ?? 0) };
  }

  // Penyelesaian › Entri Toko, narrowed to a shop (or the whole team), once its list has answered.
  async function openShopEntries(page: Page, shopId = ""): Promise<void> {
    await page.goto(`/settlement/shop-entries${shopId ? `?shop=${shopId}` : ""}`);
    await expect(page.getByTestId("shop-entries-page")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("shop-entries-count")).toHaveText(/^\d+$/, { timeout: 10_000 });
    await settled(page);
  }

  const listRows = (page: Page): Locator => page.locator('[data-testid="shop-entries-table"] tbody tr[data-testid^="shop-entry-"]');
  const rowOf = (page: Page, id: string) => page.getByTestId(`shop-entry-${id}`);
  const shopCell = (page: Page, id: string) => rowOf(page, id).locator("td").nth(1);

  // Analytic › Settlement by shop, narrowed to one shop: every cell of its row, as drawn.
  async function metricOf(page: Page, shop: string): Promise<Record<string, string>> {
    await page.goto(`/analytic?g=shop&m=metrics/settlement&r=7d&shop=${shop}`);
    await settled(page);
    await expect(page.getByTestId(`analytic-cell-${shop}-received`)).toBeVisible({ timeout: 3_000 });
    const cells = page.locator(`[data-testid^="analytic-cell-${shop}-"]`);
    const out: Record<string, string> = {};
    for (const cell of await cells.all()) {
      out[(await cell.getAttribute("data-testid"))!.replace(`analytic-cell-${shop}-`, "")] = (await cell.innerText()).trim();
    }
    return out;
  }

  // WHEN, up to the confirm — the row's Reverse, and the confirm read: the opposite amount, the kind, the shop.
  async function openReverse(page: Page, entryId: string, o: { amount: string; shop: string }): Promise<Locator> {
    await page.getByTestId(`shop-entry-reverse-${entryId}`).click();
    const confirm = page.getByRole("alertdialog", { name: "Reverse This Entry" });
    await expect(confirm).toBeVisible({ timeout: 3_000 });
    await expect(confirm).toContainText(o.amount);
    await expect(confirm).toContainText("Ads fee");
    await expect(confirm).toContainText(o.shop);
    return confirm;
  }

  const posted = (page: Page) =>
    page.waitForResponse((res) => res.url().endsWith("/warehouse.settlement.v1.SettlementWriteService/SettlementPost"));

  test("selling:owner reverse shop entry (payout Rp 60.000 on Shop 2 · ads fee Rp 25.000 imported on Shop 2 , the wrong shop)", async ({ page }) => {
    const g = ground.g!;
    const wrong = ground.wrong;
    await login(page, g.usernames[OWNER.key], PASSWORD);

    // BEFORE — Shop 2 as it stands with its own money alone: its metric (the payout's fold landed) and its list's
    // Received card.
    let metricBefore: Record<string, string> = {};
    await expect(async () => {
      metricBefore = await metricOf(page, wrong.id);
      expect(metricBefore.received).toBe(rp(BEFORE_PAYOUT));
    }).toPass({ timeout: 45_000 });
    await openShopEntries(page, wrong.id);
    await expect(page.getByTestId("shop-entries-count")).toHaveText("1");
    const receivedBefore = (await page.getByTestId("shop-entries-received").innerText()).trim();
    expect(receivedBefore).toBe(`+${rp(BEFORE_PAYOUT)}`);
    const payout = (await serverRows(page, wrong.id)).rows[0]!.id;

    // GIVEN — the owner imports the day's TikTok statement into Shop 2: an ads fee with no order, which posts to the
    // shop (an-entry-names-an-order-or-a-shop).
    const dialog = await importThroughDialog(
      page,
      wrong.id,
      tiktokStatement([{ id: ADJUSTMENT_ID, kind: "GMV Payment for TikTok Ads", amount: -FEE }]),
      "tiktok_statement.xlsx",
    );
    await expect(dialog.getByTestId("import-summary")).toBeVisible({ timeout: 45_000 });
    await expect(dialog.getByTestId("tally-posted-value")).toHaveText("1");
    await dialog.getByTestId("import-close").click();

    // … and the metric counts it.
    await expect(async () => {
      const m = await metricOf(page, wrong.id);
      expect(m.received).toBe(rp(BEFORE_PAYOUT - FEE));
    }).toPass({ timeout: 45_000 });

    await openShopEntries(page, wrong.id);
    const fee = listRows(page).filter({ has: page.locator('[data-testid^="shop-entry-kind-"]', { hasText: /^Ads fee$/ }) });
    await expect(fee).toHaveCount(1);
    const feeId = (await fee.getAttribute("data-testid"))!.replace("shop-entry-", "");
    await expect(page.getByTestId(`shop-entry-amount-${feeId}`)).toHaveText(`−${rp(FEE)}`);
    await expect(fee.getByTestId("source-badge-importer")).toBeVisible();
    await expect(page.getByTestId("shop-entries-received")).toHaveText(`+${rp(BEFORE_PAYOUT - FEE)}`);

    // WHEN — Reverse on the fee, the confirm read, Post Reversal.
    const confirm = await openReverse(page, feeId, { amount: `+${rp(FEE)}`, shop: wrong.name });
    const answered = posted(page);
    await confirm.getByTestId("confirm-action").click();
    const answer = await answered;
    expect(answer.ok()).toBeTruthy();
    const entry = (await answer.json()).entry;
    const id = String(entry.id);
    await expect(confirm).toBeHidden({ timeout: 3_000 });
    await expect(rowOf(page, id)).toBeVisible({ timeout: 10_000 });

    await test.step("then: reversing row added on the same shop", async () => {
      expect.soft(String(entry.reversesId ?? "")).toBe(feeId);
      expect.soft(String(entry.shopId ?? "")).toBe(wrong.id);
      expect.soft(entry.orderId ?? "0").toBe("0");
      // On the shop's own list (the server narrowed to it): the same kind, the opposite amount, by hand, pointing back.
      await expect.soft(page.getByTestId(`shop-entry-kind-${id}`)).toHaveText("Ads fee");
      await expect.soft(page.getByTestId(`shop-entry-amount-${id}`)).toHaveText(`+${rp(FEE)}`);
      await expect.soft(rowOf(page, id).getByTestId("source-badge-manual")).toBeVisible();
      await expect.soft(page.getByTestId(`shop-entry-reversal-${id}`)).toHaveText(`Reverses #${feeId}`);
      await expect.soft(shopCell(page, id)).toContainText(wrong.name);
      await expect.soft(page.getByTestId("shop-entries-count")).toHaveText("3");
      const server = await serverRows(page, wrong.id);
      expect.soft(server.rows.map((x) => x.id).sort()).toEqual([payout, feeId, id].sort());
      // On the team's whole list it is drawn on the wrong shop too — never moved to the shop the fee belonged to.
      await openShopEntries(page);
      await expect.soft(shopCell(page, id)).toContainText(wrong.name);
      await expect.soft(shopCell(page, id)).not.toContainText(ground.right.name);
      expect.soft((await serverRows(page, ground.right.id)).rows).toHaveLength(0);
      await openShopEntries(page, wrong.id);
    });

    await test.step("then: original shown as reversed", async () => {
      const original = rowOf(page, feeId);
      await expect.soft(original).toBeVisible();
      await expect.soft(page.getByTestId(`shop-entry-amount-${feeId}`)).toHaveText(`−${rp(FEE)}`);
      await expect.soft(original.getByTestId("source-badge-importer")).toBeVisible();
      await expect.soft(original).toHaveCSS("opacity", "0.5");
      await expect.soft(page.getByTestId(`shop-entry-reversed-${feeId}`)).toHaveText("Reversed");
      await expect.soft(page.getByTestId(`shop-entry-reverse-${feeId}`)).toHaveCount(0);
      await expect.soft(page.getByTestId(`shop-entry-reverse-${id}`)).toHaveCount(0);
      // The control: the payout, never reversed, is drawn at full strength and still offers Reverse.
      await expect.soft(rowOf(page, payout)).toHaveCSS("opacity", "1");
      await expect.soft(page.getByTestId(`shop-entry-reverse-${payout}`)).toBeVisible();
    });

    await test.step("then: received back to before", async () => {
      await expect.soft(page.getByTestId("shop-entries-received")).toHaveText(receivedBefore);
      expect.soft((await serverRows(page, wrong.id)).received).toBe(BEFORE_PAYOUT);
    });

    await test.step("then: settlement analytic metric back to before", async () => {
      await expect
        .soft(async () => {
          const m = await metricOf(page, wrong.id);
          expect(m).toEqual(metricBefore);
        })
        .toPass({ timeout: 45_000 });
    });
  });
});
