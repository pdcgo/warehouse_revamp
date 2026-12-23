import { Code, ConnectError } from "@connectrpc/connect";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { rpcError } from "../../../../api/clients";
import i18n from "../../../../i18n/config";
import { ShopeeWalletFlow, ShopeeWalletSyncOutcome } from "../../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import { userEvent } from "../../../../lib/userEventStory";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { walletSyncLimits } from "../walletSync";
import { WALLET_URL, at, openPenyelesaian, part, serviceWorker, withServiceWorker } from "./settlementKit";
import type { Lng } from "./settlementKit";
import { S, sellerCentreWithSync, settlement, settling } from "./walletSyncKit";

// PENYELESAIAN SYNCS TO OUR SETTLEMENT, BY HAND (the-extension-syncs-shopee-wallet-transactions; owner: "sync is manual
// per item or per selected") — the ticks and the bar (Pilih semua (k) · Sinkronkan (n)), a row's own Sinkronkan in its
// detail, the confirm naming the shop and the count, ONE ShopeeWalletSync call (at most 200 a call), the answer said in
// place per outcome, and the marks read again (a re-read that fails says so, offering nothing — #284). The live panel
// on the wallet page over the fakes of ./settlementKit.tsx (Seller Centre) and ./walletSyncKit.ts (our settlement — its
// page 1: syncable S1, S6, S7, S10). The marks and the shop: SettlementSync.stories.tsx. 400px, English and Indonesian.
// MADE-UP values only.

const meta = {
  title: "Extension/Side Panel/Penyelesaian Sync Move",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: WALLET_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker(sellerCentreWithSync);
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    return () => warn.mockRestore();
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

const tr = (lng: Lng) => (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });
const check = (canvas: Canvas, id: string) => canvas.getByTestId(`swx-settlement-row-${id}-check`);
const mark = (canvas: Canvas, id: string) => canvas.queryByTestId(`swx-settlement-row-${id}-sync-state`);

/** S6 synced by someone else meanwhile, S7 under a file line uploaded meanwhile, S10's order in another shop. */
const MIXED = settling(undefined, {
  [S.s6]: { outcome: ShopeeWalletSyncOutcome.ALREADY_THERE, message: "" },
  [S.s7]: { outcome: ShopeeWalletSyncOutcome.BEFORE_FILE_LINE, message: "" },
  [S.s10]: { outcome: ShopeeWalletSyncOutcome.REFUSED_OTHER_SHOP, message: "order 261201SWXS0006 is Melati Store's" },
});

/** The tab up with its marks in: checkboxes on the four syncable rows. */
async function marked(canvasElement: HTMLElement) {
  const canvas = await openPenyelesaian(canvasElement);

  await waitFor(() => expect(check(canvas, S.s10)).toBeVisible(), { timeout: 5000 });

  return canvas;
}

// ── The ticks and the confirm ────────────────────────────────────────────────────────────────────────────────────

/** One tick → Sinkronkan (1); Pilih semua → all four; Sinkronkan (4) → the confirm naming the shop and the count,
 *  listing each transaction — nothing sent before the yes. */
