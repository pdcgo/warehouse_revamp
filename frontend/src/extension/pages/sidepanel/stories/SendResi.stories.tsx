import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import { orderDraftClient } from "../../../../api/clients";
import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import type { DraftPush } from "../../../shopee/draftPush";
import type { PanelPage, ShopeeOrderRead } from "../../../shopee/types";
import { extensionSession, inPanelFrame, notShippedOrder, shippedOrder, splitShippedOrder, withAuth } from "../../storyKit";
import { SidePanel } from "../index";
import { AT, holding, system } from "./systemMarks";
import type { SystemDraft } from "./systemMarks";

// KIRIM AND PERBARUI DRAF SEND THE RESI (its-parts-talk-through-connectrpc-service-worker, *The draft carries the resi
// after all*, docs/technical/frontend/san_warehouse_extension_decision.md): the push carries the parcel's resi OrderInfo
// read — the first package with a number, trimmed — as `receipt_code`; an order not shipped yet sends the field ABSENT,
// so the draft keeps what it holds. A draft made before Shopee gave a resi is Draf on the card, so the send area offers
// Perbarui Draf, and that push carries the resi Shopee gave since. "Our system" is the Marks stories' fake
// (./systemMarks.ts); the push is a story-side fake on the app's own client answering as order_draft_push.go does —
// create-or-update on (team, source, order number). MADE-UP orders, drafts and numbers only. 400px, English and
// Indonesian.

const orderPage = (read: ShopeeOrderRead): PanelPage => ({ kind: "order", read });

