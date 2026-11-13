import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, CloseButton, Dialog, Flex, HStack, Icon, Portal, Span, Stack, Table, Text } from "@chakra-ui/react";
import { CircleCheck } from "lucide-react";

import { PlacedKind, type PlacedLine, type RestockItem } from "../../gen/warehouse/stock/v1/restock_pb";
import { useProductsByIds } from "../products/queries";
import { LineSupplier, useLineSuppliers } from "../restock/LineSupplier";
import { ProductListItem } from "../../components/products/ProductListItem";
import { useIsMobile } from "../../layouts/shell";
import { formatRupiah } from "../../lib/money";

const LIGHTS_UP = { _hover: { "& > td": { bg: "bg.muted" } } } as const;

const KIND: Record<PlacedKind, { palette: string; key: string }> = {
  [PlacedKind.UNSPECIFIED]: { palette: "gray", key: "good" },
  [PlacedKind.GOOD]: { palette: "success", key: "good" },
  [PlacedKind.BROKEN]: { palette: "error", key: "broken" },
  [PlacedKind.LOST]: { palette: "warning", key: "lost" },
};

const sumOf = (lines: PlacedLine[], kind: PlacedKind) =>
  lines.filter((p) => p.kind === kind).reduce((a, p) => a + p.count, 0n);
const digits = (n: bigint) => n.toLocaleString("id-ID");

/** What one unit of the line cost, frozen at the placement — price + shipping + extra shipping, each rounded down. */
const landed = (i: RestockItem) => (i.unitPrice ?? 0n) + (i.unitShippingCost ?? 0n) + (i.unitAdditionalShippingCost ?? 0n);

