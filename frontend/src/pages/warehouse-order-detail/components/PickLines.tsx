import { useTranslation } from "react-i18next";
import { Flex, Stack, Table, Text } from "@chakra-ui/react";
import { Boxes, MapPin, Package } from "lucide-react";

import type { OrderItem } from "../../../gen/warehouse/selling/v1/order_pb";
import type { StockPickLocation } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { SectionEmpty } from "../../../components/chrome/DetailSection";
import type { PreviewTarget } from "../../../components/feedback/ImagePreview";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { CountPill } from "../../../features/inventory/LineOutcome";
import { SummaryCard, SummaryStrip, tallWhenOdd } from "../../../features/orders/SummaryCard";
import { RackStack } from "../../../features/picking/RackStack";
import { useIsMobile } from "../../../layouts/shell";

// WHAT GOES IN THE PARCEL, AND THE RACKS EACH LINE WAS TAKEN FROM — the Produk section's content, a parcel's lines
// (features/customShipment/ParcelLines) on an order:
//
//   [Produk 3] [Jumlah 4 pcs] [Rak diambil 2]
//   Produk (its picture, name, SKU) · Jumlah · Rak — a pill per rack, its units in the circle
//
// The racks are the take's own (StockPickLocations by the order's transaction —
// the-placement-page-reads-racks-by-transaction-id): EVERY rack, each with its quantity, in the order the take drained
// them, never one chosen on the reader's behalf (#135/#151); the unplaced pile by its name; none recorded said in words —
// an order placed before stock was integrated (#149) took nothing, and a blank would read as "we forgot".
//
// No price: the building does not read another team's cost (the-two-ends-are-two-screens). On a phone each line is a block
// of its own (a-phone-detail-pages-sections-are-not-cards).
export function PickLines({
  items,
  locations,
  rackNames,
  summary,
  covers,
  onPreview,
}: {
  items: OrderItem[];
  locations: StockPickLocation[];
  /** Rack id → name, from the warehouse's RackList; a rack it has not answered for shows its code alone. */
  rackNames: Map<string, string>;
  /** The three cards over the lines. */
  summary: boolean;
  /**
   * THE PICTURES — the lines carry none, so the page looks the products up in one batched ProductByIds
   * (a-product-line-shows-its-picture). A product it did not answer for keeps the placeholder.
   */
  covers?: ReadonlyMap<string, { defaultImageUrl?: string; defaultImageThumbnailUrl?: string }>;
  /** Opens a picture big (a-small-picture-opens-its-preview). */
  onPreview: (target: PreviewTarget) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  if (items.length === 0) {
    return <SectionEmpty>{t("orderDetail.items.empty")}</SectionEmpty>;
  }

  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  // Racks walked to: the unplaced pile is none.
  const rackCount = new Set(locations.filter((loc) => loc.rackId > 0n).map((loc) => loc.rackId.toString())).size;

  const productOf = (item: OrderItem) => {
    const cover = covers?.get(item.productId.toString());
    const src = cover?.defaultImageUrl || cover?.defaultImageThumbnailUrl || "";

    return (
      <ProductListItem
        product={{
          id: item.productId,
          name: item.name,
          productCode: item.productCode,
          defaultImageUrl: cover?.defaultImageUrl,
          defaultImageThumbnailUrl: cover?.defaultImageThumbnailUrl,
        }}
        productCodeCopyable
        onImageClick={src ? () => onPreview({ src, title: item.name, caption: item.productCode }) : undefined}
      />
    );
  };

  const racksOf = (item: OrderItem) => (
    <RackStack
      racks={locations.filter((loc) => loc.productId === item.productId)}
      rackNames={rackNames}
      rackTestId={(rackId) => `warehouse-order-rack-${item.productId}-${rackId}`}
      noRackTestId={`warehouse-order-norack-${item.productId}`}
    />
  );

  return (
    <Stack gap="card" minW="0">
      {summary && (
        <SummaryStrip testId="warehouse-order-stats">
          <SummaryCard
            emphasis
            large
            small={isMobile}
            tall={tallWhenOdd(3, isMobile)}
            icon={Package}
            label={t("customShipment.detail.statProducts")}
            value={items.length.toString()}
            testId="warehouse-order-stat-products"
          />
          <SummaryCard
            large
            small={isMobile}
            icon={Boxes}
            label={t("orders.qty")}
            value={units.toString()}
            unit={t("restock.stat.pcs")}
            testId="warehouse-order-stat-units"
          />
          <SummaryCard
            large
            small={isMobile}
            icon={MapPin}
            label={t("customShipment.detail.statRacks")}
            value={rackCount.toString()}
            testId="warehouse-order-stat-racks"
          />
        </SummaryStrip>
      )}

      {isMobile ? (
        <Stack gap="3" data-testid="warehouse-order-items">
          {items.map((item) => (
            <Stack
              key={item.id.toString()}
              gap="2"
              borderWidth="1px"
              borderRadius="md"
              p="3"
              data-testid={`warehouse-order-item-${item.productId}`}
            >
              {productOf(item)}
              <Flex gap="1.5" wrap="wrap">
                <CountPill
                  label={t("orders.qty")}
                  figure={BigInt(item.quantity)}
                  palette="gray"
                  testId={`warehouse-order-qty-pill-${item.productId}`}
                  figureTestId={`warehouse-order-qty-${item.productId}`}
                />
              </Flex>
              <Flex align="center" gap="2" wrap="wrap">
                <Text fontSize="xs" color="fg.muted">
                  {t("customShipment.table.pickFrom")}
                </Text>
                {racksOf(item)}
              </Flex>
            </Stack>
          ))}
        </Stack>
      ) : (
        <Table.ScrollArea>
          <Table.Root size="sm" data-testid="warehouse-order-items">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t("orders.product")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("orders.qty")}</Table.ColumnHeader>
                <Table.ColumnHeader>{t("customShipment.table.pickFrom")}</Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            {/* The last row draws no line under it — the table ends with the card. */}
            <Table.Body css={{ "& > tr:last-of-type > td": { borderBottomWidth: "0" } }}>
              {items.map((item) => (
                <Table.Row key={item.id.toString()} data-testid={`warehouse-order-item-${item.productId}`}>
                  {/* The racks wrap before the name is cut. */}
                  <Table.Cell minW="14rem">{productOf(item)}</Table.Cell>
                  <Table.Cell textAlign="end" data-testid={`warehouse-order-qty-${item.productId}`}>
                    {item.quantity}
                  </Table.Cell>
                  <Table.Cell>{racksOf(item)}</Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        </Table.ScrollArea>
      )}
    </Stack>
  );
}
