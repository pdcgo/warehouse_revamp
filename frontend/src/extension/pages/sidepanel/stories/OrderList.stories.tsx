import { useState } from "react";
import { createRouterTransport } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";
import { Box } from "@chakra-ui/react";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import type { BackgroundTabs } from "../../../platform";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import { shopeeOrderRoutes } from "../../../services/shopeeOrder";
import { readShopeeOrderListPage } from "../../../shopee/listReader";
import type { ShopeeOrderListPageAnswer } from "../../../shopee/listReader";
import type { OrderListCard } from "../../../shopee/orderList";
import type { ShopeeOrderPageAnswer, ShopeeOrderPageRun } from "../../../shopee/pageReader";
import { answeringShopUsername, extensionSession, inPanelFrame, sellerCentreOrder, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";

// THE ORDER LIST PAGE → THE PANEL'S LIST, THROUGH THE SERVICE WORKER (the-panel-lists-the-shopee-order-list): with the
// active tab on Seller Centre's order list, the live panel (`SidePanelForTab`) asks `ShopeeOrderService.ExtractOrderList`
// for that address and lists the tab's orders; a row asks `OrderInfo` for its order page and shows the order view under
// "Kembali ke daftar". No Chrome here: `createRouterTransport` over the SAME routes the service worker serves, reading
// through fake background tabs — the list tab already open (as the active tab is), the list reader and the order reader
// answering MADE-UP Seller Centre answers in the real shapes. Every state at 400px (one at 360), Indonesian and English.

const LIST = "https://seller.shopee.co.id/portal/sale/order";
const TOSHIP = `${LIST}?type=toship`;
const UNPAID = `${LIST}?type=unpaid`;

const ITEMS = ["Kaos Polos Katun Combed 30s", "Tas Selempang Kanvas", "Topi Baseball Polos", "Kaos Kaki Sport", "Celana Pendek Kolor"];
const COURIERS = ["J&T Express", "SPX Standard", "JNE Reguler", "SiCepat REG"];
const idOf = (i: number) => 900000001 + i;
const snOf = (orderId: number) => `251204SWXL${String(orderId - 900000000).padStart(3, "0")}`;

/** A made-up card as the list reader hands it back: the 1st has three items, the 2nd shows no buyer and no courier and a
 *  `*` in its title (text, as Shopee sent it), the 3rd is a bundle. */
function card(i: number, status: string): OrderListCard {
  const id = idOf(i);
  const items =
    i === 0
      ? [
          { name: ITEMS[0], amount: 2 },
          { name: ITEMS[1], amount: 1 },
          { name: ITEMS[2], amount: 1 },
        ]
      : i === 1
        ? [{ name: "Kaos *Promo* Katun", amount: 1 }]
        : [{ name: ITEMS[i % ITEMS.length], amount: 1 + (i % 3) }];

  return {
    card_header: { order_sn: snOf(id), buyer_info: { username: i === 1 ? "" : `pembeli.contoh${String(i + 1).padStart(3, "0")}` } },
    item_info_group: {
      item_info_list:
        i === 2
          ? [
              {
                item_list: [
                  { name: "Paket Hemat — Kaos Polos", amount: 1 },
                  { name: "Paket Hemat — Kaos Kaki", amount: 2 },
                ],
                item_ext_info: { is_bundle: true },
              },
            ]
          : [{ item_list: items, item_ext_info: { is_bundle: false } }],
    },
    // Shopee's list money: 1/100 000 rupiah.
    payment_info: { total_price: (45000 + ((i * 17500) % 160000)) * 100_000 },
    status_info: { status },
    fulfilment_info: { masked_channel_name: i === 1 ? undefined : COURIERS[i % COURIERS.length] },
    order_ext_info: { order_id: id, odp_url_path_query: `/portal/sale/order/${id}` },
  };
}

/** The To Ship tab: its first page — 40 orders of 120. */
const toShip: ShopeeOrderListPageAnswer = {
  signedIn: true,
  listed: true,
  total: 120,
  cards: Array.from({ length: 40 }, (_, i) => card(i, "Perlu Dikirim")),
};

/** The Unpaid tab, whole: three orders. */
const unpaid: ShopeeOrderListPageAnswer = {
  signedIn: true,
  listed: true,
  total: 3,
  cards: [3, 4, 5].map((i) => card(i, "Belum Bayar")),
};

const empty: ShopeeOrderListPageAnswer = { signedIn: true, listed: true, total: 0, cards: [] };

/** What one story's tabs do: the list reader's answer per tab code (or "hold": it never answers). */
interface Scenario {
  lists?: Record<number, ShopeeOrderListPageAnswer | "hold">;
}

/** The story's service worker: its transport, what was asked (method + url), and the tabs it opened and closed. */
const scene = { transport: undefined as Transport | undefined, asked: [] as string[], tabs: [] as string[] };

function serviceWorker(scenario: Scenario = {}): void {
  scene.asked = [];
  scene.tabs = [];
  const lists = scenario.lists ?? { 300: toShip, 200: unpaid };
  let opened = "";

  const tabs: BackgroundTabs = {
    // The list page is the active tab: ExtractOrderList finds it there. An order page is never open.
    find: async (url) => (url.includes("/portal/sale/order?") || url.endsWith("/portal/sale/order") ? 6 : undefined),
    open: async (url) => {
      opened = url;
      scene.tabs.push(`open ${url}`);

      return 41;
    },
    loaded: async () => opened,
    run: async <A, T>(tabId: number, reader: (arg: A) => T | Promise<T>, arg: A) => {
      scene.tabs.push(`read ${tabId}`);

      if ((reader as unknown) === readShopeeOrderListPage) {
        const answer = lists[(arg as { listTab: number }).listTab] ?? empty;

        return (answer === "hold" ? new Promise(() => {}) : answer) as T;
      }

      // The order reader: the story kit's order under the row's number.
      const orderId = Number((arg as ShopeeOrderPageRun).orderId);
      const order: ShopeeOrderPageAnswer = { signedIn: true, found: true, order: { ...sellerCentreOrder, order_sn: snOf(orderId) } };

      return order as T;
    },
    close: async (id) => {
      scene.tabs.push(`close ${id}`);
    },
  };

  scene.transport = createRouterTransport(shopeeOrderRoutes(tabs), {
    router: {
      interceptors: [
        (next) => async (req) => {
          scene.asked.push(`${req.method.name} ${(req.message as unknown as { url: string }).url}`);

          return next(req);
        },
      ],
    },
  });
  // The header's ShopUsername answered for the story kit's made-up shop, apart from this story's tabs and log.
  scene.transport = answeringShopUsername(scene.transport);
}

const withServiceWorker: Decorator = (Story) => (
  <ServiceWorkerTransportProvider transport={scene.transport!}>
    <Story />
  </ServiceWorkerTransportProvider>
);

const meta = {
  title: "Extension/Side Panel/Order List",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: TOSHIP },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker();
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    return () => warn.mockRestore();
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;

const row = (canvas: ReturnType<typeof within>, i: number) => canvas.getByTestId(`swx-order-list-row-${idOf(i)}`);

/** The To Ship tab drawn: its name, 40 of 120, a row per order in Shopee's order, each a button — read in the open tab. */
async function toShipList(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = within(canvasElement);
  const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });

  await waitFor(() => expect(canvas.getByTestId("swx-order-list-rows")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent(tr("swx:panel.list.tab.toship"));
  await expect(canvas.getByTestId("swx-order-list-count")).toHaveTextContent(tr("swx:panel.list.countOf", { shown: 40, total: 120 }));
  await expect(within(canvas.getByTestId("swx-order-list-rows")).getAllByRole("button")).toHaveLength(40);
  await expect(row(canvas, 0).tagName).toBe("BUTTON");

  // The first row: its number, Shopee's status, the buyer, the first item + "+2 more", the total ÷ 100 000, the courier.
  await expect(canvas.getByTestId(`swx-order-list-number-${idOf(0)}`)).toHaveTextContent("251204SWXL001");
  await expect(canvas.getByTestId(`swx-order-list-status-${idOf(0)}`)).toHaveTextContent("Perlu Dikirim");
  await expect(canvas.getByTestId(`swx-order-list-buyer-${idOf(0)}`)).toHaveTextContent("pembeli.contoh001");
  await expect(canvas.getByTestId(`swx-order-list-item-${idOf(0)}`)).toHaveTextContent("Kaos Polos Katun Combed 30s ×2");
  await expect(canvas.getByTestId(`swx-order-list-more-${idOf(0)}`)).toHaveTextContent(tr("swx:panel.list.more", { n: 2 }));
  await expect(canvas.getByTestId(`swx-order-list-total-${idOf(0)}`)).toHaveTextContent("Rp 45.000");
  await expect(canvas.getByTestId(`swx-order-list-courier-${idOf(0)}`)).toHaveTextContent("J&T Express");
  await expect(canvas.queryByTestId(`swx-order-list-more-${idOf(3)}`)).toBeNull();

  // Read in the tab already showing the list: asked once, no tab opened.
  await expect(scene.asked).toEqual([`ExtractOrderList ${TOSHIP}`]);
  await expect(scene.tabs).toEqual(["read 6"]);

  return canvas;
}

export const Listed: Story = {
  name: "To Ship — 40 of 120",
  play: async ({ canvasElement }) => {
    await toShipList(canvasElement, "en");
  },
};

export const ListedId: Story = {
  name: "To Ship — 40 of 120 (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await toShipList(canvasElement, "id");

    await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent("Perlu Dikirim");
    await expect(canvas.getByTestId("swx-order-list-count")).toHaveTextContent("40 dari 120");
    await expect(canvas.getByTestId(`swx-order-list-more-${idOf(0)}`)).toHaveTextContent("+2 lainnya");
  },
};

