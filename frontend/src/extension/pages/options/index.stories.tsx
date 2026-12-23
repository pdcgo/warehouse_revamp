import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../.storybook/holdRpc";
import { getToken, setToken } from "../../../features/auth/tokenStorage";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { extensionPlatform } from "../../platform";
import { EXTENSION_API_KEY, EXTENSION_WEB_KEY, writeSaved } from "../../servers";
import { SIGNED_OUT_KEY } from "../../sharedStore";
import { EXTENSION_TEAM_KEY } from "../../team";
import { anotherPageWrites, anotherTabsSessionWrites } from "../sharedStoreKit";
import { extensionSession, withAuth } from "../storyKit";
import { SettingsPage } from "./index";

// THE EXTENSION'S SETTINGS PAGE (options.html, in a tab — the-icon-opens-the-panel-and-settings-is-the-extensions-page,
// owner C): it replaced the toolbar popup and the panel's Settings view. The title with the storefront; Account — who
// is signed in and Sign Out (signed out: sign in through the side panel); Team — the extension's team, as the popup
// showed it; Server — the panel's old Server card, as it was; the language switch.
//
// Chrome is reached only through `extensionPlatform` (a story has no `chrome`): the site-access request and the page's
// reload are SPIED in every story here — a story never reloads for real — and a story says what Chrome answers. Every
// story starts on the build's addresses (extensionSession clears the saved ones) with no signed-out mark. Another page
// of the extension writing the shared store (a panel signing in, picking a team) is told as the browser tells it — a
// `storage` event (sharedStoreKit.ts).

const meta = {
  title: "Extension/Settings Page",
  component: SettingsPage,
  decorators: [withAuth],
  parameters: { layout: "fullscreen" },
  beforeEach: () => {
    extensionSession(true);
    window.localStorage.removeItem(SIGNED_OUT_KEY);
    const ask = spyOn(extensionPlatform, "requestHostAccess");
    const reload = spyOn(extensionPlatform, "reloadPage");

    return () => {
      ask.mockRestore();
      reload.mockRestore();
      writeSaved(window.localStorage, { api: "", web: "" });
      window.localStorage.removeItem(SIGNED_OUT_KEY);
    };
  },
} satisfies Meta<typeof SettingsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

type Lng = "en" | "id";

/** Chrome's answer to the site-access request, for one story. */
function chromeAnswers(granted: boolean) {
  spyOn(extensionPlatform, "requestHostAccess").mockResolvedValue(granted);
}

async function typeInto(canvas: ReturnType<typeof within>, testId: string, text: string) {
  const input = canvas.getByTestId(testId);

  await userEvent.clear(input);
  await userEvent.click(input);
  await userEvent.paste(text);
}

const asked = () => callsOf(extensionPlatform.requestHostAccess).map((call) => call[0]);
const reloads = () => callsOf(extensionPlatform.reloadPage).length;

/** The page drawn, its Server card there. */
async function onThePage(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-settings-server")).toBeVisible(), { timeout: 5000 });

  return canvas;
}

// ── What the page shows ──────────────────────────────────────────────────────────────────────────────────────────

