import { useState } from "react";
import { Alert, Separator, Stack, Text } from "@chakra-ui/react";
import { Bot } from "lucide-react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../api/clients";
import { Section } from "../../../components/chrome/DetailSection";
import { GrowingPager } from "../../../components/chrome/GrowingPager";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../../components/feedback/RefreshOverlay";
import { AgentConnectionRow } from "../../../features/agents/AgentConnectionRow";
import { useMyAgentConnections, useRevokeAgentConnection } from "../../../features/agents/queries";
import { useTeamsByIds } from "../../../features/teams/queries";

const PAGE_SIZE = 10;

// AGEN SAYA — the person's own agents, on the Agen AI (MCP) app's page (the-mcp-is-a-built-in-app, *its detail page*:
// *"Agen saya — Profile's list moved whole (each agent, the team it reads, Semua tim for Root's, Revoke, its empty and
// error states)"*). Profile's Agen AI list moved here whole (#367 took it off /profile) — the hint, the rows
// (AgentConnectionRow: the team each reads, *Semua tim* for Root's every-team one, Revoke asking first), ten a page —
// drawn as a section card of the app's page instead of a fold of Profile. Its *how to connect* part is NOT here: the
// page's Hubungkan Agen card holds the URL and Salin.
//
// `mayConnect`: whether this person may connect one — the empty list then points at the URL; CS and staff while the
// team's switch is off get no such hint (the card above already says why).
//
// Test ids: app-detail-agents (section), app-detail-agents-error, app-detail-agents-empty, app-detail-agents-pager; each
// row's own `agent-connection-<id>` / `agent-revoke-<id>`.
export function MyAgentsSection({ mayConnect }: { mayConnect: boolean }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);

  const query = useMyAgentConnections({ page, pageSize: PAGE_SIZE });
  const revoke = useRevokeAgentConnection();

  const connections = query.data?.connections ?? [];
  // Named the way every screen names a team it holds only the id of — one TeamByIds for the page, never one per row.
  const teams = useTeamsByIds({ ids: connections.map((c) => c.teamId) });

  function teamName(teamId: bigint): string {
    if (teamId === 0n) return t("agents.connect.everyTeam");

    return teams.data?.[teamId.toString()]?.name ?? t("agents.row.teamNumber", { id: teamId.toString() });
  }

  return (
    <Section icon={Bot} title={t("apps.connector.agentsTitle")} testId="app-detail-agents">
      <Stack gap="card">
        <Text color="fg.muted" fontSize="sm">
          {t("agents.profile.hint")}
        </Text>

        {query.isPending ? (
          <ListSkeleton rows={2} />
        ) : query.isError ? (
          <Alert.Root status="error" data-testid="app-detail-agents-error">
            <Alert.Indicator />
            <Alert.Title>{rpcError(query.error)}</Alert.Title>
          </Alert.Root>
        ) : connections.length === 0 ? (
          <EmptyHint
            size="sm"
            icon={Bot}
            title={t("agents.profile.emptyTitle")}
            description={mayConnect ? t("apps.connector.agentsEmptyHint") : undefined}
            testId="app-detail-agents-empty"
          />
        ) : (
          <RefreshOverlay busy={query.isFetching && !query.isPending}>
            <Stack gap="0" separator={<Separator />}>
              {connections.map((connection) => (
                <AgentConnectionRow
                  key={connection.id.toString()}
                  connection={connection}
                  context={teamName(connection.teamId)}
                  revoke={async () => {
                    await revoke.mutateAsync(connection.id);
                  }}
                />
              ))}
            </Stack>
          </RefreshOverlay>
        )}

        {/* A section card's list: page 1 holding every agent, the pager steps aside (a-section-cards-pager-steps-aside-when-
            it-fits) — Profile's page-level fold kept it on screen; on the app's page it is a section card's. */}
        {!query.isPending && !query.isError && !(page === 1 && query.data?.hasNext === false) && (
          <GrowingPager
            page={page}
            onPageChange={setPage}
            hasNext={query.isPlaceholderData ? undefined : query.data?.hasNext}
            resetKey="mine"
            pageSize={PAGE_SIZE}
            testId="app-detail-agents-pager"
          />
        )}
      </Stack>
    </Section>
  );
}
