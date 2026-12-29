import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Flex, Icon, Popover, Portal, Stack, Text, chakra } from "@chakra-ui/react";
import { ChevronDown, ClipboardList, Zap } from "lucide-react";

import { toaster } from "../../../components/feedback/Toaster";
import { useAuth } from "../../../features/auth/AuthContext";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import type { WarehouseStep } from "../steps";
import { STEP_MOVES, isBack, moveIcon, statusOfStep, stepLabelKey, stepOfStatus } from "../steps";
import { useStepMove } from "../useStepMove";
import { ForceConfirm } from "./ForceConfirm";
import { MoveBox, MoveBoxes } from "./MoveBox";
import { MoveConfirm } from "./MoveConfirm";
import type { MoveAsk } from "./MoveConfirm";
import { refOf } from "./PickStation";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";

/** Whether this order's status opens the popup — for this person, in this warehouse, with a move left. */
export function statusOpens(order: Order, warehouseId: bigint | undefined, mayWrite: boolean): boolean {
  const step = stepOfStatus(order.status);
  const moves = step ? STEP_MOVES[step].length : 0;

  return mayWrite && warehouseId !== undefined && (moves > 0 || order.status === OrderStatus.PROCESSED);
}

/**
 * A ROW'S STATUS BADGE (a-row-status-popup-offers-picked-two-ways, the-pick-station-prototype-is-accepted) — on the
 * desktop row. A writer's badge opens the status popup: the moves this order may make today
 * (STEP_MOVES, the ⋯ menu's table), each asking in its own dialog, and for a Dikonfirmasi order Packed two ways —
 * *Ambil & Kemas* (the order's pick, opened at once) and *Paksa Dikemas* (one confirm, then the move with `forced`).
 * The moves are boxes, two to a row (MoveBox).
 *
 *   Ubah status #110                  dari [Dikemas]
 *   ┌ [Selesai dikemas]  ┐ ┌ [Selesai dikemas]       ┐
 *   │ ▤ Ambil & Kemas    │ │ ⚡ Paksa Selesai Dikemas │
 *   └────────────────────┘ └─────────────────────────┘
 *   ┌ [Perlu konfirmasi] ┐ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
 *   │ ↶ Mundur ke Perlu… │
 *   └────────────────────┘ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
 *
 * A monitoring team's badge, and an order with no move left, stay the plain badge. After a move the list re-reads, as
 * after the ⋯ menu's moves (the order leaves its step's tab; *Semua* shows its new badge).
 */
export function RowStatusPopup({
  order,
  warehouseId,
  mayWrite,
  onPick,
  onBack,
}: {
  order: Order;
  /** The warehouse the list is — undefined for any other team. */
  warehouseId: bigint | undefined;
  /** Whether this person may move orders — false for a team they only monitor. */
  mayWrite: boolean;
  /** Ambil & Kemas: opens this order's pick. */
  onPick: (order: Order) => void;
  /** Back to Perlu konfirmasi: opens the page's step-back dialog, which asks the reason — the one the ⋯ and the bulk bar open. */
  onBack: (order: Order) => void;
}) {
  const step = stepOfStatus(order.status);
  const moves: WarehouseStep[] = step ? STEP_MOVES[step] : [];

  // A monitor's badge stays a badge; so does an order with no move left here.
  if (warehouseId === undefined || !statusOpens(order, warehouseId, mayWrite)) {
    return <WarehouseStatusBadge status={order.status} />;
  }

  return <StatusPopup order={order} warehouseId={warehouseId} moves={moves} onPick={onPick} onBack={onBack} />;
}

