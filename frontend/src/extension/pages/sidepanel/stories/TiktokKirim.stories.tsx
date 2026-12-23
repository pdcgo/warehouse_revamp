import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import { addShopForStory } from "../../../../../.storybook/shopStub";
import { orderDraftClient } from "../../../../api/clients";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import { fakeLocalStore } from "../../../localStoreFake";
import type { FakeLocalStore } from "../../../localStoreFake";
import { EXTENSION_SOURCE, extensionLocalStore } from "../../../platform";
import type { DraftPush } from "../../../shopee/draftPush";
import type { TiktokMainOrder } from "../../../tiktok/orderReader";
import { TIKTOK_ORDERED_AT, TIKTOK_SHIP_BY, tiktokMainOrder, tiktokShippedOrder } from "../../../tiktok/sampleOrders";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { AT, holding, system } from "./systemMarks";
import { TIKTOK_SHOP, id, orderUrl, scene, serviceWorker, withServiceWorker } from "./tiktokKit";

// KIRIM ON A TIKTOK SHOP ORDER (the-panel-also-reads-tiktok-shop, step 3 — #309): on a TikTok Shop order page the card
// gets Shopee's Kirim — the channel picker on TikTok's courier and the send area — and Kirim sends the order as a draft
// with TikTok's order number, its resi and the region levels TikTok shows. The buyer TikTok hides (the name, the phone,
// the street, the kecamatan and the desa — on every order) goes WITHOUT: TikTok refused to unmask it on the owner's
// order (its 🔄 *Step 3's probe* — the owner's A: "if TikTok limits it, Kirim falls back to B"), so no part of the panel
// asks for it, and the send area says so in one line. The shop picker lists the team's TikTok shops, remembered per
// TikTok shop. Sinkronkan status is step 4's (#310 — TiktokSync.stories.tsx; here only that our order's card offers it).
// The live entry's panel over the served routes (./tiktokKit.tsx);
// our system is the Marks stories' fake (./systemMarks.ts); the push a story-side fake answering as
// order_draft_push.go does (create-or-update on the team, source and order number). MADE-UP orders, shops and numbers
// only. 400px (one at 360), English and Indonesian.

/** The orders Seller Center gives: 2 shipped (a draft of ours), 3 completed (our order, Dikirim), 5 shipped (nothing of
 *  ours), 6 to ship (no courier, no resi yet — nothing of ours). */
const ORDERS: TiktokMainOrder[] = [
  tiktokShippedOrder(id(2)),
  tiktokMainOrder(id(3), 103, { delivery_module: [{ fulfill_unit_id: "3", tracking_no: "JX0000000003", shipment_provider_info: { name: "SPX Express" } }] }),
  tiktokShippedOrder(id(5)),
  tiktokMainOrder(id(6), 101),
];

/** Melati's second TikTok shop — a story's setup, so the picker has two to choose from. */
const MELATI_TIKTOK_2 = { id: 27n, teamId: 12n, name: "Melati TikTok Kedua", shopCode: "MEL-TIK2", marketplace: Marketplace.TIKTOK };

/** The memory key of the made-up TikTok shop Seller Center has open (shopMemory.ts `detectedTiktokShopOf`). */
const TIKTOK_KEY = `swx.shopMemory.tiktok.shop:${TIKTOK_SHOP.sellerId}`;

/** The story's chrome.storage.local — set fresh before each story. */
let memory: FakeLocalStore = fakeLocalStore();

