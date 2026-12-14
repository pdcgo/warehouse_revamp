import { foldTestId } from "../../../components/chrome/FoldSection";

// SETTINGS' FOLDS — what this page passes to the shared fold section (`components/chrome/FoldSection.tsx`): its own browser
// key and its sections' keys (settings-sections-start-open-and-remember-a-fold). Profile keeps its own key, so a fold on
// one page never folds the other's section of the same name.

/** Each section's key — stored in the browser, so it never changes with the language, the team or a test id. */
export type SettingsSectionKey =
  | "profile"
  | "teamCode"
  | "defaultWarehouse"
  | "returnWarehouse"
  | "warehouseFee"
  | "hours"
  | "closures"
  | "agents";

/** The browser key holding Settings' FOLDED sections' keys, a JSON array — absent, or unreadable, means every one open. */
export const SETTINGS_FOLDED_KEY = "wh-settings-folded";

/** A Settings section's fold: Settings' key, the section's key and its title bar's test id (`settings-fold-<key>`). */
export function settingsFold(sectionKey: SettingsSectionKey) {
  return { storageKey: SETTINGS_FOLDED_KEY, sectionKey, foldTestId: foldTestId("settings", sectionKey) };
}
