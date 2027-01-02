import { useState } from "react";
import { Alert, Button } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../api/clients";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { ProductLinesDialog } from "../../../components/products/ProductLinesDialog";
import { Nothing } from "../../../features/orders/OrderRowCells";
import { useOrder } from "../../../features/orders/queries";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";

// HOW MANY PIECES THE ORDER IS, AND BEHIND IT WHICH PRODUCTS (owner) — *3 pcs* opens the lists' one products dialog.
//
// The list carries the count and not the lines (OrderList is a summary), so the order is read as the dialog opens. It shows
// no money: a line's money is what it cost us, and beside an order's products it reads as what they sold for.
export function OrderUnits({ order, teamId }: { order: Order; /** The team the order is read as. */ teamId: bigint | undefined }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const read = useOrder({ teamId, orderId: order.id, enabled: open });
  const id = order.id.toString();

  if (order.itemQuantity <= 0n) return <Nothing testId={`order-units-${id}-none`} />;

  return (
    <ProductLinesDialog
      lines={read.data?.items.map((item) => ({
        id: item.id.toString(),
        productId: item.productId,
        productCode: item.productCode,
        name: item.name,
        quantity: BigInt(item.quantity),
      }))}
      placeholder={
        read.isError ? (
          <Alert.Root status="error" data-testid={`order-units-${id}-failed`}>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t("orders.units.readFailed")}</Alert.Title>
              <Alert.Description>{rpcError(read.error)}</Alert.Description>
            </Alert.Content>
          </Alert.Root>
        ) : (
          <ListSkeleton rows={2} />
        )
      }
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button
          variant="plain"
          h="auto"
          minW="0"
          px="0"
          fontWeight="normal"
          textDecoration="underline"
          textDecorationStyle="dotted"
          textUnderlineOffset="0.2em"
          data-testid={`order-units-${id}`}
          // The row, and the phone's card, open the order on a click.
          onClick={(e) => e.stopPropagation()}
        >
          {t("restock.inbound.unitsBadge", { units: order.itemQuantity.toLocaleString("id-ID") })}
        </Button>
      }
      showPrices={false}
      picturesFor={teamId}
      title={t("orders.units.title", { id })}
      testId={`order-units-${id}-lines`}
    />
  );
}
