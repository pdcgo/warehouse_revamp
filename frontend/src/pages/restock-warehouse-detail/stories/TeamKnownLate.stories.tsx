import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { restockClient, userClient } from "../../../api/clients";
import { ByTeamType } from "../../../features/team/ByTeamType";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { RestockSellingDetailPage } from "../../restock-selling-detail";
import { RestockWarehouseDetailPage } from "../index";
import { WAREHOUSE_DETAIL_META, loaded } from "./kit";

// RESTOCK WAREHOUSE DETAIL — THE TEAM KNOWN LATE (#351): /inventories/restock/:requestId is two screens chosen by the
// current team's type (router.tsx, RestockDetailRoute — the same ByTeamType over the same two pages, mounted here as the
// route mounts them). Until the memberships answer there is no team, and "no team" read as "not a warehouse": the
// buying side's page mounted for a beat under a warehouse and said "pick a team" before the receiving page replaced it.
// Now nothing is drawn or asked until the team is known.

const Routed = routedPage(
  [
    {
      path: "/inventories/restock/:requestId",
      element: <ByTeamType warehouse={<RestockWarehouseDetailPage />} other={<RestockSellingDetailPage />} />,
    },
    marker("/inventories/restock/:requestId/accept", "at-restock-accept"),
    marker("/inventories/restock", "at-restock-list"),
  ],
  "/inventories/restock/503",
);

const meta = {
  title: "Pages/Inventory/Restock/RestockWarehouseDetail/TeamKnownLate",
  ...WAREHOUSE_DETAIL_META,
  component: Routed,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

let membershipsHeld: HeldRpc | undefined;

function holdMemberships() {
  membershipsHeld = holdRpc(userClient, "teamAccessList");
  // The restock's own read is only watched: it waits for the team either way.
  const request = spyOn(restockClient, "restockRequestDetail");

  return () => {
    membershipsHeld?.restore();
    request.mockRestore();
  };
}

/** While the memberships are held: they are asked, the restock is not, and neither page draws — not even its
 * "pick a team" line. */
async function nothingBeforeTheTeam(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(callsOf(userClient.teamAccessList)).toHaveLength(1), { timeout: 5000 });
  await expect(callsOf(restockClient.restockRequestDetail)).toHaveLength(0);
  await expect(canvas.queryByTestId("restock-detail-no-team")).toBeNull();
  await expect(canvas.queryByTestId("restock-detail-loading")).toBeNull();
  await expect(canvas.queryByTestId("restock-detail-page")).toBeNull();
}

/** A warehouse's load: nothing until its team is known, then the receiving page — its Broken and Missing columns. */
export const AWarehouseKnownLate: Story = {
  name: "A warehouse's detail",
  beforeEach: holdMemberships,
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("restock-detail-col-broken")).toBeVisible();
    await expect(canvas.queryByTestId("restock-detail-col-adjustment")).toBeNull();
    await expect(canvas.queryByTestId("restock-detail-no-team")).toBeNull();
  },
};

/** The same path for a selling team: nothing until its team is known, then the buying page — its Adjustment column. */
export const ASellingTeamKnownLate: Story = {
  name: "A selling team's detail",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();

    return holdMemberships();
  },
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("restock-detail-col-adjustment")).toBeVisible();
    await expect(canvas.queryByTestId("restock-detail-col-broken")).toBeNull();
  },
};
