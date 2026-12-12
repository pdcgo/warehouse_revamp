import type { ComponentType } from "react";
import { useMemo } from "react";
import type { ReactNode } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import type { RouteObject } from "react-router-dom";
import { useLocation } from "react-router-dom";
import { Text } from "@chakra-ui/react";
import { create, toJsonString } from "@bufbuild/protobuf";
import { ConnectError, Code } from "@connectrpc/connect";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { withTheAppsFocusRule } from "../../../../.storybook/appFocusRule";
import { teams } from "../../../../.storybook/fixtures";
import {
  NotificationDevicePlatform,
  NotificationKind,
  addNotifications,
  notificationScenario,
  unreadIn,
} from "../../../../.storybook/notificationStub";
import type { StubNotification } from "../../../../.storybook/notificationStub";
import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { fakePushBrowser } from "../../../../.storybook/pushBrowser";
import type { FakePushBrowser } from "../../../../.storybook/pushBrowser";
import { seedRestockResolutionsForStory } from "../../../../.storybook/restockResolutionScenario";
import { asRole } from "../../../../.storybook/sessionScenario";
import { key } from "../../../api/queryClient";
import { NotificationPushSchema } from "../../../gen/warehouse/notification/v1/notification_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { DesktopLayout } from "../../../layouts/desktop/DesktopLayout";
import { MobileLayout } from "../../../layouts/mobile/MobileLayout";
import { NotificationOpenPage } from "../../../pages/notification-open";
import { NotificationsPage } from "../../../pages/notifications";
import { PushNotificationsSection } from "../../../pages/profile/components/PushNotificationsSection";
import { LiveNotificationFeedProvider } from "../LiveNotificationFeed";
import { NOTIFICATION_REFRESH_MS } from "../queries";

// THE LIVE FEED IN THE SHELL (backlog #333, then #353 — notifications-open-from-a-menu-item-and-their-page: the bell is
// gone, a *Notifikasi* menu item and its page took its place): the shell with the app's own feed —
// `LiveNotificationFeedProvider`, as layouts/Layout.tsx mounts it — reading notification_service through the stub
// transport (.storybook/notificationStub.ts, one person, writeable).
//
//   | story                                   | what it pins                                                           |
//   | --------------------------------------- | ---------------------------------------------------------------------- |
//   | Desktop · the team's count and its page | the menu's figure is the current team's unread; the list is read only  |
//   |                                         | on the Notifikasi page, newest first, a page of 20; no push row        |
//   | Desktop · a tap …                       | an unread item is marked read for this person and its record opens;    |
//   |                                         | a read one opens with nothing written                                  |
//   | Desktop · Tandai Semua Dibaca           | every item read, the figure gone                                       |
//   | Desktop · read again on focus / 60 s    | the decided freshness                                                  |
//   | Desktop · a parcel …                    | a parcel coming IN opens its inbound page, an outbound one its own     |
//   | Desktop · the list cannot be read       | the server's refusal on the page, never an empty list                  |
//   | Phone · …                               | the ☰ dot, the More sheet's line opening the page, a tap there, live    |
//   | Desktop · Aktifkan … / Block …          | the live push row at the page's top (#335): the browser's prompt only  |
//   |                                         | on the tap; Allow registers this device and turns the switch on        |
//   | Desktop · allowed: … every open         | push already allowed: the device registered once per open, the words   |
//   |                                         | left for the service worker (again on a language change), no row      |
//   | Desktop · blocked later …               | the browser's own settings changed: the row comes back as the how-to   |
//   | Desktop · a push's tap …                | /notifications/open: the record opens, the item read; unreadable → home|
//   | Profile · …                             | the profile's switch live: the person's own answer, read only there    |
//   | Profile · … the prompt refused          | its checkbox (what a screen reader reads) always as drawn (#355)       |
//
// Every story runs on a FAKE browser (.storybook/pushBrowser.ts) — allowed unless it says otherwise — so no story asks
// the real browser for anything.

const SELLING = teams[1]!; // Toko Melati (12)
const WAREHOUSE = teams[0]!; // Gudang Pusat (11)
const CABANG = teams.find((t) => t.id === 14n)!; // Gudang Cabang

/** Where a tap landed — the path, so a story can read the record's id. */
function Arrived({ testId }: { testId: string }) {
  const { pathname } = useLocation();

  return <Text data-testid={testId}>{pathname}</Text>;
}

