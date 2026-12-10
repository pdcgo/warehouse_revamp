import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { productHistoryForStory, productPlacesForStory } from "../../../../.storybook/batchStub";
import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { MovementKind } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatUnixDate } from "../../../lib/datetime";
import { WarehouseProductPage } from "../index";

// LAST COUNTED — docs/acceptances/inventory/adjustment.md's `frontend` given 2, as the given's `warehouse:owner`
// (backlog #196). Gudang Pusat's (11) Beras (74) stands for `Product 1`, A-01-1 (41) for `Rack 1`. A recount that
// matches the book moves nothing but writes the rack's ADJUST movement (inventory_mutations.PostRecount: "exact: a rack
// row of 0, so the rack reads as counted"); the page's *Last counted* is the newest ADJUST movement StockHistory answers
// (useWarehouseProduct). The stub's StockAdjust records no movement, so the story serves the one the recount wrote.
//
// The movement's `createdAt` is RFC3339 in UTC (ledger_history.go): a recount at 00:01 WIB is the day before in UTC. The
// page formats it as Jakarta's date and time (a-table-date-is-short-and-every-time-is-wib, backlog #226), so this story
// recounts at 00:01 WIB today and reads Jakarta's today — the raw UTC string read yesterday.

const Routed = routedPage(
  [{ path: "/inventories/products/:productId", element: <WarehouseProductPage /> }, marker("/inventories/products", "at-products")],
  "/inventories/products/74",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Products/Detail/LastCounted",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_OWNER)();
    productPlacesForStory({ "74": [[41n, 5n]] });
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Minutes since 00:01 today, Jakarta time. */
function minutesSinceJakartaMidnight(): number {
  const wib = new Date(Date.now() + 7 * 3600_000);
  const midnightUtc = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()) - 7 * 3600_000;
  return Math.max(0, Math.floor((Date.now() - (midnightUtc + 60_000)) / 60_000));
}

/**
 * adjustment.md 2 — `warehouse:owner` wants to correct the stock on a rack (Rack 1 · Product 1 5 in system · counted 5)
 * → last stock-take of Product 1 shows today.
 */
export const Adjustment2LastCountedShowsToday: Story = {
  name: "adjustment.md 2 — last counted shows today",
  beforeEach: () => {
    productHistoryForStory(74n, [
      { id: 971n, kind: MovementKind.ADJUST, delta: 0n, balance: 5n, rackId: 41n, batchId: 0n, actorUserId: 61n, minutesAgo: minutesSinceJakartaMidnight() },
      { id: 970n, kind: MovementKind.RECEIVE, delta: 5n, balance: 5n, rackId: 41n, batchId: 7n, actorUserId: 61n, minutesAgo: 3 * 24 * 60 },
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("warehouse-product-page", {}, { timeout: 5000 });

    // Jakarta's today in the app's full date form — the date half of the stat's date and time.
    const today = formatUnixDate(BigInt(Math.floor(Date.now() / 1000)));

    await waitFor(() => expect(canvas.getByTestId("warehouse-product-last-opname")).toHaveTextContent(today), {
      timeout: 5000,
    });
  },
};
