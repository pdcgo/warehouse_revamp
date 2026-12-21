import { useTranslation } from "react-i18next";
import { Span, Stack } from "@chakra-ui/react";

import { ProductLinesDialog } from "../../components/products/ProductLinesDialog";
import type { ProductLine } from "../../components/products/ProductLinesDialog";
import { CustomShipmentIdentityCard } from "./CustomShipmentIdentityCard";
import type { CustomShipment } from "./customShipments";

/**
 * A list row's products, as the restock lists draw theirs (RestockItemsCell): how many and how many pieces, then the
 * first SKU — more than one opens the whole list in a dialog, under the parcel's identity card.
 */
export function CustomShipmentItemsCell({ shipment, picturesFor }: { shipment: CustomShipment; picturesFor?: bigint }) {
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

  return (
    <Stack gap="0" minW="0" data-testid={`custom-shipment-items-${shipment.id}`}>
      <Span fontWeight="medium">{t("customShipment.table.itemsSummary", { count: shipment.items.length, pieces: pieces.toString() })}</Span>
      {rest.length === 0 ? (
        <Span fontSize="xs" color="fg.muted" lineClamp={1}>
          {first.productCode}
        </Span>
      ) : (
        <ProductLinesDialog
          lines={lines}
          showPrices={false}
          picturesFor={picturesFor}
          identity={<CustomShipmentIdentityCard shipment={shipment} testId={`custom-shipment-items-identity-${shipment.id}`} />}
          label={t("customShipment.table.firstAndMore", { productCode: first.productCode, count: rest.length })}
          testId={`custom-shipment-items-${shipment.id}-lines`}
        />
      )}
    </Stack>
  );
}
