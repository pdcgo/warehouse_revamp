import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Flex, HStack, Icon, Stack, Table, Text } from "@chakra-ui/react";
import { Banknote, Boxes, CircleCheck, Package } from "lucide-react";

import { ImagePreview, type PreviewTarget } from "../../../components/feedback/ImagePreview";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { BoxStatCards } from "../../../features/inventory/BoxStatCards";
import { CountPill } from "../../../features/inventory/LineOutcome";
import { SummaryCard, SummaryStrip, tallWhenOdd } from "../../../features/orders/SummaryCard";
import { useProductsByIds } from "../../../features/products/queries";
import { useRackCodes } from "../../../features/racks/queries";
import type { InboundLine, InboundParcel } from "../../../features/restockResolution/resolutions";
import { goodOf, shortOf, unitsOf, valueOf } from "../../../features/restockResolution/resolutions";
import { useIsMobile } from "../../../layouts/shell";
import { formatRupiahNumber } from "../../../lib/money";

// WHAT IS IN THE RESHIPPING, as each side's own detail draws its goods:
//
//   the warehouse      its restock page's (LinesCard): the box in five cards, then
//                      Produk · Dikirim · Datang · Baik · Rusak · Kurang · Penempatan (once counted in)
//   the selling team   its custom shipment page's (ParcelLines): Produk · Jumlah · Nilai as cards, then
//                      Produk · Jumlah · Penyesuaian (once counted in) · Harga satuan · Nilai — its own price, which
//                      values the stock and moves no money
//
// The warehouse is answered no price, and draws none (a-warehouse-sees-no-seller-money). On a phone each line is a block.
export function ReshippingLines({ parcel, side }: { parcel: InboundParcel; side: "selling" | "warehouse" }) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const warehouse = side === "warehouse";
  const counted = parcel.status === "RECEIVED";
  const { lines } = parcel;

  const racks = useRackCodes({ warehouseId: parcel.warehouseId, enabled: warehouse && counted });
  const covers = useProductsByIds({
    teamId: warehouse ? parcel.warehouseId : parcel.teamId,
    productIds: useMemo(() => lines.map((line) => line.productId), [lines]),
  });
  // ONE preview for the page — whichever product's picture was clicked.
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  const productOf = (line: InboundLine) => {
    const cover = covers.data?.get(line.productId.toString());
    const src = cover?.defaultImageUrl || cover?.defaultImageThumbnailUrl || "";

    return (
      <ProductListItem
        product={{
          id: line.productId,
          productCode: line.productCode,
          name: line.name,
          defaultImageUrl: cover?.defaultImageUrl,
          defaultImageThumbnailUrl: cover?.defaultImageThumbnailUrl,
        }}
        productCodeCopyable
        onImageClick={src ? () => setPreview({ src, title: line.name, caption: line.productCode }) : undefined}
      />
    );
  };
  // Where the line's good units went — one rack a line; none when no unit came good.
  const placeOf = (line: InboundLine) =>
    line.rackId > 0n ? (
      <CountPill
        label={racks.data?.[line.rackId.toString()] ?? t("restock.detail.rackUnknown")}
        figure={goodOf(line)}
        palette="success"
        bold
        testId={`inbound-rack-${line.productId}`}
        figureTestId={`inbound-rack-${line.productId}-count`}
      />
    ) : (
      <Text color="fg.muted">—</Text>
    );

  return (
    <Stack gap="card" minW="0" data-testid="inbound-lines-card">
      {warehouse ? (
        <BoxStatCards
          prefix="inbound"
          percentLines
          small={isMobile}
          counted={counted}
          products={lines.length}
          ordered={unitsOf(parcel)}
          received={sum(lines, (line) => line.received ?? 0n)}
          good={sum(lines, goodOf)}
          broken={sum(lines, (line) => line.broken ?? 0n)}
          missing={sum(lines, shortOf)}
          orderedLine={t("warehouseTransfer.detail.statSent", { count: Number(unitsOf(parcel)) })}
          shareLine={(share, count) => t("restockResolution.inbound.shareOfSent", { share, count })}
        />
      ) : (
        <SummaryStrip testId="inbound-stats">
          <SummaryCard
            emphasis
            large
            small={isMobile}
            tall={tallWhenOdd(3, isMobile)}
            icon={Package}
            label={t("customShipment.detail.statProducts")}
            value={lines.length.toString()}
            testId="inbound-stat-products"
          />
          <SummaryCard
            large
            small={isMobile}
            icon={Boxes}
            label={t("customShipment.table.qty")}
            value={unitsOf(parcel).toString()}
            unit={t("restock.stat.pcs")}
            testId="inbound-stat-units"
          />
          <SummaryCard
            large
            small={isMobile}
            icon={Banknote}
            label={t("warehouseTransfer.detail.statValue")}
            value={formatRupiahNumber(valueOf(parcel))}
            testId="inbound-total"
          />
        </SummaryStrip>
      )}

      {!warehouse && (
        <Text fontSize="sm" color="fg.muted" data-testid="inbound-price-hint">
          {t("restockResolution.inbound.priceHint")}
        </Text>
      )}

      {isMobile ? (
        <Stack gap="3" data-testid="inbound-lines">
          {lines.map((line) => (
            <Stack key={line.id.toString()} gap="2" borderWidth="1px" borderRadius="md" p="3" data-testid={`inbound-line-${line.productId}`}>
              {productOf(line)}
              {!warehouse && (
                <Flex justify="space-between" gap="2" fontSize="sm">
                  <Text color="fg.muted">
                    {line.count.toString()} × {formatRupiahNumber(line.priceUnit ?? 0)}
                  </Text>
                  <Text fontWeight="bold" whiteSpace="nowrap">
                    {formatRupiahNumber(worthOf(line))}
                  </Text>
                </Flex>
              )}
              {(warehouse || counted) && <Counts line={line} counted={counted} sent={warehouse} />}
              {warehouse && counted && (
                <Flex align="center" gap="2" wrap="wrap">
                  <Text fontSize="xs" color="fg.muted">
                    {t("restock.detail.placement")}
                  </Text>
                  {placeOf(line)}
                </Flex>
              )}
            </Stack>
          ))}
        </Stack>
      ) : (
        <Table.ScrollArea>
          <Table.Root size="sm" data-testid="inbound-lines">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t("restock.detail.product")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">
                  {warehouse ? t("restockResolution.inbound.sentHeader") : t("customShipment.table.qty")}
                </Table.ColumnHeader>
                {warehouse ? (
                  <>
                    <Table.ColumnHeader textAlign="end">{t("restock.detail.received")}</Table.ColumnHeader>
                    <Table.ColumnHeader textAlign="end">{t("restock.detail.good")}</Table.ColumnHeader>
                    <Table.ColumnHeader textAlign="end">{t("restock.problem.broken")}</Table.ColumnHeader>
                    <Table.ColumnHeader textAlign="end">{t("restock.problem.missing")}</Table.ColumnHeader>
                    {counted && <Table.ColumnHeader>{t("restock.detail.placement")}</Table.ColumnHeader>}
                  </>
                ) : (
                  <>
                    {counted && <Table.ColumnHeader>{t("restock.detail.adjustment")}</Table.ColumnHeader>}
                    <Table.ColumnHeader textAlign="end">{t("restock.detail.unitPrice")}</Table.ColumnHeader>
                    <Table.ColumnHeader textAlign="end">{t("customShipment.table.value")}</Table.ColumnHeader>
                  </>
                )}
              </Table.Row>
            </Table.Header>
            {/* The last row draws no line under it — the table ends with the card. */}
            <Table.Body css={{ "& > tr:last-of-type > td": { borderBottomWidth: "0" } }}>
              {lines.map((line) => (
                <Table.Row key={line.id.toString()} data-testid={`inbound-line-${line.productId}`}>
                  <Table.Cell>{productOf(line)}</Table.Cell>
                  <Table.Cell textAlign="end">{line.count.toString()}</Table.Cell>
                  {warehouse ? (
                    <>
                      <CountCell counted={counted} value={line.received ?? 0n} bold={line.received !== line.count} testId={`inbound-received-${line.productId}`} />
                      <CountCell counted={counted} value={goodOf(line)} testId={`inbound-good-${line.productId}`} />
                      <CountCell counted={counted} value={line.broken ?? 0n} problem testId={`inbound-broken-${line.productId}`} />
                      <CountCell counted={counted} value={shortOf(line)} problem testId={`inbound-shortcount-${line.productId}`} />
                      {counted && <Table.Cell>{placeOf(line)}</Table.Cell>}
                    </>
                  ) : (
                    <>
                      {counted && (
                        <Table.Cell>
                          <Adjustment line={line} />
                        </Table.Cell>
                      )}
                      <Table.Cell textAlign="end" whiteSpace="nowrap">
                        {formatRupiahNumber(line.priceUnit ?? 0)}
                      </Table.Cell>
                      <Table.Cell textAlign="end" whiteSpace="nowrap">
                        {formatRupiahNumber(worthOf(line))}
                      </Table.Cell>
                    </>
                  )}
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        </Table.ScrollArea>
      )}

      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </Stack>
  );
}

const sum = (lines: InboundLine[], of: (line: InboundLine) => bigint): bigint => lines.reduce((total, line) => total + of(line), 0n);

/** The line at the seller's price. */
const worthOf = (line: InboundLine): number => (line.priceUnit ?? 0) * Number(line.count);

// A counted figure, as the restock's lines draw theirs: a dash until the box is counted in, and for a problem that is none.
function CountCell({
  counted,
  value,
  bold = false,
  problem = false,
  testId,
}: {
  counted: boolean;
  value: bigint;
  bold?: boolean;
  problem?: boolean;
  testId: string;
}) {
  const none = !counted || (problem && value === 0n);

  return (
    <Table.Cell textAlign="end" color={none ? "fg.muted" : problem ? "error.fg" : undefined} data-testid={testId}>
      <Text as="span" fontWeight={!none && (bold || problem) ? "semibold" : "normal"}>
        {none ? "—" : value.toString()}
      </Text>
    </Table.Cell>
  );
}

// WHAT THE BOX HELD, IN ONE CELL — the selling restock page's Penyesuaian (the-count-is-one-adjustment-column): *Sesuai*, or
// the good units and what went wrong.
function Adjustment({ line }: { line: InboundLine }) {
  const { t } = useTranslation();
  const broken = line.broken ?? 0n;
  const short = shortOf(line);

  return (
    <HStack gap="1.5" wrap="wrap" data-testid={`inbound-adjustment-${line.productId}`}>
      {broken === 0n && short === 0n ? (
        <HStack gap="1" color="success.fg">
          <Icon as={CircleCheck} boxSize="4" />
          {t("restock.detail.asOrdered")}
        </HStack>
      ) : (
        <>
          <Text as="span">{t("restock.detail.goodShort", { count: goodOf(line).toString() })}</Text>
          {broken > 0n && (
            <Badge colorPalette="error">
              {t("restock.problem.broken")} {broken.toString()}
            </Badge>
          )}
          {short > 0n && (
            <Badge colorPalette="warning">
              {t("restock.problem.missing")} {short.toString()}
            </Badge>
          )}
        </>
      )}
    </HStack>
  );
}

// A PHONE'S COUNTS ARE PILLS (a-phones-counts-are-pills) — what was sent, then what came of it once counted. The seller's
// block says what was sent in its price line (2 × Rp 65.000), so its pills start at what came.
function Counts({ line, counted, sent }: { line: InboundLine; counted: boolean; sent: boolean }) {
  const { t } = useTranslation();
  const pid = line.productId;
  const pill = (key: string, label: ReactNode, figure: bigint, palette: "gray" | "success" | "error" | "warning", tinted = false) => (
    <CountPill
      key={key}
      label={label}
      figure={figure}
      palette={palette}
      tinted={tinted}
      testId={`inbound-${key}-${pid}-pill`}
      figureTestId={`inbound-${key}-${pid}`}
    />
  );
  const broken = line.broken ?? 0n;
  const short = shortOf(line);

  return (
    <Flex gap="1.5" wrap="wrap">
      {sent && pill("sent", t("restockResolution.inbound.sentHeader"), line.count, "gray")}
      {counted && (
        <>
          {pill("received", t("restock.detail.received"), line.received ?? 0n, "gray")}
          {pill("good", t("restock.detail.good"), goodOf(line), "success")}
          {broken > 0n && pill("broken", t("restock.problem.broken"), broken, "error", true)}
          {short > 0n && pill("shortcount", t("restock.problem.missing"), short, "warning", true)}
        </>
      )}
    </Flex>
  );
}
