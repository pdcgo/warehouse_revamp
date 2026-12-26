import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Icon, Popover, Portal, Stack, Text } from "@chakra-ui/react";
import { CircleAlert, Truck } from "lucide-react";

import { OrderStatusBadge } from "../../components/badges/OrderStatusBadge";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";

// WHERE A RETURN HAS GOT TO, AND WHERE IT GOES — the two badges Retur's list and a return's own page both draw.

/** A return waiting longer than this is late: Retur's second card counts them, and its age reads red. */
export const RETURN_LATE_AFTER_SECONDS = 7n * 24n * 60n * 60n;

/** The row's state in the tab's words — a row reads what the tab above it says; the colour stays the status's. */
export function returnStateKey(status: OrderStatus): string {
  return status === OrderStatus.RETURN_COMPLETED ? "returnList.tab.accepted" : "returnList.tab.waiting";
}

/** A return this warehouse cannot accept: the seller's return warehouse (`undefined` — none set), and whose it is. */
export interface ReturnElsewhere {
  warehouse?: string;
  seller: string;
}

/**
 * WHERE A RETURN GOES WHEN IT IS NOT HERE — a warning BADGE (another-warehouses-return-is-a-badge): a truck and the
 * warehouse's NAME alone; with none set, an alert and *Belum ada gudang retur*. A click opens a popover saying why — a
 * sentence, so not a dialog (another-warehouses-return-explains-in-a-popover). A list's row opens its record on a click:
 * the badge and the portalled popover stop theirs.
 */
function GoesToBadge({ elsewhere, testId }: { elsewhere: ReturnElsewhere; testId: string }) {
  const { t } = useTranslation();
  const none = elsewhere.warehouse === undefined;
  const label = none ? t("returnList.noReturnWarehouse") : elsewhere.warehouse!;
  const title = none ? t("returnList.noReturnWarehouse") : t("returnList.goesTo", { warehouse: elsewhere.warehouse });
  const body = none
    ? t("returnList.noReturnWarehouseWhy", { seller: elsewhere.seller })
    : t("returnList.goesToWhy", { warehouse: elsewhere.warehouse, seller: elsewhere.seller });
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

  return (
    <Popover.Root positioning={{ placement: "bottom-start" }}>
      <Popover.Trigger asChild>
        <Badge
          as="button"
          colorPalette="warning"
          maxW="full"
          cursor="pointer"
          aria-label={title}
          data-testid={testId}
          onClick={stop}
          onKeyDown={stop}
        >
          <Icon as={none ? CircleAlert : Truck} boxSize="3" />
          <Text as="span" truncate>
            {label}
          </Text>
        </Badge>
      </Popover.Trigger>
      <Portal>
        {/* Portalled, yet inside the row for React — a click in it never reaches the row's own click. */}
        <Popover.Positioner onClick={stop}>
          <Popover.Content w="20rem" maxW="calc(100vw - 2rem)" data-testid={`${testId}-why`}>
            <Popover.Arrow>
              <Popover.ArrowTip />
            </Popover.Arrow>
            <Popover.Body>
              <Stack gap="1.5">
                <Flex align="center" gap="2">
                  <Icon as={none ? CircleAlert : Truck} boxSize="4" color="warning.fg" />
                  <Text fontWeight="bold">{title}</Text>
                </Flex>
                <Text fontSize="sm" color="fg.muted">
                  {body}
                </Text>
              </Stack>
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

/** The state badge, in the tab's words. */
export function ReturnStateBadge({
  order,
  testId = `return-list-state-${order.id}`,
}: {
  order: Pick<Order, "id" | "status">;
  testId?: string;
}) {
  const { t } = useTranslation();

  return (
    <Box display="inline-flex" flexShrink={0} data-testid={testId}>
      <OrderStatusBadge status={order.status} label={t(returnStateKey(order.status))} />
    </Box>
  );
}

/** Where the parcel goes — nothing when this warehouse accepts it. */
export function ReturnGoesTo({
  order,
  goesTo,
  testId = `return-list-goes-to-${order.id}`,
}: {
  order: Order;
  goesTo?: ReturnElsewhere;
  testId?: string;
}) {
  return goesTo ? <GoesToBadge elsewhere={goesTo} testId={testId} /> : null;
}
