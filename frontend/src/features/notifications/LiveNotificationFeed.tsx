import { useCallback, useMemo } from "react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import { useTeam } from "../team/TeamContext";
import { ProvideNotificationFeed } from "./NotificationFeed";
import type { NotificationFeed } from "./NotificationFeed";
import type { NotificationItem } from "./notificationKinds";
import { realPushBrowser } from "./push/browserPush";
import type { PushBrowser } from "./push/browserPush";
import { useLivePush } from "./push/useLivePush";
import { useNotificationMarkAllRead, useNotificationMarkRead, useNotificationUnreadCount } from "./queries";
import { opensByReading, recordPathOf } from "./recordPath";

// THE LIVE FEED (backlog #333, `the-bell-is-a-teams-notification-feed`; since #353 the menu's item and its page —
// notifications-open-from-a-menu-item-and-their-page): the CURRENT team's notifications from notification_service, for
// the menu's *Notifikasi* figure, the ☰ dot, the More sheet's line and the Notifikasi page — mounted once by the app's
// shell (layouts/Layout.tsx), above whichever shell mounts, so the two never ask twice.
//
//   the count        every screen: asked again every 60 s and when the window regains focus (features/notifications/queries.ts)
//   a tap            marks that item read (an unread one) and opens its record
//   Tandai Semua     every item the team has now, read for this person
//   push             this browser's push and the person's switch (backlog #335, push/useLivePush.ts): the *Aktifkan
//                    notifikasi* row, the profile's *Notifikasi push* switch, the device registered on every open
//
// The page's rows are not the feed's: the page reads them a page at a time itself (queries.ts `useNotificationPage`).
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

  const count = useNotificationUnreadCount(teamId);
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
      unread: count.data ?? 0,
      markRead: (id) => markOne(id),
      markAllRead: () => markEvery(),
      push: live.push,
      askPush: live.askPush,
      askingPush: live.askingPush,
      setPushEnabled: live.setPushEnabled,
      watchPush: live.watchPush,
      openRecord,
    };
  }, [
    teamId,
    count.data,
    markOne,
    markEvery,
    live.push,
    live.askPush,
    live.askingPush,
    live.setPushEnabled,
    live.watchPush,
    openRecord,
  ]);

  return <ProvideNotificationFeed feed={feed}>{children}</ProvideNotificationFeed>;
}
