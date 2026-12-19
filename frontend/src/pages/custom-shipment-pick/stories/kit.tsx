import { within } from "storybook/test";

import { WAREHOUSE_META, warehouseAt } from "../../../features/customShipment/storyKit";

// WHAT EVERY STORY FILE OF THE PARCELS' PICK LIST SHARES — `../index.stories.tsx` is what the page leads with (Default,
// Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen).
//
//   801  sample, requested — 3 Beras on A-01-1      803  reship, requested — 4 broken Kecap, never on a rack
//   807  sample, requested                          808  sample, picked — listed, left out of the walk

export const pickAt = (ids: string) => warehouseAt(`/inventories/custom-shipments/pick${ids ? `?ids=${ids}` : ""}`);

/** Everything in a file's meta but its title: Gudang Pusat's Admin picking 801. */
export const PICK_META = { component: pickAt("801"), ...WAREHOUSE_META };

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("pick-order-page", {}, { timeout: 5000 });
  return canvas;
}
