import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { ADMIN_TEAM as ADMIN_TEAM_FIXTURE, asAdminTeam, asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { SELLING_TEAM, SheetOnApps, SidebarOnApps, SidebarOnHome, WAREHOUSE_TEAM, asRootTeamRoot, tr } from "./kit";

// THE APLIKASI MENU LINE, LIVE (root-publishes-apps-and-the-teams-download-them, *the menu*; apps-prototype-is-accepted
// points 1 and 6) — nav.ts's `menuSectionsFor` ends with a headless section of its own holding Aplikasi: the LAST line of
// the sidebar, a SMALL GAP above it and no heading (the lead section, Home, keeps none); collapsed, its icon last; on a
// phone the last line of the More sheet. Lit while on `/apps`, as every line is on its screen. Root, selling and
// warehouse teams; never the admin team (⚠ my spec).

const appsLink = (root: ParentNode) => root.querySelector<HTMLAnchorElement>('a[href="/apps"]');
const navLinks = (canvasElement: HTMLElement) => [...canvasElement.querySelectorAll<HTMLAnchorElement>("nav a[href]")];
const sections = (canvasElement: HTMLElement) => [...canvasElement.querySelectorAll<HTMLElement>('[data-testid^="nav-section-"]')];
const paddingTop = (el: Element) => parseFloat(getComputedStyle(el).paddingTop);

const meta = {
  title: "Pages/Every Team/Apps/Menu",
  parameters: {
    signedIn: true,
    dataRouter: true,
    layout: "fullscreen",
    viewport: { options: { phone390: { name: "Phone 390", styles: { width: "390px", height: "844px" }, type: "mobile" } } },
  },
  beforeEach: () => {
    localStorage.setItem("wh-sidebar-collapsed", "0");
  },
  render: () => <SidebarOnApps />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Aplikasi is the last line, alone in the last section — no heading, a small gap above — and lit on `/apps`. */
async function appsIsLastInItsOwnSection(canvasElement: HTMLElement) {
  await waitFor(() => expect(appsLink(canvasElement)).not.toBeNull(), { timeout: 5000 });
  const link = appsLink(canvasElement)!;
  await waitFor(() => expect(link).toBeVisible());
  await expect(navLinks(canvasElement).at(-1)).toBe(link);

  const own = sections(canvasElement).at(-1)!;
  await expect(own).toHaveAttribute("data-testid", "nav-section-apps");
  await expect(own).toContainElement(link);
  // No heading: the section holds the one line and nothing else.
  await expect(own.querySelectorAll("a")).toHaveLength(1);
  await expect(own.textContent).toBe(link.textContent);
  // The gap above it — the section's own top padding, where a headed section draws its heading.
  await expect(own).toHaveAttribute("data-gap-above");
  await expect(paddingTop(own)).toBeGreaterThanOrEqual(8);
  // Lit, standing on its screen.
  await expect(link).toHaveAttribute("aria-current", "page");
}

export const RootSidebar: Story = {
  name: "Root team — Aplikasi last, its own section, lit",
  beforeEach: asRootTeamRoot,
  play: async ({ canvasElement }) => {
    await appsIsLastInItsOwnSection(canvasElement);
    await expect(appsLink(canvasElement)).toHaveTextContent(tr("nav.apps"));
    await expect(sections(canvasElement).at(-2)).toHaveAttribute("data-testid", "nav-section-nav.sectionTeam");
  },
};

// THE LEAD KEEPS NO GAP: Home's section opens the menu flush, and a headed section draws its heading, never the gap —
// only a headless section that does not lead gets it.
export const TheLeadSectionKeepsNoGap: Story = {
  name: "The lead section (Home) — no gap",
  beforeEach: asRootTeamRoot,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(appsLink(canvasElement)).not.toBeNull(), { timeout: 5000 });
    const all = sections(canvasElement);
    const lead = all[0]!;
    await expect(lead).toHaveAttribute("data-testid", "nav-section-lead");
    await expect(lead).not.toHaveAttribute("data-gap-above");
    await expect(paddingTop(lead)).toBe(0);
    for (const headed of all.slice(1, -1)) await expect(headed).not.toHaveAttribute("data-gap-above");
    await expect(all.filter((s) => s.hasAttribute("data-gap-above")).map((s) => s.dataset.testid)).toEqual(["nav-section-apps"]);
  },
};

