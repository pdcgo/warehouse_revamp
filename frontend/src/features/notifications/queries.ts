import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { notificationClient, rpcError } from "../../api/clients";
import { key } from "../../api/queryClient";
import { toaster } from "../../components/feedback/Toaster";
import { NOTIFICATION_LIMIT, notificationFromWire } from "./notificationKinds";
import type { NotificationItem } from "./notificationKinds";

// THE BELL'S READS AND WRITES — notification_service (docs/services/notification_service/rpc.md), for the current team
// (`the-bell-is-a-teams-notification-feed`). Read/unread is the CALLER's: the server answers each item's `read` and the
// count for the person asking, so nothing here filters an answer a second time.
//
//   | what                    | when it is read                                                                     |
//   | ----------------------- | ----------------------------------------------------------------------------------- |
//   | the unread count        | on every screen (the bell, the ☰ dot): again every 60 s and when the window regains |
//   |                         | focus (*freshness* — no live connection in the first version)                       |
//   | the latest 20           | only while the panel or the sheet is open: on opening, and every 60 s while open    |
//   | a tap / Tandai semua    | written, the screen marked at once, then both read again                            |
//
// ONE PREFIX (`key.notifications`): a mark moves the count and the list together.

/** How often the bell's count is asked again — and an open list's items. */
export const NOTIFICATION_REFRESH_MS = 60_000;

const countKey = (teamId: bigint | undefined) => key.notifications(teamId, { unread: true });
const listKey = (teamId: bigint | undefined) => key.notifications(teamId, { latest: NOTIFICATION_LIMIT });

/**
 * The bell's figure — its query's options, apart so a test can pin the freshness the decision names.
 *
 * ⚠ `refetchOnWindowFocus: true` is THIS read's buy-out of the app's `false` (api/queryClient.ts, HARD RULE 10): the
 * decision asks for it, and one small count per return to the window is not the request storm the rule guards against.
 * `refetchInterval` pauses while the tab is hidden (TanStack's default), so a forgotten tab asks nothing.
 */
export function unreadCountQuery(teamId: bigint | undefined) {
  return {
    queryKey: countKey(teamId),
    enabled: teamId !== undefined,
    refetchInterval: NOTIFICATION_REFRESH_MS,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<number> => {
      const res = await notificationClient.notificationUnreadCount({ teamId: teamId! });

      return Number(res.count);
    },
  } as const;
}

export function useNotificationUnreadCount(teamId: bigint | undefined) {
  return useQuery(unreadCountQuery(teamId));
}

/**
 * The latest 20, newest first — read only while a list is on screen (`watching`).
 *
 * ⚠ NOT `listQuery`: the list has no page or filter to refine — its key changes only with the TEAM, a different subject,
 * and keeping the previous answer would show one team's notifications under the next one's name while it loads
 * (HARD RULE 10). A re-read of the same team keeps its rows anyway (TanStack keeps `data` while it refetches).
 */
export function useNotificationList(teamId: bigint | undefined, watching: boolean) {
  return useQuery({
    queryKey: listKey(teamId),
    enabled: teamId !== undefined && watching,
    refetchInterval: NOTIFICATION_REFRESH_MS,
    queryFn: async (): Promise<NotificationItem[]> => {
      const res = await notificationClient.notificationList({
        teamId: teamId!,
        page: { page: 1, limit: NOTIFICATION_LIMIT },
      });

      return res.items.map(notificationFromWire);
    },
  });
}

/**
 * A mark: the screen first (the count down, the items read), then the write, then both read again — the server's
 * answer is the truth (*Tandai semua dibaca* leaves an item still being written unread). A refusal puts the screen back
 * by that same read and says why.
 */
function useMark<A>(
  teamId: bigint | undefined,
  write: (teamId: bigint, args: A) => Promise<unknown>,
  onScreen: (args: A) => { count: (n: number) => number; items: (items: NotificationItem[]) => NotificationItem[] },
) {
  const { t } = useTranslation();
  const client = useQueryClient();

  return useMutation({
    mutationFn: (args: A) => write(teamId!, args),
    onMutate: async (args: A) => {
      const change = onScreen(args);
      await client.cancelQueries({ queryKey: key.notifications(teamId) });
      client.setQueryData<number>(countKey(teamId), (n) => (n === undefined ? n : change.count(n)));
      client.setQueryData<NotificationItem[]>(listKey(teamId), (items) => (items === undefined ? items : change.items(items)));
    },
    onError: (err) => {
      toaster.create({ type: "error", title: t("notification.markFailed"), description: rpcError(err) });
    },
    onSettled: () => client.invalidateQueries({ queryKey: key.notifications(teamId) }),
  });
}

/** A tap on an unread item — read for this person only. */
export function useNotificationMarkRead(teamId: bigint | undefined) {
  return useMark<string>(
    teamId,
    (team, id) => notificationClient.notificationMarkRead({ teamId: team, notificationIds: [BigInt(id)] }),
    (id) => ({
      count: (n) => Math.max(0, n - 1),
      items: (items) => items.map((item) => (item.id === id ? { ...item, read: true } : item)),
    }),
  );
}

/** *Tandai Semua Dibaca* — every item the team has now, for this person only. */
export function useNotificationMarkAllRead(teamId: bigint | undefined) {
  return useMark<void>(
    teamId,
    (team) => notificationClient.notificationMarkAllRead({ teamId: team }),
    () => ({
      count: () => 0,
      items: (items) => items.map((item) => ({ ...item, read: true })),
    }),
  );
}

// ── PUSH — the person's own *Notifikasi push* switch (#334's NotificationPushSettingGet / Set) ─────────────────────
//
// No team: the switch is the PERSON's, on every device and for every team (`the-notifications-are-pushed-through-fcm`,
// *turning it off*) — so the key carries the person instead, and a sign-in as someone else on the same page never reads
// the last one's answer. Under the notifications prefix, apart from every team's (`"none"`).

const pushSettingKey = (personId: bigint | undefined) =>
  key.notifications(undefined, { pushSettingOf: personId?.toString() ?? "none" });

/**
 * The switch — read only while the profile's section is on screen AND this browser allows push (`enabled`): anywhere
 * else nothing draws it, and a browser that never allowed shows it off whatever it says.
 */
export function usePushSetting(personId: bigint | undefined, enabled: boolean) {
  return useQuery({
    queryKey: pushSettingKey(personId),
    enabled: enabled && personId !== undefined,
    queryFn: async (): Promise<boolean> => (await notificationClient.notificationPushSettingGet({})).pushOn,
  });
}

/** Turning it: the switch moves at once, then the write; a refusal puts it back and says why. */
export function useSetPushSetting(personId: bigint | undefined) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const settingKey = pushSettingKey(personId);

  return useMutation({
    mutationFn: (on: boolean) => notificationClient.notificationPushSettingSet({ pushOn: on }),
    onMutate: async (on: boolean) => {
      await client.cancelQueries({ queryKey: settingKey });
      const before = client.getQueryData<boolean>(settingKey);
      client.setQueryData<boolean>(settingKey, on);

      return { before };
    },
    onError: (err, _on, context) => {
      client.setQueryData<boolean | undefined>(settingKey, context?.before);
      toaster.create({ type: "error", title: t("notification.push.switchFailed"), description: rpcError(err) });
    },
    onSettled: () => client.invalidateQueries({ queryKey: settingKey }),
  });
}
