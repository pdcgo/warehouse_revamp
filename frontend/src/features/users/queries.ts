import { useMemo } from "react";
import { Code, ConnectError } from "@connectrpc/connect";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { userClient } from "../../api/clients";
import { key, listQuery, referenceQuery } from "../../api/queryClient";
import type { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { namedPeople, type ScreenPeople, unnamed } from "./screenPeople";
import {
  logEntriesFromList,
  memberListRowData,
  membershipsFromList,
  publicUsersByIds,
  teamAccessFromList,
  teamAccessRowData,
  userByIdsRowData,
  userListRowData,
  usersFromList,
} from "./adapt";

// The user screens' reads (#176) and writes (#177). Query hooks live beside the screens that use
// them, per the convention in api/queryClient.ts.

// WHO DID WHAT — the PEOPLE behind a set of actor ids, for any screen that shows a history.
//
// A record carries user IDS, not names: a person's name is not part of what happened, so it is read
// live and never snapshotted onto the row. One `UserByIDs` turns a screen's actors into people.
//
// ⚠ IT LIVES IN THE USERS DOMAIN because it belongs to no ONE feature. It was written for the restock
// timeline and the order timeline needs exactly the same thing — a second copy is how one screen ends
// up falling back to "User #7" while the other falls back to a blank. (A third, older hand-rolled
// version is still inline in features/inventory/queries.ts, building a name map rather than a user
// map; it is left alone here rather than half-migrated.)
//
// It returns the WHOLE `PublicUser`, not a name string. A list may only need the name, but a timeline
// renders `UserItem` — avatar, name, @username — and a helper that had already thrown the avatar away
// would force a second read of the same people to get the picture back.
//
// It never throws: a lookup that fails must not take the screen down with it, and every caller falls
// back to naming the id — the same rule an unresolved rack follows.
export async function fetchActors(ids: bigint[]): Promise<Map<string, PublicUser>> {
  const actors = new Map<string, PublicUser>();
  const wanted = [...new Set(ids.filter((id) => id > 0n))];

  if (wanted.length === 0) return actors;

  try {
    const users = publicUsersByIds(
      await userClient.userByIDs({
        filter: { ids: wanted },
        dataRequest: userByIdsRowData(),
      }),
    );

    for (const [id, u] of Object.entries(users)) {
      actors.set(id, u);
    }
  } catch {
    // Deliberately empty — see above.
  }

  return actors;
}

// A WHO FILTER'S PEOPLE (a-who-filter-lists-the-people-on-its-rows): the ids a list's own service says are on its
// rows, in its order, named with one UserByIDs. Which people is the list service's answer; this only names them.
//
// An id user_service could not name (the lookup failed) stays in the set as "#7" rather than vanishing: a filter
// that silently drops a person is a filter that can no longer find their rows.
export async function peopleFor(ids: bigint[]): Promise<PublicUser[]> {
  const actors = await fetchActors(ids);

  return ids.map((id) => actors.get(id.toString()) ?? unnamed(id));
}

/** How many people a who filter asks for: the contract's largest page. The set grows only with staff turnover. */
export const WHO_FILTER_SIZE = 200;

// PEOPLE BY ID, AS A NAME LOOKUP — read to LABEL a row (who changed a limit), never worked from, so it buys out of
// always-fresh by name (`referenceQuery`) and is keyed by the id SET: unique, above 0, ascending — the same entry the
// rack page's history names its people through (features/racks/queries.ts). UserByIDs takes no team, so the key has
// none. A failure is the query's error, never cached as "nobody": the caller falls back to its own label and the next
// read asks again. ⚠ Never with an empty set — UserByIDs requires one id; gate the query with `enabled`.
export function usersByIdsQuery(ids: bigint[]) {
  const wanted = [...new Set(ids.filter((id) => id > 0n))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  return {
    queryKey: key.users(undefined, { names: wanted.join(",") }),
    ...referenceQuery,
    queryFn: async (): Promise<Map<string, PublicUser>> =>
      new Map(
        Object.entries(
          publicUsersByIds(await userClient.userByIDs({ filter: { ids: wanted }, dataRequest: userByIdsRowData() })),
        ),
      ),
  };
}

// ONE SCREEN'S PEOPLE, NAMED BY ONE READ (#133, the-speed-audits-old-findings-are-fixed-smallest-first). A list screen
// names people in two places — its who filter's (the ids the list's own service answers) and its rows' (the ids on the
// page) — and they are DIFFERENT id sets of one RPC: a read per set was two UserByIDs a load, the speed audit's "one read
// twice" wherever the seed made the sets agree. One read of the UNION names them instead, each part picking its own out
// of the answer: a who filter through `useNamedPeople`, the rows from `byId`.
//
// Each part says which ids it names — `undefined` while its own read is still out, `[]` when that read failed — and the
// read waits for every part, so it is sent once. A name lookup (`usersByIdsQuery`: referenceQuery, keyed by the id set),
// so a page turn whose people the union already holds reads nothing. A page that brings someone new reads the new union
// with the last answer kept up (`listQuery`'s keepPreviousData — the same people asked about once more, never another
// subject), so a who filter never blanks on a page turn. It never retries, as fetchActors never did: a failed lookup
// leaves every part on its own fallback label at once. The pure rules are features/users/screenPeople.ts.
export { idsOnceRead, type ScreenPeople } from "./screenPeople";

export function useScreenPeople(parts: (readonly bigint[] | undefined)[]): ScreenPeople {
  const known = parts.every((part) => part !== undefined);
  const ids = known ? parts.flatMap((part) => [...(part ?? [])]) : [];
  const anyone = ids.some((id) => id > 0n);
  const query = useQuery({ ...usersByIdsQuery(ids), ...listQuery, retry: false, enabled: known && anyone });

  return {
    byId: query.data,
    settled: known && (!anyone || query.isSuccess || query.isError),
    kept: query.isPlaceholderData,
  };
}

// A who filter's people out of the screen's one read (`namedPeople`, screenPeople.ts). Memoised: the picker refills its
// options on every new array (PersonFilterSelect's NOBODY note).
export function useNamedPeople(
  ids: readonly bigint[] | undefined,
  people: ScreenPeople,
  order?: "byName",
): PublicUser[] | undefined {
  const { byId, settled, kept } = people;

  return useMemo(() => namedPeople(ids, { byId, settled, kept }, order), [ids, byId, settled, kept, order]);
}

// The hook form: one history's people, resolved once.
//
// Keyed on the IDS, so the same people are resolved once no matter which record asks — an order and a
// restock handled by the same person share the entry. No team in the key, and that is not the omission
// the queryClient warns about: `UserByIDs` takes no `team_id` — a public user by id reads the same for
// everyone — so there is no per-team answer to keep apart.
export function useActors(userIds: bigint[]) {
  const wanted = [...new Set(userIds.filter((id) => id > 0n))].sort();

  return useQuery({ ...actorsQuery(wanted), enabled: wanted.length > 0 });
}

/**
 * The same read as an options object, for a reader that names rows outside a component — Biaya's Ekspor names every
 * row of its file through `queryClient.fetchQuery(actorsQuery(ids))`, sharing useActors' cache entry.
 */
export function actorsQuery(userIds: bigint[]) {
  const wanted = [...new Set(userIds.filter((id) => id > 0n))].sort();

  return {
    queryKey: key.users(undefined, { actors: wanted.join(",") }),
    queryFn: () => fetchActors(wanted),
  };
}

interface UserListArgs {
  /**
   * The team whose members to list. `0n` means EVERY user — UserList's `team_id` does double duty
   * (see the proto), and an unset scope resolves to the root team, so 0 is a root/admin read.
   * `undefined` means the team is not known yet and nothing should be fetched.
   */
  teamId: bigint | undefined;
  q: string;
  page: number;
  pageSize: number;
}

// A team's members — and, at `teamId = 0n`, everyone.
//
// ONE hook for two screens that used to fetch separately: the Users table (both of its tabs) and the
// members tab of a team detail page. They are the same question — "who is in this team?" — so they
// are the same cache entry, and a member added from either place appears on both. That sharing is
// the reason the member list moved out of TeamDetailCommon and into the USERS domain rather than
// getting a teams-domain key of its own: it is a user list that happens to be scoped to a team.
export function useUsers({ teamId, q, page, pageSize }: UserListArgs) {
  return useQuery({
    queryKey: key.users(teamId, { q, page, pageSize }),
    ...listQuery,
    // The current team is not known on first paint (TeamProvider is still resolving memberships),
    // and a request sent in that window would be scoped to nothing and rejected.
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await userClient.userList({
        teamId: teamId!,
        filter: { q },
        dataRequest: memberListRowData(),
        page: { page, limit: pageSize },
      });

      return {
        users: usersFromList(res.items, res.ids),
        // Each person's role in the scoped team (at 0n, in the root team). Empty until the server
        // sends the MEMBERSHIP slice — the user decisions are not built yet.
        memberships: membershipsFromList(res.items),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

// The user detail screen's read (#176).
//
// UserTeams returns the person AND their memberships in one call, so one query holds both — they are
// one answer, not two that happen to arrive together.
//
// No team in the key: this is an admin screen about a PERSON, and the same user is the same user
// whichever team the admin is currently standing in. `key.users(undefined, …)` records that
// deliberately rather than by omission.
export function useUserTeams(args: { userId: bigint; page: number; pageSize: number }) {
  const { userId, page, pageSize } = args;

  return useQuery({
    queryKey: key.users(undefined, { userId: userId.toString(), page, pageSize }),
    enabled: userId > 0n,
    // A REFUSAL IS ANSWERED ONCE (#133). UserTeams is a root/admin read, and the shared `retry: 1` sent a refused seat's
    // body again a second later — the speed audit's one read twice — holding the refusal back that second. A refusal is
    // an answer, not a blip (useAgentClientDetail); a dropped connection is still asked once more.
    retry: (failures, err) => failures < 1 && !refused(err),
    queryFn: async () => {
      const res = await userClient.userTeams({
        filter: { userId },
        dataRequest: teamAccessRowData(),
        page: { page, limit: pageSize },
      });

      return {
        user: res.user ?? null,
        teams: teamAccessFromList(res.items, res.ids),
        pageInfo: res.pageInfo,
      };
    },
  });
}

/** The server said no — the seat, the token, the id or the question — rather than failing to answer. */
function refused(err: unknown): boolean {
  if (!(err instanceof ConnectError)) return false;

  return [Code.PermissionDenied, Code.Unauthenticated, Code.NotFound, Code.InvalidArgument].includes(err.code);
}

// Deliberately BROAD — every user list, every team's members, and every person's memberships at
// once. A membership write changes a list in one team and a list on one person's page; a rename
// changes a row that may be cached under several filters and pages. Working out the exact set is a
// calculation, and a calculation is something that can be wrong; the domain holds a handful of
// cached pages, so refetching them costs nothing worth optimising for.
// The user PICKER's search (UserSelect).
//
// Two RPCs behind one hook, because the question differs with the scope: inside a team it is "this
// team's members matching q" (UserList), outside it is "anyone" (SearchUser at the root team — Root and
// the Administrator only, picking a new team's Owner). Both are in the key, so the two answers cannot
// share an entry. A list's "who" filter is neither: it is PersonFilterSelect, fed by the list's own service.
//
// Reading through the cache buys two things a hand-rolled search does not have. A transient failure
// RETRIES rather than silently becoming an empty result list — and deleting a character returns to a
// query already answered, so backing up through a search is instant instead of another round trip.
//
// The caller still debounces. That is now about request VOLUME rather than correctness: the cache
// decides which answer belongs on screen, so a late reply for an abandoned prefix cannot land.
//
// `excludeSuspended` is for a picker that GIVES something inside a team (a shop grant): suspended and erased members are
// never offered (a-suspended-user-is-never-picked). The everyone-search leaves them out already.
export function useUserSearch(args: { teamId: bigint | undefined; q: string; excludeSuspended?: boolean }) {
  const { teamId, q, excludeSuspended = false } = args;
  const inTeam = teamId !== undefined && teamId > 0n;

  return useQuery({
    queryKey: key.users(teamId, { search: q, excludeSuspended }),
    ...referenceQuery,
    // SearchUser rejects fewer than 2 characters, so the everyone-search does not ask below that. A TEAM's
    // members are a bounded set and answer with nothing typed (owner, on a shop's access panel: *"select user
    // langsung muncul usernya tanpa ketik dulu"*) — the first page of them, narrowed as letters arrive.
    enabled: inTeam || q.length >= 2,
    queryFn: async () => {
      if (inTeam) {
        const res = await userClient.userList({
          teamId,
          filter: { q, excludeSuspended },
          dataRequest: userListRowData(),
          page: { page: 1, limit: 20 },
        });

        return usersFromList(res.items, res.ids);
      }

      const res = await userClient.searchUser({ q, limit: 10 });

      return res.users;
    },
  });
}

// The ADD MEMBER popup's search (a-member-is-found-in-a-search-popup).
//
// SearchUser, told which team the person is being added to, so the answer also says who is ALREADY
// in it (an-existing-member-gets-change-role). A separate hook from useUserSearch because it is a
// different question with a different answer shape — the picker only needs people.
//
// The server reads the policy in `team_id` (only-member-managers-open-the-search): an Owner or an Admin gets an
// exact match, Root and the Administrator the broad one; suspended accounts never come back.
export function useMemberSearch(args: { teamId: bigint | undefined; q: string }) {
  const { teamId, q } = args;

  return useQuery({
    queryKey: key.users(teamId, { memberSearch: q }),
    ...referenceQuery,
    enabled: q.length >= 2 && teamId !== undefined,
    queryFn: async () => {
      const res = await userClient.searchUser({ q, limit: 10, teamId: teamId! });

      return {
        users: res.users,
        rolesInTeam: new Map<string, Role>(Object.entries(res.rolesInTeam)),
      };
    },
  });
}

// One team's membership history, newest first (every-role-change-is-logged).
export function useTeamMemberLog(args: { teamId: bigint | undefined; page: number; pageSize: number }) {
  const { teamId, page, pageSize } = args;

  return useQuery({
    queryKey: key.users(teamId, { memberLog: true, page, pageSize }),
    ...listQuery,
    enabled: teamId !== undefined && teamId > 0n,
    retry: false,
    queryFn: async () => {
      const res = await userClient.teamMemberLogList({
        teamId: teamId!,
        page: { page, limit: pageSize },
      });

      return {
        entries: logEntriesFromList(res.items, res.ids),
        totalItems: Number(res.pageInfo?.totalItems ?? 0n),
      };
    },
  });
}

export function useInvalidateUsers() {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: ["users"] });
}

// ── Writes (#177) ───────────────────────────────────────────────────────────────────────────────
//
// A mutation DECLARES WHAT IT INVALIDATES, here, beside the query it makes stale. The hook owns the
// CACHE; the component owns the UX (the toast, closing the dialog, showing the error). That is why
// these dialogs no longer take an `onDone` — a write cannot forget to invalidate when invalidating
// is part of what the write IS.
//
// `onSuccess` RETURNS the invalidation promise on purpose — TanStack then awaits it, so the mutation
// is not "settled" until the list behind the dialog has refetched. Dropping the `return` makes the
// dialog close a beat before the row appears, which reads as a write that did not land.
//
// ── What these do NOT invalidate, and why ──
//
// `["teams"]` — nothing here touches it. A team's RECORD (name, code, type, contact, bank) carries
// no membership-derived field: TeamList and TeamDetail would return byte-identical rows after any of
// these writes. The entanglement runs the other way — a team write DOES move the users cache,
// because UserTeams carries the team's resolved name and type. See teams/queries.ts.
//
// The team SWITCHER is the real gap: TeamContext keeps the caller's memberships in its own state,
// outside this cache, so adding or removing the CURRENT USER leaves the switcher showing the old
// set until a reload. No invalidation from here can reach it. That is #178, and it is left alone on
// purpose rather than worked around from in here.

interface SaveUserVars {
  /**
   * Whose profile. OMITTED means the caller's own, which is a genuinely different RPC:
   * UpdateProfile takes no user_id (the subject is the token holder) while UpdateUser is
   * root/admin-only. One RPC meaning both is exactly how the source produced an IDOR, so the split
   * survives into the mutation rather than being flattened into an optional argument the server
   * would have to police.
   */
  userId?: bigint;
  name: string;
  email: string;
  phoneNumber: string;
  /**
   * A new username (the-username-is-editable) — UpdateUser only, never your own profile.
   * ⚠ The server ignores it until the user decisions are built.
   */
  username?: string;
}

export function useSaveUser() {
  const invalidate = useInvalidateUsers();

  return useMutation({
    mutationFn: async ({ userId, username, ...vars }: SaveUserVars) =>
      userId === undefined
        ? await userClient.updateProfile(vars)
        : await userClient.updateUser({ ...vars, userId, username }),
    onSuccess: () => invalidate(),
  });
}

// CreateUser writes the account AND its membership in one transaction, so the new person is a member
// of the scoping team the moment this returns — there is no window in which they exist teamless.
export function useCreateUser() {
  const invalidate = useInvalidateUsers();

  return useMutation({
    mutationFn: (vars: {
      teamId: bigint;
      username: string;
      password: string;
      name: string;
      email: string;
      /** Optional, as the phone is (only-name-and-username-are-required). */
      phoneNumber?: string;
      role: Role;
    }) => userClient.createUser(vars),
    onSuccess: () => invalidate(),
  });
}

export function useSuspendUser() {
  const invalidate = useInvalidateUsers();

  return useMutation({
    mutationFn: (vars: { userId: bigint; suspended: boolean }) => userClient.suspendUser(vars),
    onSuccess: () => invalidate(),
  });
}

// No useDeleteUser: a user is never deleted (a-user-is-never-deleted). A former user is suspended,
// and their personal data is erased on request — the row and the id stay.
export function useEraseUser() {
  const invalidate = useInvalidateUsers();

  return useMutation({
    mutationFn: (vars: { userId: bigint }) => userClient.userErase(vars),
    onSuccess: () => invalidate(),
  });
}

// Add / remove a membership — two hooks over the one RPC, because they are two actions with two
// audiences (a picker dialog, a destructive confirm) and reading `action: { case: "add" }` at the
// call site is how a remove ends up written as an add.
//
// Both invalidate the SAME thing, and it is more than the list you are looking at: the team's member
// list and that person's team list are two cached answers to one fact, and both live under
// `["users"]`.

export function useAddTeamMember() {
  const invalidate = useInvalidateUsers();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; userId: bigint; role: Role }) =>
      userClient.teamUserUpdate({
        teamId: vars.teamId,
        action: { case: "add", value: { userId: vars.userId, role: vars.role } },
      }),
    onSuccess: () => invalidate(),
  });
}

// Change Role is the SAME write as an add — TeamUserUpdate's add overwrites the role of someone already
// in the team (an-existing-member-gets-change-role). A second name, so a call site says which it means.
export const useChangeMemberRole = useAddTeamMember;

export function useRemoveTeamMember() {
  const invalidate = useInvalidateUsers();

  return useMutation({
    mutationFn: (vars: { teamId: bigint; userId: bigint }) =>
      userClient.teamUserUpdate({
        teamId: vars.teamId,
        action: { case: "remove", value: { userId: vars.userId } },
      }),
    onSuccess: () => invalidate(),
  });
}

// A password is not in any list, so this invalidates NOTHING — deliberately, and it is worth the
// line: every other write here refetches, and a reader would otherwise read the absence as an
// oversight. What it changes is invisible to every query in the app (and very visible to the person
// holding the old token).
export function useAdminResetPassword() {
  return useMutation({
    mutationFn: (vars: { userId: bigint; newPassword: string }) =>
      userClient.adminResetPassword(vars),
  });
}
