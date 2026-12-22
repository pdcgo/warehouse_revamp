import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  CloseButton,
  DataList,
  Dialog,
  Drawer,
  Flex,
  HStack,
  Icon,
  Image,
  Portal,
  Skeleton,
  Stack,
  Text,
  Timeline,
} from "@chakra-ui/react";
import { ArrowRight, Ban, Check, Clock, FilePlus2, FileText, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { LiabilityPaymentStatus, type LiabilityPayment } from "../../gen/warehouse/liability/v1/liability_pb";
import { formatRupiah } from "../../lib/money";
import { formatUnixDateTime } from "../../lib/datetime";
import { personName } from "../../lib/users";
import { ActorName } from "../../components/entity/ActorName";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { useDocumentLink } from "../documents/queries";
import { useTeam } from "../team/TeamContext";
import { useTeamsByIds } from "../teams/queries";
import { useActors } from "../users/queries";
import { statusKey, statusPalette } from "./paymentStatus";

// A PAYMENT'S DETAIL — A POPUP, opened from its row (owner, a-payment-opens-in-a-popup: *"data in payment detail not to
// complex, use popup"* — CLAUDE.md's *"only use a dialog for a detail view on an explicit ask"*, asked). One popup for
// the two pages that list payments, mounted by their one row component (PaymentRows): Kewajiban ▸ Pembayaran and the
// team page's two payment tabs. A phone gets it as a bottom sheet. Every fact is the payment's own, as the payment list
// serves it — the paying account by name and number, and who decided it and when (`decided_*`, for every decision).
//
//   Detail Pembayaran                                    ×
//   Rp 2.500.000                                [Diterima]
//   Toko Melati → Gudang Pusat
//   Dibayar dari    BCA Operasional · 1234567890
//   Catatan         Tagihan November — BCA
//   Bukti transfer  [▣] [▣]                ← small, each opening full size
//   Riwayat
//   ◉ Dicatat     Dewi Lestari · 10 Des 2026 14.20
//   ◉ Diterima    Budi Santoso · 10 Des 2026 15.20   (Ditolak: its reason under it · waiting: ◌ Menunggu …)
//                                 [Tolak Pembayaran] [Terima Pembayaran]   ← the row's own acts, by the same rules

/** The row's own acts, offered by the same rules — each one shuts the popup and opens that act's dialog. */
export interface PaymentDetailActs {
  accept?: () => void;
  reject?: () => void;
  cancel?: () => void;
}

export interface PaymentDetailDialogProps {
  open: boolean;
  /** The payment shown — kept while the popup shuts, so it never empties on its way out. */
  payment: LiabilityPayment | null;
  onClose: () => void;
  /** The reading team — the side the payment is read from, and the team its slips' links are minted for. */
  teamId: bigint;
  /** The other team's name when the page already knows it (Pembayaran names every row's); else it is read here. */
  counterpartyName?: string;
  acts: PaymentDetailActs;
  /** A phone: a bottom sheet — else the centred popup. */
  sheet: boolean;
}

export function PaymentDetailDialog({
  open,
  payment,
  onClose,
  teamId,
  counterpartyName,
  acts,
  sheet,
}: PaymentDetailDialogProps) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  // AN ACT SHUTS THE POPUP FIRST, then opens its own dialog — one layer at a time.
  const act = (fn: () => void) => () => {
    onClose();
    fn();
  };

  const title = t("liabilityPayments.detailTitle");
  const body = payment ? (
    <DetailBody payment={payment} teamId={teamId} counterpartyName={counterpartyName} onPreview={setPreview} />
  ) : null;

  // THE ROW'S ACTS, by the row's own rules (PaymentRows decides which): Tolak · Terima on a payment waiting for this
  // team, Batalkan on this team's own waiting one — none on a decided payment, which only shuts.
  const buttons: ReactNode[] = [];
  if (acts.reject) {
    buttons.push(
      <Button key="reject" variant="outline" colorPalette="error" flex={sheet ? "1" : undefined} data-testid="payment-detail-reject" onClick={act(acts.reject)}>
        <Icon as={X} boxSize="4" />
        {t("liabilityDetail.rejectLabel")}
      </Button>,
    );
  }
  if (acts.accept) {
    buttons.push(
      <Button key="accept" colorPalette="brand" flex={sheet ? "1" : undefined} data-testid="payment-detail-accept" onClick={act(acts.accept)}>
        <Icon as={Check} boxSize="4" />
        {t("liabilityDetail.confirmLabel")}
      </Button>,
    );
  }
  if (acts.cancel) {
    buttons.push(
      <Button key="cancel" variant="outline" colorPalette="error" flex={sheet ? "1" : undefined} data-testid="payment-detail-cancel" onClick={act(acts.cancel)}>
        <Icon as={Ban} boxSize="4" />
        {t("liabilityDetail.cancelConfirm")}
      </Button>,
    );
  }
  if (buttons.length === 0) {
    buttons.push(
      <Button key="close" variant="outline" flex={sheet ? "1" : undefined} data-testid="payment-detail-close" onClick={onClose}>
        {t("common.close")}
      </Button>,
    );
  }

  const shown = (
    <ImagePreview target={preview} onClose={() => setPreview(null)} />
  );

  if (sheet) {
    return (
      <>
        <Drawer.Root open={open} onOpenChange={(e) => !e.open && onClose()} placement="bottom">
          <Portal>
            <Drawer.Backdrop />
            <Drawer.Positioner>
              <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid="payment-detail-sheet">
                <Drawer.Header>
                  <Drawer.Title>{title}</Drawer.Title>
                </Drawer.Header>
                <Drawer.Body>{body}</Drawer.Body>
                <Drawer.Footer>
                  <HStack gap="2" w="full">
                    {buttons}
                  </HStack>
                </Drawer.Footer>
                <Drawer.CloseTrigger asChild>
                  <CloseButton size="sm" aria-label={t("common.close")} />
                </Drawer.CloseTrigger>
              </Drawer.Content>
            </Drawer.Positioner>
          </Portal>
        </Drawer.Root>
        {shown}
      </>
    );
  }

  return (
    <>
      <Dialog.Root open={open} onOpenChange={(e) => !e.open && onClose()} placement="center">
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content data-testid="payment-detail">
              <Dialog.Header>
                <Dialog.Title>{title}</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>{body}</Dialog.Body>
              <Dialog.Footer>{buttons}</Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" aria-label={t("common.close")} />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
      {shown}
    </>
  );
}

