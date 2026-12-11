import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../.storybook/holdRpc";
import i18n from "../../../i18n/config";
import { extensionPlatform } from "../../platform";
import { writeSaved } from "../../servers";
import { extensionSession, withAuth } from "../storyKit";
import { EXTENSION_TEAM_KEY } from "../../team";
import { Popup } from "./index";

// THE TOOLBAR POPUP — who is signed in, the current team, the API address, and ONE action: Open, which opens the side
// panel on the tab the popup was opened on — that tab only (the-side-panel-belongs-to-the-tab-it-was-opened-on) — and
// closes the popup (it-works-in-chromes-side-panel-opened-from-the-popup). Signed out, it says to sign in in the panel,
// and still offers Open.
//
// Open is pinned through `extensionPlatform` (a story has no `chrome`): the popup reads its tab (`currentTabId`, here
// tab 42), the click calls openSidePanel WITH that tab, and the popup closes once Chrome took the call.

const POPUP_TAB = 42;

const meta = {
  title: "Extension/Popup",
  component: Popup,
  decorators: [withAuth],
  beforeEach: () => {
    extensionSession(true);
    const tab = spyOn(extensionPlatform, "currentTabId").mockResolvedValue(POPUP_TAB);
    const open = spyOn(extensionPlatform, "openSidePanel");
    const close = spyOn(extensionPlatform, "closeWindow");

    return () => {
      tab.mockRestore();
      open.mockRestore();
      close.mockRestore();
    };
  },
} satisfies Meta<typeof Popup>;

export default meta;
type Story = StoryObj<typeof meta>;

async function clickOpen(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  // The tab is read when the popup opens (resolved at once here; one macrotask lets React keep it) — the click passes
  // it on, no `await` before Chrome's open.
  await waitFor(() => expect(callsOf(extensionPlatform.currentTabId)).toHaveLength(1));
  await new Promise((resolve) => setTimeout(resolve, 0));
  await userEvent.click(canvas.getByTestId("swx-popup-open"));
  await waitFor(() => expect(callsOf(extensionPlatform.openSidePanel)).toHaveLength(1));
  await expect(callsOf(extensionPlatform.openSidePanel)[0]).toEqual([POPUP_TAB]);
  await waitFor(() => expect(callsOf(extensionPlatform.closeWindow)).toHaveLength(1));
}

export const SignedIn: Story = {
  name: "Signed in",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The person as the app shows one (UserItem — the profile's name), their role in the team, the team, the API.
    await waitFor(() => expect(canvas.getByTestId("swx-popup-person")).toHaveTextContent("Ani Rahayu"), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("swx-popup-team")).toHaveTextContent("Toko Melati"), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-popup-api")).toHaveTextContent("http://localhost:8080");
    await expect(canvas.queryByTestId("swx-popup-signed-out")).toBeNull();

    await clickOpen(canvasElement);
  },
};

export const SignedOut: Story = {
  name: "Signed out",
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-popup-signed-out")).toHaveTextContent(i18n.t("swx:popup.signedOut")), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId("swx-popup-signed-in")).toBeNull();
    await expect(canvas.queryByTestId("swx-popup-api")).toBeNull();

    // Open still opens the panel — the panel holds the login form.
    await clickOpen(canvasElement);
  },
};

// The popup and the panel share ONE remembered team (the extension's localStorage): the team the panel picked is the
// one the popup names.
export const ShowsThePanelsTeam: Story = {
  name: "Shows the team the panel picked",
  beforeEach: () => {
    window.localStorage.setItem(EXTENSION_TEAM_KEY, "13");
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-popup-team")).toHaveTextContent("Toko Kenanga"), { timeout: 5000 });
  },
};

// The API line is the address IN USE: the one saved in the panel's Settings (servers.ts), else the build's.
export const ShowsTheSavedAddress: Story = {
  name: "Shows the API address saved in Settings",
  beforeEach: () => {
    writeSaved(window.localStorage, { api: "https://warehouse.example.test", web: "" });

    return () => writeSaved(window.localStorage, { api: "", web: "" });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-popup-api")).toHaveTextContent("https://warehouse.example.test"), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("swx-popup-api")).not.toHaveTextContent("8080");
  },
};
