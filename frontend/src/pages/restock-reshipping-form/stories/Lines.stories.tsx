import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";

import { FORM_META, opened } from "./kit";

// RESHIPPING FORM — the lines: what the supplier sends again.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Restock/Reshipping Form/Lines",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** A LINE OFF, ANOTHER ON — every line can go; an empty line asks for its product before the save. */
export const LinesChange: Story = {
  name: "Remove one, add one",
  play: async ({ canvasElement }) => {
    const { form } = await opened(canvasElement);
    await userEvent.click(form.getByTestId("reshipping-remove-74"));
    await expect(form.queryByTestId("reshipping-line-74")).toBeNull();
    await userEvent.click(form.getByTestId("reshipping-add-line"));
    await expect(form.getByTestId("reshipping-line-0")).toBeVisible();
    await expect(form.getByTestId("reshipping-ready-missing")).toHaveTextContent("a product on every line");
  },
};
