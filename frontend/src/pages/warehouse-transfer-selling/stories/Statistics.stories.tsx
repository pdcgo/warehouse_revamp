import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { SELLING_META, loaded } from "./kit";

// THE STATISTICS — the selling restock list's: shut under the tabs until Statistik opens them; on Semua a card
// per status, on a status that status's figures. Counted from THE ROWS OF THIS PAGE, under the filter above — there is
// no statistics read for transfers yet, and the caption and its ⚠ say so (an-interim-read-is-marked).

const meta = {
  title: "Pages/Selling/Inventories/Transfers/List/Statistics",
  ...SELLING_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// SHUT UNTIL ASKED — Statistik opens them, and the caption says what they count.
export const ShutUntilAsked: Story = {
  name: "Shut until asked",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("transfer-summary-panel")).toBeNull();
    await userEvent.click(canvas.getByTestId("transfer-summary-toggle"));

    const panel = await canvas.findByTestId("transfer-summary-panel");
    await waitFor(() => expect(within(panel).getByTestId("transfer-summary")).toHaveAttribute("data-pile", "all"));
    // The eight transfers on the page, all of them Toko Melati's.
    await expect(within(panel).getByTestId("transfer-summary-total")).toHaveTextContent("8");
    await expect(within(panel).getByTestId("transfer-summary-caption")).toHaveTextContent(/on this page/);
  },
};

// A STATUS'S FIGURES — the shipped tab: its two transfers, and the shipping they cost the team (18.000 + 10.000), beside
// the goods, never in them.
export const AStatusFigures: Story = {
  name: "A status's figures",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("transfer-summary-toggle"));
    await userEvent.click(canvas.getByTestId("transfer-tab-shipped"));

    const panel = await canvas.findByTestId("transfer-summary-panel");
    await waitFor(() => expect(within(panel).getByTestId("transfer-summary")).toHaveAttribute("data-pile", "shipped"));
    await waitFor(() => expect(within(panel).getByTestId("transfer-summary-measure-transfers")).toHaveTextContent("2"));
    await expect(within(panel).getByTestId("transfer-summary-measure-shipping")).toHaveTextContent("28.000");
    // Copied as the bare number a sheet takes (a-status-tabs-figures-copy-as-bare-numbers).
    await expect(within(panel).getByTestId("transfer-summary-measure-transfers-copy")).toHaveAccessibleName("Copy: 2");
    await expect(within(panel).getByTestId("transfer-summary-measure-shipping-copy")).toHaveAccessibleName("Copy: 28000");
  },
};
