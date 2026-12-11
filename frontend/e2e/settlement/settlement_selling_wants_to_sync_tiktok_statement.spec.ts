import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { PASSWORD, ROLES, entriesOfType, importThroughDialog, importsOf, ledgerOf, orderOf, rp, sellingGround, settled, shopEntries, shopOf } from "../shared/settlement_import_helpers";
import type { Ground } from "../shared/settlement_import_helpers";
import { tiktokStatement, today, yesterday } from "../shared/settlement_statements";

// ── selling:cs wants to sync TikTok statement rows into settlement — backlog #311 (phase 1, the backend) and #363, of
// docs/business/settlement/settlement_importer_decision.md#the-extension-syncs-tiktok-statement-transactions
// ("exactly as Shopee's wallet transactions are synced": #the-extension-syncs-shopee-wallet-transactions).
//
// No acceptance row names the sync yet, so this is a regression spec of the decision (no `then:` steps — nothing here
// is marked). The extension itself has no e2e harness: the spec calls TiktokStatementSync / TiktokStatementSyncState
// with the CS's own bearer, exactly as the extension's Penyelesaian panel does (tiktokSync.ts: an order row titled
// "Pesanan" with its affiliate commission, settled = status 2, settledAt in unix seconds), and reads what the WEB APP
// shows of it. One role (selling:cs — the decision's "the same roles" as Shopee's, CS and up; decision
// e2e-tests-one-role: who may call it is the Go tests').
//
// The ground (tag TQ): a selling team of its own, Shop A and Shop B (both TikTok, both granted to the CS — its first
// grant makes the CS each shop's primary CS), order A on Shop A (ref TQ…A1) and order B on Shop B (ref TQ…B1). Every
// statement id carries the run's SUFFIX — the key `tiktok:statement:<id>` is settlement's GLOBAL unique id — and so does
// every ref. Days are Jakarta days (today / yesterday, settlement_statements.ts); a row synced "today" is settled in
// the day's first minutes, so it is never in the future.
//
// Shop A — sync first, then a file:
//   sync 1   R1 an order on order A, 97.000, commission −3.000 → POSTED to order A: a Payout of 100.000 (the amount −
//               the commission) and an Affiliate fee of −3.000, both badged Extension
//               (tiktok-affiliate-commission-posts-as-affiliate-fee)
//            R2 an order whose ref no order carries, commission 0 → POSTED to the shop
//            R3 trade type 9, GMV payment for ads, no title sent   → POSTED to the shop as Ads fee, its Reference the
//               file import's words "GMV Payment for TikTok Ads — <reference id>"
//            R4 a trade type the file's table has no word for (77) → NOT_MAPPED (held)
//            R5 an order on order B's ref (Shop B's order)         → REFUSED_OTHER_SHOP (held, per row)
//   sync 2   R1 again                                             → ALREADY_THERE — order A keeps ONE Payout + ONE fee
//   refused whole (invalid_argument, naming the row, nothing recorded): a row not settled (status 1, Untuk Dibayar),
//            an order row sent without its affiliate commission; the state read refuses the not-settled row too
//   the state read: R1 R2 R3 SYNCED · R4 NOT_MAPPED · R5 SYNCABLE (refused lines never landed, and whose order a row
//            belongs to is the sync's to say) · R8, a fresh order row (sent only inside the refused calls), SYNCABLE ·
//            no file line ("")
//   the web app: the import list labels both syncs "Extension sync"; a sync's page has the badge, no Download, and every
//            line with its result (an order with a commission is two lines); Shop A's entries hold R2 and R3, badged
//            Extension, linked to the sync's page
//   a file   an Order row for order A dated TODAY  → SKIPPED, synced_by_extension (fund and commission) — order A keeps
//            ONE Payout; an Order row for a new ref dated YESTERDAY (before the shop's first synced day) → posted
//
// Shop B — a file first, then a sync, BY DAY:
//   a file   an Order row for order B dated YESTERDAY → posted to order B — the shop's file line is yesterday
//   sync 3   R6 an order on order B settled YESTERDAY at 15:00 WIB → BEFORE_FILE_LINE (by day, not by second — its
//               commission follows it); R7 an order with no order, settled TODAY → POSTED to the shop; the state read
//               agrees before (R6 BEFORE_FILE_LINE, R7 SYNCABLE) and after (R7 SYNCED)
//
// ⚠ Not reached here: #363's HALF-synced row (its fund posted, its commission refused by settlement) reads SYNCABLE —
// real settlement cannot be made to refuse only the commission from an e2e, so the Go test
// TestTiktokStatementSyncState_AHalfSyncedRowIsNotSynced pins it; this spec pins the whole-row SYNCED path (R1: its
// fund AND its commission landed) on the real database.
test.describe("selling:cs wants to sync TikTok statement rows — the extension's sync", () => {
  test.describe.configure({ timeout: 300_000 });

  const CS = ROLES[2];
  const SYNC = "settlement_importer.v1.SettlementImporterService/TiktokStatementSync";
  const STATE = "settlement_importer.v1.SettlementImporterService/TiktokStatementSyncState";

  const SETTLED = 2; // TikTok's settlement_status of a settled (Selesai) row
  const NOT_SETTLED = 1; // Untuk Dibayar — TikTok's estimate
  const ORDER = 1; // trade_type of an order (Pesanan)
  const GMV_ADS = 9; // trade_type of a GMV payment for ads
  const UNKNOWN_TYPE = 77; // a trade_type the file's table has no word for

  const SETTLEMENT_A = 97_000; // TikTok's settlement for order A — the commission already taken
  const COMMISSION_A = 3_000;
  const PAYOUT_A = SETTLEMENT_A + COMMISSION_A; // the fund: the amount − the (negative) commission
  const TO_SHOP = 60_000;
  const ADS = 12_000;
  const UNMAPPED = 5_000;
  const OTHER = 70_000;
  const FRESH = 30_000;
  const OLDER = 40_000;
  const PAYOUT_B = 90_000;
  const COMMISSION_B = 2_000;
  const LATER = 25_000;

  // The panel's title for an order row (tiktokSyncTitleOf: the page's badge).
  const PESANAN = "Pesanan";
  // The TikTok file's Type word trade type 9 maps to (tiktokStatementFileTypes) — the stored text when no title is sent.
  const GMV_WORD = "GMV Payment for TikTok Ads";

  // The page's words (en.json settlementImports.*, orderSettlement.*, settlementShopEntries.*).
  const EXTENSION_SYNC = "Extension sync";
  const EXTENSION_BADGE = "Extension"; // orderSettlement.source.extension (#283)
  const PAYOUT = "Payout";
  const AFFILIATE_FEE = "Affiliate fee";
  const ADS_FEE = "Ads fee";
  const POSTED_TO_ORDER = "Posted to its order";
  const POSTED_TO_SHOP = "Posted to the shop — the row names no order";
  const NO_ORDER = "No order with this ref";
  const UNMAPPED_TYPE = "A type nobody has mapped yet";
  const OTHER_SHOP = "Its order is another shop's — refused, nothing posted";
  const BEFORE_FILE_LINE = "At or before the shop's file import — only a file brings it in";
  const SYNCED_BY_EXTENSION = "From the shop's first synced transaction on — the extension brings it";
  const noOrderRef = (r: string) => `Ref ${r} · no order found`; // settlementShopEntries.reason.no_order

  const ref = (s: string) => `TQ${SUFFIX}${s}`;
  /** TikTok's statement id — digits only (the request's pattern), 19 of them as Seller Center's, SUFFIX inside. */
  const sid = (n: number) => `76${SUFFIX}${String(n).padStart(11, "0")}`;
  /** A moment on the Jakarta clock, unix seconds. */
  const at = (day: string, time: string) => Math.floor(Date.parse(`${day}T${time}+07:00`) / 1000);

  type Row = {
    statementDetailId: string;
    tradeType: number;
    otherFeeType: number;
    settlementStatus: number;
    amount: number;
    settledAt: number;
    orderId: string;
    referenceId: string;
    affiliateCommission?: number;
    title: string;
  };
  type SyncAnswer = {
    results?: { statementDetailId: string; outcome: string; orderId?: string; message?: string }[];
    uploadedFileId?: string;
    fileLineDay?: string;
  };
  type StateAnswer = { items?: { statementDetailId: string; state: string }[]; fileLineDay?: string };

  const ground = {
    g: undefined as Ground | undefined,
    shopA: { id: "", name: "" },
    shopB: { id: "", name: "" },
    orderA: "",
    orderB: "",
  };

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);
    const g = await sellingGround(page, "TQ", 2);
    ground.g = g;
    ground.shopA.name = `E2E TikTok Sync A ${SUFFIX}`;
    ground.shopA.id = await shopOf(page, g, ground.shopA.name, `TQA${SUFFIX}`, "MARKETPLACE_TIKTOK", [g.users[CS.key]]);
    ground.shopB.name = `E2E TikTok Sync B ${SUFFIX}`;
    ground.shopB.id = await shopOf(page, g, ground.shopB.name, `TQB${SUFFIX}`, "MARKETPLACE_TIKTOK", [g.users[CS.key]]);
    ground.orderA = await orderOf(page, g, ground.shopA.id, ref("A1"));
    ground.orderB = await orderOf(page, g, ground.shopB.id, ref("B1"));
    await page.close();
  });

  /** An ORDER row as the panel sends it — its commission as the detail read it; `commission` absent = not sent. */
  const orderRow = (n: number, o: { ref: string; amount: number; settledAt: number; commission?: number; status?: number }): Row => ({
    statementDetailId: sid(n),
    tradeType: ORDER,
    otherFeeType: 0,
    settlementStatus: o.status ?? SETTLED,
    amount: o.amount,
    settledAt: o.settledAt,
    orderId: o.ref,
    referenceId: o.ref,
    ...(o.commission === undefined ? {} : { affiliateCommission: -o.commission }),
    title: PESANAN,
  });

  /** The row as the state read asks about it (no money). */
  const stateRow = (r: Row) => ({
    statementDetailId: r.statementDetailId,
    tradeType: r.tradeType,
    otherFeeType: r.otherFeeType,
    settlementStatus: r.settlementStatus,
    settledAt: r.settledAt,
  });

  async function sync(page: Page, shopId: string, transactions: Row[]): Promise<SyncAnswer> {
    return (await api(page, SYNC, { teamId: ground.g!.team, shopId, transactions })) as SyncAnswer;
  }

  async function stateOf(page: Page, shopId: string, rows: Row[]): Promise<StateAnswer> {
    return (await api(page, STATE, { teamId: ground.g!.team, shopId, rows: rows.map(stateRow) })) as StateAnswer;
  }

  /** A call the server must refuse — its error as `api` throws it ("<method>: <status> <body>"). */
  async function refusalOf(page: Page, method: string, body: unknown): Promise<string> {
    return api(page, method, body).then(
      () => "answered — not refused",
      (e: unknown) => String(e instanceof Error ? e.message : e),
    );
  }

  const outcomes = (a: SyncAnswer) => (a.results ?? []).map((r) => [r.statementDetailId, r.outcome.replace("TIKTOK_STATEMENT_SYNC_OUTCOME_", "")]);
  const states = (a: StateAnswer) => (a.items ?? []).map((r) => [r.statementDetailId, r.state.replace("TIKTOK_STATEMENT_SYNC_STATE_", "")]);

  /** A TikTok statement imported into the shop through Import File — the dialog has said what it did. */
  async function imported(page: Page, shopId: string, file: Buffer) {
    const dialog = await importThroughDialog(page, shopId, file);
    await expect(dialog.getByTestId("import-summary")).toBeVisible({ timeout: 45_000 });
    await dialog.getByTestId("import-close").click();
  }

  /** The tally's four numbers, as the import's page draws them. */
  async function tallyOf(page: Page) {
    const value = async (id: string) => Number((await page.getByTestId(`tally-${id}-value`).innerText()).trim());
    return { posted: await value("posted"), existing: await value("existing"), held: await value("held"), skipped: await value("skipped") };
  }

  type Line = { id: string; text: string; result: string; order: string | null };

  /** One view of the import's page (a few rows — one page): its rows with their result and the order each links. */
  async function viewOf(page: Page, view: string): Promise<Line[]> {
    const tab = page.getByTestId(`lines-tab-${view}`);
    if ((await tab.getAttribute("aria-selected")) !== "true") {
      const answered = page.waitForResponse((res) => res.url().includes("/UploadedFileLineList"), { timeout: 15_000 }).catch(() => null);
      await tab.click();
      await answered;
    }
    await expect(tab).toHaveAttribute("aria-selected", "true");
    const count = Number(/\((\d+)\)/.exec(await tab.innerText())?.[1] ?? NaN);
    const rows = page.locator('[data-testid^="line-row-"]');
    if (count > 0) await expect(rows).toHaveCount(count);
    else await expect(page.getByTestId("lines-empty")).toBeVisible();
    await settled(page);
    return rows.evaluateAll((els) =>
      els.map((el) => ({
        id: el.getAttribute("data-testid")!.replace("line-row-", ""),
        text: (el as HTMLElement).innerText,
        result: el.querySelector('[data-testid^="line-reason-"]')?.textContent?.trim() ?? "",
        order: el.querySelector('[data-testid^="line-order-"]')?.getAttribute("href") ?? null,
      })),
    );
  }

  const withRef = (lines: Line[], r: string) => lines.filter((l) => new RegExp(`${r}(?!\\d)`).test(l.text));

  /** The import's own page, opened from the shop's import list by its row. */
  async function openImport(page: Page, shop: { id: string; name: string }, fileId: string) {
    const rows = await importsOf(page, shop.id);
    await expect(rows.first()).toBeVisible();
    await page.getByTestId(`import-row-${fileId}`).click();
    await expect(page).toHaveURL(new RegExp(`/settlement/imports/${fileId}$`));
    await expect(page.getByTestId("import-detail-shop")).toContainText(shop.name, { timeout: 10_000 });
    await settled(page);
  }

  /** Order's ledger, read until `check` holds (an entry lands a beat after the post answers). */
  async function onLedger(page: Page, orderId: string, check: (panel: Locator) => Promise<void>) {
    await expect
      .soft(async () => {
        await check(await ledgerOf(page, orderId));
      })
      .toPass({ timeout: 30_000 });
  }

  /** Shop entries' row whose Reference reads `reference` — its id once there is exactly one. */
  async function shopEntryId(page: Page, reference: string): Promise<string> {
    const cell = page.locator('[data-testid^="shop-entry-ref-"]').filter({ hasText: reference });
    await expect(cell).toHaveCount(1, { timeout: 2_000 });
    await expect(cell).toHaveText(reference, { timeout: 2_000 });
    return (await cell.getAttribute("data-testid"))!.replace("shop-entry-ref-", "");
  }

  test(`${CS.given} syncs a shop before any file — then a file of the same days is skipped`, async ({ page }) => {
    const g = ground.g!;
    const shop = ground.shopA;
    const day = today();
    await login(page, g.usernames[CS.key], PASSWORD);

    const R1 = orderRow(1, { ref: ref("A1"), amount: SETTLEMENT_A, commission: COMMISSION_A, settledAt: at(day, "00:00:10") });
    const R2 = orderRow(2, { ref: ref("A9"), amount: TO_SHOP, commission: 0, settledAt: at(day, "00:00:20") });
    // No title — as a row whose type the page names no badge for: the importer names it in the file's own words.
    const R3: Row = {
      statementDetailId: sid(3),
      tradeType: GMV_ADS,
      otherFeeType: 0,
      settlementStatus: SETTLED,
      amount: -ADS,
      settledAt: at(day, "00:00:30"),
      orderId: "",
      referenceId: sid(3),
      title: "",
    };
    const R4: Row = {
      statementDetailId: sid(4),
      tradeType: UNKNOWN_TYPE,
      otherFeeType: 0,
      settlementStatus: SETTLED,
      amount: UNMAPPED,
      settledAt: at(day, "00:00:40"),
      orderId: ref("A8"),
      referenceId: ref("A8"),
      title: `Jenis baru ${SUFFIX}`,
    };
    const R5 = orderRow(5, { ref: ref("B1"), amount: OTHER, commission: 0, settledAt: at(day, "00:00:50") });
    // A fresh order row — sent only inside the calls refused whole, so it must still read SYNCABLE.
    const R8 = orderRow(8, { ref: ref("A7"), amount: FRESH, commission: 0, settledAt: at(day, "00:01:00") });
    // On order A: had either refused call posted anything, order A would carry a second Payout.
    const R9 = orderRow(9, { ref: ref("A1"), amount: FRESH, commission: 0, settledAt: at(day, "00:01:10"), status: NOT_SETTLED });
    const R10 = orderRow(10, { ref: ref("A1"), amount: FRESH, settledAt: at(day, "00:01:20") });

    let syncFile = "";
    let againFile = "";
    await test.step("each picked row ends as the decision says, under TikTok's own id", async () => {
      const first = await sync(page, shop.id, [R1, R2, R3, R4, R5]);
      expect.soft(outcomes(first)).toEqual([
        [R1.statementDetailId, "POSTED"],
        [R2.statementDetailId, "POSTED"],
        [R3.statementDetailId, "POSTED"],
        [R4.statementDetailId, "NOT_MAPPED"],
        [R5.statementDetailId, "REFUSED_OTHER_SHOP"],
      ]);
      expect.soft(first.results?.[0]?.orderId, "R1 posted to order A").toBe(ground.orderA);
      expect.soft(first.results?.[1]?.orderId ?? "0", "R2 posted to the shop — no order").toBe("0");
      expect.soft(first.results?.[2]?.orderId ?? "0", "R3 posted to the shop — it names no order").toBe("0");
      expect.soft(first.results?.[4]?.orderId ?? "0", "R5 refused — nothing posted").toBe("0");
      expect.soft(first.results?.[4]?.message ?? "", "the refusal names the order's shop").toContain(ground.shopB.name);
      expect.soft(first.fileLineDay ?? "", "Shop A has no file line yet").toBe("");
      syncFile = first.uploadedFileId ?? "";
      expect(syncFile, "the sync is kept as an upload").toMatch(/^\d+$/);

      // The same row again: its key is already in the ledger.
      const again = await sync(page, shop.id, [R1]);
      expect.soft(outcomes(again)).toEqual([[R1.statementDetailId, "ALREADY_THERE"]]);
      againFile = again.uploadedFileId ?? "";
      expect(againFile).toMatch(/^\d+$/);
      expect.soft(againFile, "each sync call is its own record").not.toBe(syncFile);
    });

    await test.step("a row not settled, or an order row without its commission, refuses the whole call", async () => {
      const team = g.team;
      const notSettled = await refusalOf(page, SYNC, { teamId: team, shopId: shop.id, transactions: [R8, R9] });
      expect.soft(notSettled, "an Untuk Dibayar row").toContain("400");
      expect.soft(notSettled).toContain('"invalid_argument"');
      expect.soft(notSettled, "the refusal names the row").toContain(R9.statementDetailId);

      const noCommission = await refusalOf(page, SYNC, { teamId: team, shopId: shop.id, transactions: [R8, R10] });
      expect.soft(noCommission, "an order row sent without its commission").toContain("400");
      expect.soft(noCommission).toContain('"invalid_argument"');
      expect.soft(noCommission, "the refusal names the row").toContain(R10.statementDetailId);

      const stateNotSettled = await refusalOf(page, STATE, { teamId: team, shopId: shop.id, rows: [stateRow(R8), stateRow(R9)] });
      expect.soft(stateNotSettled, "the state read refuses it too").toContain("400");
      expect.soft(stateNotSettled).toContain('"invalid_argument"');
      expect.soft(stateNotSettled).toContain(R9.statementDetailId);
    });

    await test.step("the panel's read: whole rows synced, the held ones, and a row still to sync", async () => {
      const state = await stateOf(page, shop.id, [R1, R2, R3, R4, R5, R8]);
      expect.soft(states(state)).toEqual([
        [R1.statementDetailId, "SYNCED"], // #363: its fund AND its commission landed
        [R2.statementDetailId, "SYNCED"], // no commission line
        [R3.statementDetailId, "SYNCED"],
        [R4.statementDetailId, "NOT_MAPPED"],
        [R5.statementDetailId, "SYNCABLE"], // refused, never landed — the order's shop is the sync's to check
        [R8.statementDetailId, "SYNCABLE"], // the refused calls recorded nothing
      ]);
      expect.soft(state.fileLineDay ?? "", "no file line").toBe("");
    });

    await test.step("the import list labels each sync Extension sync, and its page shows every line with no Download", async () => {
      const rows = await importsOf(page, shop.id);
      await expect.soft(rows, "two syncs — the calls refused whole recorded nothing").toHaveCount(2);
      for (const id of [syncFile, againFile]) {
        await expect.soft(page.getByTestId(`import-kind-${id}`), `upload ${id} is labelled`).toHaveText(EXTENSION_SYNC);
      }

      await openImport(page, shop, syncFile);
      await expect.soft(page.getByTestId("import-detail-kind")).toHaveText(EXTENSION_SYNC);
      await expect.soft(page.getByTestId("download-original"), "no file stands behind a sync").toHaveCount(0);
      // Lines, not rows: R1 is its fund and its commission.
      expect.soft(await tallyOf(page)).toEqual({ posted: 4, existing: 0, held: 2, skipped: 0 });
      await expect.soft(page.getByTestId("tally-posted")).toContainText("1 to the shop");

      const posted = await viewOf(page, "posted");
      for (const line of posted) expect.soft(line.text, "a synced line is on sheet Transaksi").toContain("Transaksi");
      const onOrder = withRef(posted, ref("A1"));
      expect.soft(onOrder, "R1's fund and its commission").toHaveLength(2);
      for (const line of onOrder) {
        expect.soft(line.result).toBe(POSTED_TO_ORDER);
        expect.soft(line.order).toBe(`/outbound/orders/${ground.orderA}`);
      }
      const fund = onOrder.filter((l) => l.text.includes(PAYOUT));
      expect.soft(fund).toHaveLength(1);
      expect.soft(fund[0]?.text).toContain(PAYOUT_A.toLocaleString("id-ID"));
      const fee = onOrder.filter((l) => l.text.includes(AFFILIATE_FEE));
      expect.soft(fee).toHaveLength(1);
      expect.soft(fee[0]?.text).toContain(COMMISSION_A.toLocaleString("id-ID"));
      const toShop = withRef(posted, ref("A9"));
      expect.soft(toShop).toHaveLength(1);
      expect.soft(toShop[0]?.result).toBe(NO_ORDER);
      expect.soft(toShop[0]?.order).toBeNull();
      const ads = posted.filter((l) => l.text.includes(GMV_WORD));
      expect.soft(ads, "R3, the GMV payment for ads").toHaveLength(1);
      expect.soft(ads[0]?.result).toBe(POSTED_TO_SHOP);
      expect.soft(ads[0]?.text).toContain(ADS_FEE);
      expect.soft(ads[0]?.text).toContain(ADS.toLocaleString("id-ID"));

      const held = await viewOf(page, "held");
      expect.soft(held).toHaveLength(2);
      expect.soft(withRef(held, ref("A8"))[0]?.result, "the unknown type is held").toBe(UNMAPPED_TYPE);
      expect.soft(withRef(held, ref("B1"))[0]?.result, "Shop B's order is refused").toBe(OTHER_SHOP);

      expect.soft(await viewOf(page, "skipped")).toHaveLength(0);

      await openImport(page, shop, againFile);
      await expect.soft(page.getByTestId("import-detail-kind")).toHaveText(EXTENSION_SYNC);
      expect.soft(await tallyOf(page), "R1's two lines, already there").toEqual({ posted: 0, existing: 2, held: 0, skipped: 0 });
    });

    await test.step("the synced money lands in settlement, badged Extension", async () => {
      await onLedger(page, ground.orderA, async (panel) => {
        const payout = entriesOfType(panel, PAYOUT);
        await expect(payout).toHaveCount(1, { timeout: 2_000 });
        await expect(payout.getByTestId("source-badge-extension")).toHaveText(EXTENSION_BADGE, { timeout: 2_000 });
        await expect(payout.getByTestId("source-badge-importer")).toHaveCount(0);
        await expect(payout).toContainText(rp(PAYOUT_A).replace("Rp ", ""));
        const fee = entriesOfType(panel, AFFILIATE_FEE);
        await expect(fee).toHaveCount(1, { timeout: 2_000 });
        await expect(fee.getByTestId("source-badge-extension")).toHaveText(EXTENSION_BADGE, { timeout: 2_000 });
        await expect(fee).toContainText(COMMISSION_A.toLocaleString("id-ID"));
      });

      // Shop A's entries: R2 and R3, badged Extension, each statement line linking the sync's page.
      await expect
        .soft(async () => {
          const { count } = await shopEntries(page, shop.id);
          await expect(count).toHaveText("2", { timeout: 2_000 });

          const r2 = await shopEntryId(page, noOrderRef(ref("A9")));
          await expect(page.getByTestId(`shop-entry-kind-${r2}`)).toHaveText(PAYOUT, { timeout: 2_000 });
          await expect(page.getByTestId(`shop-entry-amount-${r2}`)).toContainText(TO_SHOP.toLocaleString("id-ID"));
          await expect(page.getByTestId(`shop-entry-${r2}`).getByTestId("source-badge-extension")).toHaveText(EXTENSION_BADGE);
          await expect(page.getByTestId(`shop-entry-import-${r2}`)).toHaveAttribute("href", `/settlement/imports/${syncFile}`);

          const r3 = await shopEntryId(page, `${GMV_WORD} — ${R3.referenceId}`);
          await expect(page.getByTestId(`shop-entry-kind-${r3}`)).toHaveText(ADS_FEE, { timeout: 2_000 });
          await expect(page.getByTestId(`shop-entry-amount-${r3}`)).toContainText(ADS.toLocaleString("id-ID"));
          await expect(page.getByTestId(`shop-entry-${r3}`).getByTestId("source-badge-extension")).toHaveText(EXTENSION_BADGE);
          await expect(page.getByTestId(`shop-entry-import-${r3}`)).toHaveAttribute("href", `/settlement/imports/${syncFile}`);
        })
        .toPass({ timeout: 30_000 });
    });

    await test.step("a later file's Order rows from the first synced day on are skipped — no payout twice", async () => {
      await imported(
        page,
        shop.id,
        tiktokStatement([
          { id: ref("A1"), kind: "Order", related: ref("A1"), amount: SETTLEMENT_A, affiliate: -COMMISSION_A, day },
          { id: ref("A6"), kind: "Order", related: ref("A6"), amount: OLDER, affiliate: 0, day: yesterday() },
        ]),
      );
      const rows = await importsOf(page, shop.id);
      await expect.soft(rows).toHaveCount(3);
      const fileId = (await rows.first().getAttribute("data-testid"))!.replace("import-row-", "");
      expect.soft([syncFile, againFile]).not.toContain(fileId);
      await expect.soft(page.getByTestId(`import-kind-${fileId}`), "a file upload draws no kind badge").toHaveCount(0);

      await openImport(page, shop, fileId);
      await expect.soft(page.getByTestId("import-detail-kind")).toHaveCount(0);
      expect.soft(await tallyOf(page), "order A's fund and commission skipped, yesterday's row posted").toEqual({
        posted: 1,
        existing: 0,
        held: 0,
        skipped: 2,
      });
      const skipped = withRef(await viewOf(page, "skipped"), ref("A1"));
      expect.soft(skipped).toHaveLength(2);
      for (const line of skipped) expect.soft(line.result).toBe(SYNCED_BY_EXTENSION);
      const posted = withRef(await viewOf(page, "posted"), ref("A6"));
      expect.soft(posted, "yesterday — before the shop's first synced day").toHaveLength(1);
      expect.soft(posted[0]?.result).toBe(NO_ORDER);

      await onLedger(page, ground.orderA, async (panel) => {
        await expect(entriesOfType(panel, PAYOUT)).toHaveCount(1, { timeout: 2_000 });
        await expect(entriesOfType(panel, AFFILIATE_FEE)).toHaveCount(1, { timeout: 2_000 });
      });

      await expect
        .soft(async () => {
          const { count } = await shopEntries(page, shop.id);
          await expect(count).toHaveText("3", { timeout: 2_000 });
          const older = await shopEntryId(page, noOrderRef(ref("A6")));
          await expect(page.getByTestId(`shop-entry-amount-${older}`)).toContainText(OLDER.toLocaleString("id-ID"));
          await expect(page.getByTestId(`shop-entry-${older}`).getByTestId("source-badge-importer")).toBeVisible({ timeout: 2_000 });
        })
        .toPass({ timeout: 30_000 });
    });
  });

  test(`${CS.given} syncs a shop that imported a file — nothing on or before the file's day syncs`, async ({ page }) => {
    const g = ground.g!;
    const shop = ground.shopB;
    const day = today();
    const before = yesterday();
    await login(page, g.usernames[CS.key], PASSWORD);

    // The file first: order B's row, dated yesterday — posted, and the shop's file line.
    await imported(page, shop.id, tiktokStatement([{ id: ref("B1"), kind: "Order", related: ref("B1"), amount: PAYOUT_B, affiliate: 0, day: before }]));

    // Settled yesterday at 15:00 — after the file row's midnight, the same Jakarta day.
    const R6 = orderRow(6, { ref: ref("B1"), amount: PAYOUT_B, commission: COMMISSION_B, settledAt: at(before, "15:00:00") });
    const R7 = orderRow(7, { ref: ref("B9"), amount: LATER, commission: 0, settledAt: at(day, "00:02:00") });

    let syncFile = "";
    await test.step("the panel's read and the sync both hold the date line — by day, not by second", async () => {
      await expect
        .soft(async () => {
          const state = await stateOf(page, shop.id, [R6, R7]);
          expect(states(state)).toEqual([
            [R6.statementDetailId, "BEFORE_FILE_LINE"],
            [R7.statementDetailId, "SYNCABLE"],
          ]);
          expect(state.fileLineDay).toBe(before);
        })
        .toPass({ timeout: 15_000 });

      const answer = await sync(page, shop.id, [R6, R7]);
      expect.soft(outcomes(answer)).toEqual([
        [R6.statementDetailId, "BEFORE_FILE_LINE"],
        [R7.statementDetailId, "POSTED"],
      ]);
      expect.soft(answer.results?.[1]?.orderId ?? "0", "R7 posted to the shop — no order").toBe("0");
      expect.soft(answer.fileLineDay).toBe(before);
      syncFile = answer.uploadedFileId ?? "";
      expect(syncFile).toMatch(/^\d+$/);

      const after = await stateOf(page, shop.id, [R6, R7]);
      expect.soft(states(after)).toEqual([
        [R6.statementDetailId, "BEFORE_FILE_LINE"],
        [R7.statementDetailId, "SYNCED"],
      ]);
      expect.soft(after.fileLineDay).toBe(before);
    });

    await test.step("the sync's page says why the older one stayed out", async () => {
      await openImport(page, shop, syncFile);
      await expect.soft(page.getByTestId("import-detail-kind")).toHaveText(EXTENSION_SYNC);
      // R6's fund and its commission — the commission follows its fund.
      expect.soft(await tallyOf(page)).toEqual({ posted: 1, existing: 0, held: 0, skipped: 2 });
      const skipped = withRef(await viewOf(page, "skipped"), ref("B1"));
      expect.soft(skipped).toHaveLength(2);
      for (const line of skipped) expect.soft(line.result).toBe(BEFORE_FILE_LINE);
      const posted = await viewOf(page, "posted");
      expect.soft(withRef(posted, ref("B9"))[0]?.result).toBe(NO_ORDER);

      // Order B keeps the file's one Payout — a FILE's row reads Import, and R6's commission never posted.
      await onLedger(page, ground.orderB, async (panel) => {
        const payout = entriesOfType(panel, PAYOUT);
        await expect(payout).toHaveCount(1, { timeout: 2_000 });
        await expect(payout.getByTestId("source-badge-importer")).toBeVisible({ timeout: 2_000 });
        await expect(payout.getByTestId("source-badge-extension")).toHaveCount(0);
        await expect(payout).toContainText(rp(PAYOUT_B).replace("Rp ", ""));
        await expect(entriesOfType(panel, AFFILIATE_FEE)).toHaveCount(0);
      });
    });
  });
});
