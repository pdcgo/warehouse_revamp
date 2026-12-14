import { useState } from "react";
import { Code, ConnectError } from "@connectrpc/connect";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { appClient, rpcError } from "../../api/clients";
import { key, listQuery } from "../../api/queryClient";
import { toaster } from "../../components/feedback/Toaster";
import { AppKind } from "../../gen/warehouse/app/v1/app_pb";
import type { App, AppVersion } from "../../gen/warehouse/app/v1/app_pb";
import type { TeamType } from "../../gen/warehouse/team/v1/team_pb";

// THE APPS' READS AND WRITES — app_service (docs/services/app_service/rpc.md), for the Aplikasi screen
// (root-publishes-apps-and-the-teams-download-them, apps-prototype-is-accepted).
//
// WHO SEES WHAT IS THE SERVER'S: AppList, AppGet, AppVersionList and AppVersionDownloadUrl are scoped to the CURRENT team and
// answer by its type — Root in the root team every app, a draft with no version first; anyone else (the root team's
// Administrator, Root acting inside another team included) the apps ticked for that type that have a version. So the
// team is in every key, and nothing here filters an answer a second time.
//
// ONE PREFIX (`key.apps`) for the list, every app's page and every app's history: each write moves them all — a version's
// create or delete changes the row's newest version and count as well as the history — so every write refreshes the lot.

/** A history page — ten versions (apps-prototype-is-accepted: *10 versions a page*). */
export const APP_HISTORY_PAGE_SIZE = 10;

/**
 * An app as a form sends it — the name and description trimmed, the ticks at least one, and its Cara pakai: sent on
 * EVERY create and update, since AppUpdate replaces it whole (unsent = "").
 */
export interface AppFields {
  name: string;
  description: string;
  showTo: TeamType[];
  usage: string;
}

/** Tambah / Ubah's save — the form's own reads sit still while it runs (CLAUDE.md HARD RULE 10, an edit form). */
const APP_SAVE = ["apps", "save"] as const;
/** Hapus Aplikasi — the app's own reads sit still while it runs, so the gone app never re-reads as *not found*. */
const APP_DELETE = ["apps", "delete"] as const;

// THE APP'S PAGE — AppGet: the list's row (icon, newest version, count) plus its Cara pakai (`usage`), which ONLY this read
// fills (AppList leaves it ""). Who sees it is the server's, by the list's own rule; a hidden app is NOT_FOUND — answered
// here as `null`, the page's NOT-FOUND state, never its error state (a hidden app's existence does not leak, and a
// deleted one is simply gone). Under `key.apps`, so every app write refreshes it. A by-id read: the plain default, never
// `listQuery` (HARD RULE 10 — another app's page must not draw this one's answer for a beat). `editing`: the Ubah form's
// read, still while its own save runs.
export function useAppGet(args: { teamId: bigint | undefined; appId: bigint | undefined; editing?: boolean }) {
  const { teamId, appId, editing = false } = args;
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: key.apps(teamId, { app: appId?.toString() }),
    enabled: () =>
      teamId !== undefined &&
      appId !== undefined &&
      queryClient.isMutating({ mutationKey: APP_DELETE }) === 0 &&
      (!editing || queryClient.isMutating({ mutationKey: APP_SAVE }) === 0),
    queryFn: async (): Promise<App | null> => {
      try {
        const res = await appClient.appGet({ teamId: teamId!, appId: appId! });

        return res.app ?? null;
      } catch (err) {
        if (err instanceof ConnectError && err.code === Code.NotFound) return null;
        throw err;
      }
    },
  });
}

/** One page of the apps the current team sees, newest version first. */
export function useAppList(args: { teamId: bigint | undefined; page: number; pageSize: number }) {
  const { teamId, page, pageSize } = args;

  return useQuery({
    queryKey: key.apps(teamId, { list: { page, pageSize } }),
    enabled: teamId !== undefined,
    ...listQuery,
    queryFn: async (): Promise<{ apps: App[]; hasNext: boolean }> => {
      const res = await appClient.appList({ teamId: teamId!, page: { page, limit: pageSize } });

      return { apps: res.items, hasNext: page < (res.pageInfo?.totalPage ?? 0) };
    },
  });
}

/**
 * Whether a list of the team's apps ALREADY READ says `appId` is a built-in connector (the-mcp-is-a-built-in-app) — read
 * from the cache, never asked. The app's page then asks no history: a connector has none, and coming from Aplikasi (or
 * from `/apps/mcp`, which reads the list to find it) the page knows that before its own AppGet answers.
 */
