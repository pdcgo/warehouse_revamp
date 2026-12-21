import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Flex, Icon, Stack, Table, Text } from "@chakra-ui/react";
import { Boxes, MapPin, Package, TriangleAlert } from "lucide-react";

import { ImagePreview, type PreviewTarget } from "../../../components/feedback/ImagePreview";
import { ProductListItem } from "../../../components/products/ProductListItem";
import type { CustomShipment, CustomShipmentItem, CustomShipmentPick } from "../../../features/customShipment/customShipments";
import { unitsOf } from "../../../features/customShipment/customShipments";
import { useOpenGoodsMissing } from "../../../features/customShipment/GoodsMissing";
import { CountPill } from "../../../features/inventory/LineOutcome";
import { RackPill } from "../../../features/inventory/RackPill";
import { SummaryCard, SummaryStrip } from "../../../features/orders/SummaryCard";
import { useProductsByIds } from "../../../features/products/queries";
import { useIsMobile } from "../../../layouts/shell";

// THE PARCEL'S GOODS, AS THE WAREHOUSE HANDLES THEM — the Barang section's content, the transfer page's lines
// (warehouse-transfer-warehouse-detail/components/LinesCard) on a parcel:
//
//   [Produk 2] [Jumlah 5 pcs] [Rak diambil 3]
//   Produk (its picture, name, SKU) · Jumlah · Ambil dari — a pill per rack, the units to take in its circle
//
// The racks are read while the parcel is still in the warehouse (`showPicks`). A reship's units were never on a rack
// (a-restocks-broken-units-are-just-broken-for-now): its lines say what was broken instead. NO MONEY
// (a-warehouse-sees-no-seller-money). On a phone each line is a block.
export function ParcelLines({
  shipment,
  picks,
  teamId,
  showPicks,
  underStats,
}: {
  shipment: CustomShipment;
  /** Between the summary and the lines — a phone's note from the team. */
  underStats?: ReactNode;
  picks: CustomShipmentPick[];
  /** The warehouse reading — whose catalogue the pictures come from. */
  teamId: bigint;
  showPicks: boolean;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const items = shipment.items;
  const reship = shipment.kind === "RESTOCK_RESHIP";
  const racks = showPicks && !reship;
  const picksOf = (item: CustomShipmentItem) => picks.filter((pick) => pick.productId === item.productId);
  // WHAT THE WAREHOUSE DID NOT FIND, ON THE LINE IT IS ABOUT — a badge under the line's quantity while the note is open.
  const open = useOpenGoodsMissing(shipment);
  const missingOf = (item: CustomShipmentItem) =>
    (open?.lines ?? []).filter((line) => line.itemId === item.id).reduce((sum, line) => sum + line.quantity, 0n);
  const missingBadge = (item: CustomShipmentItem) => {
    const missing = missingOf(item);
    if (missing === 0n) return null;

    return (
      <Badge colorPalette="warning" flexShrink={0} data-testid={`custom-shipment-missing-${item.productId}`}>
        {t("customShipment.goodsMissing.rowBadge", { count: Number(missing) })}
      </Badge>
    );
  };
  const rackCount = new Set(picks.map((pick) => pick.rackId.toString())).size;

  const covers = useProductsByIds({ teamId, productIds: useMemo(() => items.map((item) => item.productId), [items]) });
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const productOf = (item: CustomShipmentItem) => {
    const cover = covers.data?.get(item.productId.toString());
    const src = cover?.defaultImageUrl || cover?.defaultImageThumbnailUrl || "";

    return (
      <ProductListItem
        product={{
          id: item.productId,
          productCode: item.productCode,
          name: item.name,
          defaultImageUrl: cover?.defaultImageUrl,
          defaultImageThumbnailUrl: cover?.defaultImageThumbnailUrl,
        }}
        productCodeCopyable
        onImageClick={src ? () => setPreview({ src, title: item.name, caption: item.productCode }) : undefined}
      />
    );
  };

  const places = (item: CustomShipmentItem) => {
    const own = picksOf(item);

    if (own.length === 0) {
      return (
        <Flex align="center" gap="1" color="fg.muted">
          <Icon as={TriangleAlert} boxSize="4" />
          <Text fontSize="sm">{t("customShipment.pick.noRack")}</Text>
        </Flex>
      );
    }

    // EVERY rack the take drew from, each with its own count — two racks are two walks.
    return (
      <Flex gap="1.5" wrap="wrap">
        {own.map((pick) => (
          <RackPill
            key={pick.rackId.toString()}
            // Rack 0 is the UNPLACED pile — a place, said in words.
            label={pick.rackId === 0n ? t("picking.table.unplaced") : pick.rackCode}
            rackCode={pick.rackId === 0n ? "" : pick.rackCode}
            quantity={pick.quantity}
            tone="primary"
            testId={`custom-shipment-rack-${item.productId}-${pick.rackId}`}
          />
        ))}
      </Flex>
    );
  };
  const brokenNote = (item: CustomShipmentItem) => (
    <Text color={item.brokenNote ? undefined : "fg.muted"} data-testid={`custom-shipment-broken-${item.productId}`}>
      {item.brokenNote || "—"}
    </Text>
  );

  return (
    <Stack gap="card" minW="0" data-testid="custom-shipment-lines-card">
      <SummaryStrip testId="custom-shipment-detail-stats">
        <SummaryCard
          emphasis
          large
          small={isMobile}
          wide={isMobile && racks}
          icon={Package}
          label={t("customShipment.detail.statProducts")}
          value={items.length.toString()}
          testId="custom-shipment-stat-products"
        />
        <SummaryCard
          large
          small={isMobile}
          icon={Boxes}
          label={t("customShipment.table.qty")}
          value={unitsOf(shipment).toString()}
          unit={t("restock.stat.pcs")}
          testId="custom-shipment-stat-units"
        />
        {racks && (
          <SummaryCard
            large
            small={isMobile}
            icon={MapPin}
            label={t("customShipment.detail.statRacks")}
            value={rackCount.toString()}
            testId="custom-shipment-stat-racks"
          />
        )}
      </SummaryStrip>

      {underStats}

      {reship && (
        <Text fontSize="sm" color="fg.muted" data-testid="custom-shipment-lines-broken-hint">
          {t("customShipment.detail.brokenHint", { id: shipment.restockId.toString() })}
        </Text>
      )}

      {isMobile ? (
        <Stack gap="3" data-testid="custom-shipment-lines">
          {items.map((item) => (
            <Stack
              key={item.id.toString()}
              gap="2"
              borderWidth="1px"
              borderRadius="md"
              p="3"
              data-testid={`custom-shipment-line-${item.productId}`}
            >
              {productOf(item)}
              <Flex gap="1.5" wrap="wrap">
                <CountPill
                  label={t("customShipment.table.qty")}
                  figure={item.quantity}
                  palette="gray"
                  testId={`custom-shipment-qty-pill-${item.productId}`}
                  figureTestId={`custom-shipment-qty-${item.productId}`}
                />
                {missingBadge(item)}
              </Flex>
              {racks && (
                <Flex align="center" gap="2" wrap="wrap">
                  <Text fontSize="xs" color="fg.muted">
                    {t("customShipment.table.pickFrom")}
                  </Text>
                  {places(item)}
                </Flex>
              )}
              {reship && (
                <Stack gap="0.5">
                  <Text fontSize="xs" color="fg.muted">
                    {t("customShipment.table.brokenNote")}
                  </Text>
                  {brokenNote(item)}
                </Stack>
              )}
            </Stack>
          ))}
        </Stack>
      ) : (
        <Table.ScrollArea>
          <Table.Root size="sm" data-testid="custom-shipment-lines">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t("customShipment.table.product")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("customShipment.table.qty")}</Table.ColumnHeader>
                {racks && <Table.ColumnHeader>{t("customShipment.table.pickFrom")}</Table.ColumnHeader>}
                {reship && <Table.ColumnHeader>{t("customShipment.table.brokenNote")}</Table.ColumnHeader>}
              </Table.Row>
            </Table.Header>
            {/* The last row draws no line under it — the table ends with the card. */}
            <Table.Body css={{ "& > tr:last-of-type > td": { borderBottomWidth: "0" } }}>
              {items.map((item) => (
                <Table.Row key={item.id.toString()} data-testid={`custom-shipment-line-${item.productId}`}>
                  <Table.Cell>{productOf(item)}</Table.Cell>
                  <Table.Cell textAlign="end">
                    <Stack gap="1" align="flex-end">
                      <Text data-testid={`custom-shipment-qty-${item.productId}`}>{item.quantity.toString()}</Text>
                      {missingBadge(item)}
                    </Stack>
                  </Table.Cell>
                  {racks && <Table.Cell>{places(item)}</Table.Cell>}
                  {reship && <Table.Cell>{brokenNote(item)}</Table.Cell>}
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
