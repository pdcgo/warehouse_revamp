import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import { orderDraftClient } from "../../../../api/clients";
import { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import type { TiktokMainOrder } from "../../../tiktok/orderReader";
import { tiktokMainOrder, tiktokShippedOrder } from "../../../tiktok/sampleOrders";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { AT, holding, system } from "./systemMarks";
import { HOST, id, orderUrl, scene, serviceWorker, withServiceWorker } from "./tiktokKit";

// SINKRONKAN STATUS ON TIKTOK SHOP (the-panel-also-reads-tiktok-shop, step 4 — #310): #299's ONE rule
// (the-panel-sets-dikirim-when-shopee-has-shipped, its 🔄 *One Sinkronkan status for Dikirim AND Selesai*) on TikTok's
// own words for each order — TikTok's "Dikirim" (`main_order_status` 102) is shipped, its "Selesai" (103) completed:
// TikTok Dikirim + ours Sudah diserahkan → Dikirim; TikTok Selesai + ours Dikirim → Selesai, or + ours Sudah diserahkan →
// Dikirim then Selesai; ours in Masalah, at or past the target, another TikTok status, or two orders on the number →
// nothing. The list (its checkboxes, targets and bar) and the order card (its one button) as on Shopee; the confirm names
// TikTok Shop's order number. The live entry's panel over the served routes (./tiktokKit.tsx — the orders read through
// the real mapping); our system and the move are the Marks stories' fake (./systemMarks.ts). MADE-UP orders and numbers
// only. 400px (one at 360), English and Indonesian.

const LIST_URL = `${HOST}/order?selected_sort=6&tab=all`;

/** TikTok's orders on the Semua tab — its main status per row (see `ourSystem` for ours). */
const ORDERS: TiktokMainOrder[] = [
  tiktokShippedOrder(id(1)), // 102 Dikirim
  tiktokMainOrder(id(2), 103), // Selesai
  tiktokMainOrder(id(3), 103), // Selesai
  tiktokMainOrder(id(4), 102), // Dikirim
  tiktokMainOrder(id(5), 103), // Selesai
  tiktokMainOrder(id(6), 104), // Dibatalkan
  tiktokMainOrder(id(7), 101), // Perlu dikirim
  tiktokMainOrder(id(8), 103), // Selesai
];

/** Row 1: TikTok Dikirim + ours Sudah diserahkan → Dikirim. Row 2: Selesai + ours Dikirim → Selesai. Row 3: Selesai +
 *  ours Sudah diserahkan → Dikirim, then Selesai. Row 4: Dikirim + ours Dikirim already. Row 5: Selesai + ours in
 *  Masalah. Row 6: Dibatalkan + ours Sudah diserahkan. Row 7: Perlu dikirim + ours Sudah diserahkan. Row 8: Selesai +
 *  TWO orders on the number. */
const ourSystem = holding(
  [
    { ref: id(1), id: 7101n, status: OrderStatus.SHIPPING, at: AT },
    { ref: id(2), id: 7102n, status: OrderStatus.SHIPPED, at: AT },
    { ref: id(3), id: 7103n, status: OrderStatus.SHIPPING, at: AT },
    { ref: id(4), id: 7104n, status: OrderStatus.SHIPPED, at: AT },
    { ref: id(5), id: 7105n, status: OrderStatus.PROBLEM, at: AT },
    { ref: id(6), id: 7106n, status: OrderStatus.SHIPPING, at: AT },
    { ref: id(7), id: 7107n, status: OrderStatus.SHIPPING, at: AT },
    { ref: id(8), id: 7108n, status: OrderStatus.SHIPPED, at: AT },
    { ref: id(8), id: 7118n, status: OrderStatus.SHIPPED, at: AT + 3600n },
  ],
  [],
);

const meta = {
  title: "Extension/Side Panel/TikTok Sinkronkan status",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: LIST_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker(ORDERS);
    const restoreSystem = ourSystem();
    // An order is never pushed here: Sinkronkan status moves OUR order, it sends nothing as a draft.
    const push = spyOn(orderDraftClient, "orderDraftPush").mockImplementation((async () => {
      throw new Error("no push in these stories");
    }) as never);

    return () => {
      push.mockRestore();
      restoreSystem();
    };
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;
type Lng = "en" | "id";
type Canvas = ReturnType<typeof within>;

const tr = (lng: Lng) => (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });
const pick = (canvas: Canvas, n: number) => canvas.getByTestId(`swx-ship-pick-${id(n)}`);

// ── The list ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Rows 1–3 offered, each with its target (and how many moves), rows 4–8 not — the marks in, so nothing is merely
 *  late; the bar over them, held at 0. */
async function listOffers(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(pick(canvas, 1)).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-order-list")).toHaveAttribute("data-marketplace", "tiktok");
  for (const [n, words, target, steps, name] of [
    [1, "Dikirim", "shipped", "1", "orders.stage.shipped"],
    [2, "Selesai", "completed", "1", "orders.stage.completed"],
    [3, "Selesai", "completed", "2", "orders.stage.completed"],
  ] as const) {
    await expect(canvas.getByTestId(`swx-order-list-status-${id(n)}`)).toHaveTextContent(words);
    await expect(pick(canvas, n)).toBeVisible();
    const label = canvas.getByTestId(`swx-sync-target-${id(n)}`);
    await expect(label).toHaveAttribute("data-target", target);
    await expect(label).toHaveAttribute("data-steps", steps);
    await expect(label).toHaveTextContent(t(name));
  }
  await expect(canvas.getByTestId(`swx-sync-target-${id(3)}`)).toHaveAttribute(
    "title",
    t("swx:panel.ship.targetTwo", { first: t("orders.stage.shipped"), status: t("orders.stage.completed") }),
  );

  // Not offered — each mark is in, saying why.
  await expect(canvas.getByTestId(`swx-mark-${id(4)}`)).toHaveAttribute("data-status", "shipped");
  await expect(canvas.getByTestId(`swx-mark-${id(5)}`)).toHaveAttribute("data-status", "problem");
  await expect(canvas.getByTestId(`swx-order-list-status-${id(6)}`)).toHaveTextContent("Dibatalkan");
  await expect(canvas.getByTestId(`swx-mark-${id(6)}`)).toHaveAttribute("data-status", "shipping");
  await expect(canvas.getByTestId(`swx-order-list-status-${id(7)}`)).toHaveTextContent("Perlu dikirim");
  await expect(canvas.getByTestId(`swx-mark-${id(7)}`)).toHaveAttribute("data-status", "shipping");
  await expect(canvas.getByTestId(`swx-mark-count-${id(8)}`)).toHaveTextContent("2");
  for (const n of [4, 5, 6, 7, 8]) {
    await expect(canvas.queryByTestId(`swx-ship-pick-${id(n)}`)).toBeNull();
    await expect(canvas.queryByTestId(`swx-sync-target-${id(n)}`)).toBeNull();
  }

  await expect(canvas.getByTestId("swx-ship-all")).toHaveTextContent(t("swx:panel.ship.all", { n: 3 }));
  await expect(canvas.getByTestId("swx-ship")).toHaveTextContent(t("swx:panel.ship.syncCount", { n: 0 }));
  await expect(canvas.getByTestId("swx-ship")).toBeDisabled();
  await expect(system.moves).toEqual([]);
  // The list read once; Seller Center is asked nothing more for the offers.
  await expect(scene.runs).toEqual([{ list: { conditions: {}, sort: "6", count: 20 } }]);

  return canvas;
}

export const ListOffers: Story = {
  name: "The list — → Dikirim, → Selesai, two moves on TikTok's words; the rest not offered",
  play: async ({ canvasElement }) => {
    await listOffers(canvasElement, "en");
  },
};

export const ListOffersId: Story = {
  name: "The list — the targets (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await listOffers(canvasElement, "id");

    await expect(canvas.getByTestId(`swx-sync-target-${id(1)}`)).toHaveTextContent("Dikirim");
    await expect(canvas.getByTestId(`swx-sync-target-${id(2)}`)).toHaveTextContent("Selesai");
    await expect(canvas.getByTestId("swx-ship-all")).toHaveTextContent("Pilih semua (3)");
    await expect(canvas.getByTestId("swx-ship")).toHaveTextContent("Sinkronkan status (0)");
  },
};

