import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  Badge,
  Box,
  HStack,
  Input,
  NativeSelect,
  Spinner,
  Stack,
  Table,
  Text,
} from "@chakra-ui/react";
import { Eraser, Eye, KeyRound, Pause, Pencil, Play, UserCog, UserMinus } from "lucide-react";
import { rpcError } from "../../../api/clients";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import type { User } from "../../../gen/warehouse/user/v1/user_pb";
import { useAuth } from "../../../features/auth/AuthContext";
import { canWrite, useTeam } from "../../../features/team/TeamContext";
import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { RefreshOverlay } from "../../../components/feedback/RefreshOverlay";
import { UserItem } from "../../../components/entity/UserItem";
import { formerUserId } from "../../../lib/users";
import { idCodec, textCodec, useUrlState } from "../../../lib/urlState";
import { Pagination } from "../../../components/chrome/Pagination";
import { RowMenu, RowMenuButton, RowMenuDots, type RowMenuItem } from "../../../components/chrome/RowMenu";
import { useIsMobile } from "../../../layouts/shell";
import { toaster } from "../../../components/feedback/Toaster";
import {
  canEraseUser,
  canManageMember,
  canSuspendUser,
  grantableRoles,
  isGlobalAdmin,
  roleLabel,
} from "../../../lib/roles";
import { useTeams } from "../../../features/teams/queries";
import { EditUserDialog } from "./EditUserDialog";
import { AdminResetPasswordDialog } from "./AdminResetPasswordDialog";
import { ChangeRoleDialog } from "./ChangeRoleDialog";
import { useEraseUser, useRemoveTeamMember, useSuspendUser, useUsers } from "../../../features/users/queries";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// UsersTable is the one user-management surface, used by both faces of the Users page (#58):
//
//  - mode="team": manage the members of ONE team (the current team). Offers Change Role and
//    Remove-from-team. It is the "My Team User" tab; the team's history is the tab beside it.
//  - mode="all": manage EVERY user across EVERY team (Root and the Administrator only). A team filter
//    narrows the list; team_id = 0 means everyone (the root scope).
//
// Suspend and Erase are ACCOUNT actions, not membership ones — offered in either mode, to Root and the
// Administrator only.
//
// WHAT EACH ROW OFFERS is decided by lib/roles.ts from the caller's role and the person's
// (docs/business/user/context_decision.md) — never by "is the caller a global admin" alone:
//
//   Change Role, Remove   → only someone whose role is BELOW yours, never yourself (change-role-only-below-your-own)
//   Suspend, Restore      → Root and the Administrator, never sideways (only-root-and-the-administrator-suspend)
//   Erase                 → a suspended account, by those who may suspend it (erase-keeps-the-row)
//   Delete                → gone: a user is never deleted (a-user-is-never-deleted)
//
// Only one of the two modes is ever mounted at a time (the tabs use lazyMount + unmountOnExit), so the
// shared `user-*` testids never collide.
export function UsersTable({ mode }: { mode: "team" | "all" }) {
  const { t } = useTranslation();
  const { identity } = useAuth();
  const { current } = useTeam();
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  // The detail page reads UserTeams (Root and the Administrator only), so only they get the link.
  const globalAdmin = isGlobalAdmin(current?.role);

  // mode="all" carries a team filter (0 = all teams); mode="team" is pinned to the current team.
  //
  // `undefined` in team mode is NOT the same as 0: 0 means "every user in the system", so falling
  // back to it while TeamProvider is still resolving would fire a root-scoped read on behalf of
  // someone who may not be an admin. Undefined simply means "not known yet", and the query waits.
  //
  // THE SEARCH AND THE TEAM FILTER LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back from a person,
  // opens the same narrowed list. `team` is the All User filter's alone — team mode ignores it. The page stays on screen.
  const [filterTeamId, setFilterTeamId] = useUrlState("team", 0n, idCodec);
  const teamId = mode === "all" ? filterTeamId : current?.teamId;

  const [q, setQ] = useUrlState("q", "", textCodec);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Which row action is open, and for which user. The row's actions live behind one overflow menu;
  // picking an item sets this, and the matching dialog (rendered once, below) opens from it.
  const [dialog, setDialog] = useState<
    { kind: "edit" | "reset" | "remove" | "suspend" | "changeRole" | "erase"; user: User } | null
  >(null);

  const query = useUsers({ teamId, q, page, pageSize });

  // The team-filter options (all mode only). A failure is non-fatal — `?? []` leaves "All teams" as
  // the sole choice, which still lists everyone, exactly as the old swallowed catch did.
  const teamsQuery = useTeams({ page: 1, pageSize: 200, enabled: mode === "all", reference: true });
  const teams = teamsQuery.data?.teams ?? [];

  // The type of the team the list is scoped to — it decides how a role reads (the admin team borrows
  // the selling team's two roles until they are renamed) and which roles the caller may give.
  const scopedTeamType =
    mode === "team"
      ? current?.teamType
      : filterTeamId === 0n
        ? TeamType.ROOT
        : teams.find((team) => team.id === filterTeamId)?.type;

  // What the caller may give in this team. Change Role is offered only when it leaves something to pick:
  // a team has ONE role below Admin, so an Admin may add and remove Staff but never change their role.
  const grantable = grantableRoles(scopedTeamType, current?.role);

  const suspendUser = useSuspendUser();
  const eraseUser = useEraseUser();
  const removeMember = useRemoveTeamMember();

  const users = query.data?.users ?? [];
  const memberships = query.data?.memberships;
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending && teamId !== undefined;
  // Always-fresh: this list refetches on every mount, tab and page change. `listQuery` keeps the rows
  // already on screen while it does, and RefreshOverlay says a newer answer is coming. `isPending` is
  // excluded — a first load has nothing to keep and shows the spinner instead.
  const refreshing = query.isFetching && !query.isPending;
  const error = query.isError ? rpcError(query.error) : "";

  function roleOf(user: User): Role | undefined {
    return memberships?.get(user.id.toString())?.role;
  }

  // An account's ROOT-TEAM role — what decides who may suspend it. Known only when the list IS the
  // root team's: the all-users view over every team, or the team view while the root team is current.
  // Anywhere else it reads as "no platform role", and the server refuses a Root or an Administrator.
  function platformRoleOf(user: User): Role | undefined {
    return scopedTeamType === TeamType.ROOT ? roleOf(user) : undefined;
  }

  // All of these are reached through ConfirmDialog, which AWAITS its onConfirm to hold the button in
  // its loading state. That is why they use `mutateAsync` rather than `mutate`: the fire-and-forget
  // form resolves instantly and the dialog would close over an in-flight write. mutateAsync REJECTS
  // on failure, so the catch is what produces the error toast.
  async function suspend(user: User, suspended: boolean) {
    try {
      await suspendUser.mutateAsync({ userId: user.id, suspended });

      toaster.create({
        type: "success",
        title: suspended
          ? t("users.toast.userSuspended", { username: user.username })
          : t("users.toast.userRestored", { username: user.username }),
        // Worth saying: suspension is not "they cannot log in next time" — it cuts their current
        // session off on the very next request.
        description: suspended ? t("users.toast.suspendedDescription") : undefined,
      });
    } catch (err) {
      toaster.create({ type: "error", title: t("users.toast.suspendFailed"), description: rpcError(err) });
    }
  }

  async function erase(user: User) {
    try {
      await eraseUser.mutateAsync({ userId: user.id });
      toaster.create({ type: "success", title: t("users.toast.userErased", { id: user.id.toString() }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("users.toast.eraseFailed"), description: rpcError(err) });
    }
  }

  async function removeFromTeam(user: User) {
    try {
      await removeMember.mutateAsync({ teamId: current?.teamId ?? 0n, userId: user.id });

      toaster.create({ type: "success", title: t("users.toast.removedFromTeam", { username: user.username }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("users.toast.removeFailed"), description: rpcError(err) });
    }
  }

  return (
    <Stack gap="section">
      <RefreshOverlay busy={refreshing}>
        <Stack gap="section">
          <HStack gap="card">
            <Input
              maxW="sm"
              placeholder={t("users.searchPlaceholder")}
              value={q}
              data-testid="user-search"
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />

            {mode === "all" && (
              <NativeSelect.Root maxW="xs">
                <NativeSelect.Field
                  value={filterTeamId.toString()}
                  data-testid="users-team-filter"
                  onChange={(e) => {
                    setFilterTeamId(BigInt(e.target.value));
                    setPage(1);
                  }}
                >
                  <option value="0">{t("users.allTeams")}</option>
                  {teams.map((team) => (
                    <option key={team.id.toString()} value={team.id.toString()}>
                      {team.name || `Team #${team.id}`}
                    </option>
                  ))}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            )}
          </HStack>

          {error && (
            <Text color="error.fg" data-testid="users-error">
              {error}
            </Text>
          )}

          {loading ? (
            <Spinner colorPalette="brand" />
          ) : (
            <Table.Root size="sm" data-testid="users-table">
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader>{t("users.table.user")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("users.table.role")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("users.table.email")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("users.table.status")}</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">{t("users.table.actions")}</Table.ColumnHeader>
                </Table.Row>
              </Table.Header>

              <Table.Body>
                {users.map((user) => {
                  const isSelf = identity?.identityId === user.id;
                  const role = roleOf(user);

                  const manageable =
                    mode === "team" &&
                    canManageMember({ caller: current?.role, teamType: scopedTeamType, target: role, isSelf });

                  const roleChangeable = manageable && grantable.some((r) => r !== role);

                  // An erased account is final (an-erased-account-is-final): no edit, no password, no restore. It can
                  // still be taken out of a team, and erased again — which retries deleting its photos if that failed
                  // (erase-deletes-the-photo-file).
                  const former = formerUserId(user) !== undefined;

                  const platformRole = platformRoleOf(user);
                  const suspendable =
                    !former && canSuspendUser({ caller: current?.role, target: platformRole, isSelf });
                  const erasable = canEraseUser({
                    caller: current?.role,
                    target: platformRole,
                    isSelf,
                    suspended: user.isSuspended,
                  });

                  // THE ROW'S MENU (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, #208): a member has
                  // no status step, so the row keeps no button — every act is in the menu, opened by the row's ⋯ in its
                  // Actions column: a dropdown on a desktop, a bottom sheet on a phone (where this table stays a table).
                  // The corrections first, then the risky ones in red after a rule: Remove from Team, Suspend, Erase.
                  // Every one is a write — none while the admin team monitors the team.
                  const offered: (RowMenuItem | false)[] = !canWrite(current)
                    ? []
                    : [
                        !former && { id: "edit", label: t("users.action.edit"), icon: Pencil, testId: `edit-${user.username}`, onSelect: () => setDialog({ kind: "edit", user }) },
                        globalAdmin && {
                          id: "details",
                          label: t("users.action.details"),
                          icon: Eye,
                          testId: `details-${user.username}`,
                          onSelect: () => navigate(`/users/${user.id}`),
                        },
                        roleChangeable && {
                          id: "changeRole",
                          label: t("users.action.changeRole"),
                          icon: UserCog,
                          testId: `change-role-${user.username}`,
                          onSelect: () => setDialog({ kind: "changeRole", user }),
                        },
                        manageable && {
                          id: "remove",
                          label: t("users.action.removeFromTeam"),
                          icon: UserMinus,
                          testId: `remove-${user.username}`,
                          danger: true,
                          onSelect: () => setDialog({ kind: "remove", user }),
                        },
                        // An admin sets a password without knowing the old one — exactly the situation when someone
                        // is locked out.
                        globalAdmin &&
                          !isSelf &&
                          !former && {
                            id: "reset",
                            label: t("users.action.resetPassword"),
                            icon: KeyRound,
                            testId: `reset-password-${user.username}`,
                            onSelect: () => setDialog({ kind: "reset", user }),
                          },
                        // Suspending is risky; restoring a suspended account is not.
                        suspendable && {
                          id: "suspend",
                          label: user.isSuspended ? t("users.action.restore") : t("users.action.suspend"),
                          icon: user.isSuspended ? Play : Pause,
                          testId: `suspend-${user.username}`,
                          danger: !user.isSuspended,
                          onSelect: () => setDialog({ kind: "suspend", user }),
                        },
                        erasable && {
                          id: "erase",
                          label: t("users.action.erase"),
                          icon: Eraser,
                          testId: `erase-${user.username}`,
                          danger: true,
                          onSelect: () => setDialog({ kind: "erase", user }),
                        },
                      ];
                  const items = offered.filter((item): item is RowMenuItem => item !== false);
                  const menuTitle = t("users.rowMenuTitle", { username: user.username });

                  return (
                    <RowMenu key={user.id.toString()} title={menuTitle} items={isMobile ? [] : items} testId={`user-row-menu-${user.username}`}>
                    <Table.Row data-testid={`user-row-${user.username}`}>
                        <Table.Cell>
                          {globalAdmin ? (
                            <Box
                              cursor="pointer"
                              data-testid={`open-user-${user.username}`}
                              onClick={() => navigate(`/users/${user.id}`)}
                            >
                              <UserItem user={user} />
                            </Box>
                          ) : (
                            <UserItem user={user} />
                          )}
                        </Table.Cell>
                        <Table.Cell data-testid={`role-${user.username}`}>
                          {role !== undefined && role !== Role.UNSPECIFIED ? roleLabel(role, scopedTeamType) : "—"}
                        </Table.Cell>
                        <Table.Cell>{user.email}</Table.Cell>
                        <Table.Cell>
                          {former ? (
                            <Badge colorPalette="gray" data-testid={`erased-${user.username}`}>
                              {t("users.status.erased")}
                            </Badge>
                          ) : user.isSuspended ? (
                            <Badge colorPalette="error" data-testid={`suspended-${user.username}`}>
                              {t("users.status.suspended")}
                            </Badge>
                          ) : (
                            <Badge colorPalette="success">{t("users.status.active")}</Badge>
                          )}
                        </Table.Cell>

                        {/* The row's ⋯: the menu under it on a desktop (a right-click is the browser's own), a sheet on a phone. */}
                        <Table.Cell textAlign="end">
                          {isMobile ? (
                            <RowMenuButton
                              title={menuTitle}
                              items={items}
                              label={t("users.table.actions")}
                              testId={`row-actions-${user.username}`}
                              menuTestId={`user-row-menu-${user.username}`}
                            />
                          ) : (
                            <RowMenuDots label={t("users.table.actions")} testId={`row-actions-${user.username}`} />
                          )}
                        </Table.Cell>
                      </Table.Row>
                    </RowMenu>
                  );
                })}
              </Table.Body>
            </Table.Root>
          )}

          {!loading && users.length === 0 && !error && (
            <Text color="fg.muted" data-testid="users-empty">
              {t("users.empty")}
            </Text>
          )}

          {!loading && (
            <Pagination
              count={totalItems}
              pageSize={pageSize}
              page={page}
              onPageChange={setPage}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
            />
          )}
        </Stack>
      </RefreshOverlay>

      {/* One instance of each dialog, driven by the row menu's selection above. */}
      {dialog?.kind === "edit" && (
        <EditUserDialog
          key={dialog.user.id.toString()}
          user={dialog.user}
          open
          onOpenChange={(o) => {
            if (!o) setDialog(null);
          }}
        />
      )}

      {dialog?.kind === "reset" && (
        <AdminResetPasswordDialog
          key={dialog.user.id.toString()}
          user={dialog.user}
          open
          onOpenChange={(o) => {
            if (!o) setDialog(null);
          }}
        />
      )}

      {dialog?.kind === "changeRole" && current && (
        <ChangeRoleDialog
          key={dialog.user.id.toString()}
          user={dialog.user}
          teamId={current.teamId}
          teamType={scopedTeamType}
          currentRole={roleOf(dialog.user)}
          onOpenChange={(o) => {
            if (!o) setDialog(null);
          }}
        />
      )}

      {dialog?.kind === "remove" && (
        <ConfirmDialog
          open
          onOpenChange={(o) => {
            if (!o) setDialog(null);
          }}
          title={t("users.confirm.removeFromTeam.title")}
          message={t("users.confirm.removeFromTeam.message", {
            username: dialog.user.username,
            team: current?.teamName || t("users.thisTeam"),
          })}
          confirmLabel={t("users.confirm.removeFromTeam.confirm")}
          onConfirm={() => removeFromTeam(dialog.user)}
        />
      )}

      {dialog?.kind === "suspend" && (
        <ConfirmDialog
          open
          onOpenChange={(o) => {
            if (!o) setDialog(null);
          }}
          title={dialog.user.isSuspended ? t("users.confirm.restore.title") : t("users.confirm.suspend.title")}
          message={
            dialog.user.isSuspended
              ? t("users.confirm.restore.message", { username: dialog.user.username })
              : t("users.confirm.suspend.message", { username: dialog.user.username })
          }
          confirmLabel={dialog.user.isSuspended ? t("users.action.restore") : t("users.action.suspend")}
          destructive={!dialog.user.isSuspended}
          onConfirm={() => suspend(dialog.user, !dialog.user.isSuspended)}
        />
      )}

      {dialog?.kind === "erase" && (
        <ConfirmDialog
          open
          onOpenChange={(o) => {
            if (!o) setDialog(null);
          }}
          title={t("users.confirm.erase.title")}
          message={t("users.confirm.erase.message", {
            username: dialog.user.username,
            id: dialog.user.id.toString(),
          })}
          confirmLabel={t("users.action.erase")}
          onConfirm={() => erase(dialog.user)}
        />
      )}
    </Stack>
  );
}
