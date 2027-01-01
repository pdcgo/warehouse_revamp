import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { supplierArchiveCalls } from "../../../../.storybook/supplierStub";
import { supplierChannelClient, supplierClient } from "../../../api/clients";
import { openRowMenu, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { DesktopLayout } from "../../../layouts/desktop/DesktopLayout";
import { userEvent } from "../../../lib/userEventStory";
import { ADMIN_SUPPLIERS_META, KENANGA, MAKMUR, MELATI, SUMBER, asRootOnTheRootTeam, desktopAt, listed } from "./kit";

// THE ROW ⋯'S WRITES AND TAMBAH PEMASOK (#568's accepted pictures 04–09b, 23 and 24; docs/acceptances/supplier/
// admin_manage.md givens 9, 12, 16, 19 and archive.md given 27): Ubah keeps the team, Hapus and Arsipkan confirm naming the
// team, Tambah asks the selling team first. EVERY write is pinned with the team it was SENT with — the supplier's own
// (Toko Melati, 12), never the admin team's.

const List = desktopAt("/admin-suppliers");

const meta = {
  title: "Pages/Admin Team/Supplier/Row Menu",
  component: DesktopLayout,
  ...ADMIN_SUPPLIERS_META,
  render: () => <List />,
} satisfies Meta<typeof DesktopLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

async function sumbersMenu(canvasElement: HTMLElement) {
  const canvas = await listed(canvasElement, [SUMBER.id]);
  const { menu } = await openRowMenu(canvas.getByTestId(`admin-supplier-row-${SUMBER.id}`), `admin-supplier-row-menu-${SUMBER.id}`);
  return menu;
}

async function dialog(testId: string) {
  const found = await screen.findByTestId(testId, {}, { timeout: 5000 });
  await waitFor(() => expect(found).toBeVisible());
  return found;
}

/** The row's ⋯: Ubah, Kelola Toko, then — after a rule, in red — Arsipkan and Hapus (picture 23). */
export const TheRowMenu: Story = {
  name: "Row menu",
  play: async ({ canvasElement }) => {
    const menu = await sumbersMenu(canvasElement);
    const order = rowMenuOrder(menu).filter((id) => id.startsWith("admin-supplier-") && !id.endsWith("-title"));
    await expect(order).toEqual([
      `admin-supplier-edit-${SUMBER.id}`,
      `admin-supplier-stores-${SUMBER.id}`,
      `admin-supplier-row-menu-${SUMBER.id}-rule`,
      `admin-supplier-archive-${SUMBER.id}`,
      `admin-supplier-delete-${SUMBER.id}`,
    ]);
  },
};

/** Ubah: the team that keeps it named, not changeable; Simpan sends SupplierUpdate with THAT team. */
export const EditKeepsTheTeam: Story = {
  name: "Ubah — sent with the supplier's team",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const update = spyOn(supplierClient, "supplierUpdate");
    await pickRowMenuItem(await sumbersMenu(canvasElement), `admin-supplier-edit-${SUMBER.id}`);
    const form = await dialog("admin-supplier-form");

    await expect(within(form).getByTestId("admin-supplier-form-team-kept")).toHaveTextContent(MELATI.teamName);
    await expect(within(form).queryByTestId("admin-supplier-form-team")).toBeNull();
    await expect(within(form).getByTestId("admin-supplier-form-name")).toHaveValue(SUMBER.name);

    await userEvent.clear(within(form).getByTestId("admin-supplier-form-name"));
    await userEvent.click(within(form).getByTestId("admin-supplier-form-name"));
    await userEvent.paste("PT Sumber Makmur Baru");
    await userEvent.click(within(form).getByTestId("admin-supplier-form-submit"));

    await waitFor(() => expect(update).toHaveBeenCalled());
    await expect(update.mock.calls[0]![0]).toMatchObject({ teamId: MELATI.teamId, supplierId: SUMBER.id, name: "PT Sumber Makmur Baru" });
    await listed(canvasElement, [SUMBER.id]);
    await waitFor(() => expect(within(canvasElement).getByTestId(`admin-supplier-row-${SUMBER.id}`)).toHaveTextContent("PT Sumber Makmur Baru"));
    await expect(within(canvasElement).getByTestId(`admin-supplier-row-${SUMBER.id}-team`)).toHaveTextContent(MELATI.teamName);
  },
};

/** Hapus confirms naming the team (picture 08), then SupplierDelete goes with the supplier's team; the row leaves. */
export const DeleteNamesTheTeam: Story = {
  name: "Hapus — names the team",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const remove = spyOn(supplierClient, "supplierDelete");
    await pickRowMenuItem(await sumbersMenu(canvasElement), `admin-supplier-delete-${SUMBER.id}`);

    const confirm = await dialog("confirm-action");
    await waitFor(() => expect(screen.getByText(/of Toko Melati\? It leaves every list and picker/)).toBeVisible());
    await userEvent.click(confirm);

    await waitFor(() => expect(remove).toHaveBeenCalled());
    await expect(remove.mock.calls[0]![0]).toMatchObject({ teamId: MELATI.teamId, supplierId: SUMBER.id });
    await waitFor(() => expect(screen.getByText(`Supplier "${SUMBER.name}" deleted`)).toBeVisible(), { timeout: 5000 });
    await listed(canvasElement, [MAKMUR.id], [SUMBER.id]);
  },
};

