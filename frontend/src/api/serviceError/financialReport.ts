import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { FinancialReportServiceErrorSchema } from "../../gen/warehouse/financial_report/v1/financial_report_error_pb";
import { unhandledCase } from "./unhandledCase";

// FinancialReportService's refusals (proto/warehouse/financial_report/v1/financial_report_error.proto), said from
// `serviceError.financialReport.*`. A refusal the report passes on from a source keeps the source's own wrapper, so its
// own service's reader says it.

/** The sentence for the FinancialReportServiceError `err` carries, or undefined when it carries none. */
export function financialReportRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(FinancialReportServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "periodGrain":
      return i18next.t("serviceError.financialReport.periodGrain");
    case "fromNotADay":
      return i18next.t("serviceError.financialReport.fromNotADay");
    case "monthNotFromFirst":
      return i18next.t("serviceError.financialReport.monthNotFromFirst");
    case "yearNotFromFirst":
      return i18next.t("serviceError.financialReport.yearNotFromFirst");
    case "dayAfterToday":
      return i18next.t("serviceError.financialReport.dayAfterToday");
    case "monthAfterThisMonth":
      return i18next.t("serviceError.financialReport.monthAfterThisMonth");
    case "yearAfterThisYear":
      return i18next.t("serviceError.financialReport.yearAfterThisYear");
    case "teamNotFound":
      return i18next.t("serviceError.financialReport.teamNotFound");
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
