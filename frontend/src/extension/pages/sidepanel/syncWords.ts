import type { TFunction } from "i18next";

import type { SyncMark, SyncRefusal } from "./walletSync";

// THE SYNC'S WORDS, SHARED BY BOTH MARKETPLACES' PENYELESAIAN — a row's mark and why a row was not recorded, in the
// panel's words: Shopee's wallet sync (components/WalletSync.tsx) and TikTok's statement sync
// (components/TiktokSettlementSync.tsx) say them alike (the-extension-syncs-tiktok-statement-transactions: "exactly as
// Shopee's wallet transactions are synced"). Each key written out, so the extension's keys test sees it.

/** A mark's words. */
export function syncMarkText(mark: Exclude<SyncMark, "syncable">, t: TFunction): string {
  switch (mark) {
    case "synced":
      return t("swx:panel.sync.state.synced");
    case "before_file_line":
      return t("swx:panel.sync.state.beforeFileLine");
    case "not_mapped":
      return t("swx:panel.sync.state.notMapped");
    default:
      return t("swx:panel.sync.state.skipped");
  }
}

/** Why one transaction was not recorded — for another shop's order and a failure the server's own words follow (which
 *  shop, what went wrong); a reason the panel does not know says the server gave none it can read. */
export function syncRefusalText(why: SyncRefusal, message: string, t: TFunction): string {
  const withMessage = (words: string) => (message !== "" ? `${words} (${message})` : words);

  switch (why) {
    case "before_file_line":
      return t("swx:panel.sync.why.beforeFileLine");
    case "not_mapped":
      return t("swx:panel.sync.why.notMapped");
    case "skipped":
      return t("swx:panel.sync.why.skipped");
    case "other_shop":
      return withMessage(t("swx:panel.sync.why.otherShop"));
    case "failed":
      return withMessage(t("swx:panel.sync.why.failed"));
    default:
      return message !== "" ? message : t("swx:panel.sync.why.unknown");
  }
}
