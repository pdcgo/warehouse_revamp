import { useTranslation } from "react-i18next";
import { Box, Flex, Stack, StackSeparator, Table, Text } from "@chakra-ui/react";

import type { OrderItem } from "../../../gen/warehouse/selling/v1/order_pb";
import type { StockPickLocation } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { ProductListItem } from "../../../components/products/ProductListItem";
import type { PreviewTarget } from "../../../components/feedback/ImagePreview";
import { ENDS_BARE } from "../../../components/chrome/GrowingPager";
import { RackStack } from "../../../features/picking/RackStack";

// A ROW LIGHTS UP UNDER THE POINTER, every cell of it (a-table-row-lights-up).
const LIGHTS_UP = { _hover: { "& > td": { bg: "bg.muted" } } } as const;

/** The test ids a page gives the lines — each page keeps its own, which its stories and the e2e specs reach for. */
export interface PickLinesTestIds {
  /** The table on a desktop, the stack of blocks on a phone. */
  list: string;
  line: (productId: bigint) => string;
  rack: (productId: bigint, rackId: bigint) => string;
  noRack: (productId: bigint) => string;
}

// WHAT GOES IN THE PARCEL, AND THE RACKS EACH LINE WAS TAKEN FROM — the order's page's Barang, one row per line of the
// order; the pick page sums the same racks per product (PickProducts). The racks are the take's own (StockPickLocations by
// the order's transaction —
// the-placement-page-reads-racks-by-transaction-id): EVERY rack, each with its quantity, in the order the take drained
// them, never one chosen on the reader's behalf (#135/#151). A rack is a PILL with the rack icon, as on the pick page
// (owner: *"rak buat pill icon rak seperti dipick"*, a-rack-is-a-pill-with-the-rack-icon); the unplaced pile by its name;
// none recorded said in words — an order placed before stock was integrated (#149) took nothing, and a blank would read
// as "we forgot".
//
// No price: the building does not read another team's cost (the-two-ends-are-two-screens). On a phone each line is a
// block — the product at full width, then its quantity and its racks (a-phone-reads-each-line-as-a-block).
export function PickLines({
  items,
  locations,
  rackNames,
  isMobile,
  testIds,
  covers,
  onPreview,
}: {
  items: OrderItem[];
  locations: StockPickLocation[];
  /** Rack id → name, from the warehouse's RackList; a rack it has not answered for shows its code alone. */
  rackNames: Map<string, string>;
  isMobile: boolean;
  testIds: PickLinesTestIds;
  /**
   * THE PICTURES — the lines carry none, so the page looks the products up in one batched ProductByIds
   * (a-product-line-shows-its-picture). A product it did not answer for keeps the placeholder.
   */
  covers?: ReadonlyMap<string, { defaultImageUrl?: string; defaultImageThumbnailUrl?: string }>;
  /** Opens a picture big (a-small-picture-opens-its-preview). */
  onPreview?: (target: PreviewTarget) => void;
}) {
  const { t } = useTranslation();

  // The racks of one line — the shared RackStack, so the pick page names a rack the same way.
  const racksOf = (item: OrderItem) => (
    <RackStack
      racks={locations.filter((loc) => loc.productId === item.productId)}
      rackNames={rackNames}
      rackTestId={(rackId) => testIds.rack(item.productId, rackId)}
      noRackTestId={testIds.noRack(item.productId)}
    />
  );

  const product = (item: OrderItem) => {
    const cover = covers?.get(item.productId.toString());
    return {
      id: item.productId,
      name: item.name,
      productCode: item.productCode,
      defaultImageUrl: cover?.defaultImageUrl,
      defaultImageThumbnailUrl: cover?.defaultImageThumbnailUrl,
    };
  };

  // The picture opens big — only when there is one.
  const previewOf = (item: OrderItem) => {
    const cover = covers?.get(item.productId.toString());
    const src = cover?.defaultImageUrl || cover?.defaultImageThumbnailUrl || "";
    return src && onPreview ? () => onPreview({ src, title: item.name, caption: item.productCode }) : undefined;
  };

  if (isMobile) {
    return (
      <Stack gap="0" separator={<StackSeparator />} data-testid={testIds.list}>
        {items.map((item) => (
          <Stack key={item.id.toString()} gap="2" py="3" data-testid={testIds.line(item.productId)}>
            <ProductListItem productCodeCopyable product={product(item)} onImageClick={previewOf(item)} />
            <Flex gap="card" align="flex-start">
              <Text fontSize="sm" color="fg.muted" flexShrink={0}>
                {t("orders.qty")}{" "}
                <Text as="span" fontWeight="bold" color="fg">
                  {item.quantity}
                </Text>
              </Text>
              <Box minW="0">{racksOf(item)}</Box>
            </Flex>
          </Stack>
        ))}
      </Stack>
    );
  }

  // Every line, never paged — so the table ENDS BARE: no rule under its last row, over the card's own edge (owner:
  // *"barang paling bawah tidak perlu border bottom"*, a-table-with-no-pager-ends-bare).
  return (
    <Box overflowX="auto" maxW="full">
      <Table.Root size="sm" css={ENDS_BARE} data-testid={testIds.list}>
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("orders.product")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">{t("orders.qty")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("picking.table.shelf")}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {items.map((item) => (
            <Table.Row key={item.id.toString()} css={LIGHTS_UP} data-testid={testIds.line(item.productId)}>
              <Table.Cell>
                <ProductListItem productCodeCopyable product={product(item)} onImageClick={previewOf(item)} />
              </Table.Cell>
              <Table.Cell textAlign="end" fontWeight="bold">
                {item.quantity}
              </Table.Cell>
              <Table.Cell>{racksOf(item)}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  );
}
