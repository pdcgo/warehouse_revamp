import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button, CloseButton, Dialog, Flex, Heading, HStack, Icon, Portal, Spacer, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, ReceiptText, StickyNote, Trash2, Truck } from "lucide-react";

import { toRupiah } from "../../../features/restock/counting";
import { CourierChargeFields } from "../../../features/restock/CourierCharge";
import type { DoorPhoto } from "../../../features/restock/doorPhoto";
import { photoUploading } from "../../../features/restock/doorPhoto";
import { formatRupiahNumber } from "../../../lib/money";
import { INFO_ACTION } from "./infoAction";

// THE COURIER'S COD CHARGE ON TERIMA — WHAT WAS PAID, AS TEXT, AND ONE BUTTON (owner, 2026-12-16: *"ongkir cod bukan ubah
// dan ada atau tidak ada, tapi info ongkirnya, lalu button ubah/tambah (jika belum ada), modal isinya cuma form saja"*,
// the-accept-cod-is-its-info-and-a-button):
//
//   🚚 Ongkir COD ⚠3                                               ✎ Ubah
//   ─────────────────────────────────────────────────────────────────────
//   ░ Rp 15.000                                                         ░   ← on a grey ground, no border
//   ░ 🗒 Biaya COD                                    only with a note ░
//   ░ 🧾 Akan ditagih ke Toko Melati                                    ░
//
//   — or, with none —
//   🚚 Ongkir COD                                                  + Tambah
//   ─────────────────────────────────────────────────────────────────────
//   Tidak ada ongkir COD yang dibayar gudang.             ← 12px, as the facts under it
//
// DRAWN AS THE OWNER'S MOCK (2026-12-16: *"ganti mirip seperti ini"*, *"diganti oleh tim -> akan ditagih ke tim"*, then
// *"iconnya normal saja, tanpa bg dan warna"*, *"catatannya kasih icon dan hidden kalau tidak ada"*, *"akan di tagih ke tim
// taruh di bawah catatan"*, *"Total pembayaran kepada kurir -> tidak perlu"*, then *"Bayar di Tempat (COD) -> Ongkir COD"*,
// *"yang di gambar 1 itu kasih card bg abu-abu"*, *"Akan ditagih ke ada iconnya"*, *"Dibayar di gudang … hapus saja"*,
// the-accept-cod-reads-as-the-owners-mock): the icon as the cards under it draw theirs, the title, the button at the far
// edge as a link in the primary tone, a rule under them; then, on a grey ground, the figure large, its note on a line of
// its own, who it is billed to. A ground and no border — not a card inside the card.
//
// The button opens a DIALOG holding the form alone — the amount (required), what it was for and the slip's photo
// (CourierChargeFields): no Ada / Tidak ada pills, no hint. It edits a copy; Simpan writes it to the page (a charge set at
// Tandai Tiba opens in it, so nothing is typed twice — terima-starts-from-the-charge-noted-at-tiba), Batal leaves the
// page's as it was. Ubah's dialog also carries Hapus Ongkir, which leaves no charge — ⚠ my reading: without the pills it is
// the only way to say "none" after one is set; nothing leaves the page before Terima, which confirms.
export function ChargeSection({
  asked,
  onAsked,
  amount,
  charge,
  note,
  onAmount,
  onNote,
  photo,
  onPhoto,
  photoUploadTo,
  team,
  mark,
}: {
  asked: boolean;
  onAsked: (asked: boolean) => void;
  /** What is typed, as digits. */
  amount: string;
  /** The charge it comes to — 0 when none. */
  charge: number;
  note: string;
  onAmount: (value: string) => void;
  onNote: (value: string) => void;
  /** The courier's slip (the-courier-slip-has-an-optional-photo) — kept with the charge, uploaded as it is picked. */
  photo: DoorPhoto | null;
  onPhoto: (photo: DoorPhoto | null) => void;
  /** The team the slip is kept under — the warehouse counting the box in. */
  photoUploadTo: bigint;
  /** The selling team that owes it back. */
  team: string;
  mark?: ReactNode;
}) {
  const { t } = useTranslation();
  const paid = asked && charge > 0;

  // THE DIALOG'S COPY — taken as it opens, written back on Simpan.
  const [open, setOpen] = useState(false);
  const [draftAmount, setDraftAmount] = useState("");
  const [draftNote, setDraftNote] = useState("");
  const [draftPhoto, setDraftPhoto] = useState<DoorPhoto | null>(null);
  const body = useRef<HTMLDivElement>(null);

  const start = () => {
    setDraftAmount(paid ? amount : "");
    setDraftNote(paid ? note : "");
    setDraftPhoto(paid ? photo : null);
    setOpen(true);
  };
  const save = () => {
    onAsked(true);
    onAmount(draftAmount);
    onNote(draftNote);
    onPhoto(draftPhoto);
    setOpen(false);
  };
  const remove = () => {
    onAsked(false);
    onAmount("");
    onNote("");
    onPhoto(null);
    setOpen(false);
  };
  // The amount is required; the note and the photo are not (the-couriers-charge-note-is-optional). A slip still uploading
  // holds Simpan: the dialog that hears the upload finish is gone once it closes, and the page would wait for it forever.
  const ready = toRupiah(draftAmount) > 0 && !photoUploading(draftPhoto);

  return (
    <Stack gap="card" data-testid="accept-courier">
      {/* No hint here (owner: *"teksnya kepanjangan"*): the text under the title already says who paid and who owes it. */}
      {/* The icon as the Restok and Paket cards draw theirs — the shared Section's: plain, muted, no square. */}
      <Flex align="center" gap="2" pb="card" borderBottomWidth="1px" borderColor="border" data-testid="accept-courier-head">
        <Icon as={Truck} boxSize="4" color="fg.muted" data-testid="accept-courier-icon" />
        <Heading size="sm">{t("restock.accept.courier.cardTitle")}</Heading>
        {mark}
        <Spacer />
        {/* An action carries its icon (an-action-button-carries-its-icon) — drawn as the mock's link, in the primary tone. */}
        {paid ? (
          <Button {...INFO_ACTION} data-testid="accept-courier-edit" onClick={start}>
            <Icon as={Pencil} boxSize="3.5" />
            {t("restock.accept.courier.edit")}
          </Button>
        ) : (
          <Button {...INFO_ACTION} data-testid="accept-courier-add" onClick={start}>
            <Icon as={Plus} boxSize="3.5" />
            {t("restock.accept.courier.add")}
          </Button>
        )}
      </Flex>

      {paid ? (
        <Stack gap="1" bg="bg.muted" rounded="control" p="3" data-testid="accept-courier-paid">
          <Text fontSize="xl" fontWeight="bold" lineHeight="1.2" whiteSpace="nowrap" data-testid="accept-courier-owed">
            {formatRupiahNumber(charge)}
          </Text>
          {/* Its note, on a line of its own with its icon — no line at all when it has none. */}
          {note.trim() !== "" && (
            <HStack gap="1.5" align="start" pt="1" color="fg.muted" data-testid="accept-courier-paid-note">
              <Icon as={StickyNote} boxSize="3.5" mt="0.5" flexShrink={0} />
              <Text fontSize="xs" minW="0" wordBreak="break-word">
                {note.trim()}
              </Text>
            </HStack>
          )}
          <HStack gap="1.5" align="start" color="fg.muted" data-testid="accept-courier-billed">
            <Icon as={ReceiptText} boxSize="3.5" mt="0.5" flexShrink={0} />
            <Text fontSize="xs" minW="0">
              {t("restock.accept.courier.owedBy", { team })}
            </Text>
          </HStack>
        </Stack>
      ) : (
        // At the size of the facts under it — the Restok and Paket cards' 12px labels.
        <Text fontSize="xs" color="fg.muted" data-testid="accept-courier-none">
          {t("restock.accept.courier.none")}
        </Text>
      )}

      <Dialog.Root
        open={open}
        onOpenChange={(e) => setOpen(e.open)}
        size="md"
        lazyMount
        unmountOnExit
        // Typing is not thrown away by a stray click outside — Batal or × do.
        closeOnInteractOutside={false}
        // The amount first: it is the one thing the form needs.
        initialFocusEl={() => body.current?.querySelector<HTMLInputElement>("input") ?? null}
      >
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content data-testid="accept-courier-dialog">
              <Dialog.Header>
                <Dialog.Title>
                  {paid ? t("restock.accept.courier.editTitle") : t("restock.accept.courier.addTitle")}
                </Dialog.Title>
              </Dialog.Header>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>

              {/* THE FORM ALONE (owner: *"modal isinya cuma form saja"*). */}
              <Dialog.Body ref={body}>
                <Stack gap="field">
                  <CourierChargeFields
                    amount={draftAmount}
                    note={draftNote}
                    onAmount={setDraftAmount}
                    onNote={setDraftNote}
                    photo={draftPhoto}
                    onPhoto={setDraftPhoto}
                    photoUploadTo={photoUploadTo}
                    testId="accept-courier"
                  />
                </Stack>
              </Dialog.Body>

              <Dialog.Footer>
                {paid && (
                  <Button variant="ghost" colorPalette="error" me="auto" data-testid="accept-courier-remove" onClick={remove}>
                    <Icon as={Trash2} boxSize="4" />
                    {t("restock.accept.courier.remove")}
                  </Button>
                )}
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline" data-testid="accept-courier-cancel">
                    {t("common.cancel")}
                  </Button>
                </Dialog.ActionTrigger>
                <Button colorPalette="brand" disabled={!ready} data-testid="accept-courier-save" onClick={save}>
                  {t("restock.accept.courier.save")}
                </Button>
              </Dialog.Footer>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </Stack>
  );
}
