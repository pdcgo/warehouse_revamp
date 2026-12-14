import { describe, expect, it } from "vitest";
import { create } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { Code, ConnectError } from "@connectrpc/connect";

import {
  ShipmentTrackingEventSchema,
  ShipmentTrackingGetResponseSchema,
  ShipmentTrackingState,
} from "../../gen/warehouse/shipment/v1/tracking_pb";
import { trackingChipPalette, trackingReadOf } from "./tracking";

// WHAT EACH ANSWER OF ShipmentTrackingGet DRAWS (an-orders-tracking-is-read-through-biteship, the-biteship-tracking-design-
// is-accepted) — the one place the screens learn what a state means.

const at = new Date("2026-12-02T10:14:00+07:00");
const answer = (state: ShipmentTrackingState, withCopy = false) =>
  create(ShipmentTrackingGetResponseSchema, {
    state,
    ...(withCopy
      ? {
          status: "in_transit",
          history: [create(ShipmentTrackingEventSchema, { time: timestampFromDate(at), status: "in_transit", note: "Bekasi" })],
          readAt: timestampFromDate(at),
        }
      : {}),
  });

describe("trackingReadOf", () => {
  it("asks nothing for an order with no resi or no courier", () => {
    expect(trackingReadOf({ asked: false })).toEqual({ kind: "idle" });
  });

  it("is loading until the answer lands", () => {
    expect(trackingReadOf({ asked: true })).toEqual({ kind: "loading" });
  });

  it("maps every state", () => {
    expect(trackingReadOf({ asked: true, data: answer(ShipmentTrackingState.NOT_CONFIGURED) }).kind).toBe("notConfigured");
    expect(trackingReadOf({ asked: true, data: answer(ShipmentTrackingState.NOT_TRACKABLE) }).kind).toBe("notTrackable");
    expect(trackingReadOf({ asked: true, data: answer(ShipmentTrackingState.NOT_FOUND) }).kind).toBe("notFound");
    expect(trackingReadOf({ asked: true, data: answer(ShipmentTrackingState.UNSPECIFIED) }).kind).toBe("hidden");
  });

  it("draws Biteship's answer as a trail, its times in unix seconds", () => {
    const read = trackingReadOf({ asked: true, data: answer(ShipmentTrackingState.TRACKED, true) });

    expect(read).toEqual({
      kind: "trail",
      status: "in_transit",
      history: [{ at: BigInt(at.getTime() / 1000), status: "in_transit", note: "Bekasi" }],
      readAt: BigInt(at.getTime() / 1000),
      stale: false,
    });
  });

  it("draws a failed lookup's kept copy as a STALE trail, and one with nothing kept as failed", () => {
    const kept = trackingReadOf({ asked: true, data: answer(ShipmentTrackingState.LOOKUP_FAILED, true) });
    expect(kept.kind === "trail" && kept.stale).toBe(true);

    expect(trackingReadOf({ asked: true, data: answer(ShipmentTrackingState.LOOKUP_FAILED) })).toEqual({ kind: "failed" });
  });

  it("reads a refused read as hidden (today's screen), any other read error as failed", () => {
    expect(trackingReadOf({ asked: true, error: new ConnectError("no", Code.PermissionDenied) })).toEqual({ kind: "hidden" });
    expect(trackingReadOf({ asked: true, error: new ConnectError("down", Code.Unavailable) })).toEqual({ kind: "failed" });
  });
});

describe("trackingChipPalette", () => {
  it("colours the final answers apart, and every moving one blue", () => {
    expect(trackingChipPalette("delivered")).toBe("success");
    expect(trackingChipPalette("returned")).toBe("error");
    expect(trackingChipPalette("cancelled")).toBe("gray");
    expect(trackingChipPalette("disposed")).toBe("gray");
    expect(trackingChipPalette("in_transit")).toBe("blue");
    expect(trackingChipPalette("on_hold")).toBe("blue");
  });
});
