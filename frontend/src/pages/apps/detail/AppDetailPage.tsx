import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Badge, Box, Button, Card, Flex, Grid, Heading, Icon, Stack, Text, Wrap } from "@chakra-ui/react";
import { ArrowLeft, BookOpen, Download, History, LayoutGrid, Package, Pencil, Trash2, Upload } from "lucide-react";

import { ActionsMenu, CompactActions } from "../../../components/chrome/CompactActions";
import { Section } from "../../../components/chrome/DetailSection";
import { TeamTypeBadge } from "../../../components/badges/TeamTypeBadge";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ImagePreview } from "../../../components/feedback/ImagePreview";
import type { PreviewTarget } from "../../../components/feedback/ImagePreview";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { ActorName } from "../../../components/entity/ActorName";
import { Markdown } from "../../../components/markdown/Markdown";
import { rpcError } from "../../../api/clients";
import { glyphOf } from "../../../features/apps/connector";
import { APP_HISTORY_PAGE_SIZE } from "../../../features/apps/queries";
import type { App, AppVersion } from "../../../gen/warehouse/app/v1/app_pb";
import { useIsMobile } from "../../../layouts/shell";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { enterStep } from "../../../lib/motion";
import { showToWord } from "../components/AppFormDialog";
import { AppIcon } from "../components/AppIcon";
import { VersionHistoryList } from "../components/VersionHistoryList";
import { formatFileSize } from "../components/fileSize";
import { downloadName } from "../limits";

/** One page of the app's versions, as AppVersionList answers it — newest first, ten a page. */
export interface AppVersionsPage {
  versions: AppVersion[];
  /** The page the answer is for. */
  page: number;
  total: number;
  hasNext: boolean;
}

