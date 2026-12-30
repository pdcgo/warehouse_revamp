import { TeamType } from "../gen/warehouse/team/v1/team_pb";

// THE TEAM SWITCHER'S ARITHMETIC — what the *Ganti Tim* window lists, in which groups, with which counts, and the teams
// used last (owner, `the-workspace-is-a-window-in-the-middle`). Kept out of TeamSwitcher.tsx so each rule is a unit test
// (teamSwitcherModel.test.ts), not a side effect a story happens to see.

/** One team the switcher can pick — a membership, or a team from *Semua tim*. */
export interface SwitchTeam {
  id: bigint;
  name: string;
  type: TeamType;
  imageUrl: string;
}

/** A type chip — *Semua*, or one team type. */
export type Chip = "all" | TeamType;

/** The groups top-down, as the enum lists the types; a type this does not know goes last. */
const TYPE_ORDER: TeamType[] = [TeamType.ROOT, TeamType.ADMIN, TeamType.WAREHOUSE, TeamType.SELLING];

/** What *Semua tim* reads: Root and the Administrator every type; the admin team the warehouse and selling teams only
 *  (the-admin-team-monitors-all-and-manages-its-own) — narrowed by the SERVER, one read per type. */
export const EVERY_TYPE: TeamType[] = TYPE_ORDER;
export const MONITORED_TYPES: TeamType[] = [TeamType.WAREHOUSE, TeamType.SELLING];

function rank(type: TeamType): number {
  const i = TYPE_ORDER.indexOf(type);

  return i === -1 ? TYPE_ORDER.length + type : i;
}