export const MissingAndBundle: Story = {
  name: "An order missing its buyer and courier, and a bundle",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const missing = i18n.t("swx:panel.order.missing");

    await waitFor(() => expect(canvas.getByTestId("swx-order-list-rows")).toBeVisible(), { timeout: 5000 });
    // The card showed no buyer and no courier: SAID not on the page, never a blank. A `*` in a title is the title's.
    await expect(canvas.getByTestId(`swx-order-list-buyer-${idOf(1)}`)).toHaveTextContent(missing);
    await expect(canvas.getByTestId(`swx-order-list-courier-${idOf(1)}`)).toHaveTextContent(missing);
    await expect(canvas.getByTestId(`swx-order-list-item-${idOf(1)}`)).toHaveTextContent("Kaos *Promo* Katun ×1");
    // A bundle's items are lines of their own: the first + "+1 more".
    await expect(canvas.getByTestId(`swx-order-list-item-${idOf(2)}`)).toHaveTextContent("Paket Hemat — Kaos Polos ×1");
    await expect(canvas.getByTestId(`swx-order-list-more-${idOf(2)}`)).toHaveTextContent(i18n.t("swx:panel.list.more", { n: 1 }));
  },
};

export const WholeTab: Story = {
  name: "Unpaid — the whole tab",
  args: { url: UNPAID },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-order-list-rows")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent(i18n.t("swx:panel.list.tab.unpaid"));
    // Every order of the tab is here: the count says so, without "of".
    await expect(canvas.getByTestId("swx-order-list-count")).toHaveTextContent(i18n.t("swx:panel.list.count", { n: 3 }));
    await expect(canvas.getByTestId(`swx-order-list-status-${idOf(3)}`)).toHaveTextContent("Belum Bayar");
    await expect(within(canvas.getByTestId("swx-order-list-rows")).getAllByRole("button")).toHaveLength(3);
  },
};

