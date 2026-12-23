import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { RacksPage } from "../index";

// WHAT EVERY RACK LIST STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` holds Default and Mobile, this folder one file
// per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// The Racks page — the PLACEMENT LIST (the-racks-page-is-the-placement-list): the screen says Racks, the table is
// `placements`. Built against the real server; its stock column is new with the placement pass
// (a-rack-shows-its-stock-count-for-now). Gudang Pusat (11) as its Admin, who may create, edit and delete.
//
// The registry (rackStub.ts): A-01-1 holds 25 (three teams' goods), A-01-2 holds 9, B-02-1 is empty. Gudang Cabang's
// C-01-1 and C-01-2 never show here — a warehouse only ever sees its own racks.

export const Routed = routedPage(
  [
    { path: "/inventories/racks", element: <RacksPage /> },
    marker("/inventories/racks/:rackId", "at-rack-detail"),
  ],
  "/inventories/racks",
);

/** Everything in a file's meta but its title. */
export const RACKS_META = {
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
};

/** Clears a field and types into it, slowly enough for a controlled input. */
export async function typeInto(el: HTMLElement, value: string) {
  await userEvent.clear(el);
  await userEvent.type(el, value, { delay: 30 });
}