// AN APP'S PAGE — `/apps/<id>` (apps-get-a-detail-page-an-icon-and-a-markdown-guide, *the detail page*: *"icon, name,
// description, the newest version with Unduh, the Cara pakai guide, and the version history (newest first, 10 a page)"*;
// drawn as apps-detail-prototype-is-accepted accepted it). It draws what its caller read (detail/index.tsx: AppGet,
// AppVersionList) — `app` undefined while it is read, `null` NOT FOUND — and hands every act back to it.
//
//   ← Aplikasi
//   [ICON]  San Warehouse Extension                         [⇪ Unggah Versi] [⋯ Ubah · Hapus]   ← Root's
//           [Selling] [Warehouse]                                                                ← Root's
//           the WHOLE description
//   ┌ 📖 Cara Pakai ─────────────────────────┐  ┌ 📦 Versi Terbaru ────────┐
//   │ the guide, drawn by <Markdown>          │  │ 1.2.0 [Terbaru]          │
//   └─────────────────────────────────────────┘  │ 28 Nov 14:20 · Heri · …  │
//   ┌ 🕘 Riwayat Versi ───────────────────────┐  │ [⇩ Unduh]                │
//   │ the history dialog's own list           │  └──────────────────────────┘
//   └─────────────────────────────────────────┘
//
// A PHONE (390) reads one column in the order the eye takes it: the header, the newest version, the guide, the history.
// WHO SEES WHAT is the server's (the same rule as the list — the scoped team's type; an app with no version Root's
// alone): the page draws `app` as given, and `null` is *not found* — what anyone else gets, and what a deleted app gives
// (never the error state, which is for a read that failed). `manages` (Root in the root team, canManageApps) adds Unggah
// Versi · Ubah · Hapus, the show-to badges, a version's Hapus, and the hints that offer a guide or a first version;
// anyone else sees none of them.
//
// The guide: none → no block for a member; Root sees a hint offering one (Tulis Panduan → Ubah). The history is the
// shared VersionHistoryList, its pager the page's own (a section card's: it steps aside while it fits).
//
// Test ids: app-detail-page, -back, -loading, -error, -icon (-open), -name, -show-to(-<type>), -description, -upload,
// -actions, -menu-edit, -menu-delete, -latest (card), -latest-version, -latest-meta, -latest-file, -download, -no-version,
// -usage (card), -usage-body, -usage-add (Root's hint) / -usage-add-action, -history (card), -history-loading, -not-found.
//
// THE BUILT-IN CONNECTOR (the-mcp-is-a-built-in-app, drawn as the-mcp-app-prototype-is-accepted): ConnectorAppScreen
// draws the connector's page through this one, passing `connector` — its two cards. The header as for any app, the Bot
// glyph on the tile while it has no icon (glyphOf, by the app's key); no version, no Unduh, no history —
// `connector.connect` (the Hubungkan Agen card: the URL and Salin) stands where Versi Terbaru stands, `connector.agents`
// (Agen saya) above the guide. Root's actions are Ubah alone (`app-detail-edit`): no Unggah Versi, no Hapus (*what Root
// may change*). Test id `app-detail-page` gains `data-kind="connector"` on the grid.
export function AppDetailPage({
  app,
  error,
  versions,
  page,
  versionsBusy,
  manages,
  backHref,
  connector,
  onPageChange,
  onDownload,
  onUpload,
  onEdit,
  onDelete,
  onDeleteVersion,
}: {
  /** The app as the server answers it — `undefined` while it is read; `null`: not found (deleted, or not shown to this team). */
  app: App | null | undefined;
  /** The read failed (anything but not found) — said in place of the page. */
  error?: unknown;
  /** The page of versions answered — `undefined` while it is read. */
  versions: AppVersionsPage | undefined;
  /** The history page asked for. */
  page: number;
  /** The history re-reads — its rows stay, dimmed. */
  versionsBusy: boolean;
  /** Root in the root team. */
  manages: boolean;
  /** Back to the list — Aplikasi. */
  backHref: string;
  /** The built-in connector's two cards — given (ConnectorAppScreen), the page is the connector's (see above). */
  connector?: { connect: ReactNode; agents: ReactNode };
  onPageChange: (page: number) => void;
  onDownload: (versionId: bigint) => void;
  onUpload: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDeleteVersion: (versionId: bigint) => Promise<void>;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  const back = (
    <Button size="xs" variant="ghost" alignSelf="flex-start" ms="-2" asChild data-testid="app-detail-back">
      <RouterLink to={backHref} aria-label={t("apps.detail.back")}>
        <Icon as={ArrowLeft} boxSize="4" />
        {t("apps.detail.backShort")}
      </RouterLink>
    </Button>
  );

  if (error !== undefined && error !== null) {
    return (
      <Stack gap="section" data-testid="app-detail-page" data-state="error">
        <Box {...enterStep(0)}>{back}</Box>
        <Text color="fg.error" data-testid="app-detail-error">
          {rpcError(error)}
        </Text>
      </Stack>
    );
  }

  if (app === undefined) {
    return (
      <Stack gap="section" data-testid="app-detail-page" data-state="loading">
        <Box>{back}</Box>
        <ListSkeleton rows={4} testId="app-detail-loading" />
      </Stack>
    );
  }

  if (!app) {
    return (
      <Stack gap="section" data-testid="app-detail-page" data-state="not-found">
        <Box {...enterStep(0)}>{back}</Box>
        <Box {...enterStep(1)}>
          <EmptyHint
            icon={LayoutGrid}
            title={t("apps.detail.notFoundTitle")}
            description={t("apps.detail.notFoundDescription")}
            testId="app-detail-not-found"
          />
        </Box>
      </Stack>
    );
  }

  const latest = app.latestVersion;
  const usage = app.usage.trim();
  const iconUrl = app.iconUrl;

  // ── the header's actions: Root's alone ──────────────────────────────────────────────────────────
  // The built-in connector has no version to upload and is never deleted (*what Root may change*): Ubah alone.
  const actions = !manages ? null : connector ? (
    phone ? (
      <CompactActions
        menuLabel={t("apps.detail.actions")}
        menuTestId="app-detail-actions"
        actions={[{ id: "edit", label: t("apps.menu.edit"), icon: Pencil, testId: "app-detail-edit", onClick: onEdit }]}
      />
    ) : (
      <Button variant="outline" flexShrink={0} data-testid="app-detail-edit" onClick={onEdit}>
        <Icon as={Pencil} boxSize="4" />
        {t("apps.menu.edit")}
      </Button>
    )
  ) : phone ? (
    <CompactActions
      menuLabel={t("apps.detail.actions")}
      menuTestId="app-detail-actions"
      actions={[
        { id: "upload", label: t("apps.menu.upload"), icon: Upload, pinned: true, testId: "app-detail-upload", onClick: onUpload },
        { id: "edit", label: t("apps.menu.edit"), icon: Pencil, testId: "app-detail-menu-edit", onClick: onEdit },
        { id: "delete", label: t("apps.menu.delete"), icon: Trash2, danger: true, testId: "app-detail-menu-delete", onClick: onDelete },
      ]}
    />
  ) : (
    <Flex gap="2" flexShrink={0}>
      <Button colorPalette="brand" data-testid="app-detail-upload" onClick={onUpload}>
        <Icon as={Upload} boxSize="4" />
        {t("apps.menu.upload")}
      </Button>
      <ActionsMenu
        menuLabel={t("apps.detail.actions")}
        menuTestId="app-detail-actions"
        items={[
          { id: "edit", label: t("apps.menu.edit"), icon: Pencil, testId: "app-detail-menu-edit", onClick: onEdit },
          { id: "delete", label: t("apps.menu.delete"), icon: Trash2, danger: true, testId: "app-detail-menu-delete", onClick: onDelete },
        ]}
      />
    </Flex>
  );

  // ── the header: icon, name, Root's badges, the whole description ────────────────────────────────
  const header = (
    <Stack gap="card" {...enterStep(0)}>
      {back}
      <Flex gap={{ base: "3", md: "card" }} align="flex-start" minW="0">
        {iconUrl ? (
          // A small picture opens big (a-small-picture-opens-its-preview); the letter tile is no button.
          <Box
            as="button"
            rounded="l3"
            flexShrink={0}
            cursor="zoom-in"
            aria-label={t("apps.icon.view", { name: app.name })}
            data-testid="app-detail-icon-open"
            onClick={() => setPreview({ src: iconUrl, title: app.name })}
          >
            <AppIcon name={app.name} url={iconUrl} size="detail" glyph={glyphOf(app)} testId="app-detail-icon" />
          </Box>
        ) : (
          <AppIcon name={app.name} size="detail" glyph={glyphOf(app)} testId="app-detail-icon" />
        )}
        <Stack gap="1.5" flex="1" minW="0">
          <Flex align="flex-start" gap="card" minW="0">
            <Heading size="lg" flex="1" minW="0" wordBreak="break-word" data-testid="app-detail-name">
              {app.name}
            </Heading>
            {actions}
          </Flex>
          {manages && (
            <Wrap gap="1" align="center" data-testid="app-detail-show-to">
              <Text as="span" fontSize="xs" color="fg.muted" me="1">
                {t("apps.detail.showTo")}
              </Text>
              {app.showTo.map((type) => (
                <TeamTypeBadge key={type} type={type} size="sm" data-testid={`app-detail-show-to-${showToWord(type)}`} />
              ))}
            </Wrap>
          )}
          {app.description && (
            <Text fontSize="sm" color="fg.muted" whiteSpace="pre-line" wordBreak="break-word" data-testid="app-detail-description">
              {app.description}
            </Text>
          )}
        </Stack>
      </Flex>
    </Stack>
  );

  // ── the newest version, with Unduh ──────────────────────────────────────────────────────────────
  const latestCard = (
    <Card.Root data-testid="app-detail-latest">
      <Card.Body gap="3">
        <Flex align="center" gap="2">
          <Icon as={Package} boxSize="4" color="fg.muted" />
          <Heading size="sm">{t("apps.detail.latestTitle")}</Heading>
        </Flex>
        {latest ? (
          <>
            <Stack gap="1" minW="0">
              <Flex align="center" gap="2" wrap="wrap">
                <Text fontSize="xl" fontWeight="bold" lineHeight="1.2" data-testid="app-detail-latest-version">
                  {latest.version}
                </Text>
                <Badge colorPalette="success" size="sm">
                  {t("apps.history.latest")}
                </Badge>
              </Flex>
              <Text fontSize="xs" color="fg.muted" data-testid="app-detail-latest-meta" title={formatUnixDateTimeShortHover(latest.uploadedAtUnix)}>
                {formatUnixDateTimeShort(latest.uploadedAtUnix)} · <ActorName name={latest.uploadedByName} size="xs" /> ·{" "}
                {formatFileSize(Number(latest.sizeBytes))}
              </Text>
              <Text fontSize="xs" color="fg.muted" overflowWrap="anywhere" data-testid="app-detail-latest-file">
                {t("apps.upload.savedAs", { file: downloadName(app.name, latest.version, latest.filename) })}
              </Text>
              {latest.note && (
                <Text fontSize="sm" whiteSpace="pre-line" mt="1">
                  {latest.note}
                </Text>
              )}
            </Stack>
            <Button colorPalette="brand" w="full" data-testid="app-detail-download" onClick={() => onDownload(latest.id)}>
              <Icon as={Download} boxSize="4" />
              {t("apps.download")}
            </Button>
          </>
        ) : (
          <Stack gap="1" data-testid="app-detail-no-version">
            <Text color="fg.muted" fontStyle="italic">
              {t("apps.noVersion")}
            </Text>
            {manages && (
              <Text fontSize="xs" color="fg.muted">
                {t("apps.detail.noVersionHint")}
              </Text>
            )}
          </Stack>
        )}
      </Card.Body>
    </Card.Root>
  );

  // ── Cara pakai: the guide — none: no block for a member, a hint offering one for Root ─────────────
  const usageCard =
    usage !== "" ? (
      <Section icon={BookOpen} title={t("apps.usage.title")} testId="app-detail-usage">
        <Markdown testId="app-detail-usage-body">{usage}</Markdown>
      </Section>
    ) : manages ? (
      <Section icon={BookOpen} title={t("apps.usage.title")} testId="app-detail-usage">
        <EmptyHint
          size="sm"
          icon={BookOpen}
          title={t("apps.usage.addTitle")}
          description={t("apps.usage.addDescription")}
          action={
            <Button size="sm" variant="outline" data-testid="app-detail-usage-add-action" onClick={onEdit}>
              <Icon as={Pencil} boxSize="4" />
              {t("apps.usage.add")}
            </Button>
          }
          testId="app-detail-usage-add"
        />
      </Section>
    ) : null;

  // ── Riwayat Versi: the history dialog's own list, ten a page ─────────────────────────────────────
  const historyCard = (
    <Section icon={History} title={t("apps.detail.historyTitle")} testId="app-detail-history">
      {versions === undefined ? (
        <ListSkeleton rows={3} testId="app-detail-history-loading" />
      ) : (
        <VersionHistoryList
          appName={app.name}
          versions={versions.versions}
          answerPage={versions.page}
          page={page}
          total={versions.total}
          hasNext={versions.hasNext}
          pageSize={APP_HISTORY_PAGE_SIZE}
          onPageChange={onPageChange}
          resetKey={app.id.toString()}
          manages={manages}
          phone={phone}
          busy={versionsBusy}
          endsBare
          emptyDescription={manages ? t("apps.detail.noVersionHint") : undefined}
          onDownload={onDownload}
          onDeleteVersion={onDeleteVersion}
        />
      )}
    </Section>
  );

  return (
    <Stack gap="section" minW="0" data-testid="app-detail-page" data-state="shown" data-manages={manages ? "" : undefined}>
      {header}
      {connector ? (
        // THE BUILT-IN CONNECTOR (*its detail page*, top to bottom): Hubungkan Agen in Versi Terbaru's place — at the right on
        // a desktop, first on a phone — then Agen saya, then the guide. No version, no Unduh, no history.
        <Grid
          gap="section"
          alignItems="start"
          templateColumns={phone ? "minmax(0, 1fr)" : "minmax(0, 1fr) minmax(16rem, 20rem)"}
          templateAreas={phone ? `"connect" "agents" "usage"` : usageCard ? `"agents connect" "usage connect"` : `"agents connect"`}
          templateRows={phone || !usageCard ? undefined : "auto 1fr"}
          data-kind="connector"
        >
          <Box gridArea="connect" minW="0" {...enterStep(1)}>
            {connector.connect}
          </Box>
          <Box gridArea="agents" minW="0" {...enterStep(2)}>
            {connector.agents}
          </Box>
          {usageCard && (
            <Box gridArea="usage" minW="0" {...enterStep(3)}>
              {usageCard}
            </Box>
          )}
        </Grid>
      ) : (
        /* One column on a phone — the newest version, the guide, the history; on a desktop the newest at the right. */
        <Grid
          gap="section"
          alignItems="start"
          templateColumns={phone ? "minmax(0, 1fr)" : "minmax(0, 1fr) minmax(16rem, 20rem)"}
          templateAreas={phone ? `"latest" "usage" "history"` : `"usage latest" "history latest"`}
          templateRows={phone ? undefined : "auto 1fr"}
        >
          <Box gridArea="latest" minW="0" {...enterStep(1)}>
            {latestCard}
          </Box>
          {usageCard && (
            <Box gridArea="usage" minW="0" {...enterStep(2)}>
              {usageCard}
            </Box>
          )}
          <Box gridArea={usageCard ? "history" : phone ? "history" : "usage"} minW="0" {...enterStep(3)}>
            {historyCard}
          </Box>
        </Grid>
      )}

      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </Stack>
  );
}
