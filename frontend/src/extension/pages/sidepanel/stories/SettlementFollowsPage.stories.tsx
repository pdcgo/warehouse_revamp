import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import i18n from "../../../../i18n/config";
import { formatUnixDateShort } from "../../../../lib/datetime";
import { userEvent } from "../../../../lib/userEventStory";
import type { PanelTab } from "../../../platform";
import type { WalletTransaction } from "../../../shopee/settlement";
import { WALLET_TRANSACTION_TYPES } from "../../../shopee/settlementReader";
import type { ShopeeWalletPageAnswer, ShopeeWalletPageRun } from "../../../shopee/settlementReader";
import { WalletFilterSourceProvider } from "../../../walletFilter/follow";
import type { WalletFilterSource } from "../../../walletFilter/follow";
import { FILTER_KIND } from "../../../walletFilter/protocol";
import type { FilterMessage, WalletFilter } from "../../../walletFilter/protocol";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { WALLET_URL, at, openPenyelesaian, rowIds, scene, serviceWorker, tx, withServiceWorker } from "./settlementKit";
import type { Lng } from "./settlementKit";

// PENYELESAIAN FOLLOWS THE WALLET PAGE'S FILTER (penyelesaian-lists-shopees-income — its 🔄 *On the wallet page,
// Penyelesaian follows the page's filter*; owner: "when i click "terapkan" in filter, settlement not refresh", A): while
// the panel's OWN tab (the tab it was opened on — the-side-panel-belongs-to-the-tab-it-was-opened-on) shows Seller
// Centre's wallet page, the tab lists what the page's own filter asks — its time and its types, sent verbatim — and
// reads again at each new list request the page makes (Terapkan, Atur Ulang, a date pick); its own direction and period
// hide and a line names the page's dates; its tab on any other page → its own filters, as before.
//
// The live panel (`SidePanelForTab`) over the SAME routes the service worker serves — settlementKit.tsx's fake Seller
// Centre tab, its wallet reader here answering MADE-UP transactions of the asked types only; the page's side is a fake
// `WalletFilterSource` — the panel's tab, the bridge's answer to the panel's ask (`wallet.last`) and the bridge's message
// at each new request (`pageAsks`, from its tab). `scene.runs` records every read the tab was asked. Every story at
// 400px, English and Indonesian. Made-up values only — this repo is public.

const INCOME_URL = "https://seller.shopee.co.id/portal/finance/income";
const WALLET_TAB = 9;
const OTHER_WALLET_TAB = 7;
const CURSOR_2 = "cur-follow-page-2-00000000000000000000000000000";

/** "Transaksi Keluar" + Terapkan: 25 of the page's 50 types (a made-up pick — the page's own are not mapped). */
const OUT_TYPES = [402, 401, 404, 405, 460, 406, 407, 408, 412, 415, 416, 417, 411, 461, 413, 414, 418, 419, 462, 463, 465, 4001, 4000, 801, 802];
/** 1 Dec 2026 00:00 WIB … 5 Dec 2026 23:59:59 WIB, and 1–30 Nov 2026 WIB — unix seconds. */
const DEC_1 = 1_796_058_000;
const DEC_5_END = 1_796_489_999;
const NOV_1 = 1_793_466_000;
const NOV_30_END = 1_796_057_999;
const KELUAR_DEC: WalletFilter = { begin_time: DEC_1, end_time: DEC_5_END, transaction_types: OUT_TYPES };
const SEMUA_NOV: WalletFilter = { begin_time: NOV_1, end_time: NOV_30_END, transaction_types: [...WALLET_TRANSACTION_TYPES] };

/** Page 1 — an order's income (101), a withdrawal (4000, money out). Page 2 — a payment with the balance (4001). */
const PAGE_1: WalletTransaction[] = [
  tx("7800000000000000101", 101, 2, 98_500, at(9), { order_id: 900000011, order_sn: "261202SWXF0001", user_name: "pembeli.ikut" }),
  tx("7800000000000004000", 4000, 3, -150_000, at(8)),
];
const PAGE_2: WalletTransaction[] = [tx("7800000000000004001", 4001, 3, 12_000, at(5))];

