import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { Badge, Box, Button, Flex, Heading, Icon, Link, Stack, Table, Text, Wrap } from "@chakra-ui/react";
import { Download, FileText, LayoutGrid, Pencil, Plus, Trash2, Upload } from "lucide-react";

import { CompactActions } from "../../components/chrome/CompactActions";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { RowMenu, RowMenuButton, RowMenuDots } from "../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { RowStepButton } from "../../components/chrome/RowStepButton";
import { TeamTypeBadge, teamTypeLabel } from "../../components/badges/TeamTypeBadge";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ActorName } from "../../components/entity/ActorName";
import { rpcError } from "../../api/clients";
import { glyphOf, isConnector } from "../../features/apps/connector";
import { useAppDownload, useAppList } from "../../features/apps/queries";
import { useTeam } from "../../features/team/TeamContext";
import type { CurrentTeam } from "../../features/team/TeamContext";
import type { App } from "../../gen/warehouse/app/v1/app_pb";
import { useIsMobile } from "../../layouts/shell";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { useAppsActions } from "./actions";
import { canManageApps } from "./appsAccess";
import { AppFormDialog, showToWord } from "./components/AppFormDialog";
import { AppIcon } from "./components/AppIcon";
import { DeleteAppConfirm } from "./components/DeleteAppConfirm";
import { UploadVersionDialog } from "./components/UploadVersionDialog";

const PAGE_SIZE_OPTIONS = [20, 50, 100];

/** An app's page — `/apps/<id>` (router.tsx). */
const detailHref = (app: App) => `/apps/${app.id}`;

type Open =
  | { kind: "add" }
  | { kind: "edit"; appId: bigint }
  | { kind: "upload"; appId: bigint }
  | { kind: "delete"; appId: bigint };

// THE APPS PAGE — `/apps`, the Aplikasi menu line's (root-publishes-apps-and-the-teams-download-them, as
// apps-prototype-is-accepted drew it, with apps-detail-prototype-is-accepted's list). It reads and writes app_service
// through features/apps/queries.ts.
//
// WHAT IT LISTS IS THE SERVER'S: AppList answers for the CURRENT team by its type, so the page draws what it is given and
// filters nothing. Every row leads with the app's ICON (AppIcon: the picture, or — none, or its file broken — the app's
// first letter on its tile), and its NAME links to the app's page (`/apps/<id>`, detail/index.tsx), where the history,
// the guide and the newest version live. WHAT IT DRAWS follows `canManageApps` (appsAccess.ts) — Root in the root team
// MANAGES: every app, its ticks as badges, *Belum ada versi* on one with none, the uploader, **Tambah Aplikasi** over the
// list, and a row ⋯ holding Unggah Versi · Detail · Ubah · Hapus. Anyone else (a selling / warehouse member, the root
// team's Administrator, Root acting inside another team) LISTS: name, description, the newest version and its date,
// **Unduh** and **Detail** — no ticks, no uploader, no add, no ⋯.
//
// The row's ONE step (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) is **Unduh** — the newest
// version, its link asked on the click; a phone reads each app as a block (a-phone-reads-each-line-as-a-block) with the
// same ⋯ as a bottom sheet. Every popup is a centred dialog on a desktop, a bottom sheet on a phone; the delete
// confirmations stay the centred ConfirmDialog. Plain rows (bands are the Analytic page's alone).
//
// THE BUILT-IN CONNECTOR (the-mcp-is-a-built-in-app, drawn as the-mcp-app-prototype-is-accepted): an app whose `kind`
// is CONNECTOR (features/apps/connector.ts) — Agen AI (MCP). The SERVER lists it first, the uploaded apps after it in
// their own order (*its place in the list*), and shows it to its ticked types although it has no version; the page
// draws it so: its Bot glyph on the tile while it has no icon (glyphOf — by its key), *Bawaan* where a version would be,
// no Unduh; a member gets Detail, Root's ⋯ holds Detail · Ubah alone (no Unggah Versi, no Hapus — *what Root may
// change*).
export function AppsPage() {
  const { current } = useTeam();

  // Keyed by the team: switching team starts the page over — page 1, no dialog open.
  return <AppsScreen key={current?.teamId.toString() ?? "none"} current={current} />;
}

