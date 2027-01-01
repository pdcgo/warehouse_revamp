import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, Flex, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { Archive, ChevronDown, ChevronRight, Pencil, RotateCcw, Trash2 } from "lucide-react";

import { rpcError } from "../../api/clients";
import { BrandLogo } from "../../components/badges/BrandLogo";
import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { SupplierChannelStatus } from "../../gen/warehouse/supplier/v1/supplier_channel_pb";
import { useIsMobile } from "../../layouts/shell";
import type { SupplierChannelRecord } from "./adapt";
import { ChannelBrowser } from "./ChannelBrowser";
import {
  useArchiveSupplierChannel,
  useDeleteSupplierChannel,
  useSupplierChannelPage,
  useUnarchiveSupplierChannel,
} from "./queries";
import { SupplierChannelFormDialog } from "./SupplierChannelFormDialog";
import type { FigureMarks } from "./SupplierFigures";

// A SUPPLIER'S STORES, WHERE THEY ARE MANAGED — the Toko tab of the selling team's supplier page and (#570 phase 2) of
// the admin team's, and the admin team's Kelola Toko dialog. Built live on #568's accepted prototype
// (the-admin-team-suppliers-prototype-is-accepted, pictures 27–29):
//
//   each live store:  [✎ Ubah] [🗃 Arsipkan] [🗑 Hapus]   ← labelled (a-channel-action-is-labelled), Arsipkan the third,
//                                                           between them; Arsipkan confirms (picture 28)
//   under the live stores, only when the supplier has one:
//   ▸ Toko pemasok di arsip (1)                            ← a fold, CLOSED until opened; n from the read's page_info
//     Tidak muncul di pilihan toko — baris restok lama tetap memakainya.
//     [L] Sumber Makmur Bukalapak [🗃 Diarsipkan]          [↺ Keluarkan dari Arsip] [🗑 Hapus]
//         Bukalapak · https://www.bukalapak.com/sumbermakmur
//
// Keluarkan dari Arsip does not confirm (a toast, as Produk's Pulihkan). Every read and write here is scoped by `teamId`:
// the selling team's page passes its own team (it writes only its own suppliers), the admin team's the supplier's team.

/** How many archived stores the fold reads — one page, n from its page_info. A supplier has a handful of stores. */
export const ARCHIVED_STORES_LIMIT = 50;

/** A store's *Arsipkan* confirm — picture 28's words, the supplier named. */
export function ArchiveStoreConfirm({
  store,
  supplierName,
  onConfirm,
  onClose,
}: {
  /** The store being asked about; null = closed. */
  store: { name: string } | null;
  supplierName: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  if (!store) return null;

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t("suppliers.archive.storeTitle")}
      message={t("suppliers.archive.storeConfirm", { name: store.name, supplier: supplierName })}
      confirmLabel={t("suppliers.archive.action")}
      sheetOnPhone
      onConfirm={onConfirm}
    />
  );
}

/** A live store's three labelled actions — Ubah · Arsipkan · Hapus, the same on a table row and at a phone block's foot. */
export function StoreRowActions({
  channel,
  onEdit,
  onArchive,
  onDelete,
  deleteMessage,
}: {
  channel: SupplierChannelRecord;
  onEdit: () => void;
  onArchive: () => void;
  /** Hapus's confirmed write — the confirm is the row's own. */
  onDelete: () => Promise<void>;
  /** Hapus's confirm in the caller's own words (Kelola Toko names the supplier); unset = the Toko tab's. */
  deleteMessage?: string;
}) {
  const { t } = useTranslation();

  return (
    <HStack justify="end" gap="1.5">
      <Button size="xs" variant="outline" data-testid={`edit-channel-${channel.id}`} onClick={onEdit}>
        <Icon as={Pencil} boxSize="4" />
        {t("supplierChannel.editAction")}
      </Button>
      <Button size="xs" variant="outline" data-testid={`archive-channel-${channel.id}`} onClick={onArchive}>
        <Icon as={Archive} boxSize="4" />
        {t("suppliers.archive.action")}
      </Button>
      <ConfirmDialog
        title={t("supplierChannel.deleteTitle")}
        message={deleteMessage ?? t("supplierChannel.deleteConfirm", { name: channel.name })}
        confirmLabel={t("supplierChannel.delete")}
        onConfirm={onDelete}
        trigger={
          <Button size="xs" variant="outline" colorPalette="error" data-testid={`delete-channel-${channel.id}`}>
            <Icon as={Trash2} boxSize="4" />
            {t("supplierChannel.delete")}
          </Button>
        }
      />
    </HStack>
  );
}

