import { useState } from "react";
import { Code, ConnectError, createRouterTransport } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";
import { Box } from "@chakra-ui/react";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import { extensionPlatform } from "../../../platform";
import type { BackgroundTabs } from "../../../platform";
import { servedRoutes } from "../../../services/routes";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import type { ShopeeAccountPageAnswer } from "../../../shopee/accountReader";
import { extensionSession, inPanelFrame, sellerCentreAccountOf, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";

// THE PANEL'S HEADER NAMES THE SHOP (*The side panel's title is the shop's Shopee username*): the live entry's panel
// (`SidePanelForTab`) reads `ShopeeOrderService.ShopUsername` through the SAME routes the service worker serves, over
// a fake Seller Centre tab already open that answers Seller Centre's account reads for MADE-UP shops; the header shows
// the username (the shop's name on hover), and the extension's name while it is not known — reading, not signed in to
// Seller Centre, the worker failing. The interceptor records each call, so a story can say when the shop was read
// again. Every story at 400px, English and Indonesian.

const PRODUCT_URL = "https://seller.shopee.co.id/portal/product/123456789";
const SELLER_CENTRE_HOME = "https://seller.shopee.co.id/";
const WEB_APP = "http://localhost:5174/orders";

const SHOP = sellerCentreAccountOf("toko.contoh", "Toko Contoh Official");
const OTHER_SHOP = sellerCentreAccountOf("toko.kedua", "Toko Kedua");
const SIGNED_OUT: ShopeeAccountPageAnswer = { signedIn: false, reason: "the tab is at https://seller.shopee.co.id/account/signin" };
/** 60 characters — far past what the 400px header holds beside the language switch and Settings. */
const LONG_USERNAME = "toko.contoh.grosir.dan.eceran.serba.ada.nusantara.official1";

/** What one story's Seller Centre answers, read after read (the last one repeating); "hold" never answers. */
interface ShopScenario {
  answers?: (ShopeeAccountPageAnswer | "hold")[];
  unavailable?: boolean;
}

/** The story's service worker: its transport and every call it was asked (the method's name). */
const scene = { transport: undefined as Transport | undefined, asked: [] as string[] };

function serviceWorker(scenario: ShopScenario = {}): void {
  scene.asked = [];
  const answers = scenario.answers ?? [SHOP];
  let reads = 0;

  // A Seller Centre tab is already open (tab 5): ShopUsername reads there, opening and closing nothing.
  const tabs: BackgroundTabs = {
    open: async () => {
      throw new Error("a Seller Centre tab is open — nothing is opened");
    },
    find: async () => {
      if (scenario.unavailable) {
        throw new ConnectError("the service worker stopped", Code.Unavailable);
      }

      return 5;
    },
    loaded: async () => SELLER_CENTRE_HOME,
    run: async <A, T>(_tabId: number, _reader: (arg: A) => T | Promise<T>, _arg: A) => {
      const answer = answers[Math.min(reads, answers.length - 1)];
      reads += 1;

      return (answer === "hold" ? new Promise(() => {}) : answer) as T;
    },
    close: async () => {},
  };

  scene.transport = createRouterTransport(servedRoutes(tabs), {
    router: {
      interceptors: [
        (next) => async (req) => {
          scene.asked.push(req.method.name);

          return next(req);
        },
      ],
    },
  });
}

const withServiceWorker: Decorator = (Story) => (
  <ServiceWorkerTransportProvider transport={scene.transport!}>
    <Story />
  </ServiceWorkerTransportProvider>
);

const meta = {
  title: "Extension/Side Panel/Header",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: PRODUCT_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker();
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    // The ⚙ — outside the extension it opens nothing; the spy records the click.
    const settingsPage = spyOn(extensionPlatform, "openSettingsPage");

    return () => {
      warn.mockRestore();
      settingsPage.mockRestore();
    };
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;

type Lng = "en" | "id";

/** The times ShopUsername was asked. */
const shopReads = () => scene.asked.filter((name) => name === "ShopUsername").length;

/** The times the panel logged a failed ShopUsername. */
const warnedShop = () =>
  (console.warn as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((call) => String(call[0]).includes("ShopUsername failed"));

/** The header names `username`: the title's text, `data-shop="known"`, and `hover` as its hover text. */
async function names(canvas: ReturnType<typeof within>, username: string, hover: string) {
  await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-shop", "known"), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(username);
  await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("title", hover);
  await expect(canvas.getByTestId("swx-panel-header")).not.toHaveTextContent(i18n.t("swx:name"));
}

/** The header reads the extension's name, as before the shop is known: no hover text. */
async function namesTheExtension(canvas: ReturnType<typeof within>, lng: Lng) {
  await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-shop", "unknown");
  await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(i18n.t("swx:name", { lng }));
  await expect(canvas.getByTestId("swx-panel-title")).not.toHaveAttribute("title");
}

// ── The shop, known ─────────────────────────────────────────────────────────────────────────────────────────────────

async function namesTheShop(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);
  const header = within(canvas.getByTestId("swx-panel-header"));

  await names(canvas, "toko.contoh", "Toko Contoh Official");

  // The storefront mark stays before it; the language switch and Settings stay at the right end.
  await expect(header.getByTestId("swx-mark")).toBeVisible();
  await expect(header.getByTestId("lang-switch")).toBeVisible();
  await expect(header.getByTestId("swx-panel-settings")).toHaveAttribute("aria-label", i18n.t("swx:panel.settings", { lng }));
  // Read once, in the Seller Centre tab already open; the panel under it as before (a product page is not an order).
  await expect(shopReads()).toBe(1);
  await waitFor(() => expect(canvas.getByTestId("swx-panel-not-order")).toHaveTextContent(i18n.t("swx:panel.notOrder.title", { lng })), {
    timeout: 5000,
  });
}

export const ShopUsername: Story = {
  name: "The shop's username — its name on hover",
  play: async ({ canvasElement }) => {
    await namesTheShop(canvasElement, "en");
  },
};

export const ShopUsernameId: Story = {
  name: "The shop's username (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await namesTheShop(canvasElement, "id");
  },
};

export const NoShopName: Story = {
  name: "No shop name — the username on hover",
  beforeEach: () => serviceWorker({ answers: [sellerCentreAccountOf("toko.contoh")] }),
  play: async ({ canvasElement }) => {
    await names(within(canvasElement), "toko.contoh", "toko.contoh");
  },
};

/** A username longer than the header holds: cut with …, while the mark, the language switch and Settings keep their
 *  places inside the 400px column. */
async function longUsername(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await names(canvas, LONG_USERNAME, "Toko Contoh Official");

  const title = canvas.getByTestId("swx-panel-title");
  const frame = canvas.getByTestId("swx-story-frame").getBoundingClientRect();
  const header = canvas.getByTestId("swx-panel-header");
  const lang = within(header).getByTestId("lang-switch").getBoundingClientRect();
  const settings = canvas.getByTestId("swx-panel-settings").getBoundingClientRect();

  await expect(title.scrollWidth).toBeGreaterThan(title.clientWidth);
  await expect(getComputedStyle(title).textOverflow).toBe("ellipsis");
  await expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
  await expect(title.getBoundingClientRect().right).toBeLessThanOrEqual(lang.left);
  await expect(lang.right).toBeLessThanOrEqual(settings.left);
  await expect(settings.right).toBeLessThanOrEqual(frame.right);
  await expect(Math.round(within(header).getByTestId("swx-mark").getBoundingClientRect().width)).toBe(20);
}

export const LongUsername: Story = {
  name: "A long username — cut, Settings kept",
  beforeEach: () => serviceWorker({ answers: [sellerCentreAccountOf(LONG_USERNAME, "Toko Contoh Official")] }),
  play: async ({ canvasElement }) => {
    await longUsername(canvasElement);
  },
};

export const LongUsernameId: Story = {
  name: "A long username (id)",
  globals: { locale: "id" },
  beforeEach: () => serviceWorker({ answers: [sellerCentreAccountOf(LONG_USERNAME, "Toko Contoh Official")] }),
  play: async ({ canvasElement }) => {
    await longUsername(canvasElement);
  },
};

// ── The shop, not known: the extension's name ───────────────────────────────────────────────────────────────────────

export const Reading: Story = {
  name: "Reading — the extension's name meanwhile",
  beforeEach: () => serviceWorker({ answers: ["hold"] }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(shopReads()).toBe(1), { timeout: 5000 });
    await namesTheExtension(canvas, "en");
    await expect(warnedShop()).toHaveLength(0);
  },
};

