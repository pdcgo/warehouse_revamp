import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, marker, markerWithSearch, routedPage } from "../../../../.storybook/pageStory";
import { opnameNoActiveSession } from "../../../../.storybook/opnameStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { OpnameSessionsPage } from "../index";

// WHAT EVERY STORY FILE OF THE COUNTS' LIST SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder one file
// per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest here.
//
// The counts (.storybook/opnameFixtures.ts). Gudang Pusat (11) runs #15 — every rack, 3 of its 6 rows counted — and has #13
// cancelled, #12 and #9 finished. Gudang Cabang (14) runs #21, one rack, and has none cancelled.

export const routedAt = (entry: string) =>
  routedPage(
    [
      { path: "/inventories/opname/sessions", element: <OpnameSessionsPage /> },
      marker("/inventories/opname/sessions/:sessionId", "at-session-detail"),
      markerWithSearch("/inventories/opname/sessions/:sessionId/count", "at-session-count"),
    ],
    entry,
  );

export const Routed = routedAt("/inventories/opname/sessions");

/** Everything in a file's meta but its title. */
export const OPNAME_LIST_META = {
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
};

/** The page, its counts read. */
export async function loaded(canvasElement: HTMLElement, rowId = "15") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`opname-session-row-${rowId}`, {}, { timeout: 5000 });
  return canvas;
}

/** A `beforeEach`: nothing is being counted at Gudang Pusat, so a new count can start. */
export const nothingActive = (role: Role) => () => {
  asTeam(11n)();
  asRole(role)();
  opnameNoActiveSession();
};

/** New Count, pressed: its dialog, open. */
export async function newCount(canvasElement: HTMLElement) {
  const canvas = await loaded(canvasElement);
  await userEvent.click(canvas.getByTestId("opname-new-session"));
  const dialog = await screen.findByTestId("opname-new-session-dialog");
  await waitFor(() => expect(dialog).toBeVisible());
  return { canvas, dialog: within(dialog), content: dialog };
}
