// A BARE ANALYTIC OPENS ON THE TEAM'S DEFAULT, AND THE LAST REPORT IS REMEMBERED (owner, 2026-12-01 —
// docs/business/analytic/rpc_provide_decision.md analytic-opens-on-the-teams-default-report and its two 🔄 lines,
// the-last-report-is-remembered-on-the-device):
//
//   /analytic?g=…   a link carrying a report  → exactly that report (the-report-lives-in-the-url)
//   /analytic       the menu's entry          → this person's remembered report for this team, else the team's default
//
//   selling       ?g=shop&m=metrics/orders/created&r=30d     most orders first (an id group's default sort)
//   warehouse     ?g=team&m=metrics/orders/created&r=30d     by Penjual, the sellers it ships for, most orders first
//                                                             — counts only (owner "B", 🔄 2026-12-01, backlog #188)
//   root team     ?g=daily&m=metrics/orders/created&r=30d    every team's orders added up per day, newest day first
//                                                             (owner "A", 🔄 2026-12-01, backlog #189)
//   admin team    no default: the empty report and its hint — its Analytic reads its own team only (⚠ the build's
//                 reading), so an every-team default would show it nothing
//
// Remembered on THIS device, one entry per person per team (`analytic.report.v1:<user>:<team>` — a team's filters name
// its own shops and accounts), on every change the person makes, never the page. Only a CUSTOM report is stored: one
// equal to the team's default stores nothing and forgets a stored one, so a later default reaches whoever never changed
// it (as the-label-settings-are-remembered). Storage that is missing or refuses leaves the page on the default, and a
// stored report is read as forgivingly as a link — a metric gone is dropped.

import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { ORDER_METRICS, type TableGroup } from "./catalogue";
import { REPORT_PARAMS, type ReportState, formatReportState, parseReportState } from "./url";

const STORAGE_PREFIX = "analytic.report.v1";

/** The device's storage, as much of it as this file uses — a test hands in its own. */
export type ReportStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function deviceStore(): ReportStore | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    // A browser that refuses storage (a locked-down profile) throws on the read itself.
    return null;
  }
}

/** Where one person's report for one team is kept — `analytic.report.v1:<user id>:<team id>`. */
export function rememberedKey(userId: bigint, teamId: bigint): string {
  return `${STORAGE_PREFIX}:${userId}:${teamId}`;
}

/** Whether the link names a report — any of its keys. Bare (`/analytic`) is the menu's entry. */
export function carriesReport(params: URLSearchParams): boolean {
  return REPORT_PARAMS.some((name) => params.has(name));
}

/** Each team type's default group for Orders created; a type missing here has no default. */
const DEFAULT_GROUP: Partial<Record<TeamType, TableGroup>> = {
  [TeamType.SELLING]: "shop",
  // The sellers it ships for (GROUP_TYPE_TEAM is the seller — the-warehouse-is-its-own-group).
  [TeamType.WAREHOUSE]: "team",
  // Every team's orders together, one row a day: the root team reads every team's figures.
  [TeamType.ROOT]: "daily",
};

/** The team's default as a link — empty for the admin team (and an unknown team), which has none. */
export function teamDefaultParams(teamType: TeamType | undefined): URLSearchParams {
  // Orders created (`metrics/orders/created`): the one metric every team type reads.
  const created = ORDER_METRICS[0]!.metricId;
  const group = DEFAULT_GROUP[teamType ?? TeamType.UNSPECIFIED];

  if (!group) return new URLSearchParams();

  return formatReportState(parseReportState(new URLSearchParams({ g: group, m: created })));
}

/** One report as it is compared and stored — the link's own form, at page 1 (the page is never remembered). */
function reportText(state: ReportState): string {
  return formatReportState({ ...state, page: 1 }).toString();
}

/** Whether a report is the team's default — then nothing is remembered, and Reset to default has nothing to do. */
export function isTeamDefault(state: ReportState, teamType: TeamType | undefined): boolean {
  return reportText(state) === reportText(parseReportState(teamDefaultParams(teamType)));
}

/** The remembered report, read as forgivingly as a link; null when none, or the storage refuses. */
export function loadRemembered(key: string, store: ReportStore | null = deviceStore()): ReportState | null {
  try {
    const raw = store?.getItem(key);

    return raw ? parseReportState(new URLSearchParams(raw)) : null;
  } catch {
    return null;
  }
}

/** Remember the report a change made — or forget it, when the change made it the team's default again. */
export function rememberReport(
  key: string,
  state: ReportState,
  teamType: TeamType | undefined,
  store: ReportStore | null = deviceStore(),
): void {
  try {
    if (isTeamDefault(state, teamType)) store?.removeItem(key);
    else store?.setItem(key, reportText(state));
  } catch {
    // Storage refused (full, or locked down): the link still holds the report; only the next bare open loses it.
  }
}

export function forgetReport(key: string, store: ReportStore | null = deviceStore()): void {
  try {
    store?.removeItem(key);
  } catch {
    // Nothing stored that could be read either.
  }
}

/**
 * What a link opens on: null when it carries a report (the link wins) or when there is nothing to open on — the admin
 * team with nothing remembered keeps the empty report. Otherwise the remembered report, else the team's default, as a link.
 */
export function openingParams(
  params: URLSearchParams,
  key: string,
  teamType: TeamType | undefined,
  store: ReportStore | null = deviceStore(),
): URLSearchParams | null {
  if (carriesReport(params)) return null;

  const remembered = loadRemembered(key, store);
  if (remembered) return formatReportState({ ...remembered, page: 1 });

  const fallback = teamDefaultParams(teamType);

  return carriesReport(fallback) ? fallback : null;
}
