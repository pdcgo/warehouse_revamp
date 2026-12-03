import type { Meta, StoryObj } from "@storybook/react-vite";
import { HStack } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { MarketplaceBadge, description } from "./MarketplaceBadge";

const meta = {
  title: "Components/Badges/MarketplaceBadge",
  component: MarketplaceBadge,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { marketplace: Marketplace.SHOPEE },
} satisfies Meta<typeof MarketplaceBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Shopee: Story = {};

export const Tokopedia: Story = { args: { marketplace: Marketplace.TOKOPEDIA } };

export const Compact: Story = { args: { marketplace: Marketplace.LAZADA, size: "sm" } };

// HOW MANY, INSIDE THE BADGE (a-store-count-sits-in-its-badge) — a supplier's three Shopee stores read "Shopee ×3", the
// count a step quieter than the name; one shows no count.
export const WithACount: Story = {
  args: { count: 3 },
  play: async ({ canvasElement }) => {
    const badge = within(canvasElement).getByTestId(`marketplace-badge-${Marketplace.SHOPEE}`);
    await expect(badge).toHaveTextContent("Shopee×3");
  },
};

export const ACountOfOneShowsNone: Story = {
  args: { count: 1 },
  play: async ({ canvasElement }) => {
    const badge = within(canvasElement).getByTestId(`marketplace-badge-${Marketplace.SHOPEE}`);
    await expect(badge).toHaveTextContent(/^Shopee$/);
  },
};

// The whole point of the component: ONE place owns marketplace → colour, so a marketplace looks the
// same in every table, dropdown and detail panel. Seeing them together is how that mapping stays a
// decision rather than independent guesses — review it in BOTH colour modes (toolbar), since every
// colour here is tuned per mode. Each carries its LOGO before the name; Other has none
// (a-marketplace-and-a-courier-carry-their-logo).
export const EveryMarketplace: Story = {
  render: () => (
    <HStack gap="2" wrap="wrap">
      {[
        Marketplace.SHOPEE,
        Marketplace.TOKOPEDIA,
        Marketplace.LAZADA,
        Marketplace.TIKTOK,
        Marketplace.BLIBLI,
        Marketplace.BUKALAPAK,
        Marketplace.OTHER,
      ].map((m) => (
        <MarketplaceBadge key={m} marketplace={m} />
      ))}
    </HStack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId(`marketplace-badge-${Marketplace.SHOPEE}`)).toHaveTextContent("Shopee");
    await expect(canvas.getByTestId(`marketplace-badge-${Marketplace.TIKTOK}`)).toHaveTextContent("TikTok");

    for (const m of [Marketplace.SHOPEE, Marketplace.TOKOPEDIA, Marketplace.LAZADA, Marketplace.TIKTOK, Marketplace.BLIBLI, Marketplace.BUKALAPAK]) {
      const badge = canvas.getByTestId(`marketplace-badge-${m}`);
      // The logo comes first, and says nothing: the name is what is read.
      await expect(badge.firstElementChild).toHaveAttribute("data-testid", `brand-logo-marketplace-${m}`);
      await expect(badge.firstElementChild).toHaveAttribute("aria-hidden", "true");
    }
    await expect(within(canvas.getByTestId(`marketplace-badge-${Marketplace.OTHER}`)).queryByTestId(/^brand-logo-/)).toBeNull();
  },
};

// An unrecognised marketplace must still render — gray and labelled, never a crash and never a
// borrowed colour that would read as a different storefront.
export const Unknown: Story = {
  args: { marketplace: Marketplace.UNSPECIFIED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId(`marketplace-badge-${Marketplace.UNSPECIFIED}`)).toBeInTheDocument();
  },
};
