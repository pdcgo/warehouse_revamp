import type { ComponentType } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { RouteObject } from "react-router-dom";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { teams } from "../../../../.storybook/fixtures";
import { manySuppliers } from "../../../../.storybook/supplierFixtures";
import { addSupplierRows } from "../../../../.storybook/supplierStub";
import { SUPPLIER_ROUTES } from "../../../../.storybook/supplierRoutes";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { DesktopLayout } from "../../../layouts/desktop/DesktopLayout";
import { MobileLayout } from "../../../layouts/mobile/MobileLayout";
import { NotificationFeedProvider } from "../NotificationFeed";
import type { NotificationItem } from "../notificationKinds";
import type { PushState } from "../pushState";
import { SELLING_FEED, allRead } from "./samples";

// NOTIFICATIONS IN THE SHELL — the accepted prototype (backlog #332, `the-notification-prototype-is-accepted`):
// Toko Melati's supplier list in both shells, with made-up notifications through the prototype's provider. The live
// feed's own stories are Features/Notifications/Live.
//
//   | shell   | where                                                     | stories                        |
//   | ------- | --------------------------------------------------------- | ------------------------------ |
//   | desktop | the bell in the sidebar's logo row, its panel under it      | Desktop · …                    |
//   | phone   | a dot on ☰, *Notifikasi (N)* the More sheet's first line,   | Phone · …                      |
//   |         | the list a sheet from the bottom                            |                                |
//   | both    | NO provider — a shell story that mounts none                | … · no feed                    |
//   | push    | push not on in this browser: the Aktifkan row above the list  | … · push not on yet, … iPhone |

const SELLING = teams[1]!; // Toko Melati (12)

const page = (shell: RouteObject["element"]) =>
  routedPage([{ path: "/", element: shell, children: [...SUPPLIER_ROUTES, marker("*", "at-elsewhere")] }], "/inventories/suppliers");

const DesktopAtSuppliers = page(<DesktopLayout />);
const PhoneAtSuppliers = page(<MobileLayout />);

const withFeed = (initial: NotificationItem[], Shell: ComponentType, push?: PushState) => () => (
  <NotificationFeedProvider initial={initial} push={push}>
    <Shell />
  </NotificationFeedProvider>
);

const meta = {
  title: "Features/Notifications/Shell",
  component: DesktopLayout,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
    // A full list, as the shells' own example pages show it.
    addSupplierRows(manySuppliers(SELLING.id, 24));
  },
  render: withFeed(SELLING_FEED, DesktopAtSuppliers),
} satisfies Meta<typeof DesktopLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

const pageIsUp = async (canvasElement: HTMLElement) => {
  const main = within(within(canvasElement).getByRole("main"));
  await main.findByTestId("suppliers-page", {}, { timeout: 6000 });
};

// ── Desktop ─────────────────────────────────────────────────────────────────────────────────────

// The bell in the logo row, at its right, before the « — three unread.
export const DesktopBell: Story = {
  name: "Desktop · the bell",
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    const canvas = within(canvasElement);
    const bell = canvas.getByTestId("notification-bell");
    await expect(canvas.getByTestId("notification-bell-count")).toHaveTextContent(/^3$/);
    // In the logo row, just before the collapse toggle.
    const toggle = canvas.getByTestId("sidebar-toggle");
    await expect(bell.getBoundingClientRect().right).toBeLessThanOrEqual(toggle.getBoundingClientRect().left);
    await expect(Math.abs(bell.getBoundingClientRect().top - toggle.getBoundingClientRect().top)).toBeLessThan(4);
  },
};

// A click opens the latest notifications under it, over the page.
export const DesktopPanel: Story = {
  name: "Desktop · the panel",
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    await userEvent.click(within(canvasElement).getByTestId("notification-bell"));
    const panel = await screen.findByTestId("notification-panel");
    await waitFor(() => expect(panel).toBeVisible());
    await expect(within(panel).getAllByTestId(/^notification-row-n\d+$/)).toHaveLength(SELLING_FEED.length);
    // The record a tap opens — a restock's own page.
    await expect(within(panel).getAllByTestId(/^notification-row-n\d+$/)[0]).toHaveAttribute("href", "/inventories/restock/102");
  },
};

