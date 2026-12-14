// notification_service's NotificationService as Storybook's stub (docs/services/notification_service/rpc.md) — the
// team's notification feed the live bell reads (backlog #333, `the-bell-is-a-teams-notification-feed`).
//
// It answers as the server does, for ONE person (the story's — read/unread is per person on the server, and a story
// stands as one): NotificationList pages the team's items newest first (`occurred_at DESC, id DESC`), each with its
// `read` — with `unread_only`, the unread alone (the Notifikasi page's *Belum dibaca*); NotificationUnreadCount counts
// the team's unread, exact (the screen draws `9+`); NotificationMarkRead marks
// 1..100 ids read, skipping an id that is not this team's item (never refusing the batch); NotificationMarkAllRead marks
// every item the team has. Another team's items are never in a team's answer.
//
// WRITEABLE: `notificationScenario.items` — empty unless a story seeds it (`addNotifications`), so a story that mounts
// the live feed without seeding draws the bell with no figure. Reset by preview.tsx before each story. Every call is
// logged in `notificationScenario.calls`; `refuse` makes the named RPC answer that error instead.
//
// PUSH (#334's four, backlog #335's live push): the caller's devices and switch — `notificationScenario.devices` (the
// tokens registered, with their platform) and `notificationScenario.pushOn` (on until set off, as the server).

import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";

import { NotificationDevicePlatform, NotificationKind } from "../src/gen/warehouse/notification/v1/notification_pb";
import type { NotificationService } from "../src/gen/warehouse/notification/v1/notification_pb";

export interface StubNotification {
  id: bigint;
  teamId: bigint;
  kind: NotificationKind;
  occurredAtUnix: bigint;
  recordId: bigint;
  actorTeamId: bigint;
  actorTeamName: string;
  otherTeamId: bigint;
  otherTeamName: string;
  read: boolean;
}

type Rpc =
  | "NotificationList"
  | "NotificationUnreadCount"
  | "NotificationMarkRead"
  | "NotificationMarkAllRead"
  | "NotificationDeviceRegister"
  | "NotificationDeviceUnregister"
  | "NotificationPushSettingGet"
  | "NotificationPushSettingSet";

export const notificationScenario = {
  items: [] as StubNotification[],
  calls: [] as {
    rpc: Rpc;
    teamId?: bigint;
    ids?: bigint[];
    page?: number;
    limit?: number;
    unreadOnly?: boolean;
    token?: string;
    platform?: NotificationDevicePlatform;
    pushOn?: boolean;
  }[],
  /** The RPC that answers an error instead, and the error — `null` for none. */
  refuse: null as null | { rpc: Rpc; error: ConnectError },
  /** The caller's registered devices — token → platform. */
  devices: new Map<string, NotificationDevicePlatform>(),
  /** The caller's *Notifikasi push* switch — on until set off. */
  pushOn: true,
};

let seq = 5000n;

export function resetNotificationStub() {
  notificationScenario.items = [];
  notificationScenario.calls = [];
  notificationScenario.refuse = null;
  notificationScenario.devices = new Map();
  notificationScenario.pushOn = true;
  seq = 5000n;
}

/**
 * Seeds a team's notifications — newest LAST in the call is not required: the stub sorts by time as the server does.
 * Returns the rows written, their ids handed out in order.
 */
export function addNotifications(
  teamId: bigint,
  rows: (Partial<StubNotification> & Pick<StubNotification, "kind" | "recordId" | "actorTeamName"> & { minutesAgo: number })[],
): StubNotification[] {
  const now = BigInt(Math.floor(Date.now() / 1000));
  const written = rows.map(({ minutesAgo, ...row }) => {
    seq += 1n;

    return {
      id: seq,
      teamId,
      occurredAtUnix: now - BigInt(minutesAgo * 60),
      actorTeamId: 0n,
      otherTeamId: 0n,
      otherTeamName: "",
      read: false,
      ...row,
    };
  });
  notificationScenario.items.push(...written);

  return written;
}

/** The team's unread, as the stub holds it — a story's pin on what a mark wrote. */
export const unreadIn = (teamId: bigint) => notificationScenario.items.filter((n) => n.teamId === teamId && !n.read).length;

function refused(rpc: Rpc) {
  const refuse = notificationScenario.refuse;
  if (refuse && refuse.rpc === rpc) {
    throw refuse.error;
  }
}

function mustHaveTeam(teamId: bigint) {
  if (teamId <= 0n) {
    throw new ConnectError("team_id: value must be greater than 0", Code.InvalidArgument);
  }
}