/** Pilih semua → Sinkronkan status (3) → the confirm: TikTok Shop's number column, each order from → to → yes: the
 *  Dikirim call (rows 1 and 3), THEN the Selesai call (rows 2 and 3) — the panel's team both times; the marks read
 *  again, nothing offered any more. */
async function listMoves(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await listOffers(canvasElement, lng);
  const t = tr(lng);

  await userEvent.click(canvas.getByTestId("swx-ship-all"));
  await waitFor(() => expect(pick(canvas, 3)).toHaveAttribute("data-state", "checked"), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-ship"));

  const body = await screen.findByTestId("swx-ship-confirm");
  await waitFor(() => expect(body).toBeVisible(), { timeout: 5000 });
  await expect(body).toHaveAttribute("data-count", "3");
  await expect(body).toHaveAttribute("data-marketplace", "tiktok");
  await expect(within(body).getByTestId("swx-ship-confirm-number-head")).toHaveTextContent(t("swx:panel.ship.tiktokNumber"));
  await expect(within(body).getByTestId("swx-ship-confirm-message")).toHaveTextContent(t("swx:panel.ship.confirmMixed", { n: 3 }));
  for (const [n, ourId, from, to, steps, badges] of [
    [1, "7101", "shipping", "shipped", "1", ["orders.stage.shipping", "orders.stage.shipped"]],
    [2, "7102", "shipped", "completed", "1", ["orders.stage.shipped", "orders.stage.completed"]],
    [3, "7103", "shipping", "completed", "2", ["orders.stage.shipping", "orders.stage.shipped", "orders.stage.completed"]],
  ] as const) {
    const order = within(body).getByTestId(`swx-ship-confirm-order-${id(n)}`);
    await expect(order).toHaveAttribute("data-from", from);
    await expect(order).toHaveAttribute("data-to", to);
    await expect(order).toHaveAttribute("data-steps", steps);
    await expect(within(order).getByTestId(`swx-ship-confirm-sn-${id(n)}`)).toHaveTextContent(id(n));
    await expect(within(order).getByTestId(`swx-ship-confirm-id-${id(n)}`)).toHaveTextContent(`#${ourId}`);
    await expect(within(order).getByTestId(`swx-ship-confirm-move-${id(n)}`).textContent).toBe(badges.map((key) => t(key)).join(""));
  }
  await expect(system.moves).toEqual([]);

  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toBeVisible(), { timeout: 5000 });
  await expect(system.moves).toEqual([
    { teamId: 12n, orderIds: [7101n, 7103n], to: OrderStatus.SHIPPED, note: undefined },
    { teamId: 12n, orderIds: [7102n, 7103n], to: OrderStatus.COMPLETED, note: undefined },
  ]);
  await expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-moved", "3");
  await expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-refused", "0");
  await expect(canvas.getByTestId("swx-ship-moved-shipped")).toHaveTextContent(t("swx:panel.ship.moved", { n: 1, status: t("orders.stage.shipped") }));
  await expect(canvas.getByTestId("swx-ship-moved-completed")).toHaveTextContent(
    t("swx:panel.ship.moved", { n: 2, status: t("orders.stage.completed") }),
  );

  // The marks read again: 1 Dikirim, 2 and 3 Selesai — none offered, the bar gone; nothing pushed as a draft.
  await waitFor(() => expect(canvas.getByTestId(`swx-mark-${id(3)}`)).toHaveAttribute("data-status", "completed"), { timeout: 5000 });
  await expect(canvas.getByTestId(`swx-mark-${id(1)}`)).toHaveAttribute("data-status", "shipped");
  await expect(canvas.getByTestId(`swx-mark-${id(2)}`)).toHaveAttribute("data-status", "completed");
  for (const n of [1, 2, 3]) {
    await expect(canvas.queryByTestId(`swx-ship-pick-${id(n)}`)).toBeNull();
  }
  await expect(canvas.queryByTestId("swx-ship-bar")).toBeNull();
  await expect(callsOf(orderDraftClient.orderDraftPush)).toHaveLength(0);

  return canvas;
}

