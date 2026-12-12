import { describe, expect, it } from "vitest";

import { EXTENSION_API_KEY } from "../api/apiBase";
import { EXTENSION_WEB_KEY } from "./servers";
import { SIGNED_OUT_KEY, markSignedOut, sharedChangeOf } from "./sharedStore";

// team.tsx's EXTENSION_TEAM_KEY, by its text — importing team.tsx would load the app's TeamProvider and its clients.
const EXTENSION_TEAM_KEY = "san_warehouse_extension.team";

// WHAT THE SETTINGS PAGE TELLS THE OPEN PANELS (the-icon-opens-the-panel-and-settings-is-the-extensions-page, ⚠ *the
// open panels follow*): each key of the extension's shared localStorage, as a `storage` event names it, read as what
// it means to the page that hears it.

describe("sharedChangeOf — a change another extension page made", () => {
  it("signing out on the settings page, or the whole store cleared: signed out", () => {
    expect(sharedChangeOf(SIGNED_OUT_KEY)).toBe("signed-out");
    expect(sharedChangeOf(null)).toBe("signed-out");
  });

  it("a new API address, a new web app address", () => {
    expect(sharedChangeOf(EXTENSION_API_KEY)).toBe("api");
    expect(sharedChangeOf(EXTENSION_WEB_KEY)).toBe("web");
  });

  it("the token's own key is NOT a sign-out — every page load writes it back renewed (remove, then set)", () => {
    expect(sharedChangeOf("warehouse_revamp.token")).toBe("other");
  });

  it("anything else — the team, the language, a panel's shop memory — is no sign-out and no server", () => {
    for (const key of [EXTENSION_TEAM_KEY, "i18nextLng", "san_warehouse_extension.shop", ""]) {
      expect(sharedChangeOf(key), key).toBe("other");
    }
  });

  it("the four keys are four different names", () => {
    expect(new Set([SIGNED_OUT_KEY, EXTENSION_API_KEY, EXTENSION_WEB_KEY, EXTENSION_TEAM_KEY]).size).toBe(4);
  });
});

describe("markSignedOut", () => {
  it("writes the time under the signed-out key — a new value each time, so every sign-out is heard", () => {
    const kept = new Map<string, string>();
    const store = { setItem: (key: string, value: string) => void kept.set(key, value) };

    markSignedOut(store, 1_797_064_940_000);
    expect([...kept]).toEqual([[SIGNED_OUT_KEY, "1797064940000"]]);

    markSignedOut(store, 1_797_064_941_000);
    expect(kept.get(SIGNED_OUT_KEY)).toBe("1797064941000");
  });
});
