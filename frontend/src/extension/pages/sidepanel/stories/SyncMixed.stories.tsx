import { Code, ConnectError } from "@connectrpc/connect";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { rpcError } from "../../../../api/clients";
import { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../../lib/userEventStory";
import { sampleOrder } from "../../storyKit";
import { SidePanel } from "../index";
import { listPageOf, listRow, shipDecorators, signedIn, tr } from "./shipMoveKit";
import type { Canvas } from "./shipMoveKit";
import { AT, holding, system } from "./systemMarks";

// SINKRONKAN STATUS ON THE LIST — DIKIRIM AND SELESAI TOGETHER (the-panel-sets-dikirim-when-shopee-has-shipped, its 🔄
// *One Sinkronkan status for Dikirim AND Selesai*, owner A) — on Seller Centre's Semua tab, where Shopee's words differ
// per row: Shopee shipped + ours Sudah diserahkan → Dikirim; "Selesai" + ours Dikirim → Selesai; "Selesai" + ours Sudah
// diserahkan → Dikirim then Selesai (the second only where the first moved); ours in Masalah, at or past the target, an
// unknown word, or two orders on the number → no checkbox. Each offered row says its target after our mark; the confirm
// lists each order from → to; the moves are ONE call per target, Dikirim first. MADE-UP orders, numbers and buyers
// only. 400px, English and Indonesian.

const meta = {
  title: "Extension/Side Panel/Sinkronkan status/List — Dikirim and Selesai",
  component: SidePanel,
  decorators: shipDecorators,
  args: { page: { kind: "order", read: sampleOrder } },
  beforeEach: signedIn,
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

const sn = (n: number) => `251208SWXS00${n}`;

/** Shopee's words per row — rows 1–3 qualify, 4–8 do not (see `mixedHolds`). */
const WORDS = ["Sudah Kirim", "Selesai", "Selesai", "Selesai", "Selesai", "Telah Dikirim", "Dalam Pengiriman", "Selesai"];
const mixedPage = listPageOf(
  "all",
  WORDS.map((words, i) => listRow(sn(i + 1), words, i + 1)),
);

/** Row 1: Sudah Kirim + ours Sudah diserahkan → Dikirim. Row 2: Selesai + ours Dikirim → Selesai. Row 3: Selesai + ours
 *  Sudah diserahkan → Dikirim, then Selesai. Row 4: Selesai + ours in Masalah. Row 5: Selesai + ours Selesai already.
 *  Row 6: Telah Dikirim + ours Dikirim already. Row 7: a word not seen yet + ours Sudah diserahkan. Row 8: Selesai +
 *  TWO orders on the number. */
const mixedHolds = holding(
  [
    { ref: sn(1), id: 4501n, status: OrderStatus.SHIPPING, at: AT },
    { ref: sn(2), id: 4502n, status: OrderStatus.SHIPPED, at: AT },
    { ref: sn(3), id: 4503n, status: OrderStatus.SHIPPING, at: AT },
    { ref: sn(4), id: 4504n, status: OrderStatus.PROBLEM, at: AT },
    { ref: sn(5), id: 4505n, status: OrderStatus.COMPLETED, at: AT },
    { ref: sn(6), id: 4506n, status: OrderStatus.SHIPPED, at: AT },
    { ref: sn(7), id: 4507n, status: OrderStatus.SHIPPING, at: AT },
    { ref: sn(8), id: 4508n, status: OrderStatus.SHIPPED, at: AT },
    { ref: sn(8), id: 4518n, status: OrderStatus.SHIPPED, at: AT + 3600n },
  ],
  [],
);

const withMixed = { args: { page: mixedPage }, beforeEach: mixedHolds } as const;

/** A story's own knob on top of the mixed holds. */
const withMixedAnd = (knob: () => void) => ({
  args: { page: mixedPage },
  beforeEach: () => {
    const restore = mixedHolds();
    knob();

    return restore;
  },
});

const pick = (canvas: Canvas, n: number) => canvas.getByTestId(`swx-ship-pick-${sn(n)}`);

/** Rows 1–3 offered, each with its target (and how many moves), rows 4–8 not — the marks in, so nothing is merely late. */
async function mixedOffers(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = within(canvasElement);
  const t = tr(lng);

  await waitFor(() => expect(pick(canvas, 1)).toBeVisible(), { timeout: 5000 });
  for (const [n, target, steps, name] of [
    [1, "shipped", "1", "orders.stage.shipped"],
    [2, "completed", "1", "orders.stage.completed"],
    [3, "completed", "2", "orders.stage.completed"],
  ] as const) {
    await expect(pick(canvas, n)).toBeVisible();
    const label = canvas.getByTestId(`swx-sync-target-${sn(n)}`);
    await expect(label).toHaveAttribute("data-target", target);
    await expect(label).toHaveAttribute("data-steps", steps);
    await expect(label).toHaveTextContent(t(name));
  }
  // The two-move row says both steps on hover.
  await expect(canvas.getByTestId(`swx-sync-target-${sn(3)}`)).toHaveAttribute(
    "title",
    t("swx:panel.ship.targetTwo", { first: t("orders.stage.shipped"), status: t("orders.stage.completed") }),
  );

  // Masalah is NOT offered — its mark says so.
  await expect(canvas.getByTestId(`swx-mark-${sn(4)}`)).toHaveAttribute("data-status", "problem");
  await expect(canvas.getByTestId(`swx-mark-${sn(5)}`)).toHaveAttribute("data-status", "completed");
  await expect(canvas.getByTestId(`swx-mark-${sn(6)}`)).toHaveAttribute("data-status", "shipped");
  await expect(canvas.getByTestId(`swx-mark-${sn(7)}`)).toHaveAttribute("data-status", "shipping");
  await expect(canvas.getByTestId(`swx-mark-count-${sn(8)}`)).toHaveTextContent("2");
  for (const n of [4, 5, 6, 7, 8]) {
    await expect(canvas.queryByTestId(`swx-ship-pick-${sn(n)}`)).toBeNull();
    await expect(canvas.queryByTestId(`swx-sync-target-${sn(n)}`)).toBeNull();
  }

  await expect(canvas.getByTestId("swx-ship-all")).toHaveTextContent(t("swx:panel.ship.all", { n: 3 }));
  await expect(canvas.getByTestId("swx-ship")).toHaveTextContent(t("swx:panel.ship.syncCount", { n: 0 }));
  await expect(canvas.getByTestId("swx-ship")).toBeDisabled();
  await expect(system.moves).toEqual([]);

  return canvas;
}

export const MixedOffers: Story = {
  name: "Mixed — → Dikirim, → Selesai, two moves; Masalah and the rest not offered",
  ...withMixed,
  play: async ({ canvasElement }) => {
    await mixedOffers(canvasElement, "en");
  },
};

export const MixedOffersId: Story = {
  name: "Mixed — the targets (id)",
  ...withMixed,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await mixedOffers(canvasElement, "id");

    await expect(canvas.getByTestId(`swx-sync-target-${sn(1)}`)).toHaveTextContent("Dikirim");
    await expect(canvas.getByTestId(`swx-sync-target-${sn(2)}`)).toHaveTextContent("Selesai");
    await expect(canvas.getByTestId("swx-ship-all")).toHaveTextContent("Pilih semua (3)");
    await expect(canvas.getByTestId("swx-ship")).toHaveTextContent("Sinkronkan status (0)");
  },
};

/** Pilih semua → Sinkronkan status (3) → the confirm: the plain sentence (the moves differ), each order from → to. */
async function mixedAsk(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = await mixedOffers(canvasElement, lng);
  const t = tr(lng);

  await userEvent.click(canvas.getByTestId("swx-ship-all"));
  await waitFor(() => expect(pick(canvas, 3)).toHaveAttribute("data-state", "checked"), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-ship")).toHaveTextContent(t("swx:panel.ship.syncCount", { n: 3 }));

  await userEvent.click(canvas.getByTestId("swx-ship"));

  const body = await screen.findByTestId("swx-ship-confirm");
  await waitFor(() => expect(body).toBeVisible(), { timeout: 5000 });
  await expect(body).toHaveAttribute("data-count", "3");
  await expect(within(body).getByTestId("swx-ship-confirm-message")).toHaveTextContent(t("swx:panel.ship.confirmMixed", { n: 3 }));
  for (const [n, id, from, to, steps, badges] of [
    [1, "4501", "shipping", "shipped", "1", ["orders.stage.shipping", "orders.stage.shipped"]],
    [2, "4502", "shipped", "completed", "1", ["orders.stage.shipped", "orders.stage.completed"]],
    [3, "4503", "shipping", "completed", "2", ["orders.stage.shipping", "orders.stage.shipped", "orders.stage.completed"]],
  ] as const) {
    const order = within(body).getByTestId(`swx-ship-confirm-order-${sn(n)}`);
    await expect(order).toHaveAttribute("data-from", from);
    await expect(order).toHaveAttribute("data-to", to);
    await expect(order).toHaveAttribute("data-steps", steps);
    await expect(within(order).getByTestId(`swx-ship-confirm-sn-${sn(n)}`)).toHaveTextContent(sn(n));
    await expect(within(order).getByTestId(`swx-ship-confirm-id-${sn(n)}`)).toHaveTextContent(`#${id}`);
    // The move as the seller's badges, in order.
    const move = within(order).getByTestId(`swx-ship-confirm-move-${sn(n)}`);
    await expect(move.textContent).toBe(badges.map((key) => t(key)).join(""));
  }
  await expect(screen.getByRole("alertdialog")).toHaveTextContent(t("swx:panel.ship.sync"));
  await expect(screen.getByTestId("confirm-action")).toHaveTextContent(t("swx:panel.ship.syncCount", { n: 3 }));
  await expect(system.moves).toEqual([]);

  return canvas;
}

export const MixedAsks: Story = {
  name: "Mixed — the confirm lists each order from → to, nothing sent yet",
  ...withMixed,
  play: async ({ canvasElement }) => {
    await mixedAsk(canvasElement, "en");
  },
};

export const MixedAsksId: Story = {
  name: "Mixed — the confirm (id)",
  ...withMixed,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await mixedAsk(canvasElement, "id");

    await expect(screen.getByTestId("swx-ship-confirm-message")).toHaveTextContent("3 order akan diubah statusnya:");
  },
};

/** The yes: the Dikirim call (rows 1 and 3), THEN the Selesai call (rows 2 and 3) — the panel's team both times. */
async function mixedMove(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = await mixedAsk(canvasElement, lng);
  const t = tr(lng);

  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toBeVisible(), { timeout: 5000 });
  await expect(system.moves).toEqual([
    { teamId: 12n, orderIds: [4501n, 4503n], to: OrderStatus.SHIPPED, note: undefined },
    { teamId: 12n, orderIds: [4502n, 4503n], to: OrderStatus.COMPLETED, note: undefined },
  ]);
  await expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-moved", "3");
  await expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-refused", "0");
  await expect(canvas.getByTestId("swx-ship-moved-shipped")).toHaveTextContent(
    t("swx:panel.ship.moved", { n: 1, status: t("orders.stage.shipped") }),
  );
  await expect(canvas.getByTestId("swx-ship-moved-completed")).toHaveTextContent(
    t("swx:panel.ship.moved", { n: 2, status: t("orders.stage.completed") }),
  );

  // The marks read again: 1 Dikirim, 2 and 3 Selesai — none offered, the bar gone.
  await waitFor(() => expect(canvas.getByTestId(`swx-mark-${sn(3)}`)).toHaveAttribute("data-status", "completed"), { timeout: 5000 });
  await expect(canvas.getByTestId(`swx-mark-${sn(1)}`)).toHaveAttribute("data-status", "shipped");
  await expect(canvas.getByTestId(`swx-mark-${sn(2)}`)).toHaveAttribute("data-status", "completed");
  for (const n of [1, 2, 3]) {
    await expect(canvas.queryByTestId(`swx-ship-pick-${sn(n)}`)).toBeNull();
  }
  await expect(canvas.queryByTestId("swx-ship-bar")).toBeNull();

  return canvas;
}

