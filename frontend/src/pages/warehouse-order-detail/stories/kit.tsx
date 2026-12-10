import { within } from "storybook/test";

import { LocationProbe, asTeam, marker, markerWithSearch, routedPage } from "../../../../.storybook/pageStory";
import { statusChangeScenario, withOrdersInReturn } from "../../../../.storybook/sessionScenario";
import { OrderStatus, OrderTimelineFrom } from "../../../gen/warehouse/selling/v1/order_pb";
import { WarehouseOrderDetailPage } from "../index";

// WHAT EVERY STORY FILE OF THE WAREHOUSE'S ORDER PAGE SHARES — the page's stories are split by the part of the screen
// they are about (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` is what the page leads with,
// this folder one file per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads
// the rest from here.
//
// GUDANG PUSAT (11), read by its crew. The orders (.storybook/fixtures.ts):
//   101  Perlu konfirmasi, Toko Melati's on Melati Official — three lines: Kaos Polos Hitam ×2 off A-01-1 and A-01-2,
//        Kaos Polos Putih ×1 unplaced, Topi Rajut ×1 with no recorded rack; a note from each side; JNE, its label file,
//        an address; three tags
//   102  Perlu konfirmasi again — confirmed, then handed back with a reason
//   103  Dikonfirmasi — one line, no address
//   106  Sudah diserahkan
//   107  Gudang Cabang's (14) — not this building's

function routes() {
  return [
    { path: "/outbound/warehouse-orders/:orderId/detail", element: <WarehouseOrderDetailPage /> },
    marker("/outbound/warehouse-orders", "at-warehouse-orders"),
    markerWithSearch("/outbound/warehouse-orders/pick", "at-pick-page"),
    marker("/inbound/returns/:orderId/accept", "at-return-accept"),
    // A RETURN'S OWN ADDRESS (a-return-has-its-own-address) — this page as the return's; Back lands on Retur's list.
    { path: "/inbound/returns/:orderId", element: <WarehouseOrderDetailPage as="return" /> },
    marker("/inbound/returns", "at-returns"),
    { path: "/outbound/warehouse-orders/print", element: <LocationProbe /> },
  ];
}

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const At101 = routedPage(routes(), "/outbound/warehouse-orders/101/detail");
export const At102 = routedPage(routes(), "/outbound/warehouse-orders/102/detail");
export const At103 = routedPage(routes(), "/outbound/warehouse-orders/103/detail");
export const At106 = routedPage(routes(), "/outbound/warehouse-orders/106/detail");
export const AtElsewhere = routedPage(routes(), "/outbound/warehouse-orders/107/detail");
/** Order 101 at its return's own address, `/inbound/returns/101`. */
export const AtReturn101 = routedPage(routes(), "/inbound/returns/101");
/** Order 103 — not a return — asked at a return's address. */
export const AtReturn103 = routedPage(routes(), "/inbound/returns/103");
/** Opened from the list on its Dikonfirmasi tab — its Back goes there, filters and all. */
export const FromTheList = routedPage(
  [
    { path: "/outbound/warehouse-orders/:orderId/detail", element: <WarehouseOrderDetailPage /> },
    { path: "/outbound/warehouse-orders", element: <LocationProbe /> },
  ],
  { pathname: "/outbound/warehouse-orders/101/detail", state: { from: "/outbound/warehouse-orders?step=confirm&q=melati" } },
);

/** Everything in a file's meta but its title. */
export const WAREHOUSE_ORDER_DETAIL_META = {
  component: At101,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: asTeam(11n),
};

// ORDER 101 AS A RETURN — the timeline rows a return is dated by (returnDates.ts): claimed back by the seller on 2 Dec,
// and, accepted, Terima Retur by Budi on 4 Dec. Shared by the Retur section's stories and the return's own page.
const CLAIMED = 1796176800n; // 2 Dec 2026, 09.00 in Jakarta
const ACCEPTED = 1796350320n; // 4 Dec 2026, 09.12 in Jakarta
const BUDI = 62n; // Budi Santoso

/** Order 101's timeline rows into return (and, accepted, out of it) — what Retur dates the return by. */
export function withReturnRows(accepted: boolean) {
  return () => {
    statusChangeScenario.logs = {
      "101": [
        { id: 980n, status: OrderStatus.RETURN, from: OrderTimelineFrom.SELLING, actorId: 61n, createdAtUnix: CLAIMED, forced: false },
        ...(accepted
          ? [
              {
                id: 981n,
                status: OrderStatus.RETURN_COMPLETED,
                from: OrderTimelineFrom.WAREHOUSE,
                actorId: BUDI,
                createdAtUnix: ACCEPTED,
                forced: false,
              },
            ]
          : []),
      ],
    };
  };
}

/** 101 back from the buyer, waiting for Terima Retur since 2 Dec — a `beforeEach`. */
export function aWaitingReturn() {
  asTeam(11n)();
  withOrdersInReturn(101n)();
  withReturnRows(false)();
}

/** The sections, in the page's order, as the nav lists them. */
export function navSections(canvasElement: HTMLElement) {
  const nav = within(canvasElement).getByTestId("section-nav");
  return [...nav.querySelectorAll<HTMLElement>("[data-section]")].map((el) => el.dataset.section);
}

/** The page, its order read. */
export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("warehouse-order-page", {}, { timeout: 4000 });
  return canvas;
}
