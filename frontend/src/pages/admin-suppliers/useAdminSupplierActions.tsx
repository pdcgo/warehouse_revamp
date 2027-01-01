import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Archive, Pencil, RotateCcw, Store, Trash2 } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { supplierActingTeam } from "../../features/suppliers/actingTeam";
import type { OwnedSupplier } from "../../features/suppliers/discover";
import { useDeleteSupplier } from "../../features/suppliers/queries";
import { useSupplierArchive } from "../../features/suppliers/useSupplierArchive";
import { useTeam } from "../../features/team/TeamContext";
import { AdminStoresDialog } from "./AdminStoresDialog";
import { AdminSupplierFormDialog } from "./AdminSupplierFormDialog";

// A ROW'S MENU AND THE DIALOGS IT OPENS (#568's accepted pictures 04, 08, 23, 24 and 26): Ubah · Kelola Toko · ── ·
// Arsipkan · Hapus (both risky: red, last, after a rule), each with its icon (CLAUDE.md *More UI rules*). Each opens a
// centred dialog — a drawer on a phone — mounted ONCE beside the rows, never inside one, so a click in it never reaches
// the row's own click. *Tambah Pemasok* opens the same form, asking the selling team first.
//
//   live:      ✎ Ubah · 🏪 Kelola Toko · ── · 🗃 Arsipkan · 🗑 Hapus
//   archived:  ↺ Keluarkan dari Arsip · ── · 🗑 Hapus
//
// Arsipkan confirms naming the team that keeps it (picture 24); Keluarkan dari Arsip does not — a toast
// (useSupplierArchive, the shared part). Hapus confirms naming the team (picture 08) and stays SOFT
// (a-deleted-supplier-is-kept-for-its-figures). EVERY write is sent with the SUPPLIER'S OWN team (supplierActingTeam) —
// never the admin team's, which keeps no supplier and passes the writes on a selling team's scope only.
export function useAdminSupplierActions(): {
  menuItems: (s: OwnedSupplier) => RowMenuItem[];
  /** Tambah Pemasok — asking the selling team first. */
  openCreate: () => void;
  dialogs: ReactNode;
} {
  const { t } = useTranslation();
  const { current } = useTeam();
  const archive = useSupplierArchive();
  const deleteSupplier = useDeleteSupplier();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<OwnedSupplier | null>(null);
  const [stores, setStores] = useState<OwnedSupplier | null>(null);
  const [deleting, setDeleting] = useState<OwnedSupplier | null>(null);

  const scopeOf = (s: OwnedSupplier) => supplierActingTeam(current, s) ?? s.teamId;
  const named = (s: OwnedSupplier) => ({ id: s.id, name: s.name, teamName: s.teamName });

  // `mutateAsync` — ConfirmDialog awaits it to hold its button busy; a failure is caught and said, the dialog closes.
  async function remove() {
    if (!deleting) return;
    const s = deleting;
    try {
      await deleteSupplier.mutateAsync({ teamId: scopeOf(s), supplierId: s.id });
      toaster.create({ type: "success", title: t("suppliers.deleted", { name: s.name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("suppliers.deleteFailed"), description: rpcError(err) });
    }
  }

  const removeItem = (s: OwnedSupplier): RowMenuItem => ({
    id: "delete",
    label: t("suppliers.delete"),
    icon: Trash2,
    danger: true,
    testId: `admin-supplier-delete-${s.id}`,
    onSelect: () => setDeleting(s),
  });

  const menuItems = (s: OwnedSupplier): RowMenuItem[] =>
    s.archived
      ? [
          {
            id: "unarchive",
            label: t("suppliers.archive.unarchiveAction"),
            icon: RotateCcw,
            testId: `admin-supplier-unarchive-${s.id}`,
            onSelect: () => void archive.unarchive(named(s), scopeOf(s)),
          },
          removeItem(s),
        ]
      : [
          { id: "edit", label: t("suppliers.editAction"), icon: Pencil, testId: `admin-supplier-edit-${s.id}`, onSelect: () => setEditing(s) },
          {
            id: "stores",
            label: t("suppliers.admin.manageStores"),
            icon: Store,
            testId: `admin-supplier-stores-${s.id}`,
            onSelect: () => setStores(s),
          },
          {
            id: "archive",
            label: t("suppliers.archive.action"),
            icon: Archive,
            testId: `admin-supplier-archive-${s.id}`,
            danger: true,
            onSelect: () => archive.askArchive(named(s), scopeOf(s)),
          },
          removeItem(s),
        ];

  const dialogs = (
    <>
      {creating && (
        <AdminSupplierFormDialog
          open
          onOpenChange={(o) => {
            if (!o) setCreating(false);
          }}
        />
      )}
      {editing && (
        <AdminSupplierFormDialog
          key={editing.id.toString()}
          open
          supplier={editing}
          onOpenChange={(o) => {
            if (!o) setEditing(null);
          }}
        />
      )}
      {stores && (
        <AdminStoresDialog
          key={stores.id.toString()}
          open
          supplier={stores}
          onOpenChange={(o) => {
            if (!o) setStores(null);
          }}
        />
      )}
      {/* HAPUS confirms — SOFT (a-deleted-supplier-is-kept-for-its-figures), and it names the team that keeps it. */}
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={(o) => {
            if (!o) setDeleting(null);
          }}
          title={t("suppliers.deleteSupplier")}
          message={t("suppliers.admin.deleteConfirm", { name: deleting.name, team: deleting.teamName })}
          confirmLabel={t("suppliers.delete")}
          sheetOnPhone
          onConfirm={remove}
        />
      )}
      {/* ARSIPKAN confirms naming the team (picture 24) — the shared confirm. */}
      {archive.dialog}
    </>
  );

  return { menuItems, openCreate: () => setCreating(true), dialogs };
}
