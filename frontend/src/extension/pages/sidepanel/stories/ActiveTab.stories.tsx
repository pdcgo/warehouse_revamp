import { Code, ConnectError, createRouterTransport } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import { orderDraftClient } from "../../../../api/clients";
import i18n from "../../../../i18n/config";
import type { OrderInfoRequest } from "../../../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { userEvent } from "../../../../lib/userEventStory";
import type { BackgroundTabs } from "../../../platform";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import { shopeeOrderRoutes } from "../../../services/shopeeOrder";
import type { DraftPush } from "../../../shopee/draftPush";
import { EMPTY_FEES_INCOME, FILLED_INCOME } from "../../../shopee/incomeFixtures";
import type { ShopeeOrderPageAnswer } from "../../../shopee/pageReader";
import {
  answeringShopUsername,
  extensionSession,
  inPanelFrame,
  sellerCentreOrder,
  sellerCentreOrderMasked,
  sellerCentrePackages,
  withAuth,
} from "../../storyKit";
import { SidePanelForTab } from "../index";

// THE ACTIVE TAB → THE PANEL'S PAGE, THROUGH THE SERVICE WORKER — the live entry's panel (`SidePanelForTab`): for a
// Seller Centre order page it asks `ShopeeOrderService.OrderInfo`, and draws the answer on the panel's states
// (its-parts-talk-through-connectrpc-service-worker). No Chrome here: the transport is `createRouterTransport` over the
// SAME routes the service worker serves (services/shopeeOrder.ts), reading through fake background tabs that record
// what was opened and closed. Made-up values only — this repo is public.

const ORDER_URL = "https://seller.shopee.co.id/portal/sale/order/123456789";
const PRODUCT_URL = "https://seller.shopee.co.id/portal/product/123456789";

/** What one story's background tabs do: where the tab lands, what the reader answers, or the worker failing. */
interface TabScenario {
  landsAt?: string;
  answer?: ShopeeOrderPageAnswer;
  unavailable?: boolean;
}

/** The story's service worker: its transport, the URLs OrderInfo was asked for, and the tabs it opened and closed. */
const scene = { transport: undefined as Transport | undefined, asked: [] as string[], tabs: [] as string[] };

function serviceWorker(scenario: TabScenario): void {
  scene.asked = [];
  scene.tabs = [];
  let opened = "";

  const tabs: BackgroundTabs = {
    open: async (url) => {
      if (scenario.unavailable) {
        throw new ConnectError("the service worker stopped", Code.Unavailable);
      }

      opened = url;
      scene.tabs.push(`open ${url}`);

      return 41;
    },
    find: async () => undefined,
    loaded: async () => scenario.landsAt ?? opened,
    run: async <A, T>(_tabId: number, _reader: (arg: A) => T | Promise<T>, _arg: A) =>
      (scenario.answer ?? { signedIn: true, found: true, order: {} }) as T,
    close: async (id) => {
      scene.tabs.push(`close ${id}`);
    },
  };

  scene.transport = createRouterTransport(shopeeOrderRoutes(tabs), {
    router: {
      interceptors: [
        (next) => async (req) => {
          scene.asked.push((req.message as OrderInfoRequest).url);

          return next(req);
        },
      ],
    },
  });
  // The header's ShopUsername answered for the story kit's made-up shop, apart from this story's tabs and log.
  scene.transport = answeringShopUsername(scene.transport);
}

/** The panel's entry hands the transport in through the seam — here, the story's. */
const withServiceWorker: Decorator = (Story) => (
  <ServiceWorkerTransportProvider transport={scene.transport!}>
    <Story />
  </ServiceWorkerTransportProvider>
);

const meta = {
  title: "Extension/Side Panel/Active Tab",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: ORDER_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker({});
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    return () => warn.mockRestore();
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;

const warnedOrderInfo = () =>
  (console.warn as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((call) => String(call[0]).includes("OrderInfo failed"));

// The worker opens the order in a tab, reads it and closes the tab; Seller Centre answered no order number here, so the
// panel keeps today's "not read yet" state, holding the id.
export const OrderPageAsksTheWorker: Story = {
  name: "An order page — the worker answers its id",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-panel-unread-order")).toHaveAttribute("data-order-id", "123456789"), {
      timeout: 5000,
    });
    // Today's "not read yet" state, as it looked: the box carrying the id draws nothing.
    await expect(canvas.getByTestId("swx-panel-unread")).toHaveTextContent(i18n.t("swx:panel.unread.title"));
    await expect(getComputedStyle(canvas.getByTestId("swx-panel-unread-order")).display).toBe("contents");
    await expect(scene.asked).toEqual([ORDER_URL]);
    await expect(scene.tabs).toEqual([`open ${ORDER_URL}`, "close 41"]);
    await expect(canvas.queryByTestId("swx-send")).toBeNull();
  },
};