export function useListedAsConnector(teamId: bigint | undefined, appId: bigint | undefined): boolean {
  const queryClient = useQueryClient();
  if (teamId === undefined || appId === undefined) return false;

  return queryClient
    .getQueriesData({ queryKey: key.apps(teamId) })
    .some(([, data]) => {
      const apps = (data as { apps?: unknown } | null | undefined)?.apps;

      return Array.isArray(apps) && (apps as App[]).some((app) => app.id === appId && app.kind === AppKind.CONNECTOR);
    });
}

/** One page of an app's history, newest first — `page` says which, so the screen can tell the newest (page 1's first). */
export function useAppVersionList(args: {
  teamId: bigint | undefined;
  appId: bigint | undefined;
  page: number;
  pageSize?: number;
}) {
  const { teamId, appId, page, pageSize = APP_HISTORY_PAGE_SIZE } = args;
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: key.apps(teamId, { versions: appId?.toString(), page, pageSize }),
    // Still while an app is deleted — its history would re-read as NOT_FOUND under a page or confirm about to leave.
    enabled: () => teamId !== undefined && appId !== undefined && queryClient.isMutating({ mutationKey: APP_DELETE }) === 0,
    ...listQuery,
    queryFn: async (): Promise<{ versions: AppVersion[]; page: number; total: number; hasNext: boolean }> => {
      const res = await appClient.appVersionList({ teamId: teamId!, appId: appId!, page: { page, limit: pageSize } });

      return {
        versions: res.items,
        page,
        total: Number(res.pageInfo?.totalItems ?? 0n),
        hasNext: page < (res.pageInfo?.totalPage ?? 0),
      };
    },
  });
}

/** Every app query of every team — what a write refreshes. */
function useRefreshApps() {
  const queryClient = useQueryClient();

  return () => queryClient.invalidateQueries({ queryKey: [key.apps(undefined)[0]] });
}

// THE WRITES — Root's alone; unscoped (the server reads Root's role in the root team), so no team goes with them.

// THE ICON goes as a confirmed APP_ICON's document id (uploaded first — pages/apps/actions.ts); on Ubah it is kept,
// replaced or removed (docs/services/app_service/rpc.md *The icon — three ways*): neither field = keep, `iconDocumentId`
// = replace, `removeIcon` = take it off — never both.

/** An app with no version yet, its icon optional. */
export function useAppCreate() {
  const refresh = useRefreshApps();

  return useMutation({
    mutationKey: APP_SAVE,
    mutationFn: (args: AppFields & { iconDocumentId?: string }) => appClient.appCreate(args),
    onSuccess: refresh,
  });
}

/** Every field replaced whole — the guide too; the icon kept, replaced or removed. */
export function useAppUpdate() {
  const refresh = useRefreshApps();

  return useMutation({
    mutationKey: APP_SAVE,
    mutationFn: (args: { appId: bigint; iconDocumentId?: string; removeIcon?: boolean } & AppFields) => appClient.appUpdate(args),
    onSuccess: refresh,
  });
}

/** The app, every version and every file — its icon too. */
export function useAppDelete() {
  const refresh = useRefreshApps();

  return useMutation({
    mutationKey: APP_DELETE,
    mutationFn: (appId: bigint) => appClient.appDelete({ appId }),
    onSuccess: refresh,
  });
}

/** One version and its file — the newest included; the one before it becomes the newest. */
export function useAppVersionDelete() {
  const refresh = useRefreshApps();

  return useMutation({
    mutationFn: (versionId: bigint) => appClient.appVersionDelete({ versionId }),
    onSuccess: refresh,
  });
}

// UNGGAH VERSI's second step — the version, naming the root team's APP_FILE the screen uploaded first
// (features/documents/useDocumentUpload.ts; rpc.md *Publishing a version*). ALREADY_EXISTS: the version text is taken;
// INVALID_ARGUMENT: the file is not a confirmed app file. A refused create deletes its upload on the server's side.
export function useAppVersionCreate() {
  const refresh = useRefreshApps();

  return useMutation({
    mutationFn: (args: { appId: bigint; version: string; note: string; documentId: string }) => appClient.appVersionCreate(args),
    onSuccess: refresh,
  });
}

// UNDUH — the link is asked ON THE CLICK and opened (orders/labels.ts' shape): a signed link minted on render would
// expire on an open page (it lives 15 minutes). A refusal — the app no longer shown to this team, the version gone —
// says why instead of opening nothing.
export function useAppDownload() {
  const { t } = useTranslation();
  const [opening, setOpening] = useState<bigint | null>(null);

  async function download(teamId: bigint | undefined, versionId: bigint) {
    if (teamId === undefined) return;

    setOpening(versionId);
    try {
      const res = await appClient.appVersionDownloadUrl({ teamId, versionId });
      window.open(res.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toaster.create({ type: "error", title: t("apps.downloadFailed"), description: rpcError(err) });
    } finally {
      setOpening(null);
    }
  }

  return { download, opening };
}
