import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../../lib/userEventStory";
import type { PanelPage, ShopeeOrderRead } from "../../../shopee/types";
import { sampleOrder } from "../../storyKit";
import { SidePanel } from "../index";
import { shipDecorators, signedIn, tr } from "./shipMoveKit";
import { AT, holding, system } from "./systemMarks";

// SINKRONKAN STATUS ON THE ORDER CARD (the-panel-sets-dikirim-when-shopee-has-shipped, owner A; its 🔄 *One Sinkronkan
// status for Dikirim AND Selesai*, owner A) — under the order's mark, beside Buka Pesanan, ONE button naming its move:
// **Jadikan Dikirim** where Shopee shipped and ours is Sudah diserahkan; **Jadikan Selesai** where Shopee says "Selesai"
// and ours is Dikirim — or Sudah diserahkan, which moves to Dikirim, then Selesai. The same confirm (that one order, from
// → to) and moves as the list; the answer under the order's line. MADE-UP orders and numbers only. 400px, English and
// Indonesian.

const meta = {
  title: "Extension/Side Panel/Sinkronkan status/Card",
  component: SidePanel,
  decorators: shipDecorators,
  args: { page: { kind: "order", read: sampleOrder } },
  beforeEach: signedIn,
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

const CARD_SN = "251205SWXC0001";
const cardOrder = (status: string | undefined): ShopeeOrderRead => ({ ...sampleOrder, orderSn: CARD_SN, status });
const cardPage = (status: string | undefined): PanelPage => ({ kind: "order", read: cardOrder(status) });

/** Our system holds ONE order on the card's number, in `status`. */
const ours = (status: OrderStatus, id = 4401n) => holding([{ ref: CARD_SN, id, status, at: AT }], []);
const handedOver = ours(OrderStatus.SHIPPING);

// ── Jadikan Dikirim (#274) ─────────────────────────────────────────────────────────────────────────────────────────

/** The card's button for its one order → the confirm naming it → yes → one call → the result; the button goes. */
async function cardMoves(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = within(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId("swx-card-ship")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-card-ship")).toHaveTextContent(t("swx:panel.ship.button"));
  await expect(canvas.getByTestId("swx-card-ship")).toHaveAttribute("data-target", "shipped");
  await expect(within(canvas.getByTestId("swx-send-is-order")).getByTestId("swx-card-ship")).toBeVisible();

  await userEvent.click(canvas.getByTestId("swx-card-ship"));

  const body = await screen.findByTestId("swx-ship-confirm");
  await waitFor(() => expect(body).toBeVisible(), { timeout: 5000 });
  await expect(body).toHaveAttribute("data-count", "1");
  await expect(within(body).getByTestId("swx-ship-confirm-message")).toHaveTextContent(CARD_SN);
  await expect(within(body).getByTestId(`swx-ship-confirm-id-${CARD_SN}`)).toHaveTextContent("#4401");
  await expect(screen.getByTestId("confirm-action")).toHaveTextContent(t("swx:panel.ship.button"));
  await expect(system.moves).toEqual([]);

  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toBeVisible(), { timeout: 5000 });
  await expect(system.moves).toEqual([{ teamId: 12n, orderIds: [4401n], to: OrderStatus.SHIPPED, note: undefined }]);
  await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent(t("swx:panel.ship.movedOne", { status: t("orders.stage.shipped") }));
  await waitFor(() => expect(canvas.getByTestId(`swx-mark-${CARD_SN}`)).toHaveAttribute("data-status", "shipped"), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "shipped");
  await expect(canvas.queryByTestId("swx-card-ship")).toBeNull();

  return canvas;
}

export const CardMoves: Story = {
  name: "Jadikan Dikirim for that order, after a yes",
  args: { page: cardPage("Sudah Kirim") },
  beforeEach: handedOver,
  play: async ({ canvasElement }) => {
    await cardMoves(canvasElement, "en");
  },
};

export const CardMovesId: Story = {
  name: "Jadikan Dikirim (id)",
  args: { page: cardPage("Telah Dikirim") },
  beforeEach: handedOver,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await cardMoves(canvasElement, "id");

    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("Pesanan dipindah ke Dikirim");
  },
};

export const CardOffersIt: Story = {
  name: "Jadikan Dikirim — the button under the mark, before a press",
  args: { page: cardPage("Sudah Kirim") },
  beforeEach: handedOver,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-card-ship")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-card-ship")).toHaveTextContent("Jadikan Dikirim");
    await expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "shipping");
  },
};

// ── Jadikan Selesai ───────────────────────────────────────────────────────────────────────────────────────────────

