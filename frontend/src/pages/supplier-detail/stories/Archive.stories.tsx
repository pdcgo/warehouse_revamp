import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { archiveForStory, supplierArchiveCalls } from "../../../../.storybook/supplierStub";
import { toaster } from "../../../components/feedback/Toaster";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { SupplierDetailPage } from "../index";
import { SUPPLIER_DETAIL_META, SUMBER, loaded } from "./kit";

// SUPPLIER DETAIL — the header's archive (a-supplier-and-its-store-can-be-archived; #568's accepted pictures 27 and 30 —
// the-admin-team-suppliers-prototype-is-accepted): a live supplier's three labelled actions Ubah · Arsipkan · Hapus
// (a-desktop-header-shows-three-actions), Arsipkan's confirm, the archived state — a *Diarsipkan* badge, one line,
// Keluarkan dari Arsip · Hapus only, Back to the archive — and the phone's. Every write pinned with the team it was sent
// to: the selling team's own, which keeps the supplier. The page's stories are grouped by the part of the screen they
// are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Suppliers/My Supplier/Detail/Archive",
  ...SUPPLIER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const MELATI = 12n;

// The page with both of its ways back — the list and the archive.
const Routed = routedPage(
  [
    { path: "/inventories/suppliers/:supplierId", element: <SupplierDetailPage /> },
    marker("/inventories/suppliers", "at-suppliers"),
    marker("/inventories/suppliers/archived", "at-suppliers-archive"),
  ],
  `/inventories/suppliers/${SUMBER.id}`,
);

const sumberArchived = () => archiveForStory({ suppliers: [SUMBER.id] });

/** A LIVE supplier: Ubah · Arsipkan · Hapus, labelled, in that order — three, so no ⋯; no badge, no archived line. */
export const ALiveSupplierHasThreeActions: Story = {
  name: "Live — Ubah · Arsipkan · Hapus",
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const edit = await canvas.findByTestId("supplier-detail-edit");
    const archive = canvas.getByTestId("supplier-detail-archive");
    const del = canvas.getByTestId("supplier-detail-delete");
    await expect(edit).toHaveTextContent("Edit");
    await expect(archive).toHaveTextContent("Archive");
    await expect(del).toHaveTextContent("Delete");
    await expect(edit.compareDocumentPosition(archive) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(archive.compareDocumentPosition(del) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(canvas.queryByTestId("supplier-detail-menu")).toBeNull();
    await expect(canvas.queryByTestId("supplier-detail-archived")).toBeNull();
    await expect(canvas.queryByTestId("supplier-detail-archived-note")).toBeNull();
    await expect(canvas.queryByTestId("supplier-detail-unarchive")).toBeNull();
    await expect(canvas.getByTestId("supplier-detail-back")).toHaveTextContent("Back to Suppliers");
  },
};

/** ARSIPKAN CONFIRMS (picture 24's words; the team's own page names no team), then the page says it is archived. */
export const ArsipkanConfirmsAndThePageSaysArchived: Story = {
  name: "Arsipkan confirms",
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await loaded(canvasElement);
    await userEvent.click(await canvas.findByTestId("supplier-detail-archive"));

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByText(/^Archive "PT Sumber Makmur"\? It leaves the list, Discover and every picker/)).toBeVisible();
    await expect(supplierArchiveCalls).toHaveLength(0);
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.getByTestId("supplier-detail-archived")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(screen.getByText('Supplier "PT Sumber Makmur" archived')).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("supplier-detail-unarchive")).toBeVisible();
    await expect(canvas.queryByTestId("supplier-detail-edit")).toBeNull();
    await expect(canvas.queryByTestId("supplier-detail-archive")).toBeNull();
    await expect(canvas.getByTestId("supplier-detail-back")).toHaveTextContent("Back to Archive");
    await expect(supplierArchiveCalls).toEqual([{ rpc: "supplierArchive", teamId: MELATI, id: SUMBER.id }]);
  },
};