const meta = {
  title: "Extension/Side Panel/TikTok Kirim",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: orderUrl(5) },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker(ORDERS);
    memory = fakeLocalStore();
    const store = memory;
    const get = spyOn(extensionLocalStore, "get").mockImplementation((key) => store.get(key));
    const set = spyOn(extensionLocalStore, "set").mockImplementation((key, value) => store.set(key, value));
    const remove = spyOn(extensionLocalStore, "remove").mockImplementation((key) => store.remove(key));

    // Our system: order 3 placed and Dikirim (TikTok says Selesai — Sinkronkan status offers Jadikan Selesai, step 4);
    // order 2 a draft of Melati's TikTok shop. The push creates or updates.
    const restoreReads = holding([{ ref: id(3), id: 7103n, status: OrderStatus.SHIPPED, at: AT }], [{ ref: id(2), id: 8102n, at: AT, shopId: 25n }])();
    const push = spyOn(orderDraftClient, "orderDraftPush").mockImplementation((async (req: DraftPush) => {
      const existing = system.drafts.find((d) => d.ref === req.externalId && (d.teamId ?? 12n) === req.teamId);
      if (existing) return { created: false, draft: { id: existing.id } };

      system.drafts = [...system.drafts, { ref: req.externalId ?? "", id: 901n, at: AT, shopId: req.shopId ?? 0n, teamId: req.teamId }];

      return { created: true, draft: { id: 901n } };
    }) as never);

    return () => {
      get.mockRestore();
      set.mockRestore();
      remove.mockRestore();
      push.mockRestore();
      restoreReads();
    };
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;
type Lng = "en" | "id";
type Canvas = ReturnType<typeof within>;

const tr = (lng: Lng) => (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });

/** The pushes the panel made, each its request. */
const pushes = () => callsOf(orderDraftClient.orderDraftPush).map((call) => call[0] as DraftPush);

const sendShop = (canvas: Canvas) => within(canvas.getByTestId("swx-send-shop")).getByRole("combobox");

/** TikTok's order card with Kirim under it: the team, the TikTok shop `shop` ("" = none), the warehouse, the button in
 *  `mode` and enabled. */
async function kirimShows(canvasElement: HTMLElement, lng: Lng, shop: string, mode: "send" | "update") {
  const t = tr(lng);
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toHaveAttribute("data-marketplace", "tiktok"), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-send-team-trigger")).toHaveTextContent("Toko Melati"), { timeout: 5000 });
  await waitFor(() => expect(sendShop(canvas)).toHaveValue(shop), { timeout: 5000 });
  await waitFor(() => expect(within(canvas.getByTestId("swx-send-warehouse")).getByRole("combobox")).toHaveValue("Gudang Pusat"), {
    timeout: 5000,
  });
  await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", mode);
  await expect(canvas.getByTestId("swx-send")).toHaveTextContent(t(mode === "send" ? "swx:panel.send.button" : "swx:panel.send.update"));

  return canvas;
}

/** Presses the button and waits for the panel's answer; returns the ONE push it made. */
async function press(canvas: Canvas, lng: Lng, mode: "send" | "update") {
  const t = tr(lng);

  await userEvent.click(canvas.getByTestId("swx-send"));
  const answer = mode === "send" ? "swx-send-created" : "swx-send-updated";
  await waitFor(() => expect(canvas.getByTestId(answer)).toHaveTextContent(t(mode === "send" ? "swx:panel.send.created" : "swx:panel.send.updated")), {
    timeout: 5000,
  });
  await expect(pushes()).toHaveLength(1);

  return pushes()[0]!;
}

// ── Kirim ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Order 5 — shipped, nothing of ours: the courier matched (J&T Express → our J&T), Melati's only TikTok shop, the
 *  hidden-buyer line; pressed, the push carries the order as TikTok shows it and nothing of the hidden buyer. */
