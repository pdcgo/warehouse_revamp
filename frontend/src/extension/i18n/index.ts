import type { i18n as I18n } from "i18next";

import en from "./en.json";
import id from "./id.json";

// THE EXTENSION'S OWN TEXT — namespace `swx`, kept out of the web app's catalogues (src/i18n/locales/*.json).
//
// Each extension entry and each extension story file calls `addExtensionText` once after the app's i18n is set up
// (src/i18n/config.ts), then reads `t("swx:<key>")`. The app's own keys stay reachable as usual (`t("account.signIn")`),
// so a reused screen — the login page, the pickers — speaks the same language as the panel around it.
// ⚠ The `swx:` prefix is what keeps src/i18n/keys.test.ts (the app's catalogue check) off these keys; their own check
// is ./keys.test.ts, the same rule against these two files.
export const EXTENSION_NS = "swx";

export function addExtensionText(i18n: I18n): void {
  if (!i18n.hasResourceBundle("en", EXTENSION_NS)) {
    i18n.addResourceBundle("en", EXTENSION_NS, en, true, true);
  }

  if (!i18n.hasResourceBundle("id", EXTENSION_NS)) {
    i18n.addResourceBundle("id", EXTENSION_NS, id, true, true);
  }
}