// PRODUK — the restock's lines, the Produk section of both restock pages (tampilan-ikut-layar-yang-ada). Per line: the
// product, how many, and — once approved — where they went, good, broken and lost (Penempatan Rak). `priced` is the
// selling team's page: the supplier, the money and the frozen unit cost. The warehouse reads the box, never its price.
//
// Before the placement the Penempatan column reads "—" — not placed yet, never a 0.
export function RestockLines({
  items,
  placements,
  approved,
  priced,
  teamId,
}: {
  items: RestockItem[];
  placements: PlacedLine[];
  approved: boolean;
  priced: boolean;
  /** The READING team — whose lookups name the products and suppliers. */
  teamId: bigint | undefined;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const products = useProductsByIds({ teamId, productIds: useMemo(() => items.map((i) => i.skuId), [items]) }).data;
  // The supplier AND the store it was bought from (restock_flow.md: `supplier_channel_id`, unset = offline).
  const { suppliers, channels } = useLineSuppliers(
    priced ? teamId : undefined,
    items.map((i) => ({ supplierId: i.supplierId, supplierChannelId: i.supplierChannelId ?? 0n })),
  );

  const placedOf = (i: RestockItem) => placements.filter((p) => p.itemId === i.id);
  const product = (i: RestockItem) => {
    const p = products?.get(i.skuId.toString());
    return {
      id: i.skuId,
      productCode: p?.productCode,
      name: p?.name ?? t("stock.restockList.productRef", { id: i.skuId.toString() }),
      defaultImageUrl: p?.defaultImageUrl,
      defaultImageThumbnailUrl: p?.defaultImageThumbnailUrl,
    };
  };
  const unitPrice = (i: RestockItem) => i.unitPrice ?? (i.count > 0n ? i.total / i.count : 0n);
  const supplier = (i: RestockItem) => (
    <LineSupplier
      supplierId={i.supplierId}
      supplierChannelId={i.supplierChannelId ?? 0n}
      suppliers={suppliers}
      channels={channels}
      testId={`restock-detail-supplier-${i.id}`}
    />
  );

  if (isMobile) {
    // A PHONE READS EACH LINE AS A BLOCK — the product at full width, the arithmetic as a line, then where it went.
    return (
      <Stack gap="3" data-testid="restock-detail-items">
        {items.map((i) => (
          <Stack key={i.id.toString()} gap="2" borderWidth="1px" borderRadius="md" p="3" data-testid={`restock-detail-item-${i.id}`}>
            <ProductListItem product={product(i)} />
            {priced && supplier(i)}
            <Flex justify="space-between" gap="2" fontSize="sm">
              <Text color="fg.muted">
                {priced
                  ? `${digits(i.count)} × ${formatRupiah(unitPrice(i))}`
                  : t("stock.restockDetail.lines.units", { count: Number(i.count) })}
              </Text>
              {priced && (
                <Text fontWeight="bold" whiteSpace="nowrap">
                  {formatRupiah(i.total)}
                </Text>
              )}
            </Flex>
            {approved && <PlacementCell item={i} lines={placedOf(i)} name={product(i).name} />}
            {priced && approved && (
              <Text fontSize="sm" color="fg.muted" data-testid={`restock-detail-landed-${i.id}`}>
                {t("stock.restockDetail.lines.landed")} {formatRupiah(landed(i))}
              </Text>
            )}
          </Stack>
        ))}
      </Stack>
    );
  }

  return (
    <Table.ScrollArea>
      <Table.Root size="sm" data-testid="restock-detail-items">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("stock.restockDetail.lines.product")}</Table.ColumnHeader>
            {priced && <Table.ColumnHeader>{t("stock.restockDetail.lines.supplier")}</Table.ColumnHeader>}
            <Table.ColumnHeader textAlign="end">{t("stock.restockDetail.lines.count")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("stock.restockDetail.lines.placement")}</Table.ColumnHeader>
            {priced && <Table.ColumnHeader textAlign="end">{t("stock.restockDetail.lines.unitPrice")}</Table.ColumnHeader>}
            {priced && <Table.ColumnHeader textAlign="end">{t("stock.restockDetail.lines.total")}</Table.ColumnHeader>}
            {priced && approved && (
              <Table.ColumnHeader textAlign="end">{t("stock.restockDetail.lines.landed")}</Table.ColumnHeader>
            )}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {items.map((i) => (
            <Table.Row key={i.id.toString()} css={LIGHTS_UP} data-testid={`restock-detail-item-${i.id}`}>
              <Table.Cell minW="64">
                <ProductListItem product={product(i)} />
              </Table.Cell>
              {priced && <Table.Cell minW="40">{supplier(i)}</Table.Cell>}
              <Table.Cell textAlign="end">{digits(i.count)}</Table.Cell>
              <Table.Cell>
                {approved ? (
                  <PlacementCell item={i} lines={placedOf(i)} name={product(i).name} />
                ) : (
                  <Text
                    color="fg.muted"
                    title={t("stock.restockDetail.lines.notPlaced")}
                    data-testid={`restock-detail-placement-${i.id}`}
                  >
                    —
                  </Text>
                )}
              </Table.Cell>
              {priced && <Table.Cell textAlign="end">{formatRupiah(unitPrice(i))}</Table.Cell>}
              {priced && <Table.Cell textAlign="end">{formatRupiah(i.total)}</Table.Cell>}
              {priced && approved && (
                // One fact read twice: the frozen cost per unit, and what it is made of.
                <Table.Cell textAlign="end" data-testid={`restock-detail-landed-${i.id}`}>
                  <Stack gap="0" align="end">
                    <Text fontWeight="bold">{formatRupiah(landed(i))}</Text>
                    <Text fontSize="xs" color="fg.muted" whiteSpace="nowrap">
                      {digits(i.unitPrice ?? 0n)} + {digits(i.unitShippingCost ?? 0n)} +{" "}
                      {digits(i.unitAdditionalShippingCost ?? 0n)}
                    </Text>
                  </Stack>
                </Table.Cell>
              )}
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Table.ScrollArea>
  );
}

// PENEMPATAN — where a line went, ONE CELL: the good units, then what went wrong as its tone's badge. A button: it opens
// the line's placements, rack by rack, in a dialog.
function PlacementCell({ item, lines, name }: { item: RestockItem; lines: PlacedLine[]; name: string }) {
  const { t } = useTranslation();
  const good = sumOf(lines, PlacedKind.GOOD);
  const broken = sumOf(lines, PlacedKind.BROKEN);
  const lost = sumOf(lines, PlacedKind.LOST);
  const clean = broken === 0n && lost === 0n;

  return (
    <Dialog.Root size="sm" lazyMount unmountOnExit>
      <Dialog.Trigger asChild>
        <Button
          variant="plain"
          size="xs"
          h="auto"
          px="0"
          fontWeight="normal"
          alignSelf="start"
          aria-label={t("stock.restockDetail.lines.placementOpen", { name })}
          data-testid={`restock-detail-placement-${item.id}`}
        >
          {clean ? (
            <HStack gap="1" color="success.fg">
              <Icon as={CircleCheck} boxSize="4" />
              {t("stock.restockDetail.lines.allGood", { count: digits(good) })}
            </HStack>
          ) : (
            <HStack gap="1.5" wrap="wrap">
              <Text as="span" textDecoration="underline" textDecorationStyle="dotted">
                {t("stock.placedKind.good")} {digits(good)}
              </Text>
              {broken > 0n && (
                <Badge colorPalette="error" size="sm">
                  {t("stock.placedKind.broken")} {digits(broken)}
                </Badge>
              )}
              {lost > 0n && (
                <Badge colorPalette="warning" size="sm">
                  {t("stock.placedKind.lost")} {digits(lost)}
                </Badge>
              )}
            </HStack>
          )}
        </Button>
      </Dialog.Trigger>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid={`restock-detail-placement-${item.id}-dialog`}>
            <Dialog.Header>
              <Stack gap="0.5" minW="0">
                <Dialog.Title>{t("stock.restockDetail.lines.placement")}</Dialog.Title>
                <Text fontSize="sm" color="fg.muted" truncate>
                  {name} · {t("stock.restockDetail.lines.units", { count: Number(item.count) })}
                </Text>
              </Stack>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
            <Dialog.Body pb="6">
              <Stack gap="2" fontSize="sm">
                {lines.map((p, n) => (
                  <Stack
                    key={n}
                    gap="0.5"
                    borderBottomWidth={n < lines.length - 1 ? "1px" : undefined}
                    pb="2"
                    data-testid={`restock-placed-${item.id}-${n}`}
                  >
                    <Flex justify="space-between" gap="3" align="center">
                      <HStack gap="2">
                        <Badge colorPalette={KIND[p.kind].palette}>{t(`stock.placedKind.${KIND[p.kind].key}`)}</Badge>
                        <Span color="fg.muted">
                          {p.rackName
                            ? t("stock.restockDetail.lines.onRack", { rack: p.rackName })
                            : t("stock.restockDetail.lines.noRack")}
                        </Span>
                      </HStack>
                      <Text fontWeight="bold">{digits(p.count)}</Text>
                    </Flex>
                    {p.notes && (
                      <Text fontSize="xs" color="fg.muted" whiteSpace="pre-wrap" wordBreak="break-word">
                        {p.notes}
                      </Text>
                    )}
                  </Stack>
                ))}
              </Stack>
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
