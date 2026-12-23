import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../../.storybook/holdRpc";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { financialAccountClient } from "../../../api/clients";
import { openRowSheet, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { MELATI, SHOPS_META, loaded, shopMenu, shutShopMenu } from "./kit";

// SHOPS — the withdrawal account, set from the shop's side (the-withdrawal-account-is-set-from-the-shop-side): the row's
// ⋯ gains *Set Shop Account* for whoever may already press the account page's *Point a Shop* — the owner and
// admin (canSetShopAccount) — never on a closed shop (its menu is pinned in ./CloseShop.stories.tsx). It opens the one
// Akun Toko dialog (Features/FinancialAccount/ShopAccountDialog holds its lines). The stub's Melati Official
// withdraws into BCA Operasional.

const meta = {
  title: "Pages/Selling/Shops/List/Withdrawal Account",
  ...SHOPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const asMelati = (role: Role) => () => {
  asTeam(MELATI)();
  asRole(role)();
};

/** The owner's menu on Melati Official carries *Set Shop Account* after the primary CS; it opens the centred
 * dialog for that shop, and Save points the shop at the account picked — one ShopSet, the toast, the dialog gone, the
 * row never opened. */
export const TheOwnerSetsItFromTheRow: Story = {
  name: "Owner — the row's menu",
  beforeEach: () => {
    const write = spyOn(financialAccountClient, "financialAccountShopSet");

    return () => write.mockRestore();
  },
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await loaded(canvasElement);

    const menu = await shopMenu(canvas, "MEL-SHP");
    const item = menu.getByTestId("shop-withdrawal-set-MEL-SHP");
    await waitFor(() => expect(item).toBeVisible());
    await expect(item).toHaveTextContent(/^Set Shop Account$/);
    await userEvent.click(item);

    const dialog = await screen.findByTestId("shop-account", {}, { timeout: 4000 });
    await waitFor(() => expect(dialog).toBeVisible(), { timeout: 5000 });
    const d = within(dialog);
    await expect(d.getByText("Shop Account for Melati Official")).toBeVisible();

    await userEvent.click(d.getByTestId("shop-account-select"));
    const option = await d.findByTestId("shop-account-select-option-1302");
    await waitFor(() => expect(option).toBeVisible(), { timeout: 5000 });
    await userEvent.click(option);
    await expect(await d.findByTestId("shop-account-current", {}, { timeout: 4000 })).toHaveTextContent(
      "Melati Official withdraws into BCA Operasional now — it moves to BCA Gaji.",
    );
    await waitFor(() => expect(d.getByTestId("shop-account-save")).toBeEnabled());
    await userEvent.click(d.getByTestId("shop-account-save"));

    await waitFor(() => expect(screen.queryByTestId("shop-account")).toBeNull(), { timeout: 5000 });
    await expect(callsOf(financialAccountClient.financialAccountShopSet)).toHaveLength(1);
    await expect(callsOf(financialAccountClient.financialAccountShopSet)[0]![0]).toMatchObject({
      teamId: MELATI,
      shopId: 21n,
      accountId: 1302n,
    });
    await toastSays("Melati Official withdraws into BCA Gaji now");
    await expect(canvas.queryByTestId("at-shop-detail")).toBeNull();
  },
};

/** The admin may move an account's money too — the item is there. */
export const TheAdminHasIt: Story = {
  name: "Admin — has it",
  beforeEach: asMelati(Role.SELLING_ADMIN),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const menu = await shopMenu(canvas, "MEL-LAZ");
    await waitFor(() => expect(menu.getByTestId("shop-withdrawal-set-MEL-LAZ")).toBeVisible());
  },
};

/** A CS may not set an account's link (the shop link is an account write, admin and up) — the menu has no such item,
 * while the primary CS stays. */
export const ACsHasNone: Story = {
  name: "CS — none",
  beforeEach: asMelati(Role.SELLING_CS),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const menu = await shopMenu(canvas, "MEL-SHP");
    await waitFor(() => expect(menu.getByTestId("shop-primary-change-MEL-SHP")).toBeVisible());
    await expect(menu.queryByTestId("shop-withdrawal-set-MEL-SHP")).toBeNull();
    await shutShopMenu("MEL-SHP");
  },
};

/** ON A PHONE the block's ⋯ sheet carries the item like the others, and it opens the same dialog. */
export const ThePhoneSheetCarriesIt: Story = {
  name: "Phone — the sheet",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const sheet = await openRowSheet(within(canvas.getByTestId("shop-row-MEL-SHP")).getByTestId("shop-actions-MEL-SHP"), "shop-row-menu-MEL-SHP");
    await expect(rowMenuOrder(sheet)).toContain("shop-withdrawal-set-MEL-SHP");
    await pickRowMenuItem(sheet, "shop-withdrawal-set-MEL-SHP");

    const dialog = await screen.findByTestId("shop-account", {}, { timeout: 4000 });
    await waitFor(() => expect(dialog).toBeVisible(), { timeout: 5000 });
    await expect(within(dialog).getByText("Shop Account for Melati Official")).toBeVisible();
    await expect(canvas.queryByTestId("at-shop-detail")).toBeNull();
  },
};
