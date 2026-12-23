import { Code, ConnectError } from "@connectrpc/connect";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { rpcError } from "../../../../api/clients";
import { TiktokStatementSyncOutcome } from "../../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import type { TiktokStatementRecord } from "../../../tiktok/settlementReader";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { tiktokSyncLimits } from "../tiktokSync";
import { serviceWorker, withServiceWorker } from "./tiktokKit";
import { PAGE_URL, openPenyelesaian, row, secondsOf } from "./tiktokSettlementKit";
import type { Lng } from "./tiktokSettlementKit";
import { SYNC_FAULT, SYNC_PAGE_1, T, detailAsks, ours, sellerCenterWithSync, settlingTiktok } from "./tiktokSyncKit";
import type { SentRow } from "./tiktokSyncKit";

// PENYELESAIAN ON A TIKTOK SHOP TAB — THE SYNC ITSELF (the-extension-syncs-tiktok-statement-transactions; #311 phase
// 2b): ticks → Sinkronkan (n), or a row's own Sinkronkan → the confirm naming the shop and the count, listing each row's
// title, ID and amount → FIRST each ORDER row's affiliate commission read through the service worker
// (ExtractSettlementDetail — the Seller Center fake's detail answers, ./tiktokSyncKit.ts) → THEN TiktokStatementSync
// with every field of each row → the answer in place, the ticks cleared, the marks read again. ⚠ my spec: a commission
// read that fails sends nothing — the failure in the app's words with Coba lagi, the ticks kept. Also: the batching
// (≤ 20 ids a detail call, ≤ 200 rows a sync call — shortened here), a sync call that fails, a later one that fails.
// The marks and the shop: TiktokSettlementSync.stories.tsx. 400 px, English and Indonesian. MADE-UP rows and shops.

const meta = {
  title: "Extension/Side Panel/TikTok Settlement Sync Move",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: PAGE_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker([]);
    const restore = settlingTiktok()();
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    return () => {
      restore();
      warn.mockRestore();
    };
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

const tr = (lng: Lng) => (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });
const SYNC = "swx-tiktok-settlement-sync";
const check = (canvas: Canvas, n: number) => canvas.getByTestId(`${SYNC}-check-${T(n)}`);
const mark = (canvas: Canvas, n: number) => canvas.queryByTestId(`${SYNC}-mark-${T(n)}`);
const record = (n: number) => SYNC_PAGE_1.find((r) => r.statement_detail_id === T(n))!;

/** A row as the sync must send it — every field counted here from the made-up record, never by the code: settled (2),
 *  the settlement time in seconds, the signed amount, the related order, the page's ID; the commission given (an order
 *  row) or absent (any other); its title the panel's words. */
const sent = (r: TiktokStatementRecord, title: string, commission?: number): SentRow => ({
  statementDetailId: String(r.statement_detail_id),
  tradeType: Number(r.trade_type),
  otherFeeType: r.other_fee === undefined ? 0 : Number(r.other_fee.type),
  settlementStatus: 2,
  amount: Number((r.settlement_amount as { amount: string }).amount),
  settledAt: secondsOf(r.settlement_time),
  orderId: r.trade_order_id === "0" ? "" : String(r.trade_order_id),
  referenceId: String(r.reference_id),
  hasCommission: commission !== undefined,
  affiliateCommission: commission,
  title,
});

/** The tab up with its marks in: checkboxes on the syncable rows (T31, T35, T36). */
async function marked(canvasElement: HTMLElement) {
  const canvas = await openPenyelesaian(canvasElement);

  await waitFor(() => expect(check(canvas, 36)).toBeVisible(), { timeout: 5000 });

  return canvas;
}

/** Ticks rows `ns`, then Sinkronkan (n): the confirm, its body returned. */
async function tickAndAsk(canvas: Canvas, ns: number[]) {
  for (const n of ns) {
    await userEvent.click(check(canvas, n));
    await waitFor(() => expect(check(canvas, n)).toHaveAttribute("data-state", "checked"), { timeout: 5000 });
  }
  await userEvent.click(canvas.getByTestId(SYNC));
  const body = await screen.findByTestId(`${SYNC}-confirm`);
  await waitFor(() => expect(body).toBeVisible(), { timeout: 5000 });

  return body;
}

