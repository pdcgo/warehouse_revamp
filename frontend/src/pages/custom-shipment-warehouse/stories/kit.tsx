import { userEvent, within } from "storybook/test";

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

/**
 * A CLICK WITH NO PAUSE BETWEEN ITS STEPS (#537). `userEvent.click` waits a timer between its pointer steps (move,
 * press, release) and one after them — four timers, and on a full run each one waits behind the other story files'
 * work on the test browser's thread. Measured with every timer 2 s late (the late-timer probe): Summary's *A filter
 * leaves the cards* ran past vitest's 15 s with them, as in its full-run red (12-22), and took 10.2 s without; at
 * 300 ms late a click took 1.23 s, and 0.31 s without. The page gets the same events, one after the other.
 */
export const clickAtOnce = (element: HTMLElement) => userEvent.click(element, { delay: null });

export const rowIds = (canvasElement: HTMLElement) =>
  Array.from(within(canvasElement).getByTestId("custom-shipments-table").querySelectorAll("[data-testid^='custom-shipment-row-']")).map(
    (row) => row.getAttribute("data-testid")!.replace("custom-shipment-row-", ""),
  );