export const NotAnOrderPage: Story = {
  name: "Not an order page — nothing asked",
  args: { url: PRODUCT_URL },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-panel-not-order")).toHaveTextContent(i18n.t("swx:panel.notOrder.title")), {
      timeout: 5000,
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(scene.asked).toEqual([]);
    await expect(scene.tabs).toEqual([]);
  },
};

export const WorkerUnavailable: Story = {
  name: "The worker fails — not read yet, logged",
  beforeEach: () => serviceWorker({ unavailable: true }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(warnedOrderInfo()).toHaveLength(1), { timeout: 5000 });
    await expect(ConnectError.from(warnedOrderInfo()[0][1]).code).toBe(Code.Unavailable);
    await expect(canvas.getByTestId("swx-panel-unread")).toHaveTextContent(i18n.t("swx:panel.unread.title"));
    await expect(canvas.getByTestId("swx-panel-unread-order")).not.toHaveAttribute("data-order-id");
    await expect(scene.asked).toEqual([ORDER_URL]);
  },
};

export const NotSignedInToSellerCentre: Story = {
  name: "Not signed in to Seller Centre — not read yet, the tab closed",
  beforeEach: () => serviceWorker({ landsAt: "https://seller.shopee.co.id/account/signin?next=%2Fportal" }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(warnedOrderInfo()).toHaveLength(1), { timeout: 5000 });
    const err = ConnectError.from(warnedOrderInfo()[0][1]);
    await expect(err.code).toBe(Code.FailedPrecondition);
    await expect(err.rawMessage).toContain("not signed in to Seller Centre");
    await expect(canvas.getByTestId("swx-panel-unread")).toBeVisible();
    await expect(scene.tabs).toEqual([`open ${ORDER_URL}`, "close 41"]);
  },
};

// THE ORDER, READ — Seller Centre's get_one_order (made up, in the real answer's shape) through the SAME routes the
// worker serves, mapped (shopee/getOneOrder.ts) and drawn on the order card.
const orderRead = (order = sellerCentreOrder): ShopeeOrderPageAnswer => ({ signedIn: true, found: true, order });

/** The pushes the panel made, each its request (the push spied on, passing through to the stub). */
const pushes = () => callsOf(orderDraftClient.orderDraftPush).map((call) => call[0] as DraftPush);

function spyPush() {
  const spy = spyOn(orderDraftClient, "orderDraftPush");

  return () => spy.mockRestore();
}

async function filledCard(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-order-number")).toHaveTextContent("251204SWXB0001");
  await expect(canvas.getByTestId("swx-order-username")).toHaveTextContent("pembeli.contoh");
  await expect(canvas.getByTestId("swx-order-customer")).toHaveTextContent("Budi Contoh");
  await expect(canvas.getByTestId("swx-order-phone")).toHaveTextContent("081200000000");
  // The one address string, split: the typed street parts, then the region's parts, the postcode last. Shopee writes
  // KABUPATEN, KECAMATAN, PROVINSI and no desa; the card draws kecamatan, kabupaten.
  const address = canvas.getByTestId("swx-order-address");
  await expect(address).toHaveTextContent("Jl. Contoh Raya No. 12, RT.03/RW.05, Dekat Masjid Contoh");
  await expect(address).toHaveTextContent("KEBAYORAN BARU, KOTA JAKARTA SELATAN");
  await expect(address).toHaveTextContent("DKI JAKARTA 12140");
  await expect(address).not.toHaveTextContent(/\bID\b/);
  await expect(canvas.queryByTestId("swx-missing-address-line")).toBeNull();
  await expect(canvas.getByTestId("swx-order-total")).toHaveTextContent("Rp 134.000");
  await expect(canvas.getByTestId("swx-order-courier")).toHaveTextContent("J&T Express");
  await expect(canvas.queryByTestId("swx-missing-ordered")).toBeNull();
  await expect(canvas.queryByTestId("swx-missing-ship-by")).toBeNull();
  await expect(canvas.getByTestId("product-list-external-name-0")).toHaveTextContent("Kaos Polos Katun Combed 30s — Hitam, L");
  await expect(canvas.getByTestId("product-list-external-name-1")).toHaveTextContent(/^Topi Kanvas$/);
  await expect(canvas.getByTestId("product-list-external-price-1")).toHaveTextContent("Rp 44.000");
  await waitFor(() => expect(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox")).toHaveValue("J&T"), {
    timeout: 5000,
  });
  await expect(canvas.queryByTestId("swx-panel-unread")).toBeNull();
  await expect(scene.tabs).toEqual([`open ${ORDER_URL}`, "close 41"]);
}

