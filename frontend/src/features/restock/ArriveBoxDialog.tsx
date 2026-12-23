import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Box, Flex, Grid, Icon, RadioCard, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { CircleCheck, Info, TriangleAlert, Truck, Wallet } from "lucide-react";

import { rpcError } from "../../api/clients";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { CourierChargeFields } from "./CourierCharge";
import { toRupiah } from "./counting";
import { keptPhoto, photoUploading } from "./doorPhoto";
import type { DoorPhoto } from "./doorPhoto";

// SET ARRIVED (an-arrival-is-set-arrived) — the courier handed it over: ongoing (or lost) → arrived. It cannot be taken back, so it confirms;
// it is not destructive, so the confirm is the brand colour, not red.
//
// TIBA ONLY MARKS; TERIMA IS FINAL (owner,
// tiba-marks-and-terima-is-final) — the message says stock does not move until Terima, and nothing here says "received".
//
// THE COURIER'S CHARGE CAN BE NOTED HERE (owner, the-cod-can-be-noted-when-the-box-arrives)
// — when the courier asks for it at the door, which is now. ASKED FIRST (the-charge-is-asked-for-before-it-is-filled): unticked,
// the sign goes ahead with nothing to fill; ticked, the amount is required and the sign waits for it — the note is
// optional (the-couriers-charge-note-is-optional).
// KEPT (owner,
// the-courier-charge-is-noted-at-tiba-and-final-at-terima): the sign sends the charge, its note and its slip, and the
// restock keeps them — both restock pages show it, and Terima opens with it, its figure final. No money moves here.
//
// THE COD IS ASKED FIRST, AT THE TOP (owner, 2026-12-15, the-tandai-tiba-dialog-asks-the-cod-first):
//
//   Tandai Tiba Restok #501                 (a supplier's reshipping: Tandai Tiba Kiriman Ulang #901)
//   ┌ ▣              ┐ ┌ 🚚           ✓ ┐   TWO CARDS, no label over them (owner, 2026-12-16,
//   └────────────────┘ └────────────────┘   the-tandai-tiba-cod-choice-is-two-cards)
//   Tanpa — ╭ Dari                    Toko Melati ╮   THE RESTOCK, TO BE CHECKED (owner,
//           │ Kurir                    [JNE] JNE ╯   the-tandai-tiba-dialog-shows-the-restock) —
//           │ Resi              JNE0123456 ⧉     │   the courier and the resi on lines of their own,
//           │ Produk        2 produk · 10 pcs    │   drawn as the owner's picture
//           ╰─────────────────────────────────────╯   (the-tandai-tiba-restock-info-is-drawn-as-the-picture)
//           Status setelah dikonfirmasi
//           [Tiba] Pengiriman akan ditandai tiba.
//           ╭ ⚠ Periksa stok terlebih dahulu                                       ╮
//           │   Pastikan jumlah stok sudah sesuai. Kesalahan masih dapat …         │
//           ╰─────────────────────────────────────────────────────────────────────╯
//   Ada   — ⓘ Ongkir COD akan ditagih ke tim penjual.
//           Jumlah *  ·  Untuk apa (opsional)  ·  Foto nota (opsional)          ← the form alone
//                                                              [Belum] [Tandai Tiba]
//
// BOTH THE SAME HEIGHT (owner) — the two are drawn in ONE grid cell,
// the one not picked hidden (`visibility: hidden`, out of the tab order and the accessibility tree), so the dialog is
// always as tall as the taller of them and nothing moves when the pill changes. The hidden copy carries no test id of the
// picked one's (`sign-courier-ghost-*` for the form, none for the card), so a test finds only what is on screen.
//
// ONE DIALOG FOR EVERY BOX AT THE DOOR — a restock (WarehouseRestockActions) and a supplier's reshipping (InboundActions):
// the caller gives the box's own card, the badge it takes and what keeps the charge.

/** What the courier asked for at the door — 0 and empty on Tanpa. */
export interface DoorCharge {
  amount: number;
  note: string;
  /** The slip's document id; "" = none. */
  file: string;
}

