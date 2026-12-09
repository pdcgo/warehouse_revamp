import { useState } from "react";
import { createRouterTransport } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";
import { Box } from "@chakra-ui/react";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import i18n from "../../../../i18n/config";
import { TIKTOK_SELLER_HOSTS } from "../../../marketplace";
import type { BackgroundTabs } from "../../../platform";
import { servedRoutes } from "../../../services/routes";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import { readShopeeWalletPage } from "../../../shopee/settlementReader";
import { SHOP_USERNAME, answeringShopUsername, extensionSession, inPanelFrame, sellerCentreOrder, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";

// THE PANEL ON A TIKTOK SHOP TAB — the skeleton (the-panel-also-reads-tiktok-shop, its 🔄 *The skeleton first — no TikTok
// account yet*): the marketplace read from the active tab picks the view. On a TikTok Shop Seller Center tab (a host of
// marketplace.ts's TIKTOK_SELLER_HOSTS, unconfirmed until the probe) the header reads *TikTok Shop* and both tabs say
// TikTok Shop support is being prepared — signed in or not — and NOTHING is read: the service worker's log of every
// call stays empty. A Shopee tab is the panel as before, and moving between the two keeps Penyelesaian's Shopee list.
// The live entry's panel (`SidePanelForTab`) over the SAME routes the service worker serves; every story at 400px (one at
// 360), English and Indonesian.

const TIKTOK_URL = `https://${TIKTOK_SELLER_HOSTS[0]}/order?tab=all`;
const ORDER_URL = "https://seller.shopee.co.id/portal/sale/order/123456789";

/** The story's service worker: its transport and every call it was asked (`<Service>.<Rpc>`). */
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
  // The header's ShopUsername answered for the story kit's made-up shop; the log is OUTSIDE it, so it is counted too.
  const routes = answeringShopUsername(createRouterTransport(servedRoutes(tabs)));

  scene.transport = {
    unary: (method, signal, timeoutMs, header, input, contextValues) => {
      scene.asked.push(`${method.parent.name}.${method.name}`);

      return routes.unary(method, signal, timeoutMs, header, input, contextValues);
    },
    stream: (method, signal, timeoutMs, header, input, contextValues) =>
      routes.stream(method, signal, timeoutMs, header, input, contextValues),
  };
}

const withServiceWorker: Decorator = (Story) => (
  <ServiceWorkerTransportProvider transport={scene.transport!}>
    <Story />
  </ServiceWorkerTransportProvider>
);

const meta = {
  title: "Extension/Side Panel/TikTok",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: TIKTOK_URL },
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

/** Long enough for a read the panel would start on mounting to have reached the worker's log. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

/** The TikTok view: the header's TikTok Shop, and Pesanan's "being prepared". */
async function onTiktok(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-panel-tiktok")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-panel")).toHaveAttribute("data-marketplace", "tiktok");
  await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(i18n.t("swx:panel.tiktok.title", { lng }));
  await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent("TikTok Shop");
  await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-marketplace", "tiktok");
  await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-shop", "unknown");
  await expect(canvas.getByTestId("swx-panel-tiktok")).toHaveTextContent(i18n.t("swx:panel.tiktok.preparing.title", { lng }));
  await expect(canvas.getByTestId("swx-panel-tiktok")).toHaveTextContent(i18n.t("swx:panel.tiktok.preparing.description", { lng }));
  await expect(canvas.getByTestId("swx-tab-order")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.getByTestId("swx-tab-order")).toHaveTextContent(i18n.t("nav.orders", { lng }));
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveTextContent(i18n.t("nav.settlement", { lng }));
  // The header keeps its language switch and Settings.
  await expect(within(canvas.getByTestId("swx-panel-header")).getByTestId("swx-panel-settings")).toBeVisible();

  return canvas;
}

