import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { archiveForStory, supplierArchiveCalls } from "../../../../.storybook/supplierStub";
import { supplierFixture } from "../../../../.storybook/supplierFixtures";
import { toaster } from "../../../components/feedback/Toaster";
import { openRowSheet, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { SuppliersPage } from "../index";
import { SUPPLIERS_META, SUMBER } from "./kit";

// MY SUPPLIER'S ARCHIVE (a-supplier-and-its-store-can-be-archived; #568's accepted pictures 31 and 32 —
// the-admin-team-suppliers-prototype-is-accepted): the *Arsip* button beside Tambah Pemasok, the row ⋯'s *Arsipkan*
// (confirms), the archive as a page of its own (the-archive-is-a-page-of-its-own) — the search alone, this list's columns,
// each row's *Keluarkan dari Arsip* (a toast) · Hapus — and who is offered the writes there. Every write is pinned with
// the team it was sent to: the selling team's own, which keeps the supplier.

const meta = {
  title: "Pages/Selling/Suppliers/My Supplier/List/Archive",
  ...SUPPLIERS_META,
  parameters: { signedIn: true, dataRouter: true },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const CAHAYA = supplierFixture("CV Cahaya Abadi");
const MELATI = 12n;

const routes = [
  { path: "/inventories/suppliers", element: <SuppliersPage /> },
  { path: "/inventories/suppliers/archived", element: <SuppliersPage key="archived" archived /> },
  marker("/inventories/suppliers/:supplierId", "at-supplier"),
];
// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const AtList = routedPage(routes, "/inventories/suppliers");
const AtArchive = routedPage(routes, "/inventories/suppliers/archived");

const cahayaArchived = () => archiveForStory({ suppliers: [CAHAYA.id] });

async function archivePage(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("suppliers-archive-page", {}, { timeout: 4000 });
  return canvas;
}

/** Arsip — an outline button BEFORE Tambah Pemasok — opens Arsip Pemasok: its back, its title and lead, its rows. */
export const TheArsipButtonOpensTheArchive: Story = {
  name: "Arsip opens the archive",
  beforeEach: cahayaArchived,
  render: () => <AtList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId(`supplier-row-${SUMBER.id}`, {}, { timeout: 4000 });
    // The archived one is out of the live list.
    await expect(canvas.queryByTestId(`supplier-row-${CAHAYA.id}`)).toBeNull();

    const open = canvas.getByTestId("open-archived-suppliers");
    await expect(open).toHaveTextContent("Archive");
    const create = canvas.getByTestId("open-create-supplier");
    await expect(open.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await userEvent.click(open);
    const page = await archivePage(canvasElement);
    await expect(page.getByRole("heading", { name: "Supplier Archive" })).toBeVisible();
    await expect(page.getByText(/Archived suppliers — out of the list, Discover/)).toBeVisible();
    await expect(page.getByTestId("suppliers-archive-back")).toHaveTextContent("Back to Suppliers");
    await page.findByTestId(`supplier-row-${CAHAYA.id}`, {}, { timeout: 4000 });
    await expect(page.queryByTestId(`supplier-row-${SUMBER.id}`)).toBeNull();
  },
};

/** THE ARCHIVE HAS THE SEARCH ALONE, this list's columns, no sort and no Tambah (picture 32). */
export const TheArchiveIsTheSearchAndTheRows: Story = {
  name: "Archive — the search alone",
  beforeEach: cahayaArchived,
  render: () => <AtArchive />,
  play: async ({ canvasElement }) => {
    const canvas = await archivePage(canvasElement);
    const row = await canvas.findByTestId(`supplier-row-${CAHAYA.id}`, {}, { timeout: 4000 });
    await expect(within(row).getByTestId(`supplier-contact-${CAHAYA.id}`)).toHaveTextContent(CAHAYA.contact);

    await expect(canvas.getByTestId("supplier-search")).toBeVisible();
    await expect(canvas.queryByTestId("suppliers-type-filter")).toBeNull();
    await expect(canvas.queryByTestId("supplier-warehouse-filter")).toBeNull();
    await expect(canvas.queryByTestId("supplier-range-sold")).toBeNull();
    await expect(canvas.queryByTestId("supplier-range-ready")).toBeNull();
    await expect(canvas.queryByTestId("supplier-sort-name")).toBeNull();
    await expect(canvas.queryByTestId("open-create-supplier")).toBeNull();
    await expect(canvas.queryByTestId("open-archived-suppliers")).toBeNull();
    const headings = within(canvas.getByTestId("suppliers-table"))
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    await expect(headings).toEqual(["Supplier", "Contact", "Supplier stores", "Sold", "Ready", "Actions"]);

    // A row opens the supplier's page.
    await userEvent.click(row);
    await canvas.findByTestId("at-supplier");
  },
};

/** The row ⋯'s Arsipkan confirms — no team named on the team's own list — then the row leaves; a toast says so. */
export const ArsipkanConfirmsThenTheRowLeaves: Story = {
  name: "Arsipkan confirms",
  render: () => <AtList />,
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = within(canvasElement);
    const row = await canvas.findByTestId(`supplier-row-${SUMBER.id}`, {}, { timeout: 4000 });

    const menu = await openRowSheet(within(row).getByTestId(`supplier-actions-${SUMBER.id}`), `supplier-row-menu-${SUMBER.id}`);
    await pickRowMenuItem(menu, `archive-supplier-${SUMBER.id}`);

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByText(/^Archive "PT Sumber Makmur"\? It leaves the list, Discover and every picker/)).toBeVisible();
    await expect(confirm).toHaveTextContent("Archive");
    await expect(supplierArchiveCalls).toHaveLength(0);
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.queryByTestId(`supplier-row-${SUMBER.id}`)).toBeNull(), { timeout: 4000 });
    await waitFor(() => expect(screen.getByText('Supplier "PT Sumber Makmur" archived')).toBeVisible(), { timeout: 5000 });
    // Sent with the selling team's own id — the team that keeps it.
    await expect(supplierArchiveCalls).toEqual([{ rpc: "supplierArchive", teamId: MELATI, id: SUMBER.id }]);
  },
};