export function ArriveBoxDialog({
  title,
  lostLine,
  card,
  becomes,
  checkFirst,
  photoUploadTo,
  photoMark,
  onSign,
  onClose,
}: {
  title: string;
  /** Said over the card when the box was marked lost and turned up. */
  lostLine?: string;
  /** What arrives, to be checked. `ghost`: drawn hidden for its height alone — give it no test ids. */
  card: (ghost: boolean) => ReactNode;
  /** The badge the box takes. */
  becomes: ReactNode;
  /** What to check before signing, and where a mistake is put right. */
  checkFirst: string;
  /** The warehouse the slip is uploaded under; absent — the photo is only shown. */
  photoUploadTo?: bigint;
  /** A pending mark beside the slip, where nothing keeps it yet. */
  photoMark?: ReactNode;
  onSign: (charge: DoorCharge) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [asked, setAsked] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  // The courier's slip, optional (the-courier-slip-has-an-optional-photo) — kept with the charge, as at Terima: uploaded
  // the moment it is picked, under this warehouse (`photoUploadTo`), and sent with the charge.
  const [photo, setPhoto] = useState<DoorPhoto | null>(null);

  const charge = asked ? toRupiah(amount) : 0;
  const charged = charge > 0;
  // Ticked, the amount is required; the note is not (the-couriers-charge-note-is-optional). A slip still uploading holds
  // the sign for the seconds it takes, as it holds Terima — it would go without it.
  const incomplete = asked && (!charged || photoUploading(photo));

  async function confirm() {
    try {
      // On Tidak ada, nothing — whatever was typed before; on Ada, the charge, its note and its slip, as Terima sends them.
      await onSign({ amount: charge, note: charged ? note.trim() : "", file: charged ? keptPhoto(photo) : "" });
      toaster.create({ type: "success", title: t("restock.actions.toast.arrived") });
    } catch (err) {
      toaster.create({ type: "error", title: t("restock.actions.toast.arriveFailed"), description: rpcError(err) });
    }
  }

  /** TANPA ONGKIR COD — the box, shown to be checked; what the act does; what to know. */
  const withoutCharge = (ghost: boolean) => {
    const id = (name: string) => (ghost ? undefined : name);

    return (
      <Stack gap="field" fontSize="sm" data-testid={id("sign-courier-none")}>
        {lostLine && <Text color="fg.muted">{lostLine}</Text>}

        {card(ghost)}

        {/* WHAT THE ACT DOES — its status, the badge, and what it means. */}
        <Stack gap="1.5" data-testid={id("sign-becomes")}>
          <Text fontWeight="bold">{t("restock.actions.sign.statusAfter")}</Text>
          <Flex align="center" gap="2" wrap="wrap">
            <Box display="inline-flex" data-testid={id("sign-becomes-status")}>
              {becomes}
            </Box>
            <Text fontSize="xs" color="fg.muted" data-testid={id("sign-becomes-line")}>
              {t("restock.actions.sign.becomesLine")}
            </Text>
          </Flex>
        </Stack>

        {/* CHECK THE STOCK FIRST — a warning on a grey ground, its icon the warning's tone; the words in the page's own. */}
        <Alert.Root status="warning" bg="bg.muted" color="fg" data-testid={id("sign-check-first")}>
          <Alert.Indicator color="warning.fg">
            <Icon as={TriangleAlert} />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title fontWeight="bold">{t("restock.actions.sign.checkTitle")}</Alert.Title>
            <Alert.Description color="fg.muted">{checkFirst}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
      </Stack>
    );
  };

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      destructive={false}
      title={title}
      confirmLabel={t("restock.actions.signForBox")}
      dismissLabel={t("restock.actions.sign.dismiss")}
      confirmDisabled={incomplete}
      onConfirm={confirm}
      // A bottom sheet on a phone (the-tandai-tiba-dialog-is-a-sheet-on-a-phone).
      sheetOnPhone
    >
      <Stack gap="field" data-testid="sign-courier">
        {/* THE CHOICE LEADS — two cards, not the dialog's usual radio pills (the-tandai-tiba-cod-choice-is-two-cards); Tanpa
            the default, so a box with no charge signs in one click. */}
        <CodChoice asked={asked} onAsked={setAsked} />

        {/* ONE CELL, BOTH STATES — the picked one shown, the other there only for its height. */}
        <Grid>
          <Box gridArea="1 / 1" visibility={asked ? "hidden" : "visible"} aria-hidden={asked || undefined}>
            {withoutCharge(asked)}
          </Box>
          {/* ADA — THE FORM ALONE, after who pays it (owner). */}
          <Stack
            gap="field"
            gridArea="1 / 1"
            visibility={asked ? "visible" : "hidden"}
            aria-hidden={!asked || undefined}
          >
            <Flex align="center" gap="1.5" color="fg.muted" data-testid={asked ? "sign-courier-billed" : undefined}>
              <Icon as={Info} boxSize="3.5" flexShrink={0} />
              <Text fontSize="sm">{t("restock.actions.sign.billed")}</Text>
            </Flex>
            <CourierChargeFields
              amount={amount}
              note={note}
              onAmount={setAmount}
              onNote={setNote}
              photo={photo}
              onPhoto={setPhoto}
              photoUploadTo={photoUploadTo}
              photoMark={photoMark}
              testId={asked ? "sign-courier" : "sign-courier-ghost"}
            />
          </Stack>
        </Grid>
      </Stack>
    </ConfirmDialog>
  );
}

