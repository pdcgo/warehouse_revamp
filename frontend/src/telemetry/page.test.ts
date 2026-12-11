import { describe, expect, it } from "vitest";

import { UNMATCHED_ROUTE, extensionPage, pageOf } from "./page";

// WHICH PAGE A SPAN IS TAGGED WITH (the-browser-records-and-exports-its-own-spans, point 3): the route PATTERN and one
// tag per path id — read off React Router's matches the way the app's router hands them (outermost first).

describe("the page of an address", () => {
  it("is the matched routes' paths joined into the pattern, with the path's ids", () => {
    const page = pageOf("/outbound/orders/42", [
      { route: { path: "/" }, params: { orderId: "42" } },
      { route: {}, params: { orderId: "42" } }, // a pathless layout route
      { route: { path: "outbound/orders/:orderId" }, params: { orderId: "42" } },
    ]);

    expect(page).toEqual({ path: "/outbound/orders/42", route: "/outbound/orders/:orderId", params: { orderId: "42" } });
  });

  it("an index route is its parent's path", () => {
    expect(pageOf("/", [{ route: { path: "/" }, params: {} }, { route: {}, params: {} }]).route).toBe("/");
  });

  it("a top-level route keeps its own pattern — the sign-in page", () => {
    expect(pageOf("/login", [{ route: { path: "/login" }, params: {} }])).toEqual({ path: "/login", route: "/login", params: {} });
  });

  it("several ids, each its own tag; a splat (the rest of an address) is never one", () => {
    const page = pageOf("/teams/7/members/9/x/y", [
      { route: { path: "/" }, params: {} },
      { route: { path: "teams/:teamId/members/:memberId/*" }, params: { teamId: "7", memberId: "9", "*": "x/y" } },
    ]);

    expect(page.route).toBe("/teams/:teamId/members/:memberId/*");
    expect(page.params).toEqual({ teamId: "7", memberId: "9" });
  });

  it("an address no route matches is never tagged with the address itself", () => {
    expect(pageOf("/orders/123/secret", [])).toEqual({ path: "/orders/123/secret", route: UNMATCHED_ROUTE, params: {} });
    expect(pageOf("/x", null).route).toBe(UNMATCHED_ROUTE);
  });
});

describe("an extension page", () => {
  it("is its name, then its MemoryRouter path when that ever leaves the start", () => {
    expect(extensionPage("popup", "/")).toEqual({ path: "/", route: "/popup", params: {} });
    expect(extensionPage("sidepanel", "/")).toEqual({ path: "/", route: "/sidepanel", params: {} });
    expect(extensionPage("sidepanel", "/settings")).toEqual({ path: "/settings", route: "/sidepanel/settings", params: {} });
  });
});