async function pickAllAndAsk(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await marked(canvasElement);
  const t = tr(lng);

  await userEvent.click(check(canvas, S.s1));
  await waitFor(() => expect(check(canvas, S.s1)).toHaveAttribute("data-state", "checked"), { timeout: 5000 });
  await expect(within(check(canvas, S.s1)).getByRole("checkbox", { hidden: true })).toHaveAccessibleName(
    t("swx:panel.sync.check", { title: "Penghasilan dari Pesanan #261201SWXS0001" }),
  );
  await expect(canvas.getByTestId("swx-settlement-sync")).toHaveTextContent(t("swx:panel.sync.buttonCount", { n: 1 }));
  await expect(canvas.getByTestId("swx-settlement-sync")).toBeEnabled();
  await expect(canvas.getByTestId("swx-settlement-sync-all")).toHaveAttribute("data-state", "indeterminate");
  // A tick never opens the row's detail.
  await expect(part(canvas, S.s1)).toHaveAttribute("data-open", "false");

  await userEvent.click(canvas.getByTestId("swx-settlement-sync-all"));
  await waitFor(() => expect(check(canvas, S.s10)).toHaveAttribute("data-state", "checked"), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settlement-sync")).toHaveTextContent(t("swx:panel.sync.buttonCount", { n: 4 }));

  await userEvent.click(canvas.getByTestId("swx-settlement-sync"));

  const body = await screen.findByTestId("swx-settlement-sync-confirm");
  await waitFor(() => expect(body).toBeVisible(), { timeout: 5000 });
  await expect(body).toHaveAttribute("data-count", "4");
  await expect(body).toHaveAttribute("data-shop", "21");
  await expect(within(body).getByTestId("swx-settlement-sync-confirm-message")).toHaveTextContent(
    t("swx:panel.sync.confirmMany", { n: 4, shop: "Melati Official" }),
  );
  await expect(within(body).getByTestId(`swx-settlement-sync-confirm-row-${S.s1}`)).toHaveTextContent("Penghasilan dari Pesanan #261201SWXS0001");
  await expect(within(body).getByTestId(`swx-settlement-sync-confirm-row-${S.s1}`)).toHaveTextContent("+Rp 125.500");
  await expect(within(body).getByTestId(`swx-settlement-sync-confirm-row-${S.s7}`)).toHaveTextContent(
    "Penyesuaian oleh Shopee (Lihat Rincian)",
  );
  for (const id of [S.s2, S.s3, S.s4, S.s5]) {
    await expect(within(body).queryByTestId(`swx-settlement-sync-confirm-row-${id}`)).toBeNull();
  }
  await expect(screen.getByTestId("confirm-action")).toHaveTextContent(t("swx:panel.sync.buttonCount", { n: 4 }));
  await expect(screen.getByTestId("confirm-dismiss")).toHaveTextContent(t("common.cancel"));
  await expect(settlement.syncs).toEqual([]);

  return canvas;
}

export const PickAllAsks: Story = {
  name: "Ticks → Pick all → the confirm names the shop and the count, nothing sent yet",
  beforeEach: settling(),
  play: async ({ canvasElement }) => {
    await pickAllAndAsk(canvasElement, "en");
  },
};

export const PickAllAsksId: Story = {
  name: "Pick all → the confirm (id)",
  beforeEach: settling(),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await pickAllAndAsk(canvasElement, "id");

    await expect(screen.getByTestId("swx-settlement-sync-confirm-message")).toHaveTextContent(
      "4 transaksi akan dicatat di penyelesaian toko Melati Official.",
    );
    await expect(screen.getByTestId("confirm-action")).toHaveTextContent("Sinkronkan (4)");
  },
};

// ── The answer — posted, already there, before the line, another shop's order ───────────────────────────────────