/** Seller Centre's answers: only the ASKED types, as the real read; page 2 only by the cursor page 1 gave. */
function sellerCentre(run: ShopeeWalletPageRun): ShopeeWalletPageAnswer {
  const asked = (list: WalletTransaction[]) => list.filter((t) => run.types.includes(t.transaction_type as number));

  if (run.cursor === undefined) {
    return { signedIn: true, given: true, transactions: asked(PAGE_1), nextCursor: CURSOR_2, hasMore: true };
  }

  return run.cursor === CURSOR_2
    ? { signedIn: true, given: true, transactions: asked(PAGE_2), nextCursor: "", hasMore: false }
    : { signedIn: true, given: false, code: 90003, message: "unknown cursor" };
}

/** The wallet page's side: the panel's tab, its bridge's last filter, the panel's asks, the panel's listeners. */
const wallet = {
  tab: { id: WALLET_TAB, url: WALLET_URL } as PanelTab | undefined,
  /** What the wallet tab's bridge answers the panel's ask — its last filter; null: the page has asked nothing. */
  last: null as FilterMessage | null,
  asks: [] as number[],
  onTab: undefined as ((tab: PanelTab | undefined) => void) | undefined,
  listeners: new Set<(message: unknown, senderTabId: number | undefined) => void>(),
};

const source: WalletFilterSource = {
  watchPanelTab: (onTab) => {
    wallet.onTab = onTab;
    onTab(wallet.tab);

    return () => {
      wallet.onTab = undefined;
    };
  },
  ask: async (tabId) => {
    wallet.asks.push(tabId);

    return tabId === WALLET_TAB ? wallet.last : undefined;
  },
  onTabMessage: (listener) => {
    wallet.listeners.add(listener);

    return () => void wallet.listeners.delete(listener);
  },
};

/** The wallet page (tab 9) asking its list with `filter` — its bridge numbers it and tells the extension. */
function pageAsks(filter: WalletFilter): void {
  wallet.last = { kind: FILTER_KIND, filter, seq: (wallet.last?.seq ?? 0) + 1 };
  for (const listener of [...wallet.listeners]) listener(wallet.last, WALLET_TAB);
}

/** Another tab (7) showing a wallet page asking ITS list — its own bridge's message. */
function otherTabAsks(filter: WalletFilter): void {
  for (const listener of [...wallet.listeners]) listener({ kind: FILTER_KIND, filter, seq: 1 }, OTHER_WALLET_TAB);
}

/** The panel's tab loading another page — the same tab, a new address. */
function moveTo(url: string): void {
  wallet.tab = { id: wallet.tab?.id, url };
  wallet.onTab?.(wallet.tab);
}

/** A story's start: the panel's tab and what the wallet page has asked (`parameters.panelTab`, `.pageFilter`). */
function setUp(parameters: Record<string, unknown>): void {
  serviceWorker(sellerCentre);
  wallet.tab = (parameters.panelTab as PanelTab | undefined) ?? { id: WALLET_TAB, url: WALLET_URL };
  wallet.last = parameters.pageFilter ? { kind: FILTER_KIND, filter: parameters.pageFilter as WalletFilter, seq: 1 } : null;
  wallet.asks = [];
  wallet.onTab = undefined;
  wallet.listeners.clear();
}

const withWalletPage: Decorator = (Story) => (
  <WalletFilterSourceProvider source={source}>
    <Story />
  </WalletFilterSourceProvider>
);

const meta = {
  title: "Extension/Side Panel/Penyelesaian follows the page",
  component: SidePanelForTab,
  decorators: [withWalletPage, inPanelFrame, withAuth, withServiceWorker],
  args: { url: WALLET_URL },
  parameters: { pageFilter: KELUAR_DEC },
  beforeEach: ({ parameters }) => {
    extensionSession(true);
    setUp(parameters);
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    return () => warn.mockRestore();
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

/** The line's range, written here apart from the code under test: the panel's short date of each end, in WIB. */
const range = (filter: WalletFilter, lng: Lng) =>
  i18n.t("swx:panel.settlement.followsPageRange", { from: formatUnixDateShort(BigInt(filter.begin_time)), to: formatUnixDateShort(BigInt(filter.end_time)), lng });

/** Following: the line with the page's dates, the tab's own direction and period gone. */
async function expectFollowing(canvas: Canvas, filter: WalletFilter, lng: Lng) {
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-follows-page")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settlement-follows-page")).toHaveTextContent(i18n.t("swx:panel.settlement.followsPage", { lng }));
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-follows-page-range")).toHaveTextContent(range(filter, lng)));
  await expect(canvas.queryByTestId("swx-settlement-flow")).toBeNull();
  await expect(canvas.queryByTestId("swx-settlement-period")).toBeNull();
  await expect(canvas.getByTestId("swx-settlement")).toHaveAttribute("data-follows", "page");
}

