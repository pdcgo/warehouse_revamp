import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { GroupType } from "../../gen/warehouse/analytic_base/v1/analytic_pb";
import { ExpenseServiceErrorSchema } from "../../gen/warehouse/expense/v1/expense_error_pb";
import { formatRupiahNumber } from "../../lib/money";
import { metricRefusal } from "./metricRefusal";
import { unhandledCase } from "./unhandledCase";

// expense_service's refusals (proto/warehouse/expense/v1/expense_error.proto) — ExpenseService and
// ExpenseAnalyticService — said from `serviceError.expense.*`.

/** The sentence for the ExpenseServiceError `err` carries, or undefined when it carries none. */
export function expenseRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(ExpenseServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "badDate":
      return i18next.t("serviceError.expense.badDate");
    case "noType":
      return i18next.t("serviceError.expense.noType");
    case "typeNotInGroup":
      return i18next.t("serviceError.expense.typeNotInGroup");
    case "warehouseRecordsNoAds":
      return i18next.t("serviceError.expense.warehouseRecordsNoAds");
    case "warehouseCapitalOnAccountPage":
      return i18next.t("serviceError.expense.warehouseCapitalOnAccountPage");
    case "onlySellingRecordsAds":
      return i18next.t("serviceError.expense.onlySellingRecordsAds");
    case "onlySellingRecordsCapital":
      return i18next.t("serviceError.expense.onlySellingRecordsCapital");
    case "shopIsForAdsOnly":
      return i18next.t("serviceError.expense.shopIsForAdsOnly");
    case "shopNotFound":
      return i18next.t("serviceError.expense.shopNotFound");
    case "noAccount":
      return i18next.t("serviceError.expense.noAccount");
    case "accountNotFound":
      return i18next.t("serviceError.expense.accountNotFound");
    case "accountArchived":
      return i18next.t("serviceError.expense.accountArchived", { name: e.value.accountName });
    case "accountHasNoBank":
      return i18next.t("serviceError.expense.accountHasNoBank", { name: e.value.accountName });
    case "zeroExpense":
      return i18next.t("serviceError.expense.zeroExpense");
    case "zeroCorrection":
      return i18next.t("serviceError.expense.zeroCorrection");
    case "expenseNotFound":
      return i18next.t("serviceError.expense.expenseNotFound");
    case "adjustsAnAdjustment":
      return i18next.t("serviceError.expense.adjustsAnAdjustment");
    case "belowZero":
      // The money as Biaya writes it (formatRupiahNumber — the double the expense wire carries).
      return i18next.t("serviceError.expense.belowZero", { amount: formatRupiahNumber(e.value.counted) });
    case "periodRequired":
      return i18next.t("serviceError.expense.periodRequired");
    case "periodInverted":
      return i18next.t("serviceError.expense.periodInverted");
    case "periodGrain":
      return i18next.t("serviceError.expense.periodGrain");
    case "periodTooLong":
      // The unit follows the grain — `periodTooLong_month_other` — so the sentence names "60 months", not "60 periods".
      return i18next.t("serviceError.expense.periodTooLong", {
        count: e.value.maxBuckets,
        context: grainUnit(e.value.group),
      });
    case "metricNotServed":
      return i18next.t("serviceError.expense.metricNotServed");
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
