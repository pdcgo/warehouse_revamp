import { within } from "storybook/test";

import { customShipmentWrites } from "../../../../.storybook/customShipmentScenario";
import { WAREHOUSE_META, warehouseAt } from "../../../features/customShipment/storyKit";

// WHAT EVERY STORY FILE OF THE WAREHOUSE'S PARCEL PAGE SHARES — `../index.stories.tsx` is what the page leads with
// (Default, Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen).
//
//   801  sample, requested, Gudang bayar — 3 Beras on A-01-1, a note from the team
//   803  reship, requested — 4 broken Kecap of restock 512, to CV Cahaya Abadi
//   808  sample, picked, Gudang bayar — the handover may type the cost
//   802  sample, picked, Kami bayar — the handover takes no cost
//   805  reship, handed over, Kami bayar — the team edited its cost while picked
//   806  ships from Gudang Cabang — not this warehouse's

export const parcelAt = (id: string) => warehouseAt(`/inventories/custom-shipments/${id}`);

/** Everything in a file's meta but its title: Gudang Pusat's Admin on 801. */
export const DETAIL_META = { component: parcelAt("801"), ...WAREHOUSE_META };

export async function opened(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("custom-shipment-warehouse-page", {}, { timeout: 4000 });
  return canvas;
}

export const writes = () => customShipmentWrites().map((c) => ({ rpc: c.rpc, ...c.req }));
