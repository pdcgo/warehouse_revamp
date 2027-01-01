import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { archiveForStory } from "../../../../.storybook/supplierStub";
import { openRowSheet, pickRowMenuItem } from "../../../components/chrome/rowMenuStory";
import { MobileLayout } from "../../../layouts/mobile/MobileLayout";
import { userEvent } from "../../../lib/userEventStory";
import {
  ADMIN_SUPPLIERS_META,
  MAKMUR,
  MELATI,
  PHONE,
  SINAR,
  SUMBER,
  asAdminTeamAdmin,
  asRootOnTheRootTeam,
  lineAfterInventory,
  listed,
  pageOf,
  phoneAt,
} from "./kit";

// THE ADMIN TEAM'S *PEMASOK* ON A PHONE (#568's accepted pictures 12–19, 33 and 34): one block per supplier — its name and
// ⋯, its team, its stores (or words saying it has none), Terjual / Siap; the ⋯ a bottom sheet; Kelola Toko and Tambah
// Pemasok as drawers; Arsip and ＋ as icons beside the title; the line in the More sheet right after Inventaris — the bottom
// bar unchanged.

const List = phoneAt("/admin-suppliers");
const Archive = phoneAt("/admin-suppliers/archived");
const Page = phoneAt(pageOf(SUMBER));

const meta = {
  title: "Pages/Admin Team/Supplier/Phone",
  component: MobileLayout,
  ...ADMIN_SUPPLIERS_META,
  globals: PHONE.globals,
  render: () => <List />,
} satisfies Meta<typeof MobileLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The Owner's list (picture 12): blocks — the team under the name, the stores or *no stores*, the figures. */
export const TheAdminTeamOwnersList: Story = {
  name: "Owner — blocks",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id, MAKMUR.id, SINAR.id]);
    await expect(canvas.getByTestId("admin-suppliers-table")).toHaveAttribute("data-view", "blocks");
    await expect(canvas.getByTestId(`admin-supplier-row-${SUMBER.id}-team`)).toHaveTextContent(MELATI.teamName);
    await expect(canvas.getByTestId(`admin-supplier-row-${SINAR.id}-no-stores`)).toBeVisible();
    await expect(canvas.getByTestId("admin-suppliers-open-archive")).toBeVisible();
    await expect(canvas.getByTestId("admin-supplier-add")).toBeVisible();
  },
};

/** The Admin's (picture 13) and Root's (picture 14) — the same blocks. */
export const TheAdminTeamAdminsList: Story = {
  name: "Admin — blocks",
  beforeEach: asAdminTeamAdmin,
  play: async ({ canvasElement }) => {
    await listed(canvasElement, [SUMBER.id, MAKMUR.id]);
  },
};

export const RootsList: Story = {
  name: "Root — blocks",
  beforeEach: asRootOnTheRootTeam,
  play: async ({ canvasElement }) => {
    await listed(canvasElement, [SUMBER.id, MAKMUR.id]);
  },
};

/** The block's ⋯ — the row menu as a bottom sheet (picture 15). */
export const TheRowSheet: Story = {
  name: "Row sheet",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id]);
    const sheet = await openRowSheet(canvas.getByTestId(`admin-supplier-actions-${SUMBER.id}`), `admin-supplier-row-menu-${SUMBER.id}`);
    for (const id of ["edit", "stores", "archive", "delete"]) {
      await expect(within(sheet).getByTestId(`admin-supplier-${id}-${SUMBER.id}`)).toBeVisible();
    }
  },
};

/** Kelola Toko on a phone — a drawer, each store's labelled actions under its name (picture 16). */
export const ManageStores: Story = {
  name: "Kelola Toko — a drawer",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id]);
    const sheet = await openRowSheet(canvas.getByTestId(`admin-supplier-actions-${SUMBER.id}`), `admin-supplier-row-menu-${SUMBER.id}`);
    await pickRowMenuItem(sheet, `admin-supplier-stores-${SUMBER.id}`);
    const stores = await screen.findByTestId("admin-stores-dialog", {}, { timeout: 5000 });
    await waitFor(() => expect(stores).toBeVisible());
    await waitFor(() => expect(within(stores).getByTestId("edit-channel-311")).toBeVisible(), { timeout: 5000 });
    await expect(within(stores).getByTestId("archive-channel-311")).toBeVisible();
    await expect(within(stores).getByTestId("delete-channel-311")).toBeVisible();
  },
};

/** Tambah Pemasok (its ＋) — a drawer, the selling team first (picture 17). */
export const AddAsksTheTeamFirst: Story = {
  name: "Tambah — a drawer",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id]);
    await userEvent.click(canvas.getByTestId("admin-supplier-add"));
    const form = await screen.findByTestId("admin-supplier-form", {}, { timeout: 5000 });
    await waitFor(() => expect(form).toBeVisible());
    await expect(within(form).getByTestId("admin-supplier-form-team")).toBeVisible();
    await expect(within(form).getByTestId("admin-supplier-form-submit")).toBeDisabled();
  },
};

/** The supplier's page on a phone (picture 18) — the actions in its ⋯, the team under the name, Tambah Toko. */
export const SupplierPage: Story = {
  name: "Supplier page",
  render: () => <Page />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = await canvas.findByTestId("admin-supplier-page", {}, { timeout: 8000 });
    await waitFor(() => expect(within(page).getByTestId("admin-supplier-page-team")).toHaveTextContent(MELATI.teamName), {
      timeout: 8000,
    });
    await expect(within(page).getByTestId("admin-supplier-page-menu")).toBeVisible();
    await waitFor(() => expect(within(page).getByTestId("add-channel")).toBeVisible(), { timeout: 8000 });
  },
};

/** The More sheet: *Pemasok* right after Inventaris, lit on this page; the bottom bar unchanged (picture 19). */
export const TheMoreSheetsLine: Story = {
  name: "More sheet — the line",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id]);
    await expect(canvasElement.querySelector('[data-testid^="bottom-nav"] a[href="/admin-suppliers"]')).toBeNull();
    await userEvent.click(await canvas.findByTestId("bottom-nav-more"));
    const sheet = await screen.findByTestId("menu-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await lineAfterInventory(sheet, true);
  },
};

/** The archive on a phone (pictures 33, 34) — back, title, blocks; the ⋯ sheet's Keluarkan dari Arsip · Hapus. */
export const ThePhonesArchive: Story = {
  name: "Archive — blocks and sheet",
  beforeEach: () => archiveForStory({ suppliers: [SUMBER.id] }),
  render: () => <Archive />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("admin-suppliers-archive-page", {}, { timeout: 6000 });
    await listed(canvasElement, [SUMBER.id], [MAKMUR.id]);
    await expect(canvas.getByTestId("admin-suppliers-archive-back")).toBeVisible();
    const sheet = await openRowSheet(canvas.getByTestId(`admin-supplier-actions-${SUMBER.id}`), `admin-supplier-row-menu-${SUMBER.id}`);
    await expect(within(sheet).getByTestId(`admin-supplier-unarchive-${SUMBER.id}`)).toBeVisible();
    await expect(within(sheet).getByTestId(`admin-supplier-delete-${SUMBER.id}`)).toBeVisible();
    await expect(within(sheet).queryByTestId(`admin-supplier-edit-${SUMBER.id}`)).toBeNull();
  },
};
