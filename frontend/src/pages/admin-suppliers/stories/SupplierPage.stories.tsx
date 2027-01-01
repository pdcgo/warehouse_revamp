import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { archiveForStory, supplierArchiveCalls } from "../../../../.storybook/supplierStub";
import { supplierAnalyticClient, supplierChannelClient, supplierClient } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import { DesktopLayout } from "../../../layouts/desktop/DesktopLayout";
import { userEvent } from "../../../lib/userEventStory";
import {
  ADMIN_SUPPLIERS_META,
  MELATI,
  SUMBER,
  asAdminTeamAdmin,
  asRootOnTheRootTeam,
  desktopAt,
  detailRequests,
  lineAfterInventory,
  pageOf,
} from "./kit";

// THE SUPPLIER'S PAGE FROM THE ADMIN TEAM'S LIST (#568's accepted pictures 11, 27 and 30; docs/acceptances/supplier/
// admin_manage.md givens 1 and 6): the shared header, *Pemasok milik <team>* under the name, no history line (Q2 B), the
// Toko tab's writes — every read and write sent with the team that KEEPS it (the address's `?team=`), and the three tab
// exports hidden for the admin team (the server refuses them to it) while Root keeps them.

const Sumber = desktopAt(pageOf(SUMBER));
const NoTeam = desktopAt(`/admin-suppliers/${SUMBER.id}`);

const meta = {
  title: "Pages/Admin Team/Supplier/Supplier Page",
  component: DesktopLayout,
  ...ADMIN_SUPPLIERS_META,
  render: () => <Sumber />,
} satisfies Meta<typeof DesktopLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

async function pageShown(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const page = await canvas.findByTestId("admin-supplier-page", {}, { timeout: 8000 });
  await waitFor(() => expect(within(page).getByTestId("admin-supplier-page-name")).toHaveTextContent(SUMBER.name), { timeout: 8000 });
  return within(page);
}

/** The header — Ubah · Arsipkan · Hapus, the team line, the description; no history line. SupplierDetail went as the
 *  keeping team, Toko Melati. */
export const TheHeaderAndTheTeamLine: Story = {
  name: "Header and team line",
  play: async ({ canvasElement }) => {
    const page = await pageShown(canvasElement);

    await expect(page.getByTestId("admin-supplier-page-team")).toHaveTextContent(/^Supplier of/);
    await expect(page.getByTestId("admin-supplier-page-team")).toHaveTextContent(MELATI.teamName);
    await expect(page.getByTestId("admin-supplier-page-edit")).toHaveTextContent("Edit");
    await expect(page.getByTestId("admin-supplier-page-archive")).toHaveTextContent("Archive");
    await expect(page.getByTestId("admin-supplier-page-delete")).toHaveTextContent("Delete");
    await expect(page.queryByTestId("admin-supplier-page-changed")).toBeNull();
    await expect(page.queryByTestId("admin-supplier-page-archived")).toBeNull();
    await expect(page.getByTestId("admin-supplier-page-back")).toHaveTextContent("Back to Suppliers");
    await expect(detailRequests().map((r) => r.teamId)).toEqual([MELATI.teamId]);
    await lineAfterInventory(within(canvasElement).getByTestId("nav-section-nav.sectionOperations"), true);
  },
};

/** NO EXPORT for the admin team on the Toko, Produk and Statistik tabs (given 6) — the store list itself read as the
 *  keeping team. */
export const NoExportForTheAdminTeam: Story = {
  name: "Admin team — no tab export",
  beforeEach: asAdminTeamAdmin,
  play: async ({ canvasElement }) => {
    const stores = spyOn(supplierChannelClient, "supplierChannelList");
    const figures = spyOn(supplierAnalyticClient, "metricData");
    const page = await pageShown(canvasElement);

    await waitFor(() => expect(page.getByTestId("channel-row-311")).toBeVisible(), { timeout: 6000 });
    await expect(page.queryByTestId("channels-export")).toBeNull();
    await expect(page.getByTestId("add-channel")).toBeVisible();
    await expect(stores.mock.calls.every(([req]) => req.teamId === MELATI.teamId)).toBe(true);

    await userEvent.click(page.getByTestId("admin-supplier-tab-products"));
    await waitFor(() => expect(page.getByTestId("products-section")).toBeVisible(), { timeout: 6000 });
    await expect(page.queryByTestId("products-export")).toBeNull();

    await userEvent.click(page.getByTestId("admin-supplier-tab-statistics"));
    await waitFor(() => expect(page.getByTestId("supplier-statistics")).toBeVisible(), { timeout: 6000 });
    await expect(page.queryByTestId("statistics-export")).toBeNull();
    // The figures are read as the keeping team too — never the admin team's own id.
    await waitFor(() => expect(figures).toHaveBeenCalled(), { timeout: 6000 });
    await expect(figures.mock.calls.every(([req]) => req.teamId === MELATI.teamId)).toBe(true);
  },
};

/** Root keeps the three exports (its bypass) — the same page, the same tabs. */
export const RootKeepsTheExports: Story = {
  name: "Root — the tab exports",
  beforeEach: asRootOnTheRootTeam,
  play: async ({ canvasElement }) => {
    const page = await pageShown(canvasElement);

    await waitFor(() => expect(page.getByTestId("channels-export")).toBeVisible(), { timeout: 6000 });
    await userEvent.click(page.getByTestId("admin-supplier-tab-products"));
    await waitFor(() => expect(page.getByTestId("products-export")).toBeVisible(), { timeout: 6000 });
    await userEvent.click(page.getByTestId("admin-supplier-tab-statistics"));
    await waitFor(() => expect(page.getByTestId("statistics-export")).toBeVisible(), { timeout: 6000 });
    await expect(detailRequests().map((r) => r.teamId)).toEqual([MELATI.teamId]);
  },
};

