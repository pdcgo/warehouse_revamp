import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import { sessionScenario } from "../../../../../.storybook/sessionScenario";
import { orderDraftClient } from "../../../../api/clients";
import i18n from "../../../../i18n/config";
import { Role } from "../../../../gen/warehouse/role_base/v1/role_pb";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../../lib/userEventStory";
import { draftPushOf } from "../../../shopee/draftPush";
import type { DraftPush } from "../../../shopee/draftPush";
import { EXTENSION_TEAM_KEY } from "../../../team";
import { extensionSession, inPanelFrame, sampleOrder, withAuth } from "../../storyKit";
import { SidePanel } from "../index";
import { AT, holding, system } from "./systemMarks";
import type { SystemDraft, SystemOrder } from "./systemMarks";

// THE SEND AREA FOLLOWS THE MARK (the-panel-marks-what-is-already-in-our-system, *The send area follows the mark*) —
// the Send To card reads the order card's own mark of the order for the panel's team: none → Send as Draft; a draft →
// the same push, labelled Update Draft; an order → no push, "Already an order" with its status and Open Order; only
// cancelled orders (a-cancelled-order-can-be-sent-again-as-a-draft) → Send as Draft again, under a note naming the
// cancelled order. While
// the mark reads the button waits; a failed read leaves Send as Draft. "Our system" is the Marks stories' fake
// (./systemMarks.ts); the push is a story-side fake on the app's own client answering as order_draft_push.go does —
// create-or-update on (team, source, order number). MADE-UP orders, drafts and numbers only. 400px, English and
// Indonesian.

const meta = {
  title: "Extension/Side Panel/Send Follows the Mark",
  component: SidePanel,
  decorators: [inPanelFrame, withAuth],
  args: { page: { kind: "order", read: sampleOrder } },
  beforeEach: () => {
    extensionSession(true);
  },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

const ORDER_SN = sampleOrder.orderSn;

/** What Send as Draft sends for the sample order with Send To's obvious answers (Toko Melati, Melati Official, Gudang
 *  Pusat, J&T's channel, the Shopee tab's marketplace) — what the none case AND the draft case must both send: the same
 *  request. */
const SAME_PUSH: DraftPush = draftPushOf(sampleOrder, {
  teamId: 12n,
  shopId: 21n,
  warehouseId: 11n,
  shipmentChannelId: 92n,
  marketplace: Marketplace.SHOPEE,
});

/** The pushes the panel made, each its request. */
const pushes = () => callsOf(orderDraftClient.orderDraftPush).map((call) => call[0] as DraftPush);

/** A `beforeEach`: our system holds these (the mark reads answer from them) and OrderDraftPush answers as the handler
 *  does — an existing draft of the team on the same source + number is UPDATED (`created: false`, its id), else a new
 *  one (draft 901) is made, and our system holds it from then on. */
function holdingAndPushing(orders: SystemOrder[], drafts: SystemDraft[]) {
  const hold = holding(orders, drafts);

  return () => {
    const restoreReads = hold();
    const push = spyOn(orderDraftClient, "orderDraftPush").mockImplementation((async (req: DraftPush) => {
      const existing = system.drafts.find(
        (d) => d.ref === req.externalId && (d.teamId ?? 12n) === req.teamId && (d.source ?? req.source) === req.source,
      );
      if (existing) return { created: false, draft: { id: existing.id } };

      system.drafts = [...system.drafts, { ref: req.externalId ?? "", id: 901n, at: AT, shopId: req.shopId ?? 0n, teamId: req.teamId }];

      return { created: true, draft: { id: 901n } };
    }) as never);

    return () => {
      push.mockRestore();
      restoreReads();
    };
  };
}

const tr = (lng: "en" | "id") => (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });

/** Send To filled with its obvious answers — the shop and the warehouse — and the mark read answered. */
async function sendToFilled(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(system.draftAsks).toHaveLength(1), { timeout: 5000 });
  await waitFor(() => expect(within(canvas.getByTestId("swx-send-shop")).getByRole("combobox")).toHaveValue("Melati Official"), {
    timeout: 5000,
  });
  await waitFor(() => expect(within(canvas.getByTestId("swx-send-warehouse")).getByRole("combobox")).toHaveValue("Gudang Pusat"), {
    timeout: 5000,
  });
  await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });

  return canvas;
}