/**
 * Who decided it, and when — the payment's own stamp for EVERY decision (accept, reject, cancel), the status saying which
 * act it was. A payment decided before the stamp existed carries 0 / 0: its outcome shows with no name and no time —
 * never guessed, never the acceptance's `confirmed_by` read as a refusal's.
 */
function decisionOf(p: LiabilityPayment): { by: bigint; at: bigint; isOverride: boolean } {
  return { by: p.decidedBy, at: p.decidedAtUnix, isOverride: p.decidedIsOverride && p.decidedBy !== 0n };
}

/**
 * *Dibayar dari* — the payer's account by name and number, as the payment list carries it (the creditor cannot read the
 * payer's accounts itself). ⚠ my spec: the name alone when there is no number (a cash box); a payment recorded before
 * the account was asked (`from_account_id` 0) reads *Tidak dicatat*; an account the list could not name, a muted dash.
 */
function PaidFrom({ payment: p }: { payment: LiabilityPayment }) {
  const { t } = useTranslation();

  if (p.fromAccountId === 0n) {
    return (
      <Text as="span" color="fg.muted">
        {t("liabilityPayments.detailPaidFromNone")}
      </Text>
    );
  }

  if (p.fromAccountName === "") {
    return (
      <Text as="span" color="fg.muted">
        —
      </Text>
    );
  }

  return <>{p.fromAccountNumber === "" ? p.fromAccountName : `${p.fromAccountName} · ${p.fromAccountNumber}`}</>;
}

const DECIDED: Partial<Record<LiabilityPaymentStatus, { icon: LucideIcon; palette: string }>> = {
  [LiabilityPaymentStatus.CONFIRMED]: { icon: Check, palette: "success" },
  [LiabilityPaymentStatus.REJECTED]: { icon: X, palette: "error" },
  [LiabilityPaymentStatus.CANCELLED]: { icon: Ban, palette: "error" },
};

