import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { withReturnWarehouse } from "../../../../.storybook/returnConfigurationStub";
import { returnAcceptScenario, withOrdersInReturn } from "../../../../.storybook/sessionScenario";
import { withReturnRows } from "../../../features/orders/returnStory";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { RETURN_DETAIL_META, loaded } from "./kit";

// WHO IS OFFERED TERIMA RETUR (only-the-return-warehouse-accepts-a-return) — only the crew of the selling team's return
// warehouse: the test Retur's row asks before it offers Terima (`acceptsReturnHere`, features/orders/returnAccept.ts). Here
// Melati's returns go to Gudang Cabang (14):
//
//   Gudang Pusat   shipped it, opens it from its own Retur list — no Terima Retur, a badge saying where it goes
//   Gudang Cabang  the return warehouse, never shipped it — Terima Retur, opening the accept page

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Detail/Accept",
  ...RETURN_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const goingToCabang = (reader: bigint) => () => {
  asTeam(reader)();
  withOrdersInReturn(101n)();
  withReturnRows(false)();
  withReturnWarehouse(12n, 14n)();
};

/** THE SHIPPING WAREHOUSE, THE RETURN GOING ELSEWHERE — where it goes beside its state, and no Terima Retur. */
export const ShippedHereReturnsElsewhere: Story = {
  name: "Shipped here, returns elsewhere",
  beforeEach: goingToCabang(11n),
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-return-goes-to")).toHaveTextContent(/^Gudang Cabang$/));
    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-order-accept-return-sticky")).toBeNull();
  },
};

/** THE RETURN WAREHOUSE — Terima Retur is its header's, and opens the accept page (accepting nothing by itself). */
export const TheReturnWarehouseAccepts: Story = {
  name: "The return warehouse accepts",
  beforeEach: goingToCabang(14n),
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId("warehouse-order-return-goes-to")).toBeNull();
    await userEvent.click(canvas.getByTestId("warehouse-order-accept-return"));
    await drawn(canvasElement, "at-return-accept");
    await expect(returnAcceptScenario.calls).toBe(0);
  },
};
