import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { AppServiceErrorSchema } from "../../gen/warehouse/app/v1/app_error_pb";
import { unhandledCase } from "./unhandledCase";

// app_service's refusals (proto/warehouse/app/v1/app_error.proto), said from `serviceError.app.*`.

/** The sentence for the AppServiceError `err` carries, or undefined when it carries none. */
export function appRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(AppServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "appNotFound":
      return i18next.t("serviceError.app.appNotFound");
    case "nameEmpty":
      return i18next.t("serviceError.app.nameEmpty");
    case "nameTaken":
      return i18next.t("serviceError.app.nameTaken");
    case "noTick":
      return i18next.t("serviceError.app.noTick");
    case "iconNotConfirmed":
      return i18next.t("serviceError.app.iconNotConfirmed");
    case "iconTaken":
      return i18next.t("serviceError.app.iconTaken");
    case "iconBothWays":
      return i18next.t("serviceError.app.iconBothWays");
    case "connectorKept":
      return i18next.t("serviceError.app.connectorKept");
    case "versionNotFound":
      return i18next.t("serviceError.app.versionNotFound");
    case "versionEmpty":
      return i18next.t("serviceError.app.versionEmpty");
    case "fileNotConfirmed":
      return i18next.t("serviceError.app.fileNotConfirmed");
    case "versionTaken":
      return i18next.t("serviceError.app.versionTaken");
    case "fileTaken":
      return i18next.t("serviceError.app.fileTaken");
    case "connectorNoVersions":
      return i18next.t("serviceError.app.connectorNoVersions");
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
