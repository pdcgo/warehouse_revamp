import { within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { restockFixture } from "../../../../.storybook/restockFixtures";
import { resetRestockStub } from "../../../../.storybook/restockStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { RestockAcceptPage } from "../index";

// WHAT EVERY RESTOCK-ACCEPT STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder one
// file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// ⚠ PROTOTYPE for implementation_analysis — the restock rewrite (docs/business/inventory/restock_decision.md).
//
// The warehouse counts the box in (any-warehouse-member-counts-what-arrived): per line it types what is in the box and
// how many of those are broken; good and missing are worked out; the good units go onto placements; the courier's
// charge at the door is one amount with a note. The stub plays the accept handler's rules (restockStub.ts).
//
// Gudang Pusat (11), as WAREHOUSE STAFF — any member of the warehouse counts. Restock 502 has ARRIVED and its coffee
// line was edited 10 → 12 by the selling team, with a note; 501 is still ONGOING; 503 is already ACCEPTED.
//
// ⚠ THE RUNNER'S CANVAS IS PHONE-WIDTH, so Terima is the header's icon there (a-phone-header-action-is-an-icon) and a
// labelled button on a desktop — both carry the test id `accept-submit`.

// WHAT A PERSON DOES ON THE BOX — typing a count, picking a rack, the notes, the charge, Terima — is shared with the stock
// transfer's accept page, which draws the same body.
export * from "../../../features/receiving/storyReceiving";

export const ARRIVED = restockFixture(502n);
export const COFFEE = ARRIVED.items[0]!; // 12 ordered — "extra stock"
export const RICE = ARRIVED.items[1]!; // 5 ordered

/** The routes every story mounts: the page, and markers for where its ways out land. */
function routes() {
  return [
    { path: "/inventories/restock/:requestId/accept", element: <RestockAcceptPage /> },
    marker("/inventories/restock/:requestId", "at-restock-detail"),
    marker("/inventories/restock", "at-restock-list"),
  ];
}

export function routedAt(requestId: bigint) {
  return routedPage(routes(), `/inventories/restock/${requestId}/accept`);
}

/** The page opened by a screen that recorded itself in the navigation's state (lib/cameFrom). */
export function routedFrom(requestId: bigint, from: string) {
  return routedPage(routes(), { pathname: `/inventories/restock/${requestId}/accept`, state: { from } });
}

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const AtArrived = routedAt(502n);
export const AtOngoing = routedAt(501n);
export const AtAccepted = routedAt(503n);

/** Everything in a file's meta but its title. */
export const ACCEPT_META = {
  component: AtArrived,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
};

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("restock-accept-page", {}, { timeout: 4000 });
  return canvas;
}

/** The slip Tandai Tiba kept with 502's charge, in `arrivedWithACharge`. */
export const TIBA_SLIP = "doc-tiba-slip";

// TERIMA STARTS FROM THE CHARGE NOTED AT TIBA (terima-starts-from-the-charge-noted-at-tiba,
// the-courier-charge-is-noted-at-tiba-and-final-at-terima) — 502 as Tandai Tiba left it: Rp 15.000, its note and its
// slip, kept on the restock. Given on the fixture (502 is already arrived), and put back after.
export function arrivedWithACharge() {
  const saved = {
    cost: ARRIVED.warehouseAdditionalCost,
    note: ARRIVED.warehouseAdditionalCostNote,
    file: ARRIVED.warehouseAdditionalCostFile,
  };
  ARRIVED.warehouseAdditionalCost = 15000;
  ARRIVED.warehouseAdditionalCostNote = "Biaya COD";
  ARRIVED.warehouseAdditionalCostFile = TIBA_SLIP;
  resetRestockStub();

  return () => {
    ARRIVED.warehouseAdditionalCost = saved.cost;
    ARRIVED.warehouseAdditionalCostNote = saved.note;
    ARRIVED.warehouseAdditionalCostFile = saved.file;
    resetRestockStub();
  };
}
