import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { ProductServiceErrorSchema } from "../../gen/warehouse/product/v1/product_error_pb";
import { unhandledCase } from "./unhandledCase";

// product_service's refusals — ProductService, BundleService and the tag RPCs (proto/warehouse/product/v1/
// product_error.proto) — said from `serviceError.product.*`. A sentence that names a product reads its name from the
// case, never its id.

/** The sentence for the ProductServiceError `err` carries, or undefined when it carries none. */
export function productRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(ProductServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "productNotFound":
      return i18next.t("serviceError.product.productNotFound");
    case "productCodeTaken":
      return i18next.t("serviceError.product.productCodeTaken");
    case "productCodePartBlank":
      return i18next.t("serviceError.product.productCodePartBlank");
    case "teamHasNoCode":
      return i18next.t("serviceError.product.teamHasNoCode");
    case "productCodeFixed":
      return i18next.t("serviceError.product.productCodeFixed");
    case "productHasHistory":
      return i18next.t("serviceError.product.productHasHistory");
    case "productInABundle":
      return i18next.t("serviceError.product.productInABundle", { count: e.value.bundles });
    case "notAResearchTeam":
      return i18next.t("serviceError.product.notAResearchTeam");
    case "categoryDeleted":
      return i18next.t("serviceError.product.categoryDeleted");
    case "listOnlyFilter":
      return i18next.t("serviceError.product.listOnlyFilter");
    case "discoverOnlyFilter":
      return i18next.t("serviceError.product.discoverOnlyFilter");
    case "tagFilterListOnly":
      return i18next.t("serviceError.product.tagFilterListOnly");
    case "unknownLockFilter":
      return i18next.t("serviceError.product.unknownLockFilter");
    case "bundleNotFound":
      return i18next.t("serviceError.product.bundleNotFound");
    case "bundleNameEmpty":
      return i18next.t("serviceError.product.bundleNameEmpty");
    case "bundleProductTwice":
      return i18next.t("serviceError.product.bundleProductTwice", { product: e.value.productName });
    case "bundleProductMissing":
      return i18next.t("serviceError.product.bundleProductMissing");
    case "bundleProductArchived":
      return i18next.t("serviceError.product.bundleProductArchived", { product: e.value.productName });
    case "bundleProductLocked":
      return i18next.t("serviceError.product.bundleProductLocked", { product: e.value.productName });
    case "tagNotFound":
      return i18next.t("serviceError.product.tagNotFound");
    case "tagNameEmpty":
      return i18next.t("serviceError.product.tagNameEmpty");
    case "tagNameTaken":
      return i18next.t("serviceError.product.tagNameTaken");
    case "tagNotSystem":
      return i18next.t("serviceError.product.tagNotSystem");
    case "tagAppOwned":
      return i18next.t("serviceError.product.tagAppOwned");
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