export const MixedMoves: Story = {
  name: "Yes → the Dikirim call, then the Selesai call — 1 to Dikirim, 2 to Selesai",
  ...withMixed,
  play: async ({ canvasElement }) => {
    await mixedMove(canvasElement, "en");
  },
};

export const MixedMovesId: Story = {
  name: "Yes → 1 to Dikirim, 2 to Selesai (id)",
  ...withMixed,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await mixedMove(canvasElement, "id");

    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("1 dipindah ke Dikirim");
    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("2 dipindah ke Selesai");
  },
};

/** Row 3's Selesai refused after its Dikirim moved: it counts moved (to Dikirim) AND refused (to Selesai). */
async function secondRefused(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = await mixedAsk(canvasElement, lng);
  const t = tr(lng);

  await userEvent.click(screen.getByTestId("confirm-action"));

  await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-refused", "1"), { timeout: 5000 });
  await expect(system.moves.map((m) => [m.to, m.orderIds])).toEqual([
    [OrderStatus.SHIPPED, [4501n, 4503n]],
    [OrderStatus.COMPLETED, [4502n, 4503n]],
  ]);
  await expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-moved", "3");
  await expect(canvas.getByTestId("swx-ship-moved-shipped")).toHaveTextContent(t("swx:panel.ship.moved", { n: 2, status: t("orders.stage.shipped") }));
  await expect(canvas.getByTestId("swx-ship-moved-completed")).toHaveTextContent(
    t("swx:panel.ship.moved", { n: 1, status: t("orders.stage.completed") }),
  );
  const refused = canvas.getByTestId(`swx-ship-refused-${sn(3)}`);
  await expect(refused).toHaveAttribute("data-to", "completed");
  await expect(refused).toHaveTextContent(`${sn(3)} ${t("swx:panel.ship.toStatus", { status: t("orders.stage.completed") })} — a return is open on this order`);

  // Row 3 is Dikirim now — and offered again, → Selesai in one move, unticked; the others are done.
  await waitFor(() => expect(canvas.getByTestId(`swx-mark-${sn(3)}`)).toHaveAttribute("data-status", "shipped"), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId(`swx-sync-target-${sn(3)}`)).toHaveAttribute("data-steps", "1"), { timeout: 5000 });
  await expect(pick(canvas, 3)).not.toHaveAttribute("data-state", "checked");
  await expect(canvas.queryByTestId(`swx-ship-pick-${sn(1)}`)).toBeNull();
  await expect(canvas.queryByTestId(`swx-ship-pick-${sn(2)}`)).toBeNull();
  await expect(canvas.getByTestId("swx-ship")).toBeDisabled();

  return canvas;
}

