import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { RegionServiceErrorSchema } from "../../gen/warehouse/region/v1/region_error_pb";
import { unhandledCase } from "./unhandledCase";

// RegionService's refusals (proto/warehouse/region/v1/region_error.proto), said from `serviceError.region.*`.

/** The sentence for the RegionServiceError `err` carries, or undefined when it carries none. */
export function regionRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(RegionServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "regionNotFound":
      return i18next.t("serviceError.region.regionNotFound");
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