const at = (path: string, testId: string): RouteObject => ({ path, element: <Arrived testId={testId} /> });

/** The story's QueryClient, for the probe on the count's own options. */
let storyClient: QueryClient | null = null;
function ClientProbe() {
  storyClient = useQueryClient();

  return null;
}

/** This story's browser — a fresh fake per story (meta's beforeEach), push already allowed unless a story says. */
let storyBrowser: FakePushBrowser = fakePushBrowser("allowed");

/** The app's live feed on the story's browser — read at render, after the story's beforeEach picked it. */
function StoryFeed({ children }: { children: ReactNode }) {
  return <LiveNotificationFeedProvider browser={storyBrowser}>{children}</LiveNotificationFeedProvider>;
}

const shellAt = (Shell: ComponentType, initial = "/home") =>
  routedPage(
    [
      {
        path: "/",
        element: (
          <StoryFeed>
            <ClientProbe />
            <Shell />
          </StoryFeed>
        ),
        children: [
          { index: true, element: <Arrived testId="at-root" /> },
          at("/home", "at-home"),
          at("/inventories/restock/:id", "at-restock"),
          at("/inventories/transfer/:id", "at-transfer"),
          at("/inventories/custom-shipments/in/:id", "at-inbound-parcel"),
          at("/inventories/custom-shipments/:id", "at-parcel"),
          at("/orders/:id", "at-order"),
          at("/liability/:id", "at-liability"),
          { path: "/notifications", element: <NotificationsPage /> },
          { path: "/notifications/open", element: <NotificationOpenPage /> },
          { path: "/profile", element: <PushNotificationsSection /> },
        ],
      },
    ],
    initial,
  );

const DesktopShell = shellAt(DesktopLayout);
const PhoneShell = shellAt(MobileLayout);

/** Toko Melati's feed: three unread from its warehouses, two read — newest first: 102, 57, 11, 4476, 801. */
let selling: StubNotification[] = [];
function seedSelling() {
  selling = addNotifications(SELLING.id, [
    { kind: NotificationKind.RESTOCK_ACCEPTED, recordId: 102n, actorTeamId: WAREHOUSE.id, actorTeamName: WAREHOUSE.name, minutesAgo: 4 },
    {
      kind: NotificationKind.WAREHOUSE_TRANSFER_ACCEPTED,
      recordId: 57n,
      actorTeamId: CABANG.id,
      actorTeamName: CABANG.name,
      otherTeamId: WAREHOUSE.id,
      otherTeamName: WAREHOUSE.name,
      minutesAgo: 30,
    },
    { kind: NotificationKind.LIABILITY_PAYMENT_ACCEPTED, recordId: 11n, actorTeamId: WAREHOUSE.id, actorTeamName: WAREHOUSE.name, minutesAgo: 120 },
    { kind: NotificationKind.ORDER_RETURN_ACCEPTED, recordId: 4476n, actorTeamId: WAREHOUSE.id, actorTeamName: WAREHOUSE.name, minutesAgo: 1440, read: true },
    { kind: NotificationKind.CUSTOM_SHIPMENT_HANDED_OVER, recordId: 801n, actorTeamId: WAREHOUSE.id, actorTeamName: WAREHOUSE.name, minutesAgo: 2880, read: true },
  ]);
  // Another team's — never in Toko Melati's count or list.
  addNotifications(WAREHOUSE.id, [
    { kind: NotificationKind.RESTOCK_CREATED, recordId: 103n, actorTeamId: SELLING.id, actorTeamName: SELLING.name, minutesAgo: 1 },
    { kind: NotificationKind.RESTOCK_CREATED, recordId: 104n, actorTeamId: SELLING.id, actorTeamName: SELLING.name, minutesAgo: 2 },
  ]);
}

const rowId = (n: StubNotification) => `notification-row-${n.id}`;
const callsOf = (rpc: string) => notificationScenario.calls.filter((c) => c.rpc === rpc);

/** The menu's figure — the sidebar's *Notifikasi* item's count. */
const COUNT = "nav-count-/notifications";

const meta = {
  title: "Features/Notifications/Live",
  component: DesktopLayout,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
    seedSelling();
    storyBrowser = fakePushBrowser("allowed");
  },
  render: () => <DesktopShell />,
} satisfies Meta<typeof DesktopLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

const shellIsUp = async (canvasElement: HTMLElement) => {
  await within(canvasElement).findByTestId("at-home", {}, { timeout: 6000 });
};

