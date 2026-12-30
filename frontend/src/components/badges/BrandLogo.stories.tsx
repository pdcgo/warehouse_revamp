import type { Meta, StoryObj } from "@storybook/react-vite";
import { HStack, Stack, Text } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { BrandLogo, description } from "./BrandLogo";
import { marketplaceLabel } from "./MarketplaceBadge";

// A MARKETPLACE AND A COURIER CARRY THEIR LOGO (a-marketplace-and-a-courier-carry-their-logo) — before the name, never in
// its place. Review it in BOTH colour modes (toolbar): in dark mode each logo sits on a small white plate.

const meta = {
  title: "Components/Badges/BrandLogo",
  component: BrandLogo,
  parameters: { docs: { description: { component: description } } },
  args: { marketplace: Marketplace.SHOPEE },
} satisfies Meta<typeof BrandLogo>;

export default meta;
type Story = StoryObj<typeof meta>;

const MARKETPLACES = [
  Marketplace.SHOPEE,
  Marketplace.TOKOPEDIA,
  Marketplace.LAZADA,
  Marketplace.TIKTOK,
  Marketplace.BLIBLI,
  Marketplace.BUKALAPAK,
];

/** The couriers with a logo, by code — every code the shipment service seeds, then the ones approved ahead of a channel. */
const COURIERS: [code: string, name: string][] = [
  ["jne", "JNE"],
  ["jnt", "J&T"],
  ["sicepat", "SiCepat"],
  ["spx", "SPX Express"],
  ["grabexpress", "GrabExpress"],
  ["jntcargo", "J&T Cargo"],
  ["lex", "LEX"],
  ["gosend", "GoSend"],
  ["anteraja", "AnterAja"],
  ["pos", "Pos Indonesia"],
  ["tiki", "TIKI"],
  ["ncs", "NCS"],
  ["ninja", "Ninja Xpress"],
  ["lion", "Lion Parcel"],
  ["idexpress", "ID Express"],
  ["sap", "SAP Express"],
  ["wahana", "Wahana"],
];

/** The brands that ARE a wordmark — drawn wide. J&T's and NCS's are the owner's pick over their app icons. */
const WORDMARKS = ["jne", "jnt", "jntcargo", "tiki", "ncs", "grabexpress", "lex"];

const size = (el: Element) => {
  const box = el.getBoundingClientRect();
  return [Math.round(box.width), Math.round(box.height)];
};

/** Every marketplace with a logo — a square icon, 16 × 16, carrying its file. Other has none and draws nothing. */
export const EveryMarketplace: Story = {
  render: () => (
    <Stack gap="2">
      {[...MARKETPLACES, Marketplace.OTHER].map((m) => (
        <HStack key={m} gap="1.5">
          <BrandLogo marketplace={m} />
          <Text textStyle="sm">{marketplaceLabel(m)}</Text>
        </HStack>
      ))}
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const m of MARKETPLACES) {
      const logo = canvas.getByTestId(`brand-logo-marketplace-${m}`);
      await expect(size(logo)).toEqual([16, 16]);
      await expect((logo as HTMLElement).style.backgroundImage).toMatch(/^url\(/);
      // Decorative — the name beside it is what is read.
      await expect(logo).toHaveAttribute("aria-hidden", "true");
      await expect(logo.tagName).toBe("SPAN");
    }
    await expect(canvas.queryByTestId(`brand-logo-marketplace-${Marketplace.OTHER}`)).toBeNull();
  },
};

/**
 * Every courier with a logo, by its code — the wordmarks (JNE, J&T, J&T Cargo, TIKI, NCS, Grab, LEX) 32 × 12, the rest
 * square. Every code the shipment service seeds is here: a seeded courier with no logo is the gap this story catches.
 */
export const EveryCourier: Story = {
  render: () => (
    <Stack gap="2">
      {COURIERS.map(([code, name]) => (
        <HStack key={code} gap="1.5">
          <BrandLogo courier={code} />
          <Text textStyle="sm">{name}</Text>
        </HStack>
      ))}
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const [code] of COURIERS) {
      const logo = canvas.getByTestId(`brand-logo-courier-${code}`);
      await expect(size(logo)).toEqual(WORDMARKS.includes(code) ? [32, 12] : [16, 16]);
      await expect((logo as HTMLElement).style.backgroundImage).toMatch(/^url\(/);
    }
  },
};

/** THREE SIZES — `sm` beside 12px text, `md` beside 14px text, `lg` alone in a card's picture; a wordmark wider than it is tall. */
export const ThreeSizes: Story = {
  render: () => (
    <Stack gap="3">
      {(["sm", "md", "lg"] as const).map((s) => (
        <HStack key={s} gap="3" data-testid={`size-${s}`}>
          <BrandLogo courier="sicepat" size={s} />
          <BrandLogo courier="jne" size={s} />
        </HStack>
      ))}
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const sizesOf = (s: string) => {
      const line = within(within(canvasElement).getByTestId(`size-${s}`));
      return [size(line.getByTestId("brand-logo-courier-sicepat")), size(line.getByTestId("brand-logo-courier-jne"))];
    };
    await expect(sizesOf("sm")).toEqual([[16, 16], [32, 12]]);
    await expect(sizesOf("md")).toEqual([[20, 20], [40, 14]]);
    await expect(sizesOf("lg")).toEqual([[32, 32], [48, 20]]);
  },
};

/** A courier added after the map was written has no logo yet — nothing is drawn, the badge shows its name alone. */
export const ANewCourierDrawsNothing: Story = {
  args: { marketplace: undefined, courier: "kurir-baru" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId(/^brand-logo-/)).toBeNull();
  },
};
