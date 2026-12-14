import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { teamClient, userClient } from "../../../api/clients";
import { ByTeamType } from "../../../features/team/ByTeamType";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { RestockSellingPage } from "../../restock-selling";
import { RestockWarehousePage } from "../index";
import { WAREHOUSE_META, loaded } from "./kit";

// RESTOCK WAREHOUSE — THE TEAM KNOWN LATE (#351): /inventories/restock is two screens chosen by the current team's type
// (router.tsx, RestockRoute — the same ByTeamType over the same two pages, mounted here as the route mounts them).
// Until the memberships answer there is no team, and "no team" reads as "not a warehouse": the buying side mounted for
// a beat under a warehouse, asked its warehouse lens's TeamList (warehouses only) and said "pick a team" before the
// work queue replaced it — the speed audit's restock-warehouse sent that TeamList on 4 of 6 loads. Now nothing is drawn
// or asked until the team is known. The queue's own TeamLists — every team's names, the selling-team filter — still go out.

const Routed = routedPage(
  [
    {
      path: "/inventories/restock",
      element: <ByTeamType warehouse={<RestockWarehousePage />} other={<RestockSellingPage />} />,
    },
    marker("/inventories/restock/new", "at-restock-new"),
    marker("/inventories/restock/:requestId", "at-restock-detail"),
  ],
  "/inventories/restock",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/List/TeamKnownLate",
  ...WAREHOUSE_META,
  component: Routed,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

let membershipsHeld: HeldRpc | undefined;

function holdMemberships() {
  membershipsHeld = holdRpc(userClient, "teamAccessList");
  const teamList = spyOn(teamClient, "teamList");

  return () => {
    membershipsHeld?.restore();
    teamList.mockRestore();
  };
}

/** The buying side's lens: the TeamList over warehouses only. The queue never asks it. */
const warehouseLensReads = () =>
  callsOf(teamClient.teamList).filter(
    ([req]) => (req as { filter?: { teamType?: TeamType } }).filter?.teamType === TeamType.WAREHOUSE,
  );

/** While the memberships are held: they are asked, no TeamList is, and neither screen draws. */
async function nothingBeforeTheTeam(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(callsOf(userClient.teamAccessList)).toHaveLength(1), { timeout: 5000 });
  await expect(callsOf(teamClient.teamList)).toHaveLength(0);
  await expect(canvas.queryByTestId("restock-requests-no-team")).toBeNull();
  await expect(canvas.queryByTestId("restock-selling-page")).toBeNull();
  await expect(canvas.queryByTestId("restock-row-501")).toBeNull();
}

/** A warehouse's load: nothing until its team is known, then its own queue — and the buying side's lens never asked. */
export const AWarehouseKnownLate: Story = {
  name: "A warehouse's list",
  beforeEach: holdMemberships,
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByRole("heading", { name: "Incoming Restocks" })).toBeVisible();
    await expect(canvas.queryByTestId("restock-selling-page")).toBeNull();
    await expect(canvas.queryByTestId("restock-requests-no-team")).toBeNull();
    await expect(warehouseLensReads()).toHaveLength(0);
  },
};

/** The same path for a selling team: nothing until its team is known, then the buying side — its lens asked once. */
export const ASellingTeamKnownLate: Story = {
  name: "A selling team's list",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();

    return holdMemberships();
  },
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("restock-selling-page")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(warehouseLensReads()).toHaveLength(1), { timeout: 5000 });
  },
};