/** An archived row's ⋯ is Keluarkan dari Arsip · ── · Hapus; Keluarkan dari Arsip asks nothing — a toast, and it leaves. */
export const UnarchiveIsAToast: Story = {
  name: "Keluarkan dari Arsip — a toast",
  beforeEach: cahayaArchived,
  render: () => <AtArchive />,
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await archivePage(canvasElement);
    const row = await canvas.findByTestId(`supplier-row-${CAHAYA.id}`, {}, { timeout: 4000 });

    const menu = await openRowSheet(within(row).getByTestId(`supplier-actions-${CAHAYA.id}`), `supplier-row-menu-${CAHAYA.id}`);
    await expect(rowMenuOrder(menu)).toEqual([
      `supplier-row-menu-${CAHAYA.id}-title`,
      `unarchive-supplier-${CAHAYA.id}`,
      `supplier-row-menu-${CAHAYA.id}-rule`,
      `delete-supplier-${CAHAYA.id}`,
    ]);
    await pickRowMenuItem(menu, `unarchive-supplier-${CAHAYA.id}`);

    await waitFor(() => expect(screen.getByText('Supplier "CV Cahaya Abadi" unarchived')).toBeVisible(), { timeout: 5000 });
    await expect(screen.queryByTestId("confirm-action")).toBeNull();
    await waitFor(() => expect(canvas.queryByTestId(`supplier-row-${CAHAYA.id}`)).toBeNull(), { timeout: 4000 });
    await expect(supplierArchiveCalls).toEqual([{ rpc: "supplierUnarchive", teamId: MELATI, id: CAHAYA.id }]);
  },
};

/** An archived supplier can still be deleted — Hapus confirms, as on the live list (soft). */
export const HapusFromTheArchive: Story = {
  name: "Hapus from the archive",
  beforeEach: cahayaArchived,
  render: () => <AtArchive />,
  play: async ({ canvasElement }) => {
    const canvas = await archivePage(canvasElement);
    const row = await canvas.findByTestId(`supplier-row-${CAHAYA.id}`, {}, { timeout: 4000 });

    const menu = await openRowSheet(within(row).getByTestId(`supplier-actions-${CAHAYA.id}`), `supplier-row-menu-${CAHAYA.id}`);
    await pickRowMenuItem(menu, `delete-supplier-${CAHAYA.id}`);
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.queryByTestId(`supplier-row-${CAHAYA.id}`)).toBeNull(), { timeout: 4000 });
    await canvas.findByTestId("suppliers-archive-empty", {}, { timeout: 4000 });
  },
};

/** Nothing archived — the archive says so, and offers nothing. Its back returns to the list. */
export const AnEmptyArchive: Story = {
  name: "Empty archive",
  render: () => <AtArchive />,
  play: async ({ canvasElement }) => {
    const canvas = await archivePage(canvasElement);
    const empty = await canvas.findByTestId("suppliers-archive-empty", {}, { timeout: 4000 });
    await expect(empty).toHaveTextContent("No archived suppliers.");
    await expect(within(empty).queryByRole("button")).toBeNull();

    await userEvent.click(canvas.getByTestId("suppliers-archive-back"));
    await canvas.findByTestId("suppliers-page", {}, { timeout: 4000 });
  },
};

/** THE CS READS THE ARCHIVE (its button, its rows) and is offered no write in it — no ⋯, no Arsipkan on the live list. */
export const CustomerServiceReadsTheArchive: Story = {
  name: "CS — reads, no write",
  beforeEach: () => {
    asRole(Role.SELLING_CS)();
    cahayaArchived();
  },
  render: () => <AtList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId(`supplier-row-${SUMBER.id}`, {}, { timeout: 4000 });
    await expect(canvas.queryByTestId(`supplier-actions-${SUMBER.id}`)).toBeNull();

    await userEvent.click(canvas.getByTestId("open-archived-suppliers"));
    const page = await archivePage(canvasElement);
    await page.findByTestId(`supplier-row-${CAHAYA.id}`, {}, { timeout: 4000 });
    await expect(page.queryByTestId(`supplier-actions-${CAHAYA.id}`)).toBeNull();
    await expect(page.queryByRole("columnheader", { name: "Actions" })).toBeNull();
  },
};

/** ON A PHONE Arsip and Tambah Pemasok are their icons alone, on the title's row (Produk's header). */
export const PhoneHeaderIcons: Story = {
  name: "Phone — Arsip and ＋ icons",
  globals: { viewport: { value: "mobile2" } },
  render: () => <AtList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId(`supplier-row-${SUMBER.id}`, {}, { timeout: 4000 });
    const open = canvas.getByTestId("open-archived-suppliers");
    await expect(open).toHaveAccessibleName("Archive");
    await expect(open).not.toHaveTextContent("Archive");
    await expect(canvas.getByTestId("open-create-supplier")).not.toHaveTextContent("Add Supplier");

    await userEvent.click(open);
    await archivePage(canvasElement);
  },
};
