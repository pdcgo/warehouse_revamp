import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryFunctionContext } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { notificationClient, rpcError } from "../../api/clients";
import { key, listQuery } from "../../api/queryClient";
import { timerCall } from "../../api/trace";
import { toaster } from "../../components/feedback/Toaster";
import { notificationFromWire } from "./notificationKinds";
import type { NotificationItem } from "./notificationKinds";

// THE FEED'S READS AND WRITES — notification_service (docs/services/notification_service/rpc.md), for the current team
// (`the-bell-is-a-teams-notification-feed`). Read/unread is the CALLER's: the server answers each item's `read` and the
// count for the person asking, so nothing here filters an answer a second time.
//
//   | what                    | when it is read                                                                     |
//   | ----------------------- | ----------------------------------------------------------------------------------- |
//   | the unread count        | on every screen (the menu's Notifikasi, the ☰ dot): again every 60 s and when the   |
//   |                         | window regains focus (*freshness* — no live connection in the first version)        |
//   | a page of the feed      | only on the Notifikasi page (notifications-open-from-a-menu-item-and-their-page):   |
//   |                         | Semua or Belum dibaca, paged as every list                                          |
//   | a tap / Tandai semua    | written, the screen marked at once, then the count and every page read again        |
//
// ONE PREFIX (`key.notifications`): a mark moves the count and the pages together.

/** How often the menu's count is asked again — and the Notifikasi page's rows while it is open. */
export const NOTIFICATION_REFRESH_MS = 60_000;

const countKey = (teamId: bigint | undefined) => key.notifications(teamId, { unread: true });

/**
 * The menu's figure — its query's options, apart so a test can pin the freshness the decision names.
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
    // A refresh is a TIMER's call — the root of its own short trace, not part of the page's visit (api/trace.ts).
    queryFn: async (context: QueryFunctionContext): Promise<number> => {
      const res = await notificationClient.notificationUnreadCount({ teamId: teamId! }, timerCall(context));

      return Number(res.count);
    },
  } as const;
}

export function useNotificationUnreadCount(teamId: bigint | undefined) {
  return useQuery(unreadCountQuery(teamId));
}

/** One page of the team's feed, as the Notifikasi page draws it. */
export interface NotificationPage {
  items: NotificationItem[];
  /** Whether a page after this one exists — the pager's `hasNext`. */
  hasNext: boolean;
}

/** Which of the feed the Notifikasi page shows — the chips *Semua · Belum dibaca*. */
export type NotificationShow = "all" | "unread";

/** A page's key — under the feed's one prefix, so a mark reaches it; `page` marks it as one for `isPageQuery`. */
const pageKey = (teamId: bigint | undefined, show: NotificationShow, page: number, limit: number) =>
  key.notifications(teamId, { page, limit, show });

/** Whether a held query under the prefix is one of the page's — its key's params carry `page`. */
function isPageQuery(query: { queryKey: readonly unknown[] }): boolean {
  const params = query.queryKey[2];

  return typeof params === "object" && params !== null && "page" in params;
}

/**
 * A page of the team's feed, newest first — the Notifikasi page's list (notifications-open-from-a-menu-item-and-their-page).
 * `unread` asks the server for the CALLER's unread alone (`unread_only`): read/unread is per person, so the filter is
 * the server's, never a second pass here.
 *
 * `listQuery` (HARD RULE 10): a page turn or a chip refines the same question, and the rows on screen stay while the
 * next answer loads. A team switch reloads the app (the switcher's), so no team's rows are ever kept under another's.
 * Read again every 60 s while the page is open, as the bell's open panel was before the page replaced it
 * (`the-bell-is-a-teams-notification-feed`, *freshness*), so a new item arrives on screen with the count that announces
 * it.
 */
export function useNotificationPage(teamId: bigint | undefined, show: NotificationShow, page: number, limit: number) {
  return useQuery({
    ...listQuery,
    queryKey: pageKey(teamId, show, page, limit),
    enabled: teamId !== undefined,
    refetchInterval: NOTIFICATION_REFRESH_MS,
    // A refresh while the page is open is a TIMER's call — the root of its own short trace (api/trace.ts); a page's
    // FIRST read (a new page, a chip) holds no answer yet, so it stays the visit's own ask.
    queryFn: async (context: QueryFunctionContext): Promise<NotificationPage> => {
      const res = await notificationClient.notificationList(
        {
          teamId: teamId!,
          page: { page, limit },
          unreadOnly: show === "unread",
        },
        timerCall(context),
      );

      return {
        items: res.items.map(notificationFromWire),
        hasNext: (res.pageInfo?.currentPage ?? page) < (res.pageInfo?.totalPage ?? 0),
      };
    },
  });
}

/**
 * A mark: the screen first (the count down, the items read on every page of the feed held), then the write, then the
 * count and every page read again — the server's answer is the truth (*Tandai semua dibaca* leaves an item still being
 * written unread; *Belum dibaca* drops what was marked). A refusal puts the screen back by that same read and says why.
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
      client.setQueriesData<NotificationPage>({ queryKey: key.notifications(teamId), predicate: isPageQuery }, (held) =>
        held === undefined ? held : { ...held, items: change.items(held.items) },
      );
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
