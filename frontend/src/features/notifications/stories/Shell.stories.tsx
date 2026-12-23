import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { notificationScenario } from "../../../../.storybook/notificationStub";
import { asTeam } from "../../../../.storybook/pageStory";
import { fakePushBrowser } from "../../../../.storybook/pushBrowser";
import { asRole } from "../../../../.storybook/sessionScenario";
import { manySuppliers } from "../../../../.storybook/supplierFixtures";
import { addSupplierRows } from "../../../../.storybook/supplierStub";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { DesktopLayout } from "../../../layouts/desktop/DesktopLayout";
import { MobileLayout } from "../../../layouts/mobile/MobileLayout";
import { userEvent } from "../../../lib/userEventStory";
import { SELLING, pickBrowser, seedMany, seedSelling, shellAt } from "./kit";

// NOTIFIKASI IN THE SHELL (backlog #353, notifications-open-from-a-menu-item-and-their-page): a menu item and a page — no
// longer a bell. Toko Melati's suppliers and its Notifikasi page in both shells, on the app's own feed through the stub
// transport (kit.tsx).
//
//   | shell   | where                                                                         | stories        |
//   | ------- | ----------------------------------------------------------------------------- | -------------- |
//   | desktop | *Notifikasi* right under Beranda, its unread count at its right (`9+` past 9); | Desktop · …    |
//   |         | collapsed, a dot on its icon; it opens the Notifikasi page; no bell left in    |                |
//   |         | the logo row                                                                  |                |
//   | phone   | the dot on ☰; *Notifikasi (N)* the More sheet's first line, opening the page   | Phone · …      |

const DesktopAtSuppliers = shellAt(DesktopLayout, "/inventories/suppliers");
const DesktopAtNotifications = shellAt(DesktopLayout, "/notifications");
const PhoneAtSuppliers = shellAt(MobileLayout, "/inventories/suppliers");
const PhoneAtNotifications = shellAt(MobileLayout, "/notifications");

const meta = {
  title: "Features/Notifications/Shell",
  component: DesktopLayout,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
    // A full list, as the shells' own example pages show it.
    addSupplierRows(manySuppliers(SELLING.id, 24));
    seedSelling();
    pickBrowser(fakePushBrowser("allowed"));
  },
  render: () => <DesktopAtSuppliers />,
} satisfies Meta<typeof DesktopLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

const suppliersUp = async (canvasElement: HTMLElement) => {
  await within(within(canvasElement).getByRole("main")).findByTestId("suppliers-page", {}, { timeout: 6000 });
};

const notificationsUp = async (canvasElement: HTMLElement) => {
  const main = within(within(canvasElement).getByRole("main"));
  await main.findByTestId("notifications-list", {}, { timeout: 6000 });
};

/** The sidebar's menu links in order, by their route. */
const menuLinks = (canvasElement: HTMLElement) =>
  [...within(canvasElement).getByTestId("sidebar").querySelectorAll("nav a")].map((a) => a.getAttribute("href"));

// ── Desktop ─────────────────────────────────────────────────────────────────────────────────────

// *Notifikasi* right under Beranda, before Analitik — the lead section, no heading — with the team's three unread at its
// right, rose as Kewajiban's. The logo row has the logo and the « alone: the bell is gone.
export const DesktopMenuItem: Story = {
  name: "Desktop · Notifikasi in the menu",
  play: async ({ canvasElement }) => {
    await suppliersUp(canvasElement);
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("nav-count-/notifications")).toHaveTextContent(/^3$/));
    await expect(menuLinks(canvasElement).slice(0, 3)).toEqual(["/", "/notifications", "/analytic"]);
    const item = canvas.getByRole("link", { name: new RegExp(`^${i18n.t("nav.notifications")}`) });
    await expect(item).not.toHaveAttribute("aria-current");
    await expect(canvas.queryByTestId("notification-bell")).toBeNull();
  },
};

// The item opens the Notifikasi page and is lit there; the count stays on it, white on the rose.
export const DesktopOpensThePage: Story = {
  name: "Desktop · it opens the Notifikasi page",
  play: async ({ canvasElement }) => {
    await suppliersUp(canvasElement);
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("link", { name: new RegExp(`^${i18n.t("nav.notifications")}`) }));
    await notificationsUp(canvasElement);
    const item = within(canvas.getByTestId("sidebar")).getByRole("link", { name: new RegExp(`^${i18n.t("nav.notifications")}`) });
    await expect(item).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByTestId("nav-count-/notifications")).toHaveTextContent(/^3$/);
  },
};

// Standing on the page — the picture of it in the shell.
export const DesktopOnThePage: Story = {
  name: "Desktop · on the Notifikasi page",
  render: () => <DesktopAtNotifications />,
  play: async ({ canvasElement }) => {
    await notificationsUp(canvasElement);
    await expect(within(canvasElement).getByTestId("nav-count-/notifications")).toHaveTextContent(/^3$/);
  },
};

