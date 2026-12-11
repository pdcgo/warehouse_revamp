import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { userClient, warehouseTransferClient } from "../../../api/clients";
import { ByTeamType } from "../../../features/team/ByTeamType";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { WarehouseTransferSellingPage } from "../../warehouse-transfer-selling";
import { WarehouseTransferWarehousePage } from "../index";
import { WAREHOUSE_META, loaded } from "./kit";

// TRANSFER WAREHOUSE — THE TEAM KNOWN LATE (#352): /inventories/transfer is two screens chosen by the current team's type
// (router.tsx, WarehouseTransferRoute — the same ByTeamType over the same two pages, mounted here as the route mounts
// them): a warehouse's queue — here its *Masuk* tab, `?direction=incoming` — and a selling team's own transfers. Until the memberships answer there is no team, and
// "no team" read as "not a warehouse": the selling list mounted for a beat under a warehouse and said "pick a team"
// before the incoming queue replaced it. Now nothing is drawn or asked until the team is known (restock's #351 rule).

const Routed = routedPage(
  [
    {
      path: "/inventories/transfer",
      element: <ByTeamType warehouse={<WarehouseTransferWarehousePage />} other={<WarehouseTransferSellingPage />} />,
    },
    marker("/inventories/transfer/new", "at-transfer-new"),
    marker("/inventories/transfer/:transferId", "at-transfer-detail"),
  ],
  "/inventories/transfer?direction=incoming",
);

const meta = {
  title: "Pages/Inventory/WarehouseTransfer/TransferWarehouse/TeamKnownLate",
  ...WAREHOUSE_META,
  component: Routed,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

let membershipsHeld: HeldRpc | undefined;

function holdMemberships() {
  membershipsHeld = holdRpc(userClient, "teamAccessList");
  // The list's own read is only watched: it waits for the team either way.
  const list = spyOn(warehouseTransferClient, "warehouseTransferList");

  return () => {
    membershipsHeld?.restore();
    list.mockRestore();
  };
}

/** The teams the transfer list was asked as — every call. */
const listedAs = () => callsOf(warehouseTransferClient.warehouseTransferList).map(([req]) => (req as { teamId?: bigint }).teamId);

/** While the memberships are held: they are asked, the transfers are not, and neither page draws — not even its "pick a
 * team" line. */
async function nothingBeforeTheTeam(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(callsOf(userClient.teamAccessList)).toHaveLength(1), { timeout: 5000 });
  await expect(listedAs()).toHaveLength(0);
  await expect(canvas.queryByTestId("transfer-no-team")).toBeNull();
  await expect(canvas.queryByTestId("transfer-filters")).toBeNull();
  await expect(canvas.queryByTestId("transfers-table")).toBeNull();
}

/** A warehouse's load: nothing until its team is known, then its incoming queue — the owner filter, 608 coming here. */
export const AWarehouseKnownLate: Story = {
  name: "A warehouse's incoming transfers",
  beforeEach: holdMemberships,
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = await loaded(canvasElement, "transfer-row-608");

    await expect(canvas.getByTestId("transfer-owner-filter")).toBeVisible();
    await expect(canvas.queryByTestId("transfer-warehouse-filter")).toBeNull();
    await expect(canvas.queryByTestId("transfer-no-team")).toBeNull();
    await expect(new Set(listedAs())).toEqual(new Set([11n]));
  },
};

/** The same path for a selling team: nothing until its team is known, then its own transfers — the warehouse filter. */
export const ASellingTeamKnownLate: Story = {
  name: "A selling team's transfers",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();

    return holdMemberships();
  },
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("transfer-warehouse-filter")).toBeVisible();
    await expect(canvas.queryByTestId("transfer-owner-filter")).toBeNull();
    await expect(canvas.queryByTestId("transfer-no-team")).toBeNull();
    await expect(new Set(listedAs())).toEqual(new Set([12n]));
  },
};