function DetailBody({
  payment: p,
  teamId,
  counterpartyName,
  onPreview,
}: {
  payment: LiabilityPayment;
  teamId: bigint;
  counterpartyName?: string;
  onPreview: (target: PreviewTarget) => void;
}) {
  const { t } = useTranslation();
  const { current } = useTeam();

  // WHO PAID WHOM — this team's own name, and the other's: the page's when it has it, else one lookup (the team page
  // reads the same one for its heading, so it is already there).
  const other = p.payerTeamId === teamId ? p.creditorTeamId : p.payerTeamId;
  const lookup = useTeamsByIds({ ids: counterpartyName === undefined ? [other] : [] }).data;
  const otherName = counterpartyName ?? lookup?.[other.toString()]?.name ?? t("liability.teamFallback", { id: other.toString() });
  const ownName = current?.teamId === teamId ? current.teamName : t("liability.teamFallback", { id: teamId.toString() });
  const payerName = p.payerTeamId === teamId ? ownName : otherName;
  const creditorName = p.creditorTeamId === teamId ? ownName : otherName;

  const decision = decisionOf(p);
  const people = useActors([p.recordedBy, decision.by]).data;
  const nameOf = (id: bigint) => (id === 0n ? "—" : personName(people?.get(id.toString()), `#${id}`));
  const decided = DECIDED[p.status];

  return (
    <Stack gap="card" data-testid="payment-detail-body">
      <Stack gap="1">
        <Flex justify="space-between" align="center" gap="3">
          <Text fontSize="2xl" fontWeight="bold" whiteSpace="nowrap" data-testid="payment-detail-amount">
            {formatRupiah(p.amount)}
          </Text>
          <Badge colorPalette={statusPalette(p.status)} data-testid="payment-detail-status">
            {t(statusKey(p.status))}
          </Badge>
        </Flex>
        <HStack gap="2" minW="0" data-testid="payment-detail-route">
          <Text fontWeight="medium" truncate>
            {payerName}
          </Text>
          <Icon as={ArrowRight} boxSize="4" color="fg.muted" flexShrink="0" />
          <Text fontWeight="medium" truncate>
            {creditorName}
          </Text>
        </HStack>
      </Stack>

      <DataList.Root orientation="horizontal" size="sm" gap="3">
        <DataList.Item>
          <DataList.ItemLabel minW="8.5rem">{t("liabilityDetail.recordFromAccount")}</DataList.ItemLabel>
          <DataList.ItemValue data-testid="payment-detail-from-account">
            <PaidFrom payment={p} />
          </DataList.ItemValue>
        </DataList.Item>
        <DataList.Item>
          <DataList.ItemLabel minW="8.5rem">{t("liabilityDetail.colNote")}</DataList.ItemLabel>
          <DataList.ItemValue data-testid="payment-detail-note">{p.note || "—"}</DataList.ItemValue>
        </DataList.Item>
        <DataList.Item alignItems="flex-start">
          <DataList.ItemLabel minW="8.5rem">{t("liabilityPayments.detailProof")}</DataList.ItemLabel>
          <DataList.ItemValue>
            {p.documentIds.length === 0 ? (
              <Text as="span" color="fg.muted">
                {t("liabilityDetail.proofNone")}
              </Text>
            ) : (
              <Flex gap="2" wrap="wrap" data-testid="payment-detail-proofs">
                {p.documentIds.map((id, i) => (
                  <Slip key={id} teamId={teamId} documentId={id} n={i + 1} onPreview={onPreview} />
                ))}
              </Flex>
            )}
          </DataList.ItemValue>
        </DataList.Item>
      </DataList.Root>

      <Stack gap="2">
        <Text fontSize="sm" fontWeight="bold" color="fg.label">
          {t("liabilityPayments.detailHistory")}
        </Text>
        <Timeline.Root size="sm" variant="subtle" data-testid="payment-detail-timeline">
          <Step
            icon={FilePlus2}
            title={t("liabilityPayments.detailRecorded")}
            who={nameOf(p.recordedBy)}
            isOverride={p.recordedIsOverride && p.recordedBy !== 0n}
            at={p.createdAtUnix}
            testId="payment-detail-step-recorded"
          />
          {decided ? (
            <Step
              icon={decided.icon}
              palette={decided.palette}
              title={t(statusKey(p.status))}
              who={decision.by === 0n ? "" : nameOf(decision.by)}
              isOverride={decision.isOverride}
              at={decision.at}
              testId="payment-detail-step-decided"
            >
              {/* ⚠ A REFUSAL'S REASON, to the payer above all: a refusal they cannot read is a debt they cannot fix. */}
              {p.reason !== "" && (
                <Text fontSize="sm" color="error.fg" data-testid="payment-detail-reason">
                  {t("liabilityPayments.detailReason", { reason: p.reason })}
                </Text>
              )}
            </Step>
          ) : (
            // Not decided yet — the honest end of the sequence: who it waits for.
            <Timeline.Item data-testid="payment-detail-step-waiting">
              <Timeline.Connector>
                <Timeline.Separator />
                <Timeline.Indicator color="fg.muted" opacity={0.6}>
                  <Icon as={Clock} boxSize="3.5" />
                </Timeline.Indicator>
              </Timeline.Connector>
              <Timeline.Content>
                <Timeline.Title color="fg.muted">{t("liabilityPayments.detailWaiting", { name: creditorName })}</Timeline.Title>
              </Timeline.Content>
            </Timeline.Item>
          )}
        </Timeline.Root>
      </Stack>
    </Stack>
  );
}

