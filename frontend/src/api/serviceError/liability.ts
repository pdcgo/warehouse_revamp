import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { GroupType } from "../../gen/warehouse/analytic_base/v1/analytic_pb";
import { LiabilityServiceErrorSchema } from "../../gen/warehouse/liability/v1/liability_error_pb";
import { metricRefusal } from "./metricRefusal";
import { unhandledCase } from "./unhandledCase";

// liability_service's refusals (proto/warehouse/liability/v1/liability_error.proto) — LiabilityService,
// LiabilityPaymentService and LiabilityTermsService — said from `serviceError.liability.*`.

/** The sentence for the LiabilityServiceError `err` carries, or undefined when it carries none. */
export function liabilityRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(LiabilityServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "sameTeam":
      return i18next.t("serviceError.liability.sameTeam");
    case "accountNotUsable":
      return i18next.t("serviceError.liability.accountNotUsable");
    case "paymentNotPositive":
      return i18next.t("serviceError.liability.paymentNotPositive");
    case "nothingToPay":
      return i18next.t("serviceError.liability.nothingToPay");
    case "nothingOwed":
      return i18next.t("serviceError.liability.nothingOwed");
    case "paymentNotFound":
      return i18next.t("serviceError.liability.paymentNotFound");
    case "paymentNotConfirmable":
      return i18next.t("serviceError.liability.paymentNotConfirmable");
    case "paymentNotRejectable":
      return i18next.t("serviceError.liability.paymentNotRejectable");
    case "paymentNotCancellable":
      return i18next.t("serviceError.liability.paymentNotCancellable");
    case "paymentAlreadyPosted":
      return i18next.t("serviceError.liability.paymentAlreadyPosted");
    case "listBadDate":
      return i18next.t("serviceError.liability.listBadDate");
    case "listPeriodInverted":
      return i18next.t("serviceError.liability.listPeriodInverted");
    case "badDate":
      return i18next.t("serviceError.liability.badDate");
    case "periodRequired":
      return i18next.t("serviceError.liability.periodRequired");
    case "periodInverted":
      return i18next.t("serviceError.liability.periodInverted");
    case "periodGrain":
      return i18next.t("serviceError.liability.periodGrain");
    case "periodTooLong":
      // The unit follows the grain — `periodTooLong_month_other` — so the sentence names "60 months", not "60 periods".
      return i18next.t("serviceError.liability.periodTooLong", {
        count: e.value.maxBuckets,
        context: grainUnit(e.value.group),
      });
    case "metricGroupUnread":
      return i18next.t("serviceError.liability.metricGroupUnread");
    case "metricRefused":
      return metricRefusal(e.value);
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}

/** The unit a series at `group` counts in — the i18next context of `periodTooLong`. */
function grainUnit(group: GroupType): "day" | "month" | "year" {
  switch (group) {
    case GroupType.MONTHLY:
      return "month";
    case GroupType.YEARLY:
      return "year";
    default:
      return "day";
  }
}