/** Shopee "Selesai", ours Dikirim: Jadikan Selesai → the confirm ([Dikirim] → [Selesai]) → ONE call to Selesai. */
async function cardCompletes(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = within(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(canvas.getByTestId("swx-card-ship")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-card-ship")).toHaveTextContent(t("swx:panel.ship.complete"));
  await expect(canvas.getByTestId("swx-card-ship")).toHaveAttribute("data-target", "completed");

  await userEvent.click(canvas.getByTestId("swx-card-ship"));

  const body = await screen.findByTestId("swx-ship-confirm");
  await waitFor(() => expect(body).toBeVisible(), { timeout: 5000 });
  const message = within(body).getByTestId("swx-ship-confirm-message");
  await expect(message).toHaveTextContent(CARD_SN);
  await expect(message.querySelector('[data-status-badge="from"]')).toHaveTextContent(t("orders.stage.shipped"));
  await expect(message.querySelector('[data-status-badge="to"]')).toHaveTextContent(t("orders.stage.completed"));
  await expect(within(body).getByTestId(`swx-ship-confirm-order-${CARD_SN}`)).toHaveAttribute("data-steps", "1");
  await expect(screen.getByRole("alertdialog")).toHaveTextContent(t("swx:panel.ship.complete"));
  await expect(screen.getByTestId("confirm-action")).toHaveTextContent(t("swx:panel.ship.complete"));
  await expect(system.moves).toEqual([]);

  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toBeVisible(), { timeout: 5000 });
  await expect(system.moves).toEqual([{ teamId: 12n, orderIds: [4402n], to: OrderStatus.COMPLETED, note: undefined }]);
  await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent(t("swx:panel.ship.movedOne", { status: t("orders.stage.completed") }));
  await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "completed"), { timeout: 5000 });
  await expect(canvas.queryByTestId("swx-card-ship")).toBeNull();

  return canvas;
}

export const CardCompletes: Story = {
  name: "Jadikan Selesai — Shopee Selesai, ours Dikirim: one move to Selesai",
  args: { page: cardPage("Selesai") },
  beforeEach: ours(OrderStatus.SHIPPED, 4402n),
  play: async ({ canvasElement }) => {
    await cardCompletes(canvasElement, "en");
  },
};

export const CardCompletesId: Story = {
  name: "Jadikan Selesai (id)",
  args: { page: cardPage("Selesai") },
  beforeEach: ours(OrderStatus.SHIPPED, 4402n),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await cardCompletes(canvasElement, "id");

    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("Pesanan dipindah ke Selesai");
  },
};

export const CardOffersSelesai: Story = {
  name: "Jadikan Selesai — the button under the mark, before a press",
  args: { page: cardPage("Selesai") },
  beforeEach: ours(OrderStatus.SHIPPED, 4402n),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-card-ship")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-card-ship")).toHaveTextContent("Jadikan Selesai");
    await expect(canvas.getByTestId("swx-card-ship")).toHaveAttribute("data-target", "completed");
    await expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "shipped");
    await expect(system.moves).toEqual([]);
  },
};

export const CardTwoMoves: Story = {
  name: "Jadikan Selesai — ours still Sudah diserahkan: Dikirim, then Selesai",
  args: { page: cardPage("Selesai") },
  beforeEach: ours(OrderStatus.SHIPPING, 4403n),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-card-ship")).toHaveTextContent("Jadikan Selesai"), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("swx-card-ship"));

    const body = await screen.findByTestId("swx-ship-confirm");
    await waitFor(() => expect(body).toBeVisible(), { timeout: 5000 });
    await expect(within(body).getByTestId("swx-ship-confirm-message")).toHaveTextContent(
      `Order ${CARD_SN} yang statusnya Sudah diserahkan akan diubah menjadi Selesai.`,
    );
    await expect(within(body).getByTestId(`swx-ship-confirm-order-${CARD_SN}`)).toHaveAttribute("data-steps", "2");
    await expect(within(body).getByTestId(`swx-ship-confirm-move-${CARD_SN}`).textContent).toBe("Sudah diserahkanDikirimSelesai");

    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toBeVisible(), { timeout: 5000 });
    await expect(system.moves).toEqual([
      { teamId: 12n, orderIds: [4403n], to: OrderStatus.SHIPPED, note: undefined },
      { teamId: 12n, orderIds: [4403n], to: OrderStatus.COMPLETED, note: undefined },
    ]);
    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("Pesanan dipindah ke Selesai");
    await expect(canvas.queryByTestId("swx-ship-moved-shipped")).toBeNull();
    await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "completed"), { timeout: 5000 });
    await expect(canvas.queryByTestId("swx-card-ship")).toBeNull();
  },
};

// ── Nothing offered ───────────────────────────────────────────────────────────────────────────────────────────────

/** The card's mark is in (our order's status drawn) and no button is offered. */
async function cardOffersNothing(canvasElement: HTMLElement, status: string) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", status), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-send-open-order")).toBeVisible();
  await expect(canvas.queryByTestId("swx-card-ship")).toBeNull();
}

export const CardOursDikirim: Story = {
  name: "Shopee Sudah Kirim, ours Dikirim already: no button",
  args: { page: cardPage("Sudah Kirim") },
  beforeEach: ours(OrderStatus.SHIPPED, 4402n),
  play: async ({ canvasElement }) => {
    await cardOffersNothing(canvasElement, "shipped");
  },
};

export const CardShopeeNotShipped: Story = {
  name: "Shopee still Perlu Dikirim: no button",
  args: { page: cardPage("Perlu Dikirim") },
  beforeEach: handedOver,
  play: async ({ canvasElement }) => {
    await cardOffersNothing(canvasElement, "shipping");
  },
};

export const CardMasalah: Story = {
  name: "Shopee Selesai, ours in Masalah: no button",
  args: { page: cardPage("Selesai") },
  beforeEach: ours(OrderStatus.PROBLEM, 4404n),
  play: async ({ canvasElement }) => {
    await cardOffersNothing(canvasElement, "problem");
  },
};