/**
 * TANPA OR ADA ONGKIR COD, AS TWO CARDS (owner, 2026-12-16, after a mock of the dialog,
 * the-tandai-tiba-cod-choice-is-two-cards) — side by side, each its icon over its label; the picked one in the main tone, a
 * ✓ at its top-right. Chakra's RadioCard, as RadioPills is, so it stays one radio group to a keyboard and a screen reader.
 * The test ids are the pills': `sign-courier-asked`, `-asked-none`, `-asked-yes`.
 */
function CodChoice({ asked, onAsked }: { asked: boolean; onAsked: (asked: boolean) => void }) {
  const { t } = useTranslation();
  const options = [
    { value: "none", icon: Wallet, label: t("restock.actions.sign.codNone"), testId: "sign-courier-asked-none" },
    { value: "asked", icon: Truck, label: t("restock.actions.sign.codAsked"), testId: "sign-courier-asked-yes" },
  ] as const;
  const value = asked ? "asked" : "none";

  return (
    <RadioCard.Root
      value={value}
      onValueChange={(e) => e.value && onAsked(e.value === "asked")}
      aria-label={t("restock.accept.courier.title")}
      data-testid="sign-courier-asked"
    >
      <SimpleGrid columns={2} gap="3">
        {options.map((option) => {
          const picked = option.value === value;

          return (
            <RadioCard.Item
              key={option.value}
              value={option.value}
              // A card that is picked by a click says so under the pointer (owner, 2026-12-21).
              cursor="pointer"
              _checked={{ bg: "colorPalette.subtle" }}
              data-testid={option.testId}
            >
              <RadioCard.ItemHiddenInput />
              <RadioCard.ItemControl alignItems="flex-start" gap="2">
                <Stack gap="2" flex="1" minW="0">
                  <Icon as={option.icon} boxSize="5" color={picked ? "colorPalette.fg" : "fg.muted"} />
                  <RadioCard.ItemText fontWeight="bold">{option.label}</RadioCard.ItemText>
                </Stack>
                {picked && (
                  <Icon
                    as={CircleCheck}
                    boxSize="5"
                    flexShrink={0}
                    color="colorPalette.contrast"
                    fill="colorPalette.solid"
                    data-testid={`${option.testId}-check`}
                  />
                )}
              </RadioCard.ItemControl>
            </RadioCard.Item>
          );
        })}
      </SimpleGrid>
    </RadioCard.Root>
  );
}
