import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { FinancialAccountServiceErrorSchema } from "../../gen/warehouse/financial_account/v1/financial_account_error_pb";
import { formatRupiahNumber } from "../../lib/money";
import { metricRefusal } from "./metricRefusal";
import { unhandledCase } from "./unhandledCase";

// financial_account_service's refusals — FinancialAccountService and FinancialAccountAnalyticService
// (proto/warehouse/financial_account/v1/financial_account_error.proto), said from `serviceError.financialAccount.*`.

/** The sentence for the FinancialAccountServiceError `err` carries, or undefined when it carries none. */
export function financialAccountRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(FinancialAccountServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "accountNotFound":
      return i18next.t("serviceError.financialAccount.accountNotFound");
    case "accountArchived":
      return i18next.t("serviceError.financialAccount.accountArchived", { name: e.value.accountName });
    case "badDay":
      return i18next.t("serviceError.financialAccount.badDay");
    case "futureDay":
      return i18next.t("serviceError.financialAccount.futureDay");
    case "amountMissing":
      return i18next.t("serviceError.financialAccount.amountMissing");
    case "typeAndProviderMissing":
      return i18next.t("serviceError.financialAccount.typeAndProviderMissing");
    case "accountNumberMissing":
      return i18next.t("serviceError.financialAccount.accountNumberMissing");
    case "accountNameMissing":
      return i18next.t("serviceError.financialAccount.accountNameMissing");
    case "realAccountNeeded":
      return i18next.t("serviceError.financialAccount.realAccountNeeded");
    case "otherTypeProviderPair":
      return i18next.t("serviceError.financialAccount.otherTypeProviderPair");
    case "otherProviderType":
      return i18next.t("serviceError.financialAccount.otherProviderType");
    case "accountNumberRecorded":
      return i18next.t("serviceError.financialAccount.accountNumberRecorded");
    case "accountNameTaken":
      return i18next.t("serviceError.financialAccount.accountNameTaken", { name: e.value.name });
    case "accountJustRecorded":
      return i18next.t("serviceError.financialAccount.accountJustRecorded");
    case "openingBelowZero":
      return i18next.t("serviceError.financialAccount.openingBelowZero");
    case "accountHoldsMoney":
      return i18next.t("serviceError.financialAccount.accountHoldsMoney", {
        name: e.value.accountName,
        amount: formatRupiahNumber(e.value.balance),
      });
    case "capitalDirectionMissing":
      return i18next.t("serviceError.financialAccount.capitalDirectionMissing");
    case "unknownAccountHandRow":
      return i18next.t("serviceError.financialAccount.unknownAccountHandRow");
    case "notAnUnknownAccount":
      return i18next.t("serviceError.financialAccount.notAnUnknownAccount");
    case "accountRecordedMoveIn":
      return i18next.t("serviceError.financialAccount.accountRecordedMoveIn");
    case "moveIntoRealAccount":
      return i18next.t("serviceError.financialAccount.moveIntoRealAccount");
    case "identifyTargetMissing":
      return i18next.t("serviceError.financialAccount.identifyTargetMissing");
    case "unknownAccountNoStatement":
      return i18next.t("serviceError.financialAccount.unknownAccountNoStatement");
    case "reconcileReasonMissing":
      return i18next.t("serviceError.financialAccount.reconcileReasonMissing");
    case "bankFigureMissing":
      return i18next.t("serviceError.financialAccount.bankFigureMissing");
    case "shopNotTeams":
      return i18next.t("serviceError.financialAccount.shopNotTeams");
    case "shopIntoUnknownAccount":
      return i18next.t("serviceError.financialAccount.shopIntoUnknownAccount");
    case "transferSameAccount":
      return i18next.t("serviceError.financialAccount.transferSameAccount");
    case "transferIntoUnknownAccount":
      return i18next.t("serviceError.financialAccount.transferIntoUnknownAccount");
    case "shippingWindowBackwards":
      return i18next.t("serviceError.financialAccount.shippingWindowBackwards");
    case "metricFilterEmpty":
      return i18next.t("serviceError.financialAccount.metricFilterEmpty");
    case "metricFilterUnsupported":
      return i18next.t("serviceError.financialAccount.metricFilterUnsupported");
    case "metricFilterTwice":
      return i18next.t("serviceError.financialAccount.metricFilterTwice");
    case "metricFilterRequired":
      return i18next.t("serviceError.financialAccount.metricFilterRequired");
    case "rangeStartNotADay":
      return i18next.t("serviceError.financialAccount.rangeStartNotADay");
    case "rangeEndNotADay":
      return i18next.t("serviceError.financialAccount.rangeEndNotADay");
    case "rangeBackwards":
      return i18next.t("serviceError.financialAccount.rangeBackwards");
    case "rangeTooLong":
      return i18next.t("serviceError.financialAccount.rangeTooLong", { days: e.value.days, max: e.value.maxDays });
    case "metricGroupUnread":
      return i18next.t("serviceError.financialAccount.metricGroupUnread");
    case "exportViewUnknown":
      return i18next.t("serviceError.financialAccount.exportViewUnknown");
    case "exportPeriodGroup":
      return i18next.t("serviceError.financialAccount.exportPeriodGroup");
    case "exportGroupUnread":
      return i18next.t("serviceError.financialAccount.exportGroupUnread");
    case "metricRefused":
      return metricRefusal(e.value);
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
