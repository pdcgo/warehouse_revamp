import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { scan } from "../../warehouse-order-pick/stories/kit";
import { PICK_META, loaded } from "./kit";

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Pick List/Scan",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** A SCANNED SKU COUNTS — onto the transfer that wants it. */
export const AScanCounts: Story = {
  name: "A scan counts",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await scan("SKU-GULA-1K");
    await waitFor(() => expect(canvas.getByTestId("pick-order-state-609")).toHaveTextContent("Partial"));
    await expect(canvas.getByTestId("pick-progress-value")).toHaveTextContent(/^1 \/ /);
    await expect(canvas.getByTestId("pick-order-state-601")).toHaveAttribute("data-state", "waiting");
  },
};

/** A MONITOR reads the walk: no count, no box, no button. */
export const AMonitorReadsIt: Story = {
  name: "Monitor — reads only",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-line-74")).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-line-fill-74")).toBeNull();
    await expect(canvas.queryByTestId("pick-order-check-601")).toBeNull();
    await expect(canvas.queryByTestId("pick-order-set-packed")).toBeNull();
  },
};