/** The page's rows are on screen and no re-read is dimming them — RefreshOverlay turns their clicks off while it runs. */
const pageListed = async (canvasElement: HTMLElement) => {
  const page = await within(canvasElement).findByTestId("notifications-page", {}, { timeout: 6000 });
  await waitFor(() => expect(within(page).getByTestId("notifications-list")).toBeVisible());
  await waitFor(() => expect(within(page).getByTestId("refresh-overlay")).not.toHaveAttribute("data-busy"));

  return page;
};

/** The sidebar's *Notifikasi* item — the way to the page on a desktop. */
const menuItem = (canvasElement: HTMLElement) =>
  within(within(canvasElement).getByTestId("sidebar")).getByRole("link", { name: new RegExp(`^${i18n.t("nav.notifications")}`) });

/** Opens the Notifikasi page from the menu and waits for its first answer. */
const openPage = async (canvasElement: HTMLElement) => {
  const asked = callsOf("NotificationList").length;
  await userEvent.click(menuItem(canvasElement));
  // Every opening reads the page again (always fresh): wait for that answer.
  await waitFor(() => expect(callsOf("NotificationList").length).toBeGreaterThan(asked));

  return pageListed(canvasElement);
};

// ── Desktop ─────────────────────────────────────────────────────────────────────────────────────

// The menu's figure is the CURRENT team's unread (another team's two are not in it); the list is read only on the
// Notifikasi page — newest first, a page of 20 — and with push already allowed in this browser there is no push row.
export const DesktopCountAndLatest: Story = {
  name: "Desktop · the team's count and its page",
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId(COUNT)).toHaveTextContent(/^3$/));
    // Every screen asks the count; nobody asked the list yet.
    await expect(callsOf("NotificationUnreadCount").every((c) => c.teamId === SELLING.id)).toBe(true);
    await expect(callsOf("NotificationList")).toHaveLength(0);

    const page = await openPage(canvasElement);
    await expect(callsOf("NotificationList").at(-1)).toMatchObject({ teamId: SELLING.id, page: 1, limit: 20, unreadOnly: false });
    const rows = within(page).getAllByTestId(/^notification-row-\d+$/);
    await expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual(selling.map(rowId));
    await expect(rows.filter((r) => r.hasAttribute("data-unread"))).toHaveLength(3);
    // The sentence from the kind and the frozen names: who, what — and a transfer's other warehouse on the record line.
    await expect(rows[0]).toHaveTextContent(WAREHOUSE.name);
    await expect(rows[0]).toHaveTextContent(i18n.t("notification.kind.restockReceived"));
    await expect(rows[0]).toHaveAttribute("href", "/inventories/restock/102");
    await expect(rows[1]).toHaveTextContent(i18n.t("notification.record.transferFrom", { ref: "57", other: WAREHOUSE.name }));
    // A payment opens the pair's page — the team that confirmed it.
    await expect(rows[2]).toHaveAttribute("href", `/liability/${WAREHOUSE.id}`);
    await expect(within(page).queryByTestId("notification-push-prompt")).toBeNull();
  },
};

// A tap on an unread item: read for this person, the figure down by one, and its record opens.
export const DesktopTapMarksRead: Story = {
  name: "Desktop · a tap opens the record and marks it read",
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId(COUNT)).toHaveTextContent(/^3$/));
    const page = await openPage(canvasElement);

    await userEvent.click(within(page).getByTestId(rowId(selling[0]!)));
    await expect(await canvas.findByTestId("at-restock")).toHaveTextContent("/inventories/restock/102");
    await waitFor(() => expect(canvas.getByTestId(COUNT)).toHaveTextContent(/^2$/));
    await expect(callsOf("NotificationMarkRead")).toEqual([{ rpc: "NotificationMarkRead", teamId: SELLING.id, ids: [selling[0]!.id] }]);
    await expect(unreadIn(SELLING.id)).toBe(2);
  },
};

// A tap on an item already read only opens it — nothing is written.
export const DesktopTapReadItem: Story = {
  name: "Desktop · a read item's tap writes nothing",
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    const page = await openPage(canvasElement);

    await userEvent.click(within(page).getByTestId(rowId(selling[3]!)));
    await expect(await within(canvasElement).findByTestId("at-order")).toHaveTextContent("/orders/4476");
    await expect(callsOf("NotificationMarkRead")).toHaveLength(0);
  },
};

