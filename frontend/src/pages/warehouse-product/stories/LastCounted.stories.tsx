import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { productHistoryForStory, productPlacesForStory } from "../../../../.storybook/batchStub";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { MovementKind } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatUnixDate, formatUnixDateShort } from "../../../lib/datetime";
import { AtBeras, BERAS, besideTheSidebarOnADesktop, loaded, tr } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// LAST COUNTED — docs/acceptances/inventory/adjustment.md's `frontend` given 2, as the given's `warehouse:owner`
// (backlog #196). Gudang Pusat's (11) Beras (74) stands for `Product 1`, A-01-1 (41) for `Rack 1`. A recount that
// matches the book moves nothing but writes the rack's ADJUST movement (inventory_mutations.PostRecount: "exact: a rack
// row of 0, so the rack reads as counted"); the page's *Terakhir dihitung* figure is ProductStockSummary's last count —
// a recount's rack row or a finished stock count, the list's rule (#446) — which batchStub reads off the story's ADJUST
// row (and A-01-1's own count, 3 days ago).
//
// The count is stored in UTC: a recount at 00:01 WIB is the day before in UTC. The page reads Jakarta's day
// (a-table-date-is-short-and-every-time-is-wib, backlog #226), so this story recounts at 00:01 WIB today and reads
// Jakarta's today — on the figure (its short day) and in Info (the full date and time).

const meta = {
  title: "Pages/Warehouse/Products/Detail/LastCounted",
  component: AtBeras,
  parameters: { signedIn: true, dataRouter: true },
  decorators: [besideTheSidebarOnADesktop],
  globals: testsAt("desktop1440"),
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
    productHistoryForStory(BERAS, [
      { id: 971n, kind: MovementKind.ADJUST, delta: 0n, balance: 5n, rackId: 41n, batchId: 0n, actorUserId: 61n, minutesAgo: minutesSinceJakartaMidnight() },
      { id: 970n, kind: MovementKind.RECEIVE, delta: 5n, balance: 5n, rackId: 41n, batchId: 7n, actorUserId: 61n, minutesAgo: 3 * 24 * 60 },
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const now = BigInt(Math.floor(Date.now() / 1000));

    // The figure: Jakarta's today in a table's short form, fresh, said as today.
    const figure = canvas.getByTestId("warehouse-product-last-opname");
    await waitFor(() => expect(figure).toHaveTextContent(formatUnixDateShort(now)), { timeout: 5000 });
    await expect(figure).toHaveAttribute("data-state", "fresh");
    await expect(canvas.getByTestId("wp-figure-counted")).toHaveTextContent(tr("warehouseProduct.figure.countedToday"));
    // Info: the full date and time — Jakarta's today's date half, never the raw UTC stamp.
    const full = canvas.getByTestId("warehouse-product-last-opname-full");
    await expect(full).toHaveTextContent(formatUnixDate(now));
    await expect(full).not.toHaveTextContent(/\dT\d/);
  },
};
