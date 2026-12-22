import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { customShipmentScenario } from "../../../../.storybook/customShipmentScenario";
import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { userClient } from "../../../api/clients";
import { CUSTOM_SHIPMENTS_PATH } from "../../../features/customShipment/customShipments";
import { WAREHOUSE_META } from "../../../features/customShipment/storyKit";
import { ByTeamType } from "../../../features/team/ByTeamType";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { CustomShipmentWarehousePage } from "../../custom-shipment-warehouse";
import { CustomShipmentSellingPage } from "../index";

// CUSTOM SHIPMENTS — THE TEAM KNOWN LATE (#352): /inventories/custom-shipments is two screens chosen by the current team's
// type (router.tsx, CustomShipmentRoute — the same ByTeamType over the same two pages, mounted here as the route mounts
// them): the warehouse's queue to ship, a selling team's own parcels. Until the memberships answer there is no team, and
// "no team" read as "not a warehouse": the selling list mounted for a beat under a warehouse and said "Custom shipments
// are created by a selling team." before the queue replaced it. Now nothing is drawn or asked until the team is known
// (restock's #351 rule).

const Routed = routedPage(
  [
    {
      path: CUSTOM_SHIPMENTS_PATH,
      element: <ByTeamType warehouse={<CustomShipmentWarehousePage />} other={<CustomShipmentSellingPage />} />,
    },
    marker(`${CUSTOM_SHIPMENTS_PATH}/new`, "at-custom-shipment-new"),
    marker(`${CUSTOM_SHIPMENTS_PATH}/:shipmentId`, "at-custom-shipment"),
  ],
  CUSTOM_SHIPMENTS_PATH,
);

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/List/TeamKnownLate",
  component: Routed,
  ...WAREHOUSE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

let membershipsHeld: HeldRpc | undefined;

function holdMemberships() {
  membershipsHeld = holdRpc(userClient, "teamAccessList");

  return () => membershipsHeld?.restore();
}

/** The teams the parcel list was asked as — every call the stub heard. */
const listedAs = () => customShipmentScenario.calls.filter((c) => c.rpc === "CustomShipmentList").map((c) => c.req.teamId);

/** While the memberships are held: they are asked, nothing of the parcels is, and neither list draws — not even the
 * other side's "created by a selling team" line. */
async function nothingBeforeTheTeam(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(callsOf(userClient.teamAccessList)).toHaveLength(1), { timeout: 5000 });
  await expect(customShipmentScenario.calls).toHaveLength(0);
  await expect(canvas.queryByTestId("custom-shipment-wrong-team")).toBeNull();
  await expect(canvas.queryByTestId("custom-shipments-warehouse")).toBeNull();
  await expect(canvas.queryByTestId("custom-shipments-selling")).toBeNull();
}

/** A warehouse's load: nothing until its team is known, then the queue it ships from. */
export const AWarehouseKnownLate: Story = {
  name: "A warehouse's queue",
  beforeEach: holdMemberships,
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = within(canvasElement);
    await canvas.findByTestId("custom-shipment-row-801", {}, { timeout: 4000 });

    await expect(canvas.getByTestId("custom-shipments-warehouse")).toBeVisible();
    await expect(canvas.queryByTestId("custom-shipments-selling")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-wrong-team")).toBeNull();
    await expect(new Set(listedAs())).toEqual(new Set([11n]));
  },
};

/** The same path for a selling team: nothing until its team is known, then its own parcels. */
export const ASellingTeamKnownLate: Story = {
  name: "A selling team's parcels",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();

    return holdMemberships();
  },
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = within(canvasElement);
    await canvas.findByTestId("custom-shipment-row-801", {}, { timeout: 4000 });

    await expect(canvas.getByTestId("custom-shipments-selling")).toBeVisible();
    await expect(canvas.queryByTestId("custom-shipments-warehouse")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-wrong-team")).toBeNull();
    await expect(new Set(listedAs())).toEqual(new Set([12n]));
  },
};
