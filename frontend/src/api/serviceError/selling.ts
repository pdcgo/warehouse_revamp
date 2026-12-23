import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { SellingServiceErrorSchema } from "../../gen/warehouse/selling/v1/selling_error_pb";
import { formatRupiahNumber } from "../../lib/money";
import { metricRefusal } from "./metricRefusal";
import { unhandledCase } from "./unhandledCase";

// selling_service's refusals — orders, drafts, order tags, shops, return maps and the order analytic
// (proto/warehouse/selling/v1/selling_error.proto) — said from `serviceError.selling.*`. A sentence that names a product,
// a team, a shop or a warehouse reads its name from the case, never its id; money is said as the app says money.
//
// Not here: a used order key and the take's own refusals carry inventory's InventoryServiceError
// (`orderTransactionRefused` — the order form's takeRefusal.ts reads it, inventory.ts says it elsewhere), and a warehouse
// fee refusal is warehouse_service's, passed through as it came.

/** The sentence for the SellingServiceError `err` carries, or undefined when it carries none. */
export function sellingRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(SellingServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    // ── orders ──
    case "orderNotFound":
      return i18next.t("serviceError.selling.orderNotFound");
    case "orderAlreadyCancelled":
      return i18next.t("serviceError.selling.orderAlreadyCancelled");
    case "orderOnlyPendingCancels":
      return i18next.t("serviceError.selling.orderOnlyPendingCancels");
    case "orderStockCounted":
      // `id`, not `count`: a count's number is no quantity to pluralise on.
      return i18next.t("serviceError.selling.orderStockCounted", { id: String(e.value.countId), rack: e.value.rackCode });
    case "orderKeyMissing":
      return i18next.t("serviceError.selling.orderKeyMissing");
    case "orderKeyReserved":
      return i18next.t("serviceError.selling.orderKeyReserved");
    case "orderNoShop":
      return i18next.t("serviceError.selling.orderNoShop");
    case "orderNoWarehouse":
      return i18next.t("serviceError.selling.orderNoWarehouse");
    case "orderNoCustomer":
      return i18next.t("serviceError.selling.orderNoCustomer");
    case "orderNoCourier":
      return i18next.t("serviceError.selling.orderNoCourier");
    case "orderNoPlatformDate":
      return i18next.t("serviceError.selling.orderNoPlatformDate");
    case "orderNoPlatformTotal":
      return i18next.t("serviceError.selling.orderNoPlatformTotal");
    case "orderNoLines":
      return i18next.t("serviceError.selling.orderNoLines");
    case "orderLineIncomplete":
      return i18next.t("serviceError.selling.orderLineIncomplete");
    case "orderLinesDisagree":
      return i18next.t("serviceError.selling.orderLinesDisagree", { product: e.value.product });
    case "orderLineTooMany":
      return i18next.t("serviceError.selling.orderLineTooMany", { product: e.value.product });
    case "creditLimitReached":
      return i18next.t("serviceError.selling.creditLimitReached", {
        creditor: e.value.creditorName,
        debt: formatRupiahNumber(e.value.debt),
        limit: formatRupiahNumber(e.value.limit),
      });
    case "orderNoReturnWarehouse":
      return i18next.t("serviceError.selling.orderNoReturnWarehouse", { team: e.value.teamName });
    case "returnMapMissing":
      return i18next.t("serviceError.selling.returnMapMissing", { products: e.value.products.join(", ") });
    case "orderShopOtherMarketplace":
      return i18next.t("serviceError.selling.orderShopOtherMarketplace");
    case "moneySortForAWarehouse":
      return i18next.t("serviceError.selling.moneySortForAWarehouse");
    case "noteBlank":
      return i18next.t("serviceError.selling.noteBlank");
    case "receiptNothingAsked":
      return i18next.t("serviceError.selling.receiptNothingAsked");
    case "receiptFrozen":
      return i18next.t("serviceError.selling.receiptFrozen");

    // ── drafts ──
    case "draftNotFound":
      return i18next.t("serviceError.selling.draftNotFound");
    case "draftAlreadyPlaced":
      return i18next.t("serviceError.selling.draftAlreadyPlaced");
    case "draftLineForeign":
      return i18next.t("serviceError.selling.draftLineForeign");
    case "incomeNameBlank":
      return i18next.t("serviceError.selling.incomeNameBlank");
    case "incomeUnbalanced":
      return i18next.t("serviceError.selling.incomeUnbalanced", {
        subTotal: formatRupiahNumber(e.value.subTotal),
        deductions: formatRupiahNumber(e.value.deductions),
        total: formatRupiahNumber(e.value.total),
      });

    // ── the return accept ──
    case "returnAcceptedByRoot":
      return i18next.t("serviceError.selling.returnAcceptedByRoot");
    case "returnUnmapped":
      return i18next.t("serviceError.selling.returnUnmapped", { products: e.value.products.join(", ") });
    case "returnNoTake":
      return i18next.t("serviceError.selling.returnNoTake");
    case "returnNoReturnWarehouse":
      return i18next.t("serviceError.selling.returnNoReturnWarehouse");
    case "returnElsewhere":
      return i18next.t("serviceError.selling.returnElsewhere", { warehouse: e.value.warehouseName });
    case "returnLineCountedTwice":
      return i18next.t("serviceError.selling.returnLineCountedTwice");
    case "returnLineNotCounted":
      return i18next.t("serviceError.selling.returnLineNotCounted", { product: e.value.product });
    case "returnLineOver":
      return i18next.t("serviceError.selling.returnLineOver", {
        product: e.value.product,
        broken: e.value.broken,
        missing: e.value.missing,
        quantity: e.value.quantity,
      });
    case "returnRackTwice":
      return i18next.t("serviceError.selling.returnRackTwice", { product: e.value.product });
    case "returnSoundOffRack":
      return i18next.t("serviceError.selling.returnSoundOffRack", {
        product: e.value.product,
        sound: e.value.sound,
        placed: String(e.value.placed),
      });
    case "returnLineForeign":
      return i18next.t("serviceError.selling.returnLineForeign");
    case "returnAlreadyAccepted":
      return i18next.t("serviceError.selling.returnAlreadyAccepted");
    case "returnNotClaimed":
      return i18next.t("serviceError.selling.returnNotClaimed");

    // ── order tags ──
    case "orderTagNotFound":
      return i18next.t("serviceError.selling.orderTagNotFound");
    case "orderTagNameEmpty":
      return i18next.t("serviceError.selling.orderTagNameEmpty");
    case "orderTagNameTaken":
      return i18next.t("serviceError.selling.orderTagNameTaken");
    case "orderTagNotSystem":
      return i18next.t("serviceError.selling.orderTagNotSystem");

    // ── return maps ──
    case "returnMapProductNotFound":
      return i18next.t("serviceError.selling.returnMapProductNotFound");
    case "returnMapOwnProduct":
      return i18next.t("serviceError.selling.returnMapOwnProduct", { product: e.value.product });
    case "returnMapNotOwn":
      return i18next.t("serviceError.selling.returnMapNotOwn", { product: e.value.product });

    // ── shops ──
    case "shopNotFound":
      return i18next.t("serviceError.selling.shopNotFound");
    case "shopCodeTaken":
      return i18next.t("serviceError.selling.shopCodeTaken");
    case "shopPrimaryFiltersClash":
      return i18next.t("serviceError.selling.shopPrimaryFiltersClash");
    case "shopCodeHeldOnReopen":
      // The open shop holding the code is named when the server could read it.
      return e.value.holderName === ""
        ? i18next.t("serviceError.selling.shopCodeHeldOnReopenByAShop", { shop: e.value.shopName, code: e.value.shopCode })
        : i18next.t("serviceError.selling.shopCodeHeldOnReopen", {
            shop: e.value.shopName,
            code: e.value.shopCode,
            holder: e.value.holderName,
          });
    case "shopClosedForEdit":
      return i18next.t("serviceError.selling.shopClosedForEdit");
    case "shopUrlTooLong":
      return i18next.t("serviceError.selling.shopUrlTooLong");
    case "shopUrlNotALink":
      return i18next.t("serviceError.selling.shopUrlNotALink");
    case "shopUserNotGranted":
      return i18next.t("serviceError.selling.shopUserNotGranted");
    case "shopClosed":
      return i18next.t("serviceError.selling.shopClosed", { shop: e.value.shopName });
    case "grantNotMember":
      return i18next.t("serviceError.selling.grantNotMember");
    case "grantSuspended":
      return i18next.t("serviceError.selling.grantSuspended");

    // ── the order analytic ──
    case "metricMoneyHidden":
      return i18next.t("serviceError.selling.metricMoneyHidden");
    case "metricFieldUnknown":
      return i18next.t("serviceError.selling.metricFieldUnknown");
    case "windowFromNotADay":
      return i18next.t("serviceError.selling.windowFromNotADay");
    case "windowToNotADay":
      return i18next.t("serviceError.selling.windowToNotADay");
    case "windowBackwards":
      return i18next.t("serviceError.selling.windowBackwards");

    case "metricRefused":
      return metricRefusal(e.value);
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
