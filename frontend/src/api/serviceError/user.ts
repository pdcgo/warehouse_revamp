import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { UserServiceErrorSchema } from "../../gen/warehouse/user/v1/user_error_pb";
import { unhandledCase } from "./unhandledCase";

// user_service's refusals — UserService, AuthService and AgentService (proto/warehouse/user/v1/user_error.proto), said from
// `serviceError.user.*`. Sign-in's *invalid username or password* and *current password is incorrect* are Unauthenticated,
// not cases: rpcError says them as written.

/** The sentence for the UserServiceError `err` carries, or undefined when it carries none. */
export function userRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(UserServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "userNotFound":
      return i18next.t("serviceError.user.userNotFound");
    case "roleRequired":
      return i18next.t("serviceError.user.roleRequired");
    case "accountTaken":
      return i18next.t("serviceError.user.accountTaken");
    case "usernameReserved":
      return i18next.t("serviceError.user.usernameReserved");
    case "rootUsernameKept":
      return i18next.t("serviceError.user.rootUsernameKept");
    case "phoneCharacters":
      return i18next.t("serviceError.user.phoneCharacters");
    case "phoneDigitCount":
      return i18next.t("serviceError.user.phoneDigitCount");
    case "phoneCountryCodeZero":
      return i18next.t("serviceError.user.phoneCountryCodeZero");
    case "phoneStart":
      return i18next.t("serviceError.user.phoneStart");
    case "phoneTooLong":
      return i18next.t("serviceError.user.phoneTooLong");
    case "phoneTaken":
      return i18next.t("serviceError.user.phoneTaken");
    case "emailTaken":
      return i18next.t("serviceError.user.emailTaken");
    case "erasedNeverEdited":
      return i18next.t("serviceError.user.erasedNeverEdited");
    case "erasedNeverGivenPassword":
      return i18next.t("serviceError.user.erasedNeverGivenPassword");
    case "erasedNeverUnsuspended":
      return i18next.t("serviceError.user.erasedNeverUnsuspended");
    case "erasedJoinsNoTeam":
      return i18next.t("serviceError.user.erasedJoinsNoTeam");
    case "suspendedNotAdded":
      return i18next.t("serviceError.user.suspendedNotAdded");
    case "eraseNeedsSuspend":
      return i18next.t("serviceError.user.eraseNeedsSuspend");
    case "erasedUsernameTaken":
      return i18next.t("serviceError.user.erasedUsernameTaken", { username: e.value.username });
    case "photoEraseFailed":
      return i18next.t("serviceError.user.photoEraseFailed");
    case "memberActionMissing":
      return i18next.t("serviceError.user.memberActionMissing");
    case "roleNotOfTeamType":
      return i18next.t("serviceError.user.roleNotOfTeamType");
    case "teamTypeUnchecked":
      return i18next.t("serviceError.user.teamTypeUnchecked");
    case "rootNeedsActiveAccount":
      return i18next.t("serviceError.user.rootNeedsActiveAccount");
    case "notARoot":
      return i18next.t("serviceError.user.notARoot");
    case "lastRoot":
      return i18next.t("serviceError.user.lastRoot");
    case "agentNotRegistered":
      return i18next.t("serviceError.user.agentNotRegistered");
    case "agentRedirectNotRegistered":
      return i18next.t("serviceError.user.agentRedirectNotRegistered");
    case "agentRedirectUnreadable":
      return i18next.t("serviceError.user.agentRedirectUnreadable");
    case "connectionNameEmpty":
      return i18next.t("serviceError.user.connectionNameEmpty");
    case "connectionNotFound":
      return i18next.t("serviceError.user.connectionNotFound");
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
