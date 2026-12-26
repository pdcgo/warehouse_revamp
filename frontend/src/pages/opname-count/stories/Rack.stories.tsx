import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { OPNAME_COUNT_META, RackA1, RackB1, RackDone, loaded } from "./kit";

// COUNTING — a rack's page: a card per product, and its two acts.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Count/Rack",
  ...OPNAME_COUNT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// WHERE A PRODUCT CAN BE: locked once counted, still to count, and counted short with its reasons to write.
export const WithProducts: Story = {
  name: "With products",
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "opname-count-row-1504");

    await expect(canvas.getByTestId("opname-count-rack-code")).toHaveTextContent("A-01-1");
    // Drawn as Accept Delivery draws a line: the product, the count and the difference side by side.
    await waitFor(() => expect(canvas.getByTestId("opname-count-row-1504")).toHaveAttribute("data-layout", "three"));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await expect(canvas.getByTestId("opname-count-rack-progress")).toHaveTextContent("1 / 3 products");
    await expect(canvas.getByTestId("opname-count-careful")).toBeVisible();
    await expect(canvas.getByTestId("opname-count-change-rack")).toBeVisible();
    await expect(canvas.getByTestId("opname-count-add-found")).toBeVisible();
  },
};

// ON A PHONE a card's parts are sections of it (a-phones-card-holds-no-cards), and the acts are at the foot
// (a-phone-pages-main-act-is-the-big-button-at-the-foot): Add Product, and Change Rack its icon.
export const Phone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile1" } },
  render: () => <RackA1 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "opname-count-row-1504");
    const foot = within(canvas.getByTestId("opname-count-foot"));

    await waitFor(() => expect(canvas.getByTestId("opname-count-row-1504")).toHaveAttribute("data-layout", "stack"));
    await expect(foot.getByTestId("opname-count-add-found")).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await userEvent.click(foot.getByTestId("opname-count-change-rack"));
    await loaded(canvasElement);
  },
};

// AN EMPTY RACK: nothing in the system — the counter adds what is really there.
export const EmptyRack: Story = {
  name: "Empty",
  render: () => <RackB1 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "opname-count-nothing-expected");
    await expect(canvas.getByTestId("opname-count-add-found")).toBeInTheDocument();
  },
};

// EVERY PRODUCT HERE IS COUNTED: Change Rack is the next step, the filled button.
export const Done: Story = {
  render: () => <RackDone />,
  beforeEach: asTeam(14n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "opname-count-row-2101");

    await expect(canvas.getByTestId("opname-count-rack-progress")).toHaveTextContent("2 / 2 products");
    const fill = (testId: string) => getComputedStyle(canvas.getByTestId(testId)).backgroundColor;
    await expect(fill("opname-count-change-rack")).not.toBe(fill("opname-count-add-found"));
    await expect(canvas.queryByTestId("opname-count-input-2101")).toBeNull();
    // Nothing is left to count, so nothing is left to warn about.
    await expect(canvas.queryByTestId("opname-count-careful")).toBeNull();
  },
};