// ── None ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Not in our system: no mark on the card, and the button as it always was. */
async function noneReady(canvasElement: HTMLElement, lng: "en" | "id") {
  const t = tr(lng);
  const canvas = await sendToFilled(canvasElement);

  await expect(canvas.queryByTestId(`swx-mark-${ORDER_SN}`)).toBeNull();
  await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", "send");
  await expect(canvas.getByTestId("swx-send")).toHaveTextContent(t("swx:panel.send.button"));
  await expect(canvas.queryByTestId("swx-send-update-note")).toBeNull();
  await expect(canvas.queryByTestId("swx-send-is-order")).toBeNull();
  await expect(canvas.getByTestId("swx-send-may-miss")).toBeVisible();

  return canvas;
}

export const None: Story = {
  name: "None — Send as Draft",
  beforeEach: holdingAndPushing([], []),
  play: async ({ canvasElement }) => {
    await noneReady(canvasElement, "en");
  },
};

export const NoneId: Story = {
  name: "None — Kirim sebagai Draf (id)",
  beforeEach: holdingAndPushing([], []),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await noneReady(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send")).toHaveTextContent("Kirim sebagai Draf");
  },
};

export const NoneSends: Story = {
  name: "None, pressed — a new draft",
  beforeEach: holdingAndPushing([], []),
  play: async ({ canvasElement }) => {
    const canvas = await noneReady(canvasElement, "en");

    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toHaveTextContent(i18n.t("swx:panel.send.created", { lng: "en" })), {
      timeout: 5000,
    });
    await expect(pushes()).toHaveLength(1);
    await expect(pushes()[0]).toEqual(SAME_PUSH);

    // The marks read again after Kirim (#263): the card turns Draf.
    await waitFor(() => expect(canvas.getByTestId(`swx-mark-${ORDER_SN}`)).toHaveAttribute("data-state", "draft"), { timeout: 5000 });
  },
};

// ── A draft ──────────────────────────────────────────────────────────────────────────────────────────────────────

const DRAFT: SystemDraft = { ref: ORDER_SN, id: 5301n, at: AT, shopId: 21n };

/** Already a draft (the card says Draf): the SAME button, labelled Update Draft, and the line saying what it does. */
async function draftReady(canvasElement: HTMLElement, lng: "en" | "id") {
  const t = tr(lng);
  const canvas = await sendToFilled(canvasElement);

  await expect(canvas.getByTestId(`swx-mark-${ORDER_SN}`)).toHaveAttribute("data-state", "draft");
  await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", "update");
  await expect(canvas.getByTestId("swx-send")).toHaveTextContent(t("swx:panel.send.update"));
  await expect(canvas.getByTestId("swx-send")).not.toHaveTextContent(t("swx:panel.send.button"));
  await expect(canvas.getByTestId("swx-send-update-note")).toHaveTextContent(t("swx:panel.send.updateNote"));
  await expect(canvas.queryByTestId("swx-send-is-order")).toBeNull();
  await expect(canvas.getByTestId("swx-send-shop")).toBeVisible();
  await expect(canvas.getByTestId("swx-send-warehouse")).toBeVisible();

  return canvas;
}

/** Pressed: the SAME request as the none case — the handler updates the draft — and the panel says updated. */
async function draftUpdated(canvasElement: HTMLElement, lng: "en" | "id") {
  const t = tr(lng);
  const canvas = await draftReady(canvasElement, lng);

  await userEvent.click(canvas.getByTestId("swx-send"));
  await waitFor(() => expect(canvas.getByTestId("swx-send-updated")).toHaveTextContent(t("swx:panel.send.updated")), {
    timeout: 5000,
  });
  await expect(canvas.queryByTestId("swx-send-created")).toBeNull();
  await expect(pushes()).toHaveLength(1);
  await expect(pushes()[0]).toEqual(SAME_PUSH);

  // Open the Draft opens THAT draft; Send Again stays, as after any push.
  await expect(canvas.getByTestId("swx-send-open-draft")).toHaveAttribute("href", "http://localhost:5174/orders/new?draft=5301");
  await expect(canvas.getByTestId("swx-send-again")).toBeVisible();

  return canvas;
}

export const Draft: Story = {
  name: "A draft — Update Draft",
  beforeEach: holdingAndPushing([], [DRAFT]),
  play: async ({ canvasElement }) => {
    await draftReady(canvasElement, "en");
  },
};

