import { useState } from "react";
import type { Transport } from "@connectrpc/connect";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import { addShopForStory } from "../../../../../.storybook/shopStub";
import { orderDraftClient } from "../../../../api/clients";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import { fakeLocalStore } from "../../../localStoreFake";
import type { FakeLocalStore } from "../../../localStoreFake";
import { extensionLocalStore } from "../../../platform";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import type { DraftPush } from "../../../shopee/draftPush";
import type { PanelPage } from "../../../shopee/types";
import {
  SHOP_NAME,
  SHOP_USERNAME,
  answeringShopUsername,
  extensionSession,
  inPanelFrame,
  sampleOrder,
  withAuth,
} from "../../storyKit";
import { SidePanel, SidePanelForTab } from "../index";
import type { PanelShop } from "../shopUsername";
import type { TiktokPanelShop } from "../tiktokShop";
import { WALLET_URL, openPenyelesaian, scene, serviceWorker, withServiceWorker } from "./settlementKit";
import type { Lng } from "./settlementKit";
import { PAGE_1, sellerCentreWithSync, settlement, settling } from "./walletSyncKit";

// THE SHOP PICKERS REMEMBER THE DETECTED SELLER CENTRE SHOP (the-panel-has-two-tabs-pesanan-and-penyelesaian, *The panel
// remembers which of our shops a Seller Centre shop is*, owner A; pages/sidepanel/shopMemory.ts): the panel on a Shopee
// order, Seller Centre signed in as the kit's made-up shop (`shop` — what ShopUsername answered: toko.contoh, Shopee shop
// 900001). chrome.storage.local is a fake (localStoreFake.ts) under platform.ts's `extensionLocalStore` — every write
// recorded. Pesanan's Kirim and Penyelesaian's Sinkron ke toko (its rows and marks the wallet kits' fakes:
// ./settlementKit.tsx, ./walletSyncKit.ts). Toko Melati holds ONE Shopee shop (Melati Official, 21); most stories add a
// second (Melati Outlet, 26) so a remembered start differs from the one-shop start. 400px, English and Indonesian.
// MADE-UP shops only — this repo is public.

/** The Seller Centre shop the panel detected — and another one, for a switch. */
const DETECTED: PanelShop = { username: SHOP_USERNAME, shopName: SHOP_NAME, shopId: 900001n };
const ANOTHER: PanelShop = { username: "toko.lain", shopId: 900002n };
/** Where the memory keeps each (Shopee's shop id, shopMemory.ts). */
const KEY = "swx.shopMemory.shop:900001";
const ANOTHER_KEY = "swx.shopMemory.shop:900002";

/** Toko Melati's second Shopee shop. */
const MELATI_OUTLET = { id: 26n, teamId: 12n, name: "Melati Outlet", shopCode: "MEL-SHP2", marketplace: Marketplace.SHOPEE };

/** The story's chrome.storage.local — set fresh before each story. */
let memory: FakeLocalStore = fakeLocalStore();

/** The marks Penyelesaian reads (the wallet kit's defaults). */
const MARKED = settling();

const orderPage: PanelPage = { kind: "order", read: sampleOrder };

const meta = {
  title: "Extension/Side Panel/Shop Memory",
  component: SidePanel,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { page: orderPage, shop: DETECTED },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker(sellerCentreWithSync);
    memory = fakeLocalStore();
    const store = memory;
    const get = spyOn(extensionLocalStore, "get").mockImplementation((key) => store.get(key));
    const set = spyOn(extensionLocalStore, "set").mockImplementation((key, value) => store.set(key, value));
    const remove = spyOn(extensionLocalStore, "remove").mockImplementation((key) => store.remove(key));
    const push = spyOn(orderDraftClient, "orderDraftPush");
    const restoreMarks = MARKED();
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    return () => {
      get.mockRestore();
      set.mockRestore();
      remove.mockRestore();
      push.mockRestore();
      restoreMarks();
      warn.mockRestore();
    };
  },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

const tr = (lng: Lng) => (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });

/** A story's setup: Toko Melati gets its second Shopee shop. */
const withSecondShop = () => {
  addShopForStory(MELATI_OUTLET);
};

