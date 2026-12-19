import { asTeam, marker, markerWithSearch, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { WarehouseTransferWarehouseDetailPage } from "../index";

// WHAT EVERY STORY FILE OF A WAREHOUSE'S TRANSFER PAGE SHARES — `../index.stories.tsx` is what the page leads with (Default,
// Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps its own `title`
// literal — Storybook reads it statically — and spreads the rest from here.
//
// The warehouse transfer decisions (docs/business/inventory/warehouse_transfer_decision.md). One transfer as a WAREHOUSE
// reads it: Gudang Pusat (11) is A for 601–607, Gudang Cabang (14) is their B. Each story opens the transfer at
// /inventories/transfer/:id — the one path of a transfer, whichever side reads it (the-routes-are-back-under-inventories).

export function routedAt(id: bigint) {
  return routedPage(
    [
      { path: "/inventories/transfer/:transferId", element: <WarehouseTransferWarehouseDetailPage /> },
      markerWithSearch("/inventories/transfer", "at-transfer-list"),
      marker("/inventories/transfer/:transferId/accept", "at-transfer-accept"),
      markerWithSearch("/inventories/transfer/pick", "at-transfer-pick"),
      markerWithSearch("/inventories/transfer/labels", "at-transfer-labels"),
    ],
    `/inventories/transfer/${id}`,
  );
}

const At601 = routedAt(601n);

/** Everything in a file's meta but its title: 601, just created, read by its sender's staff. */
export const DETAIL_META = {
  component: At601,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
};
