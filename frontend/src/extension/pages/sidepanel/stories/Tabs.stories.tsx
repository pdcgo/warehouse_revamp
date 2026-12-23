import { useState } from "react";
import { createRouterTransport } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";
import { Box } from "@chakra-ui/react";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import i18n from "../../../../i18n/config";
import type { OrderInfoRequest } from "../../../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { userEvent } from "../../../../lib/userEventStory";
import { extensionPlatform } from "../../../platform";
import type { BackgroundTabs } from "../../../platform";
import { servedRoutes } from "../../../services/routes";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import { readShopeeWalletPage } from "../../../shopee/settlementReader";
import { SHOP_USERNAME, answeringShopUsername, extensionSession, inPanelFrame, sellerCentreOrder, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";

// THE PANEL'S TWO TABS (the-panel-has-two-tabs-pesanan-and-penyelesaian): under the header, Pesanan — everything the
// panel showed before, picked each time the panel opens — and Penyelesaian, Seller Centre's wallet transactions
// (penyelesaian-lists-shopees-income — its own stories: stories/Settlement.stories.tsx).
// The live entry's panel (`SidePanelForTab`) on a Seller Centre order page, read through the SAME routes the service
// worker serves, over a fake background tab that answers a MADE-UP order (and an empty wallet); the interceptor records
// each OrderInfo asked, so a story can say the order was not read again. Every story at 400px (one at 360), English and
// Indonesian.

const ORDER_URL = "https://seller.shopee.co.id/portal/sale/order/123456789";
const PRODUCT_URL = "https://seller.shopee.co.id/portal/product/123456789";

/** The story's service worker: its transport and every OrderInfo it was asked (the URL). */
const scene = { transport: undefined as Transport | undefined, asked: [] as string[] };

function serviceWorker(): void {
  scene.asked = [];
  let opened = "";

  const tabs: BackgroundTabs = {
    open: async (url) => {
      opened = url;

      return 41;
    },
    find: async () => undefined,
    loaded: async () => opened,
    run: async <A, T>(_tabId: number, reader: (arg: A) => T | Promise<T>, _arg: A) =>
      (reader === (readShopeeWalletPage as unknown)
        ? { signedIn: true, given: true, transactions: [], nextCursor: "", hasMore: false }
        : { signedIn: true, found: true, order: sellerCentreOrder }) as T,
    close: async () => {},
  };

  scene.transport = createRouterTransport(servedRoutes(tabs), {
    router: {
      interceptors: [
        (next) => async (req) => {
          if (req.method.name === "OrderInfo") {
            scene.asked.push((req.message as OrderInfoRequest).url);
          }

          return next(req);
        },
      ],
    },
  });
  // The header's ShopUsername answered for the story kit's made-up shop, apart from this story's tab and log.
  scene.transport = answeringShopUsername(scene.transport);
}

const withServiceWorker: Decorator = (Story) => (
  <ServiceWorkerTransportProvider transport={scene.transport!}>
    <Story />
  </ServiceWorkerTransportProvider>
);

const meta = {
  title: "Extension/Side Panel/Tabs",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: ORDER_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker();
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    return () => warn.mockRestore();
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;

type Lng = "en" | "id";

/** The order read and drawn on Pesanan — the tab the panel opens on. */
async function onPesanan(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tab-order")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "false");
  await expect(canvas.getByTestId("swx-tab-order")).toHaveTextContent(i18n.t("nav.orders", { lng }));
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveTextContent(i18n.t("nav.settlement", { lng }));
  await expect(canvas.getByTestId("swx-panel-settlement")).not.toBeVisible();

  return canvas;
}

async function opensOnPesanan(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onPesanan(canvasElement, lng);
  const frame = canvas.getByTestId("swx-story-frame").getBoundingClientRect();
  const header = canvas.getByTestId("swx-panel-header").getBoundingClientRect();
  const list = canvas.getByTestId("swx-tabs-list").getBoundingClientRect();
  const card = canvas.getByTestId("swx-order-card").getBoundingClientRect();

  // The header stays above both tabs: its mark, the shop's Shopee username, the language switch and Settings.
  await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(SHOP_USERNAME), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-shop", "known");
  await expect(within(canvas.getByTestId("swx-panel-header")).getByTestId("swx-panel-settings")).toBeVisible();
  await expect(list.top).toBeGreaterThanOrEqual(header.bottom - 1);

  // The tab row is the column's whole width; today's content starts under it as it started under the header — the
  // card's padding, no more — and keeps its width.
  await expect(Math.round(list.width)).toBe(Math.round(frame.width) - 1);
  await expect(Math.abs(card.top - list.bottom - 12)).toBeLessThanOrEqual(1);
  await expect(Math.abs(card.left - frame.left - 12)).toBeLessThanOrEqual(1);
  await expect(Math.round(card.width)).toBe(Math.round(frame.width) - 1 - 24);

  await expect(scene.asked).toEqual([ORDER_URL]);
}

export const OpensOnPesanan: Story = {
  name: "Opens on Pesanan — the order as before",
  play: async ({ canvasElement }) => {
    await opensOnPesanan(canvasElement, "en");
  },
};

export const OpensOnPesananId: Story = {
  name: "Opens on Pesanan (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await opensOnPesanan(canvasElement, "id");

    await expect(within(canvasElement).getByTestId("swx-tab-order")).toHaveTextContent("Pesanan");
    await expect(within(canvasElement).getByTestId("swx-tab-settlement")).toHaveTextContent("Penyelesaian");
  },
};

/** Penyelesaian picked: Seller Centre's wallet — on Semua, read (empty here) — the order's view hidden under it. */
async function onPenyelesaian(canvas: ReturnType<typeof within>, lng: Lng) {
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));

  await waitFor(() => expect(canvas.getByTestId("swx-panel-settlement")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.getByTestId("swx-settlement-flow-all")).toHaveAttribute("data-state", "checked");
  await expect(canvas.getByTestId("swx-settlement-head")).toHaveTextContent(i18n.t("swx:panel.settlement.title", { lng }));
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-empty")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settlement-empty")).toHaveTextContent(i18n.t("swx:panel.settlement.empty.title", { lng }));
  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).not.toBeVisible());
}

