// PUSH — where THIS browser stands on push notifications, and what the Notifikasi page's push row and the profile page
// say about it
// (`the-notifications-are-pushed-through-fcm`, docs/business/notification/context_decision.md).
//
// The prototype's stories (backlog #332) hand the state in; the live feed (backlog #335) reads it from the browser —
// the Notification permission, the Push API, an iPhone's standalone mode (push/browserPush.ts) — and from the person's
// own switch (queries.ts `usePushSetting`). These rules are the same for both.
//
//   the browser            the panel / the sheet's top row                the profile's switch
//   ─────────────────────  ─────────────────────────────────────────────  ─────────────────────────────────
//   unasked                Aktifkan notifikasi  [Aktifkan]                off — turning it on asks the browser
//   blocked                Notifikasi diblokir — the one-line how-to      off and locked, the how-to under it
//   needsHomeScreen        Aktifkan notifikasi — add to home screen       off and locked, the hint under it
//   allowed                (gone)                                         the person's own on / off
//   unsupported            (gone — nothing to offer)                      off and locked, "cannot receive"

/** What this browser can do about push, as far as the app can tell. */
export type PushPermission =
  /** Never asked — the browser's own prompt has not been shown. */
  | "unasked"
  /** The person (or the browser's policy) said no — only the browser's own settings can undo it. */
  | "blocked"
  /** An iPhone with the app open in Safari — web push works only once it is added to the home screen (iOS 16.4+). */
  | "needsHomeScreen"
  | "allowed"
  /** No push in this browser at all. */
  | "unsupported";

export interface PushState {
  permission: PushPermission;
  /** The person's own *Notifikasi push* switch (their profile page) — on by default once a browser allows. */
  enabled: boolean;
  /** The switch's answer is still on its way (the live feed's first read): drawn off and unusable until it lands. */
  loading?: boolean;
}

/** The row at the top of the panel / the sheet. */
export type PushPrompt = "ask" | "blocked" | "homeScreen";

/**
 * The panel's top row while push is off in THIS browser — or `null`: allowed (the row is gone; a person who turned the
 * switch off on purpose is not asked again here — the switch is theirs), or no push to offer at all.
 */
export function pushPromptOf(permission: PushPermission): PushPrompt | null {
  switch (permission) {
    case "unasked":
      return "ask";
    case "blocked":
      return "blocked";
    case "needsHomeScreen":
      return "homeScreen";
    default:
      return null;
  }
}

/**
 * The profile's switch: on only while this browser allows AND the person wants it; usable unless the browser can't —
 * or while the person's answer is still being read.
 */
export function pushSwitchOf(push: PushState): { checked: boolean; disabled: boolean } {
  const loading = push.loading === true;

  return {
    checked: !loading && push.permission === "allowed" && push.enabled,
    disabled: loading || (push.permission !== "allowed" && push.permission !== "unasked"),
  };
}

// The words — literal keys here, because keys.test.ts reads only `t("…")` calls; pushState.test.ts proves each is text
// in en.json AND id.json.

/** The panel's top row: its bold line and the line under it. */
export const PUSH_PROMPT_TEXT: Record<PushPrompt, { title: string; hint: string }> = {
  ask: { title: "notification.push.askTitle", hint: "notification.push.askHint" },
  blocked: { title: "notification.push.blockedTitle", hint: "notification.push.blockedHint" },
  homeScreen: { title: "notification.push.homeScreenTitle", hint: "notification.push.homeScreenHint" },
};

/** Under the profile's switch — what this browser can do. */
export const PUSH_DEVICE_TEXT: Record<PushPermission, string> = {
  unasked: "notification.push.switchAsks",
  blocked: "notification.push.blockedHint",
  needsHomeScreen: "notification.push.homeScreenHint",
  allowed: "notification.push.allowed",
  unsupported: "notification.push.unsupported",
};
