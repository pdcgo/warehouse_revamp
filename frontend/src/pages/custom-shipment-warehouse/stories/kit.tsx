import { within } from "storybook/test";

import { WAREHOUSE_META, warehouseAt } from "../../../features/customShipment/storyKit";
import { drawn } from "../../../lib/drawnStory";

// WHAT EVERY STORY FILE OF THE WAREHOUSE'S PARCEL LIST SHARES — `../index.stories.tsx` is what the page leads with
// (Default, Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps its
// own `title` literal — Storybook reads it statically — and spreads the rest from here.

export const Routed = warehouseAt("/inventories/custom-shipments");

/** Everything in a file's meta but its title: Gudang Pusat's queue, read by its Admin. */
export const LIST_META = { component: Routed, ...WAREHOUSE_META };

/** The list drawn — its first parcel's row there (`drawn`: a miss never dumps the page, CLAUDE.md's story rows). */
export async function loaded(canvasElement: HTMLElement) {
  await drawn(canvasElement, "custom-shipment-row-801");
  return within(canvasElement);
}

export const rowIds = (canvasElement: HTMLElement) =>
  Array.from(within(canvasElement).getByTestId("custom-shipments-table").querySelectorAll("[data-testid^='custom-shipment-row-']")).map(
    (row) => row.getAttribute("data-testid")!.replace("custom-shipment-row-", ""),
  );
