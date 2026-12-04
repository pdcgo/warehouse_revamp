import { create } from "@bufbuild/protobuf";
import { createRouterTransport } from "@connectrpc/connect";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { sessionScenario } from "../../../../../.storybook/sessionScenario";
import { orderClient, orderDraftClient } from "../../../../api/clients";
import i18n from "../../../../i18n/config";
import { Role } from "../../../../gen/warehouse/role_base/v1/role_pb";
import { OrderDraftByExternalRefsResponseSchema } from "../../../../gen/warehouse/selling/v1/order_draft_pb";
import type { OrderDraftByExternalRefsRequest } from "../../../../gen/warehouse/selling/v1/order_draft_pb";
import { OrderByExternalRefsResponseSchema, OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import type { OrderByExternalRefsRequest } from "../../../../gen/warehouse/selling/v1/order_pb";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import type { PanelPage, ShopeeOrderSummaryRead } from "../../../shopee/types";
import { extensionSession, inPanelFrame, sampleOrder, withAuth } from "../../storyKit";
import { SidePanel } from "../index";

// THE MARKS — where each Shopee order the panel shows stands in OUR system
// (the-panel-marks-what-is-already-in-our-system): on the order list's rows and on the order card, the team's order's
// status (the web app's OrderStatusBadge, "2" beside it when two orders carry the number), else "Draf", else nothing.
// The two reads — OrderService.OrderByExternalRefs and OrderDraftService.OrderDraftByExternalRefs asked with NO shop —
// are answered here by a story-side fake on the app's own clients, as the handlers answer them: the team's orders on
// the numbers in every status, the team's drafts on them in EVERY shop (never a `manual` one). MADE-UP orders, drafts,
// numbers and buyers only. 400px, English and Indonesian.

const LIST = "https://seller.shopee.co.id/portal/sale/order?type=toship";
const AT = 1_764_800_000n; // a made-up moment; each order and draft is dated from it

interface SystemOrder {
  ref: string;
  id: bigint;
  status: OrderStatus;
  at: bigint;
  teamId?: bigint;
}

interface SystemDraft {
  ref: string;
  id: bigint;
  at: bigint;
  shopId: bigint;
  teamId?: bigint;
  source?: string;
}

/** What "our system" holds for a story, the reads it was asked, and a gate holding their answers. */
const system = {
  orders: [] as SystemOrder[],
  drafts: [] as SystemDraft[],
  orderAsks: [] as { teamId: bigint; refs: string[] }[],
  draftAsks: [] as { teamId: bigint; shopId: bigint | undefined; refs: string[] }[],
  gate: undefined as Promise<void> | undefined,
  /** Lets the held answers through. */
  release: () => {},
};

type MapItems = Record<string, { items: { d: { case: string; value: { mapData: Record<string, object> } } }[] }>;

/** OrderByExternalRefs as order_by_external_refs.go answers: the team's orders on the refs, any status, any shop. */
async function answerOrders(req: OrderByExternalRefsRequest) {
  const refs = req.filter?.refs ?? [];
  system.orderAsks.push({ teamId: req.teamId, refs: [...refs] });
  await system.gate;

  const items: MapItems = {};
  for (const o of system.orders) {
    if ((o.teamId ?? 12n) !== req.teamId || !refs.includes(o.ref)) continue;
    const list = (items[o.ref] ??= { items: [{ d: { case: "orderRef", value: { mapData: {} } } }] });
    list.items[0]!.d.value.mapData[o.id.toString()] = { orderId: o.id, shopId: 21n, status: o.status, createdAtUnix: o.at };
  }

  return create(OrderByExternalRefsResponseSchema, { items } as never);
}

/** OrderDraftByExternalRefs as order_draft_by_external_refs.go answers: the team's drafts on the refs, in the asked shop
 *  — in EVERY shop when none is asked — never a `manual` one. */
async function answerDrafts(req: OrderDraftByExternalRefsRequest) {
  const refs = req.filter?.refs ?? [];
  const shopId = req.filter?.shopId;
  system.draftAsks.push({ teamId: req.teamId, shopId, refs: [...refs] });
  await system.gate;

  const items: MapItems = {};
  for (const d of system.drafts) {
    if ((d.teamId ?? 12n) !== req.teamId || !refs.includes(d.ref) || d.source === "manual") continue;
    if (shopId !== undefined && shopId > 0n && d.shopId !== shopId) continue;
    const list = (items[d.ref] ??= { items: [{ d: { case: "draftRef", value: { mapData: {} } } }] });
    list.items[0]!.d.value.mapData[d.id.toString()] = { draftId: d.id, shopId: d.shopId, authorUserId: 7n, createdAtUnix: d.at };
  }

  return create(OrderDraftByExternalRefsResponseSchema, { items } as never);
}

/** A `beforeEach`: our system holds these, the reads answer through the fake, nothing held. */
function holding(orders: SystemOrder[], drafts: SystemDraft[]) {
  return () => {
    system.orders = [...orders];
    system.drafts = [...drafts];
    system.orderAsks = [];
    system.draftAsks = [];
    system.gate = undefined;
    system.release = () => {};

    const o = spyOn(orderClient, "orderByExternalRefs").mockImplementation(((req: OrderByExternalRefsRequest) =>
      answerOrders(req)) as never);
    const d = spyOn(orderDraftClient, "orderDraftByExternalRefs").mockImplementation(((req: OrderDraftByExternalRefsRequest) =>
      answerDrafts(req)) as never);

    return () => {
      o.mockRestore();
      d.mockRestore();
    };
  };
}

// The list's rows never open an order here; if one did, its OrderInfo would go to a service worker that serves nothing.
const withServiceWorker: Decorator = (Story) => (
  <ServiceWorkerTransportProvider transport={createRouterTransport(() => {})}>
    <Story />
  </ServiceWorkerTransportProvider>
);

const meta = {
  title: "Extension/Side Panel/Marks",
  component: SidePanel,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { page: { kind: "order", read: sampleOrder } },
  beforeEach: () => {
    extensionSession(true);
  },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The list ─────────────────────────────────────────────────────────────────────────────────────────────────────

const sn = (n: number) => `251204SWXM00${n}`;
const BUYERS = ["pembeli.satu", "pembeli.dua", "pembeli.tiga", "pembeli.empat", "pembeli.lima"];

const row = (n: number): ShopeeOrderSummaryRead => ({
  orderId: `90000010${n}`,
  orderSn: sn(n),
  buyerUsername: BUYERS[n - 1],
  status: "Perlu Dikirim",
  total: 45_000 + n * 10_000,
  courier: "J&T Express",
  lines: [{ name: "Kaos Polos Katun Combed 30s", quantity: n }],
});

const listPage: PanelPage = {
  kind: "order-list",
  url: LIST,
  tab: "toship",
  refreshing: false,
  list: { kind: "listed", list: { tab: "toship", total: 5, orders: [1, 2, 3, 4, 5].map(row) } },
};

/** Row 1: two orders — the newest Dikirim, an older one cancelled. Row 2: one order, pending. Row 3: a draft (in a shop
 *  the panel never names — the read asks every shop). Row 4: nothing. Row 5: an order AND a draft — the order wins. */
const listHolds = holding(
  [
    { ref: sn(1), id: 4101n, status: OrderStatus.CANCEL, at: AT },
    { ref: sn(1), id: 4102n, status: OrderStatus.SHIPPED, at: AT + 3600n },
    { ref: sn(2), id: 4103n, status: OrderStatus.PENDING, at: AT },
    { ref: sn(5), id: 4105n, status: OrderStatus.COMPLETED, at: AT },
    { ref: sn(4), id: 4999n, status: OrderStatus.PENDING, at: AT, teamId: 13n }, // another team's — never ours
  ],
  [
    { ref: sn(3), id: 5101n, at: AT, shopId: 22n },
    { ref: sn(5), id: 5105n, at: AT + 7200n, shopId: 21n },
    { ref: sn(4), id: 5104n, at: AT, shopId: 21n, source: "manual" }, // a form-saved draft — no marketplace ref
  ],
);

const mark = (canvas: ReturnType<typeof within>, n: number) => canvas.getByTestId(`swx-mark-${sn(n)}`);

/** The five rows drawn with their marks — and the two reads, asked once each, for the team, the numbers sorted, no shop. */
async function listMarked(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = within(canvasElement);
  const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });

  await waitFor(() => expect(mark(canvas, 1)).toBeVisible(), { timeout: 5000 });

  // Row 1: the NEWEST order's status, and "2" — two orders carry the number.
  await expect(mark(canvas, 1)).toHaveAttribute("data-state", "order");
  await expect(mark(canvas, 1)).toHaveAttribute("data-status", "shipped");
  await expect(mark(canvas, 1)).toHaveTextContent(tr("orders.stage.shipped"));
  await expect(canvas.getByTestId(`swx-mark-count-${sn(1)}`)).toHaveTextContent("2");
  await expect(canvas.getByTestId(`swx-mark-count-${sn(1)}`)).toHaveAttribute("title", tr("swx:panel.mark.several", { n: 2 }));

  // Row 2: one order — its status, no count.
  await expect(mark(canvas, 2)).toHaveAttribute("data-status", "pending");
  await expect(mark(canvas, 2)).toHaveTextContent(tr("orders.stage.pending"));
  await expect(canvas.queryByTestId(`swx-mark-count-${sn(2)}`)).toBeNull();

  // Row 3: a draft (in another shop) — Draf.
  await expect(mark(canvas, 3)).toHaveAttribute("data-state", "draft");
  await expect(mark(canvas, 3)).not.toHaveAttribute("data-status");
  await expect(mark(canvas, 3)).toHaveTextContent(tr("swx:panel.mark.draft"));

  // Row 4: nothing of the team's — no mark (another team's order and a manual draft are not answered).
  await expect(canvas.queryByTestId(`swx-mark-${sn(4)}`)).toBeNull();

  // Row 5: an order and a draft — the order wins.
  await expect(mark(canvas, 5)).toHaveAttribute("data-state", "order");
  await expect(mark(canvas, 5)).toHaveAttribute("data-status", "completed");

  // ONE read each, for the panel's team (Toko Melati, 12), the rows' numbers SORTED, the draft read with NO shop.
  const numbers = [1, 2, 3, 4, 5].map(sn);
  await expect(system.orderAsks).toEqual([{ teamId: 12n, refs: numbers }]);
  await expect(system.draftAsks).toEqual([{ teamId: 12n, shopId: 0n, refs: numbers }]);

  return canvas;
}

