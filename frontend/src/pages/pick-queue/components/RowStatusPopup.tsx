import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Button, Field, Flex, Icon, Popover, Portal, Stack, Text, Textarea, chakra } from "@chakra-ui/react";
import { ChevronDown, ScanBarcode, Zap } from "lucide-react";

import { toaster } from "../../../components/feedback/Toaster";
import { useAuth } from "../../../features/auth/AuthContext";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import type { WarehouseStep } from "../steps";
import { STEP_MOVES, isBack, moveIcon, stepLabelKey, stepOfStatus } from "../steps";
import { useStepMove } from "../useStepMove";
import { ForceConfirm } from "./ForceConfirm";
import { MoveConfirm } from "./MoveConfirm";
import type { MoveAsk } from "./MoveConfirm";
import { refOf } from "./PickStation";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";

/**
 * A ROW'S STATUS BADGE (a-row-status-popup-offers-picked-two-ways, the-pick-station-prototype-is-accepted) — on the
 * desktop row and the phone block. A writer's badge opens the status popup: the moves this order may make today
 * (STEP_MOVES, the ⋯ menu's table; a move back asks its note inside), and for a Dikonfirmasi order Packed two ways —
 * *Kemas dengan scan* (the station with THIS order in it) and *Paksa Dikemas* (one confirm, then the move with `forced`).
 * A monitoring team's badge, and an order with no move left, stay the plain badge. After a move the list re-reads, as
 * after the ⋯ menu's moves (the order leaves its step's tab; *Semua* shows its new badge).
 */
export function RowStatusPopup({
  order,
  warehouseId,
  mayWrite,
  onPackWithScan,
}: {
  order: Order;
  /** The warehouse the list is — undefined for any other team. */
  warehouseId: bigint | undefined;
  /** Whether this person may move orders — false for a team they only monitor. */
  mayWrite: boolean;
  /** Kemas dengan scan: opens the station with this order inside. */
  onPackWithScan: (order: Order) => void;
}) {
  const step = stepOfStatus(order.status);
  const moves: WarehouseStep[] = step ? STEP_MOVES[step] : [];
  const confirmed = order.status === OrderStatus.PROCESSED;

  // A monitor's badge stays a badge; so does an order with no move left here.
  if (!mayWrite || warehouseId === undefined || (moves.length === 0 && !confirmed)) {
    return <WarehouseStatusBadge status={order.status} />;
  }

  return <StatusPopup order={order} warehouseId={warehouseId} moves={moves} onPackWithScan={onPackWithScan} />;
}

