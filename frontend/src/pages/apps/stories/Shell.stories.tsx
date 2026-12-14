import type { Meta, StoryObj } from "@storybook/react-vite";
import type { RouteObject } from "react-router-dom";
import { expect, waitFor, within } from "storybook/test";

import { routedPage } from "../../../../.storybook/pageStory";
import { DesktopLayout } from "../../../layouts/desktop/DesktopLayout";
import { MobileLayout } from "../../../layouts/mobile/MobileLayout";
import { AppsPage } from "..";
import { PHONE, asRootTeamRoot, asWarehouseMember } from "./kit";

// APLIKASI IN THE APP'S FRAME — the live page at `/apps` inside the real shells: the sidebar (or the phone's bar) with
// Aplikasi as its last line, LIT while on it, and the page beside it as the CURRENT team sees it (the stub answers by
// the team's type). Titled under Layouts/ — the shell brings its own gutter.

const shellAt = (layout: "desktop" | "mobile") => {
  const route: RouteObject = {
    path: "/",
    element: layout === "desktop" ? <DesktopLayout /> : <MobileLayout />,
    children: [{ path: "apps", element: <AppsPage /> }],
  };

  return routedPage([route], "/apps");
};

const DesktopApps = shellAt("desktop");
const PhoneApps = shellAt("mobile");

const meta = {
  title: "Layouts/Apps",
  parameters: {
    signedIn: true,
    dataRouter: true,
    layout: "fullscreen",
    viewport: { options: { phone390: { name: "Phone 390", styles: { width: "390px", height: "844px" }, type: "mobile" } } },
  },
  beforeEach: () => {
    localStorage.setItem("wh-sidebar-collapsed", "0");
  },
  render: () => <DesktopApps />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The page has drawn, and the menu's last line is Aplikasi — lit. */
async function drawnWithTheLine(canvasElement: HTMLElement, rowTestId: string) {
  await within(canvasElement).findByTestId(rowTestId, {}, { timeout: 8000 });
  await waitFor(() => {
    const links = [...canvasElement.querySelectorAll<HTMLAnchorElement>("nav a[href]")];
    expect(links.at(-1)?.getAttribute("href")).toBe("/apps");
    expect(links.at(-1)).toHaveAttribute("aria-current", "page");
  });
}

export const DesktopRoot: Story = {
  name: "Desktop · Root — the sidebar's last line, Root's page",
  beforeEach: asRootTeamRoot,
  play: async ({ canvasElement }) => {
    await drawnWithTheLine(canvasElement, "apps-row-4");
    await expect(within(canvasElement).getByTestId("apps-page")).toHaveAttribute("data-manages");
  },
};

export const DesktopWarehouseMember: Story = {
  name: "Desktop · a warehouse member — its apps",
  beforeEach: asWarehouseMember,
  play: async ({ canvasElement }) => {
    await drawnWithTheLine(canvasElement, "apps-row-2");
    await expect(within(canvasElement).getByTestId("apps-page")).not.toHaveAttribute("data-manages");
    await expect(within(canvasElement).queryByTestId("apps-row-4")).toBeNull();
  },
};

export const PhoneRoot: Story = {
  name: "Phone · Root — Root's page in the phone shell",
  globals: PHONE,
  beforeEach: asRootTeamRoot,
  render: () => <PhoneApps />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("apps-row-1", {}, { timeout: 8000 });
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const PhoneWarehouseMember: Story = {
  name: "Phone · a warehouse member in the phone shell",
  globals: PHONE,
  beforeEach: asWarehouseMember,
  render: () => <PhoneApps />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("apps-row-2", {}, { timeout: 8000 });
    await expect(within(canvasElement).getByTestId("apps-page")).not.toHaveAttribute("data-manages");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
