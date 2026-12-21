import { within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { transferFixture } from "../../../../.storybook/warehouseTransferFixtures";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { WarehouseTransferAcceptPage } from "../index";

// WHAT EVERY STORY FILE OF THE TRANSFER'S ACCEPT PAGE SHARES — `../index.stories.tsx` is what the page leads with
// (Default, Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps its own
// `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// The warehouse transfer decisions (docs/business/inventory/warehouse_transfer_decision.md). Gudang Pusat (11) counts in
// 608 — 3 Beras and 5 Teh shipped to it from Gudang Cabang — onto its racks A-01-1, A-01-2 and B-02-1. 605 was accepted by
// Gudang Cabang (14); 601 leaves Gudang Pusat.

// WHAT A PERSON DOES ON THE BOX — typing a count, picking a rack, the notes, the charge, Terima — is the restock accept
// page's: both draw the same body.
export * from "../../../features/receiving/storyReceiving";

export const COMING = transferFixture(608n);
export const BERAS = COMING.items[0]!; // 3 sent
export const TEH = COMING.items[1]!; // 5 sent

/** The routes every story mounts: the page, and markers for where its ways out land. */
function routes() {
  return [
    { path: "/inventories/transfer/:transferId/accept", element: <WarehouseTransferAcceptPage /> },
    marker("/inventories/transfer/:transferId", "at-transfer-detail"),
    marker("/inventories/transfer", "at-transfer-list"),
  ];
}

export function routedAt(id: bigint) {
  return routedPage(routes(), `/inventories/transfer/${id}/accept`);
}

/** The page opened by a screen that recorded itself in the navigation's state (lib/cameFrom). */
export function routedFrom(id: bigint, from: string) {
  return routedPage(routes(), { pathname: `/inventories/transfer/${id}/accept`, state: { from } });
}

const At608 = routedAt(608n);

/** Everything in a file's meta but its title. */
export const ACCEPT_META = {
  component: At608,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
};

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("accept-page", {}, { timeout: 4000 });
  return canvas;
}