// More than nine unread: `9+`.
export const DesktopNinePlus: Story = {
  name: "Desktop · more than nine",
  beforeEach: () => {
    notificationScenario.items = [];
    seedMany();
  },
  play: async ({ canvasElement }) => {
    await suppliersUp(canvasElement);
    await waitFor(() => expect(within(canvasElement).getByTestId("nav-count-/notifications")).toHaveTextContent(/^9\+$/));
  },
};

// Nothing unread: the item with no figure — never a 0.
export const DesktopNothingUnread: Story = {
  name: "Desktop · nothing unread",
  beforeEach: () => {
    for (const n of notificationScenario.items) {
      n.read = true;
    }
  },
  play: async ({ canvasElement }) => {
    await suppliersUp(canvasElement);
    const canvas = within(canvasElement);
    await waitFor(() => expect(notificationScenario.calls.some((c) => c.rpc === "NotificationUnreadCount")).toBe(true));
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("nav-count-/notifications")).toBeNull();
    await expect(canvas.getByRole("link", { name: i18n.t("nav.notifications") })).toBeVisible();
  },
};

// Collapsed to its icons: a DOT on the bell glyph — no figure in a 64px rail — and the tooltip says how many.
export const DesktopCollapsed: Story = {
  name: "Desktop · collapsed",
  beforeEach: () => {
    localStorage.setItem("wh-sidebar-collapsed", "1");
  },
  play: async ({ canvasElement }) => {
    await suppliersUp(canvasElement);
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("nav-dot-/notifications")).toBeVisible());
    await expect(canvas.queryByTestId("nav-count-/notifications")).toBeNull();
    const item = canvas.getByRole("link", { name: i18n.t("nav.notifications") });
    await userEvent.hover(item);
    const tip = `${i18n.t("nav.notifications")} · ${i18n.t("notification.unreadCount", { count: 3 })}`;
    await waitFor(() => expect(screen.getByText(tip)).toBeVisible());
  },
};

// ── Phone ───────────────────────────────────────────────────────────────────────────────────────

const PHONE = { globals: { viewport: { value: "mobile2" } } } as const;

// The dot on ☰ while something is unread, as before.
export const PhoneDot: Story = {
  ...PHONE,
  name: "Phone · the dot on ☰",
  render: () => <PhoneAtSuppliers />,
  play: async ({ canvasElement }) => {
    await suppliersUp(canvasElement);
    const more = within(canvasElement).getByTestId("bottom-nav-more");
    await waitFor(() => expect(within(more).getByTestId("bottom-nav-more-dot")).toBeInTheDocument());
  },
};

// The More sheet: *Notifikasi (3)* its first line, above Beranda — and not again in the menu under it.
export const PhoneMoreSheet: Story = {
  ...PHONE,
  name: "Phone · the More sheet",
  render: () => <PhoneAtSuppliers />,
  play: async ({ canvasElement }) => {
    await suppliersUp(canvasElement);
    await userEvent.click(within(canvasElement).getByTestId("bottom-nav-more"));
    const sheet = await screen.findByTestId("menu-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    const line = within(sheet).getByTestId("menu-sheet-notifications");
    await waitFor(() => expect(within(sheet).getByTestId("menu-sheet-notifications-count")).toHaveTextContent(/^3$/));
    const home = within(sheet).getByRole("link", { name: i18n.t("nav.home") });
    await expect(line.getBoundingClientRect().bottom).toBeLessThanOrEqual(home.getBoundingClientRect().top);
    await expect(sheet.querySelectorAll('a[href="/notifications"]')).toHaveLength(1);
  },
};

// …a tap on it closes the sheet and opens the Notifikasi page — no list sheet of its own any more.
export const PhoneLineOpensThePage: Story = {
  ...PHONE,
  name: "Phone · the line opens the page",
  render: () => <PhoneAtSuppliers />,
  play: async ({ canvasElement }) => {
    await suppliersUp(canvasElement);
    await userEvent.click(within(canvasElement).getByTestId("bottom-nav-more"));
    await userEvent.click(await screen.findByTestId("menu-sheet-notifications"));
    await notificationsUp(canvasElement);
    await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
    await expect(screen.queryByTestId("notification-sheet")).toBeNull();
  },
};

// Standing on the page — the picture of it on a phone, the bottom bar under it.
export const PhoneOnThePage: Story = {
  ...PHONE,
  name: "Phone · on the Notifikasi page",
  render: () => <PhoneAtNotifications />,
  play: async ({ canvasElement }) => {
    await notificationsUp(canvasElement);
    await waitFor(() => expect(within(canvasElement).getByTestId("bottom-nav-more")).toBeVisible());
  },
};

// On the page, the line is lit when the sheet opens again — as the sheet's other lines are on their screens.
export const PhoneLineLitOnThePage: Story = {
  ...PHONE,
  name: "Phone · the line is lit on the page",
  render: () => <PhoneAtNotifications />,
  play: async ({ canvasElement }) => {
    await notificationsUp(canvasElement);
    await userEvent.click(within(canvasElement).getByTestId("bottom-nav-more"));
    const sheet = await screen.findByTestId("menu-sheet");
    await waitFor(() => expect(within(sheet).getByTestId("menu-sheet-notifications")).toHaveAttribute("aria-current", "page"));
  },
};
