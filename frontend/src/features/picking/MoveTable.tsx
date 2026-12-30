import { useState } from "react";
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Checkbox, Flex, Stack, Table, Text } from "@chakra-ui/react";

import { CopyText } from "../../components/chrome/CopyText";
import { OrderCourierBadge } from "../orders/OrderCourierBadge";
import { WarehouseStatusBadge } from "./WarehouseStatusBadge";
import { useShippingCatalogue } from "../shipping/catalogue";
import type { Order, OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../layouts/shell";
import { statusesInOrder } from "./steps";
import { CourierPicture } from "./CourierPicture";
import { StatusCount } from "./MoveBox";

/** The width of a dialog around this table: its columns side by side, no more. */
export const MOVE_DIALOG_W = "46rem";

const NONE: ReadonlySet<string> = new Set();

/**
 * THE ORDERS A MOVE IS ASKED ABOUT, AND WHICH OF THEM IT TAKES — every one, until its box is unticked; asked about others,
 * all of them again. `list` is kept while the dialog closes, so it never empties as it leaves.
 */
export function useMoveOrders(orders: Order[] | undefined) {
  const [list, setList] = useState(orders);
  const [left, setLeft] = useState(NONE);
  if (orders && orders !== list) {
    setList(orders);
    setLeft(NONE);
  }

  const all = list ?? [];
  return { list: all, taken: all.filter((order) => !left.has(order.id.toString())), left, setLeft };
}

/**
 * THE TICKED ORDERS A STATUS CHANGE LISTS — how many at each status and the one they all get, then the orders, each with a
 * box ticked from the start: an order that should wait is unticked here instead of closing the dialog and ticking the list
 * again.
 *
 *   [Perlu konfirmasi ③] [Pengambilan ②]
 *   [4 dipilih] dari 5 order                       Status diubah menjadi [Selesai dikemas]
 *   ┌ ☑  Pengiriman  Resi            Order ID        Status             ┐
 *   │ ☑  [JNE]       JP0962959299 ⧉  SP-2410-1002 ⧉  [Pengambilan]      │
 *   │ ☐  …                                           [Perlu konfirmasi] │
 *   └───────────────────────────────────────────────────────────────────┘
 *
 * A dialog's warning goes above it. A click anywhere on a row ticks it, as on the list. On a phone, one line of each — the
 * box, the courier's picture, the resi and its status:
 *
 *   ☑ [4 dipilih] dari 5 order menjadi [Selesai dikemas]
 *   ┌ ☑ [▦] JP0962959299 ⧉            [Pengambilan] ┐
 *
 * Test ids from `testId`: `<testId>-from-<status>` (its number), `<testId>-count`, `<testId>-to`, `<testId>-orders`,
 * `<testId>-take-all`, and per order `<testId>-order-<id>`, `-take-<id>`, `-awb-<id>`, `-ref-<id>`.
 */
export function MoveTable({
  list,
  left,
  setLeft,
  to,
  testId,
}: Pick<ReturnType<typeof useMoveOrders>, "list" | "left" | "setLeft"> & {
  /** The status the ticked ones get. */
  to: OrderStatus;
  testId: string;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const { couriers } = useShippingCatalogue();
  const taken = list.length - left.size;

  const toggle = (id: string) => {
    const next = new Set(left);
    if (!next.delete(id)) next.add(id);
    setLeft(next);
  };
  // The row's click ticks; its copy buttons and its box do their own.
  const onRow = (id: string) => (e: MouseEvent) => {
    if (e.target instanceof Element && e.target.closest("button, label")) return;
    toggle(id);
  };

  const takeAll = (
    <Checkbox.Root
      size="sm"
      checked={taken === list.length ? true : taken > 0 ? "indeterminate" : false}
      onCheckedChange={() => setLeft(left.size > 0 ? NONE : new Set(list.map((order) => order.id.toString())))}
      aria-label={t("warehouseOrders.moveConfirm.takeAll")}
      data-testid={`${testId}-take-all`}
    >
      <Checkbox.HiddenInput />
      <Checkbox.Control />
    </Checkbox.Root>
  );
  const take = (order: Order) => (
    <Checkbox.Root
      size="sm"
      checked={!left.has(order.id.toString())}
      onCheckedChange={() => toggle(order.id.toString())}
      aria-label={t("warehouseOrders.row.select", { id: String(order.id) })}
      data-testid={`${testId}-take-${order.id}`}
    >
      <Checkbox.HiddenInput />
      <Checkbox.Control />
    </Checkbox.Root>
  );
  const awb = (order: Order) =>
    order.receiptCode ? <CopyText value={order.receiptCode} mono fontSize="sm" testId={`${testId}-awb-${order.id}`} /> : "—";
  const ref = (order: Order) =>
    order.orderExternalRefId ? <CopyText value={order.orderExternalRefId} fontSize="sm" testId={`${testId}-ref-${order.id}`} /> : "—";
  const courier = (order: Order) => order.shipmentChannelId > 0n && <OrderCourierBadge channelId={order.shipmentChannelId} />;

  const statuses = list.map((order) => order.status);
  const from = (
    <Flex gap="2" wrap="wrap">
      {statusesInOrder(statuses).map((status) => (
        <StatusCount
          key={status}
          status={status}
          n={statuses.filter((other) => other === status).length}
          testId={`${testId}-from-${status}`}
        />
      ))}
    </Flex>
  );
  // Worded as the list's own bulk card: a badge, then what it is counted against.
  const counted = (
    <Flex align="center" gap="2" data-testid={`${testId}-count`}>
        {phone && takeAll}
        <Badge colorPalette="primary" variant="subtle">
          {t("common.selectedCount", { count: taken })}
        </Badge>
        <Text textStyle="xs" color="fg.muted" whiteSpace="nowrap">
          {t("warehouseOrders.bulk.ofTotal", { count: list.length })}
        </Text>
    </Flex>
  );
  const into = (
    <Flex align="center" gap="2" ms={phone ? undefined : "auto"} data-testid={`${testId}-to`}>
      <Text textStyle="xs" color="fg.muted" whiteSpace="nowrap">
        {t(phone ? "warehouseOrders.moveConfirm.toShort" : "warehouseOrders.moveConfirm.to")}
      </Text>
      <WarehouseStatusBadge status={to} />
    </Flex>
  );
  const line = (
    <Flex align="center" justify={phone ? undefined : "space-between"} gap="2" wrap="wrap">
      {counted}
      {into}
    </Flex>
  );

  if (phone) {
    return (
      <Stack gap="2.5">
        {from}
        {line}
        <Stack gap="0" borderWidth="1px" rounded="l2" data-testid={`${testId}-orders`}>
          {list.map((order) => (
            <Flex
              key={order.id.toString()}
              align="center"
              gap="2.5"
              px="3"
              py="2"
              borderBottomWidth="1px"
              _last={{ borderBottomWidth: "0" }}
              onClick={onRow(order.id.toString())}
              data-testid={`${testId}-order-${order.id}`}
            >
              {take(order)}
              <CourierPicture size="9" courier={couriers.find((one) => one.id === order.shipmentChannelId)} />
              {/* An order with no resi is still named, by its number. */}
              <Box flex="1" minW="0" fontSize="sm">
                {order.receiptCode ? awb(order) : `#${order.id}`}
              </Box>
              <WarehouseStatusBadge status={order.status} />
            </Flex>
          ))}
        </Stack>
      </Stack>
    );
  }

  return (
    <Stack gap="2.5">
      {from}
      {line}
      <Table.ScrollArea
        borderWidth="1px"
        rounded="l2"
        maxH="min(56dvh, 40rem)"
        data-testid={`${testId}-orders`}
      >
        <Table.Root size="sm" stickyHeader>
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader w="1">{takeAll}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseOrders.moveConfirm.courier")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseOrders.col.awb")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseOrders.scan.colOrderId")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("picking.table.status")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {list.map((order) => (
              <Table.Row
                key={order.id.toString()}
                cursor="pointer"
                _last={{ "& > td": { borderBottomWidth: "0" } }}
                onClick={onRow(order.id.toString())}
                data-testid={`${testId}-order-${order.id}`}
              >
                <Table.Cell>{take(order)}</Table.Cell>
                <Table.Cell>{courier(order) || "—"}</Table.Cell>
                <Table.Cell>{awb(order)}</Table.Cell>
                <Table.Cell>{ref(order)}</Table.Cell>
                <Table.Cell>
                  <WarehouseStatusBadge status={order.status} />
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Table.ScrollArea>
    </Stack>
  );
}