// *Tandai Semua Dibaca*: every item read for this person, the figure gone, the button off.
export const DesktopMarkAllRead: Story = {
  name: "Desktop · Tandai Semua Dibaca",
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId(COUNT)).toHaveTextContent(/^3$/));
    const page = await openPage(canvasElement);

    await userEvent.click(within(page).getByTestId("notifications-mark-all-read"));
    await waitFor(() => expect(canvas.queryByTestId(COUNT)).toBeNull());
    await waitFor(() => expect(within(page).getAllByTestId(/^notification-row-\d+$/).filter((r) => r.hasAttribute("data-unread"))).toHaveLength(0));
    await expect(within(page).getByTestId("notifications-mark-all-read")).toBeDisabled();
    await expect(callsOf("NotificationMarkAllRead")).toEqual([{ rpc: "NotificationMarkAllRead", teamId: SELLING.id }]);
    // Another team's items are untouched.
    await expect(unreadIn(SELLING.id)).toBe(0);
    await expect(unreadIn(WAREHOUSE.id)).toBe(2);
  },
};

// FRESHNESS: the count is asked again when the person comes back to the window — under the app's own focus rule, which
// re-reads nothing else (HARD RULE 10), so only this read's opt-in can do it.
export const DesktopReadAgainOnFocus: Story = {
  name: "Desktop · read again on focus",
  decorators: [withTheAppsFocusRule],
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId(COUNT)).toHaveTextContent(/^3$/));

    // Another team acts while the person is away.
    addNotifications(SELLING.id, [
      { kind: NotificationKind.RESTOCK_ACCEPTED, recordId: 105n, actorTeamId: WAREHOUSE.id, actorTeamName: WAREHOUSE.name, minutesAgo: 0 },
    ]);
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    await waitFor(() => expect(canvas.getByTestId(COUNT)).toHaveTextContent(/^4$/));
  },
};

// FRESHNESS: …and every 60 s while the app is open (no live connection in the first version).
export const DesktopReadAgainEveryMinute: Story = {
  name: "Desktop · read again every 60 s",
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    await waitFor(() => expect(within(canvasElement).getByTestId(COUNT)).toHaveTextContent(/^3$/));
    const query = storyClient!.getQueryCache().find({ queryKey: key.notifications(SELLING.id, { unread: true }) });
    await expect(query).toBeDefined();
    await expect(query!.observers[0]!.options.refetchInterval).toBe(NOTIFICATION_REFRESH_MS);
    await expect(NOTIFICATION_REFRESH_MS).toBe(60_000);
    await expect(query!.observers[0]!.options.refetchOnWindowFocus).toBe(true);
  },
};

// A PARCEL may be either way, and the item does not say: a supplier's reshipping coming IN opens its inbound page; a
// parcel the warehouse sends opens its own.
export const DesktopParcelEitherWay: Story = {
  name: "Desktop · a parcel opens the page for its way",
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    asRole(Role.WAREHOUSE_ADMIN)();
    // Parcel 901 is a supplier's reshipping into Gudang Pusat (restockResolutionScenario.ts).
    seedRestockResolutionsForStory();
  },
  play: async ({ canvasElement }) => {
    const [inbound, outbound] = addNotifications(WAREHOUSE.id, [
      { kind: NotificationKind.CUSTOM_SHIPMENT_CREATED, recordId: 901n, actorTeamId: SELLING.id, actorTeamName: SELLING.name, minutesAgo: 3 },
      { kind: NotificationKind.CUSTOM_SHIPMENT_CREATED, recordId: 801n, actorTeamId: SELLING.id, actorTeamName: SELLING.name, minutesAgo: 6 },
    ]);
    await shellIsUp(canvasElement);
    const canvas = within(canvasElement);

    let page = await openPage(canvasElement);
    await userEvent.click(within(page).getByTestId(rowId(inbound!)));
    await expect(await canvas.findByTestId("at-inbound-parcel")).toHaveTextContent("/inventories/custom-shipments/in/901");

    page = await openPage(canvasElement);
    await userEvent.click(within(page).getByTestId(rowId(outbound!)));
    await expect(await canvas.findByTestId("at-parcel")).toHaveTextContent("/inventories/custom-shipments/801");
  },
};