export const DraftId: Story = {
  name: "A draft — Perbarui Draf (id)",
  beforeEach: holdingAndPushing([], [DRAFT]),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await draftReady(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send")).toHaveTextContent("Perbarui Draf");
  },
};

export const DraftUpdates: Story = {
  name: "A draft, pressed — the same push, updated",
  beforeEach: holdingAndPushing([], [DRAFT]),
  play: async ({ canvasElement }) => {
    await draftUpdated(canvasElement, "en");
  },
};

export const DraftUpdatesId: Story = {
  name: "A draft, pressed — Draf diperbarui (id)",
  beforeEach: holdingAndPushing([], [DRAFT]),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await draftUpdated(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send-updated")).toHaveTextContent("Draf diperbarui");
  },
};

// ── An order ─────────────────────────────────────────────────────────────────────────────────────────────────────

const ORDER: SystemOrder = { ref: ORDER_SN, id: 4301n, status: OrderStatus.PACKED, at: AT };

/** The order's info line in place of the push — and nothing to send. */
async function orderShown(canvasElement: HTMLElement, lng: "en" | "id") {
  const t = tr(lng);
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-send-is-order")).toHaveTextContent(t("swx:panel.send.isOrder"));
  await expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "packed");
  await expect(canvas.getByTestId("swx-send-order-status")).toHaveTextContent(t("orders.stage.packed"));
  await expect(canvas.queryByTestId("swx-send-order-count")).toBeNull();

  // No send button and no shop / warehouse pickers — the team stays.
  await expect(canvas.queryByTestId("swx-send")).toBeNull();
  await expect(canvas.queryByTestId("swx-send-shop")).toBeNull();
  await expect(canvas.queryByTestId("swx-send-warehouse")).toBeNull();
  await expect(canvas.queryByTestId("swx-send-may-miss")).toBeNull();
  await expect(canvas.getByTestId("swx-send-team-trigger")).toHaveTextContent("Toko Melati");

  // Open Order: the web app's order page, in a new tab.
  const open = canvas.getByTestId("swx-send-open-order");
  await expect(open.tagName).toBe("A");
  await expect(open).toHaveTextContent(t("swx:panel.send.openOrder"));
  await expect(open).toHaveAttribute("href", "http://localhost:5174/orders/4301");
  await expect(open).toHaveAttribute("target", "_blank");

  // The card's mark is the same answer, from the same ONE read each.
  await expect(canvas.getByTestId(`swx-mark-${ORDER_SN}`)).toHaveAttribute("data-status", "packed");
  await expect(system.orderAsks).toEqual([{ teamId: 12n, refs: [ORDER_SN] }]);
  await expect(system.draftAsks).toEqual([{ teamId: 12n, shopId: 0n, refs: [ORDER_SN] }]);

  return canvas;
}

export const OrderNoSend: Story = {
  name: "An order — no Send; another team → the button returns",
  beforeEach: holdingAndPushing([ORDER], []),
  play: async ({ canvasElement }) => {
    const canvas = await orderShown(canvasElement, "en");

    // The mark is per team: Toko Kenanga holds no order on this number, so its Send as Draft is back.
    await userEvent.click(canvas.getByTestId("swx-send-team-trigger"));
    const option = await screen.findByTestId("swx-send-team-option-13");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(canvas.getByTestId("swx-send-team-trigger")).toHaveTextContent("Toko Kenanga"), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", "send");
    await expect(canvas.getByTestId("swx-send")).toHaveTextContent(i18n.t("swx:panel.send.button", { lng: "en" }));
    await expect(canvas.queryByTestId("swx-send-is-order")).toBeNull();
    await expect(canvas.getByTestId("swx-send-shop")).toBeVisible();
    await expect(canvas.getByTestId("swx-send-warehouse")).toBeVisible();
    await expect(system.orderAsks.at(-1)).toEqual({ teamId: 13n, refs: [ORDER_SN] });
    await expect(pushes()).toHaveLength(0);
  },
};

export const OrderNoSendId: Story = {
  name: "An order — Sudah jadi pesanan (id)",
  beforeEach: holdingAndPushing([ORDER], []),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await orderShown(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send-is-order")).toHaveTextContent("Sudah jadi pesanan");
    await expect(canvas.getByTestId("swx-send-order-status")).toHaveTextContent("Selesai dikemas");
    await expect(canvas.getByTestId("swx-send-open-order")).toHaveTextContent("Buka Pesanan");
  },
};

