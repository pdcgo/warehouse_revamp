import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../../.storybook/holdRpc";
import { getToken } from "../../../../features/auth/tokenStorage";
import i18n from "../../../../i18n/config";
import { extensionPlatform } from "../../../platform";
import { EXTENSION_API_KEY, EXTENSION_WEB_KEY, writeSaved } from "../../../servers";
import type { ShopeeOrderRead } from "../../../shopee/types";
import { extensionSession, inPanelFrame, orderUnmatchedCourier, sampleOrder, withAuth } from "../../storyKit";
import { SidePanel } from "../index";

// THE PANEL'S SETTINGS — the header's ⚙ (it replaced the sign-out icon: *The panel's sign-out button becomes
// Settings*): the server's addresses and Sign Out, in the panel's place, a back ← returning.
//
// Chrome is reached only through `extensionPlatform` (a story has no `chrome`): the site-access request and the panel's
// reload are SPIED in every story here — a story never reloads for real — and a story says what Chrome answers.
// Every story starts on the build's addresses (extensionSession clears the saved ones).

const orderPage = (read: ShopeeOrderRead) => ({ kind: "order" as const, read });

const meta = {
  title: "Extension/Side Panel/Settings",
  component: SidePanel,
  decorators: [inPanelFrame, withAuth],
  args: { page: orderPage(sampleOrder) },
  beforeEach: () => {
    extensionSession(true);
    const ask = spyOn(extensionPlatform, "requestHostAccess");
    const reload = spyOn(extensionPlatform, "reloadPage");

    return () => {
      ask.mockRestore();
      reload.mockRestore();
      writeSaved(window.localStorage, { api: "", web: "" });
    };
  },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Chrome's answer to the site-access request, for one story. */
function chromeAnswers(granted: boolean) {
  spyOn(extensionPlatform, "requestHostAccess").mockResolvedValue(granted);
}

/** The ⚙ pressed: Settings in the panel's place. */
async function openSettings(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-panel-settings")).toBeEnabled(), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-panel-settings"));
  await waitFor(() => expect(canvas.getByTestId("swx-settings-server")).toBeVisible(), { timeout: 5000 });

  return canvas;
}

async function typeInto(canvas: ReturnType<typeof within>, testId: string, text: string) {
  const input = canvas.getByTestId(testId);

  await userEvent.clear(input);
  await userEvent.click(input);
  await userEvent.paste(text);
}

const asked = () => callsOf(extensionPlatform.requestHostAccess).map((call) => call[0]);
const reloads = () => callsOf(extensionPlatform.reloadPage).length;

// ── What Settings shows ──────────────────────────────────────────────────────────────────────────────────────────

export const SignedIn: Story = {
  name: "Signed in",
  play: async ({ canvasElement }) => {
    const canvas = await openSettings(canvasElement);

    // The header: back ← and the view's title; the ⚙ is the way in, so it is not drawn here. The language stays.
    await expect(canvas.getByTestId("swx-settings-title")).toHaveTextContent(i18n.t("swx:settings.title"));
    await expect(canvas.getByTestId("swx-settings-back")).toBeVisible();
    await expect(canvas.queryByTestId("swx-panel-settings")).toBeNull();
    await expect(canvas.getByTestId("lang-switch")).toBeVisible();

    // Server: both empty — the build's addresses, shown as the placeholders and in use.
    await expect(canvas.getByTestId("swx-settings-api")).toHaveValue("");
    await expect(canvas.getByTestId("swx-settings-api")).toHaveAttribute("placeholder", "http://localhost:8080");
    await expect(canvas.getByTestId("swx-settings-web")).toHaveAttribute("placeholder", "http://localhost:5174");
    await expect(canvas.getByTestId("swx-settings-in-use-api")).toHaveTextContent("http://localhost:8080");
    await expect(canvas.getByTestId("swx-settings-in-use-web")).toHaveTextContent("http://localhost:5174");
    // Nothing typed, nothing saved: neither button has anything to do.
    await expect(canvas.getByTestId("swx-settings-save")).toBeDisabled();
    await expect(canvas.getByTestId("swx-settings-use-build")).toBeDisabled();

    // Account: the person as the popup shows them, and Sign Out.
    await waitFor(() => expect(canvas.getByTestId("swx-settings-person")).toHaveTextContent("Ani Rahayu"), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-settings-sign-out")).toHaveTextContent(i18n.t("swx:settings.account.signOut"));

    // The order is not drawn over: Settings took its place.
    await expect(canvas.getByTestId("swx-order-card")).not.toBeVisible();
  },
};

export const SignedOut: Story = {
  name: "Signed out",
  args: { page: { kind: "other" } },
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    // The ⚙ is there above the login form — the server is set before signing in.
    const canvas = await openSettings(canvasElement);

    await expect(canvas.getByTestId("swx-settings-api")).toBeVisible();
    await expect(canvas.queryByTestId("swx-settings-account")).toBeNull();
    await expect(canvas.queryByTestId("swx-settings-sign-out")).toBeNull();
  },
};

