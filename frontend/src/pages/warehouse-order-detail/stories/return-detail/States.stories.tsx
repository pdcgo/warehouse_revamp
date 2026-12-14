import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam } from "../../../../../.storybook/pageStory";
import { returnAcceptScenario } from "../../../../../.storybook/sessionScenario";
import { AtReturn101, WAREHOUSE_ORDER_DETAIL_META, loaded, navSections, withReturnRows } from "../kit";

// A RETURN'S OWN PAGE, BY WHERE THE RETURN STANDS — waiting is the folder's Default; here, accepted.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Detail/States",
  ...WAREHOUSE_ORDER_DETAIL_META,
  component: AtReturn101,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * RETURN 101, ACCEPTED — still Retur first; when and by whom; the cards "—", *not read yet*, the section marked ⚠ and
 * said once under the title (pending `returnCount`, missing); no Terima Retur left.
 */
export const Accepted: Story = {
  name: "Accepted",
  beforeEach: () => {
    asTeam(11n)();
    returnAcceptScenario.accepted = [101n];
    withReturnRows(true)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const retur = await canvas.findByTestId("warehouse-order-return-panel");
    const panel = within(retur);

    await expect(canvas.getByTestId("warehouse-order-title")).toHaveTextContent("#101");
    await expect(navSections(canvasElement)[0]).toBe("return");

    await expect(panel.getByTestId("warehouse-order-return")).toHaveAttribute("data-state", "accepted");
    await expect(panel.getByTestId("warehouse-order-return-stat-received-value")).toHaveTextContent("—");
    await expect(panel.getByTestId("warehouse-order-return-stat-received")).toHaveTextContent("Not read yet");
    await expect(panel.getByTestId("warehouse-order-return-accepted-at")).toHaveTextContent("Dec 4, 2026");
    await expect(await panel.findByTestId("warehouse-order-return-accepted-by")).toHaveTextContent("Budi Santoso");

    await expect(panel.getByTestId("not-implemented-returnCount")).toBeInTheDocument();
    await expect(canvas.getByTestId("not-implemented-summary")).toBeInTheDocument();
    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
  },
};
