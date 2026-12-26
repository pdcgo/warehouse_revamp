import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { FoundProduct, description } from "./FoundProduct";

const items = [
  { productCode: "SKU-KOPI-250", name: "Kopi Arabika 250g" },
  { productCode: "SKU-TEH-100", name: "Teh Melati 100g" },
];

const meta = {
  title: "Components/Products/FoundProduct",
  component: FoundProduct,
  parameters: { docs: { description: { component: description } } },
  args: { items, testId: "found" },
} satisfies Meta<typeof FoundProduct>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Found by a name — the product is named, not the first of the record. */
export const Default: Story = {
  args: { term: "melati" },
  play: async ({ canvasElement }) => {
    const found = within(canvasElement).getByTestId("found");
    await expect(found).toHaveTextContent("Teh Melati 100g");
    await expect(found.querySelector("mark")).toHaveTextContent(/^Melati$/);
  },
};

/** Found by a code — the code is what matched, so the code is what it says. */
export const ByItsCode: Story = {
  args: { term: "teh-1" },
  play: async ({ canvasElement }) => {
    const found = within(canvasElement).getByTestId("found");
    await expect(found).toHaveTextContent(/^SKU-TEH-100$/);
    await expect(found.querySelector("mark")).toHaveTextContent(/^TEH-1$/);
  },
};

/** Found by something the card already shows, or no search at all — no line. */
export const NothingToSay: Story = {
  args: { term: "JNE01" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("found")).toBeNull();
  },
};