// The list cannot be read: the server's words on the page — never "no notifications yet".
export const DesktopListRefused: Story = {
  name: "Desktop · the list cannot be read",
  beforeEach: () => {
    notificationScenario.refuse = { rpc: "NotificationList", error: new ConnectError("the notifications are resting", Code.FailedPrecondition) };
  },
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    await userEvent.click(menuItem(canvasElement));
    const page = await within(canvasElement).findByTestId("notifications-page", {}, { timeout: 6000 });
    const error = await within(page).findByTestId("notifications-error", {}, { timeout: 8000 });
    await expect(error).toHaveTextContent(i18n.t("notification.loadFailed"));
    await expect(error).toHaveTextContent("the notifications are resting");
    await expect(within(page).queryByTestId("notifications-empty")).toBeNull();
  },
};

// Nothing at all: the menu item with no figure, the page's empty state.
export const DesktopNothingYet: Story = {
  name: "Desktop · nothing yet",
  beforeEach: () => {
    notificationScenario.items = [];
  },
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    const canvas = within(canvasElement);
    await waitFor(() => expect(callsOf("NotificationUnreadCount").length).toBeGreaterThan(0));
    await expect(canvas.queryByTestId(COUNT)).toBeNull();
    await userEvent.click(menuItem(canvasElement));
    const page = await canvas.findByTestId("notifications-page", {}, { timeout: 6000 });
    await waitFor(() => expect(within(page).getByTestId("notifications-empty")).toBeVisible());
  },
};

// ── Phone ───────────────────────────────────────────────────────────────────────────────────────

const PHONE = { globals: { viewport: { value: "mobile2" } } } as const;

// The ☰ dot while something is unread; *Notifikasi (3)* the More sheet's first line; a tap opens the Notifikasi page,
// read only then; a tap on an item marks it read and opens it — the dot stays while two are still unread.
export const PhoneLive: Story = {
  ...PHONE,
  name: "Phone · the dot, the line and the page",
  render: () => <PhoneShell />,
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    const canvas = within(canvasElement);
    const more = canvas.getByTestId("bottom-nav-more");
    await waitFor(() => expect(within(more).getByTestId("bottom-nav-more-dot")).toBeInTheDocument());

    await userEvent.click(more);
    const menu = await screen.findByTestId("menu-sheet");
    await waitFor(() => expect(within(menu).getByTestId("menu-sheet-notifications-count")).toHaveTextContent(/^3$/));
    await expect(callsOf("NotificationList")).toHaveLength(0);

    await userEvent.click(within(menu).getByTestId("menu-sheet-notifications"));
    const page = await pageListed(canvasElement);
    await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
    await expect(within(page).getAllByTestId(/^notification-row-\d+$/)).toHaveLength(selling.length);

    await userEvent.click(within(page).getByTestId(rowId(selling[0]!)));
    await expect(await canvas.findByTestId("at-restock")).toHaveTextContent("/inventories/restock/102");
    await waitFor(() => expect(unreadIn(SELLING.id)).toBe(2));
    await expect(within(canvas.getByTestId("bottom-nav-more")).getByTestId("bottom-nav-more-dot")).toBeInTheDocument();
  },
};

// ── Push (backlog #335): the row at the Notifikasi page's top ───────────────────────────────────

const pushRow = (page: HTMLElement) => within(page).queryByTestId("notification-push-prompt");

// NEVER ASKED in this browser: the row offers *Aktifkan*; nothing is asked before the tap (never at sign-in). Allow in
// the browser's prompt → this device registered for the person, their switch turned on (they asked for push), the
// push's words left for the service worker in the app's language — and the row is gone.
export const DesktopPushAsk: Story = {
  name: "Desktop · Aktifkan asks the browser and registers this device",
  beforeEach: () => {
    storyBrowser = fakePushBrowser("unasked", { answer: "allowed", token: "story-token-ask" });
    notificationScenario.pushOn = false;
  },
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    const page = await openPage(canvasElement);
    await expect(pushRow(page)).toHaveAttribute("data-state", "ask");
    await expect(storyBrowser.asked).toBe(0);
    await expect(callsOf("NotificationDeviceRegister")).toHaveLength(0);

    await userEvent.click(within(page).getByTestId("notification-push-ask"));
    await waitFor(() => expect(pushRow(page)).toBeNull());
    await expect(storyBrowser.asked).toBe(1);
    await waitFor(() => expect(callsOf("NotificationPushSettingSet")).toEqual([{ rpc: "NotificationPushSettingSet", pushOn: true }]));
    await expect(callsOf("NotificationDeviceRegister")).toEqual([
      { rpc: "NotificationDeviceRegister", token: "story-token-ask", platform: NotificationDevicePlatform.WEB },
    ]);
    await expect(notificationScenario.devices.get("story-token-ask")).toBe(NotificationDevicePlatform.WEB);
    await expect(notificationScenario.pushOn).toBe(true);
    await expect(storyBrowser.words?.lang).toBe(i18n.language);
    await expect(Object.keys(storyBrowser.words?.kinds ?? {})).toHaveLength(13);
  },
};

