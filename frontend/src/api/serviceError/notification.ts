import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { NotificationServiceErrorSchema } from "../../gen/warehouse/notification/v1/notification_error_pb";
import { unhandledCase } from "./unhandledCase";

// NotificationService's refusals (proto/warehouse/notification/v1/notification_error.proto), said from
// `serviceError.notification.*`. Its one case today is Notify's — an in-process write no screen calls; said all the
// same, should a caller pass it on.

/** The sentence for the NotificationServiceError `err` carries, or undefined when it carries none. */
export function notificationRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(NotificationServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "notificationInvalid":
      return i18next.t("serviceError.notification.notificationInvalid");
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
