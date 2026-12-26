import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { RETURN_DETAIL_META, loaded } from "./kit";

// KIRIMAN AND INFO (a-return-page-folds-what-the-door-does-not-read) — what the door looks at leads, the rest is folded.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Detail/Facts",
  ...RETURN_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** KIRIMAN — since when it waits, its courier and label lead; who sends it back and from where open with the fold. */
export const Delivery: Story = {
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const part = within(within(canvasElement).getByTestId("return-detail-delivery"));

    await expect(part.getByTestId("warehouse-order-return-waiting")).toHaveTextContent("Dec 2, 2026");
    await waitFor(() => expect(part.getByTestId("warehouse-order-return-courier")).toHaveTextContent("JNE"));
    await expect(part.queryByTestId("warehouse-order-return-accepted-at")).toBeNull();
    await expect(part.getByTestId("warehouse-order-return-buyer")).not.toBeVisible();

    await userEvent.click(part.getByTestId("warehouse-order-shipping-toggle"));
    await waitFor(() => expect(part.getByTestId("warehouse-order-return-buyer")).toBeVisible());
    await expect(part.getByTestId("warehouse-order-return-address")).toBeVisible();
  },
};

/** INFO — the two dates lead; the team, the shop, who typed it in and the buyer's username open with the fold. */
export const Info: Story = {
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const part = within(within(canvasElement).getByTestId("return-detail-info"));

    await expect(part.getByTestId("warehouse-order-return-created")).toBeVisible();
    await expect(part.getByTestId("warehouse-order-return-seller")).not.toBeVisible();

    await userEvent.click(part.getByTestId("warehouse-order-info-toggle"));
    await waitFor(() => expect(part.getByTestId("warehouse-order-return-seller")).toHaveTextContent("Toko Melati"));
    await waitFor(() => expect(part.getByTestId("warehouse-order-return-shop")).toBeVisible());
  },
};
