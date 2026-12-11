import { fromJsonString } from "@bufbuild/protobuf";

import { NotificationPushSchema } from "../../../gen/warehouse/notification/v1/notification_pb";
import type { NotificationPush } from "../../../gen/warehouse/notification/v1/notification_pb";
import { notificationFromWire } from "../notificationKinds";
import type { NotificationItem } from "../notificationKinds";

// A PUSH'S TAP (`the-notifications-are-pushed-through-fcm`, *on the device*: a tap opens the app on the record —
// switching to its team — and marks it read). The service worker opens /notifications/open?push=<the push's
// protojson> (public/sw.js); that page (pages/notification-open) takes ONE step by this rule:
//
//   | the push                                   | the step                                                   |
//   | ------------------------------------------ | ---------------------------------------------------------- |
//   | for the team this tab is on                | open: the item marked read for this person, its record     |
//   |                                            | opened as a row's tap opens it (recordPath.ts)              |
//   | for another team the person is a member of | switch: this tab moves to that team and loads the page     |
//   |                                            | again — then it is the first row                           |
//   | unreadable, or a team the person is no     | home                                                       |
//   | longer in                                  |                                                            |

/** The push in the page's address, or `null` when it is not one. */
export function parsePush(raw: string | null): NotificationPush | null {
  if (!raw) {
    return null;
  }

  try {
    return fromJsonString(NotificationPushSchema, raw, { ignoreUnknownFields: true });
  } catch {
    return null;
  }
}

export type PushOpenStep =
  | { kind: "open"; teamId: bigint; item: NotificationItem }
  | { kind: "switch"; teamId: bigint }
  | { kind: "home" };

export function pushOpenStep(
  push: NotificationPush | null,
  currentTeamId: bigint | undefined,
  memberTeamIds: readonly bigint[],
): PushOpenStep {
  const notification = push?.notification;

  if (!push || !notification || push.teamId === 0n || notification.id === 0n) {
    return { kind: "home" };
  }

  if (currentTeamId === push.teamId) {
    return { kind: "open", teamId: push.teamId, item: notificationFromWire(notification) };
  }

  if (memberTeamIds.includes(push.teamId)) {
    return { kind: "switch", teamId: push.teamId };
  }

  return { kind: "home" };
}