// …Block in the browser's prompt: the row turns into the one-line how-to (amber, no button); nothing registered, the
// person's switch untouched.
export const DesktopPushAskBlocked: Story = {
  name: "Desktop · Block in the browser's prompt: the how-to, nothing registered",
  beforeEach: () => {
    storyBrowser = fakePushBrowser("unasked", { answer: "blocked" });
  },
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    const page = await openPage(canvasElement);
    await userEvent.click(within(page).getByTestId("notification-push-ask"));
    await waitFor(() => expect(pushRow(page)).toHaveAttribute("data-state", "blocked"));
    await expect(within(page).getByTestId("notification-push-hint")).toHaveTextContent(i18n.t("notification.push.blockedHint"));
    await expect(within(page).queryByTestId("notification-push-ask")).toBeNull();
    await expect(callsOf("NotificationDeviceRegister")).toHaveLength(0);
    await expect(callsOf("NotificationPushSettingSet")).toHaveLength(0);
  },
};

// …and the token cannot be had (Firebase refused): the browser allowed, but nothing registered — the person is told why.
export const DesktopPushTokenFails: Story = {
  name: "Desktop · Allow, but no token: says why",
  beforeEach: () => {
    storyBrowser = fakePushBrowser("unasked", { answer: "allowed", tokenError: new Error("messaging/token-subscribe-failed") });
  },
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    const page = await openPage(canvasElement);
    await userEvent.click(within(page).getByTestId("notification-push-ask"));
    await waitFor(() => expect(screen.getByText(i18n.t("notification.push.askFailed"))).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(screen.getByText("messaging/token-subscribe-failed")).toBeVisible(), { timeout: 5000 });
    await expect(callsOf("NotificationDeviceRegister")).toHaveLength(0);
    await expect(callsOf("NotificationPushSettingSet")).toHaveLength(0);
  },
};

// PUSH ALREADY ALLOWED: every open registers this device — once — which keeps its last-used fresh
// (notifications-and-device-tokens-are-cleaned-up-after-three-months); the words are left for the service worker, again
// on a language change; no row, and the Notifikasi page never reads the person's switch.
export const DesktopPushRegistersOnOpen: Story = {
  name: "Desktop · allowed: this device registered on every open",
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    await waitFor(() =>
      expect(callsOf("NotificationDeviceRegister")).toEqual([
        { rpc: "NotificationDeviceRegister", token: "story-token-1", platform: NotificationDevicePlatform.WEB },
      ]),
    );
    await waitFor(() => expect(storyBrowser.words?.lang).toBe(i18n.language));
    const page = await openPage(canvasElement);
    await expect(pushRow(page)).toBeNull();
    await expect(callsOf("NotificationPushSettingGet")).toHaveLength(0);
    await expect(callsOf("NotificationDeviceRegister")).toHaveLength(1);

    // The words follow the app's language — the list's own, unfilled.
    const before = i18n.language;
    const other = before === "id" ? "en" : "id";
    try {
      await i18n.changeLanguage(other);
      await waitFor(() => expect(storyBrowser.words?.lang).toBe(other));
      await expect(storyBrowser.words?.kinds.NOTIFICATION_KIND_RESTOCK_CREATED?.text).toBe(
        i18n.getFixedT(other)("notification.kind.restockSent"),
      );
      await expect(storyBrowser.words?.kinds.NOTIFICATION_KIND_RESTOCK_CREATED?.record).toBe(
        i18n.getResource(other, "translation", "notification.record.restock"),
      );
    } finally {
      await i18n.changeLanguage(before);
    }
  },
};

// The person blocks it later in the browser's own settings: the app hears of it, and the row comes back as the how-to.
export const DesktopPushBlockedLater: Story = {
  name: "Desktop · blocked later in the browser's settings: the how-to comes back",
  play: async ({ canvasElement }) => {
    await shellIsUp(canvasElement);
    const page = await openPage(canvasElement);
    await expect(pushRow(page)).toBeNull();
    storyBrowser.change("blocked");
    await waitFor(() => expect(pushRow(page)).toHaveAttribute("data-state", "blocked"));
  },
};