async function signedIn(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onThePage(canvasElement);

  // The title: the extension's name with its storefront, Settings under it; the language switch.
  await expect(canvas.getByTestId("swx-settings-name")).toHaveTextContent(i18n.t("swx:name", { lng }));
  await expect(canvas.getByTestId("swx-settings-title")).toHaveTextContent(i18n.t("swx:settings.title", { lng }));
  await expect(canvas.getByTestId("swx-mark")).toBeVisible();
  await expect(canvas.getByTestId("lang-switch")).toBeVisible();

  // Account: the person (the profile's name), and Sign Out.
  await waitFor(() => expect(canvas.getByTestId("swx-settings-person")).toHaveTextContent("Ani Rahayu"), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settings-sign-out")).toHaveTextContent(i18n.t("swx:settings.account.signOut", { lng }));
  await expect(canvas.queryByTestId("swx-settings-signed-out")).toBeNull();

  // Team: the extension's team — the person's first, nothing picked yet.
  await waitFor(() => expect(canvas.getByTestId("swx-settings-team-current")).toHaveTextContent("Toko Melati"), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settings-team")).toHaveTextContent(i18n.t("swx:settings.team.title", { lng }));

  // Server: both empty — the build's addresses, shown as the placeholders and in use; nothing to save yet.
  await expect(canvas.getByTestId("swx-settings-api")).toHaveValue("");
  await expect(canvas.getByTestId("swx-settings-api")).toHaveAttribute("placeholder", "http://localhost:8080");
  await expect(canvas.getByTestId("swx-settings-web")).toHaveAttribute("placeholder", "http://localhost:5174");
  await expect(canvas.getByTestId("swx-settings-in-use-api")).toHaveTextContent("http://localhost:8080");
  await expect(canvas.getByTestId("swx-settings-in-use-web")).toHaveTextContent("http://localhost:5174");
  await expect(canvas.getByTestId("swx-settings-save")).toBeDisabled();
  await expect(canvas.getByTestId("swx-settings-use-build")).toBeDisabled();

  // In this order: Account, Team, Server.
  const top = (id: string) => canvas.getByTestId(id).getBoundingClientRect().top;
  await expect(top("swx-settings-account")).toBeLessThan(top("swx-settings-team"));
  await expect(top("swx-settings-team")).toBeLessThan(top("swx-settings-server"));
}

export const SignedIn: Story = {
  name: "Signed in",
  play: async ({ canvasElement }) => {
    await signedIn(canvasElement, "en");
  },
};

export const SignedInId: Story = {
  name: "Signed in (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await signedIn(canvasElement, "id");
  },
};

async function signedOut(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onThePage(canvasElement);

  // One line: signing in is the panel's (its login form). No person, no Sign Out, no team; the server is there — it is
  // set before signing in to another server.
  await waitFor(() => expect(canvas.getByTestId("swx-settings-signed-out")).toHaveTextContent(i18n.t("swx:settings.account.signedOut", { lng })), {
    timeout: 5000,
  });
  await expect(canvas.queryByTestId("swx-settings-person")).toBeNull();
  await expect(canvas.queryByTestId("swx-settings-sign-out")).toBeNull();
  await expect(canvas.queryByTestId("swx-settings-team")).toBeNull();
  await expect(canvas.getByTestId("swx-settings-api")).toBeEnabled();
}

export const SignedOut: Story = {
  name: "Signed out",
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    await signedOut(canvasElement, "en");
  },
};

export const SignedOutId: Story = {
  name: "Signed out (id)",
  globals: { locale: "id" },
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    await signedOut(canvasElement, "id");
  },
};

