import { create } from "@bufbuild/protobuf";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { OpnamePlan, OpnameSessionSchema } from "../../gen/warehouse/inventory/v1/opname_pb";
import { OpnameIdentityCard } from "./OpnameIdentityCard";

// WHICH COUNT A DIALOG ACTS ON — at the top of Batalkan Opname and Finalisasi's confirm
// (an-act-names-its-record-and-its-status-move).

const session = create(OpnameSessionSchema, {
  id: 15n,
  plan: OpnamePlan.ALL,
  rowCount: 6n,
  countedRowCount: 3n,
  rackCount: 3n,
  productCount: 5n,
});

const meta = {
  title: "Features/Opname/OpnameIdentityCard",
  component: OpnameIdentityCard,
  args: { session, testId: "identity" },
  render: (args) => (
    <Box maxW="md">
      <OpnameIdentityCard {...args} />
    </Box>
  ),
} satisfies Meta<typeof OpnameIdentityCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Its number, how far it has got, and its kind. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByTestId("identity");
    await expect(card).toHaveTextContent("#15");
    await expect(card).toHaveTextContent("3 / 6 rows");
    await expect(card).toHaveTextContent("All racks");
  },
};
