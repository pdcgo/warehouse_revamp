import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { ShipmentServiceErrorSchema } from "../../gen/warehouse/shipment/v1/shipment_error_pb";
import { unhandledCase } from "./unhandledCase";

// shipment_service's refusals — ShipmentChannelService, ShipmentTrackingService and ReceiptService
// (proto/warehouse/shipment/v1/shipment_error.proto), said from `serviceError.shipment.*`.

/** The sentence for the ShipmentServiceError `err` carries, or undefined when it carries none. */
export function shipmentRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(ShipmentServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "channelNotFound":
      return i18next.t("serviceError.shipment.channelNotFound");
    case "codeExists":
      return i18next.t("serviceError.shipment.codeExists", { code: e.value.code });
    case "codeOfDeletedChannel":
      return i18next.t("serviceError.shipment.codeOfDeletedChannel", { code: e.value.code });
    case "duplicateCode":
      return i18next.t("serviceError.shipment.duplicateCode");
    case "biteshipCodeMalformed":
      return i18next.t("serviceError.shipment.biteshipCodeMalformed");
    case "trackingUrlNotHttps":
      return i18next.t("serviceError.shipment.trackingUrlNotHttps");
    case "trackingUrlNoResi":
      return i18next.t("serviceError.shipment.trackingUrlNoResi");
    case "trackingUrlNotWebAddress":
      return i18next.t("serviceError.shipment.trackingUrlNotWebAddress");
    case "resiMalformed":
      return i18next.t("serviceError.shipment.resiMalformed");
    case "checksBusy":
      return i18next.t("serviceError.shipment.checksBusy", { count: e.value.running });
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