// ── Two rows: an order with its commission, an adjustment ───────────────────────────────────────────────────────

/** T31 (an order whose detail carries an affiliate commission of −8.500) and T35 (TikTok's logistic compensation) →
 *  the confirm → the detail read for T31 ONLY → the sync with every field of both, the commission on the order only →
 *  2 recorded, the ticks cleared, the marks read again. */
async function syncTwo(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await marked(canvasElement);
  const t = tr(lng);

  const body = await tickAndAsk(canvas, [31, 35]);
  // A tick never opens the row's detail.
  await expect(row(canvas, 31)).toHaveAttribute("data-open", "false");
  await expect(body).toHaveAttribute("data-count", "2");
  await expect(body).toHaveAttribute("data-shop", "25");
  await expect(within(body).getByTestId(`${SYNC}-confirm-message`)).toHaveTextContent(t("swx:panel.sync.confirmMany", { n: 2, shop: "Melati TikTok" }));
  const r31 = within(body).getByTestId(`${SYNC}-confirm-row-${T(31)}`);
  await expect(r31).toHaveTextContent("Pesanan");
  await expect(r31).toHaveTextContent("+Rp 85.000");
  await expect(within(body).getByTestId(`${SYNC}-confirm-row-${T(31)}-reference`)).toHaveTextContent(String(record(31).reference_id));
  const r35 = within(body).getByTestId(`${SYNC}-confirm-row-${T(35)}`);
  await expect(r35).toHaveTextContent("Penyesuaian · Penggantian Biaya Logistik");
  await expect(r35).toHaveTextContent("+Rp 7.000");
  await expect(within(body).getByTestId(`${SYNC}-confirm-row-${T(35)}-reference`)).toHaveTextContent("ADJ000000000035");
  await expect(within(body).queryByTestId(`${SYNC}-confirm-row-${T(36)}`)).toBeNull();
  await expect(screen.getByTestId("confirm-action")).toHaveTextContent(t("swx:panel.sync.buttonCount", { n: 2 }));
  // Nothing read or sent before the yes.
  await expect(detailAsks()).toEqual([]);
  await expect(ours.syncs).toEqual([]);

  await userEvent.click(screen.getByTestId("confirm-action"));
  await waitFor(() => expect(canvas.getByTestId(`${SYNC}-result`)).toBeVisible(), { timeout: 5000 });

  // FIRST the commission of the ORDER row only, THEN one sync call.
  await expect(detailAsks()).toEqual([[T(31)]]);
  await expect(ours.timeline).toEqual(["detail 1", "sync 2"]);
  await expect(ours.syncs).toEqual([
    {
      teamId: 12n,
      shopId: 25n,
      transactions: [sent(record(31), "Pesanan", -8500), sent(record(35), "Penyesuaian · Penggantian Biaya Logistik")],
    },
  ]);
  // The adjustment's commission field is ABSENT, not 0.
  await expect(ours.syncs[0]!.transactions[1]!.affiliateCommission === undefined).toBe(true);

  // The answer under the bar: 2 recorded; the ticks cleared; the marks read again — both now in San.
  const result = canvas.getByTestId(`${SYNC}-result`);
  await expect(result).toHaveAttribute("data-posted", "2");
  await expect(result).toHaveAttribute("data-refused", "0");
  await expect(canvas.getByTestId(`${SYNC}-posted`)).toHaveTextContent(t("swx:panel.sync.posted", { n: 2 }));
  await waitFor(() => expect(mark(canvas, 31)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
  await expect(mark(canvas, 35)).toHaveAttribute("data-state", "synced");
  await expect(ours.stateAsks).toHaveLength(2);
  await expect(canvas.queryByTestId(`${SYNC}-check-${T(31)}`)).toBeNull();
  await expect(check(canvas, 36)).toHaveAttribute("data-state", "unchecked");
  await expect(canvas.getByTestId(SYNC)).toHaveTextContent(t("swx:panel.sync.buttonCount", { n: 0 }));

  return canvas;
}

export const SyncTwo: Story = {
  name: "An order with its commission and an adjustment — the commission read first, then the sync with every field",
  play: async ({ canvasElement }) => {
    await syncTwo(canvasElement, "en");
  },
};

export const SyncTwoId: Story = {
  name: "An order and an adjustment (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await syncTwo(canvasElement, "id");

    await expect(canvas.getByTestId(`${SYNC}-posted`)).toHaveTextContent("2 dicatat di penyelesaian");
  },
};

// ── An answer of every kind ──────────────────────────────────────────────────────────────────────────────────────

/** The importer held T35 meanwhile (NOT_MAPPED) and finds T36's order in another shop (REFUSED_OTHER_SHOP). */
const MIXED = settlingTiktok(undefined, {
  [T(35)]: { outcome: TiktokStatementSyncOutcome.NOT_MAPPED, message: "" },
  [T(36)]: { outcome: TiktokStatementSyncOutcome.REFUSED_OTHER_SHOP, message: "order 5000000000000001036 is Melati Store's" },
});

export const MixedAnswer: Story = {
  name: "Pilih semua — one recorded, one not mapped, one another shop's order; the ticks cleared, the marks re-read",
  beforeEach: MIXED,
  play: async ({ canvasElement }) => {
    const canvas = await marked(canvasElement);
    const t = tr("en");

    await userEvent.click(canvas.getByTestId(`${SYNC}-all`));
    await waitFor(() => expect(check(canvas, 36)).toHaveAttribute("data-state", "checked"), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId(SYNC));
    await waitFor(() => expect(screen.getByTestId(`${SYNC}-confirm`)).toHaveAttribute("data-count", "3"), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.getByTestId(`${SYNC}-result`)).toBeVisible(), { timeout: 5000 });

    // Both ORDER rows' commissions in one read, in the rows' order; T36's is 0 — sent as 0, never left out.
    await expect(detailAsks()).toEqual([[T(31), T(36)]]);
    await expect(ours.syncs[0]!.transactions.map((x) => [x.statementDetailId, x.hasCommission, x.affiliateCommission])).toEqual([
      [T(31), true, -8500],
      [T(35), false, undefined],
      [T(36), true, 0],
    ]);

    const result = canvas.getByTestId(`${SYNC}-result`);
    await expect(result).toHaveAttribute("data-posted", "1");
    await expect(result).toHaveAttribute("data-refused", "2");
    await expect(canvas.getByTestId(`${SYNC}-refused-${T(35)}`)).toHaveAttribute("data-why", "not_mapped");
    await expect(canvas.getByTestId(`${SYNC}-refused-${T(35)}`)).toHaveTextContent(`Penyesuaian · Penggantian Biaya Logistik ADJ000000000035 — ${t("swx:panel.sync.why.notMapped")}`);
    await expect(canvas.getByTestId(`${SYNC}-refused-${T(36)}`)).toHaveAttribute("data-why", "other_shop");
    await expect(canvas.getByTestId(`${SYNC}-refused-${T(36)}`)).toHaveTextContent(
      `${t("swx:panel.sync.why.otherShop")} (order 5000000000000001036 is Melati Store's)`,
    );

    // The marks read again: T31 in San, T35 held; T36 still syncable — its tick cleared.
    await waitFor(() => expect(mark(canvas, 31)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
    await expect(mark(canvas, 35)).toHaveAttribute("data-state", "not_mapped");
    await expect(check(canvas, 36)).toHaveAttribute("data-state", "unchecked");
    await expect(canvas.getByTestId(`${SYNC}-all`)).toHaveTextContent(t("swx:panel.sync.all", { n: 1 }));
  },
};

// ── One row, from its detail ─────────────────────────────────────────────────────────────────────────────────────

export const OneRowFromItsDetail: Story = {
  name: "A row's own Sinkronkan — its commission, its sync, the answer in its detail",
  play: async ({ canvasElement }) => {
    const canvas = await marked(canvasElement);
    const t = tr("en");

    await userEvent.click(row(canvas, 31, "-toggle"));
    const detail = within(canvas.getByTestId(`swx-tiktok-settlement-detail-${T(31)}`));
    await waitFor(() => expect(detail.getByTestId(`${SYNC}-one-${T(31)}`)).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(detail.getByTestId(`${SYNC}-one-${T(31)}`));

    const body = await screen.findByTestId(`${SYNC}-confirm`);
    await waitFor(() => expect(body).toHaveAttribute("data-count", "1"), { timeout: 5000 });
    await expect(within(body).getByTestId(`${SYNC}-confirm-message`)).toHaveTextContent(t("swx:panel.sync.confirmOne", { shop: "Melati TikTok" }));
    await expect(screen.getByTestId("confirm-action")).toHaveTextContent(t("swx:panel.sync.button"));
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(detail.getByTestId(`${SYNC}-result`)).toHaveAttribute("data-posted", "1"), { timeout: 5000 });
    await expect(detailAsks()).toEqual([[T(31)]]);
    await expect(ours.syncs).toEqual([{ teamId: 12n, shopId: 25n, transactions: [sent(record(31), "Pesanan", -8500)] }]);
    // Said in the row's detail, not under the bar.
    await expect(canvas.getAllByTestId(`${SYNC}-result`)).toHaveLength(1);
    await waitFor(() => expect(mark(canvas, 31)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
    await expect(detail.queryByTestId(`${SYNC}-one-${T(31)}`)).toBeNull();
  },
};

// ── The commission read fails ────────────────────────────────────────────────────────────────────────────────────

/** Seller Center refuses the first detail read: NOTHING is synced — the failure in the app's words with Coba lagi, the
 *  ticks kept. Coba lagi reads the commission again (it answers) and syncs the same two rows. */
async function commissionReadFails(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await marked(canvasElement);
  const t = tr(lng);

  await tickAndAsk(canvas, [31, 35]);
  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(canvas.getByTestId(`${SYNC}-commission-failed`)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId(`${SYNC}-commission-failed`)).toHaveTextContent(t("swx:panel.tiktokSettlement.sync.commissionFailed"));
  // Seller Center refusing is the route's `unavailable` — the app's words for it, never Seller Center's own text.
  await expect(canvas.getByTestId(`${SYNC}-commission-failed-error`)).toHaveTextContent(rpcError(new ConnectError("refused", Code.Unavailable)));
  await expect(canvas.getByTestId(`${SYNC}-commission-failed`)).not.toHaveTextContent("system busy");
  await expect(canvas.getByTestId(`${SYNC}-commission-retry`)).toHaveTextContent(t("swx:panel.sync.stateRetry"));
  await expect(detailAsks()).toEqual([[T(31)]]);
  await expect(ours.syncs).toEqual([]);
  await expect(canvas.queryByTestId(`${SYNC}-result`)).toBeNull();
  // The ticks kept, the marks not read again.
  await expect(check(canvas, 31)).toHaveAttribute("data-state", "checked");
  await expect(check(canvas, 35)).toHaveAttribute("data-state", "checked");
  await expect(canvas.getByTestId(SYNC)).toHaveTextContent(t("swx:panel.sync.buttonCount", { n: 2 }));
  await expect(ours.stateAsks).toHaveLength(1);

  // Coba lagi: the commission read again — it answers — then the sync of the same rows.
  await userEvent.click(canvas.getByTestId(`${SYNC}-commission-retry`));
  await waitFor(() => expect(canvas.getByTestId(`${SYNC}-result`)).toHaveAttribute("data-posted", "2"), { timeout: 5000 });
  await expect(canvas.queryByTestId(`${SYNC}-commission-failed`)).toBeNull();
  await expect(detailAsks()).toEqual([[T(31)], [T(31)]]);
  await expect(ours.timeline).toEqual(["detail 1", "detail 1", "sync 2"]);
  await expect(ours.syncs[0]!.transactions.map((x) => [x.statementDetailId, x.affiliateCommission])).toEqual([
    [T(31), -8500],
    [T(35), undefined],
  ]);

  return canvas;
}

const firstDetailRefused = () => {
  sellerCenterWithSync([1]);
};

export const CommissionReadFails: Story = {
  name: "The commission read fails — nothing synced, said with Try again, the ticks kept; Try again → synced",
  beforeEach: firstDetailRefused,
  play: async ({ canvasElement }) => {
    await commissionReadFails(canvasElement, "en");
  },
};

export const CommissionReadFailsId: Story = {
  name: "The commission read fails (id)",
  beforeEach: firstDetailRefused,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await commissionReadFails(canvasElement, "id");

    await expect(canvas.getByTestId(`${SYNC}-posted`)).toHaveTextContent("2 dicatat di penyelesaian");
  },
};

// ── Batching, and a call that fails ──────────────────────────────────────────────────────────────────────────────

export const Batches: Story = {
  name: "More than a call holds — the commissions read in calls in order, then the sync in calls in order",
  beforeEach: () => {
    const was = { ...tiktokSyncLimits };
    tiktokSyncLimits.detail = 1;
    tiktokSyncLimits.batch = 2;

    return () => {
      Object.assign(tiktokSyncLimits, was);
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await marked(canvasElement);

    await userEvent.click(canvas.getByTestId(`${SYNC}-all`));
    await waitFor(() => expect(check(canvas, 36)).toHaveAttribute("data-state", "checked"), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId(SYNC));
    await waitFor(() => expect(screen.getByTestId(`${SYNC}-confirm`)).toHaveAttribute("data-count", "3"), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId(`${SYNC}-result`)).toHaveAttribute("data-posted", "3"), { timeout: 5000 });
    await expect(detailAsks()).toEqual([[T(31)], [T(36)]]);
    await expect(ours.timeline).toEqual(["detail 1", "detail 1", "sync 2", "sync 1"]);
    await expect(ours.syncs.map((call) => call.transactions.map((x) => x.statementDetailId))).toEqual([[T(31), T(35)], [T(36)]]);
  },
};

export const SyncCallFails: Story = {
  name: "The sync call fails — nothing synced, the app's words, the ticks kept",
  beforeEach: () => {
    ours.syncFailsFrom = 1;
  },
  play: async ({ canvasElement }) => {
    const canvas = await marked(canvasElement);
    const t = tr("en");

    await tickAndAsk(canvas, [35]);
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId(`${SYNC}-result`)).toHaveAttribute("data-state", "failed"), { timeout: 5000 });
    await expect(canvas.getByTestId(`${SYNC}-result`)).toHaveTextContent(t("swx:panel.sync.failed"));
    await expect(canvas.getByTestId(`${SYNC}-failed`)).toHaveTextContent(rpcError(SYNC_FAULT()));
    await expect(check(canvas, 35)).toHaveAttribute("data-state", "checked");
    // An adjustment alone: no commission to read.
    await expect(detailAsks()).toEqual([]);
  },
};

export const LaterCallFails: Story = {
  name: "A later sync call fails — what was recorded, and how many were not sent, still ticked",
  beforeEach: () => {
    const was = { ...tiktokSyncLimits };
    tiktokSyncLimits.batch = 1;
    ours.syncFailsFrom = 2;

    return () => {
      Object.assign(tiktokSyncLimits, was);
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await marked(canvasElement);
    const t = tr("en");

    await tickAndAsk(canvas, [31, 35]);
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId(`${SYNC}-unsent`)).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId(`${SYNC}-result`)).toHaveAttribute("data-posted", "1");
    await expect(canvas.getByTestId(`${SYNC}-unsent`)).toHaveTextContent(t("swx:panel.sync.unsent", { n: 1, error: rpcError(SYNC_FAULT()) }));
    await waitFor(() => expect(mark(canvas, 31)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
    await expect(check(canvas, 35)).toHaveAttribute("data-state", "checked");
  },
};