/** A story's setup: the memory already holds `shopId` for the detected shop. */
const remembering = (shopId: bigint, key = KEY) => () => {
  memory.values.set(key, shopId.toString());
};

const sendShop = (canvas: Canvas) => within(canvas.getByTestId("swx-send-shop")).getByRole("combobox");
const syncShop = (canvas: Canvas) => within(canvas.getByTestId("swx-settlement-sync-shop")).getByRole("combobox");
const sendHint = (canvas: Canvas) => canvas.queryByTestId("swx-shop-remembered-hint-send");
const syncHint = (canvas: Canvas) => canvas.queryByTestId("swx-shop-remembered-hint-sync");

/** The order drawn, Send To's team Toko Melati and its shop showing `shop` ("" = none). */
async function kirimShows(canvasElement: HTMLElement, shop: string) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-send-team-trigger")).toHaveTextContent("Toko Melati"), { timeout: 5000 });
  await waitFor(() => expect(sendShop(canvas)).toHaveValue(shop), { timeout: 5000 });

  return canvas;
}

/** Penyelesaian picked; its Sinkron ke toko showing `shop` ("" = none). */
async function syncShows(canvas: Canvas, shop: string) {
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-sync-shop")).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(syncShop(canvas)).toHaveValue(shop), { timeout: 5000 });
}

