import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { SHOPS_META, loaded, shopMenu } from "./kit";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";

// SHOPS — New Shop, Edit and Close (a shop is closed, never deleted — the rest of Close is ../CloseShop.stories.tsx).
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Shops/List/Actions",
  ...SHOPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** New Shop asks for a name, a code and a marketplace, and the shop is on the list straight after. */
export const NewShopLandsOnTheList: Story = {
  name: "New shop",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-shop"));
    const name = await screen.findByTestId("shop-name");
    await waitFor(() => expect(name).toBeVisible());
    await expect(screen.getByTestId("submit-shop")).toBeDisabled();

    await userEvent.type(name, "Melati Blibli", { delay: null });
    await userEvent.type(screen.getByTestId("shop-code"), "MEL-BLI", { delay: null });
    await userEvent.click(screen.getByTestId("marketplace-select"));
    const option = await screen.findByRole("option", { name: "Blibli" });
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(screen.getByTestId("submit-shop")).toBeEnabled());
    await userEvent.click(screen.getByTestId("submit-shop"));
    await waitFor(() => expect(canvas.getByTestId("shop-row-MEL-BLI")).toHaveTextContent("Melati Blibli"));
  },
};

/** Edit opens the same form, filled with the shop — its description a textarea, a sentence of text
 * (chakra-first-whenever-it-has-the-component). */
export const EditOpensTheShopFilledIn: Story = {
  name: "Edit, filled in",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click((await shopMenu(canvas, "MEL-SHP")).getByTestId("edit-MEL-SHP"));
    const name = await screen.findByTestId("shop-name");
    await waitFor(() => expect(name).toBeVisible());
    await expect(name).toHaveValue("Melati Official");
    await expect(screen.getByTestId("shop-code")).toHaveValue("MEL-SHP");
    await expect(screen.getByTestId("shop-description").tagName).toBe("TEXTAREA");
  },
};

/** Close confirms first, naming the shop — and the row leaves the open list after (a-shop-is-closed-never-deleted). */
export const CloseConfirmsFirst: Story = {
  name: "Close confirms",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryAllByTestId(/^delete-/)).toHaveLength(0);
    await userEvent.click((await shopMenu(canvas, "MEL-LAZ")).getByTestId("close-MEL-LAZ"));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(dialog).toHaveTextContent("Melati Grosir");

    await userEvent.click(within(dialog).getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.queryByTestId("shop-row-MEL-LAZ")).toBeNull());
    await expect(canvas.getByTestId("shop-row-MEL-SHP")).toBeVisible();
  },
};

// ── the row's menu (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, #208) ───────────────────

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};

/**
 * THE ROW'S ⋯ (`shop-actions-<code>`) on Melati Grosir opens *Shop Melati Grosir* under itself: Edit, Change Primary CS,
 * Set Shop Account (the-withdrawal-account-is-set-from-the-shop-side), a rule, Close last in red — no Edit / Close button on a row any more; a right-click opens nothing of ours; nothing
 * opens the shop.
 */
export const TheRowsDotsOpenTheMenu: Story = {
  name: "The row's ⋯ opens the menu",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll("[data-testid^='edit-'], [data-testid^='close-']")).toHaveLength(0);

    // A right-click on the row opens nothing of ours — the browser's own menu (owner "B", 2026-12-01).
    await rightClickOpensNothing(canvas.getByTestId("shop-row-MEL-LAZ"), "shop-row-menu-MEL-LAZ");
    const menu = await openRowSheet(within(canvas.getByTestId("shop-row-MEL-LAZ")).getByTestId("shop-actions-MEL-LAZ"), "shop-row-menu-MEL-LAZ");
    await expect(within(menu).getByTestId("shop-row-menu-MEL-LAZ-title")).toHaveTextContent("Shop Melati Grosir");
    await expect(rowMenuOrder(menu)).toEqual([
      "shop-row-menu-MEL-LAZ-title",
      "edit-MEL-LAZ",
      "shop-primary-change-MEL-LAZ",
      "shop-withdrawal-set-MEL-LAZ",
      "shop-row-menu-MEL-LAZ-rule",
      "close-MEL-LAZ",
    ]);
    await expect(isRed(within(menu).getByTestId("close-MEL-LAZ"))).toBe(true);
    await expect(isRed(within(menu).getByTestId("edit-MEL-LAZ"))).toBe(false);
    // The menu stands under the ⋯.
    await waitFor(() =>
      expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        within(canvas.getByTestId("shop-row-MEL-LAZ")).getByTestId("shop-actions-MEL-LAZ").getBoundingClientRect().bottom - 2,
      ),
    );
    await expect(canvas.queryByTestId("at-shop-detail")).toBeNull();
  },
};

/** ON A PHONE the block's ⋯ (beside the name) opens the same items as a sheet; Close confirms and the shop never opened. */
export const PhoneSheet: Story = {
  name: "Phone — the block's ⋯",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const block = within(canvas.getByTestId("shop-row-MEL-LAZ"));
    const sheet = await openRowSheet(block.getByTestId("shop-actions-MEL-LAZ"), "shop-row-menu-MEL-LAZ");
    await expect(rowMenuOrder(sheet)).toEqual([
      "shop-row-menu-MEL-LAZ-title",
      "edit-MEL-LAZ",
      "shop-primary-change-MEL-LAZ",
      "shop-withdrawal-set-MEL-LAZ",
      "shop-row-menu-MEL-LAZ-rule",
      "close-MEL-LAZ",
    ]);
    await pickRowMenuItem(sheet, "close-MEL-LAZ");
    await waitFor(() => expect(screen.getByRole("alertdialog")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("at-shop-detail")).toBeNull();
  },
};

/**
 * CLOSE'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): MEL-LAZ's ⋯ → Close Shop, then Esc, three times
 * over with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const CloseGivesTheFocusBack: Story = {
  name: "Desktop — Close's dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("shop-row-MEL-LAZ"), "shop-row-menu-MEL-LAZ", "close-MEL-LAZ");
  },
};
