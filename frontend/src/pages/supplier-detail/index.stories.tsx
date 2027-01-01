import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { userEvent } from "../../lib/userEventStory";
import { SUPPLIER_DETAIL_META, loaded } from "./stories/kit";

// SUPPLIER DETAIL — the screen as it is, on a desktop and on a phone: Default and Mobile sit FIRST, straight under
// SupplierDetail. The same title also holds the folders below, so Storybook draws SupplierDetail as a folder with
// these two stories leading it. Its rules are grouped by the part of the screen they are about, one file each in
// ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Header        who the supplier is, its own Edit and Delete, the way back, a supplier read-only or gone
//   Products      the Products tab — sample rows, the search, the pager, Sold and Ready
//   States        a website only, no stores yet, more stores than a page
//   StoreActions  Add Store and its examples, a store's Delete
//   Stores        the Stores tab — a row, its Sold and Ready, the search, the type filter, the pager
//   Tabs          the three tabs and their one underline, what is marked, each tab's Export
//   Warehouses    the warehouse chips over the tabs, and their summary

const meta = {
  title: "Pages/Selling/Suppliers/My Supplier/Detail",
  ...SUPPLIER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  // The browser tab names the supplier by its name (the-browser-tab-names-the-page-and-its-record).
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await tabTitleIs("PT Sumber Makmur · PDC Warehouse");
  },
};

// A PHONE KEEPS THE HEADER ONE ROW (the-phone-header-is-one-row) — the name, and its three actions — Ubah, Arsipkan,
// Hapus (a-supplier-and-its-store-can-be-archived) — behind ONE ⋯ on its row: past two a phone folds them
// (a-phone-header-action-is-an-icon). Until the archive there were two, drawn as their icons.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const dots = await canvas.findByTestId("supplier-detail-menu");
    await expect(canvas.queryByTestId("supplier-detail-edit")).toBeNull();
    const name = canvas.getByTestId("supplier-detail-name").getBoundingClientRect();
    await expect(dots.getBoundingClientRect().top).toBeLessThan(name.bottom);

    await userEvent.click(dots);
    const edit = await screen.findByTestId("supplier-detail-edit");
    await waitFor(() => expect(edit).toBeVisible());
    const lines = Array.from(edit.parentElement!.querySelectorAll("[data-testid^='supplier-detail-']")).map((el) => el.getAttribute("data-testid"));
    await expect(lines).toEqual(["supplier-detail-edit", "supplier-detail-archive", "supplier-detail-delete"]);

    await userEvent.click(screen.getByTestId("supplier-detail-delete"));
    await waitFor(() => expect(screen.getByRole("alertdialog")).toBeVisible());
  },
};
