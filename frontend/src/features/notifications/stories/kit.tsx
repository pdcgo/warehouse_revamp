import type { ComponentType, ReactNode } from "react";
import type { RouteObject } from "react-router-dom";
import { Outlet } from "react-router-dom";

import { teams } from "../../../../.storybook/fixtures";
import { NotificationKind, addNotifications, notificationScenario } from "../../../../.storybook/notificationStub";
import type { StubNotification } from "../../../../.storybook/notificationStub";
import { LocationProbe, marker, routedPage } from "../../../../.storybook/pageStory";
import { fakePushBrowser } from "../../../../.storybook/pushBrowser";
import type { FakePushBrowser } from "../../../../.storybook/pushBrowser";
import { SUPPLIER_ROUTES } from "../../../../.storybook/supplierRoutes";
import { NotificationsPage } from "../../../pages/notifications";
import { LiveNotificationFeedProvider } from "../LiveNotificationFeed";

// WHAT THE NOTIFIKASI STORIES SHARE (backlog #353, notifications-open-from-a-menu-item-and-their-page) — the page, the
// sidebar's item and the phone's line, on the app's OWN feed (`LiveNotificationFeedProvider`, as layouts/Layout.tsx mounts
// it) reading notification_service through the stub transport (.storybook/notificationStub.ts), on a FAKE browser for
// push (.storybook/pushBrowser.ts — allowed unless a story says otherwise, so no story asks the real browser).

export const SELLING = teams[1]!; // Toko Melati (12)
export const WAREHOUSE = teams[0]!; // Gudang Pusat (11)
export const CABANG = teams.find((t) => t.id === 14n)!; // Gudang Cabang

/** This story's browser — a fresh fake per story (a meta's beforeEach calls `pickBrowser`). */
let storyBrowser: FakePushBrowser = fakePushBrowser("allowed");

export function pickBrowser(browser: FakePushBrowser) {
  storyBrowser = browser;
}

export const browserNow = () => storyBrowser;

/** The app's live feed on the story's browser — read at render, after the story's beforeEach picked it. */
export function StoryFeed({ children }: { children: ReactNode }) {
  return <LiveNotificationFeedProvider browser={storyBrowser}>{children}</LiveNotificationFeedProvider>;
}

/** Where a tap lands — the record pages, stubbed as markers. */
const RECORD_ROUTES: RouteObject[] = [
  marker("/inventories/restock/:id", "at-restock"),
  marker("/inventories/transfer/:id", "at-transfer"),
  marker("/inventories/custom-shipments/in/:id", "at-inbound-parcel"),
  marker("/inventories/custom-shipments/:id", "at-parcel"),
  marker("/orders/:id", "at-order"),
  marker("/liability/:id", "at-liability"),
];

const NOTIFICATIONS_ROUTE: RouteObject = {
  path: "/notifications",
  element: (
    <>
      <NotificationsPage />
      <LocationProbe hidden />
    </>
  ),
};

/** The Notifikasi page alone, under the live feed — a page story. */
export const pageAt = (initial = "/notifications") =>
  routedPage(
    [
      {
        path: "/",
        element: (
          <StoryFeed>
            <Outlet />
          </StoryFeed>
        ),
        children: [NOTIFICATIONS_ROUTE, ...RECORD_ROUTES, marker("*", "at-elsewhere")],
      },
    ],
    initial,
  );

/** A shell (DesktopLayout / MobileLayout) under the live feed — the Notifikasi page, Toko Melati's suppliers, the records. */
export const shellAt = (Shell: ComponentType, initial: string) =>
  routedPage(
    [
      {
        path: "/",
        element: (
          <StoryFeed>
            <Shell />
          </StoryFeed>
        ),
        children: [NOTIFICATIONS_ROUTE, ...SUPPLIER_ROUTES, ...RECORD_ROUTES, marker("*", "at-elsewhere")],
      },
    ],
    initial,
  );

/**
 * Toko Melati's feed (a selling team) — three unread from its warehouses, nine read; newest first. Another team's two
 * are never in its count or its page.
 */