/** Two orders carry the number: the newest's status, and how many. */
async function twoOrders(canvasElement: HTMLElement, lng: "en" | "id") {
  const t = tr(lng);
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-send-is-order")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-send-is-order")).toHaveAttribute("data-status", "shipped");
  await expect(canvas.getByTestId("swx-send-order-status")).toHaveTextContent(t("orders.stage.shipped"));
  await expect(canvas.getByTestId("swx-send-order-count")).toHaveTextContent(t("swx:panel.send.orders", { n: 2 }));
  await expect(canvas.getByTestId("swx-send-order-count")).toHaveAttribute("title", t("swx:panel.mark.several", { n: 2 }));
  await expect(canvas.getByTestId("swx-send-open-order")).toHaveAttribute("href", "http://localhost:5174/orders/4303");
  await expect(canvas.queryByTestId("swx-send")).toBeNull();

  return canvas;
}

/** Two LIVE orders carry the number (a cancelled one would not be counted — a-cancelled-order-can-be-sent-again-as-a-draft). */
const TWO_ORDERS: SystemOrder[] = [
  { ref: ORDER_SN, id: 4302n, status: OrderStatus.PACKED, at: AT },
  { ref: ORDER_SN, id: 4303n, status: OrderStatus.SHIPPED, at: AT + 3600n },
];

export const TwoOrders: Story = {
  name: "Two orders — the newest status and the count",
  beforeEach: holdingAndPushing(TWO_ORDERS, []),
  play: async ({ canvasElement }) => {
    const canvas = await twoOrders(canvasElement, "en");

    await expect(canvas.getByTestId("swx-send-order-count")).toHaveTextContent("2 orders");
  },
};

export const TwoOrdersId: Story = {
  name: "Two orders — the count (id)",
  beforeEach: holdingAndPushing(TWO_ORDERS, []),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await twoOrders(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send-order-count")).toHaveTextContent("2 pesanan");
  },
};

export const RootOpensTheOrderInItsTeam: Story = {
  name: "From the root team — Open Order carries the team",
  beforeEach: () => {
    // Root, in no selling team, sending into Toko Melati (12) from the root team: the link opens the order THERE, as
    // the mark's and Open the Draft's do.
    sessionScenario.role = Role.ROOT;
    sessionScenario.memberOf = [];
    window.localStorage.setItem(EXTENSION_TEAM_KEY, "12");

    return holdingAndPushing([ORDER], [])();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-send-open-order")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-send-open-order")).toHaveAttribute("href", "http://localhost:5174/orders/4301?team=12");
    await expect(canvas.getByTestId(`swx-mark-${ORDER_SN}`)).toHaveAttribute("href", "http://localhost:5174/orders/4301?team=12");
    await expect(canvas.queryByTestId("swx-send")).toBeNull();
  },
};

// ── Only cancelled orders ────────────────────────────────────────────────────────────────────────────────────────
// a-cancelled-order-can-be-sent-again-as-a-draft (owner 2026-12-12): customer service may cancel an order and make a new
// one for the same number, so when EVERY order of the team on it is cancelled the panel sends it again as a draft. A
// live order still wins (Already an order), and so does a draft (Update Draft) — ../marks.ts.

const CANCELLED: SystemOrder = { ref: ORDER_SN, id: 4311n, status: OrderStatus.CANCEL, at: AT + 3600n };

/** Only a cancelled order: Send as Draft as with no mark, under the note — the Batal badge and Open Order for the
 *  cancelled one, right below the team and above everything the push takes. */
