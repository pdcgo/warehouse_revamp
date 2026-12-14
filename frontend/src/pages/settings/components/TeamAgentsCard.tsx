import { useLayoutEffect, useRef, useState } from "react";
import { personName as nameOfPerson } from "../../../lib/users";
import { Alert, Link, Separator, Skeleton, Stack, Switch, Text } from "@chakra-ui/react";
import { Bot } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { rpcError } from "../../../api/clients";
import { GrowingPager } from "../../../components/chrome/GrowingPager";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../../components/feedback/RefreshOverlay";
import { toaster } from "../../../components/feedback/Toaster";
import { AgentConnectionRow } from "../../../features/agents/AgentConnectionRow";
import { MCP_APP_HREF } from "../../../features/apps/connector";
import {
  useRevokeTeamAgentConnection,
  useSetTeamAgentPolicy,
  useTeamAgentConnections,
  useTeamAgentPolicy,
} from "../../../features/agents/queries";
import { useActors } from "../../../features/users/queries";
import { FoldSection } from "../../../components/chrome/FoldSection";
import { settingsFold } from "./settingsFolds";

const PAGE_SIZE = 10;

export interface TeamAgentsCardProps {
  /** The team whose agents these are — the current team. */
  teamId: bigint;
}

// THE TEAM'S AI AGENTS, for its OWNER (the-owner-decides-who-connects-an-agent). Connecting an agent sends the team's data
// — the buyers' names, phones and addresses included (buyer-data-reaches-the-agent) — to the agent's provider, so it is
// the owner's decision: the owner and admins may connect one, CS and staff only once the switch here is on. Under it,
// every connection reading the team, whoever made it, each revocable.
//
// Shown only to the owner, Root and the Administrator — the policies on the three RPCs it calls (canOverseeTeamAgents).
export function TeamAgentsCard({ teamId }: TeamAgentsCardProps) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);

  const policy = useTeamAgentPolicy({ teamId });
  const setPolicy = useSetTeamAgentPolicy();

  // A SCREEN READER reads the switch's hidden checkbox, not its drawing (backlog #358, as #355 on the profile's push
  // switch). A click ticks that checkbox itself before the write answers, and the switch is controlled: a refused write
  // keeps the drawn value, so nothing redraws it and the checkbox kept the click ("checked" under a switch drawn off).
  // After every render it is put back to what is drawn.
  const drawnOn = policy.data ?? false;
  const switchInput = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const input = switchInput.current;
    if (input && input.checked !== drawnOn) {
      input.checked = drawnOn;
    }
  });

  const query = useTeamAgentConnections({ teamId, page, pageSize: PAGE_SIZE });
  const revoke = useRevokeTeamAgentConnection();

  const connections = query.data?.connections ?? [];
  // Who connected each — read live by id, as every history names its people (useActors).
  const people = useActors(connections.map((c) => c.userId));

  function personName(userId: bigint): string {
    const person = people.data?.get(userId.toString());

    return t("agents.team.connectedBy", { name: nameOfPerson(person, `#${userId}`) });
  }

  async function flip(membersMayConnect: boolean) {
    try {
      await setPolicy.mutateAsync({ teamId, membersMayConnect });
      toaster.create({
        type: "success",
        title: membersMayConnect ? t("agents.team.membersOn") : t("agents.team.membersOff"),
      });
    } catch (err) {
      toaster.create({ type: "error", title: t("agents.team.policyFailed"), description: rpcError(err) });
    }
  }

  return (
    <FoldSection {...settingsFold("agents")} icon={Bot} title={t("agents.title")} testId="settings-agents">
      <Stack gap="card">
        <Text color="fg.muted" fontSize="xs">
          {t("agents.team.hint")}
          {/* Cara menghubungkan — the Agen AI (MCP) app's page, found by its key (`/apps/mcp`), so Settings reads nothing
              more to draw it (the-mcp-is-a-built-in-app, *Settings*). */}{" "}
          <Link asChild colorPalette="brand" color="colorPalette.fg" fontWeight="bold" data-testid="settings-agents-connect-link">
            <RouterLink to={MCP_APP_HREF}>{t("apps.connector.settingsLink")}</RouterLink>
          </Link>
        </Text>

        {policy.isPending ? (
          <Skeleton h="6" w="60%" />
        ) : policy.isError ? (
          <Alert.Root status="error" data-testid="settings-agents-policy-error">
            <Alert.Indicator />
            <Alert.Title>{rpcError(policy.error)}</Alert.Title>
          </Alert.Root>
        ) : (
          <Switch.Root
            checked={policy.data}
            disabled={setPolicy.isPending}
            onCheckedChange={(e) => void flip(!!e.checked)}
            data-testid="settings-agents-members"
          >
            <Switch.HiddenInput ref={switchInput} />
            <Switch.Control />
            <Switch.Label>{t("agents.team.membersMayConnect")}</Switch.Label>
          </Switch.Root>
        )}

        <Separator />

        <Stack gap="1">
          <Text fontSize="sm" fontWeight="bold">
            {t("agents.team.listTitle")}
          </Text>
          <Text color="fg.muted" fontSize="xs">
            {t("agents.team.listHint")}
          </Text>
        </Stack>

        {query.isPending ? (
          <ListSkeleton rows={2} />
        ) : query.isError ? (
          <Alert.Root status="error" data-testid="settings-agents-error">
            <Alert.Indicator />
            <Alert.Title>{rpcError(query.error)}</Alert.Title>
          </Alert.Root>
        ) : connections.length === 0 ? (
          <EmptyHint
            size="sm"
            icon={Bot}
            title={t("agents.team.emptyTitle")}
            description={t("agents.team.emptyHint")}
            testId="settings-agents-empty"
          />
        ) : (
          <RefreshOverlay busy={query.isFetching && !query.isPending}>
            <Stack gap="0" separator={<Separator />}>
              {connections.map((connection) => (
                <AgentConnectionRow
                  key={connection.id.toString()}
                  connection={connection}
                  context={personName(connection.userId)}
                  revoke={async () => {
                    await revoke.mutateAsync({ teamId, connectionId: connection.id });
                  }}
                />
              ))}
            </Stack>
          </RefreshOverlay>
        )}

        {!query.isPending && !query.isError && (
          <GrowingPager
            page={page}
            onPageChange={setPage}
            hasNext={query.isPlaceholderData ? undefined : query.data?.hasNext}
            resetKey={teamId.toString()}
            pageSize={PAGE_SIZE}
            testId="settings-agents-pager"
          />
        )}
      </Stack>
    </FoldSection>
  );
}
