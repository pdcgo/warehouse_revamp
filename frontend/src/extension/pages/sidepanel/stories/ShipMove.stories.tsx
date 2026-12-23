import { Code, ConnectError } from "@connectrpc/connect";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { rpcError } from "../../../../api/clients";
import i18n from "../../../../i18n/config";
import { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../../lib/userEventStory";
import { sampleOrder } from "../../storyKit";
import { SidePanel } from "../index";
import { listPageOf, listRow, shipDecorators, signedIn, tr } from "./shipMoveKit";
import type { Canvas } from "./shipMoveKit";
import { AT, holding, system } from "./systemMarks";

// SINKRONKAN STATUS ON THE LIST — DIKIRIM (the-panel-sets-dikirim-when-shopee-has-shipped: #274's Jadikan Dikirim, now
// the bar's *Sinkronkan status*, its 🔄 line) — where Shopee says an order has shipped ("Sudah Kirim" / "Telah Dikirim")
// and its mark in our system is ONE order still Sudah diserahkan, the row carries a checkbox and its target "→ Dikirim";
// the bar says Pilih semua (k) · Sinkronkan status (n). It asks first, then makes ONE OrderStatusChange to Dikirim for the
// panel's team, says the answer in place and re-reads the marks. Dikirim and Selesai together: SyncMixed.stories.tsx; the
// card: ShipCard.stories.tsx. MADE-UP orders, numbers and buyers only. 400px, English and Indonesian.

const meta = {
  title: "Extension/Side Panel/Sinkronkan status/List",
  component: SidePanel,
  decorators: shipDecorators,
  args: { page: { kind: "order", read: sampleOrder } },
  beforeEach: signedIn,
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

const sn = (n: number) => `251205SWXD00${n}`;

/** Shopee's words per row, and what our system holds for it (below): only rows 1 and 2 qualify. */
const WORDS = ["Sudah Kirim", "Telah Dikirim", "Perlu Dikirim", "Sudah Kirim", "Sudah Kirim", "Telah Dikirim", "Sudah Kirim"];
const listPage = listPageOf(
  "shipping",
  WORDS.map((words, i) => listRow(sn(i + 1), words, i + 1)),
);

/** Row 1: Sudah Kirim + our order Sudah diserahkan. Row 2: Telah Dikirim + Sudah diserahkan. Row 3: Shopee still Perlu
 *  Dikirim (ours Sudah diserahkan). Row 4: ours Dikirim already. Row 5: a draft. Row 6: nothing of ours. Row 7: TWO
 *  orders on the number, both Sudah diserahkan — which one moves is unclear. */
const listHolds = holding(
  [
    { ref: sn(1), id: 4301n, status: OrderStatus.SHIPPING, at: AT },
    { ref: sn(2), id: 4302n, status: OrderStatus.SHIPPING, at: AT },
    { ref: sn(3), id: 4303n, status: OrderStatus.SHIPPING, at: AT },
    { ref: sn(4), id: 4304n, status: OrderStatus.SHIPPED, at: AT },
    { ref: sn(7), id: 4307n, status: OrderStatus.SHIPPING, at: AT },
    { ref: sn(7), id: 4317n, status: OrderStatus.SHIPPING, at: AT + 3600n },
  ],
  [{ ref: sn(5), id: 5305n, at: AT, shopId: 21n }],
);

const withList = { args: { page: listPage }, beforeEach: listHolds } as const;

const pick = (canvas: Canvas, n: number) => canvas.getByTestId(`swx-ship-pick-${sn(n)}`);

/** The rows drawn with their marks: checkboxes and "→ Dikirim" on rows 1 and 2 only, the bar over them — nothing ticked,
 *  the button held. */
async function listOffers(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = within(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(pick(canvas, 1)).toBeVisible(), { timeout: 5000 });
  await expect(pick(canvas, 2)).toBeVisible();
  for (const n of [1, 2]) {
    const target = canvas.getByTestId(`swx-sync-target-${sn(n)}`);
    await expect(target).toHaveAttribute("data-target", "shipped");
    await expect(target).toHaveAttribute("data-steps", "1");
    await expect(target).toHaveTextContent(t("orders.stage.shipped"));
  }
  for (const n of [3, 4, 5, 6, 7]) {
    await expect(canvas.queryByTestId(`swx-ship-pick-${sn(n)}`)).toBeNull();
    await expect(canvas.queryByTestId(`swx-sync-target-${sn(n)}`)).toBeNull();
  }
  // The marks are in (the rows that do not qualify carry theirs), so no checkbox is merely late.
  await expect(canvas.getByTestId(`swx-mark-${sn(4)}`)).toHaveAttribute("data-status", "shipped");
  await expect(canvas.getByTestId(`swx-mark-count-${sn(7)}`)).toHaveTextContent("2");

  const bar = canvas.getByTestId("swx-ship-bar");
  await expect(within(bar).getByTestId("swx-ship-all")).toHaveTextContent(t("swx:panel.ship.all", { n: 2 }));
  await expect(canvas.getByTestId("swx-ship")).toHaveTextContent(t("swx:panel.ship.syncCount", { n: 0 }));
  await expect(canvas.getByTestId("swx-ship")).toBeDisabled();
  // The bar sits above the rows.
  await expect(bar.getBoundingClientRect().bottom).toBeLessThanOrEqual(canvas.getByTestId("swx-order-list-rows").getBoundingClientRect().top);

  return canvas;
}

export const ListOffers: Story = {
  name: "Dikirim — a checkbox only where Shopee shipped and ours is Sudah diserahkan",
  ...withList,
  play: async ({ canvasElement }) => {
    await listOffers(canvasElement, "en");
  },
};

export const ListOffersId: Story = {
  name: "Dikirim — the checkboxes (id)",
  ...withList,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await listOffers(canvasElement, "id");

    await expect(canvas.getByTestId("swx-ship-all")).toHaveTextContent("Pilih semua (2)");
    await expect(canvas.getByTestId("swx-ship")).toHaveTextContent("Sinkronkan status (0)");
    await expect(canvas.getByTestId(`swx-sync-target-${sn(1)}`)).toHaveTextContent("Dikirim");
  },
};

export const TickNeverOpens: Story = {
  name: "A tick never opens the order — the checkbox sits above the row's button",
  ...withList,
  play: async ({ canvasElement }) => {
    const canvas = await listOffers(canvasElement, "en");

    // What a pointer at the checkbox's middle hits is the checkbox, not the row's stretched button.
    const box = pick(canvas, 1).getBoundingClientRect();
    await expect(pick(canvas, 1).contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))).toBe(true);

    await userEvent.click(pick(canvas, 1));

    await waitFor(() => expect(pick(canvas, 1)).toHaveAttribute("data-state", "checked"), { timeout: 5000 });
    await expect(within(pick(canvas, 1)).getByRole("checkbox", { hidden: true })).toHaveAccessibleName(
      i18n.t("swx:panel.ship.pick", { lng: "en", number: sn(1), status: i18n.t("orders.stage.shipped", { lng: "en" }) }),
    );
    await expect(canvas.getByTestId("swx-ship")).toHaveTextContent("Sync status (1)");
    await expect(canvas.getByTestId("swx-ship")).toBeEnabled();
    await expect(canvas.getByTestId("swx-ship-all")).toHaveAttribute("data-state", "indeterminate");
    await expect(canvas.queryByTestId("swx-order-list-order")).toBeNull();
    await expect(system.moves).toEqual([]);

    // Untick: back to 0, held.
    await userEvent.click(pick(canvas, 1));
    await waitFor(() => expect(canvas.getByTestId("swx-ship")).toBeDisabled(), { timeout: 5000 });
  },
};