export const OrderRead: Story = {
  name: "The order read — the card filled",
  beforeEach: () => serviceWorker({ answer: orderRead() }),
  play: async ({ canvasElement }) => {
    await filledCard(canvasElement);
    // The reader brought no packages (not shipped, or get_package failed): no tracking under the courier.
    await expect(within(canvasElement).queryByTestId("swx-tracking-0")).toBeNull();
  },
};

// The order SHIPPED: the reader also brings get_package's packages (made up — the history not sorted), and the card
// shows the courier's resi (third_party_tn, not Shopee's consignment_no) and the newest line under the courier.
export const OrderReadShipped: Story = {
  name: "The order read, shipped — the resi under the courier",
  beforeEach: () => serviceWorker({ answer: { signedIn: true, found: true, order: sellerCentreOrder, packages: sellerCentrePackages } }),
  play: async ({ canvasElement }) => {
    await filledCard(canvasElement);
    const entry = within(canvasElement).getByTestId("swx-tracking-0");

    await expect(within(entry).getByTestId("swx-tracking-0-number")).toHaveTextContent("SWX00000000001T");
    await expect(entry).not.toHaveTextContent("SWXC0000000000001");
    await expect(within(entry).getByTestId("swx-tracking-0-latest")).toHaveTextContent("Paket sedang diantar ke alamat penerima");
    await expect(within(canvasElement).queryByTestId("swx-tracking-1")).toBeNull();
  },
};

export const OrderReadId: Story = {
  name: "The order read — the card filled (id)",
  globals: { locale: "id" },
  beforeEach: () => serviceWorker({ answer: orderRead() }),
  play: async ({ canvasElement }) => {
    await filledCard(canvasElement);
    await expect(within(canvasElement).getByTestId("swx-order-card")).toHaveTextContent(i18n.t("swx:panel.order.customer", { lng: "id" }));
  },
};

/** Shopee masked the recipient, the phone and the street (an unpaid order): each SAID not on the page — never an
 *  asterisk — the region and the postcode kept, no ship-by yet, the checkout courier standing in. */
async function maskedCard(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const missing = i18n.t("swx:panel.order.missing");

  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-order-number")).toHaveTextContent("251204SWXB0002");
  await expect(canvas.getByTestId("swx-missing-customer")).toHaveTextContent(missing);
  await expect(canvas.getByTestId("swx-missing-phone")).toHaveTextContent(missing);
  await expect(canvas.getByTestId("swx-missing-address-line")).toHaveTextContent(i18n.t("swx:panel.order.streetMissing"));
  await expect(canvas.getByTestId("swx-order-address")).toHaveTextContent("PD. CONTOH BARU, KOTA CONTOH SELATAN");
  await expect(canvas.getByTestId("swx-order-address")).toHaveTextContent("BANTEN 15229");
  await expect(canvas.getByTestId("swx-missing-ship-by")).toHaveTextContent(missing);
  await expect(canvas.getByTestId("swx-order-courier")).toHaveTextContent("J&T Express");
  await expect(canvas.getByTestId("swx-order-username")).toHaveTextContent("pembeli.contoh");
  await expect(canvas.getByTestId("swx-order-card").textContent).not.toContain("*");

  return canvas;
}

export const OrderReadMasked: Story = {
  name: "The order read, masked — not on the page, still sendable",
  beforeEach: () => {
    serviceWorker({ answer: orderRead(sellerCentreOrderMasked) });

    return spyPush();
  },
  play: async ({ canvasElement }) => {
    const canvas = await maskedCard(canvasElement);

    // A draft may miss things: Kirim stays on, and the draft carries NO asterisk — the masked fields go empty.
    await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toBeVisible(), { timeout: 5000 });

    const [push] = pushes();
    await expect(push?.externalId).toBe("251204SWXB0002");
    await expect(push?.customerName).toBe("");
    await expect(push?.customerPhone).toBe("");
    await expect(push?.address?.addressLine).toBe("");
    await expect(push?.address?.kecamatanName).toBe("PD. CONTOH BARU");
    await expect(push?.address?.kodePos).toBe("15229");
    await expect(push?.platformShipmentDeadlineUnix).toBe(0n);
    await expect(push?.shipmentChannelId).toBe(92n);
    await expect(JSON.stringify(push, (_key, value: unknown) => (typeof value === "bigint" ? value.toString() : value))).not.toContain("*");
  },
};

