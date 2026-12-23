import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import { sessionScenario } from "../../../../../.storybook/sessionScenario";
import { addShopForStory } from "../../../../../.storybook/shopStub";
import { rpcError } from "../../../../api/clients";
import { Role } from "../../../../gen/warehouse/role_base/v1/role_pb";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import { fakeLocalStore } from "../../../localStoreFake";
import type { FakeLocalStore } from "../../../localStoreFake";
import { extensionLocalStore } from "../../../platform";
import type { TiktokStatementRecord } from "../../../tiktok/settlementReader";
import { EXTENSION_TEAM_KEY } from "../../../team";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { TIKTOK_SHOP, serviceWorker, withServiceWorker } from "./tiktokKit";
import { PAGE_URL, openPenyelesaian, row, secondsOf } from "./tiktokSettlementKit";
import type { Lng } from "./tiktokSettlementKit";
import { STATE_READ_FAULT, SYNC_PAGE_1, T, detailAsks, ours, sellerCenterWithSync, settlingTiktok } from "./tiktokSyncKit";

// PENYELESAIAN ON A TIKTOK SHOP TAB — WHERE EACH SELESAI ROW STANDS IN OUR SETTLEMENT, AND THE SHOP IT SYNCS INTO
// (the-extension-syncs-tiktok-statement-transactions; the-panel-also-reads-tiktok-shop, step 5 — #311 phase 2b): the live
// panel on Seller Center's Transaksi page, its rows read through the service worker's routes over the fake Seller Center
// tab (./tiktokKit.tsx), our settlement the importer fake (./tiktokSyncKit.ts — TiktokStatementSyncState and
// TiktokStatementSync on the app's own importer client, every request recorded). Here: the marks of each kind, read once
// per page of Selesai rows for the picked TikTok shop; the shop remembered for the open TikTok shop; no shop picked;
// Untuk Dibayar showing none of it; a state read that fails; signed out of the warehouse; a person who may not sync; 360
// px. The sync itself: TiktokSettlementSyncMove.stories.tsx. 400 px, English and Indonesian. MADE-UP rows and shops.

let memory: FakeLocalStore = fakeLocalStore();

const meta = {
  title: "Extension/Side Panel/TikTok Settlement Sync",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: PAGE_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker([]);
    const restore = settlingTiktok()();
    memory = fakeLocalStore();
    const store = memory;
    const get = spyOn(extensionLocalStore, "get").mockImplementation((key) => store.get(key));
    const set = spyOn(extensionLocalStore, "set").mockImplementation((key, value) => store.set(key, value));
    const remove = spyOn(extensionLocalStore, "remove").mockImplementation((key) => store.remove(key));
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    return () => {
      restore();
      get.mockRestore();
      set.mockRestore();
      remove.mockRestore();
      warn.mockRestore();
    };
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

const tr = (lng: Lng) => (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });
const SYNC = "swx-tiktok-settlement-sync";
const mark = (canvas: Canvas, n: number) => canvas.queryByTestId(`${SYNC}-mark-${T(n)}`);
const check = (canvas: Canvas, n: number) => canvas.queryByTestId(`${SYNC}-check-${T(n)}`);
const shopBox = (canvas: Canvas) => within(canvas.getByTestId(`${SYNC}-shop`)).getByRole("combobox");

/** The memory key of the made-up TikTok shop Seller Center has open (#307's key). */
const TIKTOK_KEY = `swx.shopMemory.tiktok.shop:${TIKTOK_SHOP.sellerId}`;

/** A Selesai row as the state read must ask about it — counted here from the made-up record, never by the code. */
const stateRow = (r: TiktokStatementRecord) => ({
  statementDetailId: String(r.statement_detail_id),
  tradeType: Number(r.trade_type),
  otherFeeType: r.other_fee === undefined ? 0 : Number(r.other_fee.type),
  settlementStatus: 2,
  settledAt: secondsOf(r.settlement_time),
});

// ── The marks, for the shop the tab opens on ─────────────────────────────────────────────────────────────────────

