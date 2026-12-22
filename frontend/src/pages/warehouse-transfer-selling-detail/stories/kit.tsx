import { within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { drawn } from "../../../lib/drawnStory";
import { WarehouseTransferSellingDetailPage } from "../index";

// WHAT EVERY TRANSFER-DETAIL STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with (Default, Mobile),
// this folder one file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads
// the rest from here.
//
// The warehouse transfer decisions (docs/business/inventory/warehouse_transfer_decision.md), on the Storybook stub, which
// plays the same rules as the server. One transfer as Toko Melati (12), its owner, reads it: 601 created, 602 process,
// 603 shipped, 605 accepted with problems; Toko Kenanga's 609 is not Toko Melati's.

/** The page at a transfer, with the list under its own path. Built ONCE, at module scope (pageStory.tsx). */
function routedAt(id: bigint) {
  return routedPage(
    [
      { path: "/inventories/transfer/:transferId", element: <WarehouseTransferSellingDetailPage /> },
      marker("/inventories/transfer", "at-transfer-list"),
    ],
    `/inventories/transfer/${id}`,
  );
}

export const At601 = routedAt(601n);
export const At602 = routedAt(602n);
export const At603 = routedAt(603n);
export const At605 = routedAt(605n);
export const At609 = routedAt(609n);

/** Everything in a file's meta but its title. No viewport: only Mobile sets one. */
export const DETAIL_META = {
  component: At601,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
};

/** The page, once drawn. */
export async function opened(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  return { canvas, page: within(await drawn(canvasElement, "transfer-detail-page")) };
}