async function cancelledReady(canvasElement: HTMLElement, lng: "en" | "id") {
  const t = tr(lng);
  const canvas = await sendToFilled(canvasElement);

  const note = canvas.getByTestId("swx-send-was-cancelled");
  await expect(note).toBeVisible();
  await expect(note).toHaveTextContent(t("swx:panel.send.wasCancelled"));
  await expect(note).toHaveAttribute("data-order-id", "4311");
  await expect(canvas.getByTestId("swx-send-was-cancelled-status")).toHaveTextContent(t("orders.stage.cancel"));
  await expect(canvas.queryByTestId("swx-send-was-cancelled-count")).toBeNull();

  // Open Order: the CANCELLED order's page, in a new tab.
  const open = canvas.getByTestId("swx-send-was-cancelled-open");
  await expect(open.tagName).toBe("A");
  await expect(open).toHaveTextContent(t("swx:panel.send.openOrder"));
  await expect(open).toHaveAttribute("href", "http://localhost:5174/orders/4311");
  await expect(open).toHaveAttribute("target", "_blank");

  // Below the team, above the shop — the note heads what is sent.
  const following = (a: HTMLElement, b: HTMLElement) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  await expect(following(canvas.getByTestId("swx-send-team-field"), note)).toBe(true);
  await expect(following(note, canvas.getByTestId("swx-send-shop"))).toBe(true);

  // Send as Draft, everything as with no mark: the button, the shop, the warehouse, File resi, the buyer.
  await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", "send");
  await expect(canvas.getByTestId("swx-send")).toHaveTextContent(t("swx:panel.send.button"));
  await expect(canvas.queryByTestId("swx-send-update-note")).toBeNull();
  await expect(canvas.queryByTestId("swx-send-is-order")).toBeNull();
  await expect(canvas.queryByTestId("swx-send-open-order")).toBeNull();
  await expect(canvas.getByTestId("swx-send-receipt")).toHaveAttribute("data-file", "none");
  await expect(canvas.getByTestId("swx-send-buyer")).toHaveAttribute("data-mode", "kept");
  await expect(canvas.getByTestId("swx-send-may-miss")).toBeVisible();

  // No Unggah / Ganti Resi and no Sinkronkan status on a cancelled order — as before.
  await expect(canvas.queryByTestId("swx-card-receipt")).toBeNull();
  await expect(canvas.queryByTestId("swx-card-ship")).toBeNull();

  // The card's mark says the same: Batal, the cancelled order — from the same ONE read each.
  await expect(canvas.getByTestId(`swx-mark-${ORDER_SN}`)).toHaveAttribute("data-state", "order");
  await expect(canvas.getByTestId(`swx-mark-${ORDER_SN}`)).toHaveAttribute("data-status", "cancel");
  await expect(canvas.getByTestId(`swx-mark-${ORDER_SN}`)).toHaveAttribute("href", "http://localhost:5174/orders/4311");
  await expect(system.orderAsks).toEqual([{ teamId: 12n, refs: [ORDER_SN] }]);

  return canvas;
}

export const Cancelled: Story = {
  name: "Only cancelled — Send as Draft again",
  beforeEach: holdingAndPushing([CANCELLED], []),
  play: async ({ canvasElement }) => {
    await cancelledReady(canvasElement, "en");
  },
};

export const CancelledId: Story = {
  name: "Only cancelled — Kirim sebagai Draf lagi (id)",
  beforeEach: holdingAndPushing([CANCELLED], []),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await cancelledReady(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send-was-cancelled")).toHaveTextContent(
      "Pesanan ini sudah dibatalkan — kirim lagi untuk membuat draf baru",
    );
    await expect(canvas.getByTestId("swx-send")).toHaveTextContent("Kirim sebagai Draf");
    await expect(canvas.getByTestId("swx-send-was-cancelled-open")).toHaveTextContent("Buka Pesanan");
  },
};

export const CancelledSends: Story = {
  name: "Only cancelled, pressed — a new draft; the card turns Draf",
  beforeEach: holdingAndPushing([CANCELLED], []),
  play: async ({ canvasElement }) => {
    const canvas = await cancelledReady(canvasElement, "en");

    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toHaveTextContent(i18n.t("swx:panel.send.created", { lng: "en" })), {
      timeout: 5000,
    });
    // The SAME request as with no mark — the push never reads orders.
    await expect(pushes()).toHaveLength(1);
    await expect(pushes()[0]).toEqual(SAME_PUSH);

    // The marks read again: the new draft wins over the cancelled order — the card turns Draf and the note goes.
    await waitFor(() => expect(canvas.getByTestId(`swx-mark-${ORDER_SN}`)).toHaveAttribute("data-state", "draft"), { timeout: 5000 });
    await expect(canvas.queryByTestId("swx-send-was-cancelled")).toBeNull();
  },
};