export const SavedAddress: Story = {
  name: "A saved address",
  beforeEach: () => {
    writeSaved(window.localStorage, { api: "http://localhost:8095", web: "" });
  },
  play: async ({ canvasElement }) => {
    const canvas = await openSettings(canvasElement);

    // The saved API is the one in use, and the web app follows it (nothing saved for the web app).
    await expect(canvas.getByTestId("swx-settings-api")).toHaveValue("http://localhost:8095");
    await expect(canvas.getByTestId("swx-settings-web")).toHaveValue("");
    await expect(canvas.getByTestId("swx-settings-web")).toHaveAttribute("placeholder", i18n.t("swx:settings.server.webSameAsApi"));
    await expect(canvas.getByTestId("swx-settings-in-use-api")).toHaveTextContent("http://localhost:8095");
    await expect(canvas.getByTestId("swx-settings-in-use-web")).toHaveTextContent("http://localhost:8095");
    await expect(canvas.getByTestId("swx-settings-use-build")).toBeEnabled();
  },
};

// ── Saving ───────────────────────────────────────────────────────────────────────────────────────────────────────

export const InvalidAddress: Story = {
  name: "An invalid address",
  play: async ({ canvasElement }) => {
    const canvas = await openSettings(canvasElement);

    await typeInto(canvas, "swx-settings-api", "localhost:8095");
    await typeInto(canvas, "swx-settings-web", "ftp://example.test");
    await userEvent.click(canvas.getByTestId("swx-settings-save"));

    // Said under each field; nothing saved, nobody signed out, nothing asked of Chrome.
    await waitFor(() => expect(canvas.getByTestId("swx-settings-api-error")).toHaveTextContent(i18n.t("swx:settings.server.invalid")));
    await expect(canvas.getByTestId("swx-settings-web-error")).toHaveTextContent(i18n.t("swx:settings.server.invalid"));
    await expect(window.localStorage.getItem(EXTENSION_API_KEY)).toBeNull();
    await expect(window.localStorage.getItem(EXTENSION_WEB_KEY)).toBeNull();
    await expect(getToken()).toBe("storybook-token");
    await expect(asked()).toEqual([]);
    await expect(reloads()).toBe(0);
    await expect(canvas.getByTestId("swx-settings-in-use-api")).toHaveTextContent("http://localhost:8080");
  },
};

