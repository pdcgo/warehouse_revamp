import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";

import { orderClient } from "../../api/clients";
import { key, listQuery } from "../../api/queryClient";

/** One product of a return, as the crew reads it — no price. */
export interface ReturnLine {
  productId: bigint;
  productCode: string;
  name: string;
  quantity: bigint;
}

/** What is known of one return's products: its lines, or none yet — still being read, or a read that failed. */
export interface ReturnProducts {
  lines?: ReturnLine[];
  reading: boolean;
}

const asLine = (item: { productId: bigint; productCode: string; name: string; quantity: number }): ReturnLine => ({
  productId: item.productId,
  productCode: item.productCode,
  name: item.name,
  quantity: BigInt(item.quantity),
});

// THE PRODUCTS OF ONE PAGE OF RETURNS — OrderList answers how many pieces an order holds, never which:
//
//   OrderPickLines(ids)   every return this warehouse SHIPPED, in one call
//   OrderDetail(id)       each one it did not — a return coming back to it from another warehouse, which the call above
//                         leaves out (RETURNS_PENDING `lines`, an interim read)
export function useReturnProducts({ warehouseId, orderIds }: { warehouseId: bigint | undefined; orderIds: bigint[] }) {
  const ids = orderIds.map(String).join(",");
  const shipped = useQuery({
    queryKey: key.orders(warehouseId, { returnLines: ids }),
    ...listQuery,
    enabled: warehouseId !== undefined && orderIds.length > 0,
    queryFn: async () => {
      const { orders } = await orderClient.orderPickLines({ teamId: warehouseId!, orderIds });

      return new Map(orders.map((order) => [order.orderId.toString(), order.lines.map(asLine)]));
    },
  });

  // Only once this page's answer is in: the rows kept from the last page say nothing of these.
  const settled = shipped.isSuccess && !shipped.isPlaceholderData;
  const others = useMemo(
    () => (settled ? orderIds.filter((id) => !shipped.data?.has(id.toString())) : []),
    // `ids` is orderIds' own value; the array is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settled, shipped.data, ids],
  );
  const others1by1 = useQueries({
    queries: others.map((orderId) => ({
      queryKey: key.orders(warehouseId, { returnLinesOf: orderId.toString() }),
      queryFn: async () => (await orderClient.orderDetail({ teamId: warehouseId!, orderId })).order?.items.map(asLine) ?? [],
    })),
  });

  return (orderId: bigint): ReturnProducts => {
    const lines = shipped.data?.get(orderId.toString());
    if (lines) return { lines, reading: false };

    const other = others1by1[others.indexOf(orderId)];
    if (other) return { lines: other.data, reading: other.isPending };

    return { reading: shipped.isFetching };
  };
}
