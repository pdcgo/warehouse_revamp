import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { SettlementServiceErrorSchema } from "../../gen/warehouse/settlement/v1/settlement_error_pb";
import { metricRefusal } from "./metricRefusal";
import { unhandledCase } from "./unhandledCase";

// SettlementService's refusals (proto/warehouse/settlement/v1/settlement_error.proto), said from `serviceError.settlement.*`.

/** The sentence for the SettlementServiceError `err` carries, or undefined when it carries none. */
export function settlementRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(SettlementServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "badDate":
      return i18next.t("serviceError.settlement.badDate");
    case "unknownSettlementType":
      return i18next.t("serviceError.settlement.unknownSettlementType");
    case "unknownSourceType":
      return i18next.t("serviceError.settlement.unknownSourceType");
    case "initialNeedsOrder":
      return i18next.t("serviceError.settlement.initialNeedsOrder");
    case "deductionNeedsOrder":
      return i18next.t("serviceError.settlement.deductionNeedsOrder");
    case "adjustmentIsShopWide":
      return i18next.t("serviceError.settlement.adjustmentIsShopWide");
    case "withdrawalIsShopWide":
      return i18next.t("serviceError.settlement.withdrawalIsShopWide");
    case "changeNotFinite":
      return i18next.t("serviceError.settlement.changeNotFinite");
    case "shopNotTheTeams":
      return i18next.t("serviceError.settlement.shopNotTheTeams");
    case "noPrimaryCs":
      return i18next.t("serviceError.settlement.noPrimaryCs");
    case "uniqueIdTaken":
      return i18next.t("serviceError.settlement.uniqueIdTaken");
    case "wrongShop":
      return i18next.t("serviceError.settlement.wrongShop");
    case "reversesUnknown":
      return i18next.t("serviceError.settlement.reversesUnknown");
    case "reversalNotOpposite":
      return i18next.t("serviceError.settlement.reversalNotOpposite");
    case "alreadyReversed":
      return i18next.t("serviceError.settlement.alreadyReversed");
    case "nothingToCancel":
      return i18next.t("serviceError.settlement.nothingToCancel");
    case "saleAlreadyOpen":
      return i18next.t("serviceError.settlement.saleAlreadyOpen");
    case "cancelExceedsSale":
      return i18next.t("serviceError.settlement.cancelExceedsSale");
    case "noAccount":
      return i18next.t("serviceError.settlement.noAccount");
    case "shopAndPerson":
      return i18next.t("serviceError.settlement.shopAndPerson");
    case "windowBackwards":
      return i18next.t("serviceError.settlement.windowBackwards");
    case "retentionUnreadable":
      return i18next.t("serviceError.settlement.retentionUnreadable");
    case "retentionEmpty":
      return i18next.t("serviceError.settlement.retentionEmpty");
    case "outsideRetention":
      return i18next.t("serviceError.settlement.outsideRetention", { earliest: e.value.earliest, start: e.value.start });
    case "eventLockUnreadable":
      return i18next.t("serviceError.settlement.eventLockUnreadable");
    case "replayLockHeld":
      return i18next.t("serviceError.settlement.replayLockHeld");
    case "brokerCannotSeek":
      return i18next.t("serviceError.settlement.brokerCannotSeek");
    case "metricGroupUnread":
      return i18next.t("serviceError.settlement.metricGroupUnread");
    case "metricRefused":
      return metricRefusal(e.value);
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
