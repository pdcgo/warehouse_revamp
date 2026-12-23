import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { typeNumber } from "../../../components/inputs/numberInputStory";
import { FORM_META, pickBeras, route } from "./kit";

// THE PRODUCTS — the team's own that A holds, one line each (a-product-appears-once-per-transfer): A comes first, and a
// count is never more than A holds.

const meta = {
  title: "Pages/Selling/Inventories/Transfers/Form/Lines",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Products come from A's shelves, so A comes first.
export const PickFromFirst: Story = {
  name: "A comes first",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("transfer-form-pick-from-first")).toBeInTheDocument();
    await expect(canvas.getByTestId("transfer-form-submit")).toBeDisabled();
    // The shipping cost is optional; it posts into the paying account (built), so no pending mark.
    await expect(canvas.queryByTestId("not-implemented-costEvent")).toBeNull();
  },
};

// More than A holds would fail the create (a-shelf-never-goes-below-zero) — the form says so before it is sent.
export const MoreThanAHoldsIsRefused: Story = {
  name: "More than A holds",
  play: async ({ canvasElement }) => {
    const canvas = await route(canvasElement);
    await pickBeras();

    const count = await canvas.findByTestId("transfer-form-count-74");
    // A key at a time, the box settled after each: zag writes each key back a frame later — a 30 landing as "03" is no
    // longer more than A holds (#418).
    await typeNumber(count, "30");

    await waitFor(() => expect(canvas.getByTestId("transfer-form-missing")).toHaveTextContent(/stock/i));
    await expect(canvas.getByTestId("transfer-form-submit")).toBeDisabled();
  },
};
