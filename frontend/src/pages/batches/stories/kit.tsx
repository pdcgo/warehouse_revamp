import { Text } from "@chakra-ui/react";
import { useLocation, useParams } from "react-router-dom";
import { within } from "storybook/test";

import { MID_YEAR, moveTheClock } from "../../../../.storybook/heldClock";
import { LocationProbe, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { cameFrom } from "../../../lib/cameFrom";
import { BatchesPage } from "../index";

// WHAT EVERY BATCH-LIST STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder one
// file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// THE BATCH LIST — Gudang Pusat's (11) batches, read by its crew (batchStub.ts): six of them, newest first — a return
// of Kopi (9101, order 106's), restock 503's Beras (5031, expiring in 20 days) and Teh (5032), restock 507's Teh, all used (5071,
// Habis), and restock 398's Kopi (3982, expiring in 9 days) and Gula (3981, expired 3 days ago).
//
// TODAY IS HELD (#393) — on MID_YEAR (10:00 WIB, 15 Jun 2026, `.storybook/heldClock`), ticking on from it: the stub dates
// every batch from the clock it reads (batchStub's `daysFromNow`), so the rows and the page agree on today, and every
// day the stories read is the same on any real day — on the real clock 5031's 20 days read *1 Jan* from 12 Dec 2026
// (*1 Jan 2027* under the old year line, #393 — since #397 a day carries its year only past 6 months).
// The two *Expiry* stories of another year (./Rows.stories.tsx) hold a day of their own. Every file spreading
// BATCHES_META holds it; *Expiry report* keeps its own meta and the real clock, as before the split.

/** An order's warehouse page, saying which order and where it was opened from (its Back). */
function AtWarehouseOrder() {
  const { orderId } = useParams();
  const from = cameFrom(useLocation());

  return (
    <Text data-testid="at-warehouse-order" data-order-id={orderId} data-from={from ?? ""}>
      at-warehouse-order
    </Text>
  );
}

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const Routed = routedPage(
  [
    { path: "/inventories/batches", element: <BatchesPage /> },
    { path: "/inventories/batches/:batchId", element: <LocationProbe /> },
    { path: "/inventories/restock/:requestId", element: <Text data-testid="at-restock-detail">at-restock-detail</Text> },
    { path: "/warehouse-orders/:orderId/detail", element: <AtWarehouseOrder /> },
  ],
  "/inventories/batches",
);

/** Everything in a file's meta but its title. */
export const BATCHES_META = {
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    const realClock = moveTheClock(MID_YEAR);
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();

    return realClock;
  },
};

/** The list, its first rows read. */
export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("batches-row-5031", {}, { timeout: 4000 });
  return canvas;
}