/** AN ARCHIVED SUPPLIER'S PAGE (picture 30): the badge, one line, Keluarkan dari Arsip · Hapus only; Back → the archive. */
export const AnArchivedSuppliersPage: Story = {
  name: "Archived — badge, line, back to archive",
  beforeEach: sumberArchived,
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("supplier-detail-archived")).toHaveTextContent("Archived"));
    await expect(canvas.getByTestId("supplier-detail-archived-note")).toHaveTextContent(
      "This supplier is archived — out of every picker. Unarchive it to restock from it again.",
    );
    // The line sits under the name, above who the supplier is.
    const name = canvas.getByTestId("supplier-detail-name").getBoundingClientRect();
    const note = canvas.getByTestId("supplier-detail-archived-note").getBoundingClientRect();
    await expect(note.top).toBeGreaterThanOrEqual(name.bottom);
    await expect(note.bottom).toBeLessThanOrEqual(canvas.getByTestId("supplier-detail-meta").getBoundingClientRect().top + 1);

    await expect(canvas.getByTestId("supplier-detail-unarchive")).toHaveTextContent("Unarchive");
    await expect(canvas.getByTestId("supplier-detail-delete")).toBeVisible();
    await expect(canvas.queryByTestId("supplier-detail-edit")).toBeNull();
    await expect(canvas.queryByTestId("supplier-detail-archive")).toBeNull();

    await userEvent.click(canvas.getByTestId("supplier-detail-back"));
    await canvas.findByTestId("at-suppliers-archive");
  },
};

/** KELUARKAN DARI ARSIP asks nothing — a toast, and the page is a live supplier's again. */
export const UnarchiveIsAToast: Story = {
  name: "Keluarkan dari Arsip — a toast",
  beforeEach: sumberArchived,
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await loaded(canvasElement);
    await userEvent.click(await canvas.findByTestId("supplier-detail-unarchive"));

    await waitFor(() => expect(screen.getByText('Supplier "PT Sumber Makmur" unarchived')).toBeVisible(), { timeout: 5000 });
    await expect(screen.queryByTestId("confirm-action")).toBeNull();
    await waitFor(() => expect(canvas.queryByTestId("supplier-detail-archived")).toBeNull(), { timeout: 5000 });
    await expect(canvas.getByTestId("supplier-detail-edit")).toBeVisible();
    await expect(canvas.getByTestId("supplier-detail-archive")).toBeVisible();
    await expect(supplierArchiveCalls).toEqual([{ rpc: "supplierUnarchive", teamId: MELATI, id: SUMBER.id }]);
  },
};

/** Hapus on an archived supplier still confirms, and lands on the archive it came from. */
export const DeletingAnArchivedOneGoesBackToTheArchive: Story = {
  name: "Archived — Hapus back to archive",
  beforeEach: sumberArchived,
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(await canvas.findByTestId("supplier-detail-delete"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);
    await canvas.findByTestId("at-suppliers-archive", {}, { timeout: 4000 });
  },
};

/** ON A PHONE an archived supplier's two actions are their icons, on the name's row — no ⋯. */
export const PhoneArchivedHeader: Story = {
  name: "Phone — archived, two icons",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: sumberArchived,
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const unarchive = await canvas.findByTestId("supplier-detail-unarchive");
    await expect(unarchive).toHaveAccessibleName("Unarchive");
    await expect(unarchive).not.toHaveTextContent("Unarchive");
    await expect(canvas.getByTestId("supplier-detail-delete")).toBeVisible();
    await expect(canvas.queryByTestId("supplier-detail-menu")).toBeNull();
    await expect(canvas.getByTestId("supplier-detail-archived")).toBeVisible();
  },
};

/** THE CS SEES THE ARCHIVED STATE — the badge and the line — and is offered no write (#160). */
export const CustomerServiceSeesTheStateButNoWrite: Story = {
  name: "CS — archived, no write",
  beforeEach: () => {
    asRole(Role.SELLING_CS)();
    sumberArchived();
  },
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("supplier-detail-archived")).toBeVisible());
    await expect(canvas.getByTestId("supplier-detail-archived-note")).toBeVisible();
    await expect(canvas.queryByTestId("supplier-detail-unarchive")).toBeNull();
    await expect(canvas.queryByTestId("supplier-detail-delete")).toBeNull();
    await expect(canvas.queryByTestId("supplier-detail-edit")).toBeNull();
    await expect(canvas.queryByTestId("supplier-detail-archive")).toBeNull();
  },
};
