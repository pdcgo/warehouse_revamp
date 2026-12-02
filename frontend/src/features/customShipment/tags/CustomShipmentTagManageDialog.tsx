import { useState } from "react";
import { Button, CloseButton, Dialog, Flex, HStack, Icon, IconButton, Input, Portal, Span, Stack, Text } from "@chakra-ui/react";
import { Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { useIsMobile } from "../../../layouts/shell";
import { RestockTagChip } from "../../restock/RestockTagChips";
import type { CustomShipmentTag } from "./customShipmentTags";
import { tagNamed } from "./customShipmentTags";
import type { CustomShipmentTagsApi } from "./tagQueries";
import { useCustomShipmentTagUsage } from "./tagQueries";

// THE PARCELS' TAG LIST, AS AN ADMIN MANAGES IT — *Kelola tag* on a parcel's Tags box (backlog #193, on #192's
// CustomShipmentTagManageList, CustomShipmentTagRename, CustomShipmentTagDelete). A COPY of the order tags'
// OrderTagManageDialog (the-order-tags-prototype-is-accepted) over the custom shipments' OWN list
// (custom-shipments-have-their-own-tag-list), with the parcels' test ids and words. Renaming and deleting a tag in the
// shared list is for ADMINS only — Root / the Administrator — so this dialog opens only for them. Its title *Kelola tag
// kirim paket* is the decision's example; the owner settles the wording at review.
//
//   ┌ Kelola tag kirim paket ──────────────────────── × ┐
//   │ Tag kirim paket semua tim. Ganti nama atau hapus … │
//   │ [🔒 Cek Gudang]               1 paket    ✎  🗑      │
//   │ [Sampel VIP]                  2 paket    ✎  🗑      │
//   │ [Sampel Prioritas ___] [Simpan] [Batal]            │   ← a rename, in place
//   └────────────────────────────────────────────────────┘
//
// A rename keeps one name to one tag within the parcels' list: a name another parcel tag already carries, in any case,
// is refused in place — at once from the list on screen, or by the server's AlreadyExists. A delete confirms first and
// says how many parcels it comes off — every team's. No app-owned parcel tags exist for now, so every row has both.

export function CustomShipmentTagManageDialog({
  api,
  open,
  onOpenChange,
}: {
  api: CustomShipmentTagsApi;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [editing, setEditing] = useState<bigint | null>(null);
  const [deleting, setDeleting] = useState<CustomShipmentTag | null>(null);
  // How many parcels carry each tag, every team's — read while the dialog is open (CustomShipmentTagManageList).
  const usageOf = useCustomShipmentTagUsage(open);
  const usage = (tagId: bigint) => usageOf.data?.get(tagId.toString()) ?? 0;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(e) => {
        onOpenChange(e.open);
        if (!e.open) setEditing(null);
      }}
      size={isMobile ? "full" : "md"}
      closeOnInteractOutside={editing === null}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="custom-shipment-tag-manage-dialog">
            <Dialog.Header>
              <Dialog.Title>{t("customShipment.tags.manage.title")}</Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>

            <Dialog.Body>
              <Stack gap="card">
                <Text fontSize="sm" color="fg.muted">
                  {t("customShipment.tags.manage.hint")}
                </Text>
                <Stack gap="0" divideY="1px" data-testid="custom-shipment-tag-manage-list">
                  {api.catalogue.map((tag) =>
                    editing === tag.id ? (
                      <RenameRow key={tag.id.toString()} tag={tag} api={api} onDone={() => setEditing(null)} />
                    ) : (
                      <Flex key={tag.id.toString()} align="center" gap="2" py="2" data-testid={`custom-shipment-tag-manage-row-${tag.id}`}>
                        <Flex flex="1" minW="0">
                          <RestockTagChip tag={tag} maxW="full" />
                        </Flex>
                        <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={`custom-shipment-tag-manage-usage-${tag.id}`}>
                          {t("customShipment.tags.manage.usage", { count: usage(tag.id) })}
                        </Span>
                        <IconButton
                          size="xs"
                          variant="ghost"
                          aria-label={t("customShipment.tags.manage.rename", { name: tag.name })}
                          title={t("customShipment.tags.manage.rename", { name: tag.name })}
                          onClick={() => setEditing(tag.id)}
                          data-testid={`custom-shipment-tag-manage-rename-${tag.id}`}
                        >
                          <Icon as={Pencil} boxSize="4" />
                        </IconButton>
                        <IconButton
                          size="xs"
                          variant="ghost"
                          colorPalette="error"
                          aria-label={t("customShipment.tags.manage.delete", { name: tag.name })}
                          title={t("customShipment.tags.manage.delete", { name: tag.name })}
                          onClick={() => setDeleting(tag)}
                          data-testid={`custom-shipment-tag-manage-delete-${tag.id}`}
                        >
                          <Icon as={Trash2} boxSize="4" />
                        </IconButton>
                      </Flex>
                    ),
                  )}
                </Stack>
              </Stack>
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>

      {/* THE DELETE ASKS FIRST, and says what it does — the tag comes off every parcel that carries it, every team's. */}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => !next && setDeleting(null)}
        title={t("customShipment.tags.manage.deleteTitle", { name: deleting?.name ?? "" })}
        message={
          deleting && usage(deleting.id) > 0
            ? t("customShipment.tags.manage.deleteMessage", { count: usage(deleting.id) })
            : t("customShipment.tags.manage.deleteMessageNone")
        }
        confirmLabel={t("customShipment.tags.manage.deleteConfirm")}
        onConfirm={async () => {
          if (deleting) await api.drop(deleting.id);
          setDeleting(null);
        }}
      />
    </Dialog.Root>
  );
}

/** One tag's name, edited in place — Simpan keeps it, Batal (or Escape) puts the row back. */
function RenameRow({ tag, api, onDone }: { tag: CustomShipmentTag; api: CustomShipmentTagsApi; onDone: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(tag.name);
  const [taken, setTaken] = useState(false);

  // A name another parcel tag already carries (any case) is said here at once — and by the server's AlreadyExists, if
  // the list on screen had not caught up yet.
  const save = async () => {
    const clash = tagNamed(api.catalogue, name);
    if (clash && clash.id !== tag.id) {
      setTaken(true);
      return;
    }

    const outcome = await api.rename(tag.id, name);
    if (outcome === "renamed") onDone();
    if (outcome === "taken") setTaken(true);
  };

  return (
    <Stack gap="1" py="2" data-testid={`custom-shipment-tag-manage-row-${tag.id}`}>
      <HStack gap="2">
        <Input
          value={name}
          autoFocus
          aria-label={t("customShipment.tags.manage.rename", { name: tag.name })}
          onChange={(e) => {
            setName(e.target.value);
            setTaken(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
            if (e.key === "Escape") {
              e.stopPropagation();
              onDone();
            }
          }}
          data-testid="custom-shipment-tag-manage-name-input"
        />
        <Button colorPalette="brand" disabled={name.trim() === ""} onClick={() => void save()} data-testid="custom-shipment-tag-manage-save">
          {t("customShipment.tags.manage.save")}
        </Button>
        <Button variant="outline" onClick={onDone} data-testid="custom-shipment-tag-manage-cancel">
          {t("common.cancel")}
        </Button>
      </HStack>
      {taken && (
        <Text fontSize="xs" color="error.fg" data-testid="custom-shipment-tag-manage-taken">
          {t("customShipment.tags.manage.taken")}
        </Text>
      )}
    </Stack>
  );
}
