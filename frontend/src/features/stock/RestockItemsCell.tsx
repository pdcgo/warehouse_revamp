import { useTranslation } from "react-i18next";
import { Span, Stack } from "@chakra-ui/react";

import type { Product } from "../../gen/warehouse/product/v1/product_pb";
import type { Restock } from "../../gen/warehouse/stock/v1/restock_pb";

// "What is in this restock", for both stock restock lists — the size of the delivery first (how many products, how many
// pieces), then the first product so a row is recognisable by its goods. The row carries `sku_ids`, not its lines, so
// the whole list is the detail page's.
export function RestockItemsCell({ restock, products }: { restock: Restock; products?: Map<string, Product> }) {
  const { t } = useTranslation();
  const [first, ...rest] = restock.skuIds;

  if (first === undefined) {
    return (
      <Span fontSize="xs" color="fg.muted">
        —
      </Span>
    );
  }

  const product = products?.get(first.toString());
  const name = product?.productCode || product?.name || t("stock.restockList.productRef", { id: first.toString() });

  return (
    <Stack gap="0" minW="0" data-testid={`restock-items-${restock.id}`}>
      <Span fontWeight="medium" whiteSpace="nowrap">
        {t("stock.restockList.itemsSummary", { count: Number(restock.lineCount), pieces: restock.unitCount.toString() })}
      </Span>
      <Span fontSize="xs" color="fg.muted" lineClamp={1}>
        {rest.length > 0 ? t("stock.restockList.firstAndMore", { name, count: rest.length }) : name}
      </Span>
    </Stack>
  );
}