export const SecondRefused: Story = {
  name: "One refused — row 3's Selesai: moved to Dikirim, not to Selesai, its reason shown",
  ...withMixedAnd(() => {
    system.refuseTo = { "4503": { to: OrderStatus.COMPLETED, reason: "a return is open on this order" } };
  }),
  play: async ({ canvasElement }) => {
    await secondRefused(canvasElement, "en");
  },
};

export const SecondRefusedId: Story = {
  name: "One refused — the partial answer (id)",
  ...withMixedAnd(() => {
    system.refuseTo = { "4503": { to: OrderStatus.COMPLETED, reason: "a return is open on this order" } };
  }),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await secondRefused(canvasElement, "id");

    await expect(canvas.getByTestId("swx-ship-result")).toHaveTextContent("1 tidak dipindah");
    await expect(canvas.getByTestId(`swx-ship-refused-${sn(3)}`)).toHaveTextContent(`${sn(3)} ke Selesai — a return is open on this order`);
  },
};

export const FirstRefusedNoSecond: Story = {
  name: "Row 3's Dikirim refused — it never goes on to Selesai",
  ...withMixedAnd(() => {
    system.refuseTo = { "4503": { to: OrderStatus.SHIPPED, reason: "the order's warehouse has not handed it over yet" } };
  }),
  play: async ({ canvasElement }) => {
    const canvas = await mixedAsk(canvasElement, "en");

    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-refused", "1"), { timeout: 5000 });
    // The Selesai call carries row 2 only — row 3's first move did not happen.
    await expect(system.moves.map((m) => [m.to, m.orderIds])).toEqual([
      [OrderStatus.SHIPPED, [4501n, 4503n]],
      [OrderStatus.COMPLETED, [4502n]],
    ]);
    await expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-moved", "2");
    await expect(canvas.getByTestId(`swx-ship-refused-${sn(3)}`)).toHaveAttribute("data-to", "shipped");
    await expect(canvas.getByTestId(`swx-ship-refused-${sn(3)}`)).toHaveTextContent(
      `${sn(3)} to Shipped — the order's warehouse has not handed it over yet`,
    );
    // Still Sudah diserahkan: offered again with both moves.
    await waitFor(() => expect(canvas.getByTestId(`swx-mark-${sn(2)}`)).toHaveAttribute("data-status", "completed"), { timeout: 5000 });
    await expect(canvas.getByTestId(`swx-mark-${sn(3)}`)).toHaveAttribute("data-status", "shipping");
    await expect(canvas.getByTestId(`swx-sync-target-${sn(3)}`)).toHaveAttribute("data-steps", "2");
  },
};

