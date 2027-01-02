import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { teams } from "../../../../.storybook/fixtures";
import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { asTeam } from "../../../../.storybook/pageStory";
import { teamClient, userClient } from "../../../api/clients";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { ORDERS_META } from "./kit";

// WHO OPENS `/orders`, AND WHEN THE TEAM IS KNOWN — a warehouse is sent to its own list, and until the memberships answer the
// page draws and asks nothing.
const meta = {
  title: "Pages/Selling/Orders/List/States",
  ...ORDERS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A WAREHOUSE ON `/orders` LANDS ON ITS OWN LIST (the-old-warehouse-list-is-retired) — the old warehouse list is gone; an
 * old bookmark or a pasted link opens `/warehouse-orders` instead of a screen nobody maintains.
 */
export const AWarehouseOnOrdersLandsOnItsList: Story = {
  name: "A warehouse lands on its list",
  beforeEach: asTeam(teams[0]!.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("at-warehouse-orders")).toBeInTheDocument();
    await expect(canvas.queryByTestId("orders-table")).toBeNull();
  },
};

// THE TEAM KNOWN LATE (#351): until the memberships answer there is no team, so the page draws nothing and asks
// nothing — never the seller's screen for a beat, whose Tim column's team names (TeamList over every type) went out
// with no team (`rowShowsShop` reads false then): the speed audit's orders sent one TeamList too many on some loads.
// The warehouse filter's own TeamList (warehouses only) is the screen's, and still goes out once the team is known.
let membershipsHeld: HeldRpc | undefined;

function holdMemberships() {
  membershipsHeld = holdRpc(userClient, "teamAccessList");
  const teamList = spyOn(teamClient, "teamList");

  return () => {
    membershipsHeld?.restore();
    teamList.mockRestore();
  };
}

/** The Tim column's names — the TeamList over every team type; the warehouse filter asks for warehouses only. */
const timColumnReads = () =>
  callsOf(teamClient.teamList).filter(
    ([req]) => ((req as { filter?: { teamType?: TeamType } }).filter?.teamType ?? TeamType.UNSPECIFIED) === TeamType.UNSPECIFIED,
  );

/** While the memberships are held: they are asked, nothing else of the team's is, and neither screen draws. */
async function nothingBeforeTheTeam(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(callsOf(userClient.teamAccessList)).toHaveLength(1), { timeout: 5000 });
  await expect(callsOf(teamClient.teamList)).toHaveLength(0);
  await expect(canvas.queryByTestId("orders-no-team")).toBeNull();
  await expect(canvas.queryByTestId("orders-search")).toBeNull();
  await expect(canvas.queryByTestId("at-warehouse-orders")).toBeNull();
}

export const TheTeamKnownLate: Story = {
  name: "Team known late",
  beforeEach: holdMemberships,
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("orders-table")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("orders-no-team")).toBeNull();
    // A selling team's rows name SHOPS: the team names are never asked.
    await expect(timColumnReads()).toHaveLength(0);
  },
};

/** …and a warehouse that opens the address waits for its team too, then lands on its own list — never the seller's
 * screen, nor its team names, on the way. */
export const AWarehouseKnownLateLandsOnItsList: Story = {
  name: "Team known late — a warehouse",
  beforeEach: () => {
    asTeam(teams[0]!.id)();

    return holdMemberships();
  },
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("at-warehouse-orders", {}, { timeout: 5000 })).toBeInTheDocument();
    await expect(canvas.queryByTestId("orders-table")).toBeNull();
    await expect(callsOf(teamClient.teamList)).toHaveLength(0);
  },
};
