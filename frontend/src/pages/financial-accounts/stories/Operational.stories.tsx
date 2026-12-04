import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { account, expectedBalance } from "../../../../.storybook/financialAccountFixtures";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { ACCOUNTS_META, BCA_GAJI, BCA_OPS, loaded, openMenu, rp } from "./kit";

// ACCOUNTS — NO OPERATIONAL MARK (owner, `any-active-account-pays`): any active account of the team pays a restock, a
// Biaya or a payment, so nothing marks one. The row's ⋯ has no *Tandai / Hapus Tanda Operasional*, there is no confirm
// for it, and no row wears an Operasional badge — not even an account the fixtures still carry as marked (BCA
// Operasional, Kas Gudang). For the owner of a selling team and for a warehouse's Admin, who keeps the accounts
// (the-warehouse-admin-equals-the-owner-except-money). Replaces account.md 29, 30, 32's mark / unmark stories.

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

/** The row's ⋯ is open — Ubah is there, and neither half of the mark is; the row wears no Operasional badge. */
async function noMarkIn(canvas: ReturnType<typeof within>, id: bigint) {
  await openMenu(canvas, id);
  await waitFor(() => expect(screen.getByTestId(`account-edit-${id}`)).toBeVisible());
  await expect(screen.queryByTestId(`account-mark-operational-${id}`)).toBeNull();
  await expect(screen.queryByTestId(`account-unmark-operational-${id}`)).toBeNull();
  await expect(screen.queryAllByText(/Operational/)).toHaveLength(0);
  await expect(canvas.queryByTestId(`account-operational-${id}`)).toBeNull();
}

/** `selling:owner` — BCA Operasional (once marked) and BCA Gaji (never marked) offer no mark, and neither is badged. */
export const AnOwnerHasNoMark: Story = {
  name: "No mark · owner",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await noMarkIn(canvas, BCA_OPS.id);
    await expect(canvas.queryByTestId(`account-operational-${BCA_GAJI.id}`)).toBeNull();
  },
};

/** `warehouse:admin` — Kas Gudang (once marked) and BCA Gudang (never marked) alike: no mark, no badge. */
export const AWarehouseAdminHasNoMark: Story = {
  name: "No mark · warehouse admin",
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loadedWarehouse(canvasElement);

    await noMarkIn(canvas, KAS_GUDANG.id);
    await expect(canvas.queryByTestId(`account-operational-${BCA_GUDANG.id}`)).toBeNull();
  },
};
