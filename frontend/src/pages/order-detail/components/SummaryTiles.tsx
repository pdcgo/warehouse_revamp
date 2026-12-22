import type { ReactNode } from "react";
import { Badge, Box, Flex, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import {
  formatMarginPct,
  orderMargin,
  orderMarginPct,
  orderSpend,
} from "../../../features/orders/margin";
import { formatRupiah, type Rupiah, rupiahNumber } from "../../../lib/money";
import { CopyText } from "../../../components/chrome/CopyText";

// FOUR NUMBERS TO LAND ON — "is this order OK" before any scrolling.
//
// The page below is the working: the lines, the perincian, the journey. These tiles are its answer,
// set big and first so the eye has somewhere to land. The perincian stays as the derivation; this does
// not replace it, it summarises it.
//
// ⚠ THE SAME ARITHMETIC AS THE PERINCIAN AND THE LIST — `features/orders/margin.ts`, so a tile and the
// panel under it (and the list row that led here) cannot disagree about the same order.
//
// ⚠ EVERY FIGURE IS COPYABLE, AS A PLAIN NUMBER (owner: *"yang di atas belum copyable seperti total MP
// dsb"*). It shows as rupiah and copies as digits — "245000", not "Rp 245.000" — because the paste goes
// into a spreadsheet or a marketplace's own form, where the formatted string arrives as text.
//
// ⚠ ONLY THE MARGIN TILE IS COLOURED, and in its ROLE: success above zero, error below. A loss-making
// order is the one somebody must not read past; the other three are facts, and painting them would make
// the one that matters just another coloured box.
export function SummaryTiles({
  sale,
  buyerPaid,
  productCost,
  fees,
  itemCount,
}: {
  /**
   * The order's Harga jual — `orderSale(order)`: the marketplace's subtotal when the order carries its breakdown, else
   * what the buyer paid. A double frozen exact at placement (selling 00041). 0 = not recorded.
   */
  sale: number;
  /** What the buyer paid — `orderBuyerPaid(order)`, only for an order carrying its breakdown; `undefined` = today's tile. */
  buyerPaid?: number;
  /** Σ line cost; 0 when any line's cost is unknown — the tiles then refuse, like the panel. */
  productCost: number;
  /** The frozen warehouse fee, or `null` when never priced — the totals then refuse. */
  fees: number | null;
  itemCount: number;
}) {
  const { t } = useTranslation();

  const spend = orderSpend(productCost, fees ?? 0, productCost > 0 && fees !== null);
  const margin = orderMargin(sale, spend);
  const pct = formatMarginPct(orderMarginPct(sale, spend));
  const tone = margin === null ? undefined : margin < 0 ? "error" : "success";

  return (
    <SimpleGrid minChildWidth="10rem" gap="card" data-testid="summary-tiles">
      <Tile label={t("orderDetail.money.platformTotal")} testId="tile-mp">
        {sale > 0 ? <Amount value={sale} /> : "—"}
        {/* What the buyer paid, a smaller muted line under the Harga jual of an order carrying its breakdown (#498). */}
        {buyerPaid !== undefined && (
          <Text fontSize="xs" fontWeight="normal" color="fg.muted" whiteSpace="normal" data-testid="tile-buyer-paid">
            {t("orders.buyerPaidLine", { amount: formatRupiah(buyerPaid).replace(/\s/g, "\u00a0") })}
          </Text>
        )}
      </Tile>

      {/* Built on the order's own frozen fee — and refusing when there is none, rather than printing the goods
          alone as if fulfilling them had been free. */}
      <Tile label={t("orderDetail.money.systemTotal")} testId="tile-system">
        {spend === null ? "—" : <Amount value={spend} />}
      </Tile>

      <Tile label={t("orderDetail.money.margin")} tone={tone} testId="tile-margin">
        <Flex gap="2" align="center" wrap="wrap">
          {margin === null ? "—" : <Amount value={margin} />}
          {pct !== null && tone && (
            <Badge colorPalette={tone} variant="solid" size="sm">
              {pct}
            </Badge>
          )}
        </Flex>
      </Tile>

      <Tile label={t("orderDetail.tiles.items")} testId="tile-items">
        <CopyText
          value={String(itemCount)}
          display={t("orderDetail.tiles.pieces", { count: itemCount })}
          fontSize="lg"
        />
      </Tile>
    </SimpleGrid>
  );
}

function Tile({
  label,
  tone,
  mark,
  children,
  testId,
}: {
  label: string;
  /** The ⚠ of a figure that is partly invented. */
  mark?: ReactNode;
  /** A role palette — only the margin tile passes one. */
  tone?: string;
  children: ReactNode;
  testId: string;
}) {
  return (
    <Box
      borderWidth="1px"
      borderColor={tone ? `${tone}.muted` : "border"}
      bg={tone ? `${tone}.subtle` : "bg"}
      rounded="l2"
      p="card"
      data-testid={testId}
    >
      <Flex gap="1" align="center">
        <Text fontSize="xs" color={tone ? `${tone}.fg` : "fg.muted"} fontWeight="bold">
          {label}
        </Text>
        {mark}
      </Flex>
      <Box fontSize="lg" fontWeight="bold" mt="1" whiteSpace="nowrap">
        {children}
      </Box>
    </Box>
  );
}

/** A rupiah figure that shows formatted and copies as digits — the exact stored figure ("12666.99"), never rounded. */
function Amount({ value }: { value: Rupiah }) {
  return <CopyText value={String(rupiahNumber(value))} display={formatRupiah(value)} fontSize="lg" />;
}
