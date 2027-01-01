import { useState } from "react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../api/clients";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { useArchiveSupplier, useUnarchiveSupplier } from "./queries";

// ARSIPKAN AND KELUARKAN DARI ARSIP, FOR A SUPPLIER (a-supplier-and-its-store-can-be-archived; the accepted pictures 24,
// 26, 30 and 31 — the-admin-team-suppliers-prototype-is-accepted). ONE place for both the row menu of a list (My
// Supplier, its Arsip Pemasok — and the admin team's Pemasok page, #570 phase 2) and the supplier page's header:
//
//   Arsipkan            confirms — *Arsipkan "PT Sumber Makmur"? Pemasok keluar dari daftar, Discover, dan setiap
//                       pilihan …* (the admin team's names the team that keeps it: *… milik Toko Melati?*); a toast after
//   Keluarkan dari Arsip does NOT confirm — a toast, as Produk's Pulihkan
//
// Each write is sent with `teamId` = the team that KEEPS the supplier: the selling team's pages pass their own, the admin
// team's page the supplier's (never its own — the server lets the admin team's roles through on a selling team's scope).

/** What an archive act needs of a supplier — its id and name, and (the admin team's page) the team named in the confirm. */
export interface ArchivableSupplier {
  id: bigint;
  name: string;
  /** Named in the confirm — *"… milik Toko Melati?"*. Unset on a team's own page, which names no team. */
  teamName?: string;
}

export function useSupplierArchive() {
  const { t } = useTranslation();
  const archive = useArchiveSupplier();
  const unarchiveWrite = useUnarchiveSupplier();
  const [asking, setAsking] = useState<{ supplier: ArchivableSupplier; teamId: bigint } | null>(null);

  async function confirmArchive() {
    if (!asking) return;
    const { supplier, teamId } = asking;

    // `mutateAsync` — ConfirmDialog awaits it to hold its button busy; a failure is caught and said, the dialog closes.
    try {
      await archive.mutateAsync({ teamId, supplierId: supplier.id });
      toaster.create({ type: "success", title: t("suppliers.archive.archived", { name: supplier.name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("suppliers.archive.archiveFailed"), description: rpcError(err) });
    }
  }

  async function unarchive(supplier: ArchivableSupplier, teamId: bigint) {
    try {
      await unarchiveWrite.mutateAsync({ teamId, supplierId: supplier.id });
      toaster.create({ type: "success", title: t("suppliers.archive.unarchived", { name: supplier.name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("suppliers.archive.unarchiveFailed"), description: rpcError(err) });
    }
  }

  const dialog = asking ? (
    <ConfirmDialog
      open
      onOpenChange={(o) => {
        if (!o) setAsking(null);
      }}
      title={t("suppliers.archive.supplierTitle")}
      message={
        asking.supplier.teamName
          ? t("suppliers.archive.confirmTeam", { name: asking.supplier.name, team: asking.supplier.teamName })
          : t("suppliers.archive.confirm", { name: asking.supplier.name })
      }
      confirmLabel={t("suppliers.archive.action")}
      sheetOnPhone
      onConfirm={confirmArchive}
    />
  ) : null;

  return {
    /** Opens the Arsipkan confirm; the write goes on its Arsipkan. */
    askArchive: (supplier: ArchivableSupplier, teamId: bigint) => setAsking({ supplier, teamId }),
    /** Keluarkan dari Arsip — straight away, then a toast. */
    unarchive,
    /** The supplier whose Keluarkan dari Arsip is in flight, if any — its button spins meanwhile. */
    unarchivingId: unarchiveWrite.isPending ? unarchiveWrite.variables?.supplierId : undefined,
    /** The confirm — mount it once beside the list or the header. */
    dialog,
  };
}
