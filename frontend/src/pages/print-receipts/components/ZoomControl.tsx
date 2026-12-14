import { HStack, Icon, IconButton, Text } from "@chakra-ui/react";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { useTranslation } from "react-i18next";

/** The steps − and + walk through. */
export const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

/** `"fit"` — as wide as the preview holds, never past the paper's true size; else a step of ZOOM_LEVELS. */
export type Zoom = number | "fit";

// THE PREVIEW'S ZOOM (the-print-page-previews-each-label) — − and + step through the levels from where it is now; the
// last button goes back to fitting the preview, which is where every visit starts. The zoom is the screen's alone: the
// print is always the paper's true size.
export function ZoomControl({ zoom, fit, onZoom }: { zoom: Zoom; fit: number; onZoom: (zoom: Zoom) => void }) {
  const { t } = useTranslation();
  const value = zoom === "fit" ? fit : zoom;
  const down = [...ZOOM_LEVELS].reverse().find((level) => level < value - 0.001);
  const up = ZOOM_LEVELS.find((level) => level > value + 0.001);

  return (
    <HStack gap="1" data-testid="print-receipts-zoom">
      <IconButton
        size="xs"
        variant="ghost"
        aria-label={t("printReceipts.zoom.out")}
        title={t("printReceipts.zoom.out")}
        disabled={down === undefined}
        onClick={() => down !== undefined && onZoom(down)}
        data-testid="print-receipts-zoom-out"
      >
        <Icon as={ZoomOut} boxSize="4" />
      </IconButton>
      <Text fontSize="sm" minW="10" textAlign="center" fontVariantNumeric="tabular-nums" data-testid="print-receipts-zoom-value">
        {Math.round(value * 100)}%
      </Text>
      <IconButton
        size="xs"
        variant="ghost"
        aria-label={t("printReceipts.zoom.in")}
        title={t("printReceipts.zoom.in")}
        disabled={up === undefined}
        onClick={() => up !== undefined && onZoom(up)}
        data-testid="print-receipts-zoom-in"
      >
        <Icon as={ZoomIn} boxSize="4" />
      </IconButton>
      <IconButton
        size="xs"
        variant={zoom === "fit" ? "subtle" : "ghost"}
        aria-label={t("printReceipts.zoom.fit")}
        title={t("printReceipts.zoom.fit")}
        aria-pressed={zoom === "fit"}
        onClick={() => onZoom("fit")}
        data-testid="print-receipts-zoom-fit"
      >
        <Icon as={Maximize2} boxSize="4" />
      </IconButton>
    </HStack>
  );
}
