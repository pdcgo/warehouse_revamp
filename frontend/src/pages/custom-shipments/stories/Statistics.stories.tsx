import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { DESKTOP, SELLING_META, sellingAt } from "../../../features/restockResolution/storyKit";
import { userEvent } from "../../../lib/userEventStory";

// THE STATISTICS — the selling transfer list's: shut under the tabs until Statistik opens them; on Semua a card per status,
// then the supplier's parcels coming in, on a status that status's figures. Counted from THE ROWS OF THIS PAGE, under the
// filter above — there is no statistics read for parcels yet, and the caption and its ⚠ say so (an-interim-read-is-marked).

const AllOfThem = sellingAt("/inventories/custom-shipments");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/List/Statistics",
  component: AllOfThem,
  ...SELLING_META,
  globals: DESKTOP,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function opened(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("custom-shipment-row-801", {}, { timeout: 4000 });
  await expect(canvas.queryByTestId("custom-shipment-summary-panel")).toBeNull();
  await userEvent.click(canvas.getByTestId("custom-shipment-summary-toggle"));

  return { canvas, panel: within(await canvas.findByTestId("custom-shipment-summary-panel")) };
}

/** SHUT UNTIL ASKED — then a card per status and one for what comes in, and the caption says what they count. */
export const ShutUntilAsked: Story = {
  name: "Shut until asked",
  play: async ({ canvasElement }) => {
    const { canvas, panel } = await opened(canvasElement);

    await waitFor(() => expect(panel.getByTestId("custom-shipment-summary")).toHaveAttribute("data-pile", "all"));
    const rows = canvas.getAllByTestId(/^custom-shipment-row-(in-)?\d+$/).length;
    await expect(panel.getByTestId("custom-shipment-summary-total")).toHaveTextContent(new RegExp(`${rows}`));
    await expect(panel.getByTestId("custom-shipment-summary-pile-requested")).toBeVisible();
    await expect(panel.getByTestId("custom-shipment-summary-pile-reshipping")).toHaveTextContent("Reshipping in");
    await expect(panel.getByTestId("custom-shipment-summary-caption")).toHaveTextContent(/on this page/);
  },
};

/** A STATUS'S FIGURES — its parcels, their pieces, the samples' value, and the shipping recorded so far. */
export const AStatusFigures: Story = {
  name: "A status's figures",
  play: async ({ canvasElement }) => {
    const { canvas, panel } = await opened(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-tab-requested"));
    await waitFor(() => expect(panel.getByTestId("custom-shipment-summary")).toHaveAttribute("data-pile", "requested"));
    const rows = () => canvas.getAllByTestId(/^custom-shipment-row-\d+$/).length;
    await waitFor(() =>
      expect(panel.getByTestId("custom-shipment-summary-measure-parcels")).toHaveTextContent(new RegExp(`${rows()}`)),
    );
    for (const measure of ["units", "skus", "goods", "shipping"]) {
      await expect(panel.getByTestId(`custom-shipment-summary-measure-${measure}`)).toBeVisible();
    }
  },
};