// ── A row opens the order; back returns to the list ───────────────────────────────────────────────────────────────

async function opensTheOrder(canvasElement: HTMLElement, lng: "en" | "id") {
  const canvas = within(canvasElement);
  const orderUrl = `${LIST}/${idOf(3)}`;

  await waitFor(() => expect(canvas.getByTestId("swx-order-list-rows")).toBeVisible(), { timeout: 5000 });
  await userEvent.click(row(canvas, 3));

  // OrderInfo for the row's order page — its own tab opened, read and closed — and the panel's order view for it.
  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-order-list-order")).toHaveAttribute("data-order-id", String(idOf(3)));
  await expect(canvas.getByTestId("swx-order-number")).toHaveTextContent("251204SWXL004");
  await expect(canvas.getByTestId("swx-order-list-back")).toHaveTextContent(i18n.t("swx:panel.list.back", { lng }));
  await expect(canvas.getByTestId("swx-order-list")).not.toBeVisible();
  await waitFor(() => expect(canvas.getByTestId("swx-send-team-trigger")).toHaveTextContent("Toko Melati"), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-send")).toBeEnabled();
  await expect(scene.asked).toEqual([`ExtractOrderList ${TOSHIP}`, `OrderInfo ${orderUrl}`]);
  await expect(scene.tabs).toEqual(["read 6", `open ${orderUrl}`, "read 41", "close 41"]);

  return canvas;
}

export const OpensTheOrder: Story = {
  name: "A row opens its order — back to the list",
  play: async ({ canvasElement }) => {
    const canvas = await opensTheOrder(canvasElement, "en");

    await userEvent.click(canvas.getByTestId("swx-order-list-back"));

    // The same list, as it was — not read again.
    await waitFor(() => expect(canvas.getByTestId("swx-order-list")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-order-list-count")).toHaveTextContent(i18n.t("swx:panel.list.countOf", { shown: 40, total: 120 }));
    await expect(canvas.queryByTestId("swx-order-card")).toBeNull();
    await expect(canvas.queryByTestId("swx-order-list-order")).toBeNull();
    await expect(row(canvas, 3)).toBeVisible();
    await expect(scene.asked.filter((a) => a.startsWith("ExtractOrderList"))).toHaveLength(1);
  },
};

export const OpensTheOrderId: Story = {
  name: "A row opens its order (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await opensTheOrder(canvasElement, "id");

    await expect(canvas.getByTestId("swx-order-list-back")).toHaveTextContent("Kembali ke daftar");
  },
};

// ── Another tab of the list ──────────────────────────────────────────────────────────────────────────────────────

/** The active tab's address as the panel's entry follows it — a story-only switch to Seller Centre's next `?type=`. */
function SwitchingTab() {
  const [url, setUrl] = useState(TOSHIP);

  return (
    <Box>
      <button type="button" hidden onClick={() => setUrl(UNPAID)} data-testid="story-switch-to-unpaid" />
      <SidePanelForTab url={url} />
    </Box>
  );
}

export const AnotherTab: Story = {
  name: "Switching ?type= reads the new tab",
  render: () => <SwitchingTab />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-order-list-count")).toHaveTextContent(/120/), { timeout: 5000 });
    (canvas.getByTestId("story-switch-to-unpaid") as HTMLButtonElement).click();

    // The new address is asked for, and its tab replaces the last one.
    await waitFor(() => expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent(i18n.t("swx:panel.list.tab.unpaid")), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("swx-order-list-count")).toHaveTextContent(i18n.t("swx:panel.list.count", { n: 3 }));
    await expect(scene.asked).toEqual([`ExtractOrderList ${TOSHIP}`, `ExtractOrderList ${UNPAID}`]);
  },
};

// ── The states ───────────────────────────────────────────────────────────────────────────────────────────────────

export const Loading: Story = {
  name: "Loading",
  beforeEach: () => serviceWorker({ lists: { 300: "hold" } }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The tab is known from the address before the answer: its name shows, no count yet.
    await waitFor(() => expect(canvas.getByTestId("swx-order-list-loading")).toHaveTextContent(i18n.t("swx:panel.list.loading")), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent(i18n.t("swx:panel.list.tab.toship"));
    await expect(canvas.queryByTestId("swx-order-list-count")).toBeNull();
  },
};

export const Empty: Story = {
  name: "Empty tab",
  args: { url: `${LIST}?type=shipping` },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-order-list-empty")).toHaveTextContent(i18n.t("swx:panel.list.empty.title")), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent(i18n.t("swx:panel.list.tab.shipping"));
    await expect(canvas.queryByTestId("swx-order-list-count")).toBeNull();
    await expect(canvas.queryByTestId("swx-order-list-rows")).toBeNull();
  },
};

export const EmptyId: Story = {
  name: "Empty tab (id)",
  globals: { locale: "id" },
  args: { url: `${LIST}?type=shipping` },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-order-list-empty")).toHaveTextContent("Tidak ada pesanan di tab ini"), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent("Dikirim");
  },
};