/** Pilih semua → Sinkronkan status (2) → the confirm, listing both orders: Shopee's number, ours, and the move. */
async function pickAllAndAsk(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = await listOffers(canvasElement, lng);
  const t = tr(lng);

  await userEvent.click(canvas.getByTestId("swx-ship-all"));
  await waitFor(() => expect(pick(canvas, 2)).toHaveAttribute("data-state", "checked"), { timeout: 5000 });
  await expect(pick(canvas, 1)).toHaveAttribute("data-state", "checked");
  await expect(canvas.getByTestId("swx-ship")).toHaveTextContent(t("swx:panel.ship.syncCount", { n: 2 }));

  await userEvent.click(canvas.getByTestId("swx-ship"));

  const body = await screen.findByTestId("swx-ship-confirm");
  await waitFor(() => expect(body).toBeVisible(), { timeout: 5000 });
  await expect(body).toHaveAttribute("data-count", "2");
  for (const [n, id] of [[1, "4301"], [2, "4302"]] as const) {
    await expect(within(body).getByTestId(`swx-ship-confirm-sn-${sn(n)}`)).toHaveTextContent(sn(n));
    await expect(within(body).getByTestId(`swx-ship-confirm-id-${sn(n)}`)).toHaveTextContent(`#${id}`);
    await expect(within(body).getByTestId(`swx-ship-confirm-order-${sn(n)}`)).toHaveAttribute("data-from", "shipping");
    await expect(within(body).getByTestId(`swx-ship-confirm-order-${sn(n)}`)).toHaveAttribute("data-to", "shipped");
  }
  // Both make the same move, so the web app's sentence, its statuses as the seller's badges: Sudah diserahkan → Dikirim.
  const message = within(body).getByTestId("swx-ship-confirm-message");
  await expect(message.querySelector('[data-status-badge="from"]')).toHaveTextContent(t("orders.stage.shipping"));
  await expect(message.querySelector('[data-status-badge="to"]')).toHaveTextContent(t("orders.stage.shipped"));
  await expect(screen.getByRole("alertdialog")).toHaveTextContent(t("swx:panel.ship.sync"));
  await expect(screen.getByTestId("confirm-action")).toHaveTextContent(t("swx:panel.ship.syncCount", { n: 2 }));
  await expect(screen.getByTestId("confirm-dismiss")).toHaveTextContent(t("common.cancel"));
  // Nothing is sent before the yes.
  await expect(system.moves).toEqual([]);

  return canvas;
}

