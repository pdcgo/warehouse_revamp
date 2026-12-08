import { Text } from "@chakra-ui/react";
import { within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { transferLogByForStory, transferRaisedByForStory } from "../../../../.storybook/warehouseTransferStub";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { WarehouseTransferWarehousePage } from "../index";

// WHAT EVERY TRANSFER-WAREHOUSE STORY FILE SHARES — the page's stories are split by the part of the screen they are
// about (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with (Default,
// Mobile), this folder one file per part. Each file keeps its own `title` literal — Storybook reads it statically — and
// spreads the rest from here.
//
// The warehouse transfer decisions (docs/business/inventory/warehouse_transfer_decision.md). Gudang Pusat (11) is A for
// 601–607 and 609 (two owners: Toko Melati and Toko Kenanga), and B for 608, which runs the other way. Its crew reads the
// two directions as two jobs, and sees no values — two menu lines, two paths
// (a-warehouses-incoming-transfers-are-their-own-line), each under its group's (a-route-follows-its-menu-group):
// Transfer Keluar at /outbound/transfer, Transfer Masuk at /inbound/transfer — and a row opens its transfer under the same
// side's path (the inbound page's marker says so too, `at-transfer-detail-inbound`).

/** The page at a URL, with the location under it (hidden) so a story can read what the URL carries. */
export function warehouseAt(entry: string) {
  return routedPage(
    [
      {
        path: "/outbound/transfer",
        element: <><WarehouseTransferWarehousePage direction="outgoing" /><LocationProbe hidden /></>,
      },
      {
        path: "/inbound/transfer",
        element: <><WarehouseTransferWarehousePage direction="incoming" /><LocationProbe hidden /></>,
      },
      marker("/outbound/transfer/:transferId", "at-transfer-detail"),
      {
        path: "/inbound/transfer/:transferId",
        element: (
          <>
            <Text data-testid="at-transfer-detail">at-transfer-detail</Text>
            <Text data-testid="at-transfer-detail-inbound">at-transfer-detail-inbound</Text>
          </>
        ),
      },
      marker("/inbound/transfer/:transferId/accept", "at-transfer-accept"),
    ],
    entry,
  );
}

export const Routed = warehouseAt("/outbound/transfer");
/** Transfer Masuk — the transfers coming to Gudang Pusat (608). */
export const AtIncoming = warehouseAt("/inbound/transfer");

/** Everything in a file's meta but its title. */
export const WAREHOUSE_META = {
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
};

export async function loaded(canvasElement: HTMLElement, first = "transfer-row-601") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(first, {}, { timeout: 4000 });
  return canvas;
}

// OPENED BY ROOT FROM OUTSIDE (an-override-shows-a-platform-badge): Fajar, a Root, opened 601 inside Toko Melati, which
// he is not in — read from the create's trail row.
export const openedByRoot = () => {
  transferRaisedByForStory(601n, 66n);
  transferLogByForStory(601n, 1n, 66n, true);
};
