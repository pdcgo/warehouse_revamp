import type { ReactNode } from "react";
import { Box, Flex, Icon, Text } from "@chakra-ui/react";
import { Check, FileCheck, FileWarning, FileX, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";

import { IconHint } from "../../../components/feedback/IconHint";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import { formatUnixDateTime } from "../../../lib/datetime";
import type { LabelState } from "../types";
import type { Validity } from "../validity";

// WHAT THE PRINT PAGE SAYS OF ONE ORDER'S LABEL (an-awb-row-is-its-resi-status-and-label) — its number, its status
// (owner: *"id ganti jadi status, di preview ada status"*), the label in a line (*Label*, *Label · 2 halaman*, or why it is
// invalid), and, printed on this device in the last day, a GREEN CHECK (owner: *"sudah dicetak di list awb jadikan centang
// bg hijau saja"*).

/** One order's print group — what its group's tick at the top of the AWB list ticks. */
export type PrintGroup = "notPrinted" | "printed" | "invalid";

/**
 * Its group: invalid first; then printed on this device in the last day — unless its label changed since (Cetak ulang
 * label), when the label it has now was never printed; else not printed. A label still being read is not printed yet.
 */
export function printGroupOf(validity: Validity, printedAt: number | undefined, reprint: boolean): PrintGroup {
  if (validity.kind === "invalid") return "invalid";
  if (printedAt !== undefined && !reprint) return "printed";
  return "notPrinted";
}

/**
 * The order's place on the print — "1.", "2.", "3." — before its resi, the same on its row and on its label: muted, the
 * number and a dot, no ground (owner: *"angkanya taruh sebelum resi awb, warnanya muted cuma angka saja pakai dot tanpa
 * bg"*). Which label is in view is said by the ring, not by the number.
 */
export function IndexBadge({ n, active, testId }: { n: number; active: boolean; testId?: string }) {
  return (
    <Text
      as="span"
      flexShrink={0}
      fontSize="sm"
      color="fg.muted"
      fontVariantNumeric="tabular-nums"
      data-testid={testId}
      data-active={active ? "true" : undefined}
    >
      {n}.
    </Text>
  );
}

/** Printed on this device in the last day — a white check on green; *Sudah dicetak* and when, on hover (Chakra's tooltip). */
export function PrintedCheck({ at, testId }: { at: number; testId?: string }) {
  const { t } = useTranslation();
  const when = formatUnixDateTime(BigInt(Math.floor(at / 1000)));
  const label = `${t("printReceipts.state.printed")} · ${when}`;

  return (
    <IconHint hint={label} testId={testId && `${testId}-hint`}>
      <Flex
        align="center"
        justify="center"
        flexShrink={0}
        boxSize="5"
        borderRadius="full"
        bg="success.solid"
        color="success.contrast"
        role="img"
        aria-label={label}
        data-testid={testId}
        data-at={at}
      >
        <Icon as={Check} boxSize="3.5" strokeWidth={3} />
      </Flex>
    </IconHint>
  );
}

/** The label in a line — *Label*, *Label · 2 halaman* — or why it is invalid. */
export function labelLineOf(t: (key: string, options?: Record<string, unknown>) => string, validity: Validity, label: LabelState) {
  if (validity.kind === "invalid") return t(`printReceipts.invalid.${validity.reason}`);
  if (label.kind === "ready" && label.pages.length > 1) return t("printReceipts.label.attachedPages", { count: label.pages.length });
  return t("printReceipts.label.attached");
}

/**
 * THE LABEL AS AN ICON — the AWB list's (owner: *"di awb jadikan icon saja"*); its words, on hover (Chakra's tooltip — *"tooltip
 * icon pakai chakra"*) and to a screen reader, are the preview's line. A label: a file with a tick, muted. None: a file crossed out, in the warning tone. Not a PDF or a
 * picture: a file with a "!", red. A resi outside the pattern, or another building's order: the warning sign, red.
 */
export function LabelIcon({ validity, label, testId }: { validity: Validity; label: LabelState; testId?: string }) {
  const { t } = useTranslation();
  const words = labelLineOf(t, validity, label);
  const kind = validity.kind === "invalid" ? validity.reason : "attached";
  const look = {
    attached: { icon: FileCheck, color: "fg.muted" },
    noLabel: { icon: FileX, color: "warning.fg" },
    notFile: { icon: FileWarning, color: "error.fg" },
    awb: { icon: TriangleAlert, color: "error.fg" },
    notHere: { icon: TriangleAlert, color: "error.fg" },
  }[kind];

  return (
    <IconHint hint={words} testId={testId && `${testId}-hint`}>
      <Box
        as="span"
        display="inline-flex"
        flexShrink={0}
        color={look.color}
        role="img"
        aria-label={words}
        data-label={kind}
        data-testid={testId}
      >
        <Icon as={look.icon} boxSize="4" />
      </Box>
    </IconHint>
  );
}

/** The order's status, in the warehouse's words — the one badge the list's step column shows. */
export function StatusBadge({ status, testId }: { status: OrderStatus; testId?: string }) {
  return (
    <Box flexShrink={0} data-testid={testId} data-status={status}>
      <WarehouseStatusBadge status={status} />
    </Box>
  );
}

/**
 * A RESI AS A PILL, in the main tone — what a label is found by, over each label on the preview (owner: *"awb di previewnya
 * buat lebih kelihatan, jadikan pill mungkin?"*, *"pill awb pratinjau kasih warna"*).
 */
export function ResiPill({ children, size = "md", testId }: { children: ReactNode; size?: "sm" | "md"; testId?: string }) {
  return (
    <Box
      display="inline-flex"
      alignItems="center"
      px={size === "md" ? "3" : "2.5"}
      py={size === "md" ? "1" : "0.5"}
      borderRadius="full"
      borderWidth="1px"
      borderColor="brand.muted"
      bg="brand.subtle"
      color="brand.fg"
      fontFamily="mono"
      fontWeight="bold"
      fontSize={size}
      data-testid={testId}
    >
      {children}
    </Box>
  );
}

/** The one move the switch makes, drawn: Perlu konfirmasi → Pengambilan (picked-stands-between-confirmed-and-packed). */
export function TheOneMove({ testId }: { testId?: string }) {
  return (
    <Flex align="center" gap="1.5" wrap="wrap" data-testid={testId}>
      <WarehouseStatusBadge status={OrderStatus.PENDING} />
      <Box as="span" color="fg.muted" aria-hidden>
        →
      </Box>
      <WarehouseStatusBadge status={OrderStatus.PROCESSED} />
    </Flex>
  );
}

/** A quiet line of text — the label line under a row's resi; it takes the row's room, and is cut only past it. */
export function QuietLine({ children, tone, testId }: { children: string; tone?: "error"; testId?: string }) {
  return (
    <Text
      fontSize="xs"
      color={tone === "error" ? "error.fg" : "fg.muted"}
      flex="1"
      minW="0"
      truncate
      title={children}
      data-testid={testId}
    >
      {children}
    </Text>
  );
}
