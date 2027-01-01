import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { asRole } from "../../../../.storybook/sessionScenario";
import { archiveForStory, supplierArchiveCalls } from "../../../../.storybook/supplierStub";
import { channelFixture } from "../../../../.storybook/supplierFixtures";
import { supplierChannelClient } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import { SupplierChannelStatus } from "../../../gen/warehouse/supplier/v1/supplier_channel_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { SUPPLIER_DETAIL_META, SHOPEE_STORE, SUMBER, TOKOPEDIA_STORE, loaded } from "./kit";

// SUPPLIER DETAIL — the Toko tab's archive (a-supplier-and-its-store-can-be-archived; #568's accepted pictures 27 and 28
// — the-admin-team-suppliers-prototype-is-accepted): each live store's LABELLED Ubah · Arsipkan · Hapus, Arsipkan the
// third, between them (a-channel-action-is-labelled), its confirm, and under the live stores the fold *Toko pemasok di
// arsip (n)* — closed until opened, drawn only when n > 0 — with each archived store's Keluarkan dari Arsip (a toast) ·
// Hapus. Every write pinned with the team it was sent to: the selling team's own, which keeps the supplier. The page's
// stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen).

const meta = {
  title: "Pages/Selling/Suppliers/My Supplier/Detail/Stores Archive",
  ...SUPPLIER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const MELATI = 12n;
const WEBSITE_STORE = channelFixture(313n); // sumbermakmur.co.id

const websiteArchived = () => archiveForStory({ channels: [WEBSITE_STORE.id] });

async function storesShown(canvasElement: HTMLElement) {
  const canvas = await loaded(canvasElement);
  await canvas.findByTestId(`channel-row-${SHOPEE_STORE.id}`, {}, { timeout: 4000 });
  return canvas;
}

/** A LIVE STORE'S ACTIONS: Ubah · Arsipkan · Hapus, labelled, Arsipkan between the two. */
export const ArsipkanIsBetweenUbahAndHapus: Story = {
  name: "Ubah · Arsipkan · Hapus",
  play: async ({ canvasElement }) => {
    const canvas = await storesShown(canvasElement);
    const row = canvas.getByTestId(`channel-row-${SHOPEE_STORE.id}`);
    const buttons = within(row)
      .getAllByRole("button")
      .map((b) => b.getAttribute("data-testid"));
    await expect(buttons).toEqual([
      `edit-channel-${SHOPEE_STORE.id}`,
      `archive-channel-${SHOPEE_STORE.id}`,
      `delete-channel-${SHOPEE_STORE.id}`,
    ]);
    await expect(within(row).getByTestId(`archive-channel-${SHOPEE_STORE.id}`)).toHaveTextContent("Archive");
  },
};

/** ARSIPKAN TOKO CONFIRMS (picture 28's words), then the store leaves the live list for the fold. */
export const ArsipkanTokoConfirmsAndTheFoldAppears: Story = {
  name: "Arsipkan Toko confirms",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await storesShown(canvasElement);
    await expect(canvas.queryByTestId("archived-stores")).toBeNull();

    await userEvent.click(canvas.getByTestId(`archive-channel-${TOKOPEDIA_STORE.id}`));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(
      screen.getByText(/^Archive "Sumber Makmur Store" of PT Sumber Makmur\? It leaves the store pickers and the supplier's live stores/),
    ).toBeVisible();
    await expect(supplierArchiveCalls).toHaveLength(0);
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.queryByTestId(`channel-row-${TOKOPEDIA_STORE.id}`)).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(screen.getByText('Store "Sumber Makmur Store" archived')).toBeVisible(), { timeout: 5000 });
    const toggle = await canvas.findByTestId("archived-stores-toggle", {}, { timeout: 5000 });
    await expect(toggle).toHaveTextContent("Archived supplier stores (1)");
    await expect(supplierArchiveCalls).toEqual([{ rpc: "supplierChannelArchive", teamId: MELATI, id: TOKOPEDIA_STORE.id }]);
  },
};

/** THE FOLD — closed until opened: its count, then the archived store, muted, with its *Diarsipkan* badge. */
export const TheFoldIsClosedUntilOpened: Story = {
  name: "Fold — closed, then opened",
  beforeEach: websiteArchived,
  play: async ({ canvasElement }) => {
    const canvas = await storesShown(canvasElement);
    // Out of the live list.
    await expect(canvas.queryByTestId(`channel-row-${WEBSITE_STORE.id}`)).toBeNull();

    const toggle = await canvas.findByTestId("archived-stores-toggle", {}, { timeout: 4000 });
    await expect(toggle).toHaveTextContent("Archived supplier stores (1)");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByTestId("archived-stores-list")).toBeNull();
    // Under the live stores.
    await expect(toggle.getBoundingClientRect().top).toBeGreaterThan(canvas.getByTestId(`channel-row-${SHOPEE_STORE.id}`).getBoundingClientRect().bottom);

    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = await canvas.findByTestId("archived-stores-list");
    await expect(list).toHaveTextContent("Out of the store pickers — past restock lines keep them.");
    const row = within(list).getByTestId(`archived-store-${WEBSITE_STORE.id}`);
    await expect(row).toHaveTextContent(WEBSITE_STORE.name);
    await expect(within(row).getByTestId(`archived-store-${WEBSITE_STORE.id}-badge`)).toHaveTextContent("Archived");
    await expect(within(row).getByTestId(`unarchive-store-${WEBSITE_STORE.id}`)).toHaveTextContent("Unarchive");
    await expect(within(row).getByTestId(`delete-archived-store-${WEBSITE_STORE.id}`)).toHaveTextContent("Delete");

    await userEvent.click(toggle);
    await waitFor(() => expect(canvas.queryByTestId("archived-stores-list")).toBeNull());
  },
};

