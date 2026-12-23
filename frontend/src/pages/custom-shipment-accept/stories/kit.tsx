import { within } from "storybook/test";

import { WAREHOUSE_META, warehouseAt } from "../../../features/restockResolution/storyKit";

// WHAT EVERY STORY FILE OF THE CUSTOM SHIPMENT'S ACCEPT PAGE SHARES — `../index.stories.tsx` is what the page leads with
// (Default, Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps its own
// `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// TERIMA — the warehouse counts an inbound custom shipment in, on a page of its own (the restock's and the transfer's
// accept page, on the shared ReceiveBoxView), Gudang Pusat (11) through the stub transport.
//
//   902  a supplier's reshipping, at the door (Tiba) — 15 Gula Pasir 1kg, the courier's Rp 8.000 noted at Tiba
//   901  a supplier's reshipping, still on its way — counted in without being signed for

/** The accept page of one inbound parcel. */
export function acceptAt(id: number) {
  return warehouseAt(`/inventories/custom-shipments/in/${id}/accept`);
}

const Accept902 = acceptAt(902);

/** Everything in a file's meta but its title. */
export const ACCEPT_META = {
  component: Accept902,
  ...WAREHOUSE_META,
};

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("inbound-accept-page", {}, { timeout: 4000 });
  return canvas;
}