export const RootSidebarCollapsed: Story = {
  name: "Root team, collapsed — its icon last, the gap kept",
  beforeEach: () => {
    asRootTeamRoot();
    localStorage.setItem("wh-sidebar-collapsed", "1");
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(appsLink(canvasElement)).not.toBeNull(), { timeout: 5000 });
    const link = appsLink(canvasElement)!;
    await expect(navLinks(canvasElement).at(-1)).toBe(link);
    await expect(link).toHaveAccessibleName(tr("nav.apps"));
    await expect(link).not.toHaveTextContent(tr("nav.apps"));
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(sections(canvasElement).at(-1)).toHaveAttribute("data-gap-above");
  },
};

export const SellingSidebar: Story = {
  name: "Selling team — Aplikasi last",
  beforeEach: () => {
    asRole(Role.SELLING_OWNER)();
    asTeam(SELLING_TEAM)();
  },
  play: async ({ canvasElement }) => {
    await appsIsLastInItsOwnSection(canvasElement);
  },
};

export const WarehouseSidebar: Story = {
  name: "Warehouse team — Aplikasi last",
  beforeEach: asTeam(WAREHOUSE_TEAM),
  play: async ({ canvasElement }) => {
    await appsIsLastInItsOwnSection(canvasElement);
  },
};

export const AdminTeamHasNoLine: Story = {
  name: "Admin team — no Aplikasi line",
  beforeEach: () => {
    asAdminTeam(Role.ADMIN_OWNER, [])();
    asTeam(ADMIN_TEAM_FIXTURE.id)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The admin team's menu has drawn (its Teams line) — and no Aplikasi, no section of its own.
    await waitFor(() => expect(canvasElement.querySelector('a[href="/teams"]')).not.toBeNull(), { timeout: 5000 });
    await expect(appsLink(canvasElement)).toBeNull();
    await expect(canvas.queryByText(tr("nav.apps"))).toBeNull();
    await expect(canvas.queryByTestId("nav-section-apps")).toBeNull();
  },
};

// ON ANOTHER SCREEN the line is drawn and not lit — Home is.
export const OnHomeTheLineIsNotLit: Story = {
  name: "On Home — Aplikasi drawn, not lit",
  beforeEach: asRootTeamRoot,
  render: () => <SidebarOnHome />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(appsLink(canvasElement)).not.toBeNull(), { timeout: 5000 });
    await expect(appsLink(canvasElement)).not.toHaveAttribute("aria-current");
    await expect(canvasElement.querySelector('a[href="/"]')).toHaveAttribute("aria-current", "page");
  },
};

// ── the phone's More sheet ─────────────────────────────────────────────────────────────────────────

const sheetLinks = () => [...screen.getByTestId("menu-sheet").querySelectorAll<HTMLAnchorElement>("a[href]")];

export const PhoneMoreSheet: Story = {
  name: "Phone — Aplikasi, the More sheet's last line, lit",
  globals: { viewport: { value: "phone390" } },
  beforeEach: asRootTeamRoot,
  render: () => <SheetOnApps />,
  play: async () => {
    const sheet = await screen.findByTestId("menu-sheet", {}, { timeout: 5000 });
    await waitFor(() => expect(appsLink(sheet)).not.toBeNull(), { timeout: 5000 });
    await expect(sheetLinks().at(-1)).toBe(appsLink(sheet));
    await expect(appsLink(sheet)).toHaveTextContent(tr("nav.apps"));
    await expect(appsLink(sheet)).toHaveAttribute("aria-current", "page");
  },
};

export const PhoneSheetSearchFindsApps: Story = {
  name: "Phone — the sheet's search finds Aplikasi",
  globals: { viewport: { value: "phone390" } },
  beforeEach: asTeam(SELLING_TEAM),
  render: () => <SheetOnApps />,
  play: async () => {
    const search = await screen.findByTestId("menu-sheet-search", {}, { timeout: 5000 });
    await userEvent.click(search);
    await userEvent.paste(tr("nav.apps").slice(0, 4));
    const results = await screen.findByTestId("menu-sheet-results");
    await waitFor(() => expect(appsLink(results)).not.toBeNull());
  },
};

export const PhoneAdminTeamSheetHasNoLine: Story = {
  name: "Phone — the admin team's sheet has no Aplikasi",
  globals: { viewport: { value: "phone390" } },
  beforeEach: () => {
    asAdminTeam(Role.ADMIN_OWNER, [])();
    asTeam(ADMIN_TEAM_FIXTURE.id)();
  },
  render: () => <SheetOnApps />,
  play: async () => {
    const sheet = await screen.findByTestId("menu-sheet", {}, { timeout: 5000 });
    await waitFor(() => expect(sheet.querySelector('a[href="/teams"]')).not.toBeNull(), { timeout: 5000 });
    await expect(appsLink(sheet)).toBeNull();
  },
};