/** The push the server would send Toko Melati for `item` — its protojson, as the service worker hands it to the app. */
function pushJson(item: StubNotification): string {
  return toJsonString(
    NotificationPushSchema,
    create(NotificationPushSchema, {
      teamId: SELLING.id,
      teamName: SELLING.name,
      notification: {
        id: item.id,
        kind: item.kind,
        occurredAtUnix: item.occurredAtUnix,
        recordId: item.recordId,
        actorTeamId: item.actorTeamId,
        actorTeamName: item.actorTeamName,
        otherTeamId: item.otherTeamId,
        otherTeamName: item.otherTeamName,
        read: false,
      },
    }),
  );
}

/** The shell landing on a push's tap — /notifications/open?push=…, built at render (the items are seeded by then). */
function PushTap({ url }: { url?: () => string }) {
  const Shell = useMemo(
    () => shellAt(DesktopLayout, url ? url() : `/notifications/open?push=${encodeURIComponent(pushJson(selling[0]!))}`),
    [url],
  );

  return <Shell />;
}

// A PUSH'S TAP (the service worker opens /notifications/open?push=…): in its own team, the item is read for this person
// and its record opens in place of the page — unchanged by the menu item (notifications-open-from-a-menu-item-and-their-page).
export const DesktopPushTapOpens: Story = {
  name: "Desktop · a push's tap: the record opens and the item is read",
  render: () => <PushTap />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId("at-restock", {}, { timeout: 6000 })).toHaveTextContent("/inventories/restock/102");
    await waitFor(() =>
      expect(callsOf("NotificationMarkRead")).toEqual([{ rpc: "NotificationMarkRead", teamId: SELLING.id, ids: [selling[0]!.id] }]),
    );
    await waitFor(() => expect(unreadIn(SELLING.id)).toBe(2));
    await waitFor(() => expect(canvas.getByTestId(COUNT)).toHaveTextContent(/^2$/));
  },
};

const unreadable = () => "/notifications/open?push=not-a-push";

// …a page address that carries no push it can read: the home page, nothing written.
export const DesktopPushTapUnreadable: Story = {
  name: "Desktop · a push's tap it cannot read: the home page",
  render: () => <PushTap url={unreadable} />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("at-root", {}, { timeout: 6000 });
    await expect(callsOf("NotificationMarkRead")).toHaveLength(0);
  },
};

// ── Profile (backlog #335): the *Notifikasi push* switch, live ──────────────────────────────────────

const ProfileShell = shellAt(DesktopLayout, "/profile");

/** The switch's own input — what a screen reader and a click act on. */
const switchInput = (toggle: HTMLElement) => toggle.querySelector<HTMLInputElement>("input")!;

async function profileSwitch(canvasElement: HTMLElement) {
  const card = await within(canvasElement).findByTestId("profile-notifications", {}, { timeout: 6000 });

  return { card, toggle: within(card).getByTestId("profile-push-switch") };
}

// Allowed: the person's own answer is read — only here, once the section is on screen — the switch on with ✓ this
// browser receives; turned off, the server keeps it off for every device and the line goes.
export const ProfileSwitchLive: Story = {
  name: "Profile · the switch reads and turns the person's own",
  render: () => <ProfileShell />,
  play: async ({ canvasElement }) => {
    const { card, toggle } = await profileSwitch(canvasElement);
    await waitFor(() => expect(switchInput(toggle)).toBeChecked());
    await expect(switchInput(toggle)).toBeEnabled();
    await expect(callsOf("NotificationPushSettingGet")).toHaveLength(1);
    await expect(within(card).getByTestId("profile-push-device")).toHaveAttribute("data-state", "allowed");

    await userEvent.click(toggle.querySelector("[data-part=control]")!);
    await waitFor(() => expect(switchInput(toggle)).not.toBeChecked());
    await waitFor(() => expect(callsOf("NotificationPushSettingSet")).toEqual([{ rpc: "NotificationPushSettingSet", pushOn: false }]));
    await expect(notificationScenario.pushOn).toBe(false);
    await expect(within(card).queryByTestId("profile-push-device")).toBeNull();
  },
};