function StatusPopup({
  order,
  warehouseId,
  moves,
  onPackWithScan,
}: {
  order: Order;
  warehouseId: bigint;
  moves: WarehouseStep[];
  onPackWithScan: (order: Order) => void;
}) {
  const { t } = useTranslation();
  const { identity } = useAuth();
  const { move, busy } = useStepMove(warehouseId);
  const [open, setOpen] = useState(false);
  const [back, setBack] = useState(false);
  const [reason, setReason] = useState("");
  const [forcing, setForcing] = useState(false);
  // A move forward waits on its confirm, as from the ⋯ (a-move-confirms-first-and-a-bulk-one-lists-its-orders).
  const [asking, setAsking] = useState<MoveAsk | null>(null);

  const step = stepOfStatus(order.status);
  const confirmed = order.status === OrderStatus.PROCESSED;
  const ref = refOf(order);

  function close() {
    setOpen(false);
    setBack(false);
    setReason("");
  }

  // The ⋯ menu's move, with its toast; the list re-reads (useOrderStatusChange invalidates the orders).
  async function moveTo(to: WarehouseStep, note = "") {
    await move([order], to, { note });
    close();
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
    // not a click on the row, which opens the pick page.
    <chakra.span display="inline-flex" onClick={(e) => e.stopPropagation()}>
      <Popover.Root
        open={open}
        onOpenChange={(e) => (e.open ? setOpen(true) : close())}
        positioning={{ placement: "bottom-start" }}
        lazyMount
        unmountOnExit
      >
        <Popover.Trigger asChild>
          <chakra.button
            type="button"
            display="inline-flex"
            alignItems="center"
            gap="0.5"
            cursor="pointer"
            rounded="sm"
            aria-label={t("warehouseOrders.pickStation.statusPopup.open", { ref })}
            data-testid={`pick-queue-status-${order.id}`}
            data-status={order.status}
          >
            <WarehouseStatusBadge status={order.status} />
            <Icon as={ChevronDown} boxSize="3.5" color="fg.muted" />
          </chakra.button>
        </Popover.Trigger>
        <Portal>
          <Popover.Positioner>
            <Popover.Content w="80" maxW="calc(100vw - 2rem)" data-testid={`pick-queue-status-popup-${order.id}`}>
              <Popover.Arrow />
              <Popover.Body p="3">
                <Stack gap="2.5">
                  <Flex align="center" gap="2">
                    <Text fontSize="sm" fontWeight="bold" flex="1" minW="0" truncate>
                      {t("warehouseOrders.pickStation.statusPopup.title")} · {ref}
                    </Text>
                    <Text fontSize="xs" color="fg.muted">
                      {t("warehouseOrders.pickStation.statusPopup.now")}
                    </Text>
                    <WarehouseStatusBadge status={order.status} />
                  </Flex>

                  {back ? (
                    // A MOVE BACK asks its note here, as the step-back dialog does — the same warning and a required reason.
                    <Stack gap="2" data-testid={`pick-queue-status-back-${order.id}`}>
                      <Alert.Root status="warning" size="sm">
                        <Alert.Indicator />
                        <Alert.Description fontSize="xs">{t("warehouseOrders.back.warning")}</Alert.Description>
                      </Alert.Root>
                      <Field.Root required>
                        <Field.Label>
                          {t("warehouseOrders.back.reason")}
                          <Field.RequiredIndicator />
                        </Field.Label>
                        <Textarea
                          rows={2}
                          value={reason}
                          placeholder={t("warehouseOrders.back.reasonPlaceholder")}
                          data-testid={`pick-queue-status-reason-${order.id}`}
                          onChange={(e) => setReason(e.target.value)}
                        />
                      </Field.Root>
                      <Flex gap="2" justify="flex-end">
                        <Button size="xs" variant="ghost" onClick={() => setBack(false)}>
                          {t("common.cancel")}
                        </Button>
                        <Button
                          size="xs"
                          colorPalette="warning"
                          disabled={reason.trim() === ""}
                          loading={busy}
                          data-testid={`pick-queue-status-back-confirm-${order.id}`}
                          onClick={() => void moveTo("toConfirm", reason.trim())}
                        >
                          {t("warehouseOrders.back.confirm")}
                        </Button>
                      </Flex>
                    </Stack>
                  ) : (
                    <Stack gap="1.5">
                      {confirmed && (
                        <>
                          <Button
                            colorPalette="brand"
                            justifyContent="flex-start"
                            textAlign="start"
                            whiteSpace="normal"
                            h="auto"
                            py="2"
                            data-testid={`pick-queue-status-scan-${order.id}`}
                            onClick={() => {
                              close();
                              onPackWithScan(order);
                            }}
                          >
                            <Icon as={ScanBarcode} boxSize="4" />
                            <Stack gap="0" align="flex-start">
                              <Text>{t("warehouseOrders.pickStation.statusPopup.scan")}</Text>
                              <Text fontSize="xs" fontWeight="normal" opacity={0.85}>
                                {t("warehouseOrders.pickStation.statusPopup.scanHint")}
                              </Text>
                            </Stack>
                          </Button>
                          <Button
                            variant="outline"
                            colorPalette="warning"
                            justifyContent="flex-start"
                            textAlign="start"
                            whiteSpace="normal"
                            h="auto"
                            py="2"
                            data-testid={`pick-queue-status-force-${order.id}`}
                            onClick={() => {
                              close();
                              setForcing(true);
                            }}
                          >
                            <Icon as={Zap} boxSize="4" />
                            <Stack gap="0" align="flex-start">
                              <Text>{t("warehouseOrders.pickStation.force")}</Text>
                              <Text fontSize="xs" fontWeight="normal" color="fg.muted">
                                {t("warehouseOrders.pickStation.statusPopup.forceHint")}
                              </Text>
                            </Stack>
                          </Button>
                        </>
                      )}
                      {moves.map((to) => {
                        const goesBack = step !== undefined && isBack(step, to);

                        return (
                          <Button
                            key={to}
                            variant="outline"
                            justifyContent="flex-start"
                            loading={busy && !goesBack}
                            data-testid={`pick-queue-status-move-${order.id}-${to}`}
                            onClick={() => {
                              if (goesBack) {
                                setBack(true);
                                return;
                              }
                              close();
                              setAsking({ list: [order], to, skipped: 0 });
                            }}
                          >
                            <Icon as={moveIcon(to, goesBack)} boxSize="4" />
                            {t("warehouseOrders.pickStation.statusPopup.moveTo", { step: t(stepLabelKey(to)) })}
                          </Button>
                        );
                      })}
                    </Stack>
                  )}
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
