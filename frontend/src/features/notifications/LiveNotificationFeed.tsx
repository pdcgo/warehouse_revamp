import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { rpcError } from "../../api/clients";
import { useAuth } from "../auth/AuthContext";
import { useTeam } from "../team/TeamContext";
import { ProvideNotificationFeed } from "./NotificationFeed";
import type { NotificationFeed } from "./NotificationFeed";
import type { NotificationItem } from "./notificationKinds";
import { realPushBrowser } from "./push/browserPush";
import type { PushBrowser } from "./push/browserPush";
import { useLivePush } from "./push/useLivePush";
import {
  useNotificationList,
  useNotificationMarkAllRead,
  useNotificationMarkRead,
  useNotificationUnreadCount,
} from "./queries";
import { opensByReading, recordPathOf } from "./recordPath";

// THE LIVE BELL'S FEED (backlog #333, `the-bell-is-a-teams-notification-feed`, the-notification-prototype-is-accepted):
// the CURRENT team's notifications from notification_service, for the bell, the ☰ dot and the More sheet's line —
// mounted once by the app's shell (layouts/Layout.tsx), above whichever shell mounts, so the two never ask twice.
//
//   the count        every screen: asked again every 60 s and when the window regains focus (features/notifications/queries.ts)
//   the latest 20    only while the panel or the sheet is open (`watchList`)
//   a tap            marks that item read (an unread one) and opens its record
//   Tandai Semua     every item the team has now, read for this person
//   push             this browser's push and the person's switch (backlog #335, push/useLivePush.ts): the *Aktifkan
//                    notifikasi* row, the profile's *Notifikasi push* switch, the device registered on every open
//
// With no current team (still loading the memberships) it provides nothing, and nothing is drawn.
//
// `browser` is the push seam (push/browserPush.ts) — the real browser unless a story hands in a fake.
export function LiveNotificationFeedProvider({
  children,
  browser = realPushBrowser,
}: {
  children: ReactNode;
  browser?: PushBrowser;
}) {
  const { current } = useTeam();
  const { identity } = useAuth();
  const teamId = current?.teamId;
  const navigate = useNavigate();

  // How many lists are on screen — the panel and the sheet each count themselves in while mounted.
  const [watching, setWatching] = useState(0);
  const watchList = useCallback(() => {
    setWatching((n) => n + 1);

    return () => setWatching((n) => n - 1);
  }, []);

  const count = useNotificationUnreadCount(teamId);
  const list = useNotificationList(teamId, watching > 0);
  const markRead = useNotificationMarkRead(teamId);
  const markAllRead = useNotificationMarkAllRead(teamId);
  const markOne = markRead.mutate;
  const markEvery = markAllRead.mutate;
  const live = useLivePush(browser, identity?.identityId);

  // A parcel's created / cancelled item may be coming IN: the feed reads it, then opens the page for its way
  // (recordPath.ts) — the row does not follow its own link.
  const openRecord = useCallback(
    (item: NotificationItem) => {
      if (!opensByReading(item) || teamId === undefined) {
        return false;
      }

      void recordPathOf(item, teamId).then((to) => navigate(to));

      return true;
    },
    [teamId, navigate],
  );

  const feed = useMemo<NotificationFeed | null>(() => {
    if (teamId === undefined) {
      return null;
    }

    return {
      items: list.data ?? [],
      unread: count.data ?? 0,
      markRead: (id) => markOne(id),
      markAllRead: () => markEvery(),
      push: live.push,
      askPush: live.askPush,
      askingPush: live.askingPush,
      setPushEnabled: live.setPushEnabled,
      watchPush: live.watchPush,
      watchList,
      listState: {
        // A first read with nothing to show yet — never the empty state, which would say "none" before the answer.
        loading: watching > 0 && list.isPending,
        refreshing: list.isFetching && !list.isPending,
        error: list.isError ? rpcError(list.error) : "",
      },
      openRecord,
    };
  }, [
    teamId,
    watching,
    list.data,
    list.isPending,
    list.isFetching,
    list.isError,
    list.error,
    count.data,
    markOne,
    markEvery,
    live.push,
    live.askPush,
    live.askingPush,
    live.setPushEnabled,
    live.watchPush,
    watchList,
    openRecord,
  ]);

  return <ProvideNotificationFeed feed={feed}>{children}</ProvideNotificationFeed>;
}
