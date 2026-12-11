import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";

import { connectorKeyOf, isConnector } from "../../../features/apps/connector";
import { useAppDownload, useAppGet, useAppList, useAppVersionList, useListedAsConnector } from "../../../features/apps/queries";
import { useTeam } from "../../../features/team/TeamContext";
import type { CurrentTeam } from "../../../features/team/TeamContext";
import { useIsMobile } from "../../../layouts/shell";
import { usePageTitle } from "../../../layouts/PageTitleProvider";
import { useAppsActions } from "../actions";
import { canManageApps } from "../appsAccess";
import { AppFormDialog } from "../components/AppFormDialog";
import { DeleteAppConfirm } from "../components/DeleteAppConfirm";
import { UploadVersionDialog } from "../components/UploadVersionDialog";
import { AppDetailPage } from "./AppDetailPage";
import { ConnectorAppScreen } from "./ConnectorAppScreen";

type Open = "edit" | "upload" | "delete" | null;

/** Where the page goes back to, and where it goes once the app is deleted — Aplikasi. */
const APPS_HREF = "/apps";

/** The list page a connector's KEY is looked up in — Aplikasi's own first page (20), so a visit there already read it. */
const KEY_LOOKUP_PAGE_SIZE = 20;

/** `/apps/:appId` — an id that is not a whole number above 0 reads as NOT FOUND, as an unknown one does. */
function appIdOf(raw: string | undefined): bigint | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const id = BigInt(raw);

  return id > 0n ? id : null;
}

// AN APP'S PAGE, LIVE — `/apps/<id>` (router.tsx; apps-get-a-detail-page-an-icon-and-a-markdown-guide, drawn as
// apps-detail-prototype-is-accepted accepted it by AppDetailPage). It reads features/apps/queries.ts:
//
//   AppGet          the app — its icon, its newest version, its Cara pakai; NOT_FOUND (deleted, or not shown to this
//                   team) arrives as `null`: the not-found state, never the error state
//   AppVersionList  the history, ten a page (the list's own hook)
//   Unduh           useAppDownload — the link asked on the CLICK, never on render
//
// Root in the root team (canManageApps) gets Unggah Versi (UploadVersionDialog), ⋯ Ubah (AppFormDialog, which reads the
// guide through AppGet before Simpan goes on) and Hapus (the list's own DeleteAppConfirm — then back to Aplikasi); a
// member reads only. Every write refreshes `key.apps`, so the page answers the write. Keyed by the team and the app:
// another of either starts the page over — history page 1, no dialog open.
//
// A BUILT-IN CONNECTOR (the-mcp-is-a-built-in-app — Agen AI (MCP)): once AppGet answers an app whose `kind` is CONNECTOR,
// its own page is drawn instead (ConnectorAppScreen: Hubungkan Agen, Agen saya, Cara pakai — no version, no Unduh, no
// history), and no history is asked for it once its kind is known (useListedAsConnector — the list read before already
// says so). `/apps/<key>` (`/apps/mcp`, Settings' *Cara menghubungkan*) finds a connector by its KEY: ConnectorByKey.
export function AppPage() {
  const { appId } = useParams();
  const { current } = useTeam();
  const connectorKey = connectorKeyOf(appId);
  const scope = current?.teamId.toString() ?? "none";

  if (connectorKey !== null) {
    return <ConnectorByKey key={`${scope}:${connectorKey}`} current={current} connectorKey={connectorKey} />;
  }

  return <AppScreen key={`${scope}:${appId ?? ""}`} current={current} appId={appIdOf(appId)} />;
}