const notSignedIn = () => serviceWorker({ lists: { 300: { signedIn: false, reason: "the shop does not read (2 not login)" } } });

export const NotSignedIn: Story = {
  name: "Not signed in to Seller Centre",
  beforeEach: notSignedIn,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(
      () => expect(canvas.getByTestId("swx-order-list-not-signed-in")).toHaveTextContent(i18n.t("swx:panel.list.notSignedIn.title")),
      { timeout: 5000 },
    );
    await expect(canvas.queryByTestId("swx-order-list-retry")).toBeNull();
  },
};

export const NotSignedInId: Story = {
  name: "Not signed in to Seller Centre (id)",
  globals: { locale: "id" },
  beforeEach: notSignedIn,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(
      () => expect(canvas.getByTestId("swx-order-list-not-signed-in")).toHaveTextContent(i18n.t("swx:panel.list.notSignedIn.title", { lng: "id" })),
      { timeout: 5000 },
    );
  },
};

const failing = () => serviceWorker({ lists: { 300: { signedIn: true, listed: false, call: "cards", code: 120410353, message: "Number of export orders is too big. " } } });

export const Failed: Story = {
  name: "The read failed — Try Again reads again",
  beforeEach: failing,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-order-list-failed")).toHaveTextContent(i18n.t("swx:panel.list.failed.title")), {
      timeout: 5000,
    });
    await userEvent.click(canvas.getByTestId("swx-order-list-retry"));
    await waitFor(() => expect(scene.asked).toEqual([`ExtractOrderList ${TOSHIP}`, `ExtractOrderList ${TOSHIP}`]), { timeout: 5000 });
  },
};

export const FailedId: Story = {
  name: "The read failed (id)",
  globals: { locale: "id" },
  beforeEach: failing,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-order-list-retry")).toHaveTextContent(i18n.t("swx:panel.list.failed.retry", { lng: "id" })), {
      timeout: 5000,
    });
  },
};

export const At360: Story = {
  name: "To Ship at 360",
  parameters: { panelWidth: 360 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-order-list-rows")).toBeVisible(), { timeout: 5000 });
    // Nothing runs past the 360px column: long names cut with …, never the row.
    await expect(canvas.getByTestId("swx-story-frame").getBoundingClientRect().width).toBe(360);
    for (const el of [canvas.getByTestId("swx-panel"), canvas.getByTestId("swx-order-list"), row(canvas, 0)]) {
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    }
  },
};
