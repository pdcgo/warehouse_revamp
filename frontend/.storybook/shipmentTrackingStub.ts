// A RESI'S COURIER TRACKING IN A STORY (an-orders-tracking-is-read-through-biteship, the-biteship-tracking-design-is-
// accepted) — what the stub's ShipmentTrackingService answers (stubTransport.ts), under the server's own order of
// checks (shipment_v1/shipment_tracking_get.go):
//
//   1. a channel that does not exist                  → NotFound
//   2. a channel with no Biteship code                → NOT_TRACKABLE   (no lookup)
//   3. no Biteship key on the server                  → NOT_CONFIGURED  (no lookup) — THE DEFAULT of every story, so a
//                                                       story that does not ask for tracking reads the order pages as
//                                                       they were before it (the decision's *not configured*)
//   4. otherwise the story's answer for that resi     → TRACKED / LOOKUP_FAILED (with or without a kept copy) /
//                                                       NOT_FOUND (the default) — or an error the READ itself hit
//
// Reset per story by `resetShipmentChannels()` (stubTransport.ts), with the channel table.
//
// ⚠ INVENTED TRAILS, in Biteship's shapes — the notes read like a courier's, the places are made up. Times are relative
// to now (as the order fixtures are), so a trail never starts before its order or ends in the future.

import { create } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { Code, ConnectError } from "@connectrpc/connect";

import {
  ShipmentTrackingEventSchema,
  ShipmentTrackingGetResponseSchema,
  ShipmentTrackingState,
  type ShipmentTrackingGetResponse,
} from "../src/gen/warehouse/shipment/v1/tracking_pb";
import { shipmentRefusal } from "./refusalStub";

/** The Biteship codes the fixture couriers start with — as shipment 00004 seeds them (pos keeps its own, deleted). */
export const seededBiteshipCodes: Record<string, string> = { jne: "jne", jnt: "jnt", sicepat: "sicepat", pos: "pos" };

/** One line of a story's trail, `minutesAgo` before now. */
export interface StoryTrackingEvent {
  minutesAgo: number;
  status: string;
  note: string;
}

/** What Biteship "answered" for a resi in a story. */
export type StoryTrackingAnswer =
  | { state: "tracked"; history: StoryTrackingEvent[]; readMinutesAgo?: number }
  /** The latest lookup failed; `kept` is the copy shipment kept from an earlier one (none = nothing kept). */
  | { state: "failed"; kept?: { history: StoryTrackingEvent[]; readMinutesAgo: number } }
  | { state: "notFound" }
  /** The READ failed (not Biteship's lookup): `denied` = PermissionDenied (a seat that may not read it), else Unavailable. */
  | { state: "readError"; denied?: boolean };

/** A parcel on its way: picked up yesterday afternoon, sorted overnight, left the hub this morning. */
export const IN_TRANSIT: StoryTrackingEvent[] = [
  { minutesAgo: 180, status: "in_transit", note: "Berangkat dari gudang sortir JNE Bekasi menuju Bandung" },
  { minutesAgo: 840, status: "in_transit", note: "Diproses di gudang sortir JNE Bekasi" },
  { minutesAgo: 1160, status: "picked", note: "Paket diterima di JNE Cikarang" },
];

/** The same parcel, delivered — the full trail, newest first. Biteship has no *arrived in the city* status: that row
 *  reads *in transit* with the courier's own note. */
export const DELIVERED: StoryTrackingEvent[] = [
  { minutesAgo: 30, status: "delivered", note: "DELIVERED TO BU ANI (YBS)" },
  { minutesAgo: 260, status: "dropping_off", note: "WITH DELIVERY COURIER BANDUNG" },
  { minutesAgo: 410, status: "in_transit", note: "RECEIVED AT DESTINATION BANDUNG" },
  { minutesAgo: 840, status: "in_transit", note: "Diproses di gudang sortir JNE Bekasi" },
  { minutesAgo: 1160, status: "picked", note: "Paket diterima di JNE Cikarang" },
];

