import { expect, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { OpnameSessionDetailPage } from "../index";

// WHAT EVERY STORY FILE OF THE COUNT'S WATCH PAGE SHARES — the page's stories are split by the part of the screen they are
// about (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder
// one file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest here.
//
// The counts (.storybook/opnameFixtures.ts). #15, Gudang Pusat (11), mid-count: Beras counted by Budi on two racks — short
// 2 on A-01-1 (broken 1, lost 1) and over 1 on A-01-2, each with its reason; Gula matches; Minyak is not counted; Tepung is
// revealed short, its reasons still to write; Minyak Karton is a row at 0. #12, the same warehouse, is finalized. #21,
// Gudang Cabang (14), has every row counted.

export function routedAt(sessionId: bigint) {
  return routedPage(
    [
      { path: "/inventories/opname/sessions/:sessionId", element: <OpnameSessionDetailPage /> },
      marker("/inventories/opname/sessions", "at-sessions"),
      marker("/inventories/opname/sessions/:sessionId/count", "at-session-count"),
      marker("/inventories/opname/sessions/:sessionId/finalize", "at-session-finalize"),
      marker("/inventories/products/:productId", "at-product"),
    ],
    `/inventories/opname/sessions/${sessionId}`,
  );
}

export const At15 = routedAt(15n);
export const At12 = routedAt(12n);
export const At21 = routedAt(21n);
// Opened from the list's Aktif tab — the back goes there (a-form-returns-where-it-was-opened).
export const FromTheList = routedPage(
  [
    { path: "/inventories/opname/sessions/:sessionId", element: <OpnameSessionDetailPage /> },
    { path: "/inventories/opname/sessions", element: <LocationProbe /> },
  ],
  { pathname: "/inventories/opname/sessions/15", state: { from: "/inventories/opname/sessions?status=active" } },
);

/** Everything in a file's meta but its title. */
export const OPNAME_DETAIL_META = {
  component: At15,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
};

/** The page, its rows read. */
export async function loaded(canvasElement: HTMLElement, rowId = "1501") {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.queryByTestId(`opname-row-${rowId}`)).not.toBeNull(), { timeout: 5000 });
  return canvas;
}
