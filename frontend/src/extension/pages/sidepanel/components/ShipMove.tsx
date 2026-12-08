import { useState } from "react";
import { Alert, Box, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../../api/clients";
import { orderStatusLabelKey } from "../../../../components/badges/OrderStatusBadge";
import { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import { useSyncStatus } from "../queries";
import type { ShipAnswerOf, ShipPick, SyncTarget } from "../shipMove";
import { usePushTeam } from "./TeamField";

// SINKRONKAN STATUS, FROM THE PRESS TO ITS ANSWER (the-panel-sets-dikirim-when-shopee-has-shipped, its 🔄 *One
// Sinkronkan status for Dikirim AND Selesai*) — shared by the order list (several at once) and the order card (that
// one): ask → the confirm (ShipConfirm) → OrderStatusChange for the panel's team, one call per target, Dikirim before
// Selesai (`useSyncStatus`, which re-reads the marks) → the answer said in place (ShipResult).

/** What the last Sinkronkan status answered: the picks it took, and the outcome per order — or why no call answered. */
export type ShipAnswer = { picks: ShipPick[] } & ShipAnswerOf;

/** The ask, the move and its answer — `ask(picks)` opens the confirm, `confirm` (its yes) moves them. */
export function useShipMove() {
  const teamId = usePushTeam();
  const sync = useSyncStatus();
  const [asking, setAsking] = useState<ShipPick[] | null>(null);
  const [answer, setAnswer] = useState<ShipAnswer | null>(null);

  // The confirm's yes. A failed call is said in place too (never a dialog left open): the dialog closes either way.
  // Resolves true once the server answered any of it (each order moved or refused) — the list then clears its ticks.
  const confirm = async (): Promise<boolean> => {
    const picks = asking;

    if (picks === null || picks.length === 0) {
      return false;
    }

    let answered: ShipAnswerOf;
    try {
      answered = await sync.mutateAsync({ teamId, picks });
    } catch (err) {
      // runSyncMoves answers every call's failure itself; this is only a guard, so the press never ends unsaid.
      answered = { failed: rpcError(err) };
    }
    setAnswer({ picks, ...answered });

    return "outcome" in answered;
  };

  return { asking, ask: setAsking, close: () => setAsking(null), confirm, answer, busy: sync.isPending };
}

/**
 * THE ANSWER, IN PLACE — how many moved, per status they reached (the card: "Pesanan dipindah ke Dikirim / Selesai",
 * the web app's toast words), then each move that did not happen: the order, the status it was not moved to, and the
 * server's reason (or the failed call's words); a call nothing answered says so with its error. A two-move order whose
 * Selesai was refused shows in both: moved to Dikirim, not moved to Selesai. Test ids: `swx-ship-result` (`data-moved`,
 * `data-refused`, or `data-state="failed"`), `swx-ship-moved` (+ one line per status, `swx-ship-moved-<shipped|completed>`),
 * `swx-ship-refused-<order_sn>` (`data-to`).
 */
export function ShipResult({ answer }: { answer: ShipAnswer }) {
  const { t } = useTranslation();
  const label = (status: OrderStatus) => t(orderStatusLabelKey(status));

  if ("failed" in answer) {
    return (
      <Alert.Root status="error" data-testid="swx-ship-result" data-state="failed">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{t("swx:panel.ship.failed")}</Alert.Title>
          <Alert.Description data-testid="swx-ship-failed">{answer.failed}</Alert.Description>
        </Alert.Content>
      </Alert.Root>
    );
  }

  const { moved, refused } = answer.outcome;
  const reached = (to: SyncTarget) => moved.filter((m) => m.to === to).length;
  const lines = ([OrderStatus.SHIPPED, OrderStatus.COMPLETED] as const).filter((to) => reached(to) > 0);

  return (
    <Alert.Root
      status={refused.length === 0 ? "success" : moved.length === 0 ? "error" : "warning"}
      data-testid="swx-ship-result"
      data-moved={moved.length}
      data-refused={refused.length}
    >
      <Alert.Indicator />
      <Alert.Content>
        {moved.length > 0 && (
          <Alert.Title data-testid="swx-ship-moved">
            {lines.map((to) => (
              <Box as="span" display="block" key={to} data-testid={`swx-ship-moved-${to === OrderStatus.SHIPPED ? "shipped" : "completed"}`}>
                {answer.picks.length === 1
                  ? t("swx:panel.ship.movedOne", { status: label(to) })
                  : t("swx:panel.ship.moved", { n: reached(to), status: label(to) })}
              </Box>
            ))}
          </Alert.Title>
        )}
        {refused.length > 0 && (
          <Stack gap="1" mt={moved.length > 0 ? "1" : "0"}>
            <Text fontWeight="bold" fontSize="sm">
              {t("swx:panel.ship.refused", { n: refused.length })}
            </Text>
            {refused.map(({ pick, to, reason }) => (
              <Text
                key={pick.orderSn}
                fontSize="sm"
                data-testid={`swx-ship-refused-${pick.orderSn}`}
                data-to={to === OrderStatus.SHIPPED ? "shipped" : "completed"}
              >
                <Box as="span" fontFamily="mono" fontWeight="bold">
                  {pick.orderSn}
                </Box>{" "}
                <Box as="span" color="fg.muted">
                  {t("swx:panel.ship.toStatus", { status: label(to) })}
                </Box>
                {" — "}
                {reason !== "" ? reason : t("swx:panel.ship.noReason")}
              </Text>
            ))}
          </Stack>
        )}
      </Alert.Content>
    </Alert.Root>
  );
}