async function sendsTheOrder(canvasElement: HTMLElement, lng: Lng) {
  const t = tr(lng);
  const canvas = await kirimShows(canvasElement, lng, "Melati TikTok", "send");

  await expect(canvas.getByTestId("swx-order-channel")).toBeVisible();
  await expect(canvas.queryByTestId("swx-channel-not-matched")).toBeNull();
  await expect(canvas.getByTestId("swx-send-buyer-hidden")).toHaveTextContent(t("swx:panel.tiktok.send.buyerHidden"));

  const push = await press(canvas, lng, "send");

  // The values written out from the story's own sample (tiktok/sampleOrders.ts), never from the mapping under test.
  await expect(push).toEqual({
    teamId: 12n,
    source: EXTENSION_SOURCE,
    externalId: id(5),
    shopId: 25n,
    warehouseId: 11n,
    customerName: "",
    customerPhone: "",
    address: { addressLine: "", desaName: "", kecamatanName: "", kabupatenName: "Kab. Contoh", provinsiName: "Jawa Timur", kodePos: "" },
    items: [
      { externalSku: "", externalName: "Kaos Polos Katun Combed 30s — Hitam, L", quantity: 2, unitPrice: 45000 },
      { externalSku: "", externalName: "Topi Kanvas", quantity: 1, unitPrice: 44000 },
    ],
    platformCreatedAtUnix: BigInt(TIKTOK_ORDERED_AT),
    platformShipmentDeadlineUnix: BigInt(TIKTOK_SHIP_BY),
    buyerUsername: "",
    platformTotal: 134000,
    shipmentChannelId: 92n,
    // The tab it was read on (an-extension-draft-carries-its-marketplace): the order form opens with TikTok Shop picked.
    marketplace: Marketplace.TIKTOK,
    receiptCode: "JX0000000001",
  });

  // Seller Center was read for the order and for nothing else — no unmasking call exists.
  await expect(scene.runs).toEqual([{ order: id(5) }]);

  return canvas;
}

export const KirimSendsTheOrder: Story = {
  name: "Kirim — the order as a draft: its number, resi, channel and plain region; the hidden buyer left out",
  play: async ({ canvasElement }) => {
    await sendsTheOrder(canvasElement, "en");
  },
};

export const KirimSendsTheOrderId: Story = {
  name: "Kirim sebagai Draf — pembeli yang disembunyikan TikTok tidak dikirim (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await sendsTheOrder(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send-created")).toHaveTextContent("Draf dibuat");
    await expect(canvas.getByTestId("swx-send-buyer-hidden")).toHaveTextContent("TikTok menyembunyikan nama, telepon, dan detail alamat pembeli");
  },
};

export const NotShippedNoResiNoChannel: Story = {
  name: "To ship, no courier yet — no resi sent, the channel not matched",
  args: { url: orderUrl(6) },
  play: async ({ canvasElement }) => {
    const canvas = await kirimShows(canvasElement, "en", "Melati TikTok", "send");

    await expect(canvas.getByTestId("swx-channel-not-matched")).toBeVisible();
    const push = await press(canvas, "en", "send");

    await expect(push.externalId).toBe(id(6));
    await expect("receiptCode" in push).toBe(false);
    await expect(push.shipmentChannelId).toBe(0n);
  },
};

// ── Perbarui Draf ────────────────────────────────────────────────────────────────────────────────────────────────

/** Order 2 is already a draft of ours: the same button, Perbarui Draf, and its push updates that draft. */
async function updatesTheDraft(canvasElement: HTMLElement, lng: Lng) {
  const t = tr(lng);
  const canvas = await kirimShows(canvasElement, lng, "Melati TikTok", "update");

  await expect(canvas.getByTestId("swx-send-update-note")).toHaveTextContent(t("swx:panel.send.updateNote"));
  const push = await press(canvas, lng, "update");

  await expect(push.externalId).toBe(id(2));
  await expect(push.receiptCode).toBe("JX0000000001");
  // Perbarui Draf is the same push: it carries the tab's marketplace too.
  await expect(push.marketplace).toBe(Marketplace.TIKTOK);
  await expect(push.customerName).toBe("");
  await expect(canvas.getByTestId("swx-send-open-draft")).toHaveAttribute("href", "http://localhost:5174/orders/new?draft=8102");

  return canvas;
}

export const DraftUpdated: Story = {
  name: "Already a draft — Update Draft carries the order again",
  args: { url: orderUrl(2) },
  play: async ({ canvasElement }) => {
    await updatesTheDraft(canvasElement, "en");
  },
};

