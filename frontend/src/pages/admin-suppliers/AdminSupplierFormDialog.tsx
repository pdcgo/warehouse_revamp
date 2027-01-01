import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, Field, Input, Stack, Text, Textarea } from "@chakra-ui/react";

import { rpcError } from "../../api/clients";
import { DialogSheet } from "../../components/chrome/DialogSheet";
import { TeamItem } from "../../components/entity/TeamItem";
import { toaster } from "../../components/feedback/Toaster";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { supplierActingTeam } from "../../features/suppliers/actingTeam";
import type { OwnedSupplier } from "../../features/suppliers/discover";
import { useSaveSupplier } from "../../features/suppliers/queries";
import { useTeam } from "../../features/team/TeamContext";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../layouts/shell";

// TAMBAH PEMASOK / UBAH PEMASOK FOR THE ADMIN TEAM (#568's accepted pictures 05, 09, 09b and 17;
// the-admin-team-manages-every-teams-suppliers, its *add* and *what it does* rows) — My Supplier's form
// (SupplierFormDialog: a name, a contact, an address, a description — no code, no city) with the TEAM in front of it:
//
//   Tambah Pemasok                     ×        Ubah Pemasok                       ×
//   Tim penjual *  [Pilih tim penjual ⌄]        Milik  [▣ Toko Melati]
//   Pemasok disimpan oleh tim ini — …           Pemasok tetap milik tim yang menyimpannya.
//   Nama *   Kontak   Alamat   Deskripsi        Nama *   Kontak   Alamat   Deskripsi
//                         [Batal] [Tambah]                             [Batal] [Simpan]
//
// Add asks which SELLING team keeps it FIRST (only-a-selling-team-has-suppliers) — Tambah waits for a team and a name,
// and the supplier is SAVED WITH THAT TEAM as its scope (SupplierCreate's team_id): the admin team keeps none. Picking
// another team starts the form again (⚠ my spec, the brief's: what was typed was typed for the other team). Edit names the
// team and never moves the supplier to another one; SupplierUpdate goes with the supplier's own team
// (supplierActingTeam). A centred dialog on a desktop, a drawer from the bottom on a phone (DialogSheet,
// a-phones-dialog-is-a-drawer).
export function AdminSupplierFormDialog({
  open,
  onOpenChange,
  supplier,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Given: the edit of this supplier (and the team that keeps it, named). Absent: a new supplier. */
  supplier?: OwnedSupplier;
}) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const isMobile = useIsMobile();
  const save = useSaveSupplier();
  const editing = supplier !== undefined;

  const [teamId, setTeamId] = useState<bigint>(supplier?.teamId ?? 0n);
  const [name, setName] = useState(supplier?.name ?? "");
  const [contact, setContact] = useState(supplier?.contact ?? "");
  const [address, setAddress] = useState(supplier?.address ?? "");
  const [description, setDescription] = useState(supplier?.description ?? "");
  const [error, setError] = useState("");

  const canSave = teamId !== 0n && name.trim() !== "" && !save.isPending;

  // Another team is another supplier list — the form starts again for it.
  function pickTeam(next: bigint) {
    if (next === teamId) return;
    setTeamId(next);
    setName("");
    setContact("");
    setAddress("");
    setDescription("");
    setError("");
  }

  async function submit() {
    if (!canSave) return;
    // The write's scope: the team picked for a new one; the team that keeps it for an edit — never the admin team.
    const scope = supplier ? supplierActingTeam(current, supplier) : teamId;
    if (scope === undefined) return;

    setError("");
    try {
      await save.mutateAsync({ teamId: scope, supplierId: supplier?.id, name: name.trim(), contact, address, description });
      toaster.create({
        type: "success",
        title: editing ? t("suppliers.form.saved") : t("suppliers.form.created", { name: name.trim() }),
      });
      onOpenChange(false);
    } catch (err) {
      setError(rpcError(err));
    }
  }

  const team = supplier ? (
    // The team that keeps it, named — the edit never moves it.
    <Field.Root>
      <Field.Label>{t("suppliers.admin.keptBy")}</Field.Label>
      <Box data-testid="admin-supplier-form-team-kept">
        <TeamItem team={{ teamId: supplier.teamId, teamName: supplier.teamName, teamType: TeamType.SELLING }} />
      </Box>
      <Field.HelperText>{t("suppliers.admin.keptByHelp")}</Field.HelperText>
    </Field.Root>
  ) : (
    // WHICH SELLING TEAM KEEPS IT — the first field. Inline, not portalled: a portalled list sits outside the modal's
    // boundary and cannot be clicked (MakePaymentDialog's record-team).
    <Field.Root required>
      <Field.Label>
        {t("suppliers.admin.teamLabel")}
        <Field.RequiredIndicator />
      </Field.Label>
      <TeamSelect
        testId="admin-supplier-form-team"
        teamType={TeamType.SELLING}
        showType={false}
        value={teamId}
        onChange={pickTeam}
        portalled={false}
        placeholder={t("suppliers.admin.teamPlaceholder")}
      />
      <Field.HelperText>{t("suppliers.admin.teamHelp")}</Field.HelperText>
    </Field.Root>
  );

  return (
    <DialogSheet
      sheet={isMobile}
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? t("suppliers.form.editTitle") : t("suppliers.form.createTitle")}
      contentTestId="admin-supplier-form"
      body={
        <Stack gap="card">
          {team}

          <Field.Root required>
            <Field.Label>
              {t("suppliers.form.name")}
              <Field.RequiredIndicator />
            </Field.Label>
            <Input
              value={name}
              placeholder={t("suppliers.form.namePlaceholder")}
              data-testid="admin-supplier-form-name"
              onChange={(e) => setName(e.target.value)}
            />
          </Field.Root>

          <Field.Root>
            <Field.Label>{t("suppliers.form.contact")}</Field.Label>
            <Input
              value={contact}
              placeholder={t("suppliers.form.contactPlaceholder")}
              data-testid="admin-supplier-form-contact"
              onChange={(e) => setContact(e.target.value)}
            />
            <Field.HelperText>{t("suppliers.form.contactHelp")}</Field.HelperText>
          </Field.Root>

          <Field.Root>
            <Field.Label>{t("suppliers.form.address")}</Field.Label>
            <Textarea
              value={address}
              rows={2}
              placeholder={t("suppliers.form.addressPlaceholder")}
              data-testid="admin-supplier-form-address"
              onChange={(e) => setAddress(e.target.value)}
            />
          </Field.Root>

          <Field.Root>
            <Field.Label>{t("suppliers.form.description")}</Field.Label>
            <Textarea
              value={description}
              rows={2}
              placeholder={t("suppliers.form.descriptionPlaceholder")}
              data-testid="admin-supplier-form-description"
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field.Root>

          {error && (
            <Text color="error.fg" fontSize="sm" data-testid="admin-supplier-form-error">
              {error}
            </Text>
          )}
        </Stack>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("suppliers.form.cancel")}
          </Button>
          <Button
            colorPalette="brand"
            disabled={!canSave}
            loading={save.isPending}
            data-testid="admin-supplier-form-submit"
            onClick={() => void submit()}
          >
            {editing ? t("suppliers.form.save") : t("suppliers.form.create")}
          </Button>
        </>
      }
    />
  );
}
