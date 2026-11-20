import { Card, Flex, HStack, Stack, Text, useBreakpointValue } from "@chakra-ui/react";

import type { StockSkuRow } from "../../../features/stock/queries";
import { SkuImage } from "./SkuImage";
import { SkuActions, SkuFigures, SkuName } from "./SkuParts";

// THE CARD VIEW — a masonry grid (owner, 2026-11-18: *"tetap pakai masonry grid, dan setiap card ada image produknya"*):
// the picture now sits in a FIXED 4:3 box (SkuImage), so a card varies in height by its title alone. The cards are dealt to the columns IN TURN, left to right, so the list still
// reads A–Z across a row — CSS `columns` would read it down each column instead.
//
//   ┌────────┐ ┌────────┐ ┌────────┐
//   │ [foto] │ │ [foto  │ │ [foto] │      1  2  3
//   │ Kaos…  │ │  tall] │ │ Minyak │      4  5  6
//   └────────┘ │ …      │ └────────┘
//   ┌────────┐ └────────┘ ┌────────┐
export function SkuMasonry({ rows }: { rows: StockSkuRow[] }) {
  // Small cards, many columns (owner: *"cardnya terlalu besar, perkecil tambah grid col nya"*).
  // `ssr: false` reads the width on the FIRST render. Chakra's default paints the `base` count first and corrects it a
  // render later — on a desktop that was two giant cards overflowing the page for a frame before the grid.
  const columns = useBreakpointValue({ base: 2, md: 3, lg: 4, xl: 5, "2xl": 6 }, { ssr: false }) ?? 2;

  const dealt: StockSkuRow[][] = Array.from({ length: columns }, () => []);
  rows.forEach((row, i) => dealt[i % columns]!.push(row));

  return (
    <Flex gap="3" align="start" data-testid="stock-products-cards">
      {dealt.map((column, c) => (
        <Stack key={c} gap="3" flex="1" minW="0">
          {column.map((row) => (
            <SkuCard key={row.skuId.toString()} row={row} />
          ))}
        </Stack>
      ))}
    </Flex>
  );
}

function SkuCard({ row }: { row: StockSkuRow }) {
  const code = row.productCode;

  return (
    <Card.Root overflow="hidden" data-testid={`stock-card-${code}`}>
      <SkuImage key={row.imageUrl} src={row.imageUrl} alt={row.name} testId={`stock-card-image-${code}`} />

      {/* The title stands apart from what follows (owner: *"tambahkan gap verticalnya, antara title dan lainnya"*). */}
      <Card.Body gap="3" p="2.5">
        <HStack align="start" gap="1">
          <Stack gap="1.5" flex="1" minW="0" fontSize="sm">
            <SkuName row={row} />
            <Text fontSize="xs" color="fg.muted" truncate>
              {code} · <span data-testid={`stock-owner-${code}`}>{row.ownerName}</span>
            </Text>
          </Stack>
          <SkuActions row={row} />
        </HStack>
        <SkuFigures row={row} compact />
      </Card.Body>
    </Card.Root>
  );
}
