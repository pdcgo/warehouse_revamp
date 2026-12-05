import { within } from "storybook/test";

import { LocationProbe, asTeam, marker, markerWithSearch, routedPage } from "../../../../.storybook/pageStory";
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
    marker("/outbound/warehouse-orders/:orderId/accept-return", "at-return-accept"),
    { path: "/outbound/warehouse-orders/print", element: <LocationProbe /> },
  ];
}

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const At101 = routedPage(routes(), "/outbound/warehouse-orders/101/detail");
export const At102 = routedPage(routes(), "/outbound/warehouse-orders/102/detail");
export const At103 = routedPage(routes(), "/outbound/warehouse-orders/103/detail");
export const At106 = routedPage(routes(), "/outbound/warehouse-orders/106/detail");
export const AtElsewhere = routedPage(routes(), "/outbound/warehouse-orders/107/detail");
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

/** The page, its order read. */
export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("warehouse-order-page", {}, { timeout: 4000 });
  return canvas;
}
