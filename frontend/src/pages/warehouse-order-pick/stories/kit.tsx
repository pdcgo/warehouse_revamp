import { useLocation } from "react-router-dom";
import { Text } from "@chakra-ui/react";
import { within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { withOrderStatus } from "../../../../.storybook/sessionScenario";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { cameFrom } from "../../../lib/cameFrom";
import { userEvent } from "../../../lib/userEventStory";
import { WarehouseOrderPickPage } from "../index";

// WHAT EVERY STORY FILE OF THE PICK PAGE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with, this folder one
// file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// GUDANG PUSAT (11), read by its crew. The orders (.storybook/fixtures.ts, bulkPickStub.ts):
//   101  read Pengambilan here (WITH_101_CONFIRMED) — Kaos Polos Hitam ×2 off A-01-1 and A-01-2, Kaos Polos Putih ×1
//        unplaced, Topi Rajut ×1 with no recorded rack
//   102  Perlu konfirmasi — picked like the rest, and confirmed on the way (picked-stands-between-confirmed-and-packed)
//   103  Pengambilan — Kaos Polos Hitam ×1 off B-02-1
//   104  Pengambilan — Kaos Polos Hitam ×1 off B-02-1
//   106  Sudah diserahkan — Beras Pandan Wangi, the one product with a picture (read Pengambilan where a story needs it)
//   107  Gudang Cabang's (14) — not this building's
// So 101 + 103 + 104 is one walk: Kaos Polos Hitam 4 (A-01-1 ×1, A-01-2 ×1, B-02-1 ×2), Kaos Polos Putih 1 (unplaced),
// Topi Rajut 1 (no rack) — 6 items, 3 products, 3 orders, 3 racks, 2 items with no rack.

/** The order's page, saying which order and where it was opened from (its Back). */
function AtOrderPage() {
  const location = useLocation();

  return (
    <Text data-testid="at-order-page" data-path={location.pathname} data-from={cameFrom(location) ?? ""}>
      at-order-page
    </Text>
  );
}

export function routes() {
  return [
    { path: "/warehouse-orders/pick", element: <WarehouseOrderPickPage /> },
    { path: "/warehouse-orders/:orderId", element: <WarehouseOrderPickPage /> },
    { path: "/warehouse-orders/:orderId/detail", element: <AtOrderPage /> },
    marker("/warehouse-orders", "at-warehouse-orders"),
  ];
}

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const AtThree = routedPage(routes(), "/warehouse-orders/pick?ids=101,103,104");
export const At103 = routedPage(routes(), "/warehouse-orders/103");
export const At106 = routedPage(routes(), "/warehouse-orders/106");
export const AtWithPending = routedPage(routes(), "/warehouse-orders/pick?ids=103,102");
export const AtPendingOnly = routedPage(routes(), "/warehouse-orders/pick?ids=102");
export const AtElsewhere = routedPage(routes(), "/warehouse-orders/pick?ids=107");
export const AtNone = routedPage(routes(), "/warehouse-orders/pick");

/** 101 read Pengambilan, so it is picked with 103 and 104. */
export const WITH_101_CONFIRMED = withOrderStatus(101n, OrderStatus.PROCESSED);

/** Everything in a file's meta but its title. */
export const PICK_META = {
  component: AtThree,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    WITH_101_CONFIRMED();
  },
};

/** The page, its orders read. */
export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("pick-order-page", {}, { timeout: 4000 });
  return canvas;
}

/**
 * What a handheld scanner does — types the code in a burst and presses Enter — with nothing focused first.
 * `delay: null` — no timer between keys: the page drops keys further apart than a scanner's (useScannerEvents'
 * SCAN_GAP_MS, 100 ms), and the default 0 ms timer per key can come that late while the test browser is busy (#402).
 */
export async function scan(code: string) {
  await userEvent.keyboard(`${code}{Enter}`, { delay: null });
}
