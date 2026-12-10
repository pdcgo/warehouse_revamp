import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { latestNotifications } from "./notificationKinds";
import type { NotificationItem } from "./notificationKinds";
import type { PushState } from "./pushState";

// THE CURRENT TEAM'S NOTIFICATIONS — what the bell, the phone's ☰ dot, the More sheet's *Notifikasi* line and the
// profile page's *Notifikasi push* switch read.
//
// Two providers give it, with one shape:
//
//   | provider                         | where                         | what                                           |
//   | -------------------------------- | ----------------------------- | ---------------------------------------------- |
//   | `LiveNotificationFeedProvider`   | the app's shell (Layout.tsx)  | notification_service (#331): the count asked   |
//   |                                  |                               | again every 60 s and when the window regains   |
//   |                                  |                               | focus, the latest 20 while a list is open, a   |
//   |                                  |                               | tap and Tandai Semua Dibaca written (#333);    |
//   |                                  |                               | this browser's push and the person's switch    |
//   |                                  |                               | (#335)                                         |
//   | `NotificationFeedProvider`       | the stories                   | made-up items, read and marked in memory — the |
//   |                                  |                               | accepted prototype's pictures (#332)           |
//
// With NO provider above it — a story of the shell that mounts none — `useNotificationFeed()` answers `null` and every
// part that reads it draws nothing.

export interface NotificationFeed {
  /** The latest notifications, newest first — at most 20. */
  items: NotificationItem[];
  /** The current team's unread — ALL of them, which can be more than the 20 shown. */
  unread: number;
  markAllRead: () => void;
  markRead: (id: string) => void;
  /**
   * Where THIS browser stands on push, and the person's own switch (`the-notifications-are-pushed-through-fcm`) —
   * `null` where nothing wires push: no *Aktifkan notifikasi* row, no profile switch. The live feed reads it from the
   * browser and the server (backlog #335, push/useLivePush.ts); the prototype's stories hand it in.
   */
  push: PushState | null;
  /** *Aktifkan* — asks the browser (its own prompt); never at sign-in, only from the bell and the profile's switch. */
  askPush: () => void;
  /** The browser's prompt is open, or its answer is being registered — *Aktifkan* shows it is busy. */
  askingPush?: boolean;
  /** The profile page's *Notifikasi push* switch. */
  setPushEnabled: (on: boolean) => void;
  /**
   * The profile's switch is on screen: the live feed reads the person's answer only while it is; the returned
   * function says it left. Absent: `push` is simply there.
   */
  watchPush?: () => () => void;
  /**
   * A list is on screen — the panel or the sheet. The live feed reads its items only while one is (the count alone is
   * what every screen needs); the returned function says it left. Absent: the items are always there.
   */
  watchList?: () => () => void;
  /** The items' read, while it runs or after it failed — absent: the items are simply there. */
  listState?: { loading: boolean; refreshing: boolean; error: string };
  /**
   * A tap the feed opens itself, for a record whose page it must read first (a parcel that may be coming IN): `true` when
   * it took the tap — the row then does not follow its own link. Absent or `false`: the row's link opens it.
   */
  openRecord?: (item: NotificationItem) => boolean;
}

const NotificationFeedContext = createContext<NotificationFeed | null>(null);

/** The current team's notifications, or `null` where nothing provides them (a shell story that mounts no provider). */
export function useNotificationFeed(): NotificationFeed | null {
  return useContext(NotificationFeedContext);
}

/** Hands a feed to everything under it — the live provider's and the prototype's one way in. */
export function ProvideNotificationFeed({ feed, children }: { feed: NotificationFeed | null; children: ReactNode }) {
  return <NotificationFeedContext.Provider value={feed}>{children}</NotificationFeedContext.Provider>;
}

/** Push already on — what a story gets unless it draws a push state. */
const PUSH_ON: PushState = { permission: "allowed", enabled: true };

/**
 * The prototype's provider: made-up items, read and marked in memory. *Aktifkan* stands in for the person pressing
 * Allow in the browser's own prompt.
 */
export function NotificationFeedProvider({
  initial,
  push: initialPush = PUSH_ON,
  children,
}: {
  initial: NotificationItem[];
  push?: PushState;
  children: ReactNode;
}) {
  const [items, setItems] = useState(initial);
  const [push, setPush] = useState(initialPush);

  const markAllRead = useCallback(() => setItems((all) => all.map((item) => ({ ...item, read: true }))), []);
  const markRead = useCallback(
    (id: string) => setItems((all) => all.map((item) => (item.id === id ? { ...item, read: true } : item))),
    [],
  );
  const askPush = useCallback(() => setPush({ permission: "allowed", enabled: true }), []);
  const setPushEnabled = useCallback((on: boolean) => setPush((now) => ({ ...now, enabled: on })), []);

  const feed = useMemo<NotificationFeed>(
    () => ({
      items: latestNotifications(items),
      unread: items.filter((item) => !item.read).length,
      markAllRead,
      markRead,
      push,
      askPush,
      setPushEnabled,
    }),
    [items, markAllRead, markRead, push, askPush, setPushEnabled],
  );

  return <ProvideNotificationFeed feed={feed}>{children}</ProvideNotificationFeed>;
}
