import { within } from "storybook/test";

import { drawn } from "../../../lib/drawnStory";
import { SELLING_META, sellingAt } from "../../../features/restockResolution/storyKit";

// WHAT EVERY RESHIPPING-FORM STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder one
// file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// KIRIMAN ULANG DARI SUPPLIER (backlog #101, live since the-restock-resolutions-prototype-is-accepted): recording a
// `reshipping` creates its INBOUND custom shipment in the same step (a-suppliers-reshipping-comes-in-as-a-custom-shipment)
// — RestockResolutionCreate RESHIPPING with its `reshipping` parcel: the lines (product, count, price — opened on the
// restock's problem at its unit price, every one free to change), the courier, the resi (may follow), the warehouse
// (opening on the restock's), the resolution's note; the supplier is the server's pick (0 — the one every restock line
// names). Route: /inventories/restock/:requestId/reshipping.
//
// Toko Melati (12) records it. 503 was accepted with a problem (Beras: 2 broken + 1 missing), 504 is lost (40 Gula).

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const At503 = sellingAt({ pathname: "/inventories/restock/503/reshipping", state: { from: "/inventories/restock/503" } });
export const At504 = sellingAt({ pathname: "/inventories/restock/504/reshipping", state: { from: "/inventories/restock/504" } });
/** The restock's own page — for the step that starts at its Catat Resolusi and ends back on it. */
export const FromThe503 = sellingAt("/inventories/restock/503");

/** Everything in a file's meta but its title. No viewport: only Mobile sets one. */
export const FORM_META = {
  component: At503,
  ...SELLING_META,
};

export async function opened(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  return { canvas, form: within(await drawn(canvasElement, "reshipping-form")) };
}
