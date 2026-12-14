import { Text } from "@chakra-ui/react";
import { useLocation, useParams } from "react-router-dom";
import { within } from "storybook/test";

import { MID_YEAR, moveTheClock } from "../../../../.storybook/heldClock";
import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { cameFrom } from "../../../lib/cameFrom";
import { BatchDetailPage } from "../index";

// WHAT EVERY BATCH-DETAIL STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder one
// file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// ONE BATCH — Gudang Pusat's (11), read by its crew (batchStub.ts). 5031 is restock 503's Beras: 10 arrived, 2 broken,
// 1 missing, 7 ready, put on A-01-1 (5) and B-02-1 (2), expiring in 20 days. 9101 is a return of Kopi — order 106's.
// 5071 is Teh, all used.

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

function routes() {
  return [
    { path: "/inventories/batches/:batchId", element: <BatchDetailPage /> },
    marker("/inventories/batches", "at-batch-list"),
    marker("/inventories/restock/:requestId", "at-restock-detail"),
    { path: "/warehouse-orders/:orderId/detail", element: <AtWarehouseOrder /> },
  ];
}

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const At5031 = routedPage(routes(), "/inventories/batches/5031");
export const At9101 = routedPage(routes(), "/inventories/batches/9101");
export const At5032 = routedPage(routes(), "/inventories/batches/5032");
export const At404 = routedPage(routes(), "/inventories/batches/4040");
export const FromTheList = routedPage(
  [
    { path: "/inventories/batches/:batchId", element: <BatchDetailPage /> },
    { path: "/inventories/batches", element: <LocationProbe /> },
  ],
  { pathname: "/inventories/batches/5031", state: { from: "/inventories/batches?q=beras" } },
);

/** Everything in a file's meta but its title. */
export const BATCH_DETAIL_META = {
  component: At5031,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  // TODAY IS HELD (#393) — on MID_YEAR (10:00 WIB, 15 Jun 2026, `.storybook/heldClock`), ticking on from it. The stub
  // dates the batch, its last counts and its history from the clock it reads (batchStub's `daysFromNow`), so every date
  // on the page reads the same on any real day: under the old year line, from 1 Jan the last count three days ago read
  // *30 Dec 2026* and the arrival six days ago *27 Dec 2026 10:00*, and Placement and Default went red (the year only
  // past 6 months since #397).
  beforeEach: () => {
    const realClock = moveTheClock(MID_YEAR);
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();

    return realClock;
  },
};

/** The page, its batch read. */
export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("batch-detail-page", {}, { timeout: 4000 });
  return canvas;
}
