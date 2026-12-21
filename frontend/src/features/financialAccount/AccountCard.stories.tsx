import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { Box, Stack, Text } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import {
  FinancialAccountProvider,
  FinancialAccountSchema,
  FinancialAccountType,
} from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { AccountCard } from "./AccountCard";

// AN ACCOUNT AS ITS IDENTITY (the-paying-account-is-an-identity) — its kind's icon in a tile, the name, under it the
// provider and the number's last four; what the account is to this record at its right end.

const BCA = create(FinancialAccountSchema, {
  id: 12n,
  type: FinancialAccountType.BANK_ACCOUNT,
  provider: FinancialAccountProvider.BCA,
  accountNumber: "1234567890",
  name: "BCA Operasional",
});

const meta = {
  title: "Features/FinancialAccount/AccountCard",
  component: AccountCard,
  args: {
    account: BCA,
    name: "BCA Operasional",
    testId: "account",
    nameTestId: "account-name",
    numberTestId: "account-number",
  },
  render: (args) => (
    <Box maxW="sm">
      <AccountCard {...args} />
    </Box>
  ),
} satisfies Meta<typeof AccountCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The name, the provider, and only the number's last four. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("account-name")).toHaveTextContent("BCA Operasional");
    await expect(canvas.getByTestId("account")).toHaveTextContent("BCA");
    await expect(canvas.getByTestId("account-number")).toHaveTextContent(/^•••7890$/);
    await expect(canvas.getByTestId("account")).not.toHaveTextContent("1234567890");
  },
};

/** WHAT IT IS TO THE RECORD at the right end — a refund's amount. */
export const WithAmount: Story = {
  args: { trailing: <Text fontWeight="bold" data-testid="amount">Rp 65.000</Text> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = canvas.getByTestId("account").getBoundingClientRect();
    const amount = canvas.getByTestId("amount").getBoundingClientRect();
    await expect(card.right - amount.right).toBeLessThanOrEqual(16);
  },
};

/** NOT READ YET — the stand-in name alone, no provider line. */
export const NotReadYet: Story = {
  args: { account: undefined, name: "Account #12" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("account-name")).toHaveTextContent("Account #12");
    await expect(canvas.queryByTestId("account-number")).toBeNull();
  },
};

/** ITS GROUND — grey on a white section, white inside a grey step. */
export const OnEitherGround: Story = {
  render: (args) => (
    <Stack gap="4" maxW="sm">
      <Box bg="bg" p="3" borderWidth="1px" borderRadius="l2">
        <AccountCard {...args} ground="muted" testId="on-white" />
      </Box>
      <Box bg="bg.muted" p="3" borderRadius="l2">
        <AccountCard {...args} ground="bg" testId="on-grey" />
      </Box>
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const onWhite = getComputedStyle(canvas.getByTestId("on-white")).backgroundColor;
    const onGrey = getComputedStyle(canvas.getByTestId("on-grey")).backgroundColor;
    await expect(onWhite).not.toBe(onGrey);
  },
};
