import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { Download, History, Trash2 } from "lucide-react";

import { GrowingPager, pagerStepsAside } from "../../../components/chrome/GrowingPager";
import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { RefreshOverlay } from "../../../components/feedback/RefreshOverlay";
import { toaster } from "../../../components/feedback/Toaster";
import { ActorName } from "../../../components/entity/ActorName";
import { rpcError } from "../../../api/clients";
import type { AppVersion } from "../../../gen/warehouse/app/v1/app_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { downloadName } from "../limits";
import { formatFileSize } from "../../../lib/fileSize";

// THE VERSION LIST — Riwayat Versi's body (root-publishes-apps-and-the-teams-download-them, *the history*;
// apps-prototype-is-accepted point 4), drawn on the app's detail page (detail/AppDetailPage — the history moved there from
// the list's old dialog, apps-get-a-detail-page-an-icon-and-a-markdown-guide).
//
// Every version of the app, newest first, one PAGE of them as the caller read it — the version (the newest marked
// *Terbaru*), its note, when and by whom it was uploaded, the file it downloads as and its size, and **Unduh**. Root
// alone gets a **Hapus** per version — any one, the newest included — through a confirm saying the file goes with it
// and, for the newest, which one becomes the newest. A page a delete emptied steps back to the one before it.
//
// The caller reads the page (AppVersionList, ten a page) and keeps its loading and error; this draws the answer.
// Test ids: `apps-history-list`, `apps-version-<id>` (`data-latest` on the newest), `apps-version-number-<id>`,
// `apps-version-latest-<id>`, `apps-version-meta-<id>`, `apps-version-download-<id>`, `apps-version-delete-<id>`,
// `apps-history-pager`, `apps-history-empty`.
export function VersionHistoryList({
  appName,
  versions,
  answerPage,
  page,
  total,
  hasNext,
  pageSize,
  onPageChange,
  resetKey,
  manages,
  phone,
  busy,
  compactPager,
  endsBare,
  emptyDescription,
  onDownload,
  onDeleteVersion,
}: {
  appName: string;
  /** The page of versions the caller read — newest first. */
  versions: AppVersion[];
  /** The page the answer is FOR — the newest is the first of page 1, read from the answer so a kept page never marks the wrong one. */
  answerPage: number | undefined;
  /** The page asked for. */
  page: number;
  total: number | undefined;
  hasNext: boolean | undefined;
  pageSize: number;
  onPageChange: (page: number) => void;
  /** The pager starts over when it changes — the app's id. */
  resetKey: string;
  /** Root's: a Hapus per version. */
  manages: boolean;
  phone: boolean;
  /** A refetch is running — the rows stay, dimmed. */
  busy: boolean;
  /** A dialog's pager — the current page alone (a-dialog-pager-is-one-number). */
  compactPager?: boolean;
  /**
   * A section card's list (the detail page): while the pager steps aside, no line under the last row
   * (a-section-cards-pager-steps-aside-when-it-fits). The dialog keeps its look.
   */
  endsBare?: boolean;
  /** Under the empty hint's title. */
  emptyDescription?: ReactNode;
  onDownload: (versionId: bigint) => void;
  onDeleteVersion: (versionId: bigint) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState<AppVersion | null>(null);
  const newestId = answerPage === 1 ? versions[0]?.id : undefined;

  // A page a delete emptied steps back to the one before it.
  useEffect(() => {
    if (answerPage !== undefined && answerPage > 1 && versions.length === 0) onPageChange(answerPage - 1);
  }, [answerPage, versions, onPageChange]);

  const deleteMessage = (v: AppVersion) => {
    const lines = [t("apps.history.deleteMessage", { version: v.version, name: appName })];
    if (v.id === newestId) {
      const previous = versions[1];
      lines.push(previous ? t("apps.history.deleteLatest", { previous: previous.version }) : t("apps.history.deleteOnly"));
    }
    return lines.join(" ");
  };

  return (
    <>
      {total === 0 && page === 1 ? (
        <EmptyHint size="sm" icon={History} title={t("apps.history.emptyTitle")} description={emptyDescription} testId="apps-history-empty" />
      ) : (
        <RefreshOverlay busy={busy}>
          <Stack gap="0" data-testid="apps-history-list">
            {versions.map((v) => (
              <Flex
                key={v.id}
                gap="3"
                py="3"
                align="flex-start"
                borderBottomWidth="1px"
                borderColor="border"
                _last={{ borderBottomWidth: "0" }}
                data-testid={`apps-version-${v.id}`}
                data-latest={v.id === newestId ? "" : undefined}
              >
                <Stack gap="1" flex="1" minW="0">
                  <Flex align="center" gap="2" wrap="wrap">
                    <Text fontWeight="bold" data-testid={`apps-version-number-${v.id}`}>
                      {v.version}
                    </Text>
                    {v.id === newestId && (
                      <Badge colorPalette="success" size="sm" data-testid={`apps-version-latest-${v.id}`}>
                        {t("apps.history.latest")}
                      </Badge>
                    )}
                  </Flex>
                  <Text fontSize="sm" color={v.note ? undefined : "fg.muted"} whiteSpace="pre-line">
                    {v.note || t("apps.history.noNote")}
                  </Text>
                  <Text fontSize="xs" color="fg.muted" data-testid={`apps-version-meta-${v.id}`} title={formatUnixDateTimeShortHover(v.uploadedAtUnix)}>
                    {formatUnixDateTimeShort(v.uploadedAtUnix)} · <ActorName name={v.uploadedByName} size="xs" /> ·{" "}
                    {downloadName(appName, v.version, v.filename)} · {formatFileSize(Number(v.sizeBytes))}
                  </Text>
                </Stack>
                <Flex gap="1.5" flexShrink={0} direction={phone ? "column" : "row"} align="stretch">
                  <Button size="xs" variant="outline" data-testid={`apps-version-download-${v.id}`} onClick={() => onDownload(v.id)}>
                    <Icon as={Download} boxSize="4" />
                    {t("apps.history.download")}
                  </Button>
                  {manages && (
                    <Button
                      size="xs"
                      variant="ghost"
                      colorPalette="error"
                      color="fg.error"
                      data-testid={`apps-version-delete-${v.id}`}
                      onClick={() => setDeleting(v)}
                    >
                      <Icon as={Trash2} boxSize="4" />
                      {t("apps.history.delete")}
                    </Button>
                  )}
                </Flex>
              </Flex>
            ))}
            {!(endsBare && pagerStepsAside({ page, total, pageSize })) && (
              <Box pt="2">
                <GrowingPager
                  compact={compactPager}
                  page={page}
                  onPageChange={onPageChange}
                  hasNext={hasNext}
                  resetKey={resetKey}
                  pageSize={pageSize}
                  total={total}
                  testId="apps-history-pager"
                />
              </Box>
            )}
          </Stack>
        </RefreshOverlay>
      )}

      {/* A version's Hapus confirms — the file is deleted with it (destructive-actions-always-confirm). */}
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title={t("apps.history.deleteTitle", { version: deleting.version })}
          message={deleteMessage(deleting)}
          confirmLabel={t("apps.history.delete")}
          onConfirm={async () => {
            try {
              await onDeleteVersion(deleting.id);
              toaster.create({ type: "success", title: t("apps.history.deleted", { version: deleting.version }) });
            } catch (err) {
              toaster.create({ type: "error", title: rpcError(err) });
            }
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}