/** NO ARCHIVED STORE, NO FOLD — once its own read has answered 0. */
export const NoFoldWithoutAnArchivedStore: Story = {
  name: "Fold — absent at 0",
  play: async ({ canvasElement }) => {
    const list = spyOn(supplierChannelClient, "supplierChannelList");
    const canvas = await storesShown(canvasElement);
    // Wait for the fold's own read — the ARCHIVED one — to answer, then for the screen to settle on it.
    await waitFor(() =>
      expect(list.mock.calls.some(([req]) => req.filter?.status === SupplierChannelStatus.ARCHIVED)).toBe(true),
    );
    const at = list.mock.calls.findIndex(([req]) => req.filter?.status === SupplierChannelStatus.ARCHIVED);
    const answer = await list.mock.results[at]!.value;
    await expect(answer.pageInfo?.totalItems).toBe(0n);
    await new Promise((r) => setTimeout(r, 100));
    await expect(canvas.queryByTestId("archived-stores")).toBeNull();
    // The live list's own read sends no status — the same request every store picker sends.
    const live = list.mock.calls.find(([req]) => req.filter?.status !== SupplierChannelStatus.ARCHIVED);
    await expect(live?.[0].filter?.status).toBeUndefined();
  },
};

/** KELUARKAN DARI ARSIP from the fold asks nothing — a toast; the store is back among the live ones, the fold gone. */
export const UnarchiveFromTheFold: Story = {
  name: "Fold — Keluarkan dari Arsip",
  beforeEach: websiteArchived,
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await storesShown(canvasElement);
    await userEvent.click(await canvas.findByTestId("archived-stores-toggle", {}, { timeout: 4000 }));
    await userEvent.click(await canvas.findByTestId(`unarchive-store-${WEBSITE_STORE.id}`));

    await waitFor(() => expect(screen.getByText(`Store "${WEBSITE_STORE.name}" unarchived`)).toBeVisible(), { timeout: 5000 });
    await expect(screen.queryByTestId("confirm-action")).toBeNull();
    await canvas.findByTestId(`channel-row-${WEBSITE_STORE.id}`, {}, { timeout: 5000 });
    await waitFor(() => expect(canvas.queryByTestId("archived-stores")).toBeNull(), { timeout: 5000 });
    await expect(supplierArchiveCalls).toEqual([{ rpc: "supplierChannelUnarchive", teamId: MELATI, id: WEBSITE_STORE.id }]);
  },
};

/** An archived store can still be deleted from the fold — Hapus confirms (soft); the fold goes with its last store. */
export const HapusInTheFold: Story = {
  name: "Fold — Hapus",
  beforeEach: websiteArchived,
  play: async ({ canvasElement }) => {
    const canvas = await storesShown(canvasElement);
    await userEvent.click(await canvas.findByTestId("archived-stores-toggle", {}, { timeout: 4000 }));
    await userEvent.click(await canvas.findByTestId(`delete-archived-store-${WEBSITE_STORE.id}`));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);
    await waitFor(() => expect(canvas.queryByTestId("archived-stores")).toBeNull(), { timeout: 5000 });
    await expect(canvas.queryByTestId(`channel-row-${WEBSITE_STORE.id}`)).toBeNull();
  },
};

/** THE CS READS THE FOLD — its count and its stores — and is offered no write in it, nor Arsipkan on a live store. */
export const CustomerServiceReadsTheFold: Story = {
  name: "CS — the fold, no write",
  beforeEach: () => {
    asRole(Role.SELLING_CS)();
    websiteArchived();
  },
  play: async ({ canvasElement }) => {
    const canvas = await storesShown(canvasElement);
    await userEvent.click(await canvas.findByTestId("archived-stores-toggle", {}, { timeout: 4000 }));
    await canvas.findByTestId(`archived-store-${WEBSITE_STORE.id}`);
    await expect(canvas.queryByTestId(`unarchive-store-${WEBSITE_STORE.id}`)).toBeNull();
    await expect(canvas.queryByTestId(`delete-archived-store-${WEBSITE_STORE.id}`)).toBeNull();
    await expect(canvas.queryAllByTestId(/^edit-channel-|^archive-channel-|^delete-channel-/)).toHaveLength(0);
  },
};

/** AN ARCHIVED SUPPLIER'S TOKO TAB IS UNCHANGED — its stores listed, each with its three writes. */
export const AnArchivedSuppliersStoresAreUnchanged: Story = {
  name: "Archived supplier — Toko unchanged",
  beforeEach: () => archiveForStory({ suppliers: [SUMBER.id] }),
  play: async ({ canvasElement }) => {
    const canvas = await storesShown(canvasElement);
    await expect(canvas.getByTestId("supplier-detail-archived")).toBeVisible();
    await expect(canvas.getByTestId(`edit-channel-${SHOPEE_STORE.id}`)).toBeVisible();
    await expect(canvas.getByTestId(`archive-channel-${SHOPEE_STORE.id}`)).toBeVisible();
    await expect(canvas.getByTestId(`delete-channel-${SHOPEE_STORE.id}`)).toBeVisible();
    await expect(canvas.getByTestId("add-channel")).toBeVisible();
  },
};