const meta = {
  title: "Extension/Side Panel/Send the Resi",
  component: SidePanel,
  decorators: [inPanelFrame, withAuth],
  args: { page: orderPage(shippedOrder) },
  beforeEach: () => {
    extensionSession(true);
  },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The pushes the panel made, each its request. */
const pushes = () => callsOf(orderDraftClient.orderDraftPush).map((call) => call[0] as DraftPush);

/** A push as text (bigints written out), to say what it does NOT carry. */
const asText = (push: DraftPush | undefined) => JSON.stringify(push, (_key, value: unknown) => (typeof value === "bigint" ? value.toString() : value));

/** A `beforeEach`: our system holds these drafts (the mark reads answer from them) and OrderDraftPush answers as the
 *  handler does — an existing draft of the team on the same source + number is UPDATED (`created: false`, its id), else
 *  a new one (draft 901) is made. */
function holdingAndPushing(drafts: SystemDraft[]) {
  const hold = holding([], drafts);

  return () => {
    const restoreReads = hold();
    const push = spyOn(orderDraftClient, "orderDraftPush").mockImplementation((async (req: DraftPush) => {
      const existing = system.drafts.find((d) => d.ref === req.externalId && (d.teamId ?? 12n) === req.teamId);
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

/** Send To filled with its obvious answers, the mark read answered, and the button in `mode` — then pressed, and the
 *  panel's answer (`created` or `updated`) shown. Returns the ONE push it made. */
async function pressed(canvasElement: HTMLElement, lng: "en" | "id", mode: "send" | "update") {
  const t = tr(lng);
  const canvas = within(canvasElement);

  await waitFor(() => expect(system.draftAsks).toHaveLength(1), { timeout: 5000 });
  await waitFor(() => expect(within(canvas.getByTestId("swx-send-shop")).getByRole("combobox")).toHaveValue("Melati Official"), {
    timeout: 5000,
  });
  await waitFor(() => expect(within(canvas.getByTestId("swx-send-warehouse")).getByRole("combobox")).toHaveValue("Gudang Pusat"), {
    timeout: 5000,
  });
  await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", mode);
  await expect(canvas.getByTestId("swx-send")).toHaveTextContent(t(mode === "send" ? "swx:panel.send.button" : "swx:panel.send.update"));

  await userEvent.click(canvas.getByTestId("swx-send"));
  const answer = mode === "send" ? "swx-send-created" : "swx-send-updated";
  await waitFor(() => expect(canvas.getByTestId(answer)).toHaveTextContent(t(mode === "send" ? "swx:panel.send.created" : "swx:panel.send.updated")), {
    timeout: 5000,
  });
  await expect(pushes()).toHaveLength(1);

  return { canvas, push: pushes()[0]! };
}

// ── Kirim ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Shipped, one package: the push carries its resi as Shopee shows it — the card's Resi row — and not its tracking line. */
async function sendsTheResi(canvasElement: HTMLElement, lng: "en" | "id") {
  const [parcel] = shippedOrder.tracking!;
  const { canvas, push } = await pressed(canvasElement, lng, "send");

  await expect(canvas.getByTestId("swx-tracking-0-number")).toHaveTextContent(parcel!.number);
  await expect(push.externalId).toBe(shippedOrder.orderSn);
  await expect(push.receiptCode).toBe("SWX00000000001T");
  await expect(asText(push)).not.toContain(parcel!.latest!);

  return canvas;
}

export const KirimSendsTheResi: Story = {
  name: "Shipped — Send as Draft carries the resi",
  beforeEach: holdingAndPushing([]),
  play: async ({ canvasElement }) => {
    await sendsTheResi(canvasElement, "en");
  },
};

export const KirimSendsTheResiId: Story = {
  name: "Shipped — Kirim sebagai Draf membawa resi (id)",
  beforeEach: holdingAndPushing([]),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await sendsTheResi(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send-created")).toHaveTextContent("Draf dibuat");
  },
};

export const KirimSendsTheFirstPackagesResi: Story = {
  name: "Two packages — the first package's resi",
  beforeEach: holdingAndPushing([]),
  args: { page: orderPage(splitShippedOrder) },
  play: async ({ canvasElement }) => {
    const { push } = await pressed(canvasElement, "en", "send");

    await expect(push.receiptCode).toBe("SWX00000000002T");
    await expect(asText(push)).not.toContain("SWXC0000000000003");
  },
};

/** Not shipped yet: no resi on the card, and the push leaves the field OUT (absent, not "") — the draft keeps its own. */
async function sendsNoResi(canvasElement: HTMLElement, lng: "en" | "id") {
  const { canvas, push } = await pressed(canvasElement, lng, "send");

  await expect(canvas.queryByTestId("swx-tracking-0")).toBeNull();
  await expect(push.externalId).toBe(notShippedOrder.orderSn);
  await expect(push.receiptCode).toBeUndefined();
  await expect("receiptCode" in push).toBe(false);
}

export const NotShippedSendsNoResi: Story = {
  name: "Not shipped yet — the push carries no resi",
  beforeEach: holdingAndPushing([]),
  args: { page: orderPage(notShippedOrder) },
  play: async ({ canvasElement }) => {
    await sendsNoResi(canvasElement, "en");
  },
};

export const NotShippedSendsNoResiId: Story = {
  name: "Belum dikirim — tanpa resi (id)",
  beforeEach: holdingAndPushing([]),
  globals: { locale: "id" },
  args: { page: orderPage(notShippedOrder) },
  play: async ({ canvasElement }) => {
    await sendsNoResi(canvasElement, "id");
  },
};

// ── Perbarui Draf ────────────────────────────────────────────────────────────────────────────────────────────────

/** Sent as a draft before Shopee gave a resi (that push carried none): the card says Draf. */
const DRAFT_BEFORE_THE_RESI: SystemDraft = { ref: shippedOrder.orderSn, id: 5311n, at: AT, shopId: 21n };

/** The resi came later: the card shows it under a Draf mark, and the send area offers Perbarui Draf (not pressed). */
async function laterResiOffered(canvasElement: HTMLElement, lng: "en" | "id") {
  const t = tr(lng);
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId(`swx-mark-${shippedOrder.orderSn}`)).toHaveAttribute("data-state", "draft"), {
    timeout: 5000,
  });
  await expect(canvas.getByTestId("swx-tracking-0-number")).toHaveTextContent("SWX00000000001T");
  await waitFor(() => expect(canvas.getByTestId("swx-send-update-note")).toHaveTextContent(t("swx:panel.send.updateNote")), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-send")).toHaveAttribute("data-mode", "update");
  await expect(canvas.getByTestId("swx-send")).toHaveTextContent(t("swx:panel.send.update"));

  return canvas;
}

export const LaterResiOffersUpdate: Story = {
  name: "A resi Shopee gave later — Update Draft offered",
  beforeEach: holdingAndPushing([DRAFT_BEFORE_THE_RESI]),
  play: async ({ canvasElement }) => {
    await laterResiOffered(canvasElement, "en");
    await expect(pushes()).toHaveLength(0);
  },
};

export const LaterResiOffersUpdateId: Story = {
  name: "Resi datang kemudian — Perbarui Draf ditawarkan (id)",
  beforeEach: holdingAndPushing([DRAFT_BEFORE_THE_RESI]),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await laterResiOffered(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send")).toHaveTextContent("Perbarui Draf");
    await expect(pushes()).toHaveLength(0);
  },
};

/** Pressed: its push carries the resi — the draft gets it — and the panel says updated. */
async function laterResiUpdates(canvasElement: HTMLElement, lng: "en" | "id") {
  const t = tr(lng);
  const canvas = await laterResiOffered(canvasElement, lng);
  const { push } = await pressed(canvasElement, lng, "update");

  await expect(push.externalId).toBe(shippedOrder.orderSn);
  await expect(push.receiptCode).toBe("SWX00000000001T");
  await expect(canvas.getByTestId("swx-send-updated")).toHaveTextContent(t("swx:panel.send.updated"));
  await expect(canvas.getByTestId("swx-send-open-draft")).toHaveAttribute("href", "http://localhost:5174/orders/new?draft=5311");

  return canvas;
}

export const LaterResiUpdatesTheDraft: Story = {
  name: "A resi Shopee gave later — Update Draft carries it",
  beforeEach: holdingAndPushing([DRAFT_BEFORE_THE_RESI]),
  play: async ({ canvasElement }) => {
    await laterResiUpdates(canvasElement, "en");
  },
};

export const LaterResiUpdatesTheDraftId: Story = {
  name: "Resi datang kemudian — Perbarui Draf membawanya (id)",
  beforeEach: holdingAndPushing([DRAFT_BEFORE_THE_RESI]),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await laterResiUpdates(canvasElement, "id");

    await expect(canvas.getByTestId("swx-send-updated")).toHaveTextContent("Draf diperbarui");
  },
};
