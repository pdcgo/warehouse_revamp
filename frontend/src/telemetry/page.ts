// WHICH PAGE A SPAN IS TAGGED WITH (the-browser-records-and-exports-its-own-spans, point 3): the route PATTERN —
// `/orders/:orderId`, never the address itself — and one `page.param.<name>` per id in the path. The query is
// never read here (filters and search text can hold a customer's name or phone number).
import type { Page } from "./recorder";

/** The part of a React Router match this reads — the router's own `state.matches` entries fit it. */
export interface RouteMatchLike {
  route: { path?: string };
  params: Readonly<Record<string, string | undefined>>;
}

/** The route of an address no route matched — ⚠ my spec: the address itself is never the tag (it may hold ids). */
export const UNMATCHED_ROUTE = "(unmatched)";

/**
 * The page at `pathname`, from the router's matches (outermost first): the matched routes' paths joined into the
 * pattern, and the path's NAMED params — a splat (`*`) is the rest of an address, not an id, and is left out.
 */
export function pageOf(pathname: string, matches: readonly RouteMatchLike[] | null | undefined): Page {
  if (matches === null || matches === undefined || matches.length === 0) {
    return { path: pathname, route: UNMATCHED_ROUTE, params: {} };
  }

  const parts: string[] = [];
  for (const match of matches) {
    const path = match.route.path ?? "";
    for (const part of path.split("/")) {
      if (part !== "") {
        parts.push(part);
      }
    }
  }

  const params: Record<string, string> = {};
  for (const [name, value] of Object.entries(matches[matches.length - 1].params)) {
    if (name !== "*" && value !== undefined) {
      params[name] = value;
    }
  }

  return { path: pathname, route: `/${parts.join("/")}`, params };
}

/** San Warehouse Extension's pages: its settings page (options.html) and Chrome's side panel. */
export type ExtensionPageName = "options" | "sidepanel";

/**
 * An extension page — its visit is the page opened (⚠ my reading, in the decision): the page's name, then its
 * MemoryRouter path when that is not the start (`/sidepanel`, `/sidepanel/x`). The MemoryRouter holds no route
 * patterns, so the path itself is the route and there are no params.
 */
export function extensionPage(name: ExtensionPageName, pathname: string): Page {
  const rest = pathname === "/" || pathname === "" ? "" : pathname;

  return { path: pathname, route: `/${name}${rest}`, params: {} };
}
