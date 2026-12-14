import { foldTestId } from "../../../components/chrome/FoldSection";

// PROFILE'S FOLDS — what this page passes to the shared fold section (`components/chrome/FoldSection.tsx`):
// profile-is-laid-out-as-settings — every section open on arrival, a fold remembered in this browser under Profile's OWN
// key, apart from Settings' `wh-settings-folded`, so a fold on one page never folds the other's section of the same key.
// (Profile's Agen AI section moved to the Agen AI (MCP) app's page — the-mcp-is-a-built-in-app.)

/** Each section's key — stored in the browser, so it never changes with the language or a test id. */
export type ProfileSectionKey = "details" | "password" | "notifications";

/** The browser key holding Profile's FOLDED sections' keys, a JSON array — absent, or unreadable, means every one open. */
export const PROFILE_FOLDED_KEY = "wh-profile-folded";

/** A Profile section's fold: Profile's key, the section's key and its title bar's test id (`profile-fold-<key>`). */
export function profileFold(sectionKey: ProfileSectionKey) {
  return { storageKey: PROFILE_FOLDED_KEY, sectionKey, foldTestId: foldTestId("profile", sectionKey) };
}
