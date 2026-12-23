import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam } from "../../../../../.storybook/pageStory";
import { returnAcceptScenario, withOrdersInReturn } from "../../../../../.storybook/sessionScenario";
import { withReturnWarehouse } from "../../../../../.storybook/returnConfigurationStub";
import { userEvent } from "../../../../lib/userEventStory";
import { AtReturn101, WAREHOUSE_ORDER_DETAIL_META, loaded, withReturnRows } from "../kit";

// A RETURN'S OWN PAGE — WHO IS OFFERED TERIMA RETUR (only-the-return-warehouse-accepts-a-return). Only the selling team's
// configured return warehouse accepts a return, so only its crew gets the header's Terima Retur — the same test Retur's
// row asks before it offers Terima (`acceptsReturnHere`, features/orders/returnAccept.ts). Return 101 is Toko Melati's
// (12), shipped by Gudang Pusat (11); here Melati's returns go to Gudang Cabang (14):
//
//   Gudang Pusat   shipped it, opens it from its own Retur list — no Terima Retur (the accept page would refuse it)
//   Gudang Cabang  the return warehouse, never shipped it — Terima Retur, opening the accept page

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Detail/Accept",
  ...WAREHOUSE_ORDER_DETAIL_META,
  component: AtReturn101,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE SHIPPING WAREHOUSE, THE RETURN GOING ELSEWHERE — Gudang Pusat reads return 101 (it shipped it), waiting, but
 * Melati's returns go to Gudang Cabang: no Terima Retur, on the desktop header or its sticky copy.
 */
export const ShippedHereReturnsElsewhere: Story = {
  name: "Shipped here, returns elsewhere: no Terima Retur",
  beforeEach: () => {
    asTeam(11n)();
    withOrdersInReturn(101n)();
    withReturnRows(false)();
    withReturnWarehouse(12n, 14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = within(await canvas.findByTestId("warehouse-order-return-panel"));

    await expect(canvas.getByTestId("warehouse-order-title")).toHaveTextContent("#101");
    await expect(panel.getByTestId("warehouse-order-return")).toHaveAttribute("data-state", "waiting");
    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-order-accept-return-sticky")).toBeNull();
  },
};

/**
 * THE RETURN WAREHOUSE — Gudang Cabang, which never shipped 101, reads it as Melati's return warehouse: Terima Retur is
 * its header's, and opens the accept page (accepting nothing by itself).
 */
export const TheReturnWarehouseAccepts: Story = {
  name: "The return warehouse: Terima Retur",
  beforeEach: () => {
    asTeam(14n)();
    withOrdersInReturn(101n)();
    withReturnRows(false)();
    withReturnWarehouse(12n, 14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = within(await canvas.findByTestId("warehouse-order-return-panel"));

    await expect(panel.getByTestId("warehouse-order-return")).toHaveAttribute("data-state", "waiting");
    const accept = canvas.getByTestId("warehouse-order-accept-return");
    await expect(accept).toHaveTextContent("Accept Return");
    await userEvent.click(accept);
    await canvas.findByTestId("at-return-accept");
    await expect(returnAcceptScenario.calls).toBe(0);
  },
};