/** Arsipkan confirms naming the team (picture 24), then SupplierArchive goes with the supplier's team; the row leaves. */
export const ArchiveNamesTheTeam: Story = {
  name: "Arsipkan — names the team",
  play: async ({ canvasElement }) => {
    toaster.remove();
    await pickRowMenuItem(await sumbersMenu(canvasElement), `admin-supplier-archive-${SUMBER.id}`);

    const confirm = await dialog("confirm-action");
    await waitFor(() => expect(screen.getByText(/^Archive "PT Sumber Makmur" of Toko Melati\?/)).toBeVisible());
    await userEvent.click(confirm);

    await waitFor(() => expect(screen.getByText(`Supplier "${SUMBER.name}" archived`)).toBeVisible(), { timeout: 5000 });
    await expect(supplierArchiveCalls).toEqual([{ rpc: "supplierArchive", teamId: MELATI.teamId, id: SUMBER.id }]);
    await listed(canvasElement, [MAKMUR.id], [SUMBER.id]);
  },
};

/** Tambah Pemasok: the selling team FIRST, selling teams only; Tambah waits for a team AND a name. */
export const AddAsksTheTeamFirst: Story = {
  name: "Tambah — the team first",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id]);
    await userEvent.click(canvas.getByTestId("admin-supplier-add"));
    const form = await dialog("admin-supplier-form");
    const submit = within(form).getByTestId("admin-supplier-form-submit");

    // The team field leads the form.
    const fields = [...form.querySelectorAll("[data-testid^='admin-supplier-form-']")].map((el) => el.getAttribute("data-testid"));
    await expect(fields.indexOf("admin-supplier-form-team")).toBeLessThan(fields.indexOf("admin-supplier-form-name"));
    await expect(submit).toBeDisabled();

    // A name alone is not enough.
    await userEvent.click(within(form).getByTestId("admin-supplier-form-name"));
    await userEvent.paste("CV Baru Jaya");
    await expect(submit).toBeDisabled();

    // The team list: selling teams only.
    await userEvent.click(within(within(form).getByTestId("admin-supplier-form-team")).getByRole("combobox"));
    await waitFor(() => expect(within(form).getByTestId("team-select-option-SL-01")).toBeVisible(), { timeout: 5000 });
    await expect(within(form).getByTestId("team-select-option-SL-02")).toBeVisible();
    await expect(within(form).queryByTestId("team-select-option-WH-01")).toBeNull();
    await userEvent.click(within(form).getByTestId("team-select-option-SL-02"));

    // Picking the team starts the form again — the name typed before it is gone, so Tambah stays off until one is typed.
    await waitFor(() => expect(within(form).getByTestId("admin-supplier-form-name")).toHaveValue(""));
    await expect(submit).toBeDisabled();
    await userEvent.click(within(form).getByTestId("admin-supplier-form-name"));
    await userEvent.paste("CV Baru Jaya");
    await waitFor(() => expect(submit).toBeEnabled());
  },
};

/** …and Tambah saves it WITH THE PICKED TEAM as its scope — Toko Kenanga's, listed under it. */
export const AddSavesWithThePickedTeam: Story = {
  name: "Tambah — sent with the picked team",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const create = spyOn(supplierClient, "supplierCreate");
    const canvas = await listed(canvasElement, [SUMBER.id]);
    await userEvent.click(canvas.getByTestId("admin-supplier-add"));
    const form = await dialog("admin-supplier-form");

    await userEvent.click(within(within(form).getByTestId("admin-supplier-form-team")).getByRole("combobox"));
    await waitFor(() => expect(within(form).getByTestId("team-select-option-SL-02")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(within(form).getByTestId("team-select-option-SL-02"));
    await userEvent.click(within(form).getByTestId("admin-supplier-form-name"));
    await userEvent.paste("CV Baru Jaya");
    await waitFor(() => expect(within(form).getByTestId("admin-supplier-form-submit")).toBeEnabled());
    await userEvent.click(within(form).getByTestId("admin-supplier-form-submit"));

    await waitFor(() => expect(create).toHaveBeenCalled());
    await expect(create.mock.calls[0]![0]).toMatchObject({ teamId: KENANGA.teamId, name: "CV Baru Jaya" });
    await waitFor(() => expect(screen.getByText(`Supplier "CV Baru Jaya" created`)).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByText("CV Baru Jaya")).toBeVisible(), { timeout: 5000 });
  },
};