async function notSignedIn(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);

  // Not signed in to Seller Centre: the extension's name — no error in the header — and the failure logged once.
  await waitFor(() => expect(warnedShop()).toHaveLength(1), { timeout: 5000 });
  await expect(ConnectError.from(warnedShop()[0][1]).code).toBe(Code.FailedPrecondition);
  await namesTheExtension(canvas, lng);
  await expect(canvas.getByTestId("swx-panel-settings")).toBeVisible();
  await waitFor(() => expect(canvas.getByTestId("swx-panel-not-order")).toBeVisible(), { timeout: 5000 });
}

export const NotSignedIn: Story = {
  name: "Not signed in to Seller Centre — the extension's name",
  beforeEach: () => serviceWorker({ answers: [SIGNED_OUT] }),
  play: async ({ canvasElement }) => {
    await notSignedIn(canvasElement, "en");
  },
};

export const NotSignedInId: Story = {
  name: "Not signed in to Seller Centre (id)",
  globals: { locale: "id" },
  beforeEach: () => serviceWorker({ answers: [SIGNED_OUT] }),
  play: async ({ canvasElement }) => {
    await notSignedIn(canvasElement, "id");
  },
};

export const WorkerFails: Story = {
  name: "The worker fails — the extension's name, logged",
  beforeEach: () => serviceWorker({ unavailable: true }),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(warnedShop()).toHaveLength(1), { timeout: 5000 });
    await expect(ConnectError.from(warnedShop()[0][1]).code).toBe(Code.Unavailable);
    await namesTheExtension(within(canvasElement), "en");
  },
};