/** Penyelesaian picked on the TikTok tab: "being prepared" there too, and no Shopee list mounted. */
async function penyelesaianOnTiktok(canvas: ReturnType<typeof within>, lng: Lng) {
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));

  await waitFor(() => expect(canvas.getByTestId("swx-settlement-tiktok")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.getByTestId("swx-settlement-tiktok")).toHaveTextContent(i18n.t("swx:panel.tiktok.preparing.title", { lng }));
  await expect(canvas.queryByTestId("swx-settlement-shopee")).toBeNull();
  await expect(canvas.queryByTestId("swx-settlement-flow")).toBeNull();
}

async function opensOnTiktok(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onTiktok(canvasElement, lng);

  await penyelesaianOnTiktok(canvas, lng);

  // Nothing was read: no TikTok call, and no Shopee one — not the shop, not an order, not the wallet.
  await settle();
  await expect(scene.asked).toEqual([]);
}

export const OpensOnTiktok: Story = {
  name: "A TikTok tab — being prepared, nothing read",
  play: async ({ canvasElement }) => {
    await opensOnTiktok(canvasElement, "en");
  },
};

export const OpensOnTiktokId: Story = {
  name: "A TikTok tab (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await opensOnTiktok(canvasElement, "id");

    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("swx-settlement-tiktok")).toHaveTextContent("Dukungan TikTok Shop sedang disiapkan");
    await expect(canvas.getByTestId("swx-tab-order")).toHaveTextContent("Pesanan");
    await expect(canvas.getByTestId("swx-tab-settlement")).toHaveTextContent("Penyelesaian");
  },
};

// ── Signed out ─────────────────────────────────────────────────────────────────────────────────────────────────────

async function signedOutOnTiktok(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onTiktok(canvasElement, lng);

  // Signed out, a TikTok tab says the same — no login form: nothing here needs the warehouse yet, and any other tab
  // still signs in.
  await expect(canvas.queryByTestId("swx-panel-signed-out")).toBeNull();
  await penyelesaianOnTiktok(canvas, lng);
  await settle();
  await expect(scene.asked).toEqual([]);
}

export const SignedOutOnTiktok: Story = {
  name: "A TikTok tab, signed out",
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    await signedOutOnTiktok(canvasElement, "en");
  },
};

export const SignedOutOnTiktokId: Story = {
  name: "A TikTok tab, signed out (id)",
  globals: { locale: "id" },
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    await signedOutOnTiktok(canvasElement, "id");
  },
};

// ── Moving between a Shopee tab and a TikTok tab ───────────────────────────────────────────────────────────────────

/** The active tab's address as the panel's entry follows it — story-only switches between Shopee and TikTok. */
function FollowingTheTab() {
  const [url, setUrl] = useState(ORDER_URL);

  return (
    <Box>
      <button type="button" hidden onClick={() => setUrl(TIKTOK_URL)} data-testid="story-switch-to-tiktok" />
      <button type="button" hidden onClick={() => setUrl(ORDER_URL)} data-testid="story-switch-to-shopee" />
      <SidePanelForTab url={url} />
    </Box>
  );
}