function StatusPopup({
  order,
  warehouseId,
  moves,
  onPick,
  onBack,
}: {
  order: Order;
  warehouseId: bigint;
  moves: WarehouseStep[];
  onPick: (order: Order) => void;
  onBack: (order: Order) => void;
}) {
  const { t } = useTranslation();
  const { identity } = useAuth();
  const { move, busy } = useStepMove(warehouseId);
  const [open, setOpen] = useState(false);
  const [forcing, setForcing] = useState(false);
  // A move forward waits on its confirm, as from the ⋯ (a-move-confirms-first-and-a-bulk-one-lists-its-orders).
  const [asking, setAsking] = useState<MoveAsk | null>(null);

  const step = stepOfStatus(order.status);
  const confirmed = order.status === OrderStatus.PROCESSED;
  const ref = refOf(order);

  // Closed by a box: the badge takes the focus before the act's dialog opens, so closing that dialog comes back to it.
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    trigger.current?.focus();
    setOpen(false);
  };

  async function force() {
    const [result] = await move([order], "packed", { quiet: true, forced: true });

    if (result?.moved) {
      toaster.create({ type: "success", title: t("warehouseOrders.pickStation.statusPopup.forcedToast", { ref }) });
      return;
    }

    toaster.create({
      type: "error",
      title: t("warehouseOrders.pickStation.refused", { reason: result?.refusedReason ?? t("warehouseOrders.pickStation.moveFailed") }),
    });
  }

  return (
    // A click anywhere in here — the badge, the popup, the confirm (portalled, but still inside in React's tree) — is
    // not a click on the row, which ticks it.
    <chakra.span display="inline-flex" onClick={(e) => e.stopPropagation()}>
      <Popover.Root
        open={open}
        onOpenChange={(e) => setOpen(e.open)}
        positioning={{ placement: "bottom-start" }}
        lazyMount
        unmountOnExit
      >
        <Popover.Trigger asChild>
          <chakra.button
            ref={trigger}
            type="button"
            display="inline-flex"
            alignItems="center"
            gap="0.5"
            cursor="pointer"
            rounded="sm"
            // THE WHOLE CELL IS THE BADGE'S: its click area is stretched over the table cell it stands in (the cell is
            // `position: relative`), so a click anywhere there opens the popup and a second one closes it.
            _after={{ content: '""', position: "absolute", inset: "0" }}
            // The reprint badge under it is covered by that area, so its hover words are said from here.
            title={order.reprintLabel ? t("orders.reprintLabel.badgeHint") : undefined}
            aria-label={t("warehouseOrders.pickStation.statusPopup.open", { ref: `#${order.id}` })}
            data-testid={`pick-queue-status-${order.id}`}
            data-status={order.status}
          >
            <WarehouseStatusBadge status={order.status} />
            <Icon as={ChevronDown} boxSize="3.5" color="fg.muted" />
          </chakra.button>
        </Popover.Trigger>
        <Portal>
          <Popover.Positioner>
            <Popover.Content w="22rem" maxW="calc(100vw - 2rem)" data-testid={`pick-queue-status-popup-${order.id}`}>
              <Popover.Arrow />
              <Popover.Body p="3">
                <Stack gap="2.5">
                  <Flex align="center" gap="2">
                    <Text fontSize="sm" fontWeight="bold" flex="1" minW="0" truncate>
                      {t("warehouseOrders.pickStation.statusPopup.title")} #{String(order.id)}
                    </Text>
                    <Text fontSize="xs" color="fg.muted">
                      {t("warehouseOrders.pickStation.statusPopup.now")}
                    </Text>
                    <WarehouseStatusBadge status={order.status} />
                  </Flex>

                  <MoveBoxes emptyTestId={`pick-queue-status-empty-${order.id}`}>
                    {confirmed && (
                      <MoveBox
                        to={OrderStatus.PACKED}
                        icon={ClipboardList}
                        label={t("warehouseOrders.pickStation.statusPopup.pick")}
                        palette="brand"
                        main
                        testId={`pick-queue-status-pick-${order.id}`}
                        onClick={() => {
                          close();
                          onPick(order);
                        }}
                      />
                    )}
                    {confirmed && (
                      <MoveBox
                        to={OrderStatus.PACKED}
                        icon={Zap}
                        label={t("warehouseOrders.pickStation.force")}
                        palette="warning"
                        testId={`pick-queue-status-force-${order.id}`}
                        onClick={() => {
                          close();
                          setForcing(true);
                        }}
                      />
                    )}
                    {moves.map((to) => {
                      const goesBack = step !== undefined && isBack(step, to);

                      return (
                        <MoveBox
                          key={to}
                          to={statusOfStep(to)}
                          icon={moveIcon(to, goesBack)}
                          label={t(`warehouseOrders.pickStation.statusPopup.${goesBack ? "backTo" : "forwardTo"}`, { step: t(stepLabelKey(to)) })}
                          disabled={busy}
                          testId={`pick-queue-status-move-${order.id}-${to}`}
                          onClick={() => {
                            close();
                            if (goesBack) {
                              onBack(order);
                              return;
                            }
                            setAsking({ list: [order], to, skipped: 0 });
                          }}
                        />
                      );
                    })}
                  </MoveBoxes>
                </Stack>
              </Popover.Body>
            </Popover.Content>
          </Popover.Positioner>
        </Portal>
      </Popover.Root>

      <MoveConfirm
        ask={asking}
        onClose={() => setAsking(null)}
        onConfirm={async () => {
          if (asking) await move([order], asking.to);
        }}
      />
      <ForceConfirm
        open={forcing}
        orderRef={ref}
        order={order}
        who={identity?.username ?? "—"}
        onClose={() => setForcing(false)}
        onConfirm={async () => {
          setForcing(false);
          await force();
        }}
      />
    </chakra.span>
  );
}
