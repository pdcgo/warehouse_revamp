import { useMemo } from "react";

import type { RouteObject } from "react-router-dom";
import { RouterProvider, createMemoryRouter, useLocation } from "react-router-dom";
import type { Decorator } from "@storybook/react-vite";
import { Box, Flex, Text } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import { CURRENT_TEAM_KEY } from "../src/features/team/TeamContext";
import { PageTitleFrame } from "../src/layouts/PageTitleProvider";
import { userEvent } from "../src/lib/userEventStory";

// The two things every PAGE story needs and no component story does.
//
// A page is not a component with more props: it navigates, and it reads the current team. Both of
// those are context the story has to supply, and both were about to be copy-pasted into the second
// page story that needed them — so they live here once.

// ── Which team is standing in front of the screen ───────────────────────────────────────────────

/**
 * A `beforeEach` that makes `teamId` the CURRENT team.
 *
 * TeamProvider restores its selection from sessionStorage before falling back to the first
 * membership, so planting the key is how a story chooses which team it is — the alternative would be
 * a Storybook-only prop on a page that has none, or reordering the fixtures until the right team
 * happened to be first.
 *
 * ⚠ IT MUST BE A `beforeEach`, NOT A DECORATOR. `preview.tsx` clears sessionStorage in its own
 * `beforeEach` (so one story cannot leave the next one on its team), and project hooks run BEFORE
 * component and story ones — a decorator would run later still, after TeamProvider had already read
 * an empty key and settled on the default.
 */
export function asTeam(teamId: bigint) {
  return () => {
    window.sessionStorage.setItem(CURRENT_TEAM_KEY, teamId.toString());
  };
}

// ── Where the page can navigate to ──────────────────────────────────────────────────────────────

/**
 * Build a page's own router, ONCE, at module scope:
 *
 * ```ts
 * const Routed = routedPage([{ path: "/orders", element: <OrdersPage /> }, marker("/orders/:id", "at-order")], "/orders")
 * ```
 *
 * Storybook calls `render` on every re-render, so a router built inline would be a fresh one each
 * time — and with it a fresh history, resetting the very navigation the story is asserting on.
 *
 * The page mounts under a DATA router, which means the story must also set
 * `parameters: { dataRouter: true }` so `preview.tsx` stands its shared `<MemoryRouter>` down —
 * react-router refuses to render one router inside another.
 */
/** Where a story opens: a path, or a path with the navigation `state` the screen that opened it would carry. */
export type StoryEntry = string | { pathname: string; search?: string; state?: unknown };

export function routedPage(routes: RouteObject[], initialEntry: StoryEntry) {
  return function RoutedPage() {
    const router = useMemo(
      () => createMemoryRouter(routes, { initialEntries: [initialEntry] }),
      // Both are module-scope arguments, so this memo holds for the life of the story.
      [],
    );

    return <RouterProvider router={router} />;
  };
}

/**
 * A destination, stubbed as a marker: `marker("/orders/:orderId", "at-order-detail")`.
 *
 * A story asserts it ARRIVED. Mounting the real destination page instead would make this a test of
 * THAT page's queries — and a failure there would be reported against this screen.
 */
/**
 * The router's query string, on screen — what a story reads to see a filter written to the URL
 * (a-lists-filters-live-in-the-url). Place it beside the page in the route's element.
 *
 * `hidden` keeps it for the test and off the screen being reviewed — a `?ids=503,502` under the page reads as the page's
 * own text (owner, on Cetak Label: *"ada ids di bawah options?"*). It is still in the DOM, so `toHaveTextContent` reads it.
 */
export function LocationProbe({ hidden = false }: { hidden?: boolean }) {
  const { search } = useLocation();
  return (
    <Text data-testid="location-search" srOnly={hidden || undefined}>
      {search}
    </Text>
  );
}

// ── The app's sidebar, which a page story does not draw ─────────────────────────────────────────

/** The open sidebar's width — 258px and its 1px border (DesktopLayout; open by default, the-sidebar-collapses-to-its-icons). */
export const SIDEBAR_OPEN = "259px";

/**
 * A page story draws no app sidebar, so a page measured at a desktop width would have 259px more room than the app gives
 * it. This decorator stands a sidebar-wide spacer (`story-sidebar-width`) beside the page; pair it with
 * `globals: { viewport: { value: "desktop1440" } }` (or 1600/1920 — preview.tsx) to see the page as the app draws it.
 * A play() may set the spacer's width to play the sidebar opening or closing.
 */
export const besideTheOpenSidebar: Decorator = (Story) => (
  <Flex>
    <Box w={SIDEBAR_OPEN} flexShrink={0} data-testid="story-sidebar-width" />
    <Box flex="1" minW="0">
      <Story />
    </Box>
  </Flex>
);

// ── The browser tab's title ──────────────────────────────────────────────────────────────────────

/**
 * The frame a page story puts on to see what the page adds to the browser tab's title
 * (the-browser-tab-names-the-page-and-its-record): ONLY a frame writes `document.title` (layouts/PageTitleProvider.tsx),
 * and a page's own story has none, so its `usePageTitle` does nothing there — by design.
 *
 * ```ts
 * export const Default: Story = { decorators: [inTabTitleFrame], play: async () => { …; await tabTitleIs("RS-0042 · PDC Warehouse") } }
 * ```
 *
 * It is PageTitleFrame — the frame /login sits in — so no menu section leads: a detail page reads
 * `<record> · PDC Warehouse` and a record's sub-page `<its heading> <record> · PDC Warehouse`. The section the app puts
 * in front comes from the shell, proven once in Layouts/Desktop/Tab Title.
 */
export const inTabTitleFrame: Decorator = (Story) => (
  <PageTitleFrame>
    <Story />
  </PageTitleFrame>
);

/** Waits until the browser tab reads `title` — a page names its record only once the record has loaded. */
export function tabTitleIs(title: string) {
  return waitFor(() => expect(document.title).toBe(title), { timeout: 4000 });
}

export function marker(path: string, testId: string): RouteObject {
  return { path, element: <Text data-testid={testId}>{testId}</Text> };
}

/** A marker that also says the QUERY it was reached with (`location-search`) — for a page that opens a form preset by it. */
export function markerWithSearch(path: string, testId: string): RouteObject {
  return {
    path,
    element: (
      <>
        <Text data-testid={testId}>{testId}</Text>
        <LocationProbe />
      </>
    ),
  };
}

// ── Picking a team in a filter ──────────────────────────────────────────────────────────────────

/**
 * Pick `teamCode` in the TeamSelect inside `field` — a filter strip's slot, found by its testId.
 *
 * TeamSelect PORTALS its listbox, so the option is found on `screen`, never inside the canvas; and the list animates
 * in, so the option is waited visible before it is clicked (until then `pointer-events: none` refuses the click).
 *
 * ⚠ A PAGE MAY HOLD SEVERAL — a product's page has a warehouse lens on three tabs, each portalling its own list — so
 * the option is the VISIBLE one of those that match, never simply the first.
 */
export async function pickTeam(field: HTMLElement, teamCode: string) {
  await userEvent.click(within(field).getByRole("combobox"));

  const id = `team-select-option-${teamCode}`;
  const visible = () => screen.queryAllByTestId(id).find((o) => o.checkVisibility());
  await waitFor(() => expect(visible()).toBeDefined());
  const option = visible()!;
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}