export const PickAllAsks: Story = {
  name: "Pick all → the confirm lists both orders, nothing sent yet",
  ...withList,
  play: async ({ canvasElement }) => {
    await pickAllAndAsk(canvasElement, "en");
  },
};

export const PickAllAsksId: Story = {
  name: "Pick all → the confirm (id)",
  ...withList,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await pickAllAndAsk(canvasElement, "id");

    await expect(screen.getByTestId("swx-ship-confirm-message")).toHaveTextContent(
      "2 order yang statusnya Sudah diserahkan akan diubah menjadi Dikirim.",
    );
  },
};

/** The yes: ONE call carrying both ids, to Dikirim, for the panel's team; the answer in place; the marks re-read. */
async function pickAllAndMove(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = await pickAllAndAsk(canvasElement, lng);
  const t = tr(lng);
  const asked = system.orderAsks.length;

  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toBeVisible(), { timeout: 5000 });
  await expect(system.moves).toEqual([{ teamId: 12n, orderIds: [4301n, 4302n], to: OrderStatus.SHIPPED, note: undefined }]);
  await expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-moved", "2");
  await expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-refused", "0");
  await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent(
    t("swx:panel.ship.moved", { n: 2, status: t("orders.stage.shipped") }),
  );
  await expect(canvas.queryByTestId("swx-ship-moved-completed")).toBeNull();

  // The marks read again: both rows show Dikirim, lose their checkbox, and with no row left the bar goes.
  await waitFor(() => expect(canvas.getByTestId(`swx-mark-${sn(1)}`)).toHaveAttribute("data-status", "shipped"), { timeout: 5000 });
  await expect(canvas.getByTestId(`swx-mark-${sn(2)}`)).toHaveAttribute("data-status", "shipped");
  await expect(system.orderAsks.length).toBeGreaterThan(asked);
  await expect(canvas.queryByTestId(`swx-ship-pick-${sn(1)}`)).toBeNull();
  await expect(canvas.queryByTestId(`swx-ship-pick-${sn(2)}`)).toBeNull();
  await expect(canvas.queryByTestId("swx-ship-bar")).toBeNull();
  await waitFor(() => expect(screen.queryByTestId("swx-ship-confirm")).toBeNull(), { timeout: 5000 });

  return canvas;
}

