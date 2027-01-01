import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Flex, Stack, Text } from "@chakra-ui/react";

import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { BrandLogo } from "../../components/badges/BrandLogo";
import { DialogSheet } from "../../components/chrome/DialogSheet";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import type { SupplierChannelRecord } from "../../features/suppliers/adapt";
import { supplierActingTeam } from "../../features/suppliers/actingTeam";
import type { OwnedSupplier } from "../../features/suppliers/discover";
import { useSupplierChannels } from "../../features/suppliers/queries";
import { SupplierChannelFormDialog } from "../../features/suppliers/SupplierChannelFormDialog";
import {
  ArchiveStoreConfirm,
  ArchivedStoresFold,
  StoreRowActions,
  useStoreArchive,
  useStoreDelete,
} from "../../features/suppliers/SupplierStores";
import { useTeam } from "../../features/team/TeamContext";
import { useIsMobile } from "../../layouts/shell";

// KELOLA TOKO — the row menu's store work, in a centred dialog (#568's accepted pictures 06, 07, 16 and 29;
// the-admin-team-manages-every-teams-suppliers, *what it does*: add / edit / archive / delete its stores — the delete SOFT,
// a-store-delete-is-soft-too). The supplier's LIVE stores, one line each, with the Toko tab's LABELLED actions
// (a-channel-action-is-labelled — StoreRowActions, the shared part); the archived ones in the Toko tab's fold under them
// (ArchivedStoresFold); Tambah Toko at the foot. Each store's form and its delete open ON TOP of it.
//
//   Kelola Toko                                                    ×
//   PT Sumber Makmur · Toko Melati
//   [S] Sumber Makmur Official            [✎ Ubah] [🗃 Arsipkan] [🗑 Hapus]
//       Shopee · https://shopee.co.id/sumbermakmur
//   ▸ Toko pemasok di arsip (1)
//                                                  [Tutup] [＋ Tambah Toko]
//
// Every read and write here goes with the team that KEEPS the supplier (supplierActingTeam) — the admin team's own id
// would find no store. A drawer from the bottom on a phone (DialogSheet). The supplier's page carries the same work on
// its Toko tab.
export function AdminStoresDialog({
  open,
  onOpenChange,
  supplier,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplier: OwnedSupplier;
}) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const isMobile = useIsMobile();
  const scope = supplierActingTeam(current, supplier) ?? supplier.teamId;
  // The store being edited (Ubah, on top); the one asked about (Arsipkan, on top).
  const [editing, setEditing] = useState<SupplierChannelRecord | null>(null);
  const [archiving, setArchiving] = useState<SupplierChannelRecord | null>(null);
  const remove = useStoreDelete(scope);
  const archiveStore = useStoreArchive(scope);

  // The live stores, whole — a supplier has a handful (the 200 the contract allows, as the Produk tab's store filter).
  const query = useSupplierChannels({ teamId: scope, supplierId: supplier.id });
  const live = query.data ?? [];

  async function archive() {
    if (!archiving) return;
    await archiveStore(archiving);
  }

  return (
    <DialogSheet
      sheet={isMobile}
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={t("suppliers.admin.manageStores")}
      contentTestId="admin-stores-dialog"
      body={
        <Stack gap="card">
          <Text color="fg.muted" fontSize="sm" data-testid="admin-stores-of">
            {t("suppliers.admin.manageStoresOf", { name: supplier.name, team: supplier.teamName })}
          </Text>

          {query.isPending ? (
            <ListSkeleton testId="admin-stores-loading" />
          ) : live.length === 0 ? (
            <Text color="fg.muted" data-testid="admin-stores-none">
              {t("suppliers.admin.storesNone")}
            </Text>
          ) : (
            <Stack gap="0" borderWidth="1px" rounded="l2" divideY="1px" data-testid="admin-stores-list">
              {live.map((store) => (
                <Flex
                  key={store.id.toString()}
                  align={isMobile ? "stretch" : "center"}
                  direction={isMobile ? "column" : "row"}
                  gap="2"
                  px="3"
                  py="2.5"
                  data-testid={`admin-store-${store.id}`}
                >
                  <Flex align="center" gap="2.5" flex="1" minW="0">
                    <BrandLogo marketplace={store.channelType} />
                    <Stack gap="0" minW="0">
                      <Text fontWeight="bold" truncate>
                        {store.name}
                      </Text>
                      <Text fontSize="xs" color="fg.muted" truncate>
                        {store.uri ? `${marketplaceLabel(store.channelType)} · ${store.uri}` : marketplaceLabel(store.channelType)}
                      </Text>
                    </Stack>
                  </Flex>
                  <StoreRowActions
                    channel={store}
                    onEdit={() => setEditing(store)}
                    onArchive={() => setArchiving(store)}
                    onDelete={() => remove(store)}
                    deleteMessage={t("suppliers.admin.deleteStoreConfirm", { name: store.name, supplier: supplier.name })}
                  />
                </Flex>
              ))}
            </Stack>
          )}

          <ArchivedStoresFold teamId={scope} supplierId={supplier.id} canManage testId="admin-stores-archived" />
        </Stack>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("suppliers.admin.close")}
          </Button>
          <SupplierChannelFormDialog teamId={scope} supplierId={supplier.id} testId="admin-stores-add" />
        </>
      }
    >
      {editing && (
        <SupplierChannelFormDialog
          key={editing.id.toString()}
          teamId={scope}
          supplierId={supplier.id}
          channel={editing}
          open
          onOpenChange={(o) => {
            if (!o) setEditing(null);
          }}
        />
      )}
      <ArchiveStoreConfirm store={archiving} supplierName={supplier.name} onConfirm={archive} onClose={() => setArchiving(null)} />
    </DialogSheet>
  );
}
