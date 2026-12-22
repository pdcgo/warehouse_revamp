import { Code, type ConnectError } from "@connectrpc/connect";

import { CustomShipmentStatus } from "../src/gen/warehouse/inventory/v1/custom_shipment_pb";
import { inventoryRefusal } from "./refusalStub";

// A PARCEL MOVED FROM A STATUS ITS MOVE IS NOT MADE FROM — custom_shipment_moves.go requireCustomShipmentStatus's
// refusal, `custom_shipment_wrong_status`, for the outbound parcels (customShipmentStub) and the inbound ones
// (restockResolutionScenario) alike: the status it is in and the ones the move is made from.

/** A status as the server's sentence says it — the model's text (`handed_over`, `on_the_way`). */
const statusText = (s: CustomShipmentStatus) => CustomShipmentStatus[s].toLowerCase();

/** `action` is the move's words as the server's handler names it ("cancelled", "set arrived", "re-priced"). */
export function customShipmentWrongStatus(status: CustomShipmentStatus, action: string, ...allowed: CustomShipmentStatus[]): ConnectError {
  return inventoryRefusal(
    `custom shipment is in the wrong status for this: a custom shipment is ${action} only while [${allowed.map(statusText).join(" ")}], ` +
      `and this one is ${statusText(status)}`,
    Code.FailedPrecondition,
    { case: "customShipmentWrongStatus", value: { status, allowed } },
  );
}