// `/apps/<key>` — A CONNECTOR FOUND BY ITS KEY (the-mcp-is-a-built-in-app, *how it is made*: the screens find it by its
// key, never by its name or id, which differ per database). The server lists the connectors FIRST, so the team's first
// page of Aplikasi holds it: found → its page `/apps/<id>`, the address replaced (Back goes where the link was); not
// in it (Root took this team type's tick off) → not found, as a hidden app is; the read failing → the page's error state.
function ConnectorByKey({ current, connectorKey }: { current: CurrentTeam | null | undefined; connectorKey: string }) {
  const list = useAppList({ teamId: current?.teamId, page: 1, pageSize: KEY_LOOKUP_PAGE_SIZE });
  const found = list.data?.apps.find((app) => app.key === connectorKey);
  const noop = () => {};

  if (found) return <Navigate to={`${APPS_HREF}/${found.id}`} replace />;

  return (
    <AppDetailPage
      app={list.data ? null : undefined}
      error={list.isError && list.data === undefined ? list.error : undefined}
      versions={undefined}
      page={1}
      versionsBusy={false}
      manages={false}
      backHref={APPS_HREF}
      onPageChange={noop}
      onDownload={noop}
      onUpload={noop}
      onEdit={noop}
      onDelete={noop}
      onDeleteVersion={async () => {}}
    />
  );
}

function AppScreen({ current, appId }: { current: CurrentTeam | null | undefined; appId: bigint | null }) {
  const navigate = useNavigate();
  const phone = useIsMobile();
  const teamId = current?.teamId;
  const manages = canManageApps(current?.teamType, current?.role);
  const actions = useAppsActions();
  const { download } = useAppDownload();
  const [open, setOpen] = useState<Open>(null);
  const [page, setPage] = useState(1);
  const got = useAppGet({ teamId, appId: appId ?? undefined });
  // A built-in connector has no history — asked for no app known to be one (its list row, or its own answer).
  const listedConnector = useListedAsConnector(teamId, appId ?? undefined);
  const noHistory = listedConnector || (got.data ? isConnector(got.data) : false);
  const versions = useAppVersionList({ teamId, appId: noHistory || appId === null ? undefined : appId, page });
  // `undefined` while it is read; `null` not found — an id that cannot be an app's is not found without asking.
  const app = appId === null ? null : got.data;
  const close = () => setOpen(null);
  // THE TAB NAMES THE APP (the-browser-tab-names-the-page-and-its-record) — its name, as AppDetailPage's heading draws
  // it, once loaded. `app` is undefined while it is read and when the read fails (the page's error state comes only with
  // no answer), null when not found — the section alone, exactly when the page draws no app.
  usePageTitle({ record: app ? app.name : undefined });

  // The built-in connector's own page — its Ubah is its own; it has no version to upload and is never deleted.
  if (app && isConnector(app)) return <ConnectorAppScreen app={app} />;

  return (
    <>
      <AppDetailPage
        app={app}
        error={appId !== null && got.isError && got.data === undefined ? got.error : undefined}
        versions={versions.data}
        page={page}
        versionsBusy={versions.isFetching && !versions.isPending}
        manages={manages}
        backHref={APPS_HREF}
        onPageChange={setPage}
        onDownload={(versionId) => void download(teamId, versionId)}
        onUpload={() => setOpen("upload")}
        onEdit={() => setOpen("edit")}
        onDelete={() => setOpen("delete")}
        onDeleteVersion={actions.deleteVersion}
      />

      {/* Root's popups — `manages` drew the buttons that open them. */}
      {open === "edit" && app && (
        <AppFormDialog app={app} teamId={teamId} phone={phone} onClose={close} onSave={(draft) => actions.updateApp(app.id, draft)} />
      )}
      {open === "upload" && app && (
        <UploadVersionDialog
          app={app}
          phone={phone}
          onClose={close}
          onUpload={async (draft, onProgress) => {
            await actions.uploadVersion(app.id, draft, onProgress);
            // The new version is the newest — page 1's first.
            setPage(1);
          }}
        />
      )}
      {open === "delete" && app && (
        <DeleteAppConfirm
          app={app}
          teamId={teamId}
          onClose={close}
          onDelete={async () => {
            await actions.deleteApp(app.id);
            navigate(APPS_HREF);
          }}
        />
      )}
    </>
  );
}