export const DikirimCallFails: Story = {
  name: "The Dikirim call fails — the Selesai call still goes for row 2; rows 1 and 3 say why",
  ...withMixedAnd(() => {
    system.moveFailingTo = OrderStatus.SHIPPED;
  }),
  play: async ({ canvasElement }) => {
    const canvas = await mixedAsk(canvasElement, "en");
    const failure = rpcError(new ConnectError("the order service did not answer", Code.Unavailable));

    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-refused", "2"), { timeout: 5000 });
    await expect(system.moves.map((m) => [m.to, m.orderIds])).toEqual([
      [OrderStatus.SHIPPED, [4501n, 4503n]],
      [OrderStatus.COMPLETED, [4502n]],
    ]);
    await expect(canvas.getByTestId("swx-ship-result")).toHaveAttribute("data-moved", "1");
    await expect(canvas.getByTestId("swx-ship-moved")).toHaveTextContent("1 moved to Completed");
    for (const n of [1, 3]) {
      await expect(canvas.getByTestId(`swx-ship-refused-${sn(n)}`)).toHaveTextContent(`${sn(n)} to Shipped — ${failure}`);
    }
    // An answer came (the Selesai call): the ticks clear; rows 1 and 3, unmoved, stay offered.
    await waitFor(() => expect(canvas.getByTestId(`swx-mark-${sn(2)}`)).toHaveAttribute("data-status", "completed"), { timeout: 5000 });
    await expect(pick(canvas, 1)).not.toHaveAttribute("data-state", "checked");
    await expect(pick(canvas, 3)).not.toHaveAttribute("data-state", "checked");
  },
};
