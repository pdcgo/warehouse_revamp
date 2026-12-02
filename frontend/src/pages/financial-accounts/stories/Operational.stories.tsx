import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { account, expectedBalance } from "../../../../.storybook/financialAccountFixtures";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { ACCOUNTS_META, BCA_OPS, loaded, openMenu, rp } from "./kit";

// ACCOUNTS — Mark / Unmark Operational ASKS FIRST (owner, `operational-asks-before-it-changes`): the row's ⋯ opens a
// confirm saying what the mark does, and nothing changes until it is confirmed. For the owner of a selling team and for
// a warehouse's Admin, who keeps the accounts (the-warehouse-admin-equals-the-owner-except-money) — acceptance
// financial_account/account.md 29, 30, 32 (27, the selling side's mark, is ./Actions.stories.tsx › Mark operational).

const meta = {
  title: "Pages/FinancialAccount/Accounts/Operational",
  ...ACCOUNTS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const KAS_GUDANG = account("Kas Gudang");
const BCA_GUDANG = account("BCA Gudang");

/** Gudang Pusat's list, loaded — its two accounts drawn with their balances. */
async function loadedWarehouse(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId(`account-balance-${BCA_GUDANG.id}`)).toHaveTextContent(rp(expectedBalance["1307"]!)), {
    timeout: 4000,
  });

  return canvas;
}

/** The confirm is open, saying `message` — and the account's mark is still what it was. */
async function asksFirst(canvas: ReturnType<typeof within>, id: bigint, message: RegExp, markedBefore: boolean) {
  const confirm = await screen.findByTestId("confirm-action");
  await waitFor(() => expect(confirm).toBeVisible());
  await expect(screen.getByText(message)).toBeVisible();

  // Nothing changes until it is confirmed.
  if (markedBefore) {
    await expect(canvas.getByTestId(`account-operational-${id}`)).toBeInTheDocument();
  } else {
    await expect(canvas.queryByTestId(`account-operational-${id}`)).toBeNull();
  }

  await userEvent.click(confirm);

  if (markedBefore) {
    await waitFor(() => expect(canvas.queryByTestId(`account-operational-${id}`)).toBeNull());
  } else {
    await canvas.findByTestId(`account-operational-${id}`);
  }
}

/** account.md 29 — `warehouse:admin` wants to choose which accounts pay (Account 1 not operational) → mark operational → asks first. */
export const AWarehouseAdminsMarkAsksFirst: Story = {
  name: "account 29 · warehouse admin's mark asks first",
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loadedWarehouse(canvasElement);

    await openMenu(canvas, BCA_GUDANG.id);
    await userEvent.click(screen.getByTestId(`account-mark-operational-${BCA_GUDANG.id}`));

    await asksFirst(canvas, BCA_GUDANG.id, /can then be picked to pay restocks and expenses/, false);
  },
};

/** account.md 30 — `selling:owner` wants to choose which accounts pay (Account 1 operational) → unmark operational → asks first. */
export const AnOwnersUnmarkAsksFirst: Story = {
  name: "account 30 · owner's unmark asks first",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await openMenu(canvas, BCA_OPS.id);
    await userEvent.click(screen.getByTestId(`account-unmark-operational-${BCA_OPS.id}`));

    await asksFirst(canvas, BCA_OPS.id, /will no longer be offered to pay restocks and expenses/, true);
  },
};

/** account.md 32 — `warehouse:admin` wants to choose which accounts pay (Account 1 operational) → unmark operational → asks first. */
export const AWarehouseAdminsUnmarkAsksFirst: Story = {
  name: "account 32 · warehouse admin's unmark asks first",
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loadedWarehouse(canvasElement);

    await openMenu(canvas, KAS_GUDANG.id);
    await userEvent.click(screen.getByTestId(`account-unmark-operational-${KAS_GUDANG.id}`));

    await asksFirst(canvas, KAS_GUDANG.id, /will no longer be offered to pay restocks and expenses/, true);
  },
};