export const ListMoves: Story = {
  name: "Yes → the Dikirim call, then the Selesai call — 1 to Dikirim, 2 to Selesai",
  play: async ({ canvasElement }) => {
    await listMoves(canvasElement, "en");
  },
};

export const ListMovesId: Story = {
  name: "Yes → 1 ke Dikirim, 2 ke Selesai (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await listMoves(canvasElement, "id");

    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("1 dipindah ke Dikirim");
    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("2 dipindah ke Selesai");
  },
};

export const ListAt360: Story = {
  name: "The list with its bar at 360 — nothing runs past the column",
  parameters: { panelWidth: 360 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(pick(canvas, 3)).toBeVisible(), { timeout: 5000 });
    for (const testId of ["swx-panel", "swx-order-list", "swx-ship-bar", "swx-order-list-rows"]) {
      const el = canvas.getByTestId(testId);
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    }
    // Our mark and the row's target stay whole on each offered row's buyer line.
    for (const n of [1, 2, 3]) {
      const row = canvas.getByTestId(`swx-order-list-buyer-${id(n)}`).parentElement!;
      await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    }
  },
};

// ── The order card ───────────────────────────────────────────────────────────────────────────────────────────────

/** Order 1 — TikTok Dikirim, ours Sudah diserahkan: Jadikan Dikirim under the mark → the confirm naming TikTok's number →
 *  yes → ONE call → the answer; the status turns and the button goes. */