function Step({
  icon,
  palette,
  title,
  who,
  isOverride = false,
  at,
  testId,
  children,
}: {
  icon: LucideIcon;
  palette?: string;
  title: string;
  /** The person — empty when the server never named one. */
  who: string;
  isOverride?: boolean;
  at: bigint;
  testId: string;
  children?: ReactNode;
}) {
  return (
    <Timeline.Item data-testid={testId}>
      <Timeline.Connector>
        <Timeline.Separator />
        <Timeline.Indicator colorPalette={palette} color={palette ? "colorPalette.fg" : "fg.muted"}>
          <Icon as={icon} boxSize="3.5" />
        </Timeline.Indicator>
      </Timeline.Connector>
      <Timeline.Content gap="0.5">
        <Timeline.Title>{title}</Timeline.Title>
        <Timeline.Description data-testid={`${testId}-by`}>
          {who && <ActorName name={who} isOverride={isOverride} size="xs" />}
          {who && at > 0n && " · "}
          {at > 0n && formatUnixDateTime(at)}
        </Timeline.Description>
        {children}
      </Timeline.Content>
    </Timeline.Item>
  );
}

// A TRANSFER SLIP, SHOWN SMALL — its link minted as it is SHOWN (useDocumentLink: the popup was opened to look at it),
// a click opening it full size (a-small-picture-opens-its-preview). A slip that is not a picture (a bank's PDF) cannot
// draw small: it is a tile with its number, opening in a new tab as the row's Bukti does.
function Slip({
  teamId,
  documentId,
  n,
  onPreview,
}: {
  teamId: bigint;
  documentId: string;
  n: number;
  onPreview: (target: PreviewTarget) => void;
}) {
  const { t } = useTranslation();
  const { url, loading } = useDocumentLink({ teamId, documentId });
  const [broken, setBroken] = useState(false);
  const label = t("liabilityDetail.proofNth", { n });

  const frame = {
    w: "16",
    h: "16",
    borderWidth: "1px",
    borderColor: "border",
    rounded: "l2",
    overflow: "hidden",
    flexShrink: 0,
  } as const;

  if (!url) {
    return loading ? (
      <Skeleton {...frame} />
    ) : (
      <Box {...frame}>
        <SlipTile label={label} />
      </Box>
    );
  }

  if (broken) {
    return (
      <Box asChild {...frame} cursor="pointer" data-testid={`payment-detail-proof-${documentId}`}>
        <button type="button" title={label} onClick={() => window.open(url, "_blank", "noopener,noreferrer")}>
          <SlipTile label={label} />
        </button>
      </Box>
    );
  }

  return (
    <Box asChild {...frame} cursor="pointer" _hover={{ borderColor: "border.emphasized" }} data-testid={`payment-detail-proof-${documentId}`}>
      <button type="button" title={label} aria-label={label} onClick={() => onPreview({ src: url, title: label })}>
        <Image src={url} alt={label} w="full" h="full" objectFit="cover" onError={() => setBroken(true)} />
      </button>
    </Box>
  );
}

function SlipTile({ label }: { label: string }) {
  return (
    <Stack w="full" h="full" gap="0.5" align="center" justify="center" bg="bg.muted">
      <Icon as={FileText} boxSize="4" color="fg.muted" />
      <Text fontSize="2xs" color="fg.muted">
        {label}
      </Text>
    </Stack>
  );
}
