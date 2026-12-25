import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { returnAcceptScenario } from "../../../../.storybook/sessionScenario";
import { withReturnRows } from "../../../features/orders/returnStory";
import { RETURN_DETAIL_META, loaded } from "./kit";

// BY WHERE THE RETURN STANDS — waiting is the page's Default; here, accepted.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Detail/States",
  ...RETURN_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * RETURN 101, ACCEPTED — when and by whom in Kiriman; the cards "—", *not read back yet*, Produk marked ⚠ and said once under
 * the title (pending `count`, missing); a Placement column; no Terima Retur left.
 */
export const Accepted: Story = {
  beforeEach: () => {
    asTeam(11n)();
    returnAcceptScenario.inReturn = [];
    returnAcceptScenario.accepted = [101n];
    withReturnRows(true)();
  },
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("warehouse-order-return-state")).toHaveTextContent(/^Accepted$/);
    const goods = within(canvas.getByTestId("return-detail-products"));
    await expect(goods.getByTestId("warehouse-order-return")).toHaveAttribute("data-state", "accepted");
    await expect(goods.getByTestId("warehouse-order-return-stat-received-value")).toHaveTextContent("—");
    await expect(goods.getByTestId("warehouse-order-return-stat-received")).toHaveTextContent("Not read back yet");
    await expect(goods.getByRole("columnheader", { name: "Placement" })).toBeVisible();
    await expect(goods.getByTestId("not-implemented-count")).toBeInTheDocument();
    await expect(canvas.getByTestId("not-implemented-summary")).toBeInTheDocument();

    const parcel = within(canvas.getByTestId("return-detail-delivery"));
    await expect(parcel.getByTestId("warehouse-order-return-accepted-at")).toHaveTextContent("Dec 4, 2026");
    await expect(await parcel.findByTestId("warehouse-order-return-accepted-by")).toHaveTextContent("Budi Santoso");
    await expect(parcel.queryByTestId("warehouse-order-return-waiting")).toBeNull();

    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-order-timeline-awaiting")).toBeNull();
  },
};