async function marksOfEachKind(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  const t = tr(lng);

  // Sinkron ke toko opens on the team's ONLY TikTok shop the person may write on — under the segments, above the head.
  await waitFor(() => expect(shopBox(canvas)).toHaveValue("Melati TikTok"), { timeout: 5000 });
  await expect(canvas.getByTestId(`${SYNC}-shop`)).toHaveAttribute("data-shop-id", "25");
  await expect(canvas.getByTestId("swx-tiktok-settlement")).toHaveTextContent(t("swx:panel.sync.shop"));
  await expect(canvas.getByTestId(`${SYNC}-shop`).getBoundingClientRect().top).toBeGreaterThanOrEqual(
    canvas.getByTestId("swx-tiktok-settlement-period").getBoundingClientRect().bottom,
  );
  await expect(canvas.getByTestId(`${SYNC}-shop`).getBoundingClientRect().bottom).toBeLessThanOrEqual(
    canvas.getByTestId("swx-tiktok-settlement-head").getBoundingClientRect().top,
  );
  await expect(canvas.queryByTestId(`${SYNC}-pick-shop`)).toBeNull();
  await expect(canvas.queryByTestId(`${SYNC}-remembered`)).toBeNull();

  // ONE state read for page 1's Selesai rows, for the panel's team and that shop — each row's type, kind, status 2 and
  // settlement time (seconds).
  await waitFor(() => expect(mark(canvas, 32)).toBeVisible(), { timeout: 5000 });
  await expect(ours.stateAsks).toEqual([{ teamId: 12n, shopId: 25n, rows: SYNC_PAGE_1.map(stateRow) }]);

  // A mark per kind, beside the row's date, in Shopee's words and look; none on a syncable row.
  await expect(mark(canvas, 32)).toHaveAttribute("data-state", "synced");
  await expect(mark(canvas, 32)).toHaveTextContent(t("swx:panel.sync.state.synced"));
  await expect(mark(canvas, 32)!.parentElement).toContainElement(row(canvas, 32, "-date"));
  await expect(mark(canvas, 33)).toHaveAttribute("data-state", "before_file_line");
  await expect(mark(canvas, 33)).toHaveTextContent(t("swx:panel.sync.state.beforeFileLine"));
  await expect(mark(canvas, 34)).toHaveAttribute("data-state", "not_mapped");
  await expect(mark(canvas, 34)).toHaveTextContent(t("swx:panel.sync.state.notMapped"));
  for (const n of [31, 35, 36]) {
    await expect(mark(canvas, n)).toBeNull();
  }

  // A checkbox on each syncable row only — and the bar over the rows: Pilih semua (3), Sinkronkan (0) held.
  for (const n of [31, 35, 36]) {
    await expect(check(canvas, n)).toBeVisible();
  }
  for (const n of [32, 33, 34]) {
    await expect(check(canvas, n)).toBeNull();
  }
  await expect(canvas.getByTestId(`${SYNC}-all`)).toHaveTextContent(t("swx:panel.sync.all", { n: 3 }));
  await expect(canvas.getByTestId(SYNC)).toHaveTextContent(t("swx:panel.sync.buttonCount", { n: 0 }));
  await expect(canvas.getByTestId(SYNC)).toBeDisabled();
  await expect(canvas.getByTestId(`${SYNC}-bar`).getBoundingClientRect().bottom).toBeLessThanOrEqual(
    canvas.getByTestId("swx-tiktok-settlement-rows").getBoundingClientRect().top,
  );
  // Nothing read from Seller Center's details and nothing synced by reading.
  await expect(detailAsks()).toEqual([]);
  await expect(ours.syncs).toEqual([]);

  return canvas;
}

