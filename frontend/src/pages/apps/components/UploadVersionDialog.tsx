import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Field, FileUpload, Flex, Icon, IconButton, Input, Progress, Stack, Text, Textarea } from "@chakra-ui/react";
import { FileArchive, Paperclip, Upload, X } from "lucide-react";

import { toaster } from "../../../components/feedback/Toaster";
import { ReadyLine } from "../../../components/feedback/ReadyLine";
import type { ReadyLineItem } from "../../../components/feedback/ReadyLine";
import { CharCount } from "../../../components/inputs/CharCount";
import { rpcError } from "../../../api/clients";
import type { App } from "../../../gen/warehouse/app/v1/app_pb";
import { AppsRefused } from "../actions";
import type { AppsRefusal, VersionDraft } from "../actions";
import { APP_LIMITS, downloadName } from "../limits";
import { AppsPopup } from "./AppsPopup";
import { formatFileSize } from "../../../lib/fileSize";

// UNGGAH VERSI (root-publishes-apps-and-the-teams-download-them, *a version*) — opened from an app's row, so it is about
// that app and says it at the top (a-dialog-from-a-record-is-about-that-record): its name and its latest version. The
// version text (required, trimmed, unique within the app, ≤ 40), a note (optional — what changed) and ONE file of any
// type up to 50 MB (⚠ my spec), picked the way the order form picks a receipt (ReceiptUpload's look). A file over the
// limit is refused on the spot, before anything goes up. While the file goes up (an APP_FILE of the root team, through
// useDocumentUpload — the bar follows the real bytes) the dialog shows its progress and takes no second press. The
// server's refusals are said inside, each read from its AppServiceError case (actions.ts): a version the app already has
// (the version field turns red), a file the version refused, or — a file already another version's, the upload's own
// words — as the server said it.
export function UploadVersionDialog({
  app,
  phone,
  onClose,
  onUpload,
}: {
  app: App;
  phone: boolean;
  onClose: () => void;
  onUpload: (draft: VersionDraft, onProgress: (percent: number) => void) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [version, setVersion] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [tooBig, setTooBig] = useState("");
  const [refusal, setRefusal] = useState("");
  const [refusalReason, setRefusalReason] = useState<AppsRefusal | "failed">("failed");
  const [progress, setProgress] = useState<number | null>(null);
  // The picker forgets its last pick when remounted, so the same file can be picked again after a removal.
  const [pickerKey, setPickerKey] = useState(0);
  const uploading = progress !== null;
  const latest = app.latestVersion;

  const missing: ReadyLineItem[] = [
    ...(version.trim() === "" ? [{ id: "version", label: t("apps.upload.missingVersion") }] : []),
    ...(file === null ? [{ id: "file", label: t("apps.upload.missingFile") }] : []),
  ];

  function pick(picked: File | undefined) {
    if (!picked) return;
    if (picked.size > APP_LIMITS.fileBytes) {
      setFile(null);
      setTooBig(t("apps.upload.tooBig", { name: picked.name, size: formatFileSize(picked.size) }));
      setPickerKey((k) => k + 1);
      return;
    }
    setTooBig("");
    setFile(picked);
  }

  async function upload() {
    if (!file) return;
    setRefusal("");
    setProgress(0);
    const draft = { version: version.trim(), note: note.trim(), file };
    try {
      await onUpload(draft, setProgress);
      toaster.create({ type: "success", title: t("apps.upload.uploaded", { name: app.name, version: draft.version }) });
      onClose();
    } catch (err) {
      if (err instanceof AppsRefused && err.reason === "version-taken") {
        setRefusal(t("apps.upload.versionTaken", { version: draft.version }));
        setRefusalReason("version-taken");
      } else if (err instanceof AppsRefused && err.reason === "file-refused") {
        setRefusal(t("apps.upload.fileRefused"));
        setRefusalReason("file-refused");
      } else {
        setRefusal(rpcError(err));
        setRefusalReason("failed");
      }
    } finally {
      setProgress(null);
    }
  }

  return (
    <AppsPopup
      open
      onOpenChange={(open) => !open && !uploading && onClose()}
      phone={phone}
      testId="app-version-form"
      title={t("apps.upload.title")}
      footer={
        <Flex align="center" gap="3" w="full" wrap="wrap" justify="flex-end">
          {!uploading && <ReadyLine missing={missing} readyLabel={t("apps.upload.ready")} testId="app-version-form-ready" />}
          <Button
            colorPalette="brand"
            loading={uploading}
            disabled={missing.length > 0}
            data-testid="app-version-form-submit"
            onClick={() => void upload()}
          >
            <Icon as={Upload} boxSize="4" />
            {t("apps.upload.submit")}
          </Button>
        </Flex>
      }
    >
      <Stack gap="card">
        {/* The app it is for, and where its versions stand. */}
        <Stack gap="0" data-testid="app-version-form-app">
          <Text fontWeight="bold">{app.name}</Text>
          <Text fontSize="sm" color="fg.muted">
            {latest ? t("apps.upload.latest", { version: latest.version }) : t("apps.upload.none")}
          </Text>
        </Stack>

        {refusal && (
          <Text color="fg.error" fontSize="sm" data-testid="app-version-form-refusal" data-reason={refusalReason}>
            {refusal}
          </Text>
        )}

        <Field.Root required invalid={refusal !== "" && refusalReason === "version-taken"} disabled={uploading}>
          <Field.Label>{t("apps.upload.version")}</Field.Label>
          <Input
            value={version}
            maxLength={APP_LIMITS.version}
            placeholder={t("apps.upload.versionPlaceholder")}
            data-testid="app-version-form-version"
            onChange={(e) => {
              setVersion(e.target.value);
              setRefusal("");
            }}
          />
          <CharCount value={version} max={APP_LIMITS.version} testId="app-version-form-version-count" />
        </Field.Root>

        <Field.Root disabled={uploading}>
          <Field.Label>{t("apps.upload.note")}</Field.Label>
          <Textarea
            rows={3}
            value={note}
            maxLength={APP_LIMITS.note}
            placeholder={t("apps.upload.notePlaceholder")}
            data-testid="app-version-form-note"
            onChange={(e) => setNote(e.target.value)}
          />
          <Field.HelperText>{t("apps.upload.noteHelp")}</Field.HelperText>
          <CharCount value={note} max={APP_LIMITS.note} testId="app-version-form-note-count" />
        </Field.Root>

        <Field.Root required>
          <Field.Label>{t("apps.upload.file")}</Field.Label>
          <Stack gap="2" w="full">
            {file && (
              <Flex align="center" gap="2" borderWidth="1px" borderRadius="md" px="3" py="2" data-testid="app-version-form-picked">
                <Icon as={FileArchive} boxSize="4" color="fg.muted" />
                <Stack gap="0" flex="1" minW="0">
                  <Text fontSize="sm" lineClamp={1}>
                    {file.name}
                  </Text>
                  <Text fontSize="xs" color="fg.muted" lineClamp={1} data-testid="app-version-form-saved-as">
                    {formatFileSize(file.size)}
                    {version.trim() !== "" && ` · ${t("apps.upload.savedAs", { file: downloadName(app.name, version, file.name) })}`}
                  </Text>
                </Stack>
                <IconButton
                  size="xs"
                  variant="ghost"
                  aria-label={t("apps.upload.removeFile")}
                  disabled={uploading}
                  data-testid="app-version-form-remove"
                  onClick={() => {
                    setFile(null);
                    setPickerKey((k) => k + 1);
                  }}
                >
                  <Icon as={X} boxSize="4" />
                </IconButton>
              </Flex>
            )}

            <FileUpload.Root
              key={pickerKey}
              maxFiles={1}
              disabled={uploading}
              onFileChange={(details) => pick(details.acceptedFiles[0])}
            >
              <FileUpload.HiddenInput data-testid="app-version-form-file" />
              <FileUpload.Trigger asChild>
                <Button variant="outline" colorPalette="brand" disabled={uploading} data-testid="app-version-form-pick">
                  <Icon as={Paperclip} boxSize="4" />
                  {file ? t("apps.upload.replace") : t("apps.upload.pick")}
                </Button>
              </FileUpload.Trigger>
            </FileUpload.Root>

            {tooBig && (
              <Text color="fg.error" fontSize="sm" data-testid="app-version-form-too-big">
                {tooBig}
              </Text>
            )}
            <Text fontSize="xs" color="fg.muted">
              {t("apps.upload.fileHelp")}
            </Text>
          </Stack>
        </Field.Root>

        {uploading && (
          <Stack gap="1.5" data-testid="app-version-form-progress" data-percent={progress}>
            <Text fontSize="sm" color="fg.muted">
              {t("apps.upload.uploading", { percent: Math.round(progress) })}
            </Text>
            <Progress.Root value={progress} colorPalette="brand" size="sm">
              <Progress.Track>
                <Progress.Range />
              </Progress.Track>
            </Progress.Root>
          </Stack>
        )}
      </Stack>
    </AppsPopup>
  );
}
