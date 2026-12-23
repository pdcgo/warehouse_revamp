import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { products } from "../../../.storybook/fixtures";
import { ProductIdentityCard } from "./ProductIdentityCard";

// WHICH PRODUCT a dialog is about (an-act-names-its-record-and-its-status-move) — its picture, its name, its code to copy.
const KOPI = products.find((product) => product.id === 71n)!;

const meta = {
  title: "Features/Products/ProductIdentityCard",
  component: ProductIdentityCard,
  args: { product: KOPI, testId: "product-identity" },
  render: (args) => (
    <Box maxW="md">
      <ProductIdentityCard {...args} />
    </Box>
  ),
} satisfies Meta<typeof ProductIdentityCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("product-identity-title")).toHaveTextContent("Kopi Arabika 250g");
    await expect(canvas.getByTestId("product-identity-code")).toHaveTextContent("SKU-KOPI-250");
  },
};