async function cardShips(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId("swx-card-ship")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-order-card")).toHaveAttribute("data-marketplace", "tiktok");
  await expect(within(canvas.getByTestId("swx-send-is-order")).getByTestId("swx-card-ship")).toBeVisible();
  await expect(canvas.getByTestId("swx-card-ship")).toHaveTextContent(t("swx:panel.ship.button"));
  await expect(canvas.getByTestId("swx-card-ship")).toHaveAttribute("data-target", "shipped");

  await userEvent.click(canvas.getByTestId("swx-card-ship"));

  const body = await screen.findByTestId("swx-ship-confirm");
  await waitFor(() => expect(body).toBeVisible(), { timeout: 5000 });
  await expect(body).toHaveAttribute("data-count", "1");
  await expect(body).toHaveAttribute("data-marketplace", "tiktok");
  await expect(within(body).getByTestId("swx-ship-confirm-number-head")).toHaveTextContent(t("swx:panel.ship.tiktokNumber"));
  await expect(within(body).getByTestId("swx-ship-confirm-message")).toHaveTextContent(id(1));
  await expect(within(body).getByTestId(`swx-ship-confirm-id-${id(1)}`)).toHaveTextContent("#7101");
  await expect(screen.getByTestId("confirm-action")).toHaveTextContent(t("swx:panel.ship.button"));
  await expect(system.moves).toEqual([]);

  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toBeVisible(), { timeout: 5000 });
  await expect(system.moves).toEqual([{ teamId: 12n, orderIds: [7101n], to: OrderStatus.SHIPPED, note: undefined }]);
  await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent(t("swx:panel.ship.movedOne", { status: t("orders.stage.shipped") }));
  await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "shipped"), { timeout: 5000 });
  await expect(canvas.queryByTestId("swx-card-ship")).toBeNull();
  await expect(callsOf(orderDraftClient.orderDraftPush)).toHaveLength(0);
  // Seller Center was read for the order alone.
  await expect(scene.runs).toEqual([{ order: id(1) }]);

  return canvas;
}

export const CardShips: Story = {
  name: "An order page — TikTok Dikirim, ours Sudah diserahkan: Jadikan Dikirim, after a yes",
  args: { url: orderUrl(1) },
  play: async ({ canvasElement }) => {
    await cardShips(canvasElement, "en");
  },
};

export const CardShipsId: Story = {
  name: "Halaman pesanan — Jadikan Dikirim (id)",
  args: { url: orderUrl(1) },
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await cardShips(canvasElement, "id");

    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("Pesanan dipindah ke Dikirim");
  },
};

/** Order 3 — TikTok Selesai, ours Sudah diserahkan: Jadikan Selesai, its confirm the two steps, then two calls in
 *  order — Dikirim, Selesai — and the order reads Selesai. */
async function cardCompletesInTwo(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId("swx-card-ship")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-card-ship")).toHaveTextContent(t("swx:panel.ship.complete"));
  await expect(canvas.getByTestId("swx-card-ship")).toHaveAttribute("data-target", "completed");

  await userEvent.click(canvas.getByTestId("swx-card-ship"));

  const body = await screen.findByTestId("swx-ship-confirm");
  await waitFor(() => expect(body).toBeVisible(), { timeout: 5000 });
  await expect(within(body).getByTestId(`swx-ship-confirm-order-${id(3)}`)).toHaveAttribute("data-steps", "2");
  await expect(within(body).getByTestId(`swx-ship-confirm-move-${id(3)}`).textContent).toBe(
    ["orders.stage.shipping", "orders.stage.shipped", "orders.stage.completed"].map((key) => t(key)).join(""),
  );
  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toBeVisible(), { timeout: 5000 });
  await expect(system.moves).toEqual([
    { teamId: 12n, orderIds: [7103n], to: OrderStatus.SHIPPED, note: undefined },
    { teamId: 12n, orderIds: [7103n], to: OrderStatus.COMPLETED, note: undefined },
  ]);
  await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent(t("swx:panel.ship.movedOne", { status: t("orders.stage.completed") }));
  await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "completed"), { timeout: 5000 });
  await expect(canvas.queryByTestId("swx-card-ship")).toBeNull();

  return canvas;
}

export const CardCompletesInTwo: Story = {
  name: "An order page — TikTok Selesai, ours Sudah diserahkan: Jadikan Selesai moves Dikirim, then Selesai",
  args: { url: orderUrl(3) },
  play: async ({ canvasElement }) => {
    await cardCompletesInTwo(canvasElement, "en");
  },
};

export const CardCompletesInTwoId: Story = {
  name: "Halaman pesanan — Jadikan Selesai, dua langkah (id)",
  args: { url: orderUrl(3) },
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await cardCompletesInTwo(canvasElement, "id");

    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("Pesanan dipindah ke Selesai");
  },
};

export const CardNotOffered: Story = {
  name: "An order page — TikTok Perlu dikirim, ours Sudah diserahkan: no button",
  args: { url: orderUrl(7) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "shipping"), { timeout: 5000 });
    // The button is drawn in the same render as the mark it reads: none now is none at all.
    await expect(canvas.getByTestId("swx-send-open-order")).toBeVisible();
    await expect(canvas.queryByTestId("swx-card-ship")).toBeNull();
  },
};
