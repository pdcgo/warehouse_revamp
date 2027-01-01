import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { archiveForStory, supplierArchiveCalls } from "../../../../.storybook/supplierStub";
import { openRowMenu, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { SupplierStatus } from "../../../gen/warehouse/supplier/v1/supplier_pb";
import { DesktopLayout } from "../../../layouts/desktop/DesktopLayout";
import { userEvent } from "../../../lib/userEventStory";
import {
  ADMIN_SUPPLIERS_META,
  ANGGREK,
  KANCING,
  MAKMUR,
  MELATI,
  SUMBER,
  asRootOnTheRootTeam,
  desktopAt,
  lastListRequest,
  lineAfterInventory,
  listed,
} from "./kit";

// ARSIP PEMASOK, THE ADMIN TEAM'S (#568's accepted pictures 23, 25 and 26; a-supplier-and-its-store-can-be-archived,
// the-archive-is-a-page-of-its-own; docs/acceptances/supplier/archive.md givens 25, 28 and 31): *Arsip* opens a page of its
// own — the same read with `status = ARCHIVED`, *← Kembali ke Pemasok*, its lead, the search and the team filter, no
// Tambah — whose rows offer *Keluarkan dari Arsip* (a toast, no confirm) · Hapus, each sent with the supplier's team.

const List = desktopAt("/admin-suppliers");
const Archive = desktopAt("/admin-suppliers/archived");
const ArchiveMelati = desktopAt("/admin-suppliers/archived?team=12");

const meta = {
  title: "Pages/Admin Team/Supplier/Archive",
  component: DesktopLayout,
  ...ADMIN_SUPPLIERS_META,
  render: () => <Archive />,
} satisfies Meta<typeof DesktopLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two teams' suppliers archived — Toko Melati's PT Sumber Makmur and Toko Anggrek's CV Kancing Mas. */
const twoArchived = () => archiveForStory({ suppliers: [SUMBER.id, KANCING.id] });

async function archivePage(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("admin-suppliers-archive-page", {}, { timeout: 6000 });
  return canvas;
}

/** Arsip — an outline button BEFORE Tambah Pemasok — opens Arsip Pemasok; the archived ones are out of the live list. */
export const TheArsipButtonOpensTheArchive: Story = {
  name: "Arsip opens the archive",
  beforeEach: twoArchived,
  render: () => <List />,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [MAKMUR.id], [SUMBER.id, KANCING.id]);
    const open = canvas.getByTestId("admin-suppliers-open-archive");
    await expect(open).toHaveTextContent("Archive");
    await expect(open.compareDocumentPosition(canvas.getByTestId("admin-supplier-add")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await userEvent.click(open);
    await archivePage(canvasElement);
    await listed(canvasElement, [SUMBER.id, KANCING.id], [MAKMUR.id]);
  },
};

/** The archive page (picture 25): back, title, lead, the search and the team filter; every team's archived suppliers with
 *  their Tim; no Tambah; Pemasok stays lit. The read is the list's with `status = ARCHIVED`. */
export const TheArchivePage: Story = {
  name: "Archive page",
  beforeEach: twoArchived,
  play: async ({ canvasElement }) => {
    const canvas = await archivePage(canvasElement);
    await listed(canvasElement, [SUMBER.id, KANCING.id], [MAKMUR.id]);

    await expect(canvas.getByTestId("admin-suppliers-archive-back")).toHaveTextContent("Back to Suppliers");
    await expect(canvas.getByRole("heading", { name: "Supplier Archive" })).toBeVisible();
    await expect(canvas.getByTestId("admin-suppliers-search")).toBeVisible();
    await expect(canvas.getByTestId("admin-suppliers-team-filter")).toBeVisible();
    await expect(canvas.queryByTestId("admin-supplier-add")).toBeNull();
    await expect(canvas.queryByTestId("admin-suppliers-open-archive")).toBeNull();
    await expect(canvas.getByTestId(`admin-supplier-row-${SUMBER.id}-team`)).toHaveTextContent(MELATI.teamName);
    await expect(canvas.getByTestId(`admin-supplier-row-${KANCING.id}-team`)).toHaveTextContent(ANGGREK.teamName);
    await lineAfterInventory(canvas.getByTestId("nav-section-nav.sectionOperations"), true);
    await expect(lastListRequest()?.filter?.status).toBe(SupplierStatus.ARCHIVED);
  },
};

/** The team filter narrows the archive on the server too — Toko Melati's archived suppliers only (given 31). */
export const TheArchiveByTeam: Story = {
  name: "Archive — the team filter",
  beforeEach: twoArchived,
  render: () => <ArchiveMelati />,
  play: async ({ canvasElement }) => {
    await archivePage(canvasElement);
    await listed(canvasElement, [SUMBER.id], [KANCING.id]);
    await expect(lastListRequest()?.filter).toMatchObject({ ownerTeamId: MELATI.teamId, status: SupplierStatus.ARCHIVED });
  },
};

/** An archived row's ⋯ (picture 26): Keluarkan dari Arsip · ── · Hapus — no Ubah, no Kelola Toko, no Arsipkan. */
export const AnArchivedRowsMenu: Story = {
  name: "Archived row menu",
  beforeEach: twoArchived,
  play: async ({ canvasElement }) => {
    const canvas = await archivePage(canvasElement);
    await listed(canvasElement, [SUMBER.id]);
    const { menu } = await openRowMenu(canvas.getByTestId(`admin-supplier-row-${SUMBER.id}`), `admin-supplier-row-menu-${SUMBER.id}`);
    const order = rowMenuOrder(menu).filter((id) => id.startsWith("admin-supplier-") && !id.endsWith("-title"));
    await expect(order).toEqual([
      `admin-supplier-unarchive-${SUMBER.id}`,
      `admin-supplier-row-menu-${SUMBER.id}-rule`,
      `admin-supplier-delete-${SUMBER.id}`,
    ]);
  },
};

/** Keluarkan dari Arsip asks nothing — a toast; sent with the supplier's team; the row leaves the archive (given 28). */
export const UnarchiveIsAToast: Story = {
  name: "Keluarkan dari Arsip — a toast",
  beforeEach: twoArchived,
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await archivePage(canvasElement);
    await listed(canvasElement, [SUMBER.id]);
    const { menu } = await openRowMenu(canvas.getByTestId(`admin-supplier-row-${SUMBER.id}`), `admin-supplier-row-menu-${SUMBER.id}`);
    await pickRowMenuItem(menu, `admin-supplier-unarchive-${SUMBER.id}`);

    await waitFor(() => expect(screen.getByText(`Supplier "${SUMBER.name}" unarchived`)).toBeVisible(), { timeout: 5000 });
    await expect(screen.queryByTestId("confirm-action")).toBeNull();
    await expect(supplierArchiveCalls).toEqual([{ rpc: "supplierUnarchive", teamId: MELATI.teamId, id: SUMBER.id }]);
    await listed(canvasElement, [KANCING.id], [SUMBER.id]);
  },
};

