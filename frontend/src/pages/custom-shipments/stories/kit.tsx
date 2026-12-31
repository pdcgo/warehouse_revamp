import { within } from "storybook/test";

import { customShipmentScenario } from "../../../../.storybook/customShipmentScenario";
import { SELLING_META, sellingAt } from "../../../features/customShipment/storyKit";
import { drawn } from "../../../lib/drawnStory";

// WHAT THE STORY FILES OF THE SELLING TEAM'S PARCEL LIST SHARE — `../index.stories.tsx` is what the page leads with
// (Default, Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps its
// own `title` literal — Storybook reads it statically — and spreads the rest from here.

export const Routed = sellingAt("/inventories/custom-shipments");

/** Everything in a file's meta but its title: Toko Melati's list, read by its Owner. */
export const LIST_META = { component: Routed, ...SELLING_META };

/** The list drawn — its first parcel's row there (`drawn`: a miss never dumps the page, CLAUDE.md's story rows). */
export async function loaded(canvasElement: HTMLElement, first = "custom-shipment-row-801") {
  await drawn(canvasElement, first);
  return within(canvasElement);
}

export const rowIds = (canvasElement: HTMLElement) =>
  Array.from(within(canvasElement).getByTestId("custom-shipments-table").querySelectorAll("[data-testid^='custom-shipment-row-']")).map(
    (row) => row.getAttribute("data-testid")!.replace("custom-shipment-row-", ""),
  );

/** What the list last asked the server. */
export const lastListRequest = () => customShipmentScenario.calls.filter((c) => c.rpc === "CustomShipmentList").at(-1)?.req;
