import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Flex, Icon, Popover, Portal, Stack, Text } from "@chakra-ui/react";
import { ArrowRight, ClipboardList, Zap } from "lucide-react";

import { DialogSheet } from "../../../components/chrome/DialogSheet";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../../layouts/shell";
import type { WarehouseStep } from "../steps";
import { bulkMoves, hasMove, moveIcon, statusOfStep, stepLabelKey } from "../steps";
import { MoveBox, MoveBoxes, StatusCount, TakesCount } from "./MoveBox";

/**
 * UBAH STATUS FOR THE TICKED ORDERS — the row's status popup (RowStatusPopup) over several orders: the same boxes, each
 * status in one pill with how many of the ticked orders it is about.
 *
 *   Status 3 order
 *   dari [Perlu konfirmasi] ① [Dikemas] ②
 *   ┌ [Selesai dikemas] ②  ┐ ┌ [Selesai dikemas] ②     ┐
 *   │ ▤ Ambil & Kemas      │ │ ⚡ Paksa Selesai Dikemas │
 *   └──────────────────────┘ └─────────────────────────┘
 *   ┌ [Dikemas] ①          ┐ ┌ [Perlu konfirmasi] ②    ┐
 *   │ → Maju ke Dikemas    │ │ ↶ Mundur ke Perlu …     │
 *   └──────────────────────┘ └─────────────────────────┘
 *
 * A box is there when it takes ONE of the ticked orders, and runs on those it takes
 * (a-bulk-action-counts-the-orders-it-takes). A popover under its button; on a phone a drawer.
 *
 * ⚠ SELESAI DIKEMAS IS NEVER A PLAIN MOVE (the-item-scans-live-on-the-page,
 * a-warehouse-may-force-an-order-to-picked-without-scanning): the Dikemas orders go there through the pick, or forced.
 */
export function BulkStatusPopup({
  orders,
  onPick,
  onForce,
  onMove,
}: {
  /** The ticked orders. */
  orders: Order[];
  /** Ambil & Kemas: opens the pick of the Dikemas ones. */
  onPick: () => void;
  /** Paksa Selesai Dikemas: the Dikemas ones, after one confirm. */
  onForce: () => void;
  /** A move of the ones that allow it, after its confirm. */
  onMove: (to: WarehouseStep) => void;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const [open, setOpen] = useState(false);

  const statuses = orders.map((order) => order.status);
  const countOf = (status: OrderStatus) => statuses.filter((other) => other === status).length;
  const movable = statuses.filter(hasMove).length;
  const pickable = countOf(OrderStatus.PROCESSED);
  const from = [...new Set(statuses)].sort((a, b) => a - b);

  // The button takes the focus before the act's dialog opens, so closing that dialog comes back to it — not to a box that
  // has left with the popup.
  const trigger = useRef<HTMLButtonElement>(null);
  const run = (act: () => void) => () => {
    trigger.current?.focus();
    setOpen(false);
    act();
  };

  const title = t("warehouseOrders.pickStation.statusPopup.titleMany", { count: orders.length });
  const now = (
    <Flex align="center" gap="2" rowGap="1.5" wrap="wrap" data-testid="pick-queue-bulk-from">
      <Text fontSize="xs" color="fg.muted">
        {t("warehouseOrders.pickStation.statusPopup.now")}
      </Text>
      {from.map((status) => (
        <StatusCount key={status} status={status} n={countOf(status)} testId={`pick-queue-bulk-from-${status}`} />
      ))}
    </Flex>
  );
  const boxes = (
    <MoveBoxes emptyTestId="pick-queue-bulk-empty">
      {pickable > 0 && (
        <MoveBox
          to={OrderStatus.PACKED}
          count={pickable}
          icon={ClipboardList}
          label={t("warehouseOrders.pickStation.statusPopup.pick")}
          palette="brand"
          main
          testId="pick-queue-bulk-pick"
          onClick={run(onPick)}
        />
      )}
      {pickable > 0 && (
        <MoveBox
          to={OrderStatus.PACKED}
          count={pickable}
          icon={Zap}
          label={t("warehouseOrders.pickStation.force")}
          palette="warning"
          testId="pick-queue-bulk-force"
          onClick={run(onForce)}
        />
      )}
      {bulkMoves(statuses).map(({ to, count }) => {
        const goesBack = to === "toConfirm";

        return (
          <MoveBox
            key={to}
            to={statusOfStep(to)}
            count={count}
            icon={moveIcon(to, goesBack)}
            label={t(`warehouseOrders.pickStation.statusPopup.${goesBack ? "backTo" : "forwardTo"}`, { step: t(stepLabelKey(to)) })}
            testId={`pick-queue-bulk-move-${to}`}
            onClick={run(() => onMove(to))}
          />
        );
      })}
    </MoveBoxes>
  );

  const button = (
    <Button ref={trigger} colorPalette="brand" data-testid="pick-queue-bulk-move">
      <Icon as={ArrowRight} boxSize="4" />
      {t("warehouseOrders.bulk.changeStep")}
      <TakesCount n={movable} of={orders.length} solid testId="pick-queue-bulk-move-count" />
    </Button>
  );

  if (phone) {
    return (
      <DialogSheet
        sheet
        open={open}
        onOpenChange={setOpen}
        trigger={button}
        title={title}
        body={
          <Stack gap="3">
            {now}
            {boxes}
          </Stack>
        }
        bodyProps={{ pb: "calc(env(safe-area-inset-bottom) + var(--chakra-spacing-4))" }}
        contentTestId="pick-queue-bulk-popup"
      />
    );
  }

  return (
    <Popover.Root open={open} onOpenChange={(e) => setOpen(e.open)} positioning={{ placement: "bottom-end" }} lazyMount unmountOnExit>
      <Popover.Trigger asChild>{button}</Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content w="24rem" maxW="calc(100vw - 2rem)" data-testid="pick-queue-bulk-popup">
            <Popover.Arrow />
            <Popover.Body p="3">
              <Stack gap="2.5">
                <Flex align="center" justify="space-between" gap="2" wrap="wrap">
                  <Text fontSize="sm" fontWeight="bold">
                    {title}
                  </Text>
                  {now}
                </Flex>
                {boxes}
              </Stack>
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}
