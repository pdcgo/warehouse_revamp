import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, Stack } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { products } from "../../../.storybook/fixtures";
import { userEvent } from "../../lib/userEventStory";
import { ProductListItem, description } from "./ProductListItem";

const product = products[0]!;

const meta = {
  title: "Components/Products/ProductListItem",
  component: ProductListItem,
  parameters: {
    docs: { description: { component: description } },
  },
  args: {
    product: { id: product.id, teamId: product.teamId, productCode: product.productCode, name: product.name },
  },
} satisfies Meta<typeof ProductListItem>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithStock: Story = { args: { stock: 42n } };

export const WithTeamName: Story = { args: { teamName: "Gudang Pusat", stock: 42n } };

export const Large: Story = { args: { size: "lg", stock: 42n } };

export const WithAction: Story = {
  args: { stock: 42n, action: <Button size="xs">Pick</Button> },
};

export const InAList: Story = {
  render: () => (
    <Stack gap="3" w="lg">
      {products.map((p) => (
        <ProductListItem key={p.id.toString()} product={p} stock={BigInt(p.reservedStock)} />
      ))}
    </Stack>
  ),
};

// ⚠ THE BUG THIS PINS: `stock` is optional AND `0n` is falsy, so the "show it?" test has to be
// `!== undefined`. A plain `if (stock)` hides the out-of-stock case — which is the single most
// important number on the row. Nothing about the rendered output makes that mistake visible, so it
// gets a test rather than a comment.
export const ZeroStockStillShows: Story = {
  args: { stock: 0n },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const badge = canvas.getByTestId(`product-list-item-stock-${product.id}`);
    await expect(badge).toBeInTheDocument();
    await expect(badge).toHaveTextContent(/out of stock/i);
  },
};

// Omitting `stock` is the "optional show" case and means the caller has no stock figure — which is
// NOT the same as zero, and must render no badge at all rather than a confident "out of stock".
export const NoStockFigureShowsNoBadge: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId(`product-list-item-stock-${product.id}`)).toBeNull();
  },
};

// `ongoing` follows the OPPOSITE rule to `stock`: nothing ongoing is the normal state of most
// products, so a badge saying so on every row would be noise. Shown only when > 0.
export const OngoingOnlyWhenThereIsSome: Story = {
  args: { stock: 3n, ongoing: 12n },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId(`product-list-item-ongoing-${product.id}`)).toHaveTextContent("12");
  },
};

export const OngoingZeroIsHidden: Story = {
  args: { stock: 3n, ongoing: 0n },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId(`product-list-item-ongoing-${product.id}`)).toBeNull();
  },
};

// ⚠ THE COVER IS A CONTROL ONLY WHEN SOMEBODY CAN DO SOMETHING WITH IT.
//
// With `onImageClick` the avatar has to be a real button — reachable by keyboard and announced with
// the product's name, because a picture labelled "image" tells a screen-reader user nothing about
// WHICH product they are about to open. Without the prop there must be no button at all: a focusable
// element that does nothing is a stop on every keyboard user's way through a long list.
export const ClickableCoverIsARealButton: Story = {
  args: { stock: 42n, onImageClick: () => {} },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const image = canvas.getByTestId(`product-list-item-image-${product.id}`);
    await expect(image.tagName).toBe("BUTTON");
    await expect(image).toHaveAccessibleName(new RegExp(product.name, "i"));

    await userEvent.click(image);
    await expect(image).toBeEnabled();
  },
};

// A COPYABLE SKU (the products list: *"sku copyable"*) — the SKU becomes CopyText, a button named for what it copies.
// Without the prop it stays plain text, which StaticCoverHasNoButton below also pins (no button anywhere).
export const CopyableProductCode: Story = {
  args: { productCodeCopyable: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const productCode = canvas.getByTestId(`product-list-item-sku-${product.id}`);

    await expect(productCode.tagName).toBe("BUTTON");
    await expect(productCode).toHaveAccessibleName(new RegExp(product.productCode));
    await expect(productCode).toHaveTextContent(product.productCode);
  },
};

// The other half of the rule: the default row has no control on its cover.
export const StaticCoverHasNoButton: Story = {
  args: { stock: 42n },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId(`product-list-item-image-${product.id}`)).toBeNull();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

// A product with no name falls back to its SKU — and then must NOT repeat that SKU on the line
// underneath, which would read as two different identifiers.
export const NamelessProductDoesNotRepeatItsProductCode: Story = {
  args: { product: { id: 77n, productCode: "SKU-ONLY" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getAllByText("SKU-ONLY")).toHaveLength(1);
  },
};
