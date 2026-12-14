import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Badge,
  Box,
  HStack,
  Icon,
  IconButton,
  Menu,
  Portal,
  Spinner,
  Stack,
  Table,
  Text,
} from "@chakra-ui/react";
import { Eye, MoreHorizontal, Pencil, Phone, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { rpcError } from "../../../api/clients";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import type { Team } from "../../../gen/warehouse/team/v1/team_pb";
import { useTeamsWithReturnWarehouse } from "../../../features/orders/queries";
import { useTeam } from "../../../features/team/TeamContext";
import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { RefreshOverlay } from "../../../components/feedback/RefreshOverlay";
import { TeamItem } from "../../../components/entity/TeamItem";
import { toaster } from "../../../components/feedback/Toaster";
import { ClosingMenuLetsGoOfTheFocus } from "../../../components/chrome/RowMenu";
import { isGlobalAdmin } from "../../../lib/roles";
import { EditTeamDialog } from "../../../features/teams/EditTeamDialog";
import { TeamInfoDialog } from "./TeamInfoDialog";
import { useDeleteTeam, useTeams } from "../../../features/teams/queries";
import { TeamMarkBadges } from "../../../features/teams/TeamMarkBadges";
import { canMarkTeam, useTeamMarkActions } from "../../../features/teams/teamMarks";

const ROOT_TEAM_ID = 1n;

// TeamTable is the shared team list used by every tab of the Teams page (#59). Filtered by
// `teamType` (undefined = all types). For warehouse teams, `editAsPage` sends Edit to the
// dedicated warehouse edit page (it carries the weekly hours); every other type edits in a dialog.
export function TeamTable({
  teamType,
  editAsPage = false,
}: {
  teamType?: TeamType;
  editAsPage?: boolean;
}) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const navigate = useNavigate();

  // The list, and the delete that makes it stale. The `reloadSignal` prop this component used to
  // take is gone (#177): the page bumped a counter after creating a team, which meant the table
  // only refreshed when the write happened somewhere that remembered to bump it. The write now
  // invalidates the query itself, so every reader of this list updates — including the OTHER tabs'
  // copies of it, which the counter never reached.
  const query = useTeams({ teamType, page: 1, pageSize: 50 });
  const deleteTeam = useDeleteTeam();

  const teams = query.data?.teams ?? [];
  const loading = query.isPending;
  // Always-fresh: this list refetches on every mount, tab and page change. `listQuery` keeps the rows
  // already on screen while it does, and RefreshOverlay says a newer answer is coming. `isPending` is
  // excluded — a first load has nothing to keep and shows the spinner instead.
  const refreshing = query.isFetching && !query.isPending;
  const error = query.isError ? rpcError(query.error) : "";

  const [dialog, setDialog] = useState<{ kind: "info" | "edit" | "delete"; team: Team } | null>(null);

  // Create/delete are root/admin (backend: TeamCreate/TeamDelete are [ROOT, ADMIN]). The backend
  // is the real gate; this only decides what the UI offers.
  const admin = isGlobalAdmin(current?.role);

  // PRIORITAS AND RISET (an-administrator-marks-a-team-prioritas, a-research-team-marks-its-research-products) — Root
  // and the Administrator mark a SELLING team from its ⋯ (after Edit, before Delete); every row shows the marks it has
  // as badges beside the team. No confirm: the same item undoes it (teamMarks.ts).
  const markActions = useTeamMarkActions();

  // WHICH SELLING TEAMS HAVE NO RETURN WAREHOUSE (root-sees-which-teams-have-no-return-warehouse). Each team sets
  // its own (each-team-sets-its-own-return-warehouse), and order create starts refusing a team without one only
  // once none is left — this mark is how root sees that moment. Root and the Administrator only: the read is
  // unscoped. Nothing is marked until the answer is in, so a slow read never flashes a badge on a team that has one.
  const sellingIds = teams.filter((team) => team.type === TeamType.SELLING).map((team) => team.id);
  const withReturn = useTeamsWithReturnWarehouse({ teamIds: sellingIds, enabled: admin });

  // `mutateAsync`, not `mutate`, because ConfirmDialog AWAITS its onConfirm to hold the button in
  // its loading state — a fire-and-forget `mutate` would resolve instantly and the dialog would
  // close while the delete was still in flight. mutateAsync REJECTS on failure, so the catch is not
  // optional here the way it would be with mutate's onError.
  async function remove(team: Team) {
    try {
      await deleteTeam.mutateAsync({ teamId: team.id });
      toaster.create({ type: "success", title: t("teams.teamDeleted", { name: team.name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("teams.deleteFailed"), description: rpcError(err) });
    }
  }

  return (
    <RefreshOverlay busy={refreshing}>
      <Stack gap="section">
        {error && (
          <Text color="error.fg" data-testid="teams-error">
            {error}
          </Text>
        )}

        {loading ? (
          <Spinner colorPalette="brand" />
        ) : (
          <Table.Root size="sm" data-testid="teams-table">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t("teams.name")}</Table.ColumnHeader>
                <Table.ColumnHeader>{t("teams.code")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("teams.actions")}</Table.ColumnHeader>
              </Table.Row>
            </Table.Header>

            <Table.Body>
              {teams.map((team) => {
                const isRoot = team.id === ROOT_TEAM_ID;

                return (
                  <Table.Row key={team.id.toString()} data-testid={`team-row-${team.teamCode}`}>
                    <Table.Cell>
                      <HStack gap="2">
                        <Box
                          cursor="pointer"
                          data-testid={`open-team-${team.teamCode}`}
                          onClick={() => navigate(`/teams/${team.id}`)}
                        >
                          <TeamItem
                            team={{
                              teamName: team.name,
                              teamType: team.type,
                              teamId: team.id,
                              imageUrl: team.imageUrl,
                            }}
                          />
                        </Box>
                        {/* The team's marks first, then the no-return-warehouse mark — one group that WRAPS, so on a phone
                            the badges stack beside the name instead of pushing the table past the screen. */}
                        <HStack gap="1.5" flexWrap="wrap">
                          <TeamMarkBadges team={team} />
                          {withReturn.data && team.type === TeamType.SELLING && !withReturn.data.has(team.id) && (
                            <Badge colorPalette="warning" size="sm" data-testid={`team-no-return-${team.teamCode}`}>
                              {t("teams.noReturnWarehouse")}
                            </Badge>
                          )}
                        </HStack>
                      </HStack>
                    </Table.Cell>
                    <Table.Cell>{team.teamCode}</Table.Cell>

                    <Table.Cell textAlign="end">
                      {/* Closing, the ⋯ menu lets go of the focus — a dialog an item opens gives it back to the ⋯ (#246). */}
                      <ClosingMenuLetsGoOfTheFocus>
                        {(letGo) => (
                          <Menu.Root onOpenChange={letGo.onOpenChange}>
                            <Menu.Trigger asChild>
                              <IconButton
                                size="xs"
                                variant="ghost"
                                aria-label="Actions"
                                data-testid={`row-actions-team-${team.teamCode}`}
                              >
                                <Icon as={MoreHorizontal} boxSize="4" />
                              </IconButton>
                            </Menu.Trigger>

                            <Portal>
                              <Menu.Positioner>
                                <Menu.Content ref={letGo.contentRef}>
                                  <Menu.Item
                                    value="detail"
                                    data-testid={`detail-team-${team.teamCode}`}
                                    onClick={() => navigate(`/teams/${team.id}`)}
                                  >
                                    <Icon as={Eye} boxSize="4" />
                                    {t("teams.detailsAction")}
                                  </Menu.Item>

                                  <Menu.Item
                                    value="info"
                                    data-testid={`info-team-${team.teamCode}`}
                                    onClick={() => setDialog({ kind: "info", team })}
                                  >
                                    <Icon as={Phone} boxSize="4" />
                                    {t("teams.contactInfo")}
                                  </Menu.Item>

                                  {admin && (
                                    <>
                                      <Menu.Item
                                        value="edit"
                                        data-testid={`edit-team-${team.teamCode}`}
                                        onClick={() =>
                                          editAsPage
                                            ? navigate(`/teams/${team.id}/edit`)
                                            : setDialog({ kind: "edit", team })
                                        }
                                      >
                                        <Icon as={Pencil} boxSize="4" />
                                        {t("teams.edit")}
                                      </Menu.Item>

                                      {canMarkTeam(current?.role, team) &&
                                        markActions(team).map((action) => (
                                          <Menu.Item
                                            key={action.mark}
                                            value={action.mark}
                                            data-testid={action.testId}
                                            data-on={String(action.on)}
                                            onClick={action.run}
                                          >
                                            <Icon as={action.icon} boxSize="4" />
                                            {action.label}
                                          </Menu.Item>
                                        ))}

                                      {!isRoot && (
                                        <Menu.Item
                                          value="delete"
                                          color="fg.error"
                                          data-testid={`delete-team-${team.teamCode}`}
                                          onClick={() => setDialog({ kind: "delete", team })}
                                        >
                                          <Icon as={Trash2} boxSize="4" />
                                          {t("teams.delete")}
                                        </Menu.Item>
                                      )}
                                    </>
                                  )}
                                </Menu.Content>
                              </Menu.Positioner>
                            </Portal>
                          </Menu.Root>
                        )}
                      </ClosingMenuLetsGoOfTheFocus>
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table.Root>
        )}

        {dialog?.kind === "info" && (
          <TeamInfoDialog
            key={dialog.team.id.toString()}
            team={dialog.team}
            open
            onOpenChange={(o) => {
              if (!o) setDialog(null);
            }}
          />
        )}

        {dialog?.kind === "edit" && (
          <EditTeamDialog
            key={dialog.team.id.toString()}
            team={dialog.team}
            open
            onOpenChange={(o) => {
              if (!o) setDialog(null);
            }}
          />
        )}

        {dialog?.kind === "delete" && (
          <ConfirmDialog
            open
            onOpenChange={(o) => {
              if (!o) setDialog(null);
            }}
            title={t("teams.deleteTeamTitle")}
            message={t("teams.deleteTeamConfirm", { name: dialog.team.name })}
            confirmLabel={t("teams.delete")}
            onConfirm={() => remove(dialog.team)}
          />
        )}
      </Stack>
    </RefreshOverlay>
  );
}
