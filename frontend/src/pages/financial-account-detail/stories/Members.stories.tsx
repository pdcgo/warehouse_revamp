import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen } from "storybook/test";

import { expectedBalance } from "../../../../.storybook/financialAccountFixtures";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { ACCOUNT_DETAIL_META, AtKasGudang, BCA_OPS, KAS, loaded } from "./kit";

// ACCOUNT DETAIL — A MEMBER READS AN ACCOUNT AND MOVES NOTHING (seeing-is-team-wide-moving-is-admin-and-up): a selling
// team's CS and a warehouse's Staff see the account, its balance and its statement, and are offered no Add / Withdraw
// Capital, no Transfer and no Match Balance — acceptance financial_account/capital.md 11, transfer.md 12 and
// reconcile.md 13, one story per role.

const meta = {
  title: "Pages/Every Team/Accounts/Detail/Members",
  ...ACCOUNT_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function movesNothing(canvasElement: HTMLElement, id: bigint, balance: number) {
  const canvas = await loaded(canvasElement, balance);

  // capital.md 11 — no Add / Withdraw Capital (it lives in the ⋯, which is not drawn).
  await expect(canvas.queryByTestId(`account-actions-${id}`)).toBeNull();
  await expect(screen.queryByTestId(`account-capital-${id}`)).toBeNull();
  await expect(screen.queryByText("Add / Withdraw Capital")).toBeNull();
  // transfer.md 12 — no Transfer button.
  await expect(canvas.queryByTestId(`account-transfer-button-${id}`)).toBeNull();
  // reconcile.md 13 — no Match Balance button.
  await expect(canvas.queryByTestId(`account-reconcile-button-${id}`)).toBeNull();
  await expect(screen.queryByText("Match Balance")).toBeNull();
}

/** capital.md 11 · transfer.md 12 · reconcile.md 13 — `selling:cs` (Account 1 Rp 1.000.000 / active) → no Add / Withdraw Capital, no Transfer button, no Match Balance button on the account. */
export const ASellingCsMovesNothing: Story = {
  name: "capital 11 · transfer 12 · reconcile 13 — selling CS",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => movesNothing(canvasElement, BCA_OPS.id, expectedBalance["1301"]!),
};

/** capital.md 11 · transfer.md 12 · reconcile.md 13 — `warehouse:staff` (Account 1 Rp 1.000.000 / active) → no Add / Withdraw Capital, no Transfer button, no Match Balance button on the account. */
export const AWarehouseStaffMovesNothing: Story = {
  name: "capital 11 · transfer 12 · reconcile 13 — warehouse staff",
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
  render: () => <AtKasGudang />,
  play: async ({ canvasElement }) => movesNothing(canvasElement, KAS.id, expectedBalance["1306"]!),
};