/** Yes: ONE call for the four, for the panel's team and the shop; the answer per outcome; the marks read again. */
async function mixedResult(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await pickAllAndAsk(canvasElement, lng);
  const t = tr(lng);
  const asked = settlement.stateAsks.length;

  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(canvas.getByTestId("swx-settlement-sync-result")).toBeVisible(), { timeout: 5000 });
  await expect(settlement.syncs).toHaveLength(1);
  await expect(settlement.syncs[0]).toEqual({
    teamId: 12n,
    shopId: 21n,
    transactions: [
      { transactionId: S.s1, transactionType: 101, status: 3, flow: ShopeeWalletFlow.IN, amount: 125_500, createdAt: BigInt(at(11)), orderSn: "261201SWXS0001", title: "Penghasilan dari Pesanan #261201SWXS0001", description: "" },
      // The row in the panel's words: its title, and its JSON note readable — never `{"order_sn":…}`.
      { transactionId: S.s6, transactionType: 101, status: 3, flow: ShopeeWalletFlow.IN, amount: 64_000, createdAt: BigInt(at(6)), orderSn: "261201SWXS0003", title: "Penghasilan dari Pesanan #261201SWXS0003", description: "No. Pesanan: 261201SWXS0003" },
      { transactionId: S.s7, transactionType: 401, status: 3, flow: ShopeeWalletFlow.IN, amount: 4_000, createdAt: BigInt(at(5)), orderSn: "", title: "Penyesuaian oleh Shopee (Lihat Rincian)", description: "" },
      { transactionId: S.s10, transactionType: 101, status: 3, flow: ShopeeWalletFlow.IN, amount: 45_000, createdAt: BigInt(at(4)), orderSn: "261201SWXS0006", title: "Penghasilan dari Pesanan #261201SWXS0006", description: "" },
    ],
  });

  const result = canvas.getByTestId("swx-settlement-sync-result");
  await expect(result).toHaveAttribute("data-posted", "1");
  await expect(result).toHaveAttribute("data-already", "1");
  await expect(result).toHaveAttribute("data-refused", "2");
  await expect(canvas.getByTestId("swx-settlement-sync-posted")).toHaveTextContent(t("swx:panel.sync.posted", { n: 1 }));
  await expect(canvas.getByTestId("swx-settlement-sync-already")).toHaveTextContent(t("swx:panel.sync.already", { n: 1 }));
  await expect(canvas.getByTestId(`swx-settlement-sync-refused-${S.s7}`)).toHaveAttribute("data-why", "before_file_line");
  await expect(canvas.getByTestId(`swx-settlement-sync-refused-${S.s7}`)).toHaveTextContent(
    `Penyesuaian oleh Shopee (Lihat Rincian) — ${t("swx:panel.sync.why.beforeFileLine")}`,
  );
  await expect(canvas.getByTestId(`swx-settlement-sync-refused-${S.s10}`)).toHaveAttribute("data-why", "other_shop");
  await expect(canvas.getByTestId(`swx-settlement-sync-refused-${S.s10}`)).toHaveTextContent(
    `Penghasilan dari Pesanan #261201SWXS0006 — ${t("swx:panel.sync.why.otherShop")} (order 261201SWXS0006 is Melati Store's)`,
  );
  await expect(canvas.queryByTestId(`swx-settlement-sync-refused-${S.s1}`)).toBeNull();

  // The marks read again: S1 and S6 are in San, S7 is under the file line; S10 keeps its checkbox, unticked.
  await waitFor(() => expect(mark(canvas, S.s1)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
  await expect(settlement.stateAsks.length).toBeGreaterThan(asked);
  await expect(mark(canvas, S.s6)).toHaveAttribute("data-state", "synced");
  await expect(mark(canvas, S.s7)).toHaveAttribute("data-state", "before_file_line");
  await expect(canvas.queryByTestId(`swx-settlement-row-${S.s1}-check`)).toBeNull();
  await expect(check(canvas, S.s10)).not.toHaveAttribute("data-state", "checked");
  await expect(canvas.getByTestId("swx-settlement-sync-all")).toHaveTextContent(t("swx:panel.sync.all", { n: 1 }));
  await expect(canvas.getByTestId("swx-settlement-sync")).toBeDisabled();
  await waitFor(() => expect(screen.queryByTestId("swx-settlement-sync-confirm")).toBeNull(), { timeout: 5000 });

  return canvas;
}

export const MixedResult: Story = {
  name: "Yes → one call; recorded, already there, before the file line, another shop's order — the marks re-read",
  beforeEach: MIXED,
  play: async ({ canvasElement }) => {
    await mixedResult(canvasElement, "en");
  },
};

export const MixedResultId: Story = {
  name: "Yes → the mixed answer (id)",
  beforeEach: MIXED,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await mixedResult(canvasElement, "id");

    await expect(canvas.getByTestId("swx-settlement-sync-posted")).toHaveTextContent("1 dicatat di penyelesaian");
    await expect(canvas.getByTestId("swx-settlement-sync-already")).toHaveTextContent("1 sudah ada di penyelesaian");
    await expect(canvas.getByTestId(`swx-settlement-sync-refused-${S.s7}`)).toHaveTextContent("sudah lewat impor file");
  },
};