export const MarksOfEachKind: Story = {
  name: "Marks — in San, before the file line, not mapped; a checkbox on each syncable row; Muat Lagi asks page 2 only",
  play: async ({ canvasElement }) => {
    const canvas = await marksOfEachKind(canvasElement, "en");

    // Muat Lagi: ONE more state read, for page 2's rows only — page 1 is not asked again.
    await userEvent.click(canvas.getByTestId("swx-tiktok-settlement-more"));
    await waitFor(() => expect(mark(canvas, 38)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
    await expect(ours.stateAsks).toHaveLength(2);
    await expect(ours.stateAsks[1]!.rows.map((r) => r.statementDetailId)).toEqual([T(37), T(38)]);
    await expect(check(canvas, 37)).toBeVisible();
    await expect(canvas.getByTestId(`${SYNC}-all`)).toHaveTextContent("Select all (4)");
  },
};

export const MarksOfEachKindId: Story = {
  name: "Marks — each kind (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await marksOfEachKind(canvasElement, "id");

    await expect(mark(canvas, 32)).toHaveTextContent("Sudah di San");
    await expect(mark(canvas, 33)).toHaveTextContent("Sudah lewat impor file");
    await expect(mark(canvas, 34)).toHaveTextContent("Belum dipetakan");
    await expect(canvas.getByTestId(SYNC)).toHaveTextContent("Sinkronkan (0)");
    await expect(canvas.getByTestId("swx-tiktok-settlement")).toHaveTextContent("Sinkron ke toko");
  },
};

// ── No shop picked ───────────────────────────────────────────────────────────────────────────────────────────────

/** The panel's team is Toko Kenanga (13), which has no TikTok shop: nothing picked — a hint, no mark, no checkbox, no
 *  bar, no read; a row's own Sinkronkan held, with its hint. */
async function noShopPicked(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId(`${SYNC}-pick-shop`)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId(`${SYNC}-pick-shop`)).toHaveTextContent(t("swx:panel.tiktokSettlement.sync.pickShopHint"));
  await expect(canvas.getByTestId(`${SYNC}-shop`)).toHaveAttribute("data-shop-id", "0");
  await waitFor(() => expect(row(canvas, 31)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId(`${SYNC}-bar`)).toBeNull();
  for (const n of [31, 32, 33, 34, 35, 36]) {
    await expect(check(canvas, n)).toBeNull();
    await expect(mark(canvas, n)).toBeNull();
  }

  await userEvent.click(row(canvas, 31, "-toggle"));
  await waitFor(() => expect(canvas.getByTestId(`${SYNC}-one-${T(31)}`)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId(`${SYNC}-one-${T(31)}`)).toBeDisabled();
  await expect(canvas.getByTestId(`${SYNC}-one-${T(31)}-hint`)).toHaveTextContent(t("swx:panel.tiktokSettlement.sync.pickShopFirst"));
  await expect(ours.stateAsks).toEqual([]);
  await expect(ours.syncs).toEqual([]);

  return canvas;
}

const onKenanga = () => {
  window.localStorage.setItem(EXTENSION_TEAM_KEY, "13");
};

export const NoShopPicked: Story = {
  name: "No TikTok shop picked — a hint, nothing marked or offered, Sinkronkan held",
  beforeEach: onKenanga,
  play: async ({ canvasElement }) => {
    await noShopPicked(canvasElement, "en");
  },
};

export const NoShopPickedId: Story = {
  name: "No TikTok shop picked (id)",
  beforeEach: onKenanga,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await noShopPicked(canvasElement, "id");

    await expect(canvas.getByTestId(`${SYNC}-pick-shop`)).toHaveTextContent("Pilih toko TikTok Shop");
  },
};

// ── The shop remembered for the open TikTok shop ─────────────────────────────────────────────────────────────────

export const RemembersTheTiktokShop: Story = {
  name: "Two TikTok shops — the one remembered for this TikTok shop starts with its hint; a pick is remembered and re-marks",
  beforeEach: () => {
    addShopForStory({ id: 27n, teamId: 12n, name: "Melati TikTok Kedua", shopCode: "MEL-TIK2", marketplace: Marketplace.TIKTOK });
    memory.values.set(TIKTOK_KEY, "27");
  },
  play: async ({ canvasElement }) => {
    const canvas = await openPenyelesaian(canvasElement);

    // #307's key, TikTok's own: the remembered shop starts, with Diingat untuk <the TikTok shop>; its marks asked for it.
    await waitFor(() => expect(shopBox(canvas)).toHaveValue("Melati TikTok Kedua"), { timeout: 5000 });
    await expect(canvas.getByTestId(`${SYNC}-remembered`)).toHaveTextContent(`Remembered for ${TIKTOK_SHOP.name}`);
    await waitFor(() => expect(ours.stateAsks).toHaveLength(1), { timeout: 5000 });
    await expect(ours.stateAsks[0]).toMatchObject({ teamId: 12n, shopId: 27n });
    await expect(callsOf(extensionLocalStore.get).map((call) => call[0])).toEqual([TIKTOK_KEY]);

    // The person picks Melati TikTok: remembered for this TikTok shop, the hint goes, its marks are asked.
    const field = within(canvas.getByTestId(`${SYNC}-shop`));
    await userEvent.click(field.getByTestId("shop-select"));
    const option = await field.findByTestId("shop-select-option-25");
    await waitFor(() => expect(option).toBeVisible());
    await expect(field.queryByTestId("shop-select-option-21")).toBeNull();
    await userEvent.click(option);
    await waitFor(() => expect(memory.writes).toEqual([{ set: TIKTOK_KEY, value: "25" }]));
    await waitFor(() => expect(canvas.getByTestId(`${SYNC}-shop`)).toHaveAttribute("data-shop-id", "25"), { timeout: 5000 });
    await expect(canvas.queryByTestId(`${SYNC}-remembered`)).toBeNull();
    await waitFor(() => expect(ours.stateAsks).toHaveLength(2), { timeout: 5000 });
    await expect(ours.stateAsks[1]).toMatchObject({ teamId: 12n, shopId: 25n });
  },
};

// ── Untuk Dibayar ────────────────────────────────────────────────────────────────────────────────────────────────

export const ToSettleShowsNoSync: Story = {
  name: "Untuk Dibayar — none of the sync: no shop, no mark, no checkbox, no bar, no Sinkronkan, no read",
  beforeEach: () => {
    // Untuk Dibayar answers late: Selesai's rows stay on screen meanwhile, dimmed (rule 10).
    sellerCenterWithSync([], 1500);
  },
  play: async ({ canvasElement }) => {
    const canvas = await openPenyelesaian(canvasElement);
    await waitFor(() => expect(mark(canvas, 32)).toBeVisible(), { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("swx-tiktok-settlement-status-toSettle"));
    // While its first page reads, the kept Selesai rows are no longer marked nor offered — Untuk Dibayar is picked.
    await waitFor(() => expect(canvas.getByTestId("swx-tiktok-settlement")).toHaveAttribute("data-status", "toSettle"), { timeout: 5000 });
    await expect(row(canvas, 32)).toBeInTheDocument();
    await expect(mark(canvas, 32)).toBeNull();
    await expect(check(canvas, 31)).toBeNull();
    await expect(canvas.queryByTestId(`${SYNC}-bar`)).toBeNull();

    await waitFor(() => expect(row(canvas, 41)).toBeVisible(), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(canvas.queryByTestId(`${SYNC}-shop`)).toBeNull();
    await expect(canvas.queryByTestId(`${SYNC}-pick-shop`)).toBeNull();
    await expect(canvas.queryByTestId(`${SYNC}-bar`)).toBeNull();
    await expect(within(canvas.getByTestId("swx-tiktok-settlement")).queryByRole("checkbox")).toBeNull();
    await expect(canvas.queryByTestId(`${SYNC}-mark-${T(41)}`)).toBeNull();
    await userEvent.click(row(canvas, 41, "-toggle"));
    await waitFor(() => expect(canvas.getByTestId(`swx-tiktok-settlement-detail-${T(41)}`)).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId(`${SYNC}-one-${T(41)}`)).toBeNull();
    // Its rows were never asked about.
    await expect(ours.stateAsks.flatMap((ask) => ask.rows.map((r) => r.statementDetailId))).not.toContain(T(41));

    // Back on Selesai: the shop as it was, the marks again.
    await userEvent.click(canvas.getByTestId("swx-tiktok-settlement-status-settled"));
    await waitFor(() => expect(mark(canvas, 32)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
    await expect(canvas.getByTestId(`${SYNC}-shop`)).toHaveAttribute("data-shop-id", "25");
    await expect(check(canvas, 31)).toBeVisible();
  },
};

// ── The state read fails ─────────────────────────────────────────────────────────────────────────────────────────

/** The first state read fails: under the picker the alert says so, the app's words for the error and Coba lagi; no
 *  mark, no checkbox, no bar; T31's own Sinkronkan held, saying the same. Coba lagi → ONE more read → the marks. */
async function stateReadFails(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId(`${SYNC}-state-failed`)).toBeVisible(), { timeout: 5000 });
  const alert = canvas.getByTestId(`${SYNC}-state-failed`);
  await expect(alert).toHaveTextContent(t("swx:panel.sync.stateFailed"));
  await expect(canvas.getByTestId(`${SYNC}-state-failed-error`)).toHaveTextContent(rpcError(STATE_READ_FAULT()));
  await expect(alert).not.toHaveTextContent("the tiktok sync state index is not there yet");
  await expect(canvas.getByTestId(`${SYNC}-state-retry`)).toHaveTextContent(t("swx:panel.sync.stateRetry"));
  await expect(alert.getBoundingClientRect().top).toBeGreaterThanOrEqual(canvas.getByTestId(`${SYNC}-shop`).getBoundingClientRect().bottom);

  await expect(canvas.queryByTestId(`${SYNC}-bar`)).toBeNull();
  for (const n of [31, 32, 33, 34, 35, 36]) {
    await expect(check(canvas, n)).toBeNull();
    await expect(mark(canvas, n)).toBeNull();
  }
  await userEvent.click(row(canvas, 31, "-toggle"));
  await waitFor(() => expect(canvas.getByTestId(`${SYNC}-one-${T(31)}`)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId(`${SYNC}-one-${T(31)}`)).toBeDisabled();
  await expect(canvas.getByTestId(`${SYNC}-one-${T(31)}-hint`)).toHaveTextContent(t("swx:panel.sync.stateFailed"));
  await expect(ours.stateAsks).toHaveLength(1);

  // Coba lagi: the same read once more — it answers.
  await userEvent.click(canvas.getByTestId(`${SYNC}-state-retry`));
  await waitFor(() => expect(mark(canvas, 32)).toHaveAttribute("data-state", "synced"), { timeout: 5000 });
  await expect(ours.stateAsks).toHaveLength(2);
  await expect(ours.stateAsks[1]).toEqual(ours.stateAsks[0]);
  await expect(canvas.queryByTestId(`${SYNC}-state-failed`)).toBeNull();
  for (const n of [31, 35, 36]) {
    await expect(check(canvas, n)).toBeVisible();
  }
  await expect(canvas.getByTestId(`${SYNC}-one-${T(31)}`)).toBeEnabled();
  await expect(canvas.queryByTestId(`${SYNC}-one-${T(31)}-hint`)).toBeNull();
  await expect(ours.syncs).toEqual([]);

  return canvas;
}

const firstStateReadFails = () => {
  ours.stateFailsOn = [1];
};

export const StateReadFails: Story = {
  name: "The state read fails — said under the picker, nothing offered; Try again → the marks",
  beforeEach: firstStateReadFails,
  play: async ({ canvasElement }) => {
    await stateReadFails(canvasElement, "en");
  },
};

export const StateReadFailsId: Story = {
  name: "The state read fails (id)",
  beforeEach: firstStateReadFails,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await stateReadFails(canvasElement, "id");

    await expect(canvas.getByTestId(SYNC)).toHaveTextContent("Sinkronkan (0)");
  },
};

// ── Signed out of the warehouse; a person who may not sync ───────────────────────────────────────────────────────

/** Signed out: Pesanan is the login; Penyelesaian lists Seller Center as before — on Selesai one line says where to
 *  sign in (Shopee's words); no shop, no mark, no checkbox, no read of ours; Untuk Dibayar not even the line. */
async function signedOut(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId("swx-tab-settlement")).toBeVisible(), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(row(canvas, 31)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId(`${SYNC}-signed-out`)).toHaveTextContent(t("swx:panel.sync.signedOut"));
  await expect(canvas.queryByTestId(`${SYNC}-shop`)).toBeNull();
  await expect(canvas.queryByTestId(`${SYNC}-bar`)).toBeNull();
  await expect(check(canvas, 31)).toBeNull();
  await expect(mark(canvas, 32)).toBeNull();
  await userEvent.click(row(canvas, 31, "-toggle"));
  await waitFor(() => expect(canvas.getByTestId(`swx-tiktok-settlement-detail-${T(31)}`)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId(`${SYNC}-one-${T(31)}`)).toBeNull();
  await expect(ours.stateAsks).toEqual([]);

  await userEvent.click(canvas.getByTestId("swx-tiktok-settlement-status-toSettle"));
  await waitFor(() => expect(row(canvas, 41)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId(`${SYNC}-signed-out`)).toBeNull();

  return canvas;
}

export const SignedOut: Story = {
  name: "Signed out of the warehouse — the list as before, one line on Selesai, no sync",
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    await signedOut(canvasElement, "en");
  },
};

export const SignedOutId: Story = {
  name: "Signed out of the warehouse (id)",
  beforeEach: () => {
    extensionSession(false);
  },
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await signedOut(canvasElement, "id");

    await userEvent.click(canvas.getByTestId("swx-tiktok-settlement-status-settled"));
    await waitFor(() => expect(canvas.getByTestId(`${SYNC}-signed-out`)).toHaveTextContent("Masuk ke San Warehouse"), { timeout: 5000 });
  },
};

export const MayNotSync: Story = {
  name: "A warehouse role — none of the sync: no shop, no hint, no mark, no read",
  beforeEach: () => {
    // The memberships answer this role in both selling teams: not one the importer lets sync.
    sessionScenario.role = Role.WAREHOUSE_ADMIN;
  },
  play: async ({ canvasElement }) => {
    const canvas = await openPenyelesaian(canvasElement);

    await waitFor(() => expect(row(canvas, 31)).toBeVisible(), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(canvas.queryByTestId(`${SYNC}-shop`)).toBeNull();
    await expect(canvas.queryByTestId(`${SYNC}-pick-shop`)).toBeNull();
    await expect(canvas.queryByTestId(`${SYNC}-signed-out`)).toBeNull();
    await expect(canvas.queryByTestId(`${SYNC}-bar`)).toBeNull();
    await expect(check(canvas, 31)).toBeNull();
    await userEvent.click(row(canvas, 31, "-toggle"));
    await waitFor(() => expect(canvas.getByTestId(`swx-tiktok-settlement-detail-${T(31)}`)).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId(`${SYNC}-one-${T(31)}`)).toBeNull();
    // Nothing of ours is asked for this role — no state read, no detail, no sync.
    await expect(ours.stateAsks).toEqual([]);
    await expect(detailAsks()).toEqual([]);
    await expect(ours.syncs).toEqual([]);
  },
};

// ── The narrow column ────────────────────────────────────────────────────────────────────────────────────────────

export const At360: Story = {
  name: "At 360 — the shop, the bar, the marks and the checkboxes fit",
  parameters: { panelWidth: 360 },
  play: async ({ canvasElement }) => {
    const canvas = await openPenyelesaian(canvasElement);
    await waitFor(() => expect(check(canvas, 31)).toBeVisible(), { timeout: 5000 });
    await userEvent.click(check(canvas, 31)!);
    await waitFor(() => expect(canvas.getByTestId(SYNC)).toBeEnabled(), { timeout: 5000 });

    for (const testId of ["swx-panel", "swx-tiktok-settlement", `${SYNC}-shop`, `${SYNC}-bar`, "swx-tiktok-settlement-rows", `swx-tiktok-settlement-row-${T(33)}`]) {
      const el = canvas.getByTestId(testId);
      await expect(el.scrollWidth, testId).toBeLessThanOrEqual(el.clientWidth);
    }
    // The bar's button stays whole beside Pilih semua.
    const button = canvas.getByTestId(SYNC).getBoundingClientRect();
    const bar = canvas.getByTestId(`${SYNC}-bar`).getBoundingClientRect();
    await expect(button.right).toBeLessThanOrEqual(bar.right);
  },
};
