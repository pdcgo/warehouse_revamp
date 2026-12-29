import type { ReactNode } from "react";
import { Box, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { CopyText } from "../../components/chrome/CopyText";
import { WarehouseStatusBadge } from "../picking/WarehouseStatusBadge";
import type { Order, OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../layouts/shell";
import { OrderCourierBadge } from "./OrderCourierBadge";

/** One order a confirm lists — its id, its resi, the marketplace's Order ID and its courier. */
export interface ConfirmableOrder {
  id: bigint;
  resi: string;
  orderRef: string;
  channelId: bigint;
}

/** What a confirm lists of an order. */
export function confirmableOf(order: Order): ConfirmableOrder {
  return { id: order.id, resi: order.receiptCode, orderRef: order.orderExternalRefId, channelId: order.shipmentChannelId };
}

// The list's columns — the resi, the Order ID, the courier. ONE grid for the whole list, each row a subgrid of it: a row
// that was a grid of its own sized its `auto` courier column to its own badge, so a wide *J&T Cargo* pushed that row's
// Order ID left of a narrow *JNE*'s (owner: *"list confirm actionnya tidak lurus order idnya"*).
const COLUMNS = "minmax(0, 1.2fr) minmax(0, 1fr) auto";
const ROW = { gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "subgrid" } as const;

/**
 * THE ORDERS A CONFIRM IS ABOUT, AS A LIST (owner, on the print page's *Konfirmasi Pesanan*: *"buat pill awbnya jadi list
 * saja, ada awb dan order id bisa copyable, dan kurir"*, *"sedikit lebih tinggi kalau itemnya dikit"*; and on the
 * warehouse list: *"yang bulk kasih list ordernya"*, a-move-confirms-first-and-a-bulk-one-lists-its-orders). The resi and
 * the Order ID copyable, the courier's badge; at least a few rows high, so one or two orders do not leave the dialog
 * squat; past a screenful it scrolls under a header that stays.
 *
 * Test ids from `testId`: `<testId>-orders`, and per order `<testId>-order-<id>`, `-awb-<id>`, `-ref-<id>`, `-courier-<id>`.
 */
export function OrderConfirmList({
  orders,
  testId,
}: {
  orders: ConfirmableOrder[];
  testId: string;
}) {
  const { t } = useTranslation();
  // A phone writes the resi and the Order ID smaller, so neither runs into the next column.
  const size = useIsMobile() ? "xs" : "sm";

  return (
    <Box
      my="2"
      borderWidth="1px"
      borderRadius="l2"
      minH="10rem"
      maxH="min(40dvh, 20rem)"
      layerStyle="scrollList"
      pe="0"
      display="grid"
      gridTemplateColumns={COLUMNS}
      columnGap="3"
      alignContent="start"
      data-testid={`${testId}-orders`}
    >
      <Box
        {...ROW}
        px="3"
        py="1.5"
        borderBottomWidth="1px"
        bg="bg.muted"
        fontSize="xs"
        fontWeight="bold"
        color="fg.muted"
        position="sticky"
        top="0"
      >
        <Text>{t("orders.confirmList.awb")}</Text>
        <Text>{t("orders.confirmList.orderId")}</Text>
        <Text>{t("orders.confirmList.courier")}</Text>
      </Box>
      {orders.map((order) => (
        <Box
          key={order.id.toString()}
          {...ROW}
          alignItems="center"
          px="3"
          py="2"
          borderBottomWidth="1px"
          _last={{ borderBottomWidth: "0" }}
          data-testid={`${testId}-order-${order.id}`}
        >
          <Box minW="0">
            {order.resi ? (
              <CopyText
                value={order.resi}
                display={
                  <Box as="span" fontWeight="bold">
                    {order.resi}
                  </Box>
                }
                mono
                fontSize={size}
                testId={`${testId}-awb-${order.id}`}
              />
            ) : (
              <Text fontSize="sm" color="fg.muted">
                #{order.id.toString()}
              </Text>
            )}
          </Box>
          <Box minW="0">
            {order.orderRef ? (
              <CopyText value={order.orderRef} fontSize={size} testId={`${testId}-ref-${order.id}`} />
            ) : (
              <Text fontSize="sm" color="fg.muted">
                —
              </Text>
            )}
          </Box>
          <Box data-testid={`${testId}-courier-${order.id}`}>
            {order.channelId > 0n ? <OrderCourierBadge channelId={order.channelId} /> : null}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

/**
 * A SENTENCE WITH EACH STATUS IT NAMES AS ITS BADGE (owner: *"status <> di text atas pakai badge"*) — the catalogue writes
 * `[[from]]` and `[[to]]` where they stand.
 *
 * `badge` draws one: the warehouse's names by default; the selling team's confirm passes its own badge, so the sentence
 * says what its tabs say (jadikan-dikirim-and-selesaikan-order-confirm-first).
 */
export function withStatusBadges(
  sentence: string,
  statuses: { from: OrderStatus; to: OrderStatus },
  badge: (status: OrderStatus, part: "from" | "to") => ReactNode = (status) => <WarehouseStatusBadge status={status} />,
): ReactNode[] {
  return sentence.split(/\[\[(from|to)\]\]/).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : (
      <Box as="span" key={i} display="inline-flex" verticalAlign="middle" data-status-badge={part}>
        {badge(part === "from" ? statuses.from : statuses.to, part as "from" | "to")}
      </Box>
    ),
  );
}