export const PickAllMoves: Story = {
  name: "Yes → one call for both, to Dikirim, the panel's team — 2 moved, the marks re-read",
  ...withList,
  play: async ({ canvasElement }) => {
    await pickAllAndMove(canvasElement, "en");
  },
};

export const PickAllMovesId: Story = {
  name: "Yes → 2 moved (id)",
  ...withList,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await pickAllAndMove(canvasElement, "id");

    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("2 dipindah ke Dikirim");
  },
};

export const OneRefused: Story = {
  name: "One refused — its reason shown, the other moved, the ticks cleared",
  args: { page: listPage },
  beforeEach: () => {
    const restore = listHolds();
    system.refuse = { "4302": "the order's warehouse has not handed it over yet" };

    return restore;
  },
  play: async ({ canvasElement }) => {
    const canvas = await pickAllAndAsk(canvasElement, "en");

    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-refused", "1"), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-moved", "1");
    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("1 moved to Shipped");
    await expect(canvas.getByTestId(`swx-ship-refused-${sn(2)}`)).toHaveTextContent(
      `${sn(2)} to Shipped — the order's warehouse has not handed it over yet`,
    );
    await expect(canvas.getByTestId(`swx-ship-refused-${sn(2)}`)).toHaveAttribute("data-to", "shipped");
    await expect(canvas.queryByTestId(`swx-ship-refused-${sn(1)}`)).toBeNull();

    // Row 1 moved (Dikirim, no checkbox); row 2 still Sudah diserahkan keeps its checkbox — unticked, the bar at 0.
    await waitFor(() => expect(canvas.getByTestId(`swx-mark-${sn(1)}`)).toHaveAttribute("data-status", "shipped"), { timeout: 5000 });
    await expect(canvas.queryByTestId(`swx-ship-pick-${sn(1)}`)).toBeNull();
    await expect(pick(canvas, 2)).not.toHaveAttribute("data-state", "checked");
    await expect(canvas.getByTestId("swx-ship-all")).toHaveTextContent("Select all (1)");
    await expect(canvas.getByTestId("swx-ship")).toBeDisabled();
  },
};

export const CancelSendsNothing: Story = {
  name: "Batal sends nothing — the ticks stay",
  ...withList,
  play: async ({ canvasElement }) => {
    const canvas = await pickAllAndAsk(canvasElement, "en");

    await userEvent.click(screen.getByTestId("confirm-dismiss"));

    await waitFor(() => expect(screen.queryByTestId("swx-ship-confirm")).toBeNull(), { timeout: 5000 });
    await expect(system.moves).toEqual([]);
    await expect(canvas.queryByTestId("swx-ship-result")).toBeNull();
    await expect(pick(canvas, 1)).toHaveAttribute("data-state", "checked");
    await expect(canvas.getByTestId("swx-ship")).toHaveTextContent("Sync status (2)");
  },
};

export const CallFails: Story = {
  name: "The call fails — said in place, nothing marked moved",
  args: { page: listPage },
  beforeEach: () => {
    const restore = listHolds();
    system.moveFailing = true;

    return restore;
  },
  play: async ({ canvasElement }) => {
    const canvas = await pickAllAndAsk(canvasElement, "en");

    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-state", "failed"), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-ship-result")).toHaveTextContent(i18n.t("swx:panel.ship.failed", { lng: "en" }));
    // The app's own words for the failure (rpcError), as every web-app error line.
    await expect(canvas.getByTestId("swx-ship-failed")).toHaveTextContent(
      rpcError(new ConnectError("the order service did not answer", Code.Unavailable)),
    );
    await expect(canvas.queryByTestId("swx-ship-moved")).toBeNull();
    // Still Sudah diserahkan: the checkboxes stay, ticked — Sinkronkan status can be pressed again.
    await expect(pick(canvas, 1)).toHaveAttribute("data-state", "checked");
    await expect(canvas.getByTestId(`swx-mark-${sn(1)}`)).toHaveAttribute("data-status", "shipping");
  },
};
