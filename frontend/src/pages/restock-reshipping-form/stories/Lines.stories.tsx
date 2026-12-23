import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { FORM_META, opened } from "./kit";

// RESHIPPING FORM — the lines: what the supplier sends again, picked as the restock form's are.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Restock/Reshipping Form/Lines",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A LINE OFF, AND BACK FROM THE PICKER — every line can go; with none left the card shows its empty hint and the save
 * waits for a product; Pilih Produk (the hint's action) puts one back, at one piece.
 */
export const LinesChange: Story = {
  name: "Remove one, add one",
  play: async ({ canvasElement }) => {
    const { form } = await opened(canvasElement);
    await userEvent.click(form.getByTestId("reshipping-remove-74"));
    await expect(form.queryByTestId("reshipping-line-74")).toBeNull();
    await expect(form.getByTestId("reshipping-no-lines")).toBeVisible();
    await expect(form.getByTestId("reshipping-ready-missing")).toHaveTextContent("a product on every line");

    await userEvent.click(form.getByTestId("reshipping-add-line"));
    const dialog = within(await screen.findByTestId("product-picker-dialog", {}, { timeout: 4000 }));
    const row = await dialog.findByTestId("product-picker-option-74", {}, { timeout: 4000 });
    await waitFor(() => expect(row).toBeVisible());
    await userEvent.click(row);
    await userEvent.click(dialog.getByTestId("product-picker-confirm"));

    await waitFor(() => expect(form.getByTestId("reshipping-line-74")).toBeVisible());
    await expect(form.queryByTestId("reshipping-no-lines")).toBeNull();
  },
};
