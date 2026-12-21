import { within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { WarehouseTransferPickPage } from "../index";

// WHAT EVERY STORY FILE OF THE TRANSFERS' PICK LIST SHARES — `../index.stories.tsx` is what the page leads with (Default,
// Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps its own `title`
// literal — Storybook reads it statically — and spreads the rest from here.
//
// THE TRANSFERS' PICK LIST (the-transfers-are-picked-on-the-orders-page), read by Gudang Pusat's crew (11) — the two
// transfers just opened, and one already processed:
//   601  Beras 10 off two racks, Kopi 6   to Gudang Cabang, Toko Melati's
//   609  Gula 8                           to Gudang Cabang, Toko Kenanga's
//   602  Processed — listed, left out of the walk
//
// What the page does for an order's pick as for a transfer's (the count, the states, the sticky bar) is pinned by
// *Pages/Warehouse/Orders/Pick*; here is what a transfer makes different.

export function pickAt(query: string) {
  return routedPage(
    [
      { path: "/inventories/transfer/pick", element: <WarehouseTransferPickPage /> },
      marker("/inventories/transfer", "at-transfers"),
      marker("/inventories/transfer/:transferId", "at-transfer-detail"),
    ],
    `/inventories/transfer/pick${query}`,
  );
}

const At = pickAt("?ids=601,609,602");

/** Everything in a file's meta but its title. */
export const PICK_META = {
  component: At,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
};

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("pick-order-page", {}, { timeout: 5000 });
  return canvas;
}