/** Its own filters, as before: the direction and the period, no line. */
async function expectOwnFilters(canvas: Canvas) {
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-flow")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settlement-period")).toBeVisible();
  await expect(canvas.queryByTestId("swx-settlement-follows-page")).toBeNull();
  await expect(canvas.getByTestId("swx-settlement")).toHaveAttribute("data-follows", "own");
}

/** A read the tab was asked with exactly the page's filter — its time and its types verbatim, 20 a page. */
const askedWith = (run: ShopeeWalletPageRun | undefined, filter: WalletFilter) =>
  expect({ beginTime: run?.beginTime, endTime: run?.endTime, types: run?.types, limit: run?.limit }).toEqual({
    beginTime: filter.begin_time,
    endTime: filter.end_time,
    types: filter.transaction_types,
    limit: 20,
  });

// ── Following the page: the line, the rows of its filter, Muat Lagi with it ────────────────────────────────────────

async function following(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);

  // The panel asked the wallet tab for its last filter and read with it — only the money out the page asked.
  await expectFollowing(canvas, KELUAR_DEC, lng);
  await waitFor(() => expect(rowIds(canvas)).toEqual(["7800000000000004000"]), { timeout: 5000 });
  await expect(wallet.asks).toEqual([WALLET_TAB]);
  await expect(scene.runs).toHaveLength(1);
  askedWith(scene.runs[0], KELUAR_DEC);
  await expect(scene.runs[0]).not.toHaveProperty("cursor");

  // Muat Lagi pages with the page's filter.
  await userEvent.click(canvas.getByTestId("swx-settlement-more"));
  await waitFor(() => expect(rowIds(canvas)).toEqual(["7800000000000004000", "7800000000000004001"]), { timeout: 5000 });
  askedWith(scene.runs[1], KELUAR_DEC);
  await expect(scene.runs[1]!.cursor).toBe(CURSOR_2);

  return canvas;
}

export const FollowsThePage: Story = {
  name: "Follows the wallet page's filter",
  play: async ({ canvasElement }) => {
    await following(canvasElement, "en");
  },
};

export const FollowsThePageId: Story = {
  name: "Mengikuti filter halaman (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await following(canvasElement, "id");

    await expect(canvas.getByTestId("swx-settlement-follows-page")).toHaveTextContent("Mengikuti filter halaman Shopee");
  },
};

// ── A new filter on the page (Terapkan) → a new read ─────────────────────────────────────────────────────────────────

async function newFilter(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);
  await waitFor(() => expect(rowIds(canvas)).toEqual(["7800000000000004000"]), { timeout: 5000 });

  // The person picks November and every type on the page, then Terapkan: the page asks again — the panel reads again.
  pageAsks(SEMUA_NOV);
  await waitFor(() => expect(scene.runs).toHaveLength(2), { timeout: 5000 });
  askedWith(scene.runs[1], SEMUA_NOV);
  await expect(scene.runs[1]).not.toHaveProperty("cursor");
  await expectFollowing(canvas, SEMUA_NOV, lng);
  await waitFor(() => expect(rowIds(canvas)).toEqual(["7800000000000000101", "7800000000000004000"]), { timeout: 5000 });

  // Terapkan again with nothing changed: a new request of the page, so a new read.
  pageAsks(SEMUA_NOV);
  await waitFor(() => expect(scene.runs).toHaveLength(3), { timeout: 5000 });
  askedWith(scene.runs[2], SEMUA_NOV);

  return canvas;
}