// The person turned it off before (on another device): off here too.
export const ProfileSwitchOffAlready: Story = {
  name: "Profile · turned off before: off on this browser too",
  beforeEach: () => {
    notificationScenario.pushOn = false;
  },
  render: () => <ProfileShell />,
  play: async ({ canvasElement }) => {
    const { toggle } = await profileSwitch(canvasElement);
    await waitFor(() => expect(callsOf("NotificationPushSettingGet")).toHaveLength(1));
    await waitFor(() => expect(toggle).not.toHaveAttribute("data-loading"));
    await expect(switchInput(toggle)).not.toBeChecked();
    await expect(switchInput(toggle)).toBeEnabled();
  },
};

// Never asked in this browser: off, the person's answer not even read; turned on, it asks the browser as *Aktifkan*
// does — Allow → this device registered and the switch on.
export const ProfileSwitchAsks: Story = {
  name: "Profile · never asked: turning it on asks the browser",
  beforeEach: () => {
    storyBrowser = fakePushBrowser("unasked", { answer: "allowed", token: "story-token-profile" });
  },
  render: () => <ProfileShell />,
  play: async ({ canvasElement }) => {
    const { card, toggle } = await profileSwitch(canvasElement);
    await expect(switchInput(toggle)).not.toBeChecked();
    await expect(within(card).getByTestId("profile-push-device")).toHaveTextContent(i18n.t("notification.push.switchAsks"));
    await expect(callsOf("NotificationPushSettingGet")).toHaveLength(0);

    await userEvent.click(toggle.querySelector("[data-part=control]")!);
    await waitFor(() => expect(switchInput(toggle)).toBeChecked());
    await expect(storyBrowser.asked).toBe(1);
    await waitFor(() =>
      expect(callsOf("NotificationDeviceRegister")).toEqual([
        { rpc: "NotificationDeviceRegister", token: "story-token-profile", platform: NotificationDevicePlatform.WEB },
      ]),
    );
    await waitFor(() => expect(callsOf("NotificationPushSettingSet")).toEqual([{ rpc: "NotificationPushSettingSet", pushOn: true }]));
    await expect(within(card).getByTestId("profile-push-device")).toHaveAttribute("data-state", "allowed");
    // Drawn on, and its checkbox says so too — what a screen reader announces (#355).
    await waitFor(() => expect(toggle).toHaveAttribute("data-state", "checked"));
    await expect(switchInput(toggle)).toBeChecked();
  },
};

// …the browser's prompt answered NO: locked off with the how-to — and the switch's own checkbox off as drawn, never
// left "checked" by the click that asked (backlog #355: a screen reader reads the checkbox, not the drawing).
export const ProfileSwitchAskRefused: Story = {
  name: "Profile · never asked, the prompt refused: off as drawn, also to a screen reader",
  beforeEach: () => {
    storyBrowser = fakePushBrowser("unasked", { answer: "blocked" });
  },
  render: () => <ProfileShell />,
  play: async ({ canvasElement }) => {
    const { card, toggle } = await profileSwitch(canvasElement);
    await expect(switchInput(toggle)).not.toBeChecked();

    await userEvent.click(toggle.querySelector("[data-part=control]")!);
    await waitFor(() => expect(within(card).getByTestId("profile-push-device")).toHaveTextContent(i18n.t("notification.push.blockedHint")));
    await expect(storyBrowser.asked).toBe(1);
    await expect(switchInput(toggle)).toBeDisabled();
    await expect(toggle).toHaveAttribute("data-state", "unchecked");
    await expect(switchInput(toggle)).not.toBeChecked();
    await expect(callsOf("NotificationDeviceRegister")).toHaveLength(0);
    await expect(callsOf("NotificationPushSettingSet")).toHaveLength(0);
  },
};

// Blocked in this browser: locked off with the how-to; the person's answer is not read.
export const ProfileSwitchBlocked: Story = {
  name: "Profile · blocked: locked off with the how-to",
  beforeEach: () => {
    storyBrowser = fakePushBrowser("blocked");
  },
  render: () => <ProfileShell />,
  play: async ({ canvasElement }) => {
    const { card, toggle } = await profileSwitch(canvasElement);
    await expect(switchInput(toggle)).not.toBeChecked();
    await expect(switchInput(toggle)).toBeDisabled();
    await expect(within(card).getByTestId("profile-push-device")).toHaveTextContent(i18n.t("notification.push.blockedHint"));
    await expect(callsOf("NotificationPushSettingGet")).toHaveLength(0);
  },
};