function AppsScreen({ current }: { current: CurrentTeam | null | undefined }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const phone = useIsMobile();
  const teamId = current?.teamId;
  const manages = canManageApps(current?.teamType, current?.role);
  const actions = useAppsActions();
  const { download: downloadVersion } = useAppDownload();
  const [open, setOpen] = useState<Open | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0]!);
  const query = useAppList({ teamId, page, pageSize });
  const shown = query.data?.apps ?? [];
  const appOf = (id: bigint) => shown.find((app) => app.id === id);
  const close = () => setOpen(null);
  const onDownload = (versionId: bigint) => void downloadVersion(teamId, versionId);

  const download = (app: App) => {
    const latest = app.latestVersion;
    return latest ? (
      <RowStepButton
        icon={Download}
        label={t("apps.download")}
        fullLabel={t("apps.downloadFull")}
        testId={`apps-download-${app.id}`}
        onClick={() => onDownload(latest.id)}
      />
    ) : null;
  };

  // A member's Detail — the app's page, where its history now lives (apps-detail-prototype-is-accepted).
  const detailButton = (app: App) => (
    <Button size="xs" variant="outline" whiteSpace="nowrap" title={t("apps.detail.openFull")} data-testid={`apps-detail-${app.id}`} asChild>
      <RouterLink to={detailHref(app)}>
        <Icon as={FileText} boxSize="4" />
        {t("apps.detail.open")}
      </RouterLink>
    </Button>
  );

  const menuItems = (app: App): RowMenuItem[] => {
    const items: RowMenuItem[] = [
      { id: "upload", label: t("apps.menu.upload"), icon: Upload, testId: `apps-menu-upload-${app.id}`, onSelect: () => setOpen({ kind: "upload", appId: app.id }) },
      { id: "detail", label: t("apps.detail.open"), icon: FileText, testId: `apps-menu-detail-${app.id}`, onSelect: () => navigate(detailHref(app)) },
      { id: "edit", label: t("apps.menu.edit"), icon: Pencil, testId: `apps-menu-edit-${app.id}`, onSelect: () => setOpen({ kind: "edit", appId: app.id }) },
      { id: "delete", label: t("apps.menu.delete"), icon: Trash2, testId: `apps-menu-delete-${app.id}`, danger: true, onSelect: () => setOpen({ kind: "delete", appId: app.id }) },
    ];

    // The built-in connector has no version to upload and is never deleted.
    return isConnector(app) ? items.filter((item) => item.id === "detail" || item.id === "edit") : items;
  };

  const ticks = (app: App) => (
    <Wrap gap="1" data-testid={`apps-show-${app.id}`}>
      {app.showTo.map((type) => (
        <TeamTypeBadge key={type} type={type} size="sm" data-testid={`apps-show-${app.id}-${showToWord(type)}`} />
      ))}
    </Wrap>
  );

  const latestLine = (app: App) => {
    const latest = app.latestVersion;
    if (isConnector(app)) {
      // Built in: nothing to download, no version — said where the version would be.
      return (
        <Badge size="sm" variant="subtle" data-testid={`apps-built-in-${app.id}`}>
          {t("apps.connector.builtIn")}
        </Badge>
      );
    }
    if (!latest) {
      return (
        <Text color="fg.muted" fontStyle="italic" data-testid={`apps-no-version-${app.id}`}>
          {t("apps.noVersion")}
        </Text>
      );
    }
    return (
      <Stack gap="0" data-testid={`apps-latest-${app.id}`}>
        <Text fontWeight="bold">{latest.version}</Text>
        <Text fontSize="xs" color="fg.muted" data-testid={`apps-latest-date-${app.id}`} title={formatUnixDateTimeShortHover(latest.uploadedAtUnix)}>
          {formatUnixDateTimeShort(latest.uploadedAtUnix)}
        </Text>
      </Stack>
    );
  };

  const nameCell = (app: App, lines: number) => (
    <Flex gap="2.5" align="flex-start" minW="0">
      <AppIcon name={app.name} url={app.iconUrl} size="row" glyph={glyphOf(app)} testId={`apps-icon-${app.id}`} />
      <Stack gap="0.5" minW="0" flex="1">
        <Text fontWeight="bold" data-testid={`apps-name-${app.id}`}>
          <Link asChild colorPalette="brand" color="fg" _hover={{ color: "colorPalette.fg" }} data-testid={`apps-name-link-${app.id}`}>
            <RouterLink to={detailHref(app)}>{app.name}</RouterLink>
          </Link>
        </Text>
        {app.description && (
          <Text fontSize="sm" color="fg.muted" lineClamp={lines} title={app.description} data-testid={`apps-description-${app.id}`}>
            {app.description}
          </Text>
        )}
      </Stack>
    </Flex>
  );

  // ── the list ─────────────────────────────────────────────────────────────────────────────────────
  function list() {
    if (shown.length === 0) {
      // Root's empty list offers the add; a team's says nothing is shared with it yet — and offers nothing, since adding
      // is Root's alone (a write control hidden from a role takes its hint with it).
      return manages ? (
        <EmptyHint
          icon={LayoutGrid}
          title={t("apps.empty.rootTitle")}
          description={t("apps.empty.rootDescription")}
          action={
            <Button colorPalette="brand" data-testid="apps-empty-add" onClick={() => setOpen({ kind: "add" })}>
              <Icon as={Plus} boxSize="4" />
              {t("apps.add")}
            </Button>
          }
          testId="apps-empty"
        />
      ) : (
        <EmptyHint
          icon={LayoutGrid}
          title={t("apps.empty.teamTitle")}
          description={t("apps.empty.teamDescription", { type: teamTypeLabel(current?.teamType) })}
          testId="apps-empty"
        />
      );
    }

    if (phone) {
      return (
        <Stack gap="2" data-testid="apps-list">
          {shown.map((app) => (
            <Stack key={app.id} borderWidth="1px" borderColor="border" rounded="l2" p="3" gap="2" data-testid={`apps-row-${app.id}`}>
              <Flex align="flex-start" gap="2">
                <Box flex="1" minW="0">
                  {nameCell(app, 2)}
                </Box>
                {manages && (
                  <RowMenuButton
                    title={app.name}
                    items={menuItems(app)}
                    label={t("apps.menu.label")}
                    testId={`apps-actions-${app.id}`}
                    menuTestId={`apps-row-menu-${app.id}`}
                  />
                )}
              </Flex>
              {manages && ticks(app)}
              {/* One line: the newest version · its date · (Root) its uploader — and the row's buttons at its right. */}
              <Flex align="center" gap="2" justify="space-between">
                <Box flex="1" minW="0" fontSize="sm">
                  {app.latestVersion ? (
                    <Text lineClamp={1} data-testid={`apps-latest-${app.id}`}>
                      <Text as="span" fontWeight="bold">
                        {app.latestVersion.version}
                      </Text>
                      <Text as="span" fontSize="xs" color="fg.muted" data-testid={`apps-latest-date-${app.id}`} title={formatUnixDateTimeShortHover(app.latestVersion.uploadedAtUnix)}>
                        {" · "}
                        {formatUnixDateTimeShort(app.latestVersion.uploadedAtUnix)}
                      </Text>
                      {manages && (
                        <Text as="span" fontSize="xs" color="fg.muted" data-testid={`apps-uploader-${app.id}`}>
                          {" · "}
                          <ActorName name={app.latestVersion.uploadedByName} size="xs" />
                        </Text>
                      )}
                    </Text>
                  ) : (
                    latestLine(app)
                  )}
                </Box>
                <Flex gap="2" flexShrink={0}>
                  {download(app)}
                  {!manages && detailButton(app)}
                </Flex>
              </Flex>
            </Stack>
          ))}
        </Stack>
      );
    }

    return (
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="apps-table">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t("apps.table.app")}</Table.ColumnHeader>
              {manages && <Table.ColumnHeader>{t("apps.table.showTo")}</Table.ColumnHeader>}
              <Table.ColumnHeader>{t("apps.table.latest")}</Table.ColumnHeader>
              {manages && <Table.ColumnHeader>{t("apps.table.uploadedBy")}</Table.ColumnHeader>}
              <Table.ColumnHeader textAlign="end">{t("apps.table.actions")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {shown.map((app) => {
              const row = (
                <Table.Row key={app.id} data-testid={`apps-row-${app.id}`}>
                  <Table.Cell maxW="md">{nameCell(app, 1)}</Table.Cell>
                  {manages && <Table.Cell>{ticks(app)}</Table.Cell>}
                  <Table.Cell whiteSpace="nowrap">{latestLine(app)}</Table.Cell>
                  {manages && (
                    <Table.Cell data-testid={`apps-uploader-${app.id}`}>
                      {app.latestVersion ? <ActorName name={app.latestVersion.uploadedByName} /> : <Text color="fg.muted">—</Text>}
                    </Table.Cell>
                  )}
                  <Table.Cell textAlign="end">
                    <Flex justify="flex-end" align="center" gap="1.5" wrap="nowrap">
                      {download(app)}
                      {!manages && detailButton(app)}
                      {manages && <RowMenuDots label={t("apps.menu.label")} testId={`apps-actions-${app.id}`} />}
                    </Flex>
                  </Table.Cell>
                </Table.Row>
              );

              return manages ? (
                <RowMenu key={app.id} title={app.name} items={menuItems(app)} testId={`apps-row-menu-${app.id}`}>
                  {row}
                </RowMenu>
              ) : (
                row
              );
            })}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  }

  const editing = open && open.kind !== "add" ? appOf(open.appId) : undefined;

  return (
    <Stack gap="section" animationStyle="enter" data-testid="apps-page" data-manages={manages ? "" : undefined}>
      <Flex align="flex-start" gap="card">
        <Stack gap="0" flex="1" minW="0">
          <Heading size="md">{t("apps.title")}</Heading>
          <Text fontSize="sm" color="fg.muted">
            {manages ? t("apps.subtitleRoot") : t("apps.subtitleTeam")}
          </Text>
        </Stack>
        {!manages ? null : phone ? (
          <CompactActions
            menuLabel={t("apps.menu.label")}
            actions={[{ id: "add", label: t("apps.add"), icon: Plus, primary: true, testId: "apps-add", onClick: () => setOpen({ kind: "add" }) }]}
          />
        ) : (
          <Button colorPalette="brand" flexShrink={0} data-testid="apps-add" onClick={() => setOpen({ kind: "add" })}>
            <Icon as={Plus} boxSize="4" />
            {t("apps.add")}
          </Button>
        )}
      </Flex>

      {query.isError && (
        <Text color="fg.error" data-testid="apps-error">
          {rpcError(query.error)}
        </Text>
      )}
      {query.isPending ? (
        <ListSkeleton testId="apps-loading" />
      ) : (
        !query.isError && <RefreshOverlay busy={query.isFetching && !query.isPending}>{list()}</RefreshOverlay>
      )}

      {(shown.length > 0 || page > 1) && (
        <GrowingPager
          page={page}
          onPageChange={setPage}
          hasNext={query.data?.hasNext}
          resetKey={String(pageSize)}
          pageSize={pageSize}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageSizeChange={(n) => {
            setPageSize(n);
            setPage(1);
          }}
          testId="apps-pager"
        />
      )}

      {/* The popups, mounted beside the rows — never inside one. */}
      {open?.kind === "add" && <AppFormDialog teamId={teamId} phone={phone} onClose={close} onSave={actions.createApp} />}
      {open?.kind === "edit" && editing && (
        <AppFormDialog
          app={editing}
          teamId={teamId}
          phone={phone}
          onClose={close}
          onSave={(draft) => actions.updateApp(editing.id, draft)}
        />
      )}
      {open?.kind === "upload" && editing && (
        <UploadVersionDialog
          app={editing}
          phone={phone}
          onClose={close}
          onUpload={(draft, onProgress) => actions.uploadVersion(editing.id, draft, onProgress)}
        />
      )}
      {open?.kind === "delete" && editing && (
        <DeleteAppConfirm app={editing} teamId={teamId} onClose={close} onDelete={() => actions.deleteApp(editing.id)} />
      )}
    </Stack>
  );
}
