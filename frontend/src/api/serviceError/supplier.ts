import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { SupplierServiceErrorSchema } from "../../gen/warehouse/supplier/v1/supplier_error_pb";
import { metricRefusal } from "./metricRefusal";
import { unhandledCase } from "./unhandledCase";

// SupplierService's refusals (proto/warehouse/supplier/v1/supplier_error.proto), said from `serviceError.supplier.*`.
// The replay's cases say what settlement's replay says (serviceError.settlement.*): the two replays refuse alike.

/** The sentence for the SupplierServiceError `err` carries, or undefined when it carries none. */
export function supplierRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(SupplierServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "supplierNotFound":
      return i18next.t("serviceError.supplier.supplierNotFound");
    case "channelNotFound":
      return i18next.t("serviceError.supplier.channelNotFound");
    case "notSelling":
      return i18next.t("serviceError.supplier.notSelling");
    case "badDate":
      return i18next.t("serviceError.supplier.badDate");
    case "rangeBackwards":
      return i18next.t("serviceError.supplier.rangeBackwards");
    case "rangeTooLong":
      return i18next.t("serviceError.supplier.rangeTooLong", {
        start: e.value.dateMin,
        end: e.value.dateMax,
        max: e.value.maxDays,
      });
    case "filterEmpty":
      return i18next.t("serviceError.supplier.filterEmpty");
    case "filterUnsupported":
      return i18next.t("serviceError.supplier.filterUnsupported");
    case "filterRepeated":
      return i18next.t("serviceError.supplier.filterRepeated");
    case "filterRequired":
      return i18next.t("serviceError.supplier.filterRequired");
    case "figureExportNeedsSupplier":
      return i18next.t("serviceError.supplier.figureExportNeedsSupplier");
    case "figureExportGroup":
      return i18next.t("serviceError.supplier.figureExportGroup");
    case "reportOneSupplier":
      return i18next.t("serviceError.supplier.reportOneSupplier");
    case "reportSortMetric":
      return i18next.t("serviceError.supplier.reportSortMetric");
    case "sortNotSortable":
      return i18next.t("serviceError.supplier.sortNotSortable");
    case "replayLockHeld":
      return i18next.t("serviceError.supplier.replayLockHeld");
    case "eventLockUnreadable":
      return i18next.t("serviceError.supplier.eventLockUnreadable");
    case "retentionUnreadable":
      return i18next.t("serviceError.supplier.retentionUnreadable");
    case "retentionEmpty":
      return i18next.t("serviceError.supplier.retentionEmpty");
    case "outsideRetention":
      return i18next.t("serviceError.supplier.outsideRetention", { earliest: e.value.earliest, start: e.value.start });
    case "brokerCannotSeek":
      return i18next.t("serviceError.supplier.brokerCannotSeek");
    case "nothingLiveYet":
      return i18next.t("serviceError.supplier.nothingLiveYet");
    case "beforeLiveFold":
      return i18next.t("serviceError.supplier.beforeLiveFold", { day: e.value.firstReplayable });
    case "metricGroupUnread":
      return i18next.t("serviceError.supplier.metricGroupUnread");
    case "metricRefused":
      return metricRefusal(e.value);
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
