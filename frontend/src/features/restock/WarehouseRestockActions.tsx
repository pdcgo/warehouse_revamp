import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCanWrite, type CurrentTeam } from "../team/TeamContext";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Flex,
  Grid,
  HStack,
  Icon,
  IconButton,
  Menu,
  Portal,
  RadioCard,
  SimpleGrid,
  Stack,
  Text,
} from "@chakra-ui/react";
import {
  CircleCheck,
  ClipboardPen,
  Info,
  MoreHorizontal,
  NotebookText,
  PackageCheck,
  PackageOpen,
  Printer,
  Tag,
  TriangleAlert,
  Truck,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { useArriveRestockRequest, useCorrectRestockReceivedCount, useRestockToCorrect } from "./queries";
import { labelsPath } from "./labelsPath";
import { toRupiah } from "./counting";
import { CourierChargeFields } from "./CourierCharge";
import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";
import { RestockInfoCard } from "./RestockInfoCard";
import { RestockIdentityCard } from "./RestockIdentityCard";
import { RestockNotesDialog } from "./RestockNotesDialog";
import { keptPhoto, photoUploading } from "./doorPhoto";
import type { DoorPhoto } from "./doorPhoto";
import { CompactActions } from "../../components/chrome/CompactActions";
import { FootActions } from "../../components/chrome/FootActions";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { RowStepButton } from "../../components/chrome/RowStepButton";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { fromHere } from "../../lib/cameFrom";
import { useTeam } from "../team/TeamContext";
import { canCorrectReceivedCount } from "../receivedCount/rules";
import { CorrectReceivedCountDialog, type CorrectedLineInput } from "../receivedCount/CorrectReceivedCountDialog";
import { brokenQuantity } from "./summary";
import { useClosingMenuLetsGoOfTheFocus } from "../../components/chrome/RowMenu";

// WHAT THE WAREHOUSE MAY DO TO A RESTOCK COMING TO IT, BY STATUS — the one matrix both the inbound list's rows and the
// warehouse detail's header read. The warehouse owns the two acts that happen at its door
// (the-warehouse-signs-and-accepts-the-team-does-the-rest):
//
//   ongoing  → Sign for Box · Accept   a box that turns up unannounced can be accepted straight away
//                                      (accept-locks-the-restock)
//   arrived  → Accept · Print          signed for, waiting to be counted — its labels can print already, without
//                                      placements (labels-print-from-arrived)
//   lost     → Sign for Box            the parcel turned up after all — the same restock, signed for as arrived
//                                      (a-late-lost-box-is-signed-for-as-arrived)
//   accepted → Print                   the labels — not a status change
//              · Correct Received Count  on the restock's page and in the list row's ⋯
//                                      (the-list-corrects-a-received-count-from-its-menu), for the receiving warehouse's
//                                      Owner or Admin and Root / the System Administrator
//                                      (the-received-count-prototype-is-accepted) — Koreksi Jumlah Terima
//   cancelled → nothing
//
// *Print* is the labels — the action says the verb alone (owner,
// print-is-the-labels-action); the page it opens is still Cetak Label. There is no Struk: it was built without a
// decision, and is not needed (owner, there-is-no-struk).
//
// Editing, cancelling and marking lost are the SELLING team's, and never appear here.
export type WarehouseAction = "signForBox" | "accept" | "labels" | "correctCount";

export function warehouseActions(status: RestockRequestStatus): WarehouseAction[] {
  switch (status) {
    case RestockRequestStatus.ONGOING:
      return ["signForBox", "accept"];
    case RestockRequestStatus.ARRIVED:
      return ["accept", "labels"];
    case RestockRequestStatus.LOST:
      return ["signForBox"];
    case RestockRequestStatus.ACCEPTED:
      return ["labels"];
    default:
      return [];
  }
}

const LOOK: Record<WarehouseAction, { icon: LucideIcon; labelKey: string; slug: string; primary?: boolean }> = {
  signForBox: { icon: PackageOpen, labelKey: "restock.actions.signForBox", slug: "sign" },
  accept: { icon: PackageCheck, labelKey: "restock.actions.accept", slug: "accept", primary: true },
  labels: { icon: Printer, labelKey: "restock.labels.action", slug: "labels" },
  // Koreksi Jumlah Terima (a-wrong-stock-in-is-a-received-count-correction).
  correctCount: { icon: ClipboardPen, labelKey: "receivedCount.action", slug: "correct-count" },
};

// THE LIST ROW'S ONE BUTTON (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, backlog #208) — the
// crew's next step for the restock's status; every act is in the row's ⋯:
//
//   ongoing  → [Tandai Tiba]     the ⋯: Tandai Tiba · Terima      (the box is signed for first)
//   arrived  → [Terima]          the ⋯: Terima · Cetak
//   accepted → —                 the ⋯: Cetak · Koreksi Jumlah Terima   (the crew's work on it is done —
//                                an-accepted-row-has-no-print-button; several print at once from the ticks)
//   lost     → —                 the ⋯: Tandai Tiba               (a late box is the rare case)
//
// A monitor keeps Cetak only, as everywhere (monitoring-keeps-what-only-reads).
const ROW_STEP: Partial<Record<RestockRequestStatus, WarehouseAction>> = {
  [RestockRequestStatus.ONGOING]: "signForBox",
  [RestockRequestStatus.ARRIVED]: "accept",
};

/**
 * WHO MAY CORRECT THIS RESTOCK'S RECEIVED COUNT, AND WHEN — once accepted, the receiving warehouse's Owner or Admin and
 * Root (the-warehouse-corrects-a-wrong-stock-in-alone, the-received-count-prototype-is-accepted). ⚠ UX only — the
 * server's policy is the boundary.
 */
function mayCorrectCount(request: RestockRequest, current: CurrentTeam | null | undefined): boolean {
  return (
    request.status === RestockRequestStatus.ACCEPTED &&
    request.items.length > 0 &&
    canCorrectReceivedCount(current, request.warehouseId)
  );
}

/** Sign for Box, Accept and Print, run the same from the list row and the restock's own page. */
function useDoorActs(request: RestockRequest) {
  const navigate = useNavigate();
  const location = useLocation();
  const [signing, setSigning] = useState(false);
  const id = request.id.toString();

  function run(action: Exclude<WarehouseAction, "correctCount">) {
    switch (action) {
      case "signForBox":
        setSigning(true);
        return;
      case "accept":
        // Accepting is COUNTING, placing and pricing — a form with sections, so it is a PAGE, not a dialog. It carries
        // where it was opened, so Back and Terima return there — the list with its filters, or this restock's page
        // (a-form-returns-where-it-was-opened).
        navigate(`/inventories/restock/${id}/accept`, { state: fromHere(location) });
        return;
      case "labels":
        // The labels' one address, with this restock on it (the-labels-have-one-address); Back returns where the labels
        // were opened from, as Terima's does.
        navigate(labelsPath([id]), { state: fromHere(location) });
        return;
    }
  }

  return { run, signing, endSigning: () => setSigning(false) };
}

/**
 * A LIST ROW's acts: its one step button (or null), every act as a menu item — the button's own under its id + `-menu`,
 * so a test opening the menu finds each once — and the Sign for Box dialog, which the caller mounts BESIDE the row.
 *
 * *UBAH TAG* (#234, ubah-tag-is-in-every-tagged-lists-row-menu) leads the menu, before the door's moves — the restock's
 * one edit here, as the selling list keeps its edits before Catatan and the moves — in every status, for whoever may tag
 * the restock (`onTags` given: the list asks tagQueries `mayTagRestock`, the restock pages' gate; a monitor never). It
 * opens the restock pages' Tag box in the shared row-tag popup, which the list mounts (RestockRowTags). Never the row's
 * button.
 */
export function useWarehouseRestockRow(
  request: RestockRequest,
  teamId: bigint | undefined,
  onTags?: () => void,
): { title: string; items: RowMenuItem[]; step: ReactNode; dialog: ReactNode } {
  const { t } = useTranslation();
  const writable = useCanWrite();
  const { current } = useTeam();
  const door = useDoorActs(request);
  const [correcting, setCorrecting] = useState(false);
  const [notes, setNotes] = useState(false);
  const id = request.id.toString();
  const actions = [
    ...warehouseActions(request.status).filter((action) => writable || action === "labels"),
    ...(mayCorrectCount(request, current) ? (["correctCount"] as const) : []),
  ];
  const wanted = ROW_STEP[request.status];
  const step = wanted !== undefined && actions.includes(wanted) ? wanted : undefined;
  const runRow = (action: WarehouseAction) => {
    if (action === "correctCount") setCorrecting(true);
    else door.run(action);
  };

  return {
    title: t("restock.actions.rowMenuTitle", { id }),
    items: [
      ...(onTags ? [{ id: "tags", label: t("restock.tags.editItem"), icon: Tag, testId: `restock-action-tags-${id}`, onSelect: onTags }] : []),
      // CATATAN, in every status and for a monitor too — the notes are there to read (the-warehouse-list-opens-the-notes-too).
      { id: "notes", label: t("restock.actions.notes"), icon: NotebookText, testId: `restock-action-notes-${id}`, onSelect: () => setNotes(true) },
      ...actions.map((action) => ({
        id: action,
        label: t(LOOK[action].labelKey),
        icon: LOOK[action].icon,
        testId: `restock-action-${LOOK[action].slug}-${id}${action === step ? "-menu" : ""}`,
        onSelect: () => runRow(action),
      })),
    ],
    step:
      step === undefined ? null : (
        <RowStepButton
          prominent
          icon={LOOK[step].icon}
          label={t(LOOK[step].labelKey)}
          fullLabel={t(LOOK[step].labelKey)}
          testId={`restock-action-${LOOK[step].slug}-${id}`}
          onClick={() => runRow(step)}
        />
      ),
    dialog:
      teamId === undefined ? null : door.signing ? (
        <SignForBoxDialog request={request} teamId={teamId} onClose={door.endSigning} />
      ) : correcting ? (
        <RowCountCorrection request={request} teamId={teamId} onClose={() => setCorrecting(false)} />
      ) : notes ? (
        <RestockNotesDialog open onOpenChange={(open) => !open && setNotes(false)} teamId={teamId} requestId={request.id} />
      ) : null,
  };
}

/**
 * KOREKSI JUMLAH TERIMA FROM A LIST ROW (the-list-corrects-a-received-count-from-its-menu) — the same form as the
 * restock's page, opened at once with the restock's card; its lines follow once the restock itself is read, as the server
 * answers NOW (`isFetchedAfterMount`), never as the list or an earlier visit had them.
 */
function RowCountCorrection({ request, teamId, onClose }: { request: RestockRequest; teamId: bigint; onClose: () => void }) {
  const { t } = useTranslation();
  const query = useRestockToCorrect({ teamId, requestId: request.id });
  const answered = query.isFetchedAfterMount;
  const error = !answered
    ? undefined
    : query.isError
      ? rpcError(query.error)
      : query.data
        ? undefined
        : t("restock.detail.notFound");

  return (
    <CountCorrectionDialog
      request={request}
      detail={answered && !query.isError ? (query.data ?? undefined) : undefined}
      error={error}
      open
      onOpenChange={(open) => !open && onClose()}
    />
  );
}

/** One restock's Koreksi Jumlah Terima — its card, its lines from the `detail` (undefined: still being read), its write. */
function CountCorrectionDialog({
  request,
  detail,
  error,
  open,
  onOpenChange,
}: {
  request: RestockRequest;
  detail: RestockRequest | undefined;
  error?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const correct = useCorrectRestockReceivedCount();

  return (
    <CorrectReceivedCountDialog
      subject="restock"
      warehouseId={request.warehouseId}
      subtitle={t("receivedCount.subtitleRestock", { ref: request.receipt || `#${request.id}` })}
      identity={<RestockIdentityCard request={request} testId="rc-identity" />}
      lines={detail?.items.map((item) => ({
        lineId: item.id,
        productId: item.productId,
        name: item.name,
        productCode: item.productCode,
        ceiling: item.count,
        received: item.receivedCount,
        broken: brokenQuantity(item),
        batchId: item.correctionFacts?.batchId ?? 0n,
        batchHolds: item.correctionFacts?.batchHolds ?? 0n,
        shelves: (item.correctionFacts?.shelves ?? []).map((s) => ({ rackId: s.placementId, units: s.units })),
      }))}
      linesError={error}
      open={open}
      onOpenChange={onOpenChange}
      onSubmit={(lines: CorrectedLineInput[], reason: string) =>
        correct.mutateAsync({ teamId: request.warehouseId, requestId: request.id, reason, lines })
      }
    />
  );
}

export interface WarehouseRestockActionsProps {
  request: RestockRequest;
  teamId: bigint;
  /**
   * `buttons` — a desktop header. `menu` — one ⋯ trigger. `compact` — a phone header's, and a sticky bar's: each action
   * its icon, past two all of them under ⋯ (a-phone-header-action-is-an-icon, CompactActions). A LIST row is
   * `useWarehouseRestockRow`'s. `foot` — a phone page's: the main act a big button at the foot of the screen, the rest
   * small beside it (FootActions).
   */
  variant: "buttons" | "menu" | "compact" | "foot";
  /** Appended to every test id — the sticky bar's copy (`-sticky`), so a test finds each of the page's once. */
  idSuffix?: string;
}

export function WarehouseRestockActions({ request, teamId, variant, idSuffix = "" }: WarehouseRestockActionsProps) {
  const { t } = useTranslation();
  const door = useDoorActs(request);
  const [correcting, setCorrecting] = useState(false);
  const { current } = useTeam();
  // KOREKSI JUMLAH TERIMA on the restock's own page (mayCorrectCount). The form's facts — each line's batch, what it still
  // holds, the racks — come with the detail for the receiving warehouse only; without them there is no form to open.
  const correctable =
    variant !== "menu" &&
    mayCorrectCount(request, current) &&
    request.items.every((item) => item.correctionFacts !== undefined);
  // Nothing to change here while the admin team monitors the team (the-admin-team-monitors-read-only) — printing the
  // labels changes nothing, so it stays.
  const writable = useCanWrite();

  const actions = [
    ...warehouseActions(request.status).filter((action) => writable || action === "labels"),
    ...(correctable ? (["correctCount"] as const) : []),
  ];
  // Closing, the ⋯ menu lets go of the focus — a dialog an item opens gives it back to the ⋯ (#246).
  const letGo = useClosingMenuLetsGoOfTheFocus();

  if (actions.length === 0) return null;

  const id = request.id.toString();

  function run(action: WarehouseAction) {
    if (action === "correctCount") {
      setCorrecting(true);
      return;
    }
    door.run(action);
  }


  return (
    <>
      {variant === "foot" ? (
        <FootActions
          menuLabel={t("restock.actions.menu")}
          menuTestId={`restock-actions-${id}${idSuffix}`}
          testId="restock-detail-foot"
          actions={actions.map((action) => ({
            id: action,
            label: t(LOOK[action].labelKey),
            icon: LOOK[action].icon,
            primary: LOOK[action].primary,
            testId: `restock-action-${LOOK[action].slug}-${id}${idSuffix}`,
            onClick: () => run(action),
          }))}
        />
      ) : variant === "compact" ? (
        <CompactActions
          menuLabel={t("restock.actions.menu")}
          menuTestId={`restock-actions-${id}${idSuffix}`}
          actions={actions.map((action) => ({
            id: action,
            label: t(LOOK[action].labelKey),
            icon: LOOK[action].icon,
            testId: `restock-action-${LOOK[action].slug}-${id}${idSuffix}`,
            onClick: () => run(action),
          }))}
        />
      ) : variant === "menu" ? (
        <Menu.Root onOpenChange={letGo.onOpenChange}>
          <Menu.Trigger asChild>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label={t("restock.actions.menu")}
              data-testid={`restock-actions-${id}${idSuffix}`}
            >
              <Icon as={MoreHorizontal} boxSize="4" />
            </IconButton>
          </Menu.Trigger>
          <Portal>
            <Menu.Positioner>
              <Menu.Content ref={letGo.contentRef}>
                {actions.map((action) => (
                  <Menu.Item
                    key={action}
                    value={action}
                    data-testid={`restock-action-${LOOK[action].slug}-${id}${idSuffix}`}
                    onSelect={() => run(action)}
                  >
                    <Icon as={LOOK[action].icon} boxSize="4" />
                    {t(LOOK[action].labelKey)}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Positioner>
          </Portal>
        </Menu.Root>
      ) : (
        <HStack gap="2" justify="end" wrap="wrap">
          {actions.map((action) => (
            <Button
              key={action}
              variant={LOOK[action].primary ? "solid" : "outline"}
              colorPalette={LOOK[action].primary ? "brand" : undefined}
              data-testid={`restock-action-${LOOK[action].slug}-${id}${idSuffix}`}
              onClick={() => run(action)}
            >
              <Icon as={LOOK[action].icon} boxSize="4" />
              {t(LOOK[action].labelKey)}
            </Button>
          ))}
        </HStack>
      )}

      {door.signing && <SignForBoxDialog request={request} teamId={teamId} onClose={door.endSigning} />}

      {correctable && (
        <CountCorrectionDialog request={request} detail={request} open={correcting} onOpenChange={setCorrecting} />
      )}
    </>
  );
}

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
//   Tandai Tiba Restok #501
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
function SignForBoxDialog({
  request,
  teamId,
  onClose,
}: {
  request: RestockRequest;
  teamId: bigint;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const arrive = useArriveRestockRequest();
  const late = request.status === RestockRequestStatus.LOST;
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
      await arrive.mutateAsync({
        teamId,
        requestId: request.id,
        // On Tidak ada, nothing — whatever was typed before; on Ada, the charge, its note and its slip, as Terima sends them.
        warehouseAdditionalCost: charge,
        warehouseAdditionalCostNote: charged ? note.trim() : "",
        warehouseAdditionalCostFile: charged ? keptPhoto(photo) : "",
      });
      toaster.create({ type: "success", title: t("restock.actions.toast.arrived") });
    } catch (err) {
      toaster.create({ type: "error", title: t("restock.actions.toast.arriveFailed"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      destructive={false}
      title={t("restock.actions.sign.title", { id: request.id.toString() })}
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
            <SignWithoutCharge request={request} late={late} ghost={asked} />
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
              photoUploadTo={teamId}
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

/**
 * TANPA ONGKIR COD — THE RESTOCK, SHOWN TO BE CHECKED (the-tandai-tiba-dialog-shows-the-restock): a card of what arrives —
 * the team it is from, the courier, the resi (copyable) — each its own row — and how many products and pieces. Under it,
 * as the owner's picture draws it (the-tandai-tiba-restock-info-is-drawn-as-the-picture): *Status setelah dikonfirmasi*,
 * the Tiba badge and what it means; then a warning to check the stock, and that the selling team can still put a mistake
 * right. `ghost`: drawn hidden under Ada for its height alone, without test ids.
 */
function SignWithoutCharge({ request, late, ghost }: { request: RestockRequest; late: boolean; ghost: boolean }) {
  const { t } = useTranslation();
  const id = (name: string) => (ghost ? undefined : name);

  return (
    <Stack gap="field" fontSize="sm" data-testid={id("sign-courier-none")}>
      {late && <Text color="fg.muted">{t("restock.actions.sign.lostLine")}</Text>}

      <RestockInfoCard request={request} side="warehouse" testId={ghost ? undefined : "sign-restock"} />

      {/* WHAT THE ACT DOES — its status, the badge, and what it means. */}
      <Stack gap="1.5" data-testid={id("sign-becomes")}>
        <Text fontWeight="bold">{t("restock.actions.sign.statusAfter")}</Text>
        <Flex align="center" gap="2" wrap="wrap">
          <Box display="inline-flex" data-testid={id("sign-becomes-status")}>
            <RestockStatusBadge status={RestockRequestStatus.ARRIVED} />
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
          <Alert.Description color="fg.muted">{t("restock.actions.sign.checkFirst")}</Alert.Description>
        </Alert.Content>
      </Alert.Root>
    </Stack>
  );
}
