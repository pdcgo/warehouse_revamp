import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { financialAccounts, expectedBalance } from "../../../../.storybook/financialAccountFixtures";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { FinancialAccountStatus } from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { ACCOUNTS_META, rp } from "./kit";

// ACCOUNTS — A MEMBER READS, NEVER SETS UP (seeing-is-team-wide-moving-is-admin-and-up): a selling team's CS and a
// warehouse's Staff see every live account with its balance, and are offered no New Account and no action on any row —
// acceptance financial_account/account.md 40. The archived ones stay out of the list, as for everybody.

const meta = {
  title: "Pages/FinancialAccount/Accounts/Members",
  ...ACCOUNTS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The team's live accounts, from the stub's book. */
const liveOf = (team: bigint) => financialAccounts.filter((a) => a.teamId === team && a.status === FinancialAccountStatus.ACTIVE);
const archivedOf = (team: bigint) => financialAccounts.filter((a) => a.teamId === team && a.status === FinancialAccountStatus.ARCHIVED);

async function readsButCannotAdd(canvasElement: HTMLElement, team: bigint) {
  const canvas = within(canvasElement);
  const live = liveOf(team);

  // Every live account shown, with its balance.
  for (const a of live) {
    await waitFor(() => expect(canvas.getByTestId(`account-balance-${a.id}`)).toHaveTextContent(rp(expectedBalance[a.id.toString()]!)), {
      timeout: 4000,
    });
  }
  await expect(canvas.getAllByTestId(/^account-row-\d+$/)).toHaveLength(live.length);
  for (const a of archivedOf(team)) {
    await expect(canvas.queryByTestId(`account-row-${a.id}`)).toBeNull();
  }

  // Cannot add: New Account is not offered.
  await expect(canvas.queryByTestId("open-create-account")).toBeNull();

  // No action on any row — no ⋯, no Transfer, no Match Balance, no Restore.
  await expect(canvasElement.querySelectorAll('[data-testid^="account-actions-"]')).toHaveLength(0);
  await expect(canvasElement.querySelectorAll('[data-testid^="account-transfer-button-"]')).toHaveLength(0);
  await expect(canvasElement.querySelectorAll('[data-testid^="account-reconcile-button-"]')).toHaveLength(0);
  await expect(canvasElement.querySelectorAll('[data-testid^="account-restore-button-"]')).toHaveLength(0);
}

/** account.md 40 — `selling:cs` wants to add an account → cannot add, *New Account* not offered; the accounts still shown with their balances, with no actions. */
export const ASellingCsCannotAddAnAccount: Story = {
  name: "account 40 · selling CS reads, cannot add",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => readsButCannotAdd(canvasElement, 12n),
};

/** account.md 40 — `warehouse:staff` wants to add an account → cannot add, *New Account* not offered; the 2 accounts still shown with their balances, with no actions. */
export const AWarehouseStaffCannotAddAnAccount: Story = {
  name: "account 40 · warehouse staff reads, cannot add",
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
  play: async ({ canvasElement }) => {
    // Gudang Pusat holds two live accounts — the given's "the 2 accounts".
    await expect(liveOf(11n)).toHaveLength(2);
    await readsButCannotAdd(canvasElement, 11n);
  },
};