// ── Read again when the active tab becomes Seller Centre ────────────────────────────────────────────────────────────

/** The active tab's address as the panel's entry follows it — story-only switches: the web app, then two Seller
 *  Centre pages. It opens on a tab whose address the panel may not read. */
function FollowingTheTab() {
  const [url, setUrl] = useState<string | undefined>(undefined);

  return (
    <Box>
      <button type="button" hidden onClick={() => setUrl(WEB_APP)} data-testid="story-tab-web-app" />
      <button type="button" hidden onClick={() => setUrl(PRODUCT_URL)} data-testid="story-tab-product" />
      <button type="button" hidden onClick={() => setUrl(SELLER_CENTRE_HOME)} data-testid="story-tab-home" />
      <SidePanelForTab url={url} />
    </Box>
  );
}

const switchTo = (canvas: ReturnType<typeof within>, testId: string) => (canvas.getByTestId(testId) as HTMLButtonElement).click();

export const RereadOnSellerCentre: Story = {
  name: "Back on Seller Centre — read again, a shop switch shows",
  beforeEach: () => serviceWorker({ answers: [SHOP, SIGNED_OUT, OTHER_SHOP] }),
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Read when the panel opens.
    await names(canvas, "toko.contoh", "Toko Contoh Official");
    await expect(shopReads()).toBe(1);

    // Another site: nothing read; the shop stays named.
    switchTo(canvas, "story-tab-web-app");
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(shopReads()).toBe(1);
    await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent("toko.contoh");

    // A Seller Centre page: read again — signed out there now, so the extension's name.
    switchTo(canvas, "story-tab-product");
    await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-shop", "unknown"), { timeout: 5000 });
    await expect(shopReads()).toBe(2);
    await namesTheExtension(canvas, "en");

    // Another Seller Centre page, signed in as another shop: read again, and the header names it.
    switchTo(canvas, "story-tab-home");
    await names(canvas, "toko.kedua", "Toko Kedua");
    await expect(shopReads()).toBe(3);
  },
};

export const RereadKeepsTheName: Story = {
  name: "Reading again — the shop stays named meanwhile",
  beforeEach: () => serviceWorker({ answers: [SHOP, "hold"] }),
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await names(canvas, "toko.contoh", "Toko Contoh Official");
    switchTo(canvas, "story-tab-home");
    await waitFor(() => expect(shopReads()).toBe(2), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    // The header never blanks while it reads again (rule 10): the shop it showed stays until the answer.
    await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-shop", "known");
    await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent("toko.contoh");
  },
};

// ── The ⚙, and the login ────────────────────────────────────────────────────────────────────────────────────────────

// The ⚙ opens the extension's settings page in a tab (the-icon-opens-the-panel-and-settings-is-the-extensions-page):
// the panel itself stays as it was — its header names the shop, nothing replaces its content, nothing is read again.
export const SettingsOpensThePage: Story = {
  name: "The ⚙ opens the settings page — the panel stays",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await names(canvas, "toko.contoh", "Toko Contoh Official");
    await userEvent.click(canvas.getByTestId("swx-panel-settings"));

    await waitFor(() => expect(callsOf(extensionPlatform.openSettingsPage)).toHaveLength(1), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent("toko.contoh");
    await expect(canvas.getByTestId("swx-panel-not-order")).toBeVisible();
    await expect(canvas.getByTestId("swx-panel-settings")).toBeVisible();
    await expect(canvas.queryByTestId("swx-settings")).toBeNull();
    await expect(shopReads()).toBe(1);
  },
};

export const SignedOutOfTheWarehouse: Story = {
  name: "Signed out of the warehouse — the shop still named",
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The login under the header; the shop is Seller Centre's, read with or without a warehouse sign-in.
    await waitFor(() => expect(canvas.getByTestId("swx-panel-signed-out")).toBeVisible(), { timeout: 5000 });
    await names(canvas, "toko.contoh", "Toko Contoh Official");

    // The ⚙ is there signed out too — the server is set on the settings page before signing in to another one.
    await userEvent.click(canvas.getByTestId("swx-panel-settings"));
    await waitFor(() => expect(callsOf(extensionPlatform.openSettingsPage)).toHaveLength(1), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-panel-signed-out")).toBeVisible();
  },
};