// The page and the panels share ONE remembered team (the extension's localStorage): the team a panel picked is the one
// the page names.
export const ShowsThePanelsTeam: Story = {
  name: "Shows the team the panel picked",
  beforeEach: () => {
    window.localStorage.setItem(EXTENSION_TEAM_KEY, "13");
  },
  play: async ({ canvasElement }) => {
    const canvas = await onThePage(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-settings-team-current")).toHaveTextContent("Toko Kenanga"), { timeout: 5000 });
  },
};

async function savedAddress(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onThePage(canvasElement);

  // The saved API is the one in use, and the web app follows it (nothing saved for the web app).
  await expect(canvas.getByTestId("swx-settings-api")).toHaveValue("http://localhost:8095");
  await expect(canvas.getByTestId("swx-settings-web")).toHaveValue("");
  await expect(canvas.getByTestId("swx-settings-web")).toHaveAttribute("placeholder", i18n.t("swx:settings.server.webSameAsApi", { lng }));
  await expect(canvas.getByTestId("swx-settings-in-use-api")).toHaveTextContent("http://localhost:8095");
  await expect(canvas.getByTestId("swx-settings-in-use-web")).toHaveTextContent("http://localhost:8095");
  await expect(canvas.getByTestId("swx-settings-use-build")).toBeEnabled();
}

export const SavedAddress: Story = {
  name: "A saved address",
  beforeEach: () => {
    writeSaved(window.localStorage, { api: "http://localhost:8095", web: "" });
  },
  play: async ({ canvasElement }) => {
    await savedAddress(canvasElement, "en");
  },
};

export const SavedAddressId: Story = {
  name: "A saved address (id)",
  globals: { locale: "id" },
  beforeEach: () => {
    writeSaved(window.localStorage, { api: "http://localhost:8095", web: "" });
  },
  play: async ({ canvasElement }) => {
    await savedAddress(canvasElement, "id");
  },
};

// ── Saving ───────────────────────────────────────────────────────────────────────────────────────────────────────

async function invalidAddress(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onThePage(canvasElement);

  await typeInto(canvas, "swx-settings-api", "localhost:8095");
  await typeInto(canvas, "swx-settings-web", "ftp://example.test");
  await userEvent.click(canvas.getByTestId("swx-settings-save"));

  // Said under each field; nothing saved, nobody signed out, nothing asked of Chrome, no panel told.
  await waitFor(() => expect(canvas.getByTestId("swx-settings-api-error")).toHaveTextContent(i18n.t("swx:settings.server.invalid", { lng })));
  await expect(canvas.getByTestId("swx-settings-web-error")).toHaveTextContent(i18n.t("swx:settings.server.invalid", { lng }));
  await expect(window.localStorage.getItem(EXTENSION_API_KEY)).toBeNull();
  await expect(window.localStorage.getItem(EXTENSION_WEB_KEY)).toBeNull();
  await expect(getToken()).toBe("storybook-token");
  await expect(window.localStorage.getItem(SIGNED_OUT_KEY)).toBeNull();
  await expect(asked()).toEqual([]);
  await expect(reloads()).toBe(0);
  await expect(canvas.getByTestId("swx-settings-in-use-api")).toHaveTextContent("http://localhost:8080");
}

export const InvalidAddress: Story = {
  name: "An invalid address",
  play: async ({ canvasElement }) => {
    await invalidAddress(canvasElement, "en");
  },
};

export const InvalidAddressId: Story = {
  name: "An invalid address (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await invalidAddress(canvasElement, "id");
  },
};

