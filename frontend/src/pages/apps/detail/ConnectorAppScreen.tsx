import { useState } from "react";

import { useTeamAgentPolicy } from "../../../features/agents/queries";
import { connectUrlFor } from "../../../features/apps/connector";
import { useTeam } from "../../../features/team/TeamContext";
import type { App } from "../../../gen/warehouse/app/v1/app_pb";
import { useIsMobile } from "../../../layouts/shell";
import { connectNeedsOwnersConsent } from "../../../lib/roles";
import { useAppsActions } from "../actions";
import { canManageApps } from "../appsAccess";
import { AppFormDialog } from "../components/AppFormDialog";
import { AppDetailPage } from "./AppDetailPage";
import { ConnectCard } from "./ConnectCard";
import { MyAgentsSection } from "./MyAgentsSection";

/** Where the page goes back to — Aplikasi. */
const APPS_HREF = "/apps";

// THE AGEN AI (MCP) APP'S PAGE (the-mcp-is-a-built-in-app, *its detail page*; drawn as the-mcp-app-prototype-is-accepted)
// — the page of a built-in connector. AppPage (detail/index.tsx) mounts it in place of an uploaded app's page once AppGet
// answers an app whose `kind` is CONNECTOR, and hands it that answer. AppDetailPage's header (the Bot glyph on its tile
// while Root has given it no icon), then
//
//   Hubungkan Agen  the MCP URL and Salin (ConnectCard) — or, for CS and staff while the team's switch is off, the
//                   decision's line in their place (*someone who may not connect*): the switch is read the way the connect
//                   page reads it (useTeamAgentPolicy, only for the roles that need the owner's consent)
//   Agen saya       the person's own agents, moved whole from Profile (MyAgentsSection)
//   Cara pakai      the guide the migration wrote, Root edits it as any app's
//
// Root in the root team gets Ubah alone — name, description, icon, guide, ticks — through the same AppFormDialog, its
// icon picker showing the glyph where the letter would be (*what Root may change*). No version, no Unduh, no history, no
// Hapus: the server refuses deleting it and uploading a version to it.
export function ConnectorAppScreen({ app }: { app: App }) {
  const { current } = useTeam();
  const phone = useIsMobile();
  const teamId = current?.teamId;
  const manages = canManageApps(current?.teamType, current?.role);
  const actions = useAppsActions();
  const [editing, setEditing] = useState(false);

  const needsConsent = connectNeedsOwnersConsent(current?.role);
  const policy = useTeamAgentPolicy({ teamId, enabled: needsConsent });
  // Who this person is in the team decides the card — until the team is known, and a CS's switch is read, it waits.
  const waiting = !current || (needsConsent && policy.isPending);
  const url = waiting ? null : connectUrlFor(current.role, policy.data);
  const noop = () => {};

  return (
    <>
      <AppDetailPage
        app={app}
        versions={undefined}
        page={1}
        versionsBusy={false}
        manages={manages}
        backHref={APPS_HREF}
        connector={{
          connect: <ConnectCard url={url} waiting={waiting} />,
          agents: <MyAgentsSection mayConnect={url !== null} />,
        }}
        onPageChange={noop}
        onDownload={noop}
        onUpload={noop}
        onEdit={() => setEditing(true)}
        onDelete={noop}
        onDeleteVersion={async () => {}}
      />

      {editing && (
        <AppFormDialog
          app={app}
          teamId={teamId}
          phone={phone}
          onClose={() => setEditing(false)}
          onSave={(draft) => actions.updateApp(app.id, draft)}
        />
      )}
    </>
  );
}