/** A–Z the way a person reads a name — case and accents aside — then by id, so two of one name keep one order. */
export function byName(a: SwitchTeam, b: SwitchTeam): number {
  return a.name.localeCompare(b.name, "id", { sensitivity: "base" }) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** What the box finds among the person's OWN teams, in the browser — any part of the name, case aside. */
export function matches(team: SwitchTeam, q: string): boolean {
  const term = q.trim().toLowerCase();

  return term === "" || team.name.toLowerCase().includes(term);
}

/**
 * EACH TYPE GROUP PAGES ON ITS OWN, 12 teams a page — four rows of three (owner, follow-up 2 of
 * the-workspace-is-a-window-in-the-middle: *"it should paginated"*, then *"B"*). The group's heading carries its
 * pager, ‹ [n] › (a-dialog-pager-is-one-number).
 */
export const TEAMS_PER_PAGE = 12;

/** The page a group is on, per type — 1 when absent. A search, a chip or a tab change empties it (⚠ my spec). */
export type Pages = Partial<Record<TeamType, number>>;

export interface Group {
  type: TeamType;
  /** The heading's count — every team of the type the search leaves, on this page or another. */
  count: number;
  /** The rows of the page the group is on, A–Z. */
  teams: SwitchTeam[];
  /** The page the group is on, 1-based. */
  page: number;
  /** Whether a page after it exists — undefined while that page's read is on its way (the pager waits). */
  hasNext: boolean | undefined;
}

/** One page of a list held whole in the browser — a page past the end is the last one. */
export function pageOf(
  teams: SwitchTeam[],
  page: number | undefined,
): { page: number; teams: SwitchTeam[]; hasNext: boolean } {
  const last = Math.max(1, Math.ceil(teams.length / TEAMS_PER_PAGE));
  const at = Math.min(Math.max(1, page ?? 1), last);

  return { page: at, teams: teams.slice((at - 1) * TEAMS_PER_PAGE, at * TEAMS_PER_PAGE), hasNext: at < last };
}

/** One tab of the window, searched and narrowed. */
export interface TabView {
  /** The types that get a chip — every type the tab holds a team of, searched or not, so the row does not jump while a
   *  search narrows it. None when the tab holds ONE type: *Semua* and that type would show the same list. */
  chipTypes: TeamType[];
  /** Per type, how many the search leaves — the type chip's count. */
  countOf: Map<TeamType, number>;
  /** How many the search leaves on the whole tab — the *Semua* chip's count. */
  total: number;
  /** The groups drawn — the chip's type alone while one is on, else every type the search leaves a team of. */
  groups: Group[];
}

function typesOf(teams: SwitchTeam[]): TeamType[] {
  return Array.from(new Set(teams.map((t) => t.type))).sort((a, b) => rank(a) - rank(b));
}

/** *Tim saya* — the person's own teams, searched, grouped and paged in the browser (the whole set is in hand). */
export function mineView(teams: SwitchTeam[], q: string, chip: Chip, pages: Pages = {}): TabView {
  const present = typesOf(teams);
  const found = teams.filter((t) => matches(t, q));
  const countOf = new Map(present.map((type) => [type, found.filter((t) => t.type === type).length] as const));

  return {
    chipTypes: present.length > 1 ? present : [],
    countOf,
    total: found.length,
    groups: present
      .filter((type) => chip === "all" || chip === type)
      .map((type) => ({
        type,
        count: countOf.get(type) ?? 0,
        ...pageOf(found.filter((t) => t.type === type).sort(byName), pages[type]),
      }))
      .filter((g) => g.count > 0),
  };
}

/** What the server answered for one team type: ONE page of it (A–Z) and its count — the person's own teams INCLUDED in
 *  both, since TeamList knows nothing of who asks. */
export interface TypeRead {
  type: TeamType;
  /** The page these rows are — 1 when absent. */
  page?: number;
  teams: SwitchTeam[];
  total: number;
  pending: boolean;
  /** A page is on its way — the rows are the last ones shown until it lands. */
  fetching?: boolean;
}

/**
 * How many of a type are NOT the person's own — *Semua tim* is every team they are not in
 * (the-switcher-offers-every-team), and the server's count holds both. Exact when the first page holds every team of the
 * type; otherwise the person's own teams the search matches by NAME are taken off the server's count (the server also
 * matches a team code, so a membership matched only by its code is counted once too many — never fewer than the rows in
 * hand).
 */
export function othersCount(read: TypeRead, members: SwitchTeam[], q: string): number {
  const own = new Set(members.map((m) => m.id.toString()));
  const others = read.teams.filter((t) => !own.has(t.id.toString())).length;

  if ((read.page ?? 1) === 1 && read.teams.length >= read.total) {
    return others;
  }

  return Math.max(others, read.total - members.filter((m) => m.type === read.type && matches(m, q)).length);
}

/**
 * *Semua tim* — searched and paged on the SERVER, one read per type, each type on its own page (`pages`); `whole` is the
 * same reads unsearched, on their first page (the chips' set). A page is the server's page of TEAMS_PER_PAGE less the
 * person's own teams on it (⚠ my spec: TeamList cannot leave them out), so it may hold fewer — the pages stay the
 * server's, and the pager follows the server's count.
 */
export function allView(
  found: TypeRead[],
  whole: TypeRead[],
  members: SwitchTeam[],
  q: string,
  chip: Chip,
  pages: Pages = {},
): TabView & { pending: boolean } {
  const own = new Set(members.map((m) => m.id.toString()));
  const present = whole.filter((r) => othersCount(r, members, "") > 0).map((r) => r.type);
  const countOf = new Map(found.map((r) => [r.type, othersCount(r, members, q)] as const));
  const shown = found.filter((r) => chip === "all" || chip === r.type);

  return {
    chipTypes: present.length > 1 ? present : [],
    countOf,
    total: Array.from(countOf.values()).reduce((a, b) => a + b, 0),
    groups: shown
      .map((r): Group => {
        const page = Math.max(1, pages[r.type] ?? 1);

        return {
          type: r.type,
          count: countOf.get(r.type) ?? 0,
          teams: r.teams.filter((t) => !own.has(t.id.toString())),
          page,
          hasNext: r.fetching ? undefined : page * TEAMS_PER_PAGE < r.total,
        };
      })
      // A page past the first stays drawn even when it holds only the person's own teams — its pager is the way back.
      .filter((g) => g.teams.length > 0 || g.page > 1),
    pending: shown.some((r) => r.pending),
  };
}

/** *Semua tim · n* on its tab — every team the person is not in, unsearched. */
export function allCount(whole: TypeRead[], members: SwitchTeam[]): number | undefined {
  if (whole.length === 0 || whole.some((r) => r.pending)) {
    return undefined;
  }

  return whole.reduce((n, r) => n + othersCount(r, members, ""), 0);
}

// ── Terakhir dipakai — the teams picked last, in this browser ───────────────────────────────────────────────────────
//
// ⚠ My spec (the decision's row): the last 4 picks, newest first, kept in localStorage — no server change. One list per
// person (the key ends in their id), so a second person signing in on the same browser never sees the first one's teams.

/** The key's start — `<prefix>.<identity id>`. Storybook's preview clears every key that starts with it. */
export const RECENT_TEAMS_KEY = "warehouse_revamp.recentTeams";
export const RECENT_MAX = 4;

export function recentKey(identityId: bigint | undefined): string {
  return `${RECENT_TEAMS_KEY}.${identityId ?? 0n}`;
}

/** The stored list — anything unreadable is read as none rather than breaking the switcher. */
export function parseRecent(raw: string | null): SwitchTeam[] {
  if (!raw) {
    return [];
  }

  try {
    const rows: unknown = JSON.parse(raw);

    if (!Array.isArray(rows)) {
      return [];
    }

    return rows
      .filter(
        (r): r is { id: string; name: string; type: number; imageUrl?: string } =>
          typeof r === "object" &&
          r !== null &&
          typeof r.id === "string" &&
          /^\d+$/.test(r.id) &&
          typeof r.name === "string" &&
          typeof r.type === "number",
      )
      .map((r) => ({ id: BigInt(r.id), name: r.name, type: r.type as TeamType, imageUrl: r.imageUrl ?? "" }))
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

export function serializeRecent(list: SwitchTeam[]): string {
  return JSON.stringify(list.map((t) => ({ id: t.id.toString(), name: t.name, type: t.type, imageUrl: t.imageUrl })));
}

/** A pick goes to the front; the same team once; four at most. */
export function withPick(list: SwitchTeam[], team: SwitchTeam): SwitchTeam[] {
  return [team, ...list.filter((t) => t.id !== team.id)].slice(0, RECENT_MAX);
}

/** How far a person reaches outside their own teams — every team (Root, the Administrator), the warehouse and selling
 *  teams (the admin team, to read), or none. */
export type Reach = "none" | "every" | "monitor";

/**
 * The teams used last that the person can still pick: a membership under the name their memberships give it NOW; a team
 * from *Semua tim* only while they still reach it (⚠ my spec: *Terakhir dipakai* sits on *Tim saya* and may hold one).
 * A team they left, or no longer reach, drops out.
 */
export function recentToShow(list: SwitchTeam[], members: SwitchTeam[], reach: Reach): SwitchTeam[] {
  const own = new Map(members.map((m) => [m.id.toString(), m]));

  return list.flatMap((t) => {
    const member = own.get(t.id.toString());

    if (member) {
      return [member];
    }
    if (reach === "every" || (reach === "monitor" && MONITORED_TYPES.includes(t.type))) {
      return [t];
    }

    return [];
  });
}