async function permissionRefused(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onThePage(canvasElement);

  await typeInto(canvas, "swx-settings-api", "https://warehouse.example.test/");
  await userEvent.click(canvas.getByTestId("swx-settings-save"));

  // Chrome was asked for that site alone — and said no: nothing saved, still signed in, no reload; it says so.
  await waitFor(() => expect(canvas.getByTestId("swx-settings-refused")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-settings-refused")).toHaveTextContent(
    i18n.t("swx:settings.server.refused", { host: "https://warehouse.example.test", lng }),
  );
  await expect(asked()).toEqual(["https://warehouse.example.test/*"]);
  await expect(window.localStorage.getItem(EXTENSION_API_KEY)).toBeNull();
  await expect(getToken()).toBe("storybook-token");
  await expect(window.localStorage.getItem(SIGNED_OUT_KEY)).toBeNull();
  await expect(reloads()).toBe(0);
}

export const PermissionRefused: Story = {
  name: "Chrome refuses the site",
  beforeEach: () => {
    chromeAnswers(false);
  },
  play: async ({ canvasElement }) => {
    await permissionRefused(canvasElement, "en");
  },
};

export const PermissionRefusedId: Story = {
  name: "Chrome refuses the site (id)",
  globals: { locale: "id" },
  beforeEach: () => {
    chromeAnswers(false);
  },
  play: async ({ canvasElement }) => {
    await permissionRefused(canvasElement, "id");
  },
};

export const SaveLocalApi: Story = {
  name: "Save a local API — sign out everywhere, reload",
  play: async ({ canvasElement }) => {
    const canvas = await onThePage(canvasElement);

    await typeInto(canvas, "swx-settings-api", "http://localhost:8095/");
    await userEvent.click(canvas.getByTestId("swx-settings-save"));

    // Saved (its trailing / trimmed), the session ended — a sign-in belongs to one server — with the signed-out mark
    // every open panel hears, and the page reloads. A local server needs no asking: the manifest grants localhost.
    await waitFor(() => expect(reloads()).toBe(1), { timeout: 5000 });
    await expect(window.localStorage.getItem(EXTENSION_API_KEY)).toBe("http://localhost:8095");
    await expect(getToken()).toBeNull();
    await expect(window.localStorage.getItem(SIGNED_OUT_KEY)).not.toBeNull();
    await expect(asked()).toEqual([]);
  },
};

export const SaveNonLocalApi: Story = {
  name: "Save a non-local API — Chrome grants it",
  beforeEach: () => {
    chromeAnswers(true);
  },
  play: async ({ canvasElement }) => {
    const canvas = await onThePage(canvasElement);

    await typeInto(canvas, "swx-settings-api", "https://warehouse.example.test");
    await userEvent.click(canvas.getByTestId("swx-settings-save"));

    await waitFor(() => expect(reloads()).toBe(1), { timeout: 5000 });
    await expect(asked()).toEqual(["https://warehouse.example.test/*"]);
    await expect(window.localStorage.getItem(EXTENSION_API_KEY)).toBe("https://warehouse.example.test");
    await expect(getToken()).toBeNull();
    await expect(window.localStorage.getItem(SIGNED_OUT_KEY)).not.toBeNull();
  },
};

// Signed out, a new API address has no session to end: saved, the page reloads on it, and no signed-out mark is written
// (the open panels follow the address itself — sharedStore.ts).
export const SaveApiSignedOut: Story = {
  name: "Save an API signed out — no sign-out to tell",
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    const canvas = await onThePage(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-settings-signed-out")).toBeVisible(), { timeout: 5000 });
    await typeInto(canvas, "swx-settings-api", "http://localhost:8095");
    await userEvent.click(canvas.getByTestId("swx-settings-save"));

    await waitFor(() => expect(reloads()).toBe(1), { timeout: 5000 });
    await expect(window.localStorage.getItem(EXTENSION_API_KEY)).toBe("http://localhost:8095");
    await expect(window.localStorage.getItem(SIGNED_OUT_KEY)).toBeNull();
  },
};

// The web app alone: saved in place — no sign-out, no reload. The open panels read it from their next click.
export const WebAddressOnly: Story = {
  name: "Save the web app only — no sign-out, no reload",
  play: async ({ canvasElement }) => {
    const canvas = await onThePage(canvasElement);

    await typeInto(canvas, "swx-settings-web", "http://localhost:5175");
    await userEvent.click(canvas.getByTestId("swx-settings-save"));

    await waitFor(() => expect(canvas.getByTestId("swx-settings-saved")).toBeVisible(), { timeout: 5000 });
    await expect(window.localStorage.getItem(EXTENSION_WEB_KEY)).toBe("http://localhost:5175");
    await expect(canvas.getByTestId("swx-settings-in-use-web")).toHaveTextContent("http://localhost:5175");
    await expect(canvas.getByTestId("swx-settings-in-use-api")).toHaveTextContent("http://localhost:8080");
    await expect(getToken()).toBe("storybook-token");
    await expect(window.localStorage.getItem(SIGNED_OUT_KEY)).toBeNull();
    await expect(reloads()).toBe(0);
  },
};

export const UseBuildsAddress: Story = {
  name: "Use the build's address",
  beforeEach: () => {
    writeSaved(window.localStorage, { api: "http://localhost:8095", web: "http://localhost:5175" });
  },
  play: async ({ canvasElement }) => {
    const canvas = await onThePage(canvasElement);

    await userEvent.click(canvas.getByTestId("swx-settings-use-build"));

    // Both cleared; the API in use moves back, so the session ends and the page reloads. Nothing to ask of Chrome.
    await waitFor(() => expect(reloads()).toBe(1), { timeout: 5000 });
    await expect(window.localStorage.getItem(EXTENSION_API_KEY)).toBeNull();
    await expect(window.localStorage.getItem(EXTENSION_WEB_KEY)).toBeNull();
    await expect(getToken()).toBeNull();
    await expect(asked()).toEqual([]);
  },
};

// ── Signing out ──────────────────────────────────────────────────────────────────────────────────────────────────

export const SignsOut: Story = {
  name: "Sign Out — every open panel told",
  play: async ({ canvasElement }) => {
    const canvas = await onThePage(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-settings-sign-out")).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("swx-settings-sign-out"));

    // The session ends here — the page says to sign in through the panel, the team goes — and the signed-out mark is
    // written for every open panel (sharedStore.ts). The page itself does not reload.
    await waitFor(() => expect(canvas.getByTestId("swx-settings-signed-out")).toBeVisible(), { timeout: 5000 });
    await expect(getToken()).toBeNull();
    await expect(window.localStorage.getItem(SIGNED_OUT_KEY)).not.toBeNull();
    await expect(canvas.queryByTestId("swx-settings-team")).toBeNull();
    await expect(canvas.getByTestId("swx-settings-server")).toBeVisible();
    await expect(reloads()).toBe(0);
  },
};

// ── Following the panels ─────────────────────────────────────────────────────────────────────────────────────────

// ⚠ my spec: a team a panel picks while this page is open is drawn here again — no reload.
export const FollowsAPanelsTeam: Story = {
  name: "A panel picks another team — drawn here again",
  play: async ({ canvasElement }) => {
    const canvas = await onThePage(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-settings-team-current")).toHaveTextContent("Toko Melati"), { timeout: 5000 });
    anotherPageWrites(EXTENSION_TEAM_KEY, "13");

    await waitFor(() => expect(canvas.getByTestId("swx-settings-team-current")).toHaveTextContent("Toko Kenanga"), { timeout: 5000 });
    await expect(reloads()).toBe(0);
  },
};

// ⚠ my spec: signed in in a panel while this page says signed out — the page loads again (its person, its team). A
// token another tab keeps only for itself (no "remember me": its sessionStorage) is not shared, and changes nothing.
export const FollowsAPanelsSignIn: Story = {
  name: "A panel signs in — the page loads again",
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    const canvas = await onThePage(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-settings-signed-out")).toBeVisible(), { timeout: 5000 });
    anotherTabsSessionWrites("warehouse_revamp.token", "another-tabs-token");
    await new Promise((resolve) => setTimeout(resolve, 100));
    await expect(reloads()).toBe(0);

    setToken("storybook-token", true);
    anotherPageWrites("warehouse_revamp.token", "storybook-token");
    await waitFor(() => expect(reloads()).toBe(1), { timeout: 5000 });
  },
};

// Signed in, the token's key changing — every page renews it at load — is no reason to load again.
export const IgnoresATokenRenewal: Story = {
  name: "A token renewed by a panel — nothing happens",
  play: async ({ canvasElement }) => {
    const canvas = await onThePage(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-settings-person")).toHaveTextContent("Ani Rahayu"), { timeout: 5000 });
    anotherPageWrites("warehouse_revamp.token", null);
    anotherPageWrites("warehouse_revamp.token", "storybook-token");
    await new Promise((resolve) => setTimeout(resolve, 100));

    await expect(reloads()).toBe(0);
    await expect(canvas.getByTestId("swx-settings-person")).toHaveTextContent("Ani Rahayu");
  },
};
