import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Badge, Button, Flex, HStack, Heading, Icon, Stack, Text } from "@chakra-ui/react";
import { Archive, ArrowLeft, Pencil, RotateCcw, Trash2 } from "lucide-react";

import { rpcError } from "../../api/clients";
import { CompactActions, type CompactAction } from "../../components/chrome/CompactActions";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { useIsMobile } from "../../layouts/shell";
import type { SupplierRecord } from "./adapt";
import { useDeleteSupplier } from "./queries";
import { useSupplierArchive } from "./useSupplierArchive";

// THE SUPPLIER PAGE'S HEADER — the selling team's supplier page, and (#570 phase 2) the admin team's, which adds its
// *Pemasok milik <team>* line as a child. Built live on #568's accepted pictures 27 and 30
// (the-admin-team-suppliers-prototype-is-accepted; a-supplier-and-its-store-can-be-archived):
//
//   live                                                                archived
//   ← Kembali ke Pemasok                                               ← Kembali ke Arsip
//   PT Sumber Makmur          [✎ Ubah] [🗃 Arsipkan] [🗑 Hapus]          CV Kancing Mas [🗃 Diarsipkan]   [↺ Keluarkan dari Arsip] [🗑 Hapus]
//   (children: the team line, SupplierMeta)                             Pemasok ini diarsipkan — tidak muncul di pilihan mana pun. …
//                                                                       (children)
//
// Three labelled buttons on a desktop (a-desktop-header-shows-three-actions — three, so no ⋯); on a phone CompactActions:
// a live supplier's three in the ⋯, an archived one's two as icons (a-phone-header-action-is-an-icon). Arsipkan
// confirms (useSupplierArchive); Keluarkan dari Arsip does not — a toast. Hapus confirms and leaves the page (soft —
// a-deleted-supplier-is-kept-for-its-figures). The badge and the line are for every reader; the actions only for
// `canManage`. Every write is sent with `teamId`, the team that KEEPS the supplier.

/** The page's way back — to the list, or to the archive for an archived supplier (the-archive-is-a-page-of-its-own). */
export function SupplierBackButton({
  archived,
  listPath,
  archivePath,
  testId,
}: {
  archived: boolean;
  listPath: string;
  archivePath: string;
  testId: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <Button size="xs" variant="ghost" alignSelf="flex-start" data-testid={testId} onClick={() => navigate(archived ? archivePath : listPath)}>
      <Icon as={ArrowLeft} boxSize="4" />
      {archived ? t("suppliers.archive.back") : t("supplierChannel.detail.back")}
    </Button>
  );
}

export function SupplierPageHeader({
  teamId,
  supplier,
  canManage,
  onEdit,
  onDeleted,
  teamName,
  deleteMessage,
  testIdPrefix = "supplier-detail",
  children,
}: {
  /** Every write's scope — the team that KEEPS the supplier (the admin team's page passes the supplier's, never its own). */
  teamId: bigint;
  supplier: SupplierRecord;
  /** Offered the writes — the team keeps it (or the admin team manages it) and the role writes suppliers. */
  canManage: boolean;
  /** Ubah — the page opens its own form (the selling team's SupplierFormDialog; the admin team's keeps the team). */
  onEdit: () => void;
  /** After Hapus — where the page goes; `wasArchived` says which list it came from. */
  onDeleted: (wasArchived: boolean) => void;
  /** The team named in the Arsipkan confirm (*"… milik Toko Melati?"*) — the admin team's page; unset on a team's own. */
  teamName?: string;
  /** Hapus's confirm in the page's own words (the admin team's names the team); unset = today's. */
  deleteMessage?: string;
  /** The test ids' prefix — `supplier-detail` keeps the selling page's ids. */
  testIdPrefix?: string;
  /** Under the name (and the archived line): the admin team's *Pemasok milik <team>*, then SupplierMeta. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const deleteSupplier = useDeleteSupplier();
  const archive = useSupplierArchive();
  const [deleting, setDeleting] = useState(false);
  const archived = supplier.archived ?? false;
  const p = testIdPrefix;

  // `mutateAsync` — ConfirmDialog awaits it to hold its button busy; a failure is caught and said.
  async function remove() {
    try {
      await deleteSupplier.mutateAsync({ teamId, supplierId: supplier.id });
      toaster.create({ type: "success", title: t("suppliers.deleted", { name: supplier.name }) });
      onDeleted(archived);
    } catch (err) {
      toaster.create({ type: "error", title: t("suppliers.deleteFailed"), description: rpcError(err) });
    }
  }

  const named = { id: supplier.id, name: supplier.name, teamName };
  const del: CompactAction = {
    id: "delete",
    label: t("suppliers.delete"),
    icon: Trash2,
    danger: true,
    testId: `${p}-delete`,
    onClick: () => setDeleting(true),
  };
  const actions: CompactAction[] = archived
    ? [
        {
          id: "unarchive",
          label: t("suppliers.archive.unarchiveAction"),
          icon: RotateCcw,
          testId: `${p}-unarchive`,
          loading: archive.unarchivingId === supplier.id,
          onClick: () => void archive.unarchive(named, teamId),
        },
        del,
      ]
    : [
        { id: "edit", label: t("suppliers.editAction"), icon: Pencil, testId: `${p}-edit`, onClick: onEdit },
        { id: "archive", label: t("suppliers.archive.action"), icon: Archive, testId: `${p}-archive`, onClick: () => archive.askArchive(named, teamId) },
        del,
      ];

  const buttons = isMobile ? (
    <CompactActions menuLabel={t("suppliers.actions")} menuTestId={`${p}-menu`} actions={actions} />
  ) : (
    <HStack gap="1.5" flexShrink={0}>
      {actions.map((a) => (
        <Button
          key={a.id}
          size="xs"
          variant="outline"
          colorPalette={a.danger ? "error" : undefined}
          loading={a.loading}
          data-testid={a.testId}
          onClick={a.onClick}
        >
          <Icon as={a.icon} boxSize="4" />
          {a.label}
        </Button>
      ))}
    </HStack>
  );

  return (
    <Stack gap="1.5">
      {/* THE NAME AND ITS ACTIONS — one row; on a phone it stays one row, the actions in ⋯ (`the-phone-header-is-one-row`). */}
      <Flex align="center" gap="card" wrap={isMobile ? "nowrap" : "wrap"}>
        <HStack gap="2" flex="1 1 16rem" minW="0">
          <Heading size="md" minW="0" truncate={isMobile} data-testid={`${p}-name`}>
            {supplier.name}
          </Heading>
          {archived && (
            <Badge colorPalette="gray" variant="outline" flexShrink={0} data-testid={`${p}-archived`}>
              <Icon as={Archive} boxSize="3" />
              {t("suppliers.archive.badge")}
            </Badge>
          )}
        </HStack>
        {canManage && buttons}
      </Flex>
      {archived && (
        <Text fontSize="sm" color="fg.muted" data-testid={`${p}-archived-note`}>
          {t("suppliers.archive.supplierNote")}
        </Text>
      )}
      {children}

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t("suppliers.deleteSupplier")}
        message={deleteMessage ?? t("suppliers.deleteConfirm", { name: supplier.name })}
        confirmLabel={t("suppliers.delete")}
        onConfirm={remove}
      />
      {archive.dialog}
    </Stack>
  );
}
