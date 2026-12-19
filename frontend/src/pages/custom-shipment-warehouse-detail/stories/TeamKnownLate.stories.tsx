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
import { CustomShipmentDetailPage } from "../../custom-shipment-detail";
import { CustomShipmentWarehouseDetailPage } from "../index";

// CUSTOM SHIPMENT PICK — THE TEAM KNOWN LATE (#352): /inventories/custom-shipments/:shipmentId is two pages chosen by the
// current team's type (router.tsx, CustomShipmentDetailRoute — the same ByTeamType over the same two pages, mounted here
// as the route mounts them): the warehouse's pick page, the owning team's detail. Until the memberships answer there is
// no team, and "no team" read as "not a warehouse": the team's detail mounted for a beat under a warehouse and said
// "Custom shipments are created by a selling team." before the pick page replaced it. Now nothing is drawn or asked
// until the team is known (restock's #351 rule).
//
//   801  sample, requested, Toko Melati (12) from Gudang Pusat (11) — both sides read it

const Routed = routedPage(
  [
    {
      path: `${CUSTOM_SHIPMENTS_PATH}/:shipmentId`,
      element: <ByTeamType warehouse={<CustomShipmentWarehouseDetailPage />} other={<CustomShipmentDetailPage />} />,
    },
    marker(CUSTOM_SHIPMENTS_PATH, "at-custom-shipments"),
  ],
  `${CUSTOM_SHIPMENTS_PATH}/801`,
);

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Detail/TeamKnownLate",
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

/** The teams the parcel was read as — every CustomShipmentDetail the stub heard. */
const readAs = () => customShipmentScenario.calls.filter((c) => c.rpc === "CustomShipmentDetail").map((c) => c.req.teamId);

/** While the memberships are held: they are asked, the parcel is not, and neither page draws — not even the team's
 * "created by a selling team" line or a spinner. */
async function nothingBeforeTheTeam(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(callsOf(userClient.teamAccessList)).toHaveLength(1), { timeout: 5000 });
  await expect(customShipmentScenario.calls).toHaveLength(0);
  await expect(canvas.queryByTestId("custom-shipment-wrong-team")).toBeNull();
  await expect(canvas.queryByTestId("custom-shipment-loading")).toBeNull();
  await expect(canvas.queryByTestId("custom-shipment-warehouse-page")).toBeNull();
  await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
}

/** A warehouse's load: nothing until its team is known, then the pick page — never the team's detail. */
export const AWarehouseKnownLate: Story = {
  name: "A warehouse's pick page",
  beforeEach: holdMemberships,
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = within(canvasElement);
    await canvas.findByTestId("custom-shipment-warehouse-page", {}, { timeout: 4000 });

    await expect(canvas.getByTestId("custom-shipment-title")).toBeVisible();
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-wrong-team")).toBeNull();
    await expect(new Set(readAs())).toEqual(new Set([11n]));
  },
};

/** The same path for the owning team: nothing until its team is known, then its detail — never the pick page. */
export const ASellingTeamKnownLate: Story = {
  name: "A selling team's parcel page",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();

    return holdMemberships();
  },
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = within(canvasElement);
    await canvas.findByTestId("custom-shipment-detail-page", {}, { timeout: 4000 });

    await expect(canvas.getByTestId("custom-shipment-title")).toBeVisible();
    await expect(canvas.queryByTestId("custom-shipment-warehouse-page")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-wrong-team")).toBeNull();
    await expect(new Set(readAs())).toEqual(new Set([12n]));
  },
};
