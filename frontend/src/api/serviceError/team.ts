import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { TeamServiceErrorSchema } from "../../gen/warehouse/team/v1/team_error_pb";
import { unhandledCase } from "./unhandledCase";
import { userRefusal } from "./user";

// team_service's refusals (proto/warehouse/team/v1/team_error.proto), said from `serviceError.team.*`.

/** The sentence for the TeamServiceError `err` carries, or undefined when it carries none. */
export function teamRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(TeamServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "teamNotFound":
      return i18next.t("serviceError.team.teamNotFound");
    case "codeTaken":
      // The words Settings' *Kode tim* and Edit Team say for the same refusal (features/teams/teamCode.ts).
      return e.value.former
        ? i18next.t("serviceError.team.codeTakenFormer", { code: e.value.teamCode })
        : i18next.t("serviceError.team.codeTaken", { code: e.value.teamCode, team: e.value.teamName });
    case "codeExists":
      return i18next.t("serviceError.team.codeExists");
    case "codeBlank":
      return i18next.t("serviceError.team.codeBlank");
    case "codeNotSelling":
      return i18next.t("serviceError.team.codeNotSelling");
    case "productCodeClash":
      return e.value.productCode === ""
        ? i18next.t("serviceError.team.productCodeClashMeanwhile")
        : i18next.t("serviceError.team.productCodeClash", { product: e.value.productCode, code: e.value.newCode });
    case "teamTypeUnknown":
      return i18next.t("serviceError.team.teamTypeUnknown");
    case "rootNotCreated":
      return i18next.t("serviceError.team.rootNotCreated");
    case "rootNotDeleted":
      return i18next.t("serviceError.team.rootNotDeleted");
    case "markNotSelling":
      return i18next.t("serviceError.team.markNotSelling");
    case "ownerRefused":
      // user_service's own case rides along when it typed the refusal; else its sentence, as written.
      return i18next.t("serviceError.team.ownerRefused", { reason: userRefusal(err) ?? e.value.reason });
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
