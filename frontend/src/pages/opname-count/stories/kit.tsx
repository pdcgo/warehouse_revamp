import { within } from "storybook/test";

import { LocationProbe, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { OpnameCountPage } from "../index";

// WHAT EVERY STORY FILE OF THE COUNTING PAGE SHARES — the page's stories are split by the part of the screen they are
// about (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder
// one file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest here.
//
// Count #15 at Gudang Pusat (.storybook/opnameFixtures.ts), as STAFF. Rak A-01-1 (41) holds Beras (1501, counted by Budi),
// Minyak (1504, not counted — book 6) and Tepung (1505, revealed short 2 — book 4, counted 2); A-01-2 (42) holds Beras,
// Gula and a row at 0; B-02-1 (43) holds nothing, and an `all` count lists it anyway. #21, Gudang Cabang (14), has every
// row counted; #12 is finalized.

export const routedAt = (entry: string) =>
  routedPage([{ path: "/inventories/opname/sessions/:sessionId/count", element: <OpnameCountPage /> }], entry);

export const Racks = routedAt("/inventories/opname/sessions/15/count");
export const RackA1 = routedAt("/inventories/opname/sessions/15/count?rack=41");
export const RackB1 = routedAt("/inventories/opname/sessions/15/count?rack=43");
export const RackDone = routedAt("/inventories/opname/sessions/21/count?rack=44");
export const Closed = routedAt("/inventories/opname/sessions/12/count");
// Opened from the list's Aktif tab — the back goes there (a-form-returns-where-it-was-opened).
export const FromTheList = routedPage(
  [
    { path: "/inventories/opname/sessions/:sessionId/count", element: <OpnameCountPage /> },
    { path: "/inventories/opname/sessions", element: <LocationProbe /> },
  ],
  { pathname: "/inventories/opname/sessions/15/count", state: { from: "/inventories/opname/sessions?status=active" } },
);

/** Everything in a file's meta but its title. */
export const OPNAME_COUNT_META = {
  component: Racks,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
};

/** The page, once `testId` is on it — a rack's row, or a product's. */
export async function loaded(canvasElement: HTMLElement, testId = "opname-count-rack-41") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(testId, {}, { timeout: 5000 });
  return canvas;
}
