import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { userEvent } from "../../../lib/userEventStory";
import { Closed, FromTheList, OPNAME_COUNT_META, loaded } from "./kit";

// COUNTING — the racks: which one to stand at.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Count/Racks",
  ...OPNAME_COUNT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A RACK IS OPENED BY ITS ROW, AND LEFT BY THE BACK — to the racks, not out of the count.
export const InAndOut: Story = {
  name: "A rack opened and left",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-count-rack-41"));
    await loaded(canvasElement, "opname-count-row-1504");
    await expect(canvas.getByTestId("opname-count-rack-code")).toHaveTextContent("A-01-1");
    await userEvent.click(canvas.getByTestId("opname-count-back"));
    await loaded(canvasElement);
  },
};

// OPENED FROM THE LIST, BACK TO THE LIST (a-form-returns-where-it-was-opened) — with its tab.
export const BackToTheList: Story = {
  name: "Back to the list",
  render: () => <FromTheList />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-count-back"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("?status=active"));
  },
};

export const Searched: Story = {
  name: "A code searched",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const search = within(canvas.getByTestId("opname-count-filters")).getByRole("textbox");

    await fillIn(search, "a-01");
    await waitFor(() => expect(canvas.queryByTestId("opname-count-rack-43")).toBeNull(), { timeout: 5000 });
    await expect(canvas.getByTestId("opname-count-rack-41")).toBeInTheDocument();
    await fillIn(search, "zzz");
    await canvas.findByTestId("opname-count-racks-empty", {}, { timeout: 5000 });
  },
};

// A FINALIZED OR CANCELLED COUNT takes no more: it says so, and offers no rack.
export const ClosedCount: Story = {
  name: "A closed count",
  render: () => <Closed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "opname-count-closed");
    await expect(canvas.queryByTestId("opname-count-racks")).toBeNull();
  },
};