/** Back goes to the Suppliers list (given 6). */
export const BackGoesToTheList: Story = {
  name: "Back to the list",
  play: async ({ canvasElement }) => {
    const page = await pageShown(canvasElement);
    await userEvent.click(page.getByTestId("admin-supplier-page-back"));
    await within(canvasElement).findByTestId("admin-suppliers-page", {}, { timeout: 5000 });
  },
};

/** An ARCHIVED supplier's page (picture 30): the badge, the line, Keluarkan dari Arsip · Hapus only; back → the archive. */
export const AnArchivedSuppliersPage: Story = {
  name: "Archived supplier",
  beforeEach: () => archiveForStory({ suppliers: [SUMBER.id] }),
  play: async ({ canvasElement }) => {
    const page = await pageShown(canvasElement);

    await expect(page.getByTestId("admin-supplier-page-archived")).toHaveTextContent("Archived");
    await expect(page.getByTestId("admin-supplier-page-archived-note")).toBeVisible();
    await expect(page.getByTestId("admin-supplier-page-unarchive")).toBeVisible();
    await expect(page.getByTestId("admin-supplier-page-delete")).toBeVisible();
    await expect(page.queryByTestId("admin-supplier-page-edit")).toBeNull();
    await expect(page.queryByTestId("admin-supplier-page-archive")).toBeNull();
    await expect(page.getByTestId("admin-supplier-page-team")).toHaveTextContent(MELATI.teamName);

    await expect(page.getByTestId("admin-supplier-page-back")).toHaveTextContent("Back to Archive");
    await userEvent.click(page.getByTestId("admin-supplier-page-back"));
    await within(canvasElement).findByTestId("admin-suppliers-archive-page", {}, { timeout: 5000 });
  },
};

/** Opened with no `?team=` (a typed address): it says to open it from the list, with the way back — and reads nothing. */
export const NoTeamInTheAddress: Story = {
  name: "No ?team=",
  render: () => <NoTeam />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("admin-supplier-page-no-team")).toHaveTextContent(/Open this supplier from the Suppliers list/), {
      timeout: 6000,
    });
    await expect(canvas.getByTestId("admin-supplier-page-back")).toBeVisible();
    await expect(detailRequests()).toEqual([]);
  },
};

/** Ubah from the header: the team named, not changeable; SupplierUpdate goes with Toko Melati. */
export const EditFromTheHeader: Story = {
  name: "Ubah — the team kept",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const update = spyOn(supplierClient, "supplierUpdate");
    const page = await pageShown(canvasElement);
    await userEvent.click(page.getByTestId("admin-supplier-page-edit"));

    const form = await screen.findByTestId("admin-supplier-form", {}, { timeout: 5000 });
    await waitFor(() => expect(form).toBeVisible());
    await expect(within(form).getByTestId("admin-supplier-form-team-kept")).toHaveTextContent(MELATI.teamName);
    await userEvent.click(within(form).getByTestId("admin-supplier-form-contact"));
    await userEvent.paste("-9");
    await userEvent.click(within(form).getByTestId("admin-supplier-form-submit"));

    await waitFor(() => expect(update).toHaveBeenCalled());
    await expect(update.mock.calls[0]![0]).toMatchObject({ teamId: MELATI.teamId, supplierId: SUMBER.id });
  },
};

/** Arsipkan from the header names the team (picture 24's words) and goes with the keeping team; the page turns archived. */
export const ArchiveFromTheHeader: Story = {
  name: "Arsipkan — from the header",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const page = await pageShown(canvasElement);
    await userEvent.click(page.getByTestId("admin-supplier-page-archive"));

    await waitFor(() => expect(screen.getByText(/^Archive "PT Sumber Makmur" of Toko Melati\?/)).toBeVisible());
    await userEvent.click(screen.getByTestId("confirm-action"));
    await waitFor(() => expect(supplierArchiveCalls).toEqual([{ rpc: "supplierArchive", teamId: MELATI.teamId, id: SUMBER.id }]));
    await waitFor(() => expect(page.getByTestId("admin-supplier-page-archived")).toBeVisible(), { timeout: 5000 });
  },
};

/** Hapus from the header names the team, goes with the keeping team, and lands on the list. */
export const DeleteFromTheHeader: Story = {
  name: "Hapus — from the header",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const remove = spyOn(supplierClient, "supplierDelete");
    const page = await pageShown(canvasElement);
    await userEvent.click(page.getByTestId("admin-supplier-page-delete"));

    await waitFor(() => expect(screen.getByText(/of Toko Melati\? It leaves every list and picker/)).toBeVisible());
    await userEvent.click(screen.getByTestId("confirm-action"));
    await waitFor(() => expect(remove).toHaveBeenCalled());
    await expect(remove.mock.calls[0]![0]).toMatchObject({ teamId: MELATI.teamId, supplierId: SUMBER.id });
    await within(canvasElement).findByTestId("admin-suppliers-page", {}, { timeout: 5000 });
  },
};

/** The Toko tab's store Arsipkan goes with the keeping team too. */
export const AStoresArchiveFromTheTokoTab: Story = {
  name: "Toko tab — Arsipkan a store",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const page = await pageShown(canvasElement);
    await userEvent.click(await page.findByTestId("archive-channel-311", {}, { timeout: 6000 }));
    await userEvent.click(await screen.findByTestId("confirm-action"));
    await waitFor(() => expect(supplierArchiveCalls).toEqual([{ rpc: "supplierChannelArchive", teamId: MELATI.teamId, id: 311n }]));
    await waitFor(() => expect(page.getByTestId("archived-stores")).toBeVisible(), { timeout: 5000 });
  },
};
