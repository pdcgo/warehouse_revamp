import type { Meta, StoryObj } from "@storybook/react-vite";

import { ORDERS_META } from "./stories/kit";

// THE ORDER LIST AS THE SELLING TEAM SEES IT — what the page leads with; its parts are in ./stories.
const meta = {
  title: "Pages/Selling/Orders/List",
  ...ORDERS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// THE SAME LIST ON A PHONE — one card an order, the filters behind one button, the statuses a row of pills. For looking; what
// a phone does is pinned in the parts.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
};
