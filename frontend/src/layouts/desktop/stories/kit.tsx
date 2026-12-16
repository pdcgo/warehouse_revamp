import type { RouteObject } from "react-router-dom";
import type { within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { teams } from "../../../../.storybook/fixtures";
import { Sidebar } from "../Sidebar";

// What the sidebar's story files share — the teams, the routes and the helpers. Each file writes its own `title`
// (Storybook reads it statically) and spreads SIDEBAR_META for the rest.

export const WAREHOUSE = teams[0]!; // Gudang Pusat (11)
export const SELLING = teams[1]!; // Toko Melati (12)

// A SPLAT route, rather than the parent/child pair a page story uses: the sidebar renders no
// <Outlet/>, so nothing would ever show under it. This way every link in the menu lands somewhere,
// the sidebar re-renders with the new location, and its active item moves for real.
const at = (path: string) => {
  const route: RouteObject = { path: "*", element: <Sidebar /> };

  return routedPage([route], path);
};

export const AtHome = at("/");
export const AtDiscover = at("/products/discover");
export const AtDrafts = at("/order-drafts");
// Biaya's page — a line of its own, in no group (biaya-is-a-menu-of-its-own).
export const AtExpenses = at("/expenses");

// A nav link found by its ROUTE rather than by its role.
//
// ⚠ THIS IS THE ONLY WAY TO ASSERT A GROUP IS SHUT. A closed group keeps its children MOUNTED (an
// unmounted list has no height for the drawer to animate from) and hides them with `visibility`,
// which takes them out of the accessibility tree — so `getByRole("link", { name: "Restock" })` cannot
// find them, and neither can `{ hidden: true }`, because a hidden subtree contributes no accessible
// name to match on. The anchor is still in the DOM, and it is the same node the visible assertions
// used, so `not.toBeVisible()` on it says exactly what it means.
export const linkTo = (canvasElement: HTMLElement, to: string) =>
  canvasElement.querySelector<HTMLAnchorElement>(`a[href="${to}"]`)!;

/** The sidebar's width as drawn — 258 open, 64 collapsed. */
export const sidebarWidth = (canvas: ReturnType<typeof within>) =>
  Math.round(canvas.getByTestId("sidebar").getBoundingClientRect().width);

/** Everything in a file's meta but its title. */
export const SIDEBAR_META = {
  component: Sidebar,
  parameters: {
    // It reads BOTH contexts — `useAuth()` for the identity in the user card, `useTeam()` for the
    // scope the entire menu is built from (and `useTeam()` throws without it).
    signedIn: true,
    // It builds its own data router (see pageStory.tsx), so the shared MemoryRouter stands down.
    dataRouter: true,
    layout: "fullscreen",
  },
  beforeEach: asTeam(WAREHOUSE.id),
  render: () => <AtHome />,
};
