import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { atThePhonesFoot } from "../../components/chrome/phoneFootStory";
import { LABELS_META, sheet } from "./stories/kit";

// THE TRANSFERS' LABELS — Default and Mobile sit first; the same title holds the folders below, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   States      a transfer with no labels yet
//   Transfers   the transfers on the print, one added and taken off

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Labels",
  ...LABELS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two transfers on one print: 605's labels per placement; 604, only at the door, without one — and it says so. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await sheet(canvasElement);

    await expect(canvas.getByTestId("labels-heading")).toHaveTextContent(/^Labels$/);
    await expect(canvas.getByTestId("labels-heading-count")).toHaveTextContent("2 Transfers");
    const arrived = within(canvas.getByTestId("labels-group-604"));
    await expect(arrived.getByTestId("labels-arrived-note")).toHaveTextContent("only Arrived");
    await expect(within(canvas.getByTestId("labels-group-605")).queryByTestId("labels-arrived-note")).toBeNull();
  },
};

export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await sheet(canvasElement);
    await atThePhonesFoot(canvas.getByTestId("labels-print"));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};
