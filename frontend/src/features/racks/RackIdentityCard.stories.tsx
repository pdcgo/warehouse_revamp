import { create } from "@bufbuild/protobuf";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { RackSchema } from "../../gen/warehouse/inventory/v1/rack_pb";
import { RackIdentityCard } from "./RackIdentityCard";

// WHICH RACK A DIALOG ACTS ON — at the top of Pindah Rak, Catat Sampel, Laporkan Temuan and the rack's delete
// (an-act-names-its-record-and-its-status-move).

const meta = {
  title: "Features/Racks/RackIdentityCard",
  component: RackIdentityCard,
  args: { rack: create(RackSchema, { id: 41n, code: "A-01-1", name: "Aisle A bawah" }), testId: "identity" },
  render: (args) => (
    <Box maxW="md">
      <RackIdentityCard {...args} />
    </Box>
  ),
} satisfies Meta<typeof RackIdentityCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByTestId("identity");
    const code = within(card).getByText("A-01-1").getBoundingClientRect();
    await expect(within(card).getByText("Aisle A bawah").getBoundingClientRect().top).toBeGreaterThanOrEqual(code.bottom - 2);
  },
};

/** A rack is not always named — the code stands alone. */
export const WithoutAName: Story = {
  name: "Without a name",
  args: { rack: create(RackSchema, { id: 43n, code: "B-02-1" }) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("identity")).toHaveTextContent(/^B-02-1$/);
  },
};
