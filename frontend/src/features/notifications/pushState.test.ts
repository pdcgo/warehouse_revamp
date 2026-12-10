import { describe, expect, it } from "vitest";

import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { PUSH_DEVICE_TEXT, PUSH_PROMPT_TEXT, pushPromptOf, pushSwitchOf } from "./pushState";
import type { PushPermission } from "./pushState";

// The tables' keys are not `t("…")` literals, so keys.test.ts cannot see them — this does.
function lookup(catalog: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], catalog);
}

const EVERY: PushPermission[] = ["unasked", "blocked", "needsHomeScreen", "allowed", "unsupported"];

describe("pushPromptOf — the panel's top row", () => {
  it("asks while never asked, explains while blocked, hints on an iPhone not on the home screen", () => {
    expect(pushPromptOf("unasked")).toBe("ask");
    expect(pushPromptOf("blocked")).toBe("blocked");
    expect(pushPromptOf("needsHomeScreen")).toBe("homeScreen");
  });

  it("is gone once allowed, and where there is no push to offer", () => {
    expect(pushPromptOf("allowed")).toBeNull();
    expect(pushPromptOf("unsupported")).toBeNull();
  });
});

describe("pushSwitchOf — the profile's Notifikasi push switch", () => {
  it("is on only while the browser allows and the person wants it", () => {
    expect(pushSwitchOf({ permission: "allowed", enabled: true })).toEqual({ checked: true, disabled: false });
    expect(pushSwitchOf({ permission: "allowed", enabled: false })).toEqual({ checked: false, disabled: false });
    expect(pushSwitchOf({ permission: "unasked", enabled: true })).toEqual({ checked: false, disabled: false });
  });

  it("is locked off where the browser cannot push — blocked, an iPhone not on the home screen, no push at all", () => {
    for (const permission of ["blocked", "needsHomeScreen", "unsupported"] as const) {
      expect(pushSwitchOf({ permission, enabled: true })).toEqual({ checked: false, disabled: true });
    }
  });

  it("is off and unusable while the person's answer is still being read (the live feed's first read)", () => {
    expect(pushSwitchOf({ permission: "allowed", enabled: true, loading: true })).toEqual({ checked: false, disabled: true });
  });
});

describe("the push words", () => {
  it("every row's and every line's words are text in both languages", () => {
    const keys = [
      ...Object.values(PUSH_PROMPT_TEXT).flatMap((text) => [text.title, text.hint]),
      ...EVERY.map((permission) => PUSH_DEVICE_TEXT[permission]),
    ];
    for (const key of keys) {
      for (const catalog of [en, id]) {
        expect(typeof lookup(catalog, key), key).toBe("string");
      }
    }
  });
});
