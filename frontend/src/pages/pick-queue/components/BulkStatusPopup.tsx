import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Flex, Icon, Popover, Portal, Stack, Text } from "@chakra-ui/react";
import { ArrowRight } from "lucide-react";

import { DialogSheet } from "../../../components/chrome/DialogSheet";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import type { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../../layouts/shell";
import type { BulkStepAct } from "../steps";
import { actIcon, actLabel, actPalette, actsOf, bulkActs, isMove, mainActOf, statusOfStep, statusesInOrder, stepOfAct } from "../steps";
import { MoveBox, MoveBoxes, StatusCount, TakesCount } from "./MoveBox";

/** The pick's three in a box's test id. */
const PICK_SLUGS = { pick: "pick", pickPack: "pick-pack", force: "force" };

/**
 * UBAH STATUS FOR THE TICKED ORDERS — the row's status popup (RowStatusPopup) over several orders: the same boxes, each
 * status in one pill with how many of the ticked orders it is about.
 *
 *   Status 3 order
 *   dari [Perlu konfirmasi] ① [Pengambilan] ②
 *   ┌ [Pengambilan] ①       ┐ ┌ [Pengemasan] ③          ┐
 *   │ → Maju ke Pengambilan │ │ ▤ Ambil                 │
 *   └───────────────────────┘ └─────────────────────────┘
 *   ┌ [Selesai dikemas] ③   ┐ ┌ [Selesai dikemas] ③     ┐
 *   │ ▣ Ambil & Kemas       │ │ ⚡ Paksa Selesai …       │
 *   └───────────────────────┘ └─────────────────────────┘
 *   ┌ [Perlu konfirmasi] ②  ┐ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
 *   │ ↶ Mundur ke Perlu …   │
 *   └───────────────────────┘ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
 *
 * An order with no act left — handed over, cancelled — is not among them: the popup is about the ones that move.
 *
 * A box is there when it takes ONE of the ticked orders, and runs on those it takes
 * (a-bulk-action-counts-the-orders-it-takes) — which acts, and on which statuses, is steps.ts's one table (`bulkActs`). The
 * box on the main tone is the ticked orders' normal next act, when they are all at one status. A popover under its button;
 * on a phone a drawer.
 */
export function BulkStatusPopup({
  orders,
  onAct,
}: {
  /** The ticked orders. */
  orders: Order[];
  /** An act on the ones that have it. */
  onAct: (act: BulkStepAct) => void;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const [open, setOpen] = useState(false);

  // Only the orders that have an act: one handed over, or cancelled, is neither counted nor named here.
  const statuses = orders.map((order) => order.status).filter((status) => actsOf(status).length > 0);
  const countOf = (status: OrderStatus) => statuses.filter((other) => other === status).length;
  const from = statusesInOrder(statuses);

  const mainAct = from.length === 1 ? mainActOf(from[0]!) : undefined;

  // The button takes the focus before the act's dialog opens, so closing that dialog comes back to it — not to a box that
  // has left with the popup.
  const trigger = useRef<HTMLButtonElement>(null);
  const run = (act: () => void) => () => {
    trigger.current?.focus();
    setOpen(false);
    act();
  };

  const title = t("warehouseOrders.pickStation.statusPopup.titleMany", { count: statuses.length });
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
      {bulkActs(statuses).map(({ act, count }) => (
        <MoveBox
          key={act}
          to={statusOfStep(stepOfAct(act))}
          count={count}
          icon={actIcon(act)}
          label={actLabel(act, t)}
          palette={actPalette(act, act === mainAct)}
          main={act === mainAct}
          testId={`pick-queue-bulk-${isMove(act) ? `move-${act}` : PICK_SLUGS[act]}`}
          onClick={run(() => onAct(act))}
        />
      ))}
    </MoveBoxes>
  );

  const button = (
    <Button ref={trigger} colorPalette="brand" data-testid="pick-queue-bulk-move">
      <Icon as={ArrowRight} boxSize="4" />
      {t("warehouseOrders.bulk.changeStep")}
      <TakesCount n={statuses.length} of={orders.length} solid testId="pick-queue-bulk-move-count" />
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
            {/* Every act at once is taller than a short screen: it scrolls inside. */}
            <Popover.Body p="3" minH="0" overflowY="auto">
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
