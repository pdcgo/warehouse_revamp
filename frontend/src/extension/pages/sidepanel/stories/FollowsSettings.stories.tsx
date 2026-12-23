import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import { userEvent } from "../../../../lib/userEventStory";
import { extensionPlatform } from "../../../platform";
import { EXTENSION_API_KEY, EXTENSION_WEB_KEY, writeSaved } from "../../../servers";
import { SIGNED_OUT_KEY } from "../../../sharedStore";
import { EXTENSION_TEAM_KEY } from "../../../team";
import { anotherPageWrites, anotherTabsSessionWrites } from "../../sharedStoreKit";
import { extensionSession, inPanelFrame, sampleOrder, withAuth } from "../../storyKit";
import { SidePanel } from "../index";

// THE OPEN PANELS FOLLOW THE SETTINGS PAGE (the-icon-opens-the-panel-and-settings-is-the-extensions-page, ⚠ *the open
// panels follow*): the settings page (options.html, its own tab) writes the extension's shared localStorage, and the
// browser tells every open panel with a `storage` event (sharedStore.ts) — told here as the browser tells it
// (sharedStoreKit.ts):
//   signed out there, or a new API address saved there → the panel reloads: no token, so its login form; its transport
//                                                         on the new server
//   a new web app address saved there                  → the panel draws again: Buka Draf opens it from the next click
//   anything else (the team, a token renewed at a page's load, a tab's own sessionStorage) → nothing
// The reload is SPIED (a story never reloads for real).

const meta = {
  title: "Extension/Side Panel/Follows The Settings Page",
  component: SidePanel,
  decorators: [inPanelFrame, withAuth],
  args: { page: { kind: "order" as const, read: sampleOrder } },
  beforeEach: () => {
    extensionSession(true);
    const reload = spyOn(extensionPlatform, "reloadPage");

    return () => {
      reload.mockRestore();
      writeSaved(window.localStorage, { api: "", web: "" });
      window.localStorage.removeItem(SIGNED_OUT_KEY);
    };
  },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

const reloads = () => callsOf(extensionPlatform.reloadPage).length;

/** The order drawn, its Send To ready. */
async function orderReady(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });

  return canvas;
}

export const SignedOutThere: Story = {
  name: "Signed out on the settings page — the panel reloads",
  play: async ({ canvasElement }) => {
    await orderReady(canvasElement);

    anotherPageWrites(SIGNED_OUT_KEY, "1797064940000");

    await waitFor(() => expect(reloads()).toBe(1), { timeout: 5000 });
  },
};

export const NewApiThere: Story = {
  name: "A new API address saved there — the panel reloads",
  play: async ({ canvasElement }) => {
    await orderReady(canvasElement);

    anotherPageWrites(EXTENSION_API_KEY, "http://localhost:8095");

    await waitFor(() => expect(reloads()).toBe(1), { timeout: 5000 });
  },
};

// The draft link is drawn with the web app IN USE (servers.ts `draftUrl`): a new one saved on the settings page is
// in it at once — the next click opens it — and nothing of the panel starts over.
export const NewWebAppThere: Story = {
  name: "A new web app address saved there — Buka Draf follows",
  play: async ({ canvasElement }) => {
    const canvas = await orderReady(canvasElement);

    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-open-draft")).toHaveAttribute("href", "http://localhost:5174/orders/new?draft=901"), {
      timeout: 5000,
    });

    anotherPageWrites(EXTENSION_WEB_KEY, "http://localhost:5175");

    await waitFor(() => expect(canvas.getByTestId("swx-send-open-draft")).toHaveAttribute("href", "http://localhost:5175/orders/new?draft=901"), {
      timeout: 5000,
    });
    await expect(reloads()).toBe(0);
  },
};

// The team (a pick in another panel), the token written back renewed when a page loads, a tab's own sessionStorage:
// none of them is a sign-out or a server — the panel stays as it is.
export const NothingElse: Story = {
  name: "Anything else changing — the panel stays",
  play: async ({ canvasElement }) => {
    const canvas = await orderReady(canvasElement);

    anotherPageWrites(EXTENSION_TEAM_KEY, "13");
    anotherPageWrites("warehouse_revamp.token", null);
    anotherPageWrites("warehouse_revamp.token", "storybook-token");
    anotherTabsSessionWrites(SIGNED_OUT_KEY, "1797064940000");
    await new Promise((resolve) => setTimeout(resolve, 200));

    await expect(reloads()).toBe(0);
    await expect(canvas.getByTestId("swx-send")).toBeEnabled();
  },
};
