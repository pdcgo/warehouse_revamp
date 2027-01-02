import { within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { SellingBatchDetailPage } from "../index";

// WHAT THE STORY FILES OF A SELLING TEAM'S BATCH PAGE SHARE (the-selling-team-has-a-batch-list) — `../index.stories.tsx` is
// what the page leads with (Default, Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen).
// Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// Toko Anggrek's (team 15) batch 7001, read by its Owner (productStub.ts): Minyak Goreng Sawit 2L — Satuan (700), in Gudang
// Pusat, accepted by Dewi Lestari — 60 arrived, 30 picked, 30 ready @ Rp 45.700 (Rp 1.371.000; arrived Rp 2.742.000). Its
// Riwayat: the receive and the pick — the product's third batch in Gudang Pusat, 7003, is not this batch's.

const routes = [
  { path: "/products/batches/:batchId", element: <SellingBatchDetailPage /> },
  marker("/products/batches", "at-selling-batches"),
  marker("/inventories/restock/:requestId", "at-restock-detail"),
  marker("/orders/:orderId", "at-order"),
];

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const Routed = routedPage(routes, "/products/batches/7001?product=700");
export const WithoutItsProduct = routedPage(routes, "/products/batches/7001");

/** Everything in a file's meta but its title: Toko Anggrek's batch, read by its Owner. */
export const SELLING_BATCH_DETAIL_META = {
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(15n)();
    asRole(Role.SELLING_OWNER)();
  },
};

/** The page, its batch read. */
export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("selling-batch-detail-page", {}, { timeout: 5000 });
  return canvas;
}
