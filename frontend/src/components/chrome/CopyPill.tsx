import type { ElementType } from "react";
import { useTranslation } from "react-i18next";
import { Flex, HStack, Icon } from "@chakra-ui/react";
import { ReceiptText, ScanBarcode } from "lucide-react";

import { CopyText } from "./CopyText";
import { IconHint } from "../feedback/IconHint";
import { useIsMobile } from "../../layouts/shell";

export const description =
  "A reference to copy, as a small OUTLINED pill in a tone of its own (its border and its words, no ground) — its icon (what it is, in the icon's tooltip) then the value, copied on a click; a size up on a phone. `ReferencePills` draws a record's order id and resi this way, under its detail page's title.";

/**
 * A REFERENCE AS A PILL (owner, 2026-12-21, a-detail-shows-its-references-as-pills) — its icon, then the value, OUTLINED in
 * a categorical tone (never the primary): the border and the words take the tone, no ground (owner, 2026-12-21): what it is, the icon says and its tooltip names. A click copies
 * (CopyText), never reaching what the pill sits in. `lg` — a phone's, a size up for a thumb.
 */
export function CopyPill({
  icon,
  label,
  value,
  mono = false,
  colorPalette = "gray",
  size = "md",
  testId,
}: {
  /** What the value is, as a lucide icon. */
  icon: ElementType;
  /** What the value is, in words — the icon's tooltip. */
  label: string;
  value: string;
  /** A code read character by character — a resi. */
  mono?: boolean;
  /** The pill's tone — a categorical hue, so two references side by side are told apart. */
  colorPalette?: string;
  size?: "md" | "lg";
  testId?: string;
}) {
  const lg = size === "lg";

  return (
    <Flex
      colorPalette={colorPalette}
      align="center"
      gap={lg ? "2" : "1.5"}
      minW="0"
      maxW="full"
      h={lg ? "9" : "7"}
      ps={lg ? "3" : "2.5"}
      pe={lg ? "1.5" : "1"}
      borderRadius="full"
      color="colorPalette.fg"
      borderWidth="1px"
      borderColor="colorPalette.emphasized"
      data-testid={testId}
    >
      <IconHint hint={label}>
        <Icon as={icon} boxSize={lg ? "4" : "3.5"} flexShrink={0} aria-label={label} />
      </IconHint>
      <CopyText value={value} mono={mono} fontSize={lg ? "md" : "sm"} maxW="full" testId={testId ? `${testId}-copy` : undefined} />
    </Flex>
  );
}

/**
 * A RECORD'S REFERENCES, UNDER ITS DETAIL PAGE'S TITLE AND OVER WHAT FOLLOWS (owner, 2026-12-21,
 * a-detail-shows-its-references-as-pills) — the order id (purple) and the resi (cyan), each only when there is one; nothing
 * at all when there is neither. A size up on a phone.
 *
 *   ←  Restok #1001  [Dalam Perjalanan]                                   [✎ Ubah] …
 *   (🧾 INV/2026/10/1001 ⧉) (▥ JNE0123456789 ⧉)
 *   ┌ Produk ─────────────────────────────────────────────────────────────────────┐
 */
export function ReferencePills({
  orderId = "",
  resi = "",
  orderTestId,
  resiTestId,
}: {
  orderId?: string;
  resi?: string;
  orderTestId?: string;
  resiTestId?: string;
}) {
  const { t } = useTranslation();
  const size = useIsMobile() ? "lg" : "md";
  const order = orderId.trim();
  const tracking = resi.trim();
  if (order === "" && tracking === "") return null;

  return (
    <HStack gap="2" wrap="wrap" minW="0" data-testid="reference-pills">
      {order !== "" && (
        <CopyPill
          icon={ReceiptText}
          label={t("restock.table.invoiceLabel")}
          value={order}
          colorPalette="purple"
          size={size}
          testId={orderTestId}
        />
      )}
      {tracking !== "" && (
        <CopyPill
          icon={ScanBarcode}
          label={t("restock.table.receiptLabel")}
          value={tracking}
          mono
          colorPalette="cyan"
          size={size}
          testId={resiTestId}
        />
      )}
    </HStack>
  );
}
