import { useTranslation } from "react-i18next";
import { Span, Stack } from "@chakra-ui/react";

import { SearchMark } from "../../components/chrome/SearchMark";
import { ProductLinesDialog } from "../../components/products/ProductLinesDialog";
import type { ProductLine } from "../../components/products/ProductLinesDialog";
import { searchedLine } from "../../lib/searchHit";
import type { CustomShipmentItem } from "./customShipments";

/** What the cell reads of a parcel — an outbound one as it is, an inbound one through its lines. */
export interface ParcelGoods {
  id: bigint;
  items: Pick<CustomShipmentItem, "id" | "productId" | "productCode" | "name" | "quantity" | "total">[];
}

/**
 * A list row's products, as the restock lists draw theirs (RestockItemsCell): how many and how many pieces, then the
 * first SKU — more than one opens the whole list in a dialog titled with the parcel's number (no identity card: the title
 * names it — owner, 2026-12-21).
 */
export function CustomShipmentItemsCell({
  shipment,
  picturesFor,
  showPrices = false,
  term,
}: {
  shipment: ParcelGoods;
  picturesFor?: bigint;
  /** The owning team reads its goods' value; a warehouse never does (a-warehouse-sees-no-seller-money). */
  showPrices?: boolean;
  /** The list's search term — a row found BY A PRODUCT names that product instead of its first, the matched piece marked. */
  term?: string;
}) {
  const { t } = useTranslation();
  const [first, ...rest] = shipment.items;

  if (!first) return <Span color="fg.muted">—</Span>;

  const pieces = shipment.items.reduce((sum, item) => sum + item.quantity, 0n);
  const lines: ProductLine[] = shipment.items.map((item) => ({
    id: item.id.toString(),
    productId: item.productId,
    productCode: item.productCode,
    name: item.name,
    quantity: item.quantity,
    totalPrice: item.total,
  }));

  const found = searchedLine(shipment.items, term);
  const named = found ?? first.productCode;

  return (
    <Stack gap="0" minW="0" data-testid={`custom-shipment-items-${shipment.id}`}>
      <Span fontWeight="medium">{t("customShipment.table.itemsSummary", { count: shipment.items.length, pieces: pieces.toString() })}</Span>
      {rest.length === 0 ? (
        <Span fontSize="xs" color="fg.muted" lineClamp={1}>
          <SearchMark text={named} term={term} />
        </Span>
      ) : (
        <ProductLinesDialog
          lines={lines}
          showPrices={showPrices}
          picturesFor={picturesFor}
          title={t("customShipment.itemsTitle", { id: shipment.id.toString() })}
          label={t("customShipment.table.firstAndMore", { productCode: named, count: rest.length })}
          found={found && term ? { text: found, term } : undefined}
          testId={`custom-shipment-items-${shipment.id}-lines`}
        />
      )}
    </Stack>
  );
}