const withList = { args: { page: listPage }, beforeEach: listHolds } as const;

export const ListMarks: Story = {
  name: "The list — two orders, an order, a draft, none, an order over a draft",
  ...withList,
  play: async ({ canvasElement }) => {
    await listMarked(canvasElement, "en");
  },
};

export const ListMarksId: Story = {
  name: "The list (id)",
  ...withList,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await listMarked(canvasElement, "id");

    await expect(mark(canvas, 1)).toHaveTextContent("Dikirim");
    await expect(mark(canvas, 3)).toHaveTextContent("Draf");
  },
};

export const MarkOpensTheWebApp: Story = {
  name: "A mark opens the web app in a new tab — not the order's card",
  ...withList,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(mark(canvas, 1)).toBeVisible(), { timeout: 5000 });

    // A link each, into the web app IN USE (the build's here), in a new tab: the order's page, the draft's order form.
    for (const [n, href] of [
      [1, "http://localhost:5174/orders/4102"],
      [3, "http://localhost:5174/orders/new?draft=5101"],
    ] as const) {
      await expect(mark(canvas, n).tagName).toBe("A");
      await expect(mark(canvas, n)).toHaveAttribute("href", href);
      await expect(mark(canvas, n)).toHaveAttribute("target", "_blank");
    }

    // The mark is ABOVE the row's stretched button: what a pointer at its middle hits is the mark…
    const box = mark(canvas, 1).getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    await expect(mark(canvas, 1).contains(hit)).toBe(true);

    // …while the rest of the card is the row's button: a pointer on the buyer opens the order, as before the marks.
    const buyer = canvas.getByTestId(`swx-order-list-buyer-${row(1).orderId}`).getBoundingClientRect();
    await expect(document.elementFromPoint(buyer.left + 4, buyer.top + buyer.height / 2)).toBe(
      canvas.getByTestId(`swx-order-list-row-${row(1).orderId}`),
    );

    // Clicking the mark leaves the list as it is (the story stops the new tab itself): no order card opens.
    const stop = (e: Event) => e.preventDefault();
    canvasElement.addEventListener("click", stop, { capture: true });
    try {
      await userEvent.click(mark(canvas, 1));
      await userEvent.click(mark(canvas, 3));
    } finally {
      canvasElement.removeEventListener("click", stop, { capture: true });
    }
    await expect(canvas.queryByTestId("swx-order-list-order")).toBeNull();
    await expect(canvas.getByTestId("swx-order-list-rows")).toBeVisible();
  },
};

