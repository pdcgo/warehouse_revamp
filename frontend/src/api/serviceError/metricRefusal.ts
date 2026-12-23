import i18next from "i18next";

import { type MetricRefusal, MetricRefusalReason } from "../../gen/warehouse/analytic_base/v1/metric_refusal_pb";
import { unhandledCase } from "./unhandledCase";

// WHAT A METRIC READ'S REFUSAL SAYS (each-service-declares-its-refusals-as-one-error-oneof, its ⚠ (2)): the request
// checks every service's generated MetricSearch / MetricData share refuse with ONE MetricRefusal
// (proto/warehouse/analytic_base/v1/metric_refusal.proto), and each analytic service sends it as its own
// `<Service>Error`'s `metricRefused` case — so every reader with that case says it here, from `serviceError.metric.*`,
// the same words whichever service sent it. No screen sends these requests today (a filter, a group or a sort the
// screen offers is one the metric takes): most say *reload the page*; the date range's say the dates.

/** The sentence for a metric read's refusal, or undefined for a reason this app does not know (the server's text). */
export function metricRefusal(r: MetricRefusal): string | undefined {
  switch (r.reason) {
    case MetricRefusalReason.FILTER_EMPTY:
      return i18next.t("serviceError.metric.filterEmpty");
    case MetricRefusalReason.FILTER_UNSUPPORTED:
      return i18next.t("serviceError.metric.filterUnsupported");
    case MetricRefusalReason.FILTER_TWICE:
      return i18next.t("serviceError.metric.filterTwice");
    case MetricRefusalReason.FILTER_REQUIRED:
      return i18next.t("serviceError.metric.filterRequired");
    case MetricRefusalReason.GROUP_UNSUPPORTED:
      return i18next.t("serviceError.metric.groupUnsupported");
    case MetricRefusalReason.SUMMARY_SEARCHED:
      return i18next.t("serviceError.metric.summarySearched");
    case MetricRefusalReason.NOT_SORTABLE:
      return i18next.t("serviceError.metric.notSortable");
    case MetricRefusalReason.METRIC_NOT_SERVED:
      return i18next.t("serviceError.metric.metricNotServed");
    case MetricRefusalReason.NO_METRIC:
      return i18next.t("serviceError.metric.noMetric");
    case MetricRefusalReason.ROWS_GROUP_NOT_SUMMARY:
      return i18next.t("serviceError.metric.rowsGroupNotSummary");
    case MetricRefusalReason.DATE_MIN_NOT_A_DAY:
      return i18next.t("serviceError.metric.dateMinNotADay", { day: r.dateMin });
    case MetricRefusalReason.DATE_MAX_NOT_A_DAY:
      return i18next.t("serviceError.metric.dateMaxNotADay", { day: r.dateMax });
    case MetricRefusalReason.RANGE_BACKWARDS:
      return i18next.t("serviceError.metric.rangeBackwards", { start: r.dateMin, end: r.dateMax });
    case MetricRefusalReason.RANGE_TOO_LONG:
      return i18next.t("serviceError.metric.rangeTooLong", { start: r.dateMin, end: r.dateMax, max: r.maxDays });
    case MetricRefusalReason.SUMMARY_KEYED:
      return i18next.t("serviceError.metric.summaryKeyed");
    case MetricRefusalReason.KEYED_BY_DAYS:
      return i18next.t("serviceError.metric.keyedByDays");
    case MetricRefusalReason.KEYED_BY_IDS:
      return i18next.t("serviceError.metric.keyedByIds");
    case MetricRefusalReason.KEY_NOT_A_DAY:
      return i18next.t("serviceError.metric.keyNotADay");
    case MetricRefusalReason.KEY_NOT_PERIOD_START:
      return i18next.t("serviceError.metric.keyNotPeriodStart");
    case MetricRefusalReason.UNSPECIFIED:
      return undefined;
    default:
      return unhandledCase(r.reason);
  }
}