export const PermissionRefused: Story = {
  name: "Chrome refuses the site",
  beforeEach: () => {
    chromeAnswers(false);
  },
  play: async ({ canvasElement }) => {
    const canvas = await openSettings(canvasElement);

    await typeInto(canvas, "swx-settings-api", "https://warehouse.example.test/");
    await userEvent.click(canvas.getByTestId("swx-settings-save"));

    // Chrome was asked for that site alone — and said no: nothing saved, still signed in, no reload; it says so.
    await waitFor(() => expect(canvas.getByTestId("swx-settings-refused")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-settings-refused")).toHaveTextContent(
      i18n.t("swx:settings.server.refused", { host: "https://warehouse.example.test" }),
    );
    await expect(asked()).toEqual(["https://warehouse.example.test/*"]);
    await expect(window.localStorage.getItem(EXTENSION_API_KEY)).toBeNull();
    await expect(getToken()).toBe("storybook-token");
    await expect(reloads()).toBe(0);
  },
};

export const SaveLocalApi: Story = {
  name: "Save a local API — sign out and reload",
  play: async ({ canvasElement }) => {
    const canvas = await openSettings(canvasElement);

    await typeInto(canvas, "swx-settings-api", "http://localhost:8095/");
    await userEvent.click(canvas.getByTestId("swx-settings-save"));

    // Saved (its trailing / trimmed), the session ended — a sign-in belongs to one server — and the panel reloads.
    // A local server needs no asking: the manifest grants localhost.
    await waitFor(() => expect(reloads()).toBe(1), { timeout: 5000 });
    await expect(window.localStorage.getItem(EXTENSION_API_KEY)).toBe("http://localhost:8095");
    await expect(getToken()).toBeNull();
    await expect(asked()).toEqual([]);
  },
};

export const SaveNonLocalApi: Story = {
  name: "Save a non-local API — Chrome grants it",
  beforeEach: () => {
    chromeAnswers(true);
  },
  play: async ({ canvasElement }) => {
    const canvas = await openSettings(canvasElement);

    await typeInto(canvas, "swx-settings-api", "https://warehouse.example.test");
    await userEvent.click(canvas.getByTestId("swx-settings-save"));

    await waitFor(() => expect(reloads()).toBe(1), { timeout: 5000 });
    await expect(asked()).toEqual(["https://warehouse.example.test/*"]);
    await expect(window.localStorage.getItem(EXTENSION_API_KEY)).toBe("https://warehouse.example.test");
    await expect(getToken()).toBeNull();
  },
};

// The web app alone: saved in place — no sign-out, no reload — and Open the Draft follows it at once. Back ← returns to
// the order, its Send To as it was.
export const WebAddressOnly: Story = {
  name: "Save the web app only — the draft link follows",
  play: async ({ canvasElement }) => {
    const canvas = await openSettings(canvasElement);

    await typeInto(canvas, "swx-settings-web", "http://localhost:5175");
    await userEvent.click(canvas.getByTestId("swx-settings-save"));

    await waitFor(() => expect(canvas.getByTestId("swx-settings-saved")).toBeVisible(), { timeout: 5000 });
    await expect(window.localStorage.getItem(EXTENSION_WEB_KEY)).toBe("http://localhost:5175");
    await expect(canvas.getByTestId("swx-settings-in-use-web")).toHaveTextContent("http://localhost:5175");
    await expect(canvas.getByTestId("swx-settings-in-use-api")).toHaveTextContent("http://localhost:8080");
    await expect(getToken()).toBe("storybook-token");
    await expect(reloads()).toBe(0);

    await userEvent.click(canvas.getByTestId("swx-settings-back"));
    await waitFor(() => expect(canvas.getByTestId("swx-send")).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("swx-send"));
    await waitFor(() => expect(canvas.getByTestId("swx-send-open-draft")).toHaveAttribute("href", "http://localhost:5175/orders/new?draft=901"), {
      timeout: 5000,
    });
  },
};

export const UseBuildsAddress: Story = {
  name: "Use the build's address",
  beforeEach: () => {
    writeSaved(window.localStorage, { api: "http://localhost:8095", web: "http://localhost:5175" });
  },
  play: async ({ canvasElement }) => {
    const canvas = await openSettings(canvasElement);

    await userEvent.click(canvas.getByTestId("swx-settings-use-build"));

    // Both cleared; the API in use moves back, so the session ends and the panel reloads. Nothing to ask of Chrome.
    await waitFor(() => expect(reloads()).toBe(1), { timeout: 5000 });
    await expect(window.localStorage.getItem(EXTENSION_API_KEY)).toBeNull();
    await expect(window.localStorage.getItem(EXTENSION_WEB_KEY)).toBeNull();
    await expect(getToken()).toBeNull();
    await expect(asked()).toEqual([]);
  },
};

// ── Leaving Settings ─────────────────────────────────────────────────────────────────────────────────────────────

export const SignsOut: Story = {
  name: "Sign Out",
  play: async ({ canvasElement }) => {
    const canvas = await openSettings(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-settings-sign-out")).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("swx-settings-sign-out"));

    // The old header button's action: the session ends and the panel shows the login form — under its header.
    await waitFor(() => expect(canvas.getByTestId("swx-panel-signed-out")).toBeVisible(), { timeout: 5000 });
    await expect(getToken()).toBeNull();
    await expect(canvas.getByRole("button", { name: i18n.t("account.signIn") })).toBeVisible();
    await expect(canvas.getByTestId("swx-panel-settings")).toBeVisible();
    await expect(canvas.queryByTestId("swx-settings")).toBeNull();
    await expect(reloads()).toBe(0);
  },
};

export const BackReturnsToTheOrder: Story = {
  name: "Back returns to the order",
  args: { page: orderPage(orderUnmatchedCourier) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The person picked a courier before opening Settings … (the order drawn and Send To filled first: until #394 the
    // courier picker remounted once its list landed, and a click before that opened a list that was then thrown away)
    await waitFor(() => expect(canvas.getByTestId("swx-channel-not-matched")).toBeVisible(), { timeout: 5000 });
    await waitFor(
      () => expect(within(canvas.getByTestId("swx-send-warehouse")).getByRole("combobox")).toHaveValue("Gudang Pusat"),
      { timeout: 5000 },
    );
    await userEvent.click(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox"));
    const option = await screen.findByTestId("shipment-channel-option-jne");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await waitFor(() => expect(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox")).toHaveValue("JNE"));

    await openSettings(canvasElement);
    await userEvent.click(canvas.getByTestId("swx-settings-back"));

    // … and finds the order as it left it: the pick stands, Settings is gone, the ⚙ is back.
    await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
    await expect(within(canvas.getByTestId("swx-order-channel")).getByRole("combobox")).toHaveValue("JNE");
    await expect(canvas.queryByTestId("swx-settings")).toBeNull();
    await expect(canvas.getByTestId("swx-panel-settings")).toBeVisible();
  },
};
