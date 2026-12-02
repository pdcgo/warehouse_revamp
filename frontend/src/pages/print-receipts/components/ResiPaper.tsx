import { Box, Flex, Image } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import type { LabelPage } from "../labelFile";
import type { ResiSettings } from "../settings";
import { SKU_MM, labelFitOf, skuRowsOf } from "../settings";
import { UnboxingWarning } from "./UnboxingWarning";

/** One of the order's lines, as the SKU list prints it. */
export interface ResiLine {
  productCode: string;
  name: string;
  quantity: number;
}

// ONE PAPER, AT ITS TRUE SIZE IN MM (the-print-page-previews-each-label) — the same element is the screen's preview
// (zoomed around it) and the printed page (one paper a page, PaperPrintStyles), so what is looked at is what prints.
//
//   ┌ paper (100 × 150 mm) ──────┐
//   │ ┌ the label ─────────────┐ │   the seller's label page, as wide as the paper, cut under its last inked row;
//   │ │                        │ │   smaller, centred, when it would not leave room for what follows
//   │ └────────────────────────┘ │
//   │  KPH-M  Kaos Polos …   ×2  │   the SKU list — the order's lines, on the label's first page only
//   │                            │
//   ├ WARNING !!! ───────────────┤   the warning, edge to edge on the paper's very foot — on every page
//   └────────────────────────────┘
export function ResiPaper({
  page,
  settings: s,
  lines,
  first,
  testId,
}: {
  page: LabelPage;
  settings: ResiSettings;
  /** The order's lines — listed on the first page when the SKU list is on. */
  lines: ResiLine[];
  /** The label's first page — where the SKU list goes. */
  first: boolean;
  testId?: string;
}) {
  const skuRows = s.sku && first ? skuRowsOf(lines.length) : 0;
  const fit = labelFitOf(page, s, { skuRows, warning: s.warning });
  // The whole picture at that width — its blank foot hangs below the box and is cut by it.
  const pictureHeight = (fit.width * page.height) / page.width;

  return (
    <Flex
      className="resi-paper"
      direction="column"
      align="center"
      boxSizing="border-box"
      w={`${s.paperWidth}mm`}
      h={`${s.paperHeight}mm`}
      bg="#fff"
      color="#000"
      overflow="hidden"
      data-testid={testId}
      data-paper={`${s.paperWidth}x${s.paperHeight}`}
    >
      <Box w={`${fit.width}mm`} h={`${fit.height}mm`} overflow="hidden" flexShrink={0} data-testid={testId && `${testId}-label`}>
        <Image src={page.src} alt="" display="block" maxW="none" w={`${fit.width}mm`} h={`${pictureHeight}mm`} />
      </Box>

      {skuRows > 0 && <SkuList lines={lines} testId={testId && `${testId}-sku`} />}

      {s.warning && (
        <Box mt="auto" w="100%">
          <UnboxingWarning inverted={s.invert} />
        </Box>
      )}
    </Flex>
  );
}

// THE SKU LIST (the-sku-list-prints-under-the-label) — a row a line: the SKU in bold, the name cut to one line, how many.
// The marketplaces print the products with an empty SKU column; this is the code the warehouse's racks and scans know.
// Past SKU_MM.maxRows the rest are counted on one row, so a long order never pushes the warning off the paper.
function SkuList({ lines, testId }: { lines: ResiLine[]; testId?: string }) {
  const { t } = useTranslation();
  const shown = lines.length <= SKU_MM.maxRows ? lines : lines.slice(0, SKU_MM.maxRows);
  const more = lines.length - shown.length;
  const row = { h: `${SKU_MM.row}mm`, align: "center", gap: "2mm", fontSize: "7pt" } as const;

  return (
    <Box w="100%" px="3mm" mt={`${SKU_MM.gap}mm`} boxSizing="border-box" fontFamily="Arial, Helvetica, sans-serif" data-testid={testId}>
      {shown.map((line, i) => (
        <Flex
          key={i}
          {...row}
          borderTopWidth={i === 0 ? "0.3mm" : "0.2mm"}
          borderTopStyle="solid"
          borderTopColor={i === 0 ? "#000" : "#999"}
          data-testid={testId && `${testId}-row`}
        >
          <Box as="span" fontWeight="700" flexShrink={0} maxW="45%" truncate>
            {line.productCode}
          </Box>
          <Box as="span" flex="1" minW="0" truncate>
            {line.name}
          </Box>
          <Box as="span" fontWeight="700" flexShrink={0}>
            ×{line.quantity}
          </Box>
        </Flex>
      ))}
      {more > 0 && (
        <Flex {...row} borderTopWidth="0.2mm" borderTopStyle="solid" borderTopColor="#999" fontStyle="italic">
          {t("printReceipts.sku.more", { count: more })}
        </Flex>
      )}
    </Box>
  );
}