async function switchesAndBack(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onPesanan(canvasElement, lng);

  // A pick on Pesanan first — another courier than the matched J&T.
  await waitFor(() => expect(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox")).toHaveValue("J&T"), {
    timeout: 5000,
  });
  await userEvent.click(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox"));
  const option = await screen.findByTestId("shipment-channel-option-jne");
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
  await waitFor(() => expect(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox")).toHaveValue("JNE"));

  await onPenyelesaian(canvas, lng);

  // Back on Pesanan: the same order, as it was left — the pick stands, and the order was not read again.
  await userEvent.click(canvas.getByTestId("swx-tab-order"));
  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-panel-settlement")).not.toBeVisible());
  await expect(canvas.getByTestId("swx-order-number")).toHaveTextContent("251204SWXB0001");
  await expect(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox")).toHaveValue("JNE");
  await expect(scene.asked).toEqual([ORDER_URL]);
}

export const SwitchesAndBack: Story = {
  name: "Penyelesaian, then back — the card kept",
  play: async ({ canvasElement }) => {
    await switchesAndBack(canvasElement, "en");
  },
};

export const SwitchesAndBackId: Story = {
  name: "Penyelesaian, then back (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await switchesAndBack(canvasElement, "id");
  },
};

/** The picture's state: Penyelesaian picked, nothing pressed after it. */
export const PenyelesaianPicked: Story = {
  name: "Penyelesaian — the wallet",
  play: async ({ canvasElement }) => {
    const canvas = await onPesanan(canvasElement, "en");

    await onPenyelesaian(canvas, "en");
  },
};

export const PenyelesaianPickedId: Story = {
  name: "Penyelesaian — the wallet (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await onPesanan(canvasElement, "id");

    await onPenyelesaian(canvas, "id");
    await expect(canvas.getByTestId("swx-settlement-flow")).toHaveTextContent("Keluar");
    await expect(canvas.getByTestId("swx-settlement-empty")).toHaveTextContent("Belum ada transaksi");
  },
};

// ── The active Shopee tab changes ──────────────────────────────────────────────────────────────────────────────────

/** The active tab's address as the panel's entry follows it — a story-only switch to a page that is not an order. */
function FollowingTheTab() {
  const [url, setUrl] = useState(ORDER_URL);

  return (
    <Box>
      <button type="button" hidden onClick={() => setUrl(PRODUCT_URL)} data-testid="story-switch-to-product" />
      <SidePanelForTab url={url} />
    </Box>
  );
}

async function pageChangeKeepsTheTab(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onPesanan(canvasElement, lng);

  await onPenyelesaian(canvas, lng);
  (canvas.getByTestId("story-switch-to-product") as HTMLButtonElement).click();

  // The panel follows the new page under the tab still picked: Penyelesaian stays.
  await waitFor(() => expect(canvas.getByTestId("swx-panel-not-order")).toBeInTheDocument(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.getByTestId("swx-panel-settlement")).toBeVisible();
  await expect(canvas.getByTestId("swx-panel-not-order")).not.toBeVisible();

  // Pesanan, picked again, shows what the new page is.
  await userEvent.click(canvas.getByTestId("swx-tab-order"));
  await waitFor(() => expect(canvas.getByTestId("swx-panel-not-order")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-panel-not-order")).toHaveTextContent(i18n.t("swx:panel.notOrder.title", { lng }));
}

export const PageChangeKeepsTheTab: Story = {
  name: "Another Shopee page keeps Penyelesaian",
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    await pageChangeKeepsTheTab(canvasElement, "en");
  },
};

export const PageChangeKeepsTheTabId: Story = {
  name: "Another Shopee page keeps Penyelesaian (id)",
  globals: { locale: "id" },
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    await pageChangeKeepsTheTab(canvasElement, "id");
  },
};

// ── The ⚙, and the narrow column ───────────────────────────────────────────────────────────────────────────────────

// The ⚙ opens the extension's settings page in a tab (the-icon-opens-the-panel-and-settings-is-the-extensions-page) —
// the panel no longer has a Settings view of its own: the tab row and the picked tab stay as they were.
export const SettingsKeepsTheTabs: Story = {
  name: "The ⚙ opens the settings page — the tabs stay",
  beforeEach: () => {
    const open = spyOn(extensionPlatform, "openSettingsPage");

    return () => open.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await onPesanan(canvasElement, "en");

    await onPenyelesaian(canvas, "en");
    await userEvent.click(canvas.getByTestId("swx-panel-settings"));

    await waitFor(() => expect(callsOf(extensionPlatform.openSettingsPage)).toHaveLength(1), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-tabs")).toBeVisible();
    await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("swx-panel-settlement")).toBeVisible();
  },
};

export const TabsAt360: Story = {
  name: "The tabs at 360",
  parameters: { panelWidth: 360 },
  play: async ({ canvasElement }) => {
    const canvas = await onPesanan(canvasElement, "en");

    // The tab row spans the 360px column and nothing runs past it — on either tab.
    await expect(Math.round(canvas.getByTestId("swx-tabs-list").getBoundingClientRect().width)).toBe(359);
    for (const id of ["swx-panel", "swx-tabs-list", "swx-order-card"]) {
      const el = canvas.getByTestId(id);
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    }

    await onPenyelesaian(canvas, "en");
    for (const id of ["swx-panel", "swx-panel-settlement"]) {
      const el = canvas.getByTestId(id);
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    }
  },
};
