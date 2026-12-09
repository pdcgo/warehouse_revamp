import { useQuery } from "@tanstack/react-query";
import { Code, ConnectError } from "@connectrpc/connect";

import { shipmentTrackingClient } from "../../api/clients";
import { key } from "../../api/queryClient";
import {
  ShipmentTrackingState,
  type ShipmentTrackingGetResponse,
} from "../../gen/warehouse/shipment/v1/tracking_pb";

// A RESI'S COURIER TRACKING, ON THE ORDER PAGES (an-orders-tracking-is-read-through-biteship; the look:
// the-biteship-tracking-design-is-accepted). Shipment reads it through Biteship and keeps the last answer per courier +
// resi (30 minutes, a final status for good), so opening an order again costs no lookup — the screen simply asks on
// every open (HARD RULE 10) and the server decides whether Biteship is asked.
//
// Tracking REPORTS only: nothing here moves the order's status.
//
// The answer is read into ONE of the shapes below, so the two pages and the chip/trail components never re-derive
// "what does this state mean" from the raw response.

/** One line of the courier's history, newest first. */
export interface TrackingEvent {
  /** Unix seconds; 0 = the courier gave no time. */
  at: bigint;
  /** Biteship's status word, snake_case (`in_transit`) — named by `trackingStatusLabel`. */
  status: string;
  /** The courier's own note, as the courier wrote it (often English, upper case). */
  note: string;
}

/**
 * What the order pages draw for a resi's tracking:
 *
 *   idle           no read: the order has no resi or no courier
 *   loading        the read is on its way
 *   hidden         the server would not answer THIS caller (PermissionDenied — a monitor's read-only seat): today's screen
 *   notConfigured  no Biteship key on this server: EXACTLY today's screen, its ⚠ mark included
 *   notTrackable   the courier has no Biteship code — no chip, a line pointing at the courier's site
 *   notFound       Biteship does not know the resi (yet) — no chip, a line saying it usually shows in a few hours
 *   failed         the lookup (or the read itself) failed and nothing is kept — no chip, a line saying so
 *   trail          Biteship's answer: the chip and the rail; `stale` = the latest lookup failed and this is the kept copy
 */
export type TrackingRead =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "hidden" }
  | { kind: "notConfigured" }
  | { kind: "notTrackable" }
  | { kind: "notFound" }
  | { kind: "failed" }
  | { kind: "trail"; status: string; history: TrackingEvent[]; readAt: bigint; stale: boolean };

/** The response (or the read's error) as the screens draw it — pure, so the stories and the unit test pin it. */
export function trackingReadOf(args: {
  asked: boolean;
  data?: ShipmentTrackingGetResponse;
  error?: unknown;
}): TrackingRead {
  const { asked, data, error } = args;

  if (!asked) return { kind: "idle" };

  if (error) {
    // A read refused to this caller is not a failure of the courier's: the page reads as it did before tracking.
    return ConnectError.from(error).code === Code.PermissionDenied ? { kind: "hidden" } : { kind: "failed" };
  }

  if (!data) return { kind: "loading" };

  switch (data.state) {
    case ShipmentTrackingState.NOT_CONFIGURED:
      return { kind: "notConfigured" };
    case ShipmentTrackingState.NOT_TRACKABLE:
      return { kind: "notTrackable" };
    case ShipmentTrackingState.NOT_FOUND:
      return { kind: "notFound" };
    case ShipmentTrackingState.TRACKED:
    case ShipmentTrackingState.LOOKUP_FAILED: {
      const history = data.history.map((event) => ({
        at: event.time?.seconds ?? 0n,
        status: event.status,
        note: event.note,
      }));
      const stale = data.state === ShipmentTrackingState.LOOKUP_FAILED;

      // A failed lookup with NO kept copy has nothing to draw but the failure.
      if (stale && data.status === "" && history.length === 0) {
        return { kind: "failed" };
      }

      return { kind: "trail", status: data.status, history, readAt: data.readAt?.seconds ?? 0n, stale };
    }
    default:
      // UNSPECIFIED, or a state this build does not know: draw nothing new rather than guess.
      return { kind: "hidden" };
  }
}

/**
 * The tracking of an order's resi. Asked only when the order has both a courier and a resi — whatever the order's status
 * (the decision's flow asks on every open; a resi printed before the handover answers *not found yet*). One request per
 * page open: the page reads it once and hands the answer to the parts that draw it.
 */
export function useShipmentTracking(channelId: bigint | undefined, resi: string | undefined): TrackingRead {
  const id = channelId ?? 0n;
  const number = (resi ?? "").trim();
  const asked = id > 0n && number !== "";

  const query = useQuery({
    queryKey: key.shipmentTracking({ channelId: id.toString(), resi: number }),
    enabled: asked,
    // A refusal is an answer, not a dropped connection — the default's one retry would only ask twice.
    retry: (count, err) => count < 1 && ConnectError.from(err).code !== Code.PermissionDenied,
    queryFn: () => shipmentTrackingClient.shipmentTrackingGet({ shipmentChannelId: id, resi: number }),
  });

  return trackingReadOf({ asked, data: query.data, error: query.isError ? query.error : undefined });
}

/** The chip's colour — categorical, as the order status badge's: in transit reads blue like *Dikirim*. */
export function trackingChipPalette(status: string): string {
  switch (status) {
    case "delivered":
      return "success";
    case "returned":
      return "error";
    case "cancelled":
    case "disposed":
      return "gray";
    default:
      return "blue";
  }
}