// Collapsed to the icons: the bell under the mark, before the », its panel beside the rail.
export const DesktopCollapsed: Story = {
  name: "Desktop · collapsed",
  beforeEach: () => {
    localStorage.setItem("wh-sidebar-collapsed", "1");
  },
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    const canvas = within(canvasElement);
    const bell = canvas.getByTestId("notification-bell");
    const toggle = canvas.getByTestId("sidebar-toggle");
    await expect(bell.getBoundingClientRect().bottom).toBeLessThanOrEqual(toggle.getBoundingClientRect().top);

    await userEvent.click(bell);
    const panel = await screen.findByTestId("notification-panel");
    await waitFor(() => expect(panel).toBeVisible());
    // Beside the rail — read once the popover has been placed (it is drawn at 0,0 first).
    await waitFor(() =>
      expect(panel.getBoundingClientRect().left).toBeGreaterThanOrEqual(canvas.getByTestId("sidebar").getBoundingClientRect().right),
    );
  },
};

// Nothing at all: the bell with no figure, and the panel's empty state.
export const DesktopNothing: Story = {
  name: "Desktop · nothing yet",
  render: withFeed([], DesktopAtSuppliers),
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("notification-bell-count")).toBeNull();
    await userEvent.click(canvas.getByTestId("notification-bell"));
    const panel = await screen.findByTestId("notification-panel");
    await waitFor(() => expect(within(panel).getByTestId("notification-empty")).toBeVisible());
  },
};

// PUSH NOT ON YET in this browser: Aktifkan notifikasi at the top of the panel, above the list; Aktifkan → the browser's
// own prompt, and once allowed the row is gone.
export const DesktopPanelPushOff: Story = {
  name: "Desktop · the panel, push not on yet",
  render: withFeed(SELLING_FEED, DesktopAtSuppliers, { permission: "unasked", enabled: true }),
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    await userEvent.click(within(canvasElement).getByTestId("notification-bell"));
    const panel = await screen.findByTestId("notification-panel");
    await waitFor(() => expect(panel).toBeVisible());
    const row = within(panel).getByTestId("notification-push-prompt");
    await expect(row).toHaveAttribute("data-state", "ask");
    // Above the list's first item.
    const first = within(panel).getAllByTestId(/^notification-row-n\d+$/)[0]!;
    await expect(row.getBoundingClientRect().bottom).toBeLessThanOrEqual(first.getBoundingClientRect().top + 0.5);
    await expect(within(panel).getByTestId("notification-push-ask")).toBeVisible();
  },
};

// BLOCKED in the browser: the one-line how-to in the row's place.
export const DesktopPanelPushBlocked: Story = {
  name: "Desktop · the panel, push blocked",
  render: withFeed(SELLING_FEED, DesktopAtSuppliers, { permission: "blocked", enabled: true }),
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    await userEvent.click(within(canvasElement).getByTestId("notification-bell"));
    const panel = await screen.findByTestId("notification-panel");
    await waitFor(() => expect(panel).toBeVisible());
    await expect(within(panel).getByTestId("notification-push-prompt")).toHaveAttribute("data-state", "blocked");
    await expect(within(panel).queryByTestId("notification-push-ask")).toBeNull();
  },
};

// NO FEED — a shell mounted with no provider (the BEFORE of the prototype's accept; the live app mounts its feed in
// layouts/Layout.tsx since #333): no bell, the logo row as it was.
export const DesktopToday: Story = {
  name: "Desktop · no feed",
  render: () => <DesktopAtSuppliers />,
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    await expect(within(canvasElement).queryByTestId("notification-bell")).toBeNull();
    await expect(within(canvasElement).getByTestId("sidebar-toggle")).toBeVisible();
  },
};

// ── Phone ───────────────────────────────────────────────────────────────────────────────────────

const PHONE = { globals: { viewport: { value: "mobile2" } } } as const;

// A dot on ☰ while something is unread.
export const PhoneDot: Story = {
  ...PHONE,
  name: "Phone · the dot on ☰",
  render: withFeed(SELLING_FEED, PhoneAtSuppliers),
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    const canvas = within(canvasElement);
    const more = canvas.getByTestId("bottom-nav-more");
    await expect(within(more).getByTestId("bottom-nav-more-dot")).toBeInTheDocument();
    await expect(more).toHaveAccessibleName(i18n.t("notification.moreUnread", { more: i18n.t("nav.more") }));
  },
};

