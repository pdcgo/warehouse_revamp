import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CloseButton, Dialog, Drawer, Portal, Stack, Text } from "@chakra-ui/react";

import { useRestockRequest } from "./queries";
import { RestockNoteTimeline } from "./RestockNoteTimeline";
import { useIsMobile } from "../../layouts/shell";

// THE NOTES, FROM THE LIST (owner: *"di listnya aku ingin ada modal menampilkan catatannya atau dialog bukan modal di aksi,
// bisa edit juga"*, the-list-opens-the-notes-in-a-dialog) — the row's ⋯ › Catatan opens the restock's notes as ONE
// timeline read like the restock pages' Catatan (addBelow): the notes oldest first, the box to add one UNDER them, and no
// Tutup — the × closes it (the-list-notes-dialog-adds-under-its-notes):
//
//   ┌ Catatan Restok ─────────────────────────── × ┐
//   │ INV/2026/10/1001                              │
//   │ ● 29 Nov 13:05  Ani Rahayu                    │   ← RestockNoteTimeline — the same as the restock pages'
//   │   [ Untuk promo 10.10 · Penjual ]             │
//   │ ● 30 Nov 09:12  Budi Santoso                  │
//   │   [ Kardus penyok di sudut · Gudang ]         │
//   │ ┌───────────────────────────────────────────┐ │
//   │ │ Contoh: Kardus penyok di sudut, isi aman  │ │
//   │ └───────────────────────────────────────────┘ │
//   │                             [+ Tambah Catatan] │
//   └───────────────────────────────────────────────┘
//
// The reference comes from the STORED restock by id (not the list's row), as before; the notes are their own read, asked
// side by side with it once the popup is open. It adds where it is on a phone too — the popup is already its own surface.
export function RestockNotesDialog({
  open,
  onOpenChange,
  teamId,
  requestId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamId: bigint;
  requestId: bigint;
}) {
  const { t } = useTranslation();
  const query = useRestockRequest({ teamId: open ? teamId : undefined, requestId });
  const request = query.data ?? null;
  const [typed, setTyped] = useState(false);
  const isMobile = useIsMobile();

  // Which restock — by the reference people quote, as its page is titled (the-title-is-the-reference-alone).
  const heading = request && (
    <Text fontSize="sm" color="fg.muted" truncate data-testid="restock-notes-reference">
      {request.invoiceRefId || request.receipt || t("restock.detail.requestTitle", { id: request.id.toString() })}
    </Text>
  );
  const timeline = open && (
    <RestockNoteTimeline teamId={teamId} requestId={requestId} inPlace addBelow onDraftChange={setTyped} />
  );

  // ON A PHONE, A DRAWER FROM THE BOTTOM (owner, 2026-12-21, a-phones-restock-acts-are-drawers) — the same timeline and box,
  // as tall as the notes need up to most of the screen; typed text keeps it open as the dialog does.
  if (isMobile) {
    return (
      <Drawer.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} closeOnInteractOutside={!typed} placement="bottom">
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid="restock-notes-dialog">
              <Drawer.Header>
                <Stack gap="0.5" minW="0">
                  <Drawer.Title>{t("restock.notes.title")}</Drawer.Title>
                  {heading}
                </Stack>
              </Drawer.Header>
              <Drawer.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Drawer.CloseTrigger>
              <Drawer.Body pt="0">{timeline}</Drawer.Body>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    );
  }

  return (
    // While a note is being typed, a click outside does not throw it away — the × does.
    <Dialog.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} closeOnInteractOutside={!typed} size="md">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="restock-notes-dialog">
            <Dialog.Header>
              <Stack gap="0.5" minW="0">
                <Dialog.Title>{t("restock.notes.title")}</Dialog.Title>
                {heading}
              </Stack>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>

            <Dialog.Body>{timeline}</Dialog.Body>

          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
