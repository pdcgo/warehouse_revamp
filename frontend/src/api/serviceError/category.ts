import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { CategoryServiceErrorSchema } from "../../gen/warehouse/category/v1/category_error_pb";
import { unhandledCase } from "./unhandledCase";

// CategoryService's refusals (proto/warehouse/category/v1/category_error.proto), said from `serviceError.category.*`.

/** The sentence for the CategoryServiceError `err` carries, or undefined when it carries none. */
export function categoryRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(CategoryServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "categoryNotFound":
      return i18next.t("serviceError.category.categoryNotFound");
    case "nameTaken":
      return i18next.t("serviceError.category.nameTaken");
    case "parentNotFound":
      return i18next.t("serviceError.category.parentNotFound");
    case "parentDeleted":
      return i18next.t("serviceError.category.parentDeleted");
    case "selfParent":
      return i18next.t("serviceError.category.selfParent");
    case "hasChildren":
      return i18next.t("serviceError.category.hasChildren", { count: e.value.children });
    case "hasProducts":
      return i18next.t("serviceError.category.hasProducts", { count: e.value.products });
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
