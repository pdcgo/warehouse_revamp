import { Box, Checkbox, Flex, Icon, Skeleton, Stack, Text } from "@chakra-ui/react";
import { FileX, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../api/clients";
import { CopyText } from "../../../components/chrome/CopyText";
import type { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderCourierBadge } from "../../../features/orders/OrderCourierBadge";
import { FLASH_ON_LANDING } from "../../../lib/useScrollSpy";
import type { ResiSettings } from "../settings";
import { PX_PER_MM } from "../settings";
import type { Chosen, LabelState } from "../types";
import type { Validity } from "../validity";
import type { PrintGroup } from "./OrderMarks";
import { IndexBadge, LabelIcon, labelLineOf, PrintedCheck, ResiPill, StatusBadge } from "./OrderMarks";
import type { ResiLine } from "./ResiPaper";
import { ResiPaper } from "./ResiPaper";

/** The DOM id a row jumps to. */
export const resiDomId = (key: string) => `resi-${key}`;

// ONE ORDER ON THE PREVIEW (the-print-page-previews-each-label) — its marker over its label's pages, each page a paper as
// it will print, centred; its TICK IN THE CORNER (owner: *"checkbox preview kasih saja di pojok"*).
//
//   ☑                                              the tick, in the corner — its row's tick
//         (1) AJ0954283990 ⧉  [J&T]  [Perlu konfirmasi]  ✓      its status, as on its row; a green check once printed
//                 ┌────────┐ ┌────────┐
//                 │ page 1 │ │ page 2 │   a label of two pages prints as two papers
//                 └────────┘ └────────┘
//
// Its NUMBER is its row's; the label in view carries the ACTIVE RING its row does; unticked, the papers are dimmed and do
// not print. A label with nothing to print — none attached, not a PDF or a picture — says why in the paper's place; a
// resi outside the pattern is drawn, and said in red over it. The marker is never printed.
export function ResiCard({
  chosen,
  n,
  step,
  label,
  validity,
  group,
  settings,
  lines,
  scale,
  checked,
  onCheck,
  printedAt,
  active,
}: {
  chosen: Chosen;
  /** Its place on the print, from 1. */
  n: number;
  step?: OrderStatus;
  label: LabelState;
  validity: Validity;
  group: PrintGroup;
  settings: ResiSettings;
  lines: ResiLine[];
  /** The preview's zoom — 1 is the paper's true size on screen. */
  scale: number;
  checked: boolean;
  onCheck: (checked: boolean) => void;
  /** When this device printed it, within the last day. */
  printedAt?: number;
  /** Its label is the one in view. */
  active: boolean;
}) {
  const { t } = useTranslation();
  const id = chosen.id.toString();
  const order = chosen.order;
  const paper = { w: settings.paperWidth * PX_PER_MM * scale, h: settings.paperHeight * PX_PER_MM * scale };
  const nothingToPrint = validity.kind === "invalid" && label.kind !== "ready";

  return (
    <Stack
      position="relative"
      gap="3"
      align="center"
      p="3"
      id={resiDomId(id)}
      scrollMarginTop="page"
      borderRadius="l3"
      outlineWidth={active ? "2px" : "0"}
      outlineStyle="solid"
      outlineColor="brand.solid"
      css={FLASH_ON_LANDING}
      data-testid={`print-receipts-row-${id}`}
      data-active={active ? "true" : undefined}
      data-checked={checked ? "true" : "false"}
      data-group={group}
    >
      {/* THE TICK, IN THE CORNER — the same as its row's. */}
      {order && (
        <Checkbox.Root
          position="absolute"
          top="3"
          left="3"
          size="md"
          checked={checked}
          onCheckedChange={(e) => onCheck(e.checked === true)}
          data-testid={`print-receipts-paper-check-${id}`}
        >
          <Checkbox.HiddenInput aria-label={t("printReceipts.nav.checkOne", { id })} />
          <Checkbox.Control bg={checked ? undefined : "bg"} />
        </Checkbox.Root>
      )}

      {/* THE MARKER — its number, the resi, its courier, its status, a green check once printed; under it its Order ID and
          its label in words (owner: *"kasih order id di preview"*, *"label dan tanpa label kasih saja keterangannya di
          preview"*). */}
      <Flex align="center" justify="center" gap="2" wrap="wrap" minW="0" px="8" data-testid={`print-receipts-awb-${id}`}>
        <IndexBadge n={n} active={active} testId={`print-receipts-number-${id}`} />
        {/* THE RESI, A PILL — what the label is found by, the first thing read over it (owner: *"awb di previewnya buat
            lebih kelihatan, jadikan pill mungkin?"*). */}
        {order?.receiptCode ? (
          <ResiPill testId={`print-receipts-awb-pill-${id}`}>
            <CopyText
              value={order.receiptCode}
              display={
                <Box as="span" fontWeight="bold" fontSize="md">
                  {order.receiptCode}
                </Box>
              }
              mono
              fontSize="md"
              testId={`print-receipts-awb-code-${id}`}
            />
          </ResiPill>
        ) : (
          <Text fontSize="sm" color="fg.muted">
            {t("printReceipts.nav.noAwb")}
          </Text>
        )}
        {order && order.shipmentChannelId > 0n && <OrderCourierBadge channelId={order.shipmentChannelId} />}
        {order && step !== undefined && <StatusBadge status={step} testId={`print-receipts-paper-step-${id}`} />}
        {group === "printed" && printedAt !== undefined && (
          <PrintedCheck at={printedAt} testId={`print-receipts-paper-printed-${id}`} />
        )}
      </Flex>
      {order && (
        <Flex align="center" justify="center" gap="3" wrap="wrap" minW="0" px="8" fontSize="xs" mt="-1.5">
          {order.orderExternalRefId && (
            <Flex align="center" gap="1" data-testid={`print-receipts-order-id-${id}`}>
              <Text color="fg.muted">{t("printReceipts.preview.orderId")}</Text>
              <CopyText value={order.orderExternalRefId} fontSize="xs" testId={`print-receipts-order-id-code-${id}`} />
            </Flex>
          )}
          <Flex
            align="center"
            gap="1"
            color={validity.kind === "invalid" ? "error.fg" : "fg.muted"}
            data-testid={`print-receipts-paper-label-${id}`}
          >
            <LabelIcon validity={validity} label={label} />
            <Text>
              {validity.kind === "invalid" && validity.reason === "awb"
                ? t("printReceipts.preview.invalid.awb")
                : labelLineOf(t, validity, label)}
            </Text>
          </Flex>
        </Flex>
      )}

      {!order ? (
        <ReadState chosen={chosen} />
      ) : (
        <Flex gap="card" wrap="wrap" justify="center" align="flex-start" opacity={checked ? 1 : 0.4} transition="opacity 0.15s">
          {label.kind === "ready" ? (
            label.pages.map((page, i) => (
              <Stack key={i} gap="1" align="center" flexShrink={0}>
                <Box bg="white" boxShadow="sm" borderRadius="xs" overflow="hidden">
                  <Box style={{ zoom: scale }}>
                    <ResiPaper
                      page={page}
                      settings={settings}
                      lines={lines}
                      first={i === 0}
                      testId={`print-receipts-paper-${id}-${i + 1}`}
                    />
                  </Box>
                </Box>
                {label.pages.length > 1 && (
                  <Text fontSize="xs" color="fg.muted">
                    {t("printReceipts.preview.page", { n: i + 1, total: label.pages.length })}
                  </Text>
                )}
              </Stack>
            ))
          ) : nothingToPrint && validity.kind === "invalid" ? (
            // IN THE PAPER'S PLACE, WHY THERE IS NOTHING TO PRINT — a label not attached is the seller's to fix.
            <Flex
              direction="column"
              align="center"
              justify="center"
              gap="2"
              w={`${paper.w}px`}
              maxW="100%"
              h={`${paper.h}px`}
              px="card"
              textAlign="center"
              borderWidth="1px"
              borderStyle="dashed"
              borderColor={validity.reason === "noLabel" ? "warning.emphasized" : "error.emphasized"}
              borderRadius="xs"
              bg={validity.reason === "noLabel" ? "warning.subtle" : "error.subtle"}
              color={validity.reason === "noLabel" ? "warning.fg" : "error.fg"}
              data-testid={validity.reason === "noLabel" ? `print-receipts-missing-${id}` : `print-receipts-unreadable-${id}`}
              data-reason={validity.reason}
            >
              <Icon as={validity.reason === "noLabel" ? FileX : TriangleAlert} boxSize="6" />
              <Text fontSize="sm">{t(`printReceipts.preview.invalid.${validity.reason}`)}</Text>
            </Flex>
          ) : (
            <Skeleton w={`${paper.w}px`} h={`${paper.h}px`} borderRadius="xs" data-testid={`print-receipts-paper-loading-${id}`} />
          )}
        </Flex>
      )}
    </Stack>
  );
}

/** An order whose read is on its way, or failed — not this warehouse's, or no such order. */
function ReadState({ chosen }: { chosen: Chosen }) {
  const { t } = useTranslation();

  if (chosen.loading) {
    return (
      <Text fontSize="sm" color="fg.muted">
        {t("printReceipts.list.loading")}
      </Text>
    );
  }

  return (
    <Text fontSize="sm" color="error.fg" data-testid={`print-receipts-read-error-${chosen.id}`}>
      {chosen.error ? rpcError(chosen.error) : t("printReceipts.list.notFound")}
    </Text>
  );
}