export function seedSelling(): StubNotification[] {
  const from = (team: { id: bigint; name: string }) => ({ actorTeamId: team.id, actorTeamName: team.name });
  const written = addNotifications(SELLING.id, [
    { kind: NotificationKind.RESTOCK_ACCEPTED, recordId: 102n, ...from(WAREHOUSE), minutesAgo: 4 },
    {
      kind: NotificationKind.WAREHOUSE_TRANSFER_ACCEPTED,
      recordId: 57n,
      ...from(CABANG),
      otherTeamId: WAREHOUSE.id,
      otherTeamName: WAREHOUSE.name,
      minutesAgo: 30,
    },
    { kind: NotificationKind.LIABILITY_PAYMENT_ACCEPTED, recordId: 11n, ...from(WAREHOUSE), minutesAgo: 120 },
    { kind: NotificationKind.ORDER_RETURN_ACCEPTED, recordId: 4476n, ...from(WAREHOUSE), minutesAgo: 60 * 20, read: true },
    { kind: NotificationKind.CUSTOM_SHIPMENT_HANDED_OVER, recordId: 801n, ...from(WAREHOUSE), minutesAgo: 60 * 26, read: true },
    { kind: NotificationKind.RESTOCK_ACCEPTED, recordId: 98n, ...from(CABANG), minutesAgo: 60 * 30, read: true },
    { kind: NotificationKind.RESTOCK_RECEIVED_COUNT_CORRECTED, recordId: 95n, ...from(WAREHOUSE), minutesAgo: 60 * 50, read: true },
    { kind: NotificationKind.CUSTOM_SHIPMENT_RECEIVED, recordId: 790n, ...from(CABANG), minutesAgo: 60 * 70, read: true },
    { kind: NotificationKind.ORDER_RETURN_ACCEPTED, recordId: 4470n, ...from(CABANG), minutesAgo: 60 * 75, read: true },
    { kind: NotificationKind.RESTOCK_ACCEPTED, recordId: 93n, ...from(WAREHOUSE), minutesAgo: 60 * 98, read: true },
    { kind: NotificationKind.LIABILITY_PAYMENT_ACCEPTED, recordId: 9n, ...from(WAREHOUSE), minutesAgo: 60 * 120, read: true },
    { kind: NotificationKind.CUSTOM_SHIPMENT_HANDED_OVER, recordId: 777n, ...from(CABANG), minutesAgo: 60 * 150, read: true },
  ]);
  // Another team's — never in Toko Melati's count or page.
  addNotifications(WAREHOUSE.id, [
    { kind: NotificationKind.RESTOCK_CREATED, recordId: 103n, ...from(SELLING), minutesAgo: 1 },
    { kind: NotificationKind.RESTOCK_CREATED, recordId: 104n, ...from(SELLING), minutesAgo: 2 },
  ]);

  return written;
}

/** Nothing read for a while — 25 for Toko Melati, 12 unread: the count says `9+`, the page has a second page. */
export function seedMany(): StubNotification[] {
  const kinds = [
    NotificationKind.RESTOCK_ACCEPTED,
    NotificationKind.WAREHOUSE_TRANSFER_ACCEPTED,
    NotificationKind.CUSTOM_SHIPMENT_HANDED_OVER,
    NotificationKind.ORDER_RETURN_ACCEPTED,
  ];

  return addNotifications(
    SELLING.id,
    Array.from({ length: 25 }, (_, i) => ({
      kind: kinds[i % kinds.length]!,
      recordId: BigInt(200 - i),
      actorTeamId: (i % 2 === 0 ? WAREHOUSE : CABANG).id,
      actorTeamName: (i % 2 === 0 ? WAREHOUSE : CABANG).name,
      otherTeamId: WAREHOUSE.id,
      otherTeamName: WAREHOUSE.name,
      minutesAgo: (i + 1) * 47,
      read: i >= 12,
    })),
  );
}

export const rowId = (n: StubNotification) => `notification-row-${n.id}`;
export const callsOf = (rpc: string) => notificationScenario.calls.filter((c) => c.rpc === rpc);