/** Picks shop `id` in the picker inside `box` (ShopSelect draws its options inline). */
async function pickShop(canvas: Canvas, box: string, id: bigint) {
  const field = within(canvas.getByTestId(box));

  await userEvent.click(field.getByTestId("shop-select"));
  const option = await field.findByTestId(`shop-select-option-${id}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}

/** Clears the picker inside `box` with its ✕. */
async function clearShop(canvas: Canvas, box: string) {
  const clear = (canvas.getByTestId(box) as HTMLElement).querySelector('[data-part="clear-trigger"]') as HTMLElement | null;

  await waitFor(() => expect(clear).toBeVisible());
  await userEvent.click(clear!);
}

/** The shop each push carried. */
const pushedShops = () => callsOf(orderDraftClient.orderDraftPush).map((call) => (call[0] as DraftPush).shopId);

// ── Nothing remembered ─────────────────────────────────────────────────────────────────────────────────────────────

/** Nothing remembered for toko.contoh: both pickers open on Toko Melati's only Shopee shop (#282), no hint — and that
 *  start is never saved by itself. */
async function nothingRemembered(canvasElement: HTMLElement) {
  const canvas = await kirimShows(canvasElement, "Melati Official");

  await expect(sendHint(canvas)).toBeNull();
  // The memory was asked about the detected shop, by Shopee's id.
  await waitFor(() => expect(callsOf(extensionLocalStore.get).map((call) => call[0])).toContain(KEY));

  await syncShows(canvas, "Melati Official");
  await expect(syncHint(canvas)).toBeNull();
  // The one-shop start is no pick: nothing kept, nothing forgotten.
  await expect(memory.writes).toEqual([]);

  return canvas;
}

export const NothingRemembered: Story = {
  name: "Nothing remembered — the only shop, no hint, nothing saved",
  play: async ({ canvasElement }) => {
    const canvas = await nothingRemembered(canvasElement);

    // A send goes to that shop — still nothing saved.
    await userEvent.click(canvas.getByTestId("swx-tab-order"));
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toBeVisible(), { timeout: 5000 });
    await expect(pushedShops()).toEqual([21n]);
    await expect(memory.writes).toEqual([]);
  },
};

export const NothingRememberedId: Story = {
  name: "Nothing remembered (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await nothingRemembered(canvasElement);

    await expect(canvas.getByText("Sinkron ke toko")).toBeVisible();
    await expect(canvas.queryByText(/Diingat untuk/)).toBeNull();
  },
};

// ── Remembered → the picker starts there, with the hint ──────────────────────────────────────────────────────────────

/** Melati Outlet remembered for toko.contoh: Kirim opens on it — not empty, as two shops would leave it — with the dim
 *  line naming the Seller Centre shop; nothing written by starting there. */
async function rememberedInKirim(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await kirimShows(canvasElement, "Melati Outlet");
  const t = tr(lng);

  await waitFor(() => expect(sendHint(canvas)).toBeVisible(), { timeout: 5000 });
  await expect(sendHint(canvas)).toHaveTextContent(t("swx:panel.shopRemembered", { username: SHOP_USERNAME }));
  await expect(memory.writes).toEqual([]);

  return canvas;
}

export const RememberedInKirim: Story = {
  name: "Remembered — Kirim starts on it, with the hint",
  beforeEach: () => {
    withSecondShop();
    remembering(26n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await rememberedInKirim(canvasElement, "en");

    await expect(sendHint(canvas)).toHaveTextContent("Remembered for toko.contoh");
    // The remembered start is what a send carries.
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toBeVisible(), { timeout: 5000 });
    await expect(pushedShops()).toEqual([26n]);
    await expect(memory.writes).toEqual([]);
  },
};

export const RememberedInKirimId: Story = {
  name: "Remembered — Kirim (id)",
  globals: { locale: "id" },
  beforeEach: () => {
    withSecondShop();
    remembering(26n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await rememberedInKirim(canvasElement, "id");

    await expect(sendHint(canvas)).toHaveTextContent("Diingat untuk toko.contoh");
  },
};

/** The same memory in Penyelesaian: Sinkron ke toko opens on Melati Outlet with its own hint, and the marks are read for
 *  that shop — the only state read. */
async function rememberedInSync(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await syncShows(canvas, "Melati Outlet");
  await waitFor(() => expect(syncHint(canvas)).toBeVisible(), { timeout: 5000 });
  await expect(syncHint(canvas)).toHaveTextContent(t("swx:panel.shopRemembered", { username: SHOP_USERNAME }));
  await expect(canvas.queryByTestId("swx-settlement-sync-pick-shop")).toBeNull();
  await waitFor(() => expect(settlement.stateAsks).toEqual([{ teamId: 12n, shopId: 26n, ids: PAGE_1.map((row) => row.transaction_id) }]), {
    timeout: 5000,
  });
  await expect(memory.writes).toEqual([]);

  return canvas;
}

export const RememberedInSync: Story = {
  name: "Remembered — Sinkron ke toko starts on it, with the hint",
  beforeEach: () => {
    withSecondShop();
    remembering(26n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await rememberedInSync(canvasElement, "en");

    await expect(syncHint(canvas)).toHaveTextContent("Remembered for toko.contoh");
  },
};

export const RememberedInSyncId: Story = {
  name: "Remembered — Sinkron ke toko (id)",
  globals: { locale: "id" },
  beforeEach: () => {
    withSecondShop();
    remembering(26n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await rememberedInSync(canvasElement, "id");

    await expect(syncHint(canvas)).toHaveTextContent("Diingat untuk toko.contoh");
  },
};

// ── A remembered shop the picker's list lacks ────────────────────────────────────────────────────────────────────────

/** Kenanga Official (24, another team's shop) remembered for toko.contoh: not in Toko Melati's list, so ignored — both
 *  pickers open on Melati Official by the one-shop rule, no hint, no mark read for 24, and the memory is left alone. */
async function rememberedNotInList(canvasElement: HTMLElement) {
  const canvas = await kirimShows(canvasElement, "Melati Official");

  await expect(sendHint(canvas)).toBeNull();
  await syncShows(canvas, "Melati Official");
  await expect(syncHint(canvas)).toBeNull();
  await waitFor(() => expect(settlement.stateAsks.length).toBeGreaterThan(0), { timeout: 5000 });
  await expect(settlement.stateAsks.map((ask) => ask.shopId)).toEqual([21n]);
  await expect(memory.writes).toEqual([]);
  await expect(memory.values.get(KEY)).toBe("24");

  return canvas;
}

export const RememberedNotInList: Story = {
  name: "Remembered shop not in the list — ignored",
  beforeEach: remembering(24n),
  play: async ({ canvasElement }) => {
    await rememberedNotInList(canvasElement);
  },
};

export const RememberedNotInListId: Story = {
  name: "Remembered shop not in the list (id)",
  globals: { locale: "id" },
  beforeEach: remembering(24n),
  play: async ({ canvasElement }) => {
    const canvas = await rememberedNotInList(canvasElement);

    await expect(canvas.queryByText(/Diingat untuk/)).toBeNull();
  },
};

// ── A pick in this panel ─────────────────────────────────────────────────────────────────────────────────────────────

/** Melati Outlet remembered; the person picks Melati Official in Kirim: it shows, the hint goes (it is their pick now),
 *  and the memory now holds it for toko.contoh. */
async function pickOverrides(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await rememberedInKirim(canvasElement, lng);

  await pickShop(canvas, "swx-send-shop", 21n);
  await waitFor(() => expect(sendShop(canvas)).toHaveValue("Melati Official"));
  await expect(sendHint(canvas)).toBeNull();
  await waitFor(() => expect(memory.writes).toEqual([{ set: KEY, value: "21" }]));

  return canvas;
}

export const PickOverrides: Story = {
  name: "A pick in Kirim wins, is remembered, and Sinkron ke toko starts there",
  beforeEach: () => {
    withSecondShop();
    remembering(26n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await pickOverrides(canvasElement, "en");

    // The send carries the person's pick.
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toBeVisible(), { timeout: 5000 });
    await expect(pushedShops()).toEqual([21n]);

    // Penyelesaian, opened only now, starts on the shop just picked — remembered, so with its hint.
    await syncShows(canvas, "Melati Official");
    await waitFor(() => expect(syncHint(canvas)).toHaveTextContent("Remembered for toko.contoh"), { timeout: 5000 });
    await waitFor(() => expect(settlement.stateAsks.map((ask) => ask.shopId)).toEqual([21n]), { timeout: 5000 });

    // A pick in Sinkron ke toko is remembered the same way.
    await pickShop(canvas, "swx-settlement-sync-shop", 26n);
    await waitFor(() => expect(syncShop(canvas)).toHaveValue("Melati Outlet"));
    await expect(syncHint(canvas)).toBeNull();
    await waitFor(() => expect(memory.writes).toEqual([{ set: KEY, value: "21" }, { set: KEY, value: "26" }]));
  },
};

export const PickOverridesId: Story = {
  name: "A pick in Kirim wins (id)",
  globals: { locale: "id" },
  beforeEach: () => {
    withSecondShop();
    remembering(26n)();
  },
  play: async ({ canvasElement }) => {
    await pickOverrides(canvasElement, "id");
  },
};

// ── Clearing forgets ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Melati Outlet remembered; the person clears Kirim's shop: empty, no hint, the memory for toko.contoh forgotten — so
 *  Sinkron ke toko, opened after, starts empty too (two shops), asking to pick one. */
async function clearingForgets(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await rememberedInKirim(canvasElement, lng);
  const t = tr(lng);

  await clearShop(canvas, "swx-send-shop");
  await waitFor(() => expect(sendShop(canvas)).toHaveValue(""));
  await expect(sendHint(canvas)).toBeNull();
  await waitFor(() => expect(memory.writes).toEqual([{ remove: KEY }]));
  await expect(memory.values.has(KEY)).toBe(false);

  await syncShows(canvas, "");
  await expect(syncHint(canvas)).toBeNull();
  await expect(canvas.getByTestId("swx-settlement-sync-pick-shop")).toHaveTextContent(t("swx:panel.sync.pickShopHint"));
  await expect(settlement.stateAsks).toEqual([]);

  return canvas;
}

export const ClearingForgets: Story = {
  name: "Clearing Kirim's shop forgets it",
  beforeEach: () => {
    withSecondShop();
    remembering(26n)();
  },
  play: async ({ canvasElement }) => {
    await clearingForgets(canvasElement, "en");
  },
};

export const ClearingForgetsId: Story = {
  name: "Clearing forgets (id)",
  globals: { locale: "id" },
  beforeEach: () => {
    withSecondShop();
    remembering(26n)();
  },
  play: async ({ canvasElement }) => {
    await clearingForgets(canvasElement, "id");
  },
};

// ── The detected shop changes ────────────────────────────────────────────────────────────────────────────────────────

/** The panel as the live entry hands it the detected shop: `first`, then — on the harness's own button, outside the
 *  panel — `then` (Seller Centre now signed in as another shop, or a shop detected only now). */
function DetectedShopChanges({ page, first, then }: { page: PanelPage; first: PanelShop | undefined; then: PanelShop }) {
  const [shop, setShop] = useState(first);

  return (
    <>
      <SidePanel page={page} shop={shop} />
      <button type="button" data-testid="story-detect-next" onClick={() => setShop(then)}>
        {then.username}
      </button>
    </>
  );
}

export const AnotherShopDetected: Story = {
  name: "Another Seller Centre shop detected — the order applies again",
  beforeEach: () => {
    withSecondShop();
    remembering(26n)();
    remembering(26n, ANOTHER_KEY)();
  },
  render: (args) => <DetectedShopChanges page={args.page} first={DETECTED} then={ANOTHER} />,
  play: async ({ canvasElement }) => {
    const canvas = await rememberedInKirim(canvasElement, "en");

    // A pick for toko.contoh…
    await pickShop(canvas, "swx-send-shop", 21n);
    await waitFor(() => expect(sendShop(canvas)).toHaveValue("Melati Official"));
    await waitFor(() => expect(memory.writes).toEqual([{ set: KEY, value: "21" }]));

    // …goes when Seller Centre is signed in as toko.lain: its own memory applies, its name in the hint.
    await userEvent.click(canvas.getByTestId("story-detect-next"));
    await waitFor(() => expect(sendShop(canvas)).toHaveValue("Melati Outlet"), { timeout: 5000 });
    await waitFor(() => expect(sendHint(canvas)).toHaveTextContent("Remembered for toko.lain"));
    await expect(callsOf(extensionLocalStore.get).map((call) => call[0])).toContain(ANOTHER_KEY);
    await expect(memory.writes).toEqual([{ set: KEY, value: "21" }]);
  },
};

export const PickBeforeDetected: Story = {
  name: "A pick made before any shop was detected wins, and is not saved",
  beforeEach: () => {
    withSecondShop();
    remembering(26n)();
  },
  render: (args) => <DetectedShopChanges page={args.page} first={undefined} then={DETECTED} />,
  play: async ({ canvasElement }) => {
    const canvas = await kirimShows(canvasElement, "");

    // No shop detected: two shops, nothing to start on, no memory read.
    await expect(callsOf(extensionLocalStore.get)).toEqual([]);
    await pickShop(canvas, "swx-send-shop", 21n);
    await waitFor(() => expect(sendShop(canvas)).toHaveValue("Melati Official"));

    // toko.contoh detected now (Melati Outlet remembered for it): the person's pick stays, no hint, nothing written. The
    // memory's answer lands a beat after it is asked — a short wait, then the NEGATIVE is checked (no sign marks it).
    await userEvent.click(canvas.getByTestId("story-detect-next"));
    await waitFor(() => expect(callsOf(extensionLocalStore.get).map((call) => call[0])).toContain(KEY));
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(sendShop(canvas)).toHaveValue("Melati Official");
    await expect(sendHint(canvas)).toBeNull();
    await expect(memory.writes).toEqual([]);
  },
};

// ── A TikTok Shop tab in between: each marketplace remembers its own shop ─────────────────────────────────────────────

/** A made-up TikTok shop Seller Center has open (the-panel-also-reads-tiktok-shop, #307). */
const TIKTOK_SHOP: TiktokPanelShop = { shopId: "7000000000000000001", title: "Toko Contoh TikTok", shopCode: "IDLCABC1DEF23" };

/** The panel as the live entry hands it both headers' shops, the active tab's marketplace switched on the harness's
 *  own buttons, outside the panel. */
function ShopeeThenTiktok({ page }: { page: PanelPage }) {
  const [marketplace, setMarketplace] = useState<"shopee" | "tiktok">("shopee");

  return (
    <>
      <SidePanel page={page} shop={DETECTED} tiktokShop={TIKTOK_SHOP} marketplace={marketplace} />
      <button type="button" data-testid="story-to-tiktok" onClick={() => setMarketplace("tiktok")}>
        TikTok
      </button>
      <button type="button" data-testid="story-to-shopee" onClick={() => setMarketplace("shopee")}>
        Shopee
      </button>
    </>
  );
}

export const TiktokTabBetween: Story = {
  name: "A TikTok tab in between — Shopee's pick and memory stay Shopee's",
  beforeEach: () => {
    withSecondShop();
  },
  render: (args) => <ShopeeThenTiktok page={args.page} />,
  play: async ({ canvasElement }) => {
    // Two shops, nothing remembered: Kirim starts empty; a pick there is remembered for toko.contoh (Shopee's key).
    const canvas = await kirimShows(canvasElement, "");
    await pickShop(canvas, "swx-send-shop", 21n);
    await waitFor(() => expect(memory.writes).toEqual([{ set: KEY, value: "21" }]));

    // Sinkron ke toko starts there (remembered); the person then picks Melati Outlet — their pick, no hint.
    await syncShows(canvas, "Melati Official");
    await waitFor(() => expect(syncHint(canvas)).toHaveTextContent("Remembered for toko.contoh"), { timeout: 5000 });
    await pickShop(canvas, "swx-settlement-sync-shop", 26n);
    await waitFor(() => expect(syncShop(canvas)).toHaveValue("Melati Outlet"));
    await expect(syncHint(canvas)).toBeNull();
    await waitFor(() => expect(memory.writes).toEqual([{ set: KEY, value: "21" }, { set: KEY, value: "26" }]));

    // The active tab becomes a TikTok Shop tab, then a Shopee tab again. The TikTok shop is the TikTok view's: Shopee's
    // pickers never see it, so the hidden Sinkron ke toko keeps the person's pick (no memory re-read, no hint), and
    // nothing is read or written under a TikTok key.
    await userEvent.click(canvas.getByTestId("story-to-tiktok"));
    await waitFor(() => expect(canvas.getByTestId("swx-tiktok-settlement")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(TIKTOK_SHOP.title);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await userEvent.click(canvas.getByTestId("story-to-shopee"));
    await waitFor(() => expect(canvas.getByTestId("swx-settlement-sync-shop")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(SHOP_USERNAME);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(syncShop(canvas)).toHaveValue("Melati Outlet");
    await expect(syncHint(canvas)).toBeNull();
    await expect(memory.writes).toEqual([{ set: KEY, value: "21" }, { set: KEY, value: "26" }]);
    await expect(callsOf(extensionLocalStore.get).map((call) => String(call[0])).filter((key) => key.includes("tiktok"))).toEqual([]);
  },
};

// ── The live panel: ShopUsername's answer is the detected shop ───────────────────────────────────────────────────────

/** The live panel's service worker with ShopUsername answered for the kit's shop (Shopee shop 900001) — set per story. */
let liveTransport: Transport | undefined;

export const LivePanelKeysOnShopeesId: Story = {
  name: "Live panel — ShopUsername's shop id keys the memory",
  beforeEach: () => {
    withSecondShop();
    remembering(26n)();
    liveTransport = answeringShopUsername(scene.transport!);
  },
  decorators: [
    (Story) => (
      <ServiceWorkerTransportProvider transport={liveTransport!}>
        <Story />
      </ServiceWorkerTransportProvider>
    ),
  ],
  render: () => <SidePanelForTab url={WALLET_URL} />,
  play: async ({ canvasElement }) => {
    const canvas = await openPenyelesaian(canvasElement);

    // The header names the shop ShopUsername read, and Sinkron ke toko starts on what is remembered for its id.
    await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(SHOP_USERNAME), { timeout: 5000 });
    await waitFor(() => expect(syncShop(canvas)).toHaveValue("Melati Outlet"), { timeout: 5000 });
    await expect(syncHint(canvas)).toHaveTextContent("Remembered for toko.contoh");
    await expect(callsOf(extensionLocalStore.get).map((call) => call[0])).toEqual([KEY]);
    await expect(memory.writes).toEqual([]);
  },
};
