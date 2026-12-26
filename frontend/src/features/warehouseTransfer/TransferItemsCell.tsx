import { useTranslation } from "react-i18next";
import { Span, Stack } from "@chakra-ui/react";
import type { WarehouseTransferItem } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { SearchMark } from "../../components/chrome/SearchMark";
import { ProductLinesDialog } from "../../components/products/ProductLinesDialog";
import type { ProductLine } from "../../components/products/ProductLinesDialog";
import { searchedLine } from "../../lib/searchHit";
import { unitsSent } from "./summary";

// The "what is in this transfer" cell, shared by both transfer lists. It leads with the size of the box — how many
// products and how many pieces — and names the first line, with the whole list one click away in the shared
// ProductLinesDialog. One line per product (a-product-appears-once-per-transfer), so a product never repeats here.
export function TransferItemsCell({
  items,
  transferId,
  showPrices = true,
  picturesFor,
  term,
}: {
  items: WarehouseTransferItem[];
  /** The transfer's number — the product dialog's title says it. */
  transferId?: bigint;
  /** ON for the owning team, where the value is its own; OFF for a warehouse crew, whose job is counting. */
  showPrices?: boolean;
  /** The team reading the products — given, the dialog draws each with its picture, as the restock lists' do. */
  picturesFor?: bigint;
  /** The list's search term — a row found BY A PRODUCT names that product instead of its first, the matched piece marked. */
  term?: string;
}) {
  const { t } = useTranslation();
  const [first, ...rest] = items;

  if (!first) {
    return (
      <Span fontSize="xs" color="fg.muted">
        {t("warehouseTransfer.table.noProducts")}
      </Span>
    );
  }

  const lines: ProductLine[] = items.map((item) => ({
    id: item.id.toString(),
    productId: item.productId,
    productCode: item.productCode,
    name: item.name,
    quantity: item.count,
    totalPrice: item.total,
  }));

  const found = searchedLine(items, term);
  const named = found ?? first.productCode;

  return (
    <Stack gap="0" minW="0">
      <Span fontWeight="medium">
        {t("warehouseTransfer.table.itemsSummary", {
          count: items.length,
          pieces: unitsSent(items).toString(),
        })}
      </Span>

      {rest.length === 0 ? (
        <Span fontSize="xs" color="fg.muted" lineClamp={1}>
          <SearchMark text={named} term={term} />
        </Span>
      ) : (
        <ProductLinesDialog
          lines={lines}
          showPrices={showPrices}
          picturesFor={picturesFor}
          title={transferId !== undefined ? t("warehouseTransfer.table.itemsTitle", { id: transferId.toString() }) : undefined}
          label={t("warehouseTransfer.table.firstAndMore", { productCode: named, count: rest.length })}
          found={found && term ? { text: found, term } : undefined}
          testId="transfer-items"
        />
      )}
    </Stack>
  );
}
