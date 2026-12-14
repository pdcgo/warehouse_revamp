import { useTranslation } from "react-i18next";
import { Box, Button, Checkbox, Flex, Icon, Stack, StackSeparator, Text } from "@chakra-ui/react";
import { ListChecks, PackageCheck } from "lucide-react";

import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import type { BulkPickOrder } from "../../../features/picking/bulkPick";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import { Section } from "../../../components/chrome/DetailSection";
import { PickQty } from "./pickParts";

/** One order on the list, as the page has counted it. */
export interface PickOrderEntry {
  order: BulkPickOrder;
  /** Units counted for it, each product up to its need. */
  have: number;
  /** Units it wants. */
  need: number;
  /** Every product of it counted to its need. */
  done: boolean;
}

// THE ORDERS — the transactions the pick is for, beside the products (owner: *"data penting order cuma id, awb, dan produk
// yang sudah dipilih memenuhi permintaan atau belum, tandai sudah diambil gunakan checkbox di tiap list ordernya dan
// actionnya list order tersebut"*, checked-orders-are-marked-picked):
//
//   ┌ Pesanan                                                          ┐
//   │ ☑  #101   AWB AJ0876206209                               4 / 4  │
//   │                                                       [Diambil] │
//   │ ☐  #103   AWB SPX0893556827                              1 / 2  │
//   │                                                      [Sebagian] │
//   │ [             Tandai 1 Pesanan Sudah Diambil                   ] │   at the list's foot (owner: *"jelek di atas"*)
//
// An order's box can be ticked only once it is fulfilled — every product of it counted to its need, by scan or by hand —
// and the button under the list marks the ticked ones Sudah diambil in one OrderStatusChange. An order not Dikonfirmasi is
// listed, says so, and has no box. The number opens the order's page. The count stands over its state, as a product
// card's does, so the page says Menunggu · Sebagian · Diambil one way everywhere.
export function PickOrderList({
  entries,
  checked,
  writer,
  setting,
  onToggle,
  onToggleAll,
  onSetPicked,
  onOpen,
}: {
  entries: PickOrderEntry[];
  checked: ReadonlySet<string>;
  writer: boolean;
  setting: boolean;
  onToggle: (orderId: bigint) => void;
  onToggleAll: () => void;
  onSetPicked: () => void;
  onOpen: (orderId: bigint) => void;
}) {
  const { t } = useTranslation();
  const ready = entries.filter((entry) => entry.done && entry.order.status === OrderStatus.PROCESSED);
  const tickedCount = ready.filter((entry) => checked.has(entry.order.id.toString())).length;
  const allTicked = ready.length > 0 && tickedCount === ready.length;

  return (
    <Section
      icon={ListChecks}
      title={t("warehousePick.orders.title")}
      description={writer ? t("warehousePick.orders.line") : undefined}
      testId="pick-orders-panel"
    >
      <Stack gap="card">
        <Stack gap="0" separator={<StackSeparator />} data-testid="pick-orders">
          {writer && ready.length > 0 && (
            <Flex align="center" gap="3" py="2">
              <Checkbox.Root
                size="sm"
                checked={allTicked}
                onCheckedChange={onToggleAll}
                aria-label={t("warehousePick.orders.checkAll")}
                data-testid="pick-order-check-all"
              >
                <Checkbox.HiddenInput />
                <Checkbox.Control />
                <Checkbox.Label fontSize="sm" color="fg.muted">
                  {t("warehousePick.orders.checkAll")}
                </Checkbox.Label>
              </Checkbox.Root>
            </Flex>
          )}

          {entries.map(({ order, have, need, done }) => {
            const pickable = order.status === OrderStatus.PROCESSED;
            const id = order.id.toString();

            return (
              <Flex key={id} align="center" gap="3" py="2.5" data-testid={`pick-order-row-${id}`} data-fulfilled={done ? "true" : undefined}>
                {writer && pickable && (
                  <Checkbox.Root
                    size="sm"
                    checked={checked.has(id)}
                    disabled={!done}
                    onCheckedChange={() => onToggle(order.id)}
                    aria-label={t("warehousePick.orders.check", { id })}
                    data-testid={`pick-order-check-${id}`}
                  >
                    <Checkbox.HiddenInput />
                    <Checkbox.Control />
                  </Checkbox.Root>
                )}

                <Stack gap="0" flex="1" minW="0">
                  <Button
                    variant="plain"
                    size="xs"
                    h="auto"
                    p="0"
                    justifyContent="flex-start"
                    fontWeight="bold"
                    aria-label={t("warehousePick.orders.open", { id })}
                    onClick={() => onOpen(order.id)}
                    data-testid={`pick-order-open-${id}`}
                  >
                    {t("orders.orderTitle", { id })}
                  </Button>
                  <Text fontSize="xs" color="fg.muted" fontFamily="mono" truncate data-testid={`pick-order-awb-${id}`}>
                    {t("warehousePick.orders.awb")} {order.receiptCode || "—"}
                  </Text>
                </Stack>

                <Box flexShrink={0} data-testid={`pick-order-fulfilled-${id}`}>
                  {!pickable ? (
                    <Stack gap="0.5" align="flex-end">
                      <WarehouseStatusBadge status={order.status} />
                      <Text fontSize="xs" color="warning.fg" data-testid={`pick-order-left-out-${id}`}>
                        {t("warehousePick.orders.leftOut")}
                      </Text>
                    </Stack>
                  ) : (
                    <PickQty have={have} need={need} countTestId={`pick-order-count-${id}`} stateTestId={`pick-order-state-${id}`} />
                  )}
                </Box>
              </Flex>
            );
          })}
        </Stack>

        {/* MARK THE TICKED ONES — under the list, the whole width. */}
        {writer && (
          <Button
            w="full"
            colorPalette="brand"
            disabled={tickedCount === 0}
            loading={setting}
            onClick={onSetPicked}
            data-testid="pick-order-set-packed"
          >
            <Icon as={PackageCheck} boxSize="4" />
            {tickedCount > 0 ? t("warehousePick.orders.setPacked", { count: tickedCount }) : t("picking.scan.setPacked")}
          </Button>
        )}
      </Stack>
    </Section>
  );
}