export const ListWhileReading: Story = {
  name: "While the marks read — rows, no mark, no spinner",
  args: { page: listPage },
  beforeEach: () => {
    const restore = listHolds();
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

    await waitFor(() => expect(system.draftAsks).toHaveLength(1), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-order-list-rows")).toBeVisible();
    await expect(canvasElement.querySelector('[data-testid^="swx-mark-"]')).toBeNull();
    await expect(canvas.getByTestId("swx-order-list-rows").querySelector(".chakra-spinner")).toBeNull();

    system.release();
    await waitFor(() => expect(mark(canvas, 1)).toBeVisible(), { timeout: 5000 });
  },
};

// ── The card ─────────────────────────────────────────────────────────────────────────────────────────────────────

const ORDER_SN = sampleOrder.orderSn;
const cardMark = (canvas: ReturnType<typeof within>) => canvas.getByTestId(`swx-mark-${ORDER_SN}`);

async function cardMarked(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(cardMark(canvas)).toBeVisible(), { timeout: 5000 });
  await expect(within(canvas.getByTestId("swx-order-card")).getByTestId(`swx-mark-${ORDER_SN}`)).toBe(cardMark(canvas));
  await expect(system.draftAsks).toEqual([{ teamId: 12n, shopId: 0n, refs: [ORDER_SN] }]);

  return canvas;
}

