import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge, HStack } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { SettlementSourceBadge, description } from "./SettlementSourceBadge";
import i18n from "../../i18n/config";

const meta = {
  title: "Components/Badges/SettlementSourceBadge",
  component: SettlementSourceBadge,
  parameters: { docs: { description: { component: description } } },
  args: { source: "importer" },
} satisfies Meta<typeof SettlementSourceBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The three sources side by side — one colour and icon each. */
export const AllThree: Story = {
  render: () => (
    <HStack>
      <SettlementSourceBadge source="importer" />
      <SettlementSourceBadge source="manual" actor="Budi" />
      <SettlementSourceBadge source="order" />
    </HStack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("source-badge-importer")).toHaveTextContent("Import");
    await expect(canvas.getByTestId("source-badge-order")).toHaveTextContent("Order");
  },
};

/** A manual entry names who typed it — nothing checks a typed amount, so the name is the control. */
export const ManualNamesWhoTypedIt: Story = {
  args: { source: "manual", actor: "Budi" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("source-badge-manual")).toHaveTextContent("Manual · Budi");
  },
};

/** Only a manual entry carries a name — an import or an order post has no person behind it. */
export const OnlyManualCarriesAName: Story = {
  args: { source: "importer", actor: "Budi" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("source-badge-importer")).not.toHaveTextContent("Budi");
  },
};

const backgroundOf = (el: Element) => getComputedStyle(el).backgroundColor;

/**
 * A wallet transaction synced from the extension has its OWN badge — Extension, in the theme's blue — not the
 * import's teal (the-source-is-a-badge, owner A, backlog #283). Like an import it names no person. The hidden
 * plain blue badge is the reference the colour is measured against.
 */
export const ExtensionHasItsOwnBadge: Story = {
  render: () => (
    <HStack>
      <SettlementSourceBadge source="importer" />
      <SettlementSourceBadge source="extension" actor="Budi" />
      <Badge size="sm" colorPalette="blue" display="none" data-testid="reference-blue" />
    </HStack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const synced = canvas.getByTestId("source-badge-extension");

    await expect(synced).toHaveTextContent("Extension");
    await expect(synced).not.toHaveTextContent("Import");
    await expect(synced).not.toHaveTextContent("Budi");
    await expect(backgroundOf(synced)).toBe(backgroundOf(canvas.getByTestId("reference-blue")));
    await expect(backgroundOf(synced)).not.toBe(backgroundOf(canvas.getByTestId("source-badge-importer")));
  },
};

/** The same in Bahasa Indonesia — *Ekstensi* beside *Impor*. */
export const ExtensionInIndonesian: Story = {
  render: () => (
    <HStack>
      <SettlementSourceBadge source="importer" />
      <SettlementSourceBadge source="extension" />
    </HStack>
  ),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("source-badge-extension")).toHaveTextContent("Ekstensi");
    await expect(canvas.getByTestId("source-badge-importer")).toHaveTextContent("Impor");
  },
};

/**
 * ONE OF THE MARKETPLACE'S DEDUCTIONS has its OWN badge (the-create-deductions-are-sourced-order-create-deduction,
 * #498) — ⚠ *Rincian order* in purple with a receipt, never the order's gray nor the import's teal. Posted by the
 * order's placement, it names no person. Indonesian, as the owner reads it; the words come from the catalogue.
 */
export const OrderCreateDeductionHasItsOwnBadge: Story = {
  render: () => (
    <HStack>
      <SettlementSourceBadge source="order" />
      <SettlementSourceBadge source="importer" />
      <SettlementSourceBadge source="order_create_deduction" actor="Ani" />
      <Badge size="sm" colorPalette="purple" display="none" data-testid="reference-purple" />
    </HStack>
  ),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const deduction = canvas.getByTestId("source-badge-order_create_deduction");

    await expect(deduction).toHaveTextContent(i18n.t("orderSettlement.source.order_create_deduction"));
    await expect(deduction).not.toHaveTextContent(i18n.t("orderSettlement.source.order"));
    await expect(deduction).not.toHaveTextContent("Ani");
    await expect(deduction.querySelector("svg")).not.toBeNull();
    await expect(backgroundOf(deduction)).toBe(backgroundOf(canvas.getByTestId("reference-purple")));
    await expect(backgroundOf(deduction)).not.toBe(backgroundOf(canvas.getByTestId("source-badge-order")));
    await expect(backgroundOf(deduction)).not.toBe(backgroundOf(canvas.getByTestId("source-badge-importer")));
  },
};