async function betweenShopeeAndTiktok(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);

  // A Shopee order page: the panel as before — the shop's username, the order, then Penyelesaian's wallet.
  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(SHOP_USERNAME), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-marketplace", "shopee");
  await expect(canvas.getByTestId("swx-panel")).toHaveAttribute("data-marketplace", "shopee");
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-empty")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId("swx-settlement-tiktok")).toBeNull();

  // The active tab becomes TikTok's: the TikTok view under the tab still picked, the wallet kept but hidden — and
  // nothing read.
  await settle();
  const before = scene.asked.length;
  (canvas.getByTestId("story-switch-to-tiktok") as HTMLButtonElement).click();

  await waitFor(() => expect(canvas.getByTestId("swx-settlement-tiktok")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(i18n.t("swx:panel.tiktok.title", { lng }));
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.getByTestId("swx-settlement-shopee")).toBeInTheDocument();
  await expect(canvas.getByTestId("swx-settlement-shopee")).not.toBeVisible();
  await userEvent.click(canvas.getByTestId("swx-tab-order"));
  await waitFor(() => expect(canvas.getByTestId("swx-panel-tiktok")).toBeVisible(), { timeout: 5000 });
  await settle();
  await expect(scene.asked.slice(before)).toEqual([]);

  // Back on the Shopee order: the shop's username and the order again, and Penyelesaian's wallet where it was.
  (canvas.getByTestId("story-switch-to-shopee") as HTMLButtonElement).click();

  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(SHOP_USERNAME), { timeout: 5000 });
  await expect(canvas.queryByTestId("swx-panel-tiktok")).toBeNull();
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-empty")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId("swx-settlement-tiktok")).toBeNull();
  await expect(canvas.getByTestId("swx-settlement-empty")).toHaveTextContent(i18n.t("swx:panel.settlement.empty.title", { lng }));
}

export const BetweenShopeeAndTiktok: Story = {
  name: "Shopee, then TikTok, then Shopee again",
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    await betweenShopeeAndTiktok(canvasElement, "en");
  },
};

export const BetweenShopeeAndTiktokId: Story = {
  name: "Shopee, then TikTok, then Shopee again (id)",
  globals: { locale: "id" },
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    await betweenShopeeAndTiktok(canvasElement, "id");
  },
};

/** How many times the story's service worker was asked for Shopee's wallet. */
const walletReads = () => scene.asked.filter((call) => call === "ShopeeSettlementService.ExtractSettlementList").length;

async function penyelesaianStaysPicked(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);

  // Penyelesaian picked on a Shopee order page: the wallet read once.
  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-empty")).toBeVisible(), { timeout: 5000 });
  await settle();
  await expect(walletReads()).toBe(1);

  // The active tab becomes TikTok's with Penyelesaian still picked: the TikTok view, Shopee's list kept but still.
  (canvas.getByTestId("story-switch-to-tiktok") as HTMLButtonElement).click();
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-tiktok")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "true");
  await settle();
  await expect(walletReads()).toBe(1);

  // Back on the Shopee tab, Penyelesaian never left: Shopee's list shows again and reads the wallet again (rule 10 —
  // coming back to it is asking it again), with no TikTok words left.
  (canvas.getByTestId("story-switch-to-shopee") as HTMLButtonElement).click();
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-empty")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId("swx-settlement-tiktok")).toBeNull();
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.getByTestId("swx-settlement-empty")).toHaveTextContent(i18n.t("swx:panel.settlement.empty.title", { lng }));
  await waitFor(() => expect(walletReads()).toBe(2), { timeout: 5000 });
}

export const PenyelesaianStaysPicked: Story = {
  name: "Penyelesaian picked from Shopee to TikTok and back",
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    await penyelesaianStaysPicked(canvasElement, "en");
  },
};

export const PenyelesaianStaysPickedId: Story = {
  name: "Penyelesaian picked from Shopee to TikTok and back (id)",
  globals: { locale: "id" },
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    await penyelesaianStaysPicked(canvasElement, "id");
  },
};

// ── The narrow column ──────────────────────────────────────────────────────────────────────────────────────────────

export const TiktokAt360: Story = {
  name: "A TikTok tab at 360",
  parameters: { panelWidth: 360 },
  play: async ({ canvasElement }) => {
    const canvas = await onTiktok(canvasElement, "en");

    for (const id of ["swx-panel", "swx-panel-header", "swx-tabs-list", "swx-panel-tiktok"]) {
      const el = canvas.getByTestId(id);
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    }

    await penyelesaianOnTiktok(canvas, "en");
    for (const id of ["swx-panel", "swx-panel-settlement", "swx-settlement-tiktok"]) {
      const el = canvas.getByTestId(id);
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    }
  },
};