const orderHolds = holding([{ ref: ORDER_SN, id: 4201n, status: OrderStatus.PACKED, at: AT }], []);

export const CardOrder: Story = {
  name: "The card — the order's status in our system",
  beforeEach: orderHolds,
  play: async ({ canvasElement }) => {
    const canvas = await cardMarked(canvasElement);

    await expect(cardMark(canvas)).toHaveAttribute("data-state", "order");
    await expect(cardMark(canvas)).toHaveAttribute("data-status", "packed");
    await expect(cardMark(canvas)).toHaveTextContent(i18n.t("orders.stage.packed", { lng: "en" }));
    await expect(cardMark(canvas)).toHaveAttribute("href", "http://localhost:5174/orders/4201");
    await expect(cardMark(canvas)).toHaveAttribute("aria-label", i18n.t("swx:panel.mark.openOrder", { lng: "en" }));
  },
};

export const CardOrderId: Story = {
  name: "The card — the order's status (id)",
  beforeEach: orderHolds,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await cardMarked(canvasElement);

    await expect(cardMark(canvas)).toHaveTextContent("Selesai dikemas");
    await expect(cardMark(canvas)).toHaveAttribute("aria-label", "Buka pesanan ini di aplikasi web");
  },
};

const draftHolds = holding([], [{ ref: ORDER_SN, id: 5201n, at: AT, shopId: 21n }]);

export const CardDraft: Story = {
  name: "The card — a draft already",
  beforeEach: draftHolds,
  play: async ({ canvasElement }) => {
    const canvas = await cardMarked(canvasElement);

    await expect(cardMark(canvas)).toHaveAttribute("data-state", "draft");
    await expect(cardMark(canvas)).toHaveTextContent("Draft");
    await expect(cardMark(canvas)).toHaveAttribute("href", "http://localhost:5174/orders/new?draft=5201");
    await expect(cardMark(canvas)).toHaveAttribute("target", "_blank");
  },
};

export const CardDraftId: Story = {
  name: "The card — a draft already (id)",
  beforeEach: draftHolds,
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await cardMarked(canvasElement);

    await expect(cardMark(canvas)).toHaveTextContent("Draf");
    await expect(cardMark(canvas)).toHaveAttribute("aria-label", "Buka draf ini di aplikasi web");
  },
};

export const KirimMarksItDraft: Story = {
  name: "Kirim — the card's mark turns Draft",
  beforeEach: holding([], []),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Not in our system yet: the read answered, and the card carries no mark.
    await waitFor(() => expect(system.draftAsks).toHaveLength(1), { timeout: 5000 });
    await waitFor(() => expect(within(canvas.getByTestId("swx-send-shop")).getByRole("combobox")).toHaveValue("Melati Official"), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId(`swx-mark-${ORDER_SN}`)).toBeNull();

    // Kirim: the stub makes draft 901 — our system now holds it — and the marks read again.
    system.drafts = [{ ref: ORDER_SN, id: 901n, at: AT, shopId: 21n }];
    await userEvent.click(canvas.getByTestId("swx-send"));

    await waitFor(() => expect(cardMark(canvas)).toHaveAttribute("data-state", "draft"), { timeout: 5000 });
    await expect(cardMark(canvas)).toHaveAttribute("href", "http://localhost:5174/orders/new?draft=901");
    await expect(system.draftAsks).toHaveLength(2);
  },
};

export const NoTeamToPushIn: Story = {
  name: "No selling team to send to — nothing asked, no mark",
  beforeEach: () => {
    // A warehouse's admin: no team the panel could send to, so none to mark for (the reads' roles are Kirim's).
    sessionScenario.role = Role.WAREHOUSE_ADMIN;
    sessionScenario.memberOf = [11n];

    return orderHolds();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-send-no-team")).toBeVisible(), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(system.orderAsks).toEqual([]);
    await expect(system.draftAsks).toEqual([]);
    await expect(canvas.queryByTestId(`swx-mark-${ORDER_SN}`)).toBeNull();
  },
};