// The More sheet: *Notifikasi (3)* is its first line, above the menu.
export const PhoneMoreSheet: Story = {
  ...PHONE,
  name: "Phone · the More sheet",
  render: withFeed(SELLING_FEED, PhoneAtSuppliers),
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    await userEvent.click(within(canvasElement).getByTestId("bottom-nav-more"));
    const sheet = await screen.findByTestId("menu-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    const line = within(sheet).getByTestId("menu-sheet-notifications");
    await expect(within(sheet).getByTestId("menu-sheet-notifications-count")).toHaveTextContent(/^3$/);
    // First: above Home, the menu's own first line.
    const home = within(sheet).getByRole("link", { name: i18n.t("nav.home") });
    await expect(line.getBoundingClientRect().bottom).toBeLessThanOrEqual(home.getBoundingClientRect().top);
  },
};

// …a tap on it closes the menu and opens the list as a sheet from the bottom.
export const PhoneNotificationSheet: Story = {
  ...PHONE,
  name: "Phone · the list",
  render: withFeed(SELLING_FEED, PhoneAtSuppliers),
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    await userEvent.click(within(canvasElement).getByTestId("bottom-nav-more"));
    await userEvent.click(await screen.findByTestId("menu-sheet-notifications"));
    const sheet = await screen.findByTestId("notification-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
    await expect(within(sheet).getAllByTestId(/^notification-row-n\d+$/)).toHaveLength(SELLING_FEED.length);
  },
};

// PUSH NOT ON YET on an Android phone: Aktifkan at the sheet's top, as on a desktop.
export const PhoneListPushOff: Story = {
  ...PHONE,
  name: "Phone · the list, push not on yet",
  render: withFeed(SELLING_FEED, PhoneAtSuppliers, { permission: "unasked", enabled: true }),
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    await userEvent.click(within(canvasElement).getByTestId("bottom-nav-more"));
    await userEvent.click(await screen.findByTestId("menu-sheet-notifications"));
    const sheet = await screen.findByTestId("notification-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await expect(within(sheet).getByTestId("notification-push-prompt")).toHaveAttribute("data-state", "ask");
    await expect(within(sheet).getByTestId("notification-push-ask")).toBeVisible();
  },
};

// AN IPHONE NOT ON THE HOME SCREEN: the sheet's top row says how — Bagikan → Tambah ke Layar Utama.
export const PhoneListOnAnIphone: Story = {
  ...PHONE,
  name: "Phone · the list, on an iPhone",
  render: withFeed(SELLING_FEED, PhoneAtSuppliers, { permission: "needsHomeScreen", enabled: true }),
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    await userEvent.click(within(canvasElement).getByTestId("bottom-nav-more"));
    await userEvent.click(await screen.findByTestId("menu-sheet-notifications"));
    const sheet = await screen.findByTestId("notification-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    const row = within(sheet).getByTestId("notification-push-prompt");
    await expect(row).toHaveAttribute("data-state", "homeScreen");
    const first = within(sheet).getAllByTestId(/^notification-row-n\d+$/)[0]!;
    await expect(row.getBoundingClientRect().bottom).toBeLessThanOrEqual(first.getBoundingClientRect().top + 0.5);
  },
};

// Everything read: no dot, and the line has no figure.
export const PhoneNothingUnread: Story = {
  ...PHONE,
  name: "Phone · nothing unread",
  render: withFeed(allRead(SELLING_FEED), PhoneAtSuppliers),
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("bottom-nav-more-dot")).toBeNull();
    await expect(canvas.getByTestId("bottom-nav-more")).toHaveAccessibleName(i18n.t("nav.more"));
    await userEvent.click(canvas.getByTestId("bottom-nav-more"));
    const sheet = await screen.findByTestId("menu-sheet");
    await waitFor(() => expect(within(sheet).getByTestId("menu-sheet-notifications")).toBeVisible());
    await expect(within(sheet).queryByTestId("menu-sheet-notifications-count")).toBeNull();
  },
};

// NO FEED — a shell mounted with no provider: no dot, and the More sheet starts with the menu.
export const PhoneToday: Story = {
  ...PHONE,
  name: "Phone · no feed",
  render: () => <PhoneAtSuppliers />,
  play: async ({ canvasElement }) => {
    await pageIsUp(canvasElement);
    await expect(within(canvasElement).queryByTestId("bottom-nav-more-dot")).toBeNull();
    await userEvent.click(within(canvasElement).getByTestId("bottom-nav-more"));
    const sheet = await screen.findByTestId("menu-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await expect(within(sheet).queryByTestId("menu-sheet-notifications")).toBeNull();
  },
};
