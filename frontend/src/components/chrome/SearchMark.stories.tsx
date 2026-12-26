import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { SearchMark, description } from "./SearchMark";

const meta = {
  title: "Components/Chrome/SearchMark",
  component: SearchMark,
  parameters: { docs: { description: { component: description } } },
  args: { text: "Beras Pandan Wangi 5kg" },
} satisfies Meta<typeof SearchMark>;

export default meta;
type Story = StoryObj<typeof meta>;

const marks = (root: HTMLElement) => [...root.querySelectorAll("mark")].map((mark) => mark.textContent);

/** Every place the term sits, whatever its case — here *an* twice. */
export const Default: Story = {
  args: { term: "AN" },
  play: async ({ canvasElement }) => {
    await expect(marks(canvasElement)).toEqual(["an", "an", "an"]);
    await expect(canvasElement).toHaveTextContent("Beras Pandan Wangi 5kg");
  },
};

/** No search: the text alone. */
export const NoSearch: Story = {
  args: { term: "  " },
  play: async ({ canvasElement }) => {
    await expect(marks(canvasElement)).toEqual([]);
    await expect(canvasElement).toHaveTextContent("Beras Pandan Wangi 5kg");
  },
};

/** What was typed is matched as it is, never read as a pattern. */
export const TypedSigns: Story = {
  args: { text: "SKU-01 (isi 12)", term: "(isi" },
  play: async ({ canvasElement }) => {
    await expect(marks(canvasElement)).toEqual(["(isi"]);
  },
};
