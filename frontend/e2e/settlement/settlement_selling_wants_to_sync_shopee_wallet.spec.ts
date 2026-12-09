import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { PASSWORD, ROLES, entriesOfType, importThroughDialog, importsOf, ledgerOf, orderOf, rp, sellingGround, settled, shopEntries, shopOf } from "../shared/settlement_import_helpers";
import type { Ground } from "../shared/settlement_import_helpers";
import { SHOPEE_INCOME, shopeeStatement, today } from "../shared/settlement_statements";

// ── selling:cs wants to sync Shopee wallet transactions into settlement — backlog #281, the backend half of
// docs/business/settlement/settlement_importer_decision.md#the-extension-syncs-shopee-wallet-transactions
//
// No acceptance row names the sync yet, so this is a regression spec of the decision (no `then:` steps — nothing here
// is marked). The extension itself has no e2e harness: the spec calls ShopeeWalletSync / ShopeeWalletSyncState with the
// CS's own bearer, exactly as the extension's panel does, and reads what the WEB APP shows of it. One role (selling:cs —
// the decision's "CS and up"; decision e2e-tests-one-role: who may call it is the Go tests').
//
// The ground (tag WY): a selling team of its own, Shop A and Shop B (both Shopee, both granted to the CS — its first
// grant makes the CS each shop's primary CS), order A on Shop A (ref WY…A1) and order B on Shop B (ref WY…B1). Every
// transaction id and ref carries the run's SUFFIX — the key `shopee:wallet:<id>` is settlement's GLOBAL unique id.
// Times: the day's first second on the Jakarta clock (DAY) is where the generated Shopee statement dates its first row
// (settlement_statements.ts: `<today> 00:00:00`), so both date lines are pinned to the second at any time of day.
//
// Shop A — sync first, then a file:
//   sync 1   T1 order income on order A, at DAY       → POSTED to order A
//            T2 order income, a ref no order carries  → POSTED to the shop
//            T3 a withdrawal Shopee says failed       → SKIPPED (only-a-successful-withdrawal-is-recorded)
//            T4 a type Shopee does not have (999)     → NOT_MAPPED (held) — #290 maps all 54 of Shopee's
//                                                       wallet types (301 refunds now post), so a made-up one
//            T5 order income on order B (Shop B's)    → REFUSED_OTHER_SHOP (held, per transaction)
//   sync 2   T1 again                                  → ALREADY_THERE (the key is the dedupe)
//   the state read: T1 T2 synced · T3 skipped · T4 not mapped · no file line
//   the web app: the import list labels both syncs "Extension sync"; a sync's page has the badge, no Download, and
//   every row with its result; order A's ledger has ONE Payout with the Extension badge (#283 — the-source-is-a-badge's
//   Ekstensi line, owner A; #281 drew it Import); Shop A's entries hold T2, badged Extension too, linked to the sync's
//   page (the Entri Toko statement line).
//   a file   the same order-A income, dated DAY       → SKIPPED, synced_by_extension — order A keeps ONE Payout
//
// Shop B — a file first, then a sync:
//   a file   order-B income, dated DAY                → posted — the shop's file line is DAY
//   state + sync 3   T6 order income on order B, at DAY  → BEFORE_FILE_LINE (at the line counts as before)
//                    T7 order income, no order, after DAY → POSTED to the shop
//   sync 4   T8 a 503 APM_DEDUCT titled "Isi Ulang Saldo Iklan/Koin Penjual", a plain note → POSTED to the shop as
//            Ads fee (#295: 502 / 503 read their text like 501; #296: the rule reads the TITLE), its Entri Toko
//            Reference "title · note" — the words the panel shows (#296 a-synced-row-reads-as-the-panel-shows-it)
test.describe("selling:cs wants to sync Shopee wallet transactions — the extension's sync", () => {
  test.describe.configure({ timeout: 300_000 });

  const CS = ROLES[2];
  const SYNC = "settlement_importer.v1.SettlementImporterService/ShopeeWalletSync";
  const STATE = "settlement_importer.v1.SettlementImporterService/ShopeeWalletSyncState";

  const PAYOUT_A = 85_000;
  const TO_SHOP = 60_000;
  const WITHDRAWN = 50_000;
  const REFUND = 1_500;
  const OTHER = 70_000;
  const PAYOUT_B = 90_000;
  const LATER = 20_000;
  const TOP_UP = 8_000;

  // The ads top-up's title as Shopee's wallet page names it (walletLabels.ts) — the words "saldo iklan" sit in the
  // TITLE only, so the kind can come from nothing else (#296).
  const TOP_UP_TITLE = "Isi Ulang Saldo Iklan/Koin Penjual";
  const ADS_FEE = "Ads fee"; // en.json orderSettlement.type.external_ads_fee

  // The page's words (en.json settlementImports.*).
  const EXTENSION_SYNC = "Extension sync";
  const EXTENSION_BADGE = "Extension"; // en.json orderSettlement.source.extension (#283)
  const POSTED_TO_ORDER = "Posted to its order";
  const NO_ORDER = "No order with this ref";
  const UNMAPPED_TYPE = "A type nobody has mapped yet";
  const FAILED_WITHDRAWAL = "A withdrawal that did not succeed";
  const OTHER_SHOP = "Its order is another shop's — refused, nothing posted";
  const BEFORE_FILE_LINE = "At or before the shop's file import — only a file brings it in";
  const SYNCED_BY_EXTENSION = "From the shop's first synced transaction on — the extension brings it";

  const ref = (s: string) => `WY${SUFFIX}${s}`;
  const txId = (n: number) => `WY${SUFFIX}T${n}`;
  /** The day's first second on the Jakarta clock, unix seconds. */
  const DAY = () => Math.floor(Date.parse(`${today()}T00:00:00+07:00`) / 1000);

  type Flow = "SHOPEE_WALLET_FLOW_IN" | "SHOPEE_WALLET_FLOW_OUT";
  type Tx = {
    transactionId: string;
    transactionType: number;
    status: number;
    flow: Flow;
    amount: number;
    createdAt: number;
    orderSn?: string;
    /** The row's label as the panel titles it (#296) — an older extension sends none. */
    title?: string;
    description: string;
  };
  type SyncAnswer = {
    results?: { transactionId: string; outcome: string; orderId?: string; message?: string }[];
    uploadedFileId?: string;
    fileLineAt?: string;
  };
  type StateAnswer = { items?: { transactionId: string; state: string }[]; fileLineAt?: string };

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
    const g = await sellingGround(page, "WY", 4);
    ground.g = g;
    ground.shopA.name = `E2E Wallet A ${SUFFIX}`;
    ground.shopA.id = await shopOf(page, g, ground.shopA.name, `WYA${SUFFIX}`, "MARKETPLACE_SHOPEE", [g.users[CS.key]]);
    ground.shopB.name = `E2E Wallet B ${SUFFIX}`;
    ground.shopB.id = await shopOf(page, g, ground.shopB.name, `WYB${SUFFIX}`, "MARKETPLACE_SHOPEE", [g.users[CS.key]]);
    ground.orderA = await orderOf(page, g, ground.shopA.id, ref("A1"));
    ground.orderB = await orderOf(page, g, ground.shopB.id, ref("B1"));
    await page.close();
  });

  const income = (n: number, amount: number, at: number, orderSn: string): Tx => ({
    transactionId: txId(n),
    transactionType: 101,
    status: 3,
    flow: "SHOPEE_WALLET_FLOW_IN",
    amount,
    createdAt: at,
    orderSn,
    description: `Penghasilan ${orderSn}`,
  });

  async function sync(page: Page, shopId: string, transactions: Tx[]): Promise<SyncAnswer> {
    return (await api(page, SYNC, { teamId: ground.g!.team, shopId, transactions })) as SyncAnswer;
  }

  async function stateOf(page: Page, shopId: string, transactions: Tx[]): Promise<StateAnswer> {
    const rows = transactions.map((t) => ({
      transactionId: t.transactionId,
      transactionType: t.transactionType,
      status: t.status,
      flow: t.flow,
      createdAt: t.createdAt,
    }));
    return (await api(page, STATE, { teamId: ground.g!.team, shopId, rows })) as StateAnswer;
  }

  const outcomes = (a: SyncAnswer) => (a.results ?? []).map((r) => [r.transactionId, r.outcome.replace("SHOPEE_WALLET_SYNC_OUTCOME_", "")]);
  const states = (a: StateAnswer) => (a.items ?? []).map((r) => [r.transactionId, r.state.replace("SHOPEE_WALLET_SYNC_STATE_", "")]);

  /** A Shopee statement imported into the shop through Import File — the dialog has said what it did. */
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

  test(`${CS.given} syncs a shop before any file — then a file of the same days is skipped`, async ({ page }) => {
    const g = ground.g!;
    const shop = ground.shopA;
    const day = DAY();
    await login(page, g.usernames[CS.key], PASSWORD);

    const T1 = income(1, PAYOUT_A, day, ref("A1"));
    const T2 = income(2, TO_SHOP, day + 10, ref("A9"));
    const T3: Tx = {
      transactionId: txId(3),
      transactionType: 201,
      status: 4,
      flow: "SHOPEE_WALLET_FLOW_OUT",
      amount: WITHDRAWN,
      createdAt: day + 11,
      description: `Penarikan Dana ${SUFFIX}`,
    };
    const T4: Tx = {
      transactionId: txId(4),
      transactionType: 999,
      status: 3,
      flow: "SHOPEE_WALLET_FLOW_IN",
      amount: REFUND,
      createdAt: day + 12,
      orderSn: ref("A8"),
      description: `Jenis tak dikenal ${SUFFIX}`,
    };
    const T5 = income(5, OTHER, day + 13, ref("B1"));

    let syncFile = "";
    let againFile = "";
    await test.step("each picked transaction ends as the decision says, under Shopee's own id", async () => {
      const first = await sync(page, shop.id, [T1, T2, T3, T4, T5]);
      expect.soft(outcomes(first)).toEqual([
        [T1.transactionId, "POSTED"],
        [T2.transactionId, "POSTED"],
        [T3.transactionId, "SKIPPED"],
        [T4.transactionId, "NOT_MAPPED"],
        [T5.transactionId, "REFUSED_OTHER_SHOP"],
      ]);
      expect.soft(first.results?.[0]?.orderId, "T1 posted to order A").toBe(ground.orderA);
      expect.soft(first.results?.[1]?.orderId ?? "0", "T2 posted to the shop — no order").toBe("0");
      expect.soft(first.results?.[4]?.orderId ?? "0", "T5 refused — nothing posted").toBe("0");
      expect.soft(first.fileLineAt ?? "0", "Shop A has no file line yet").toBe("0");
      syncFile = first.uploadedFileId ?? "";
      expect(syncFile, "the sync is kept as an upload").toMatch(/^\d+$/);

      // The same transaction again: the key is already in the ledger.
      const again = await sync(page, shop.id, [T1]);
      expect.soft(outcomes(again)).toEqual([[T1.transactionId, "ALREADY_THERE"]]);
      againFile = again.uploadedFileId ?? "";
      expect(againFile).toMatch(/^\d+$/);
      expect.soft(againFile, "each sync call is its own record").not.toBe(syncFile);

      // What the panel reads for the rows on screen.
      const state = await stateOf(page, shop.id, [T1, T2, T3, T4]);
      expect.soft(states(state)).toEqual([
        [T1.transactionId, "SYNCED"],
        [T2.transactionId, "SYNCED"],
        [T3.transactionId, "SKIPPED"],
        [T4.transactionId, "NOT_MAPPED"],
      ]);
      expect.soft(state.fileLineAt ?? "0").toBe("0");
    });

    await test.step("the import list labels each sync Extension sync, and its page shows every row with no Download", async () => {
      const rows = await importsOf(page, shop.id);
      await expect.soft(rows).toHaveCount(2);
      for (const id of [syncFile, againFile]) {
        await expect.soft(page.getByTestId(`import-kind-${id}`), `upload ${id} is labelled`).toHaveText(EXTENSION_SYNC);
      }

      await openImport(page, shop, syncFile);
      await expect.soft(page.getByTestId("import-detail-kind")).toHaveText(EXTENSION_SYNC);
      await expect.soft(page.getByTestId("download-original"), "no file stands behind a sync").toHaveCount(0);
      expect.soft(await tallyOf(page)).toEqual({ posted: 2, existing: 0, held: 2, skipped: 1 });
      await expect.soft(page.getByTestId("tally-posted")).toContainText("1 to the shop");

      const posted = await viewOf(page, "posted");
      const onOrder = withRef(posted, ref("A1"));
      expect.soft(onOrder).toHaveLength(1);
      expect.soft(onOrder[0]?.result).toBe(POSTED_TO_ORDER);
      expect.soft(onOrder[0]?.order).toBe(`/outbound/orders/${ground.orderA}`);
      expect.soft(onOrder[0]?.text).toContain(PAYOUT_A.toLocaleString("id-ID"));
      expect.soft(onOrder[0]?.text).toContain("Saldo Saya");
      const toShop = withRef(posted, ref("A9"));
      expect.soft(toShop).toHaveLength(1);
      expect.soft(toShop[0]?.result).toBe(NO_ORDER);
      expect.soft(toShop[0]?.order).toBeNull();

      const held = await viewOf(page, "held");
      expect.soft(held).toHaveLength(2);
      expect.soft(withRef(held, ref("A8"))[0]?.result, "the unknown type is held").toBe(UNMAPPED_TYPE);
      expect.soft(withRef(held, ref("B1"))[0]?.result, "Shop B's order is refused").toBe(OTHER_SHOP);

      const skipped = await viewOf(page, "skipped");
      expect.soft(skipped).toHaveLength(1);
      expect.soft(skipped[0]?.result).toBe(FAILED_WITHDRAWAL);
      expect.soft(skipped[0]?.text).toContain(WITHDRAWN.toLocaleString("id-ID"));

      await openImport(page, shop, againFile);
      expect.soft(await tallyOf(page)).toEqual({ posted: 0, existing: 1, held: 0, skipped: 0 });
    });

    await test.step("the synced money lands in settlement, badged Extension", async () => {
      // #283: a synced row draws its own badge, Extension (id: Ekstensi) — no longer Import.
      await onLedger(page, ground.orderA, async (panel) => {
        const payout = entriesOfType(panel, "Payout");
        await expect(payout).toHaveCount(1, { timeout: 2_000 });
        await expect(payout.getByTestId("source-badge-extension")).toHaveText(EXTENSION_BADGE, { timeout: 2_000 });
        await expect(payout.getByTestId("source-badge-importer")).toHaveCount(0);
        await expect(payout).toContainText(rp(PAYOUT_A).replace("Rp ", ""));
      });

      // Shop A's entries: T2, badged Extension, its statement line linking the sync's page.
      await expect
        .soft(async () => {
          const { count, amounts } = await shopEntries(page, shop.id);
          await expect(count).toHaveText("1", { timeout: 2_000 });
          await expect(amounts.first()).toContainText(TO_SHOP.toLocaleString("id-ID"));
          await expect(page.getByTestId("source-badge-extension")).toHaveText(EXTENSION_BADGE, { timeout: 2_000 });
          await expect(page.getByTestId("source-badge-importer")).toHaveCount(0);
          await expect(page.locator('[data-testid^="shop-entry-import-"]').first()).toHaveAttribute("href", `/settlement/imports/${syncFile}`);
        })
        .toPass({ timeout: 30_000 });
    });

    await test.step("a later file's rows from the first synced transaction on are skipped — no payout twice", async () => {
      await imported(page, shop.id, shopeeStatement([{ kind: SHOPEE_INCOME, description: `Penghasilan ${ref("A1")} file`, ref: ref("A1"), amount: PAYOUT_A }]));
      const rows = await importsOf(page, shop.id);
      await expect.soft(rows).toHaveCount(3);
      const fileId = (await rows.first().getAttribute("data-testid"))!.replace("import-row-", "");
      expect.soft([syncFile, againFile]).not.toContain(fileId);
      await expect.soft(page.getByTestId(`import-kind-${fileId}`), "a file upload draws no kind badge").toHaveCount(0);

      await openImport(page, shop, fileId);
      await expect.soft(page.getByTestId("import-detail-kind")).toHaveCount(0);
      expect.soft(await tallyOf(page)).toEqual({ posted: 0, existing: 0, held: 0, skipped: 1 });
      const skipped = await viewOf(page, "skipped");
      expect.soft(withRef(skipped, ref("A1"))[0]?.result).toBe(SYNCED_BY_EXTENSION);

      await onLedger(page, ground.orderA, async (panel) => {
        await expect(entriesOfType(panel, "Payout")).toHaveCount(1, { timeout: 2_000 });
      });
    });
  });

  test(`${CS.given} syncs a shop that imported a file — nothing at or before the file line syncs`, async ({ page }) => {
    const g = ground.g!;
    const shop = ground.shopB;
    const day = DAY();
    await login(page, g.usernames[CS.key], PASSWORD);

    // The file first: order B's income, dated DAY — posted, and the shop's file line.
    await imported(page, shop.id, shopeeStatement([{ kind: SHOPEE_INCOME, description: `Penghasilan ${ref("B1")} file`, ref: ref("B1"), amount: PAYOUT_B }]));

    const T6 = income(6, PAYOUT_B, day, ref("B1"));
    const T7 = income(7, LATER, day + 20, ref("B9"));

    let syncFile = "";
    await test.step("the panel's read and the sync both hold the date line", async () => {
      await expect
        .soft(async () => {
          const state = await stateOf(page, shop.id, [T6, T7]);
          expect(states(state)).toEqual([
            [T6.transactionId, "BEFORE_FILE_LINE"],
            [T7.transactionId, "SYNCABLE"],
          ]);
          expect(state.fileLineAt).toBe(String(day));
        })
        .toPass({ timeout: 15_000 });

      const answer = await sync(page, shop.id, [T6, T7]);
      expect.soft(outcomes(answer)).toEqual([
        [T6.transactionId, "BEFORE_FILE_LINE"],
        [T7.transactionId, "POSTED"],
      ]);
      expect.soft(answer.fileLineAt).toBe(String(day));
      syncFile = answer.uploadedFileId ?? "";
      expect(syncFile).toMatch(/^\d+$/);
    });

    await test.step("the sync's page says why the old one stayed out", async () => {
      await openImport(page, shop, syncFile);
      await expect.soft(page.getByTestId("import-detail-kind")).toHaveText(EXTENSION_SYNC);
      expect.soft(await tallyOf(page)).toEqual({ posted: 1, existing: 0, held: 0, skipped: 1 });
      const skipped = await viewOf(page, "skipped");
      expect.soft(withRef(skipped, ref("B1"))[0]?.result).toBe(BEFORE_FILE_LINE);
      const posted = await viewOf(page, "posted");
      expect.soft(withRef(posted, ref("B9"))[0]?.result).toBe(NO_ORDER);

      // Order B keeps the file's one Payout — a FILE's row still reads Import (#283 split only the synced rows off).
      await onLedger(page, ground.orderB, async (panel) => {
        const payout = entriesOfType(panel, "Payout");
        await expect(payout).toHaveCount(1, { timeout: 2_000 });
        await expect(payout.getByTestId("source-badge-importer")).toBeVisible({ timeout: 2_000 });
        await expect(payout.getByTestId("source-badge-extension")).toHaveCount(0);
        await expect(payout).toContainText(rp(PAYOUT_B).replace("Rp ", ""));
      });
    });

    await test.step("a synced row reads as the panel shows it, and a top-up titled Saldo Iklan books Ads fee", async () => {
      // #296 a-synced-row-reads-as-the-panel-shows-it: the extension sends the row's title and its readable note, and
      // both the ledger note and the statement line read "title · note" — Entri Toko's Reference shows it, never
      // Shopee's raw comment. #295 a-shopee-row-books-the-kind-its-type-names: a 501 / 502 / 503 whose text holds
      // "saldo iklan" books external_ads_fee (503 was the group's kind before #295), and since #296 that text
      // includes the title — the note here has no such words.
      const note = `Iklan toko ${txId(8)}`;
      const T8: Tx = {
        transactionId: txId(8),
        transactionType: 503,
        status: 3,
        flow: "SHOPEE_WALLET_FLOW_OUT",
        amount: TOP_UP,
        createdAt: day + 30,
        title: TOP_UP_TITLE,
        description: note,
      };
      const answer = await sync(page, shop.id, [T8]);
      expect.soft(outcomes(answer)).toEqual([[T8.transactionId, "POSTED"]]);
      expect.soft(answer.results?.[0]?.orderId ?? "0", "a top-up names no order — posted to the shop").toBe("0");

      await expect
        .soft(async () => {
          await shopEntries(page, shop.id, "external_ads_fee");
          const reference = page.locator('[data-testid^="shop-entry-ref-"]').filter({ hasText: note });
          await expect(reference).toHaveCount(1, { timeout: 2_000 });
          await expect(reference).toHaveText(`${TOP_UP_TITLE} · ${note}`, { timeout: 2_000 });
          const id = (await reference.getAttribute("data-testid"))!.replace("shop-entry-ref-", "");
          await expect(page.getByTestId(`shop-entry-kind-${id}`)).toHaveText(ADS_FEE, { timeout: 2_000 });
          await expect(page.getByTestId(`shop-entry-amount-${id}`)).toContainText(TOP_UP.toLocaleString("id-ID"), { timeout: 2_000 });
        })
        .toPass({ timeout: 30_000 });
    });
  });
});
