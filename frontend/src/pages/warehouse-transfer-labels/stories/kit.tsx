import { within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { clearSettings } from "../../../features/labels/settings";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { drawn } from "../../../lib/drawnStory";
import { WarehouseTransferLabelsPage } from "../index";

// WHAT EVERY STORY FILE OF THE TRANSFERS' LABEL PAGE SHARES — `../index.stories.tsx` is what the page leads with (Default,
// Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen). Each file keeps its own `title`
// literal — Storybook reads it statically — and spreads the rest from here.
//
// CETAK LABEL FOR TRANSFERS (an-incoming-transfer-prints-its-labels) — printed by Gudang Cabang (14), where 603 is on its
// way, 604 at the door and 605 counted in. What the page does for a restock's labels as for a transfer's is pinned by
// *Pages/Warehouse/Inventories/Restock/Labels*.

export const labelsAt = (ids: string) =>
  routedPage(
    [
      { path: "/inventories/transfer/labels", element: <WarehouseTransferLabelsPage /> },
      marker("/inventories/transfer", "at-transfers"),
      marker("/inventories/transfer/:transferId", "at-transfer-detail"),
    ],
    `/inventories/transfer/labels?ids=${ids}`,
  );

const At = labelsAt("605,604");

/** Everything in a file's meta but its title. */
export const LABELS_META = {
  component: At,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    clearSettings();
    asTeam(14n)();
    asRole(Role.WAREHOUSE_STAFF)();
    return () => clearSettings();
  },
};

/**
 * The page, once its labels are on screen. Waited with `drawn` (#484, #507): a `findBy…` that misses dumps the whole
 * page into its error on every DOM change, and the labels page — a QR code on every label — is the step every story
 * here waits on.
 */
export async function sheet(canvasElement: HTMLElement) {
  await drawn(canvasElement, "labels-sheet");
  return within(canvasElement);
}
