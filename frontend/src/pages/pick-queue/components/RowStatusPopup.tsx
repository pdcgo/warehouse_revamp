import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Flex, Icon, Popover, Portal, Stack, Text, chakra } from "@chakra-ui/react";
import { ChevronDown } from "lucide-react";

import { toaster } from "../../../components/feedback/Toaster";
import { useAuth } from "../../../features/auth/AuthContext";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import type { StepAct } from "../steps";
import { actIcon, actLabel, actPalette, actsOf, isMove, mainActOf, statusOfStep, stepOfAct } from "../steps";
import { useStepMove } from "../useStepMove";
import { ForceConfirm } from "./ForceConfirm";
import { MoveBox, MoveBoxes } from "./MoveBox";
import { MoveConfirm } from "./MoveConfirm";
import type { MoveAsk } from "./MoveConfirm";
import { refOf } from "./PickStation";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";

/** The pick's three and Validasi in a box's test id. */
const PICK_SLUGS = { pick: "pick", pickPack: "pick-pack", validate: "validate", force: "force" };

/** Whether this order's status opens the popup — for this person, in this warehouse, with a move left. */
export function statusOpens(order: Order, warehouseId: bigint | undefined, mayWrite: boolean): boolean {
  return mayWrite && warehouseId !== undefined && actsOf(order.status).length > 0;
}

/**
 * A ROW'S STATUS BADGE (a-row-status-popup-offers-picked-two-ways, the-pick-station-prototype-is-accepted) — on the
 * desktop row. A writer's badge opens the status popup: the acts this order has today (`actsOf`, the ⋯ menu's table) — a
 * plain move, asking in its own dialog; *Ambil* (the order's pick, opened at once, to mark it Pengemasan); *Ambil & Kemas*
 * (the same pick, to Selesai dikemas in one go); *Validasi* (this order's products scanned, then Selesai dikemas by itself);
 * *Paksa Selesai Dikemas* (one confirm, then the move with `forced`).
 * The acts are boxes, two to a row (MoveBox).
 *
 *   Ubah status #110                  dari [Pengambilan]
 *   ┌ [Pengemasan]             ┐ ┌ [Selesai dikemas]  ┐
 *   │ ▤ Ambil                  │ │ ▣ Ambil & Kemas    │
 *   └──────────────────────────┘ └────────────────────┘
 *   ┌ [Selesai dikemas]        ┐ ┌ [Selesai dikemas]  ┐
 *   │ ▦ Validasi               │ │ ⚡ Paksa Selesai …  │
 *   └──────────────────────────┘ └────────────────────┘
 *   ┌ [Perlu konfirmasi]       ┐ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
 *   │ ↶ Mundur ke Perlu …      │
 *   └──────────────────────────┘ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
 *
 * A monitoring team's badge, and an order with no move left, stay the plain badge. After a move the list re-reads, as
 * after the ⋯ menu's moves (the order leaves its step's tab; *Semua* shows its new badge).
 */
export function RowStatusPopup({
  order,
  warehouseId,
  mayWrite,
  onPick,
  onPickPack,
  onValidate,
  onBack,
}: {
  order: Order;
  /** The warehouse the list is — undefined for any other team. */
  warehouseId: bigint | undefined;
  /** Whether this person may move orders — false for a team they only monitor. */
  mayWrite: boolean;
  /** Ambil: opens this order's pick, to mark it Pengemasan. */
  onPick: (order: Order) => void;
  /** Ambil & Kemas: the same pick, to mark it Selesai dikemas in one go. */
  onPickPack: (order: Order) => void;
  /** Validasi: opens this order's scan of its products. */
  onValidate: (order: Order) => void;
  /** Back to Perlu konfirmasi: opens the page's step-back dialog, which asks the reason — the one the ⋯ and the bulk bar open. */
  onBack: (order: Order) => void;
}) {
  // A monitor's badge stays a badge; so does an order with no move left here.
  if (warehouseId === undefined || !statusOpens(order, warehouseId, mayWrite)) {
    return <WarehouseStatusBadge status={order.status} />;
  }

  return (
    <StatusPopup
      order={order}
      warehouseId={warehouseId}
      onPick={onPick}
      onPickPack={onPickPack}
      onValidate={onValidate}
      onBack={onBack}
    />
  );
}

function StatusPopup({
  order,
  warehouseId,
  onPick,
  onPickPack,
  onValidate,
  onBack,
}: {
  order: Order;
  warehouseId: bigint;
  onPick: (order: Order) => void;
  onPickPack: (order: Order) => void;
  onValidate: (order: Order) => void;
  onBack: (order: Order) => void;
}) {
  const { t } = useTranslation();
  const { identity } = useAuth();
  const { move, busy } = useStepMove(warehouseId);
  const [open, setOpen] = useState(false);
  const [forcing, setForcing] = useState(false);
  // A move forward waits on its confirm, as from the ⋯ (a-move-confirms-first-and-a-bulk-one-lists-its-orders).
  const [asking, setAsking] = useState<MoveAsk | null>(null);

  const ref = refOf(order);

  // Closed by a box: the badge takes the focus before the act's dialog opens, so closing that dialog comes back to it.
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    trigger.current?.focus();
    setOpen(false);
  };

  function run(act: StepAct) {
    close();

    if (act === "pick") onPick(order);
    else if (act === "pickPack") onPickPack(order);
    else if (act === "validate") onValidate(order);
    else if (act === "force") setForcing(true);
    else if (act === "toConfirm") onBack(order);
    else setAsking({ list: [order], to: act, skipped: 0 });
  }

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
                    {actsOf(order.status).map((act) => {
                      const main = act === mainActOf(order.status);

                      return (
                        <MoveBox
                          key={act}
                          to={statusOfStep(stepOfAct(act))}
                          icon={actIcon(act)}
                          label={actLabel(act, t)}
                          palette={actPalette(act, main)}
                          main={main}
                          disabled={busy && isMove(act)}
                          testId={isMove(act) ? `pick-queue-status-move-${order.id}-${act}` : `pick-queue-status-${PICK_SLUGS[act]}-${order.id}`}
                          onClick={() => run(act)}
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