// ── A row's own Sinkronkan ───────────────────────────────────────────────────────────────────────────────────────

/** S1's detail → its Sinkronkan → the confirm for that one → yes → one call for it alone; the answer in the detail. */
async function rowOwnSync(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await marked(canvasElement);
  const t = tr(lng);

  // A row that is not syncable has no Sinkronkan of its own.
  await userEvent.click(part(canvas, S.s2, "-toggle"));
  await waitFor(() => expect(canvas.getByTestId(`swx-settlement-detail-${S.s2}`)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId(`swx-settlement-sync-one-${S.s2}`)).toBeNull();

  await userEvent.click(part(canvas, S.s1, "-toggle"));
  const detail = await waitFor(() => canvas.getByTestId(`swx-settlement-detail-${S.s1}`), { timeout: 5000 });
  await expect(within(detail).getByTestId(`swx-settlement-sync-one-${S.s1}`)).toHaveTextContent(t("swx:panel.sync.button"));
  await userEvent.click(within(detail).getByTestId(`swx-settlement-sync-one-${S.s1}`));

  const body = await screen.findByTestId("swx-settlement-sync-confirm");
  await waitFor(() => expect(body).toBeVisible(), { timeout: 5000 });
  await expect(body).toHaveAttribute("data-count", "1");
  await expect(within(body).getByTestId("swx-settlement-sync-confirm-message")).toHaveTextContent(
    t("swx:panel.sync.confirmOne", { shop: "Melati Official" }),
  );
  await expect(screen.getByTestId("confirm-action")).toHaveTextContent(t("swx:panel.sync.button"));
  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(within(detail).getByTestId("swx-settlement-sync-result")).toBeVisible(), { timeout: 5000 });
  await expect(settlement.syncs.map((call) => call.transactions.map((tx) => tx.transactionId))).toEqual([[S.s1]]);
  await expect(within(detail).getByTestId("swx-settlement-sync-posted")).toHaveTextContent(t("swx:panel.sync.posted", { n: 1 }));
  // Said where it was asked — never under the bar too.
  await expect(canvas.getAllByTestId("swx-settlement-sync-result")).toHaveLength(1);
  await waitFor(() => expect(mark(canvas, S.s1)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
  await expect(within(detail).queryByTestId(`swx-settlement-sync-one-${S.s1}`)).toBeNull();
  await expect(canvas.getByTestId("swx-settlement-sync-all")).toHaveTextContent(t("swx:panel.sync.all", { n: 3 }));

  return canvas;
}

export const RowOwnSync: Story = {
  name: "A row's own Sinkronkan — that one transaction, the answer in its detail",
  beforeEach: settling(),
  play: async ({ canvasElement }) => {
    await rowOwnSync(canvasElement, "en");
  },
};

export const RowOwnSyncId: Story = {
  name: "A row's own Sinkronkan (id)",
  beforeEach: settling(),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await rowOwnSync(canvasElement, "id");

    await expect(screen.queryByTestId("swx-settlement-sync-confirm")).toBeNull();
  },
};

// ── At most 200 a call; a failed call ────────────────────────────────────────────────────────────────────────────

export const SplitsIntoCalls: Story = {
  name: "A selection past the cap goes in several calls, in order (the cap shortened to 3)",
  beforeEach: () => {
    const restore = settling()();
    const batch = walletSyncLimits.batch;
    walletSyncLimits.batch = 3;

    return () => {
      walletSyncLimits.batch = batch;
      restore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await pickAllAndAsk(canvasElement, "en");

    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("swx-settlement-sync-result")).toHaveAttribute("data-posted", "4"), { timeout: 5000 });
    await expect(settlement.syncs.map((call) => call.transactions.map((tx) => tx.transactionId))).toEqual([[S.s1, S.s6, S.s7], [S.s10]]);
    await expect(canvas.getByTestId("swx-settlement-sync-posted")).toHaveTextContent("4 recorded in settlement");
  },
};