/** The store writes a page offers — Hapus and its toasts — shared by the live rows, the fold and Kelola Toko. */
export function useStoreDelete(teamId: bigint) {
  const { t } = useTranslation();
  const deleteChannel = useDeleteSupplierChannel();

  // `mutateAsync`, not `mutate`, because ConfirmDialog AWAITS its onConfirm to hold the button in its loading state; it
  // REJECTS on failure, so the catch is not optional.
  return async function remove(channel: { id: bigint; name: string }) {
    try {
      await deleteChannel.mutateAsync({ teamId, channelId: channel.id });
      toaster.create({ type: "success", title: t("supplierChannel.deleted", { name: channel.name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("supplierChannel.deleteFailed"), description: rpcError(err) });
    }
  };
}

/** A store's *Arsipkan*, once confirmed — the write and its toasts; the Toko tab and Kelola Toko alike. */
export function useStoreArchive(teamId: bigint) {
  const { t } = useTranslation();
  const archiveWrite = useArchiveSupplierChannel();

  return async function archive(store: { id: bigint; name: string }) {
    try {
      await archiveWrite.mutateAsync({ teamId, channelId: store.id });
      toaster.create({ type: "success", title: t("suppliers.archive.storeArchived", { name: store.name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("suppliers.archive.archiveFailed"), description: rpcError(err) });
    }
  };
}

/**
 * THE FOLD OF A SUPPLIER'S ARCHIVED STORES — under its live stores, *Toko pemasok di arsip (n)*, closed until opened and
 * drawn only when n > 0. It reads them itself (SupplierChannelList, `SUPPLIER_CHANNEL_STATUS_ARCHIVED`), so the Toko tab
 * and Kelola Toko mount the same thing. Every reader sees it; only `canManage` is offered Keluarkan dari Arsip · Hapus.
 */
export function ArchivedStoresFold({
  teamId,
  supplierId,
  canManage,
  testId = "archived-stores",
}: {
  /** The read's and the writes' scope — the team that keeps the supplier on the admin team's page, else the caller's. */
  teamId: bigint;
  supplierId: bigint;
  canManage: boolean;
  testId?: string;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const remove = useStoreDelete(teamId);
  const unarchiveWrite = useUnarchiveSupplierChannel();

  // Not narrowed by the page's warehouse chip (⚠ my spec): the fold is about which stores are archived, not where their
  // goods went — and a chip change is then no second read of it.
  const query = useSupplierChannelPage({
    teamId,
    supplierId,
    q: "",
    channelType: Marketplace.UNSPECIFIED,
    status: SupplierChannelStatus.ARCHIVED,
    page: 1,
    pageSize: ARCHIVED_STORES_LIMIT,
  });
  const stores = query.data?.channels ?? [];
  const n = query.data?.totalItems ?? 0;
  if (n === 0) return null;

  async function unarchive(store: SupplierChannelRecord) {
    try {
      await unarchiveWrite.mutateAsync({ teamId, channelId: store.id });
      toaster.create({ type: "success", title: t("suppliers.archive.storeUnarchived", { name: store.name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("suppliers.archive.unarchiveFailed"), description: rpcError(err) });
    }
  }

  return (
    <Stack gap="2" data-testid={testId}>
      <Button
        size="xs"
        variant="ghost"
        alignSelf="flex-start"
        aria-expanded={open}
        data-testid={`${testId}-toggle`}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon as={open ? ChevronDown : ChevronRight} boxSize="4" />
        {t("suppliers.archive.storesFold", { n })}
      </Button>

      {open && (
        <Stack gap="2" data-testid={`${testId}-list`}>
          <Text fontSize="xs" color="fg.muted">
            {t("suppliers.archive.storesFoldHint")}
          </Text>
          <Stack gap="0" borderWidth="1px" rounded="l2" divideY="1px" bg="bg.subtle">
            {stores.map((store) => (
              <Flex
                key={store.id.toString()}
                align={isMobile ? "stretch" : "center"}
                direction={isMobile ? "column" : "row"}
                gap="2"
                px="3"
                py="2.5"
                data-testid={`archived-store-${store.id}`}
              >
                <Flex align="center" gap="2.5" flex="1" minW="0">
                  <BrandLogo marketplace={store.channelType} />
                  <Stack gap="0" minW="0">
                    <HStack gap="2" minW="0">
                      <Text fontWeight="bold" color="fg.muted" truncate>
                        {store.name}
                      </Text>
                      <Badge size="sm" colorPalette="gray" variant="outline" flexShrink={0} data-testid={`archived-store-${store.id}-badge`}>
                        <Icon as={Archive} boxSize="3" />
                        {t("suppliers.archive.badge")}
                      </Badge>
                    </HStack>
                    <Text fontSize="xs" color="fg.muted" truncate>
                      {store.uri ? `${marketplaceLabel(store.channelType)} · ${store.uri}` : marketplaceLabel(store.channelType)}
                    </Text>
                  </Stack>
                </Flex>
                {canManage && (
                  <HStack gap="1.5" justify="end" flexShrink={0}>
                    <Button
                      size="xs"
                      variant="outline"
                      loading={unarchiveWrite.isPending && unarchiveWrite.variables?.channelId === store.id}
                      data-testid={`unarchive-store-${store.id}`}
                      onClick={() => void unarchive(store)}
                    >
                      <Icon as={RotateCcw} boxSize="4" />
                      {t("suppliers.archive.unarchiveAction")}
                    </Button>
                    <ConfirmDialog
                      title={t("supplierChannel.deleteTitle")}
                      message={t("supplierChannel.deleteConfirm", { name: store.name })}
                      confirmLabel={t("supplierChannel.delete")}
                      onConfirm={() => remove(store)}
                      trigger={
                        <Button size="xs" variant="outline" colorPalette="error" data-testid={`delete-archived-store-${store.id}`}>
                          <Icon as={Trash2} boxSize="4" />
                          {t("supplierChannel.delete")}
                        </Button>
                      }
                    />
                  </HStack>
                )}
              </Flex>
            ))}
          </Stack>
        </Stack>
      )}
    </Stack>
  );
}

/**
 * THE TOKO TAB — the shared ChannelBrowser over the supplier's LIVE stores, with what only the team that keeps it may do
 * (Tambah Toko, each store's Ubah · Arsipkan · Hapus), and the fold of its archived stores under it. Reads cross teams
 * and writes do not, so the page decides `canManage`; the discover detail mounts the bare browser, read-only.
 */
export function SupplierStoresPanel({
  teamId,
  supplierId,
  supplierName,
  canManage,
  figureMarks,
  warehouseId,
  onClearWarehouse,
  exportable = true,
}: {
  /**
   * The scope of every read and write here: the selling team's page passes the CURRENT team (it may read any team's
   * supplier, and writes only when it keeps it); the admin team's page passes the team that KEEPS the supplier.
   */
  teamId: bigint;
  supplierId: bigint;
  /** Named in the Arsipkan confirm — *"… dari PT Sumber Makmur?"*. */
  supplierName: string;
  /** The writes: the team keeps the supplier and the role writes suppliers (canManageSuppliers — never the CS, #160). */
  canManage: boolean;
  /** Marks for each store's Terjual and Siap — none: they are real (InventoryService.SupplierGoods). */
  figureMarks?: FigureMarks;
  /** The page's Gudang terkait chip — the stores received there (a-supplier-page-is-scoped-by-its-warehouses); 0n = all. */
  warehouseId?: bigint;
  /** Back to every warehouse, from the empty hint the chip alone can leave. */
  onClearWarehouse?: () => void;
  /** The Toko tab's Export may be offered (default yes) — the admin team's page passes false for the admin team. */
  exportable?: boolean;
}) {
  const [editing, setEditing] = useState<SupplierChannelRecord | null>(null);
  const [archiving, setArchiving] = useState<SupplierChannelRecord | null>(null);
  const remove = useStoreDelete(teamId);
  const archiveStore = useStoreArchive(teamId);

  async function archive() {
    if (!archiving) return;
    await archiveStore(archiving);
  }

  const rowActions = (ch: SupplierChannelRecord) => (
    <StoreRowActions channel={ch} onEdit={() => setEditing(ch)} onArchive={() => setArchiving(ch)} onDelete={() => remove(ch)} />
  );

  return (
    <Stack gap="card">
      <ChannelBrowser
        teamId={teamId}
        supplierId={supplierId}
        actions={canManage ? <SupplierChannelFormDialog teamId={teamId} supplierId={supplierId} /> : undefined}
        emptyAction={
          canManage ? (
            <SupplierChannelFormDialog teamId={teamId} supplierId={supplierId} testId="add-channel-empty" />
          ) : undefined
        }
        rowActions={canManage ? rowActions : undefined}
        figureMarks={figureMarks}
        warehouseId={warehouseId}
        onClearWarehouse={onClearWarehouse}
        exportable={exportable}
      />

      <ArchivedStoresFold teamId={teamId} supplierId={supplierId} canManage={canManage} />

      {/* One edit dialog, driven by the row's Ubah. Keyed so it re-initialises per store. */}
      {editing && (
        <SupplierChannelFormDialog
          key={editing.id.toString()}
          teamId={teamId}
          supplierId={supplierId}
          channel={editing}
          open
          onOpenChange={(o) => {
            if (!o) setEditing(null);
          }}
        />
      )}
      <ArchiveStoreConfirm store={archiving} supplierName={supplierName} onConfirm={archive} onClose={() => setArchiving(null)} />
    </Stack>
  );
}
