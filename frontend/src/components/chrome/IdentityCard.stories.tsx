import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge, Text } from "@chakra-ui/react";
import { PackageOpen } from "lucide-react";
import { expect, within } from "storybook/test";

import { IdentityCard, description } from "./IdentityCard";

const meta = {
  title: "Components/Chrome/IdentityCard",
  component: IdentityCard,
  args: {
    icon: PackageOpen,
    title: "JNE-88120042",
    under: (
      <Text fontSize="sm" color="fg.muted">
        #503 · Toko Melati
      </Text>
    ),
    status: <Badge colorPalette="info">Arrived</Badge>,
    testId: "identity",
  },
  parameters: { docs: { description: { component: description } } },
} satisfies Meta<typeof IdentityCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** WHICH RECORD — its icon, what names it over a quieter line, its status at the right. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("identity-title")).toHaveTextContent("JNE-88120042");
    await expect(canvas.getByTestId("identity")).toHaveTextContent("#503 · Toko Melati");
    await expect(canvas.getByTestId("identity-status")).toHaveTextContent("Arrived");
  },
};

/** A NAME ALONE — no second line and no status: no empty cell is drawn for either. */
export const ANameAlone: Story = {
  args: { under: undefined, status: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("identity-title")).toBeVisible();
    await expect(canvas.queryByTestId("identity-status")).toBeNull();
  },
};
