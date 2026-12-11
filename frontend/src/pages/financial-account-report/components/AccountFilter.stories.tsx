import { useEffect, useState } from "react";

import { create } from "@bufbuild/protobuf";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { InAnOpenDialog, keepsTheFocusOnceTheListLands } from "../../../components/pickers/pickerDialogStory";
import {
  type FinancialAccount,
  FinancialAccountProvider,
  FinancialAccountSchema,
} from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { AccountFilter } from "./AccountFilter";

// The account report's account filter: the whole team, or one account — the accounts are the page's, loaded whole and
// filtered in the field.

const ACCOUNTS: FinancialAccount[] = [
  create(FinancialAccountSchema, { id: 1301n, name: "BCA Operasional", provider: FinancialAccountProvider.BCA }),
  create(FinancialAccountSchema, { id: 1302n, name: "BCA Gaji", provider: FinancialAccountProvider.BCA }),
  create(FinancialAccountSchema, { id: 1309n, name: "Kas Melati", provider: FinancialAccountProvider.CASH }),
];

const meta = {
  title: "Pages/Every Team/Accounts/Report/AccountFilter",
  component: AccountFilter,
  args: { accounts: ACCOUNTS, value: 0n, onChange: fn(), loaded: true },
} satisfies Meta<typeof AccountFilter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One account picked from the URL reads its name. */
export const Prefilled: Story = {
  name: "A prefilled account reads its name",
  args: { value: 1309n },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByTestId("account-report-account")).toHaveValue("Kas Melati"));
  },
};

// A DIALOG STARTING ON IT KEEPS THE FOCUS ONCE THE ACCOUNTS LAND (#394, the app's dialog rule — pickerDialogStory).
// The accounts are the page's, so the story hands them over late itself, once the
// field has the focus — as the page's own read would. The picker used to draw its field afresh when they landed (a
// `key`, loading → ready) and the focus fell to the page; now the field stays, keeps the focus, and still reads the
// prefilled account's name.
let landAccounts: (() => void) | undefined;

function AccountsLandLater({ onChange }: { onChange: (accountId: bigint) => void }) {
  const [accounts, setAccounts] = useState<FinancialAccount[] | null>(null);

  useEffect(() => {
    landAccounts = () => setAccounts(ACCOUNTS);
    return () => {
      landAccounts = undefined;
    };
  }, []);

  return (
    <InAnOpenDialog testId="account-report-account-dialog">
      <AccountFilter accounts={accounts ?? []} loaded={accounts !== null} value={1309n} onChange={onChange} />
    </InAnOpenDialog>
  );
}

export const ADialogStartingOnItKeepsTheFocus: Story = {
  name: "A dialog starting on it keeps the focus once the accounts land",
  render: (args) => <AccountsLandLater onChange={args.onChange} />,
  play: async () => {
    const dialog = await screen.findByTestId("account-report-account-dialog");

    await keepsTheFocusOnceTheListLands({
      field: () => within(dialog).getByTestId("account-report-account"),
      options: () => within(dialog).queryAllByTestId(/^account-report-account-option-/),
      release: () => landAccounts!(),
    });
    await waitFor(() => expect(within(dialog).getByTestId("account-report-account")).toHaveValue("Kas Melati"));
  },
};
