import type { Role } from "../gen/warehouse/role_base/v1/role_pb";
import type { TeamType } from "../gen/warehouse/team/v1/team_pb";
import { activeTitle, menuFor } from "./nav";

// ── THE BROWSER TAB'S TITLE — the rule, as plain functions ─────────────────────────────────────────
//
// THE BROWSER TAB NAMES THE PAGE AND ITS RECORD (owner, the-browser-tab-names-the-page-and-its-record): several open
// tabs read apart, each saying where it stands.
//
//   | the page                       | the tab reads                                  |
//   | ------------------------------ | ---------------------------------------------- |
//   | a section's page (the menu's)  | Pesanan · PDC Warehouse                        |
//   | a detail page, record loaded   | Pesanan ORD-1234 · PDC Warehouse               |
//   | …loading, failed, not found    | Pesanan · PDC Warehouse — the section alone    |
//   | a record's sub-page            | <its own heading> RS-0042 · PDC Warehouse       |
//   | outside the menu (login …)     | <its own heading> · PDC Warehouse               |
//   | an address no menu item owns   | PDC Warehouse                                  |
//
// The SECTION is the menu's own answer (nav.ts activeTitle — the item the sidebar lights), so the tab and the sidebar
// can never name two screens; the HEADING and the RECORD are what a page adds (usePageTitle, PageTitle.tsx). The React
// half only feeds these functions — every rule above is here, where the unit tests reach it.

/** The app's name — the tab's last word on every page, and all of it where nothing more is known. A brand, never translated. */
export const APP_TITLE = "PDC Warehouse";

/** What a page adds to the tab — both optional; a blank one counts as not given. */
export interface PagePart {
  /** The page's OWN heading, in place of the section: a record's sub-page (accept, count …) or a page outside the menu. */
  heading?: string;
  /** The record's label, once loaded — its code or ref, else its name; never a buyer's name or phone. */
  record?: string;
}

/** Everything the tab's title is made of. */
export interface PageTitleParts extends PagePart {
  /** The menu item's name, translated — "" or absent where no item owns the address. */
  section?: string;
}

function given(text: string | undefined): string {
  return text?.trim() ?? "";
}

/**
 * The tab's title: `<heading, else section> <record> · PDC Warehouse`, each part only when given — and the app's name
 * alone when none is.
 */
export function composePageTitle({ section, heading, record }: PageTitleParts): string {
  const name = given(heading) || given(section);
  const words = [name, given(record)].filter((word) => word !== "").join(" ");

  return words === "" ? APP_TITLE : `${words} · ${APP_TITLE}`;
}

/** Translates an i18n key — i18next's `t`, narrowed to what the title needs. */
export type Translate = (key: string) => string;

/**
 * The title inside the app's shell: the section from the current team's menu at this address, in the app's language
 * (`t`), plus what the page added.
 */
export function shellPageTitle(
  t: Translate,
  teamType: TeamType | undefined,
  role: Role | undefined,
  pathname: string,
  page: PagePart = {},
): string {
  const key = activeTitle(menuFor(teamType, role), pathname);

  return composePageTitle({ section: key === "" ? "" : t(key), ...page });
}

// ── Which page's part is current ───────────────────────────────────────────────────────────────────
//
// A page claims the tab's part while it is mounted and gives it back when it goes. Each claim carries a TOKEN, so a page
// leaving late — after the next page has already claimed — gives back only its OWN claim and never wipes the newcomer's.

/** A page's claim on the tab's part. */
export interface PageClaim {
  token: number;
  part: PagePart;
}

/** The claim after `token` gives its claim back — cleared only when it is still the current one. */
export function releaseClaim(current: PageClaim | null, token: number): PageClaim | null {
  return current !== null && current.token === token ? null : current;
}
