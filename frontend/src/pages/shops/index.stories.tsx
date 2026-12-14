import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { SHOPS_META, loaded } from "./stories/kit";

// SHOPS — the list as it is, on a desktop and on a phone: Default and Mobile sit FIRST, straight under Shops. The same
// title also holds the folders below, so Storybook draws Shops as a folder with these two stories leading it. Its rules
// are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Actions     New Shop, Edit and Close
//   Close Shop  closing and reopening a shop, and everywhere a closed shop still shows — the list, its page, the
//               imports, the order form
//   Filters     the search, the marketplace and primary CS filters (each narrows the list), the URL, the empty hint
//   Primary CS  its column, and Change Primary CS from the row's ⋯
//   Rows        what a row shows, its sort, and how it opens the shop
//   StoreLink   the storefront's link — the URL Toko field of New Shop and Edit, the ↗ beside a name (a-shop-has-an-optional-url)
//   Tabs        Open · Closed · All above the filters, each with its count (open-and-closed-shops-are-tabs)

const meta = {
  title: "Pages/Selling/Shops/List",
  ...SHOPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A phone — each shop a block (no table headings), New Shop its ＋ alone on the title's row, Edit and Delete at each
 * block's foot (a-phone-reads-each-line-as-a-block, a-phone-header-action-is-an-icon). */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(within(canvas.getByTestId("shops-table")).queryAllByRole("columnheader")).toHaveLength(0);
    const create = canvas.getByRole("button", { name: "New Shop" });
    await expect(create).toHaveAttribute("data-testid", "open-create-shop");
    await expect(create).not.toHaveTextContent("New Shop");
    // The block's acts are its ⋯ (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): no button on it.
    await expect(within(canvas.getByTestId("shop-row-MEL-SHP")).queryByTestId("edit-MEL-SHP")).toBeNull();
    await expect(within(canvas.getByTestId("shop-row-MEL-SHP")).getByTestId("shop-actions-MEL-SHP")).toBeVisible();
    // The primary CS as a person (UserItem: avatar, name, @username) — no "Primary CS ·" before it.
    await waitFor(() => expect(within(canvas.getByTestId("shop-primary-MEL-SHP")).getByText(/^Ani Rahayu$/)).toBeVisible());
    await expect(canvas.getByTestId("shop-primary-MEL-SHP")).not.toHaveTextContent("Primary CS");
  },
};