/** Root's unarchive goes with the supplier's team too. */
export const RootUnarchivesWithTheSuppliersTeam: Story = {
  name: "Root — Keluarkan sent with the supplier's team",
  beforeEach: () => {
    asRootOnTheRootTeam();
    twoArchived();
  },
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await archivePage(canvasElement);
    await listed(canvasElement, [KANCING.id]);
    const { menu } = await openRowMenu(canvas.getByTestId(`admin-supplier-row-${KANCING.id}`), `admin-supplier-row-menu-${KANCING.id}`);
    await pickRowMenuItem(menu, `admin-supplier-unarchive-${KANCING.id}`);
    await waitFor(() => expect(supplierArchiveCalls).toEqual([{ rpc: "supplierUnarchive", teamId: ANGGREK.teamId, id: KANCING.id }]));
  },
};

/** Back from the archive goes to the list. */
export const BackGoesToTheList: Story = {
  name: "Archive — back",
  beforeEach: twoArchived,
  play: async ({ canvasElement }) => {
    const canvas = await archivePage(canvasElement);
    await userEvent.click(canvas.getByTestId("admin-suppliers-archive-back"));
    await canvas.findByTestId("admin-suppliers-page", {}, { timeout: 5000 });
    await listed(canvasElement, [MAKMUR.id], [SUMBER.id]);
    await waitFor(() => expect(lastListRequest()?.filter?.status).toBeUndefined());
  },
};