export const NewFilterReadsAgain: Story = {
  name: "A new filter on the page reads again",
  play: async ({ canvasElement }) => {
    await newFilter(canvasElement, "en");
  },
};

export const NewFilterReadsAgainId: Story = {
  name: "Filter baru di halaman, dibaca lagi (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await newFilter(canvasElement, "id");
  },
};

export const AnotherTabsFilterIgnored: Story = {
  name: "Another tab's filter is not followed",
  play: async ({ canvasElement }) => {
    const canvas = await openPenyelesaian(canvasElement);
    await waitFor(() => expect(rowIds(canvas)).toEqual(["7800000000000004000"]), { timeout: 5000 });

    // Another tab showing a wallet page asks its own list: the filter of the panel's tab stays.
    otherTabAsks(SEMUA_NOV);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(scene.runs).toHaveLength(1);
    await expectFollowing(canvas, KELUAR_DEC, "en");
    await expect(rowIds(canvas)).toEqual(["7800000000000004000"]);
  },
};

// ── Its tab on another page → its own filters; the tab back on the wallet page → follows again ─────────────────────

async function anotherTab(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await openPenyelesaian(canvasElement);

  // Its tab shows the income page: Semua over Bulan Ini, every one of the page's 50 types — as before; no tab asked.
  await expectOwnFilters(canvas);
  await waitFor(() => expect(scene.runs).toHaveLength(1), { timeout: 5000 });
  await expect(scene.runs[0]!.types).toEqual([...WALLET_TRANSACTION_TYPES]);
  await expect(wallet.asks).toEqual([]);
  await waitFor(() => expect(rowIds(canvas)).toEqual(["7800000000000000101", "7800000000000004000"]), { timeout: 5000 });

  // Its tab moves to the wallet page: the panel asks it and follows its filter.
  moveTo(WALLET_URL);
  await expectFollowing(canvas, KELUAR_DEC, lng);
  await waitFor(() => expect(rowIds(canvas)).toEqual(["7800000000000004000"]), { timeout: 5000 });
  await expect(wallet.asks).toEqual([WALLET_TAB]);
  askedWith(scene.runs.at(-1), KELUAR_DEC);

  // And back: its own filters again.
  moveTo(INCOME_URL);
  await expectOwnFilters(canvas);
  await waitFor(() => expect(rowIds(canvas)).toEqual(["7800000000000000101", "7800000000000004000"]), { timeout: 5000 });

  return canvas;
}

export const AnotherTabOwnFilters: Story = {
  name: "Its tab on another page keeps its own filters",
  args: { url: INCOME_URL },
  parameters: { panelTab: { id: WALLET_TAB, url: INCOME_URL } },
  play: async ({ canvasElement }) => {
    const canvas = await anotherTab(canvasElement, "en");

    await expect(canvas.getByTestId("swx-settlement-flow")).toHaveTextContent("AllInOut");
  },
};

export const AnotherTabOwnFiltersId: Story = {
  name: "Tabnya di halaman lain, filter sendiri (id)",
  args: { url: INCOME_URL },
  parameters: { panelTab: { id: WALLET_TAB, url: INCOME_URL } },
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await anotherTab(canvasElement, "id");

    await expect(canvas.getByTestId("swx-settlement-flow")).toHaveTextContent("SemuaMasukKeluar");
  },
};

export const NoPageFilterYet: Story = {
  name: "No filter from the page yet — own filters until it asks",
  parameters: { pageFilter: null },
  play: async ({ canvasElement }) => {
    const canvas = await openPenyelesaian(canvasElement);

    // The page has asked nothing yet: the panel's own filters, read as before.
    await expectOwnFilters(canvas);
    await waitFor(() => expect(scene.runs).toHaveLength(1), { timeout: 5000 });
    await expect(scene.runs[0]!.types).toEqual([...WALLET_TRANSACTION_TYPES]);
    await expect(wallet.asks).toEqual([WALLET_TAB]);

    // The page asks its list: followed from then on.
    pageAsks(KELUAR_DEC);
    await expectFollowing(canvas, KELUAR_DEC, "en");
    await waitFor(() => expect(scene.runs).toHaveLength(2), { timeout: 5000 });
    askedWith(scene.runs[1], KELUAR_DEC);
  },
};
