import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { WarehouseServiceErrorSchema } from "../../gen/warehouse/warehouse/v1/warehouse_error_pb";
import { Weekday } from "../../gen/warehouse/warehouse/v1/warehouse_info_pb";
import { unhandledCase } from "./unhandledCase";

// warehouse_service's refusals — WarehouseFeeService and WarehouseInfoService (proto/warehouse/warehouse/v1/
// warehouse_error.proto), said from `serviceError.warehouse.*`.

/** The weekday's name as the hours editor says it (`teams.weekday.*`). */
function dayName(day: Weekday): string {
  switch (day) {
    case Weekday.MONDAY:
      return i18next.t("teams.weekday.monday");
    case Weekday.TUESDAY:
      return i18next.t("teams.weekday.tuesday");
    case Weekday.WEDNESDAY:
      return i18next.t("teams.weekday.wednesday");
    case Weekday.THURSDAY:
      return i18next.t("teams.weekday.thursday");
    case Weekday.FRIDAY:
      return i18next.t("teams.weekday.friday");
    case Weekday.SATURDAY:
      return i18next.t("teams.weekday.saturday");
    case Weekday.SUNDAY:
      return i18next.t("teams.weekday.sunday");
    default:
      return "";
  }
}

/** The sentence for the WarehouseServiceError `err` carries, or undefined when it carries none. */
export function warehouseRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(WarehouseServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "feeNotSet":
      // The warehouse by its name; a name the server could not read is never replaced by its id.
      return e.value.warehouseName === ""
        ? i18next.t("serviceError.warehouse.feeNotSetUnnamed")
        : i18next.t("serviceError.warehouse.feeNotSet", { warehouse: e.value.warehouseName });
    case "floorAboveCap":
      return i18next.t("serviceError.warehouse.floorAboveCap");
    case "weekdayInvalid":
      return i18next.t("serviceError.warehouse.weekdayInvalid");
    case "weekdayRepeated":
      return i18next.t("serviceError.warehouse.weekdayRepeated", { day: dayName(e.value.weekday) });
    case "openTimeMalformed":
      return i18next.t("serviceError.warehouse.openTimeMalformed", { day: dayName(e.value.weekday) });
    case "closeTimeMalformed":
      return i18next.t("serviceError.warehouse.closeTimeMalformed", { day: dayName(e.value.weekday) });
    case "opensAfterClose":
      return i18next.t("serviceError.warehouse.opensAfterClose", { day: dayName(e.value.weekday) });
    case "dayMalformed":
      return i18next.t("serviceError.warehouse.dayMalformed");
    case "closureEndsBeforeStart":
      return i18next.t("serviceError.warehouse.closureEndsBeforeStart");
    case "closureReasonMissing":
      return i18next.t("serviceError.warehouse.closureReasonMissing");
    case "closureNotFound":
      return i18next.t("serviceError.warehouse.closureNotFound");
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