const newestFirst = (a: StubNotification, b: StubNotification) =>
  a.occurredAtUnix !== b.occurredAtUnix ? (a.occurredAtUnix > b.occurredAtUnix ? -1 : 1) : a.id > b.id ? -1 : a.id < b.id ? 1 : 0;

export const notificationService: Partial<ServiceImpl<typeof NotificationService>> = {
  notificationList: (req) => {
    const page = req.page?.page ?? 0;
    const limit = req.page?.limit ?? 0;
    notificationScenario.calls.push({ rpc: "NotificationList", teamId: req.teamId, page, limit, unreadOnly: req.unreadOnly });
    refused("NotificationList");
    mustHaveTeam(req.teamId);
    if (page < 1 || limit < 1 || limit > 200) {
      throw new ConnectError("page: invalid", Code.InvalidArgument);
    }

    // `unread_only` — the Notifikasi page's *Belum dibaca*: the caller's unread alone, the page and the total over those.
    const rows = notificationScenario.items
      .filter((n) => n.teamId === req.teamId && (!req.unreadOnly || !n.read))
      .sort(newestFirst);
    const items = rows.slice((page - 1) * limit, page * limit);

    return {
      items: items.map((n) => ({
        id: n.id,
        kind: n.kind,
        occurredAtUnix: n.occurredAtUnix,
        read: n.read,
        recordId: n.recordId,
        actorTeamId: n.actorTeamId,
        actorTeamName: n.actorTeamName,
        otherTeamId: n.otherTeamId,
        otherTeamName: n.otherTeamName,
      })),
      pageInfo: {
        currentPage: page,
        totalPage: Math.max(1, Math.ceil(rows.length / limit)),
        totalItems: BigInt(rows.length),
      },
    };
  },

  notificationUnreadCount: (req) => {
    notificationScenario.calls.push({ rpc: "NotificationUnreadCount", teamId: req.teamId });
    refused("NotificationUnreadCount");
    mustHaveTeam(req.teamId);

    return { count: BigInt(unreadIn(req.teamId)) };
  },

  notificationMarkRead: (req) => {
    notificationScenario.calls.push({ rpc: "NotificationMarkRead", teamId: req.teamId, ids: [...req.notificationIds] });
    refused("NotificationMarkRead");
    mustHaveTeam(req.teamId);
    if (req.notificationIds.length < 1 || req.notificationIds.length > 100) {
      throw new ConnectError("notification_ids: 1 to 100 ids", Code.InvalidArgument);
    }

    // An id that is not this team's item is skipped — the batch is never refused for it.
    for (const n of notificationScenario.items) {
      if (n.teamId === req.teamId && req.notificationIds.includes(n.id)) {
        n.read = true;
      }
    }

    return {};
  },

  notificationMarkAllRead: (req) => {
    notificationScenario.calls.push({ rpc: "NotificationMarkAllRead", teamId: req.teamId });
    refused("NotificationMarkAllRead");
    mustHaveTeam(req.teamId);

    for (const n of notificationScenario.items) {
      if (n.teamId === req.teamId) {
        n.read = true;
      }
    }

    return {};
  },

  notificationDeviceRegister: (req) => {
    notificationScenario.calls.push({ rpc: "NotificationDeviceRegister", token: req.token, platform: req.platform });
    refused("NotificationDeviceRegister");
    if (req.token === "" || req.platform === NotificationDevicePlatform.UNSPECIFIED) {
      throw new ConnectError("token and platform are required", Code.InvalidArgument);
    }
    notificationScenario.devices.set(req.token, req.platform);

    return {};
  },

  notificationDeviceUnregister: (req) => {
    notificationScenario.calls.push({ rpc: "NotificationDeviceUnregister", token: req.token });
    refused("NotificationDeviceUnregister");
    notificationScenario.devices.delete(req.token);

    return {};
  },

  notificationPushSettingGet: () => {
    notificationScenario.calls.push({ rpc: "NotificationPushSettingGet" });
    refused("NotificationPushSettingGet");

    return { pushOn: notificationScenario.pushOn };
  },

  notificationPushSettingSet: (req) => {
    notificationScenario.calls.push({ rpc: "NotificationPushSettingSet", pushOn: req.pushOn });
    refused("NotificationPushSettingSet");
    notificationScenario.pushOn = req.pushOn;

    return {};
  },
};

export { NotificationDevicePlatform, NotificationKind };