export const OrderReadMaskedId: Story = {
  name: "The order read, masked (id)",
  globals: { locale: "id" },
  beforeEach: () => serviceWorker({ answer: orderRead(sellerCentreOrderMasked) }),
  play: async ({ canvasElement }) => {
    const canvas = await maskedCard(canvasElement);

    await expect(canvas.getByTestId("swx-missing-customer")).toHaveTextContent(i18n.t("swx:panel.order.missing", { lng: "id" }));
    await expect(canvas.getByTestId("swx-missing-address-line")).toHaveTextContent(i18n.t("swx:panel.order.streetMissing", { lng: "id" }));
  },
};

// THE ORDER'S INCOME BREAKDOWN (an-order-carries-its-marketplace-deductions, owner A 2026-12-22 — build with the
// guard): the reader also brings get_order_income_components' top lines (made up, shapes from the #494 probe); OrderInfo
// answers them only when they add up AND Biaya Platform is below zero, and Kirim then sends them. The panel draws nothing
// new — the card is the one above.
async function sendRead(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await filledCard(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-send"));
  await waitFor(() => expect(canvas.getByTestId("swx-send-created")).toBeVisible(), { timeout: 5000 });
  // Nothing of the breakdown is drawn on the panel.
  await expect(canvas.getByTestId("swx-order-card")).not.toHaveTextContent("Biaya Platform");

  const [push] = pushes();

  return push;
}

export const OrderReadIncomeSent: Story = {
  name: "The order read with Shopee's income — Kirim sends its breakdown",
  beforeEach: () => {
    serviceWorker({ answer: { signedIn: true, found: true, order: sellerCentreOrder, income: FILLED_INCOME } });

    return spyPush();
  },
  play: async ({ canvasElement }) => {
    const push = await sendRead(canvasElement);

    await expect(push?.incomeBreakdown?.subTotal).toBe(100_000);
    await expect(push?.incomeBreakdown?.total).toBe(84_000);
    await expect(push?.incomeBreakdown?.deductions?.map((line) => [line.name, line.code, line.amount])).toEqual([
      ["Voucher & Subsidi", "REBATE_AND_VOUCHER", -2_000],
      ["Biaya Platform", "PLATFORM_FEES", -8_000],
      ["Biaya Gratis Ongkir XTRA", "FSS_FEES", -4_000],
      ["Biaya Layanan", "SERVICE_FEES", -1_500],
      ["Pajak", "TAX_SUBTOTAL", -500],
    ]);
    // What the buyer paid stays get_one_order's.
    await expect(push?.platformTotal).toBe(134_000);
  },
};

export const OrderReadIncomeNotFilled: Story = {
  name: "The order read before Shopee filled its fees — Kirim sends no breakdown",
  beforeEach: () => {
    serviceWorker({ answer: { signedIn: true, found: true, order: sellerCentreOrder, income: EMPTY_FEES_INCOME } });

    return spyPush();
  },
  play: async ({ canvasElement }) => {
    const push = await sendRead(canvasElement);

    await expect(push?.externalId).toBe("251204SWXB0001");
    await expect(push !== undefined && "incomeBreakdown" in push).toBe(false);
  },
};

export const OrderNotFound: Story = {
  name: "Seller Centre refuses the order — not read yet, logged",
  beforeEach: () => serviceWorker({ answer: { signedIn: true, found: false, code: 1000404, message: "order not found" } }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(warnedOrderInfo()).toHaveLength(1), { timeout: 5000 });
    const err = ConnectError.from(warnedOrderInfo()[0][1]);
    await expect(err.code).toBe(Code.NotFound);
    await expect(err.rawMessage).toContain("order not found");
    await expect(canvas.getByTestId("swx-panel-unread")).toHaveTextContent(i18n.t("swx:panel.unread.title"));
    await expect(scene.tabs).toEqual([`open ${ORDER_URL}`, "close 41"]);
  },
};

export const SignedOutAsksNothing: Story = {
  name: "Signed out — nothing asked",
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-panel-signed-out")).toBeVisible(), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(scene.asked).toEqual([]);
    await expect(scene.tabs).toEqual([]);
  },
};