/** Kelola Toko: the supplier and its team named, each live store with LABELLED Ubah · Arsipkan · Hapus, Tambah Toko at
 *  its foot (picture 29). */
export const ManageStores: Story = {
  name: "Kelola Toko",
  play: async ({ canvasElement }) => {
    await pickRowMenuItem(await sumbersMenu(canvasElement), `admin-supplier-stores-${SUMBER.id}`);
    const stores = await dialog("admin-stores-dialog");

    await expect(within(stores).getByTestId("admin-stores-of")).toHaveTextContent(`${SUMBER.name} · ${MELATI.teamName}`);
    await waitFor(() => expect(within(stores).getByTestId("admin-store-311")).toBeVisible(), { timeout: 5000 });
    for (const id of [311, 312, 313]) {
      const row = within(stores).getByTestId(`admin-store-${id}`);
      await expect(within(row).getByTestId(`edit-channel-${id}`)).toHaveTextContent("Edit");
      await expect(within(row).getByTestId(`archive-channel-${id}`)).toHaveTextContent("Archive");
      await expect(within(row).getByTestId(`delete-channel-${id}`)).toHaveTextContent("Delete");
    }
    // The deleted store (314) is no live store.
    await expect(within(stores).queryByTestId("admin-store-314")).toBeNull();
    await expect(within(stores).getByTestId("admin-stores-add")).toHaveTextContent("Add Store");
  },
};

/** A store's Arsipkan in Kelola Toko: picture 28's confirm, sent with the supplier's team; it moves into the fold. */
export const ManageStoresArchivesAStore: Story = {
  name: "Kelola Toko — Arsipkan a store",
  play: async ({ canvasElement }) => {
    toaster.remove();
    await pickRowMenuItem(await sumbersMenu(canvasElement), `admin-supplier-stores-${SUMBER.id}`);
    const stores = await dialog("admin-stores-dialog");
    await userEvent.click(await within(stores).findByTestId("archive-channel-312", {}, { timeout: 5000 }));

    await waitFor(() => expect(screen.getByText(/^Archive "Sumber Makmur Store" of PT Sumber Makmur\?/)).toBeVisible());
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(screen.getByText(`Store "Sumber Makmur Store" archived`)).toBeVisible(), { timeout: 5000 });
    await expect(supplierArchiveCalls).toEqual([{ rpc: "supplierChannelArchive", teamId: MELATI.teamId, id: 312n }]);
    await waitFor(() => expect(within(stores).queryByTestId("admin-store-312")).toBeNull(), { timeout: 5000 });
    await userEvent.click(await within(stores).findByTestId("admin-stores-archived-toggle", {}, { timeout: 5000 }));
    await waitFor(() => expect(within(stores).getByTestId("archived-store-312")).toBeVisible(), { timeout: 5000 });
  },
};

/** Tambah Toko from Kelola Toko — the store form on top of it, SupplierChannelCreate sent with the supplier's team. */
export const ManageStoresAddsAStore: Story = {
  name: "Kelola Toko — Tambah Toko",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const create = spyOn(supplierChannelClient, "supplierChannelCreate");
    await pickRowMenuItem(await sumbersMenu(canvasElement), `admin-supplier-stores-${SUMBER.id}`);
    const stores = await dialog("admin-stores-dialog");
    await userEvent.click(within(stores).getByTestId("admin-stores-add"));

    // The store form opens ON TOP of Kelola Toko.
    const name = await screen.findByTestId("channel-name", {}, { timeout: 5000 });
    await waitFor(() => expect(name).toBeVisible());
    await expect(stores).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("marketplace-select"));
    await userEvent.click((await screen.findAllByRole("option", { name: /Shopee/ }))[0]!);
    await userEvent.click(name);
    await userEvent.paste("Sumber Makmur Baru");
    await userEvent.click(screen.getByTestId("submit-channel"));

    await waitFor(() => expect(create).toHaveBeenCalled());
    await expect(create.mock.calls[0]![0]).toMatchObject({ teamId: MELATI.teamId, supplierId: SUMBER.id, name: "Sumber Makmur Baru" });
  },
};

/** Root's row menu writes go with the supplier's team too — Root's bypass would pass its own, but the rows live there. */
export const RootWritesWithTheSuppliersTeam: Story = {
  name: "Root — Arsipkan sent with the supplier's team",
  beforeEach: asRootOnTheRootTeam,
  play: async ({ canvasElement }) => {
    toaster.remove();
    await pickRowMenuItem(await sumbersMenu(canvasElement), `admin-supplier-archive-${SUMBER.id}`);
    await userEvent.click(await dialog("confirm-action"));
    await waitFor(() => expect(supplierArchiveCalls).toEqual([{ rpc: "supplierArchive", teamId: MELATI.teamId, id: SUMBER.id }]));
  },
};