export const TwoCancelled: Story = {
  name: "Two cancelled — the newest, the count, and Send as Draft",
  beforeEach: holdingAndPushing([{ ref: ORDER_SN, id: 4312n, status: OrderStatus.CANCEL, at: AT }, CANCELLED], []),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await sendToFilled(canvasElement);

    await expect(canvas.getByTestId("swx-send-was-cancelled")).toHaveAttribute("data-order-id", "4311");
    await expect(canvas.getByTestId("swx-send-was-cancelled-count")).toHaveTextContent("2 pesanan");
    await expect(canvas.getByTestId("swx-send-was-cancelled-count")).toHaveAttribute(
      "title",
      i18n.t("swx:panel.mark.several", { lng: "id", n: 2 }),
    );
    await expect(canvas.getByTestId("swx-send-was-cancelled-open")).toHaveAttribute("href", "http://localhost:5174/orders/4311");
    await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", "send");
  },
};

export const CancelledAndLive: Story = {
  name: "Cancelled + a live order — Already an order, the live one",
  // The cancelled order is the NEWER one: the live order still wins, counted alone.
  beforeEach: holdingAndPushing([ORDER, CANCELLED], []),
  play: async ({ canvasElement }) => {
    const canvas = await orderShown(canvasElement, "en");

    await expect(canvas.queryByTestId("swx-send-was-cancelled")).toBeNull();
    await expect(pushes()).toHaveLength(0);
  },
};

export const CancelledAndDraft: Story = {
  name: "Cancelled + a draft — Update Draft",
  // The draft sent after the cancel: it wins over the cancelled order, so Kirim updates it.
  beforeEach: holdingAndPushing([CANCELLED], [DRAFT]),
  play: async ({ canvasElement }) => {
    const canvas = await draftUpdated(canvasElement, "en");

    await expect(canvas.queryByTestId("swx-send-was-cancelled")).toBeNull();
  },
};

// ── While the mark reads, and when it fails ──────────────────────────────────────────────────────────────────────

export const MarkReading: Story = {
  name: "While the mark reads — the button waits",
  beforeEach: () => {
    const restore = holdingAndPushing([], [DRAFT])();
    system.gate = new Promise<void>((resolve) => {
      system.release = resolve;
    });

    return () => {
      system.release();
      restore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The read is out and held; Send To is filled — yet the button cannot be pressed: no push before the answer.
    await waitFor(() => expect(system.draftAsks).toHaveLength(1), { timeout: 5000 });
    await waitFor(() => expect(within(canvas.getByTestId("swx-send-shop")).getByRole("combobox")).toHaveValue("Melati Official"), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("swx-send")).toBeDisabled();
    await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-loading");
    await expect(canvas.queryByTestId("swx-send-is-order")).toBeNull();
    await expect(canvas.queryByTestId("swx-send-update-note")).toBeNull();
    await expect(pushes()).toHaveLength(0);
    // (Held to the end, so the picture shows it; the answer — a draft — turns it into Update Draft: *A draft*.)
  },
};

/** Our system DOES hold an order on the number, but neither read answers: the panel cannot know, and CS is not
 *  blocked by a read — the button stays Send as Draft. */
function failingReads() {
  const restore = holdingAndPushing([ORDER], [])();
  system.failing = true;

  return restore;
}

export const MarkFailed: Story = {
  name: "The mark read failed — Kirim sebagai Draf (id)",
  beforeEach: failingReads,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await sendToFilled(canvasElement);

    await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", "send");
    await expect(canvas.getByTestId("swx-send")).toHaveTextContent("Kirim sebagai Draf");
    await expect(canvas.getByTestId("swx-send")).not.toHaveAttribute("data-loading");
    await expect(canvas.queryByTestId("swx-send-is-order")).toBeNull();
    await expect(canvas.queryByTestId(`swx-mark-${ORDER_SN}`)).toBeNull();
  },
};

export const MarkFailedSends: Story = {
  name: "The mark read failed, pressed — the draft is sent",
  beforeEach: failingReads,
  play: async ({ canvasElement }) => {
    const canvas = await sendToFilled(canvasElement);

    await expect(canvas.getByTestId("swx-send")).toHaveTextContent(i18n.t("swx:panel.send.button", { lng: "en" }));
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toBeVisible(), { timeout: 5000 });
    await expect(pushes()[0]).toEqual(SAME_PUSH);
  },
};