export const trackingScenario = {
  /** Whether the server has a Biteship key. Off by default: every story reads the pages as before tracking. */
  configured: false,
  /** The story's answer per resi (trimmed); a resi absent here is NOT_FOUND once configured. */
  answers: {} as Record<string, StoryTrackingAnswer>,
  /** A channel's Biteship code for this story, by channel id — over the seeded one ("" = not tracked). */
  codes: {} as Record<string, string>,
  /** Every read the screens made, in order — a story pins how many reads a page open costs. */
  asked: [] as { channelId: bigint; resi: string }[],
};

/** Turns tracking on for this story, with these answers by resi (and, optionally, couriers' codes by channel id). */
export function trackingForStory(answers: Record<string, StoryTrackingAnswer> = {}, codes: Record<string, string> = {}) {
  trackingScenario.configured = true;
  trackingScenario.answers = answers;
  trackingScenario.codes = codes;
}

export function resetTrackingScenario() {
  trackingScenario.configured = false;
  trackingScenario.answers = {};
  trackingScenario.codes = {};
  trackingScenario.asked = [];
}

const ago = (minutes: number) => timestampFromDate(new Date(Date.now() - minutes * 60_000));

function trail(history: StoryTrackingEvent[], readMinutesAgo: number, state: ShipmentTrackingState): ShipmentTrackingGetResponse {
  return create(ShipmentTrackingGetResponseSchema, {
    state,
    status: history[0]?.status ?? "",
    history: history.map((e) => create(ShipmentTrackingEventSchema, { time: ago(e.minutesAgo), status: e.status, note: e.note })),
    link: "",
    readAt: ago(readMinutesAgo),
  });
}

/** The stub's answer for a channel's Biteship code and a resi — steps 2–4 above (step 1 is the stub's channel lookup). */
export function storyTrackingAnswer(channelId: bigint, biteshipCode: string, rawResi: string): ShipmentTrackingGetResponse {
  const resi = rawResi.trim();
  if (resi === "" || resi.length > 100) {
    throw shipmentRefusal("the resi must be 1 to 100 characters", Code.InvalidArgument, { case: "resiMalformed", value: {} });
  }

  trackingScenario.asked.push({ channelId, resi });

  const code = trackingScenario.codes[channelId.toString()] ?? biteshipCode;
  if (code === "") return create(ShipmentTrackingGetResponseSchema, { state: ShipmentTrackingState.NOT_TRACKABLE });
  if (!trackingScenario.configured) {
    return create(ShipmentTrackingGetResponseSchema, { state: ShipmentTrackingState.NOT_CONFIGURED });
  }

  const answer = trackingScenario.answers[resi] ?? { state: "notFound" };
  switch (answer.state) {
    case "tracked":
      return trail(answer.history, answer.readMinutesAgo ?? 5, ShipmentTrackingState.TRACKED);
    case "failed":
      return answer.kept
        ? trail(answer.kept.history, answer.kept.readMinutesAgo, ShipmentTrackingState.LOOKUP_FAILED)
        : create(ShipmentTrackingGetResponseSchema, { state: ShipmentTrackingState.LOOKUP_FAILED });
    case "readError":
      throw answer.denied
        ? new ConnectError("permission denied", Code.PermissionDenied)
        : new ConnectError("shipment service unavailable", Code.Unavailable);
    default:
      return create(ShipmentTrackingGetResponseSchema, { state: ShipmentTrackingState.NOT_FOUND });
  }
}

/** The server's rule for a channel's Biteship code (shipment_v1/biteship_courier_code.go), word for word. */
export function checkedBiteshipCode(raw: string): string {
  const code = raw.trim();
  if (!/^[a-z0-9_]{0,50}$/.test(code)) {
    throw shipmentRefusal("the Biteship courier code must be lower-case letters, digits or _, up to 50", Code.InvalidArgument, {
      case: "biteshipCodeMalformed",
      value: {},
    });
  }
  return code;
}
