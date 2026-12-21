import { within } from "storybook/test";

import { WAREHOUSE_META, warehouseAt } from "../../../features/customShipment/storyKit";

// WHAT EVERY STORY FILE OF THE WAREHOUSE'S PARCEL LIST SHARES — `../index.stories.tsx` is what the page leads with
// (Default, Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps its
// own `title` literal — Storybook reads it statically — and spreads the rest from here.

export const Routed = warehouseAt("/inventories/custom-shipments");

/** Everything in a file's meta but its title: Gudang Pusat's queue, read by its Admin. */
export const LIST_META = { component: Routed, ...WAREHOUSE_META };

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("custom-shipment-row-801", {}, { timeout: 4000 });
  return canvas;
}

export const rowIds = (canvasElement: HTMLElement) =>
  Array.from(within(canvasElement).getByTestId("custom-shipments-table").querySelectorAll("[data-testid^='custom-shipment-row-']")).map(
    (row) => row.getAttribute("data-testid")!.replace("custom-shipment-row-", ""),
  );
