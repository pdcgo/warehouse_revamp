import { within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { OpnameFinalizePage } from "../index";

// WHAT EVERY STORY FILE OF THE FINALIZE PAGE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder one file
// per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest here.
//
// Count #21 at Gudang Cabang (14), every row counted by Budi and Eko — so the person signed in may finalize it
// (.storybook/opnameFixtures.ts):
//   Beras (74)    book 8, sellable 7, broken 1 → the rest 0: broken 1 posts from batch #51 @ 62.000, the racks moved
//   Minyak (700)  short 3 → lost 2 @ 30.000 (#31) + 1 @ 32.000 (#34), oldest first
//   Tepung (702)  over 2 → claims the old loss #88 back into #29 @ 14.000, then mints 1 at the newest price, 15.000
//   Gula (73)     matches — not listed
// The warehouse owes 62.000 + 60.000 + 32.000 = Rp 154.000. #20, the same warehouse, is finalized; #15, Gudang Pusat (11),
// is still being counted, and #13 there is cancelled.

export const routedAt = (sessionId: bigint) =>
  routedPage(
    [
      { path: "/inventories/opname/sessions/:sessionId/finalize", element: <OpnameFinalizePage /> },
      marker("/inventories/opname/sessions/:sessionId", "at-session-detail"),
      marker("/inventories/products/:productId", "at-product"),
    ],
    `/inventories/opname/sessions/${sessionId}/finalize`,
  );

export const At21 = routedAt(21n);

/** Everything in a file's meta but its title. */
export const OPNAME_FINALIZE_META = {
  component: At21,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(14n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
};

/** The page, its preview read. */
export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("opname-finalize-summary", {}, { timeout: 5000 });
  return canvas;
}
