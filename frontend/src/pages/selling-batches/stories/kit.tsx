import { Text } from "@chakra-ui/react";
import { useLocation, useParams } from "react-router-dom";
import { within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { cameFrom } from "../../../lib/cameFrom";
import { drawn } from "../../../lib/drawnStory";
import { SellingBatchesPage } from "../index";

// WHAT THE STORY FILES OF A SELLING TEAM'S BATCH LIST SHARE (the-selling-team-has-a-batch-list) — `../index.stories.tsx` is
// what the page leads with (Default, Mobile), this folder one file per part (stories-are-grouped-by-the-part-of-the-screen).
// Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// Toko Anggrek's (team 15) batches, read by its Owner (productStub.ts): 82 deliveries of its goods, Rp 59.576.190 ready, in
// Gudang Pusat (11) and Gudang Cabang (14) — 30 of them, Rp 17.039.920, in Gudang Cabang. Minyak Goreng's three (700): 7003
// Gudang Pusat 24 @ Rp 46.500, 7002 Gudang Cabang 25 @ Rp 47.200, 7001 Gudang Pusat 30 @ Rp 45.700 — the first two on page 1.

/** The batch's own page, saying which batch, the product it was read through, and where it was opened from (its Back). */
function AtBatch() {
  const { batchId } = useParams();
  const location = useLocation();
  const from = cameFrom(location);

  return (
    <Text data-testid="at-batch" data-batch-id={batchId} data-search={location.search} data-from={from ?? ""}>
      at-batch
    </Text>
  );
}

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const Routed = routedPage(
  [
    {
      path: "/products/batches",
      element: (
        <>
          {/* *Buat Batch*'s way, as the route passes it. */}
          <SellingBatchesPage createBatchTo="/products/batches/new" />
          <LocationProbe hidden />
        </>
      ),
    },
    marker("/products/batches/new", "at-create-batch"),
    { path: "/products/batches/:batchId", element: <AtBatch /> },
    { path: "/inventories/restock/:requestId", element: <Text data-testid="at-restock-detail">at-restock-detail</Text> },
  ],
  "/products/batches",
);

/** Everything in a file's meta but its title: Toko Anggrek's list, read by its Owner. */
export const SELLING_BATCHES_META = {
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(15n)();
    asRole(Role.SELLING_OWNER)();
  },
};

/** The list drawn — its newest batch's row there. */
export async function loaded(canvasElement: HTMLElement) {
  await drawn(canvasElement, "selling-batches-row-7003");
  return within(canvasElement);
}
