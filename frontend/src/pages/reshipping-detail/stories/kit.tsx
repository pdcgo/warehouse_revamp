import { within } from "storybook/test";

import { DESKTOP, SELLING_META, sellingAt } from "../../../features/restockResolution/storyKit";
import { drawn } from "../../../lib/drawnStory";

// WHAT THE SELLING TEAM'S STORY FILES OF A SUPPLIER'S RESHIPPING SHARE — `../index.stories.tsx` is what the page leads
// with (Default, Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps
// its own `title` literal — Storybook reads it statically — and spreads the rest from here.

export const reshippingAt = (id: string) => sellingAt(`/inventories/custom-shipments/in/${id}`);

/** Everything in a file's meta but its title: Toko Melati's Owner on 901, on its way. */
export const RESHIPPING_META = { component: reshippingAt("901"), ...SELLING_META, globals: DESKTOP };

/** The parcel drawn (`drawn`: a miss never dumps the page, CLAUDE.md's story rows). */
export async function opened(canvasElement: HTMLElement) {
  await drawn(canvasElement, "inbound-detail-page");
  return within(canvasElement);
}