export const CallFails: Story = {
  name: "The call fails — said in place, the ticks kept, nothing marked",
  beforeEach: () => {
    const restore = settling()();
    settlement.syncFailsFrom = 1;

    return restore;
  },
  play: async ({ canvasElement }) => {
    const canvas = await pickAllAndAsk(canvasElement, "en");

    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("swx-settlement-sync-result")).toHaveAttribute("data-state", "failed"), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-settlement-sync-result")).toHaveTextContent(i18n.t("swx:panel.sync.failed", { lng: "en" }));
    await expect(canvas.getByTestId("swx-settlement-sync-failed")).toHaveTextContent(
      rpcError(new ConnectError("the settlement importer did not answer", Code.Unavailable)),
    );
    await expect(check(canvas, S.s1)).toHaveAttribute("data-state", "checked");
    await expect(mark(canvas, S.s1)).toBeNull();
    await expect(canvas.getByTestId("swx-settlement-sync")).toHaveTextContent("Sync (4)");
  },
};

// ── The marks' re-read fails ─────────────────────────────────────────────────────────────────────────────────────

/** S1 synced, then the marks' re-read FAILS (#284): the answer stays, the alert says the state could not be read, and
 *  no row is offered from the marks read before the sync — no mark, no checkbox, no bar. Try again → the read answers:
 *  S1 in San, the other three syncable rows offered again. */
async function reReadFails(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await marked(canvasElement);
  const t = tr(lng);

  // The read after the sync is the one that fails.
  settlement.stateFailsOn = [settlement.stateAsks.length + 1];
  await userEvent.click(check(canvas, S.s1));
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-sync")).toBeEnabled(), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-settlement-sync"));
  await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(canvas.getByTestId("swx-settlement-sync-state-failed")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settlement-sync-state-failed")).toHaveTextContent(t("swx:panel.sync.stateFailed"));
  await expect(canvas.getByTestId("swx-settlement-sync-posted")).toHaveTextContent(t("swx:panel.sync.posted", { n: 1 }));
  await expect(canvas.queryByTestId("swx-settlement-sync-bar")).toBeNull();
  for (const id of [S.s1, S.s6, S.s7, S.s10]) {
    await expect(canvas.queryByTestId(`swx-settlement-row-${id}-check`)).toBeNull();
  }
  await expect(mark(canvas, S.s2)).toBeNull();
  const failedAt = settlement.stateAsks.length;

  await userEvent.click(canvas.getByTestId("swx-settlement-sync-state-retry"));
  await waitFor(() => expect(mark(canvas, S.s1)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
  await expect(settlement.stateAsks).toHaveLength(failedAt + 1);
  await expect(canvas.queryByTestId("swx-settlement-sync-state-failed")).toBeNull();
  for (const id of [S.s6, S.s7, S.s10]) {
    await expect(check(canvas, id)).toBeVisible();
  }
  await expect(canvas.getByTestId("swx-settlement-sync-all")).toHaveTextContent(t("swx:panel.sync.all", { n: 3 }));
  await expect(settlement.syncs).toHaveLength(1);

  return canvas;
}

export const ReReadFails: Story = {
  name: "The marks' re-read after a sync fails — said, nothing offered from the old marks; Try again",
  beforeEach: settling(),
  play: async ({ canvasElement }) => {
    await reReadFails(canvasElement, "en");
  },
};

export const ReReadFailsId: Story = {
  name: "The marks' re-read fails (id)",
  beforeEach: settling(),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await reReadFails(canvasElement, "id");

    await expect(canvas.getByTestId("swx-settlement-sync-posted")).toHaveTextContent("1 dicatat di penyelesaian");
  },
};
