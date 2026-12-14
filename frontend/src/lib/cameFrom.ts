import type { Location } from "react-router-dom";

import { addressNow } from "./urlState";

// WHERE A PAGE WAS OPENED FROM, carried in the navigation's `state` by the screen that opened it — so a form can go back
// to the screen somebody actually came from (owner, on the product form: *"kembalinya bisa ga baca route sebelumnya,
// kalau sebelumnya di detail maka ke situ, jika tidak ke list"*).
//
// The state, not the browser's history: `navigate(-1)` after a save would step back onto the form's own past, and a
// page opened from a pasted link has no "before" at all. The state travels only with an in-app navigation, so a deep
// link simply has none and the page falls back to its own default.

/**
 * The navigation state that records the current screen — the path AND its query, so a filtered list comes back filtered.
 * The query as the list last wrote it (`addressNow`): a tab clicked just before is in it even while the router is still
 * committing that write (#265).
 */
export function fromHere(location: Pick<Location, "pathname" | "search"> & Partial<Pick<Location, "key">>): { from: string } {
  const here = addressNow(location);
  return { from: here.pathname + here.search };
}

/** The screen this page was opened from, or undefined when it was reached any other way. */
export function cameFrom(location: Pick<Location, "state">): string | undefined {
  const state = location.state as { from?: unknown } | null;
  return typeof state?.from === "string" ? state.from : undefined;
}
