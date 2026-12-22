import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { DocumentServiceErrorSchema } from "../../gen/warehouse/document/v1/document_error_pb";
import { unhandledCase } from "./unhandledCase";

// DocumentService's refusals (proto/warehouse/document/v1/document_error.proto), said from `serviceError.document.*`.

const MB = 1024 * 1024;

/** A size cap or a file's size in the person's language — `15 MB`, `1,5 MB` — never a raw byte count. */
function megabytes(bytes: bigint): string {
  return `${(Number(bytes) / MB).toLocaleString(i18next.language || undefined, { maximumFractionDigits: 1 })} MB`;
}

/** The sentence for the DocumentServiceError `err` carries, or undefined when it carries none. */
export function documentRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(DocumentServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "documentNotFound":
      return i18next.t("serviceError.document.documentNotFound");
    case "shareWithSelf":
      return i18next.t("serviceError.document.shareWithSelf");
    case "resourceTypeUnknown":
      return i18next.t("serviceError.document.resourceTypeUnknown");
    case "orderLabelsNotUploaded":
      return i18next.t("serviceError.document.orderLabelsNotUploaded");
    case "appIconWrongType":
      return i18next.t("serviceError.document.appIconWrongType");
    case "fileTooLarge":
      return i18next.t("serviceError.document.fileTooLarge", {
        size: megabytes(e.value.sizeBytes),
        limit: megabytes(e.value.maxBytes),
      });
    case "uploadTokenMalformed":
      return i18next.t("serviceError.document.uploadTokenMalformed");
    case "uploadTokenInvalid":
      return i18next.t("serviceError.document.uploadTokenInvalid");
    case "uploadTokenExpired":
      return i18next.t("serviceError.document.uploadTokenExpired");
    case "noPendingUpload":
      return i18next.t("serviceError.document.noPendingUpload");
    case "fileNotUploaded":
      return i18next.t("serviceError.document.fileNotUploaded");
    case "uploadedFileTooLarge":
      return i18next.t("serviceError.document.uploadedFileTooLarge", { limit: megabytes(e.value.maxBytes) });
    case "appIconNotFound":
      return i18next.t("serviceError.document.appIconNotFound");
    case "notAnAppIcon":
      return i18next.t("serviceError.document.notAnAppIcon");
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