export const DraftUpdatedId: Story = {
  name: "Sudah draf — Perbarui Draf (id)",
  globals: { locale: "id" },
  args: { url: orderUrl(2) },
  play: async ({ canvasElement }) => {
    const canvas = await updatesTheDraft(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send-updated")).toHaveTextContent("Draf diperbarui");
  },
};

// ── Already our order ────────────────────────────────────────────────────────────────────────────────────────────

export const OurOrderNoPushJadikanSelesai: Story = {
  name: "Already our order — no push; TikTok's Selesai offers Jadikan Selesai (step 4)",
  args: { url: orderUrl(3) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "shipped"), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-send-open-order")).toBeVisible();
    await expect(canvas.queryByTestId("swx-send")).toBeNull();
    await expect(canvas.queryByTestId("swx-send-shop")).toBeNull();
    await expect(canvas.queryByTestId("swx-send-buyer-hidden")).toBeNull();
    // TikTok says Selesai and ours is Dikirim: the card offers Jadikan Selesai (TiktokSync.stories.tsx presses it).
    await expect(canvas.getByTestId("swx-card-ship")).toHaveAttribute("data-target", "completed");
    await expect(canvas.getByTestId("swx-card-ship")).toHaveTextContent(tr("en")("swx:panel.ship.complete"));
    await expect(pushes()).toHaveLength(0);
  },
};

// ── The TikTok shop picker ───────────────────────────────────────────────────────────────────────────────────────

export const RemembersTheTiktokShop: Story = {
  name: "Two TikTok shops — the one remembered for this TikTok shop starts, and a pick is remembered under TikTok's key",
  beforeEach: () => {
    addShopForStory(MELATI_TIKTOK_2);
    memory.values.set(TIKTOK_KEY, "27");
  },
  play: async ({ canvasElement }) => {
    const canvas = await kirimShows(canvasElement, "en", "Melati TikTok Kedua", "send");

    await waitFor(() => expect(canvas.getByTestId("swx-shop-remembered-hint-send")).toHaveTextContent(`Remembered for ${TIKTOK_SHOP.name}`), {
      timeout: 5000,
    });
    // Only TikTok's memory is read — never a Shopee key.
    await expect(callsOf(extensionLocalStore.get).map((call) => call[0])).toEqual([TIKTOK_KEY]);

    // The person picks the other TikTok shop: kept for this TikTok shop; the push goes to it.
    const field = within(canvas.getByTestId("swx-send-shop"));
    await userEvent.click(field.getByTestId("shop-select"));
    const option = await field.findByTestId("shop-select-option-25");
    await waitFor(() => expect(option).toBeVisible());
    await expect(field.queryByTestId("shop-select-option-21")).toBeNull();
    await userEvent.click(option);
    await waitFor(() => expect(memory.writes).toEqual([{ set: TIKTOK_KEY, value: "25" }]));
    await expect(canvas.queryByTestId("swx-shop-remembered-hint-send")).toBeNull();

    const push = await press(canvas, "en", "send");
    await expect(push.shopId).toBe(25n);
  },
};

export const TwoTiktokShopsNothingRemembered: Story = {
  name: "Two TikTok shops, nothing remembered — the picker starts empty",
  beforeEach: () => {
    addShopForStory(MELATI_TIKTOK_2);
  },
  play: async ({ canvasElement }) => {
    const canvas = await kirimShows(canvasElement, "en", "", "send");

    await expect(canvas.queryByTestId("swx-shop-remembered-hint-send")).toBeNull();
  },
};

// ── 360 ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export const KirimAt360: Story = {
  name: "Kirim at 360 — nothing runs past the column",
  parameters: { panelWidth: 360 },
  play: async ({ canvasElement }) => {
    const canvas = await kirimShows(canvasElement, "en", "Melati TikTok", "send");

    await expect(canvas.getByTestId("swx-send-buyer-hidden")).toBeVisible();
    for (const testId of ["swx-panel", "swx-order-card", "swx-send-card"]) {
      const el = canvas.getByTestId(testId);
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    }
  },
};
