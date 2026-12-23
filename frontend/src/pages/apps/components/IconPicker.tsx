import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, FileUpload, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { ImagePlus, RefreshCw, Trash2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { APP_LIMITS, iconRefusal } from "../limits";
import { AppIcon } from "./AppIcon";
import { formatFileSize } from "../../../lib/fileSize";

// THE ICON PICKER in Tambah / Ubah Aplikasi (apps-get-a-detail-page-an-icon-and-a-markdown-guide, *the icon*: *"optional;
// Root adds, replaces or removes it in Tambah / Ubah aplikasi; a square PNG, JPG or WebP up to 1 MB"*).
//
//   [ S ]  Belum ada ikon                  [ Pilih ]
//   [img]  icon.png · 240 KB               [ Ganti ] [ Hapus ]
//          PNG, JPG atau WebP persegi, maksimal 1 MB …
//          ✕ big.png berukuran 2,4 MB — ikon maksimal 1 MB …     ← said here, before anything goes up
//
// The preview is the detail page's own AppIcon: the picked file, or the app's icon now, or — with none — the letter tile
// the app will show. The pick is CHECKED HERE, before any upload (`iconRefusal`, limits.ts): not a PNG / JPG / WebP, or
// over 1 MB, is refused inside the dialog and the icon stays as it was. Nothing is uploaded by the picker — it hands the
// File to its caller (`value`: a File picked, `null` removed, `undefined` untouched); the live build sends it on save.
//
// Test ids, from `testId`: `<testId>-preview` (AppIcon, `data-kind`), `<testId>-caption`, `<testId>-input`,
// `<testId>-pick` (Pilih / Ganti, `data-action`), `<testId>-remove`, `<testId>-refusal` (`data-reason`).
export function IconPicker({
  name,
  currentUrl,
  value,
  onChange,
  glyph,
  testId,
}: {
  /** The app's name as typed — the letter tile's letter and colour. */
  name: string;
  /** The icon the app has now — "" when none. */
  currentUrl: string;
  /** A File picked, `null` removed, `undefined` untouched. */
  value: File | null | undefined;
  onChange: (value: File | null | undefined) => void;
  /** A built-in app's glyph (the MCP's `Bot`) — what shows with no icon, in place of the letter. */
  glyph?: LucideIcon;
  testId: string;
}) {
  const { t } = useTranslation();
  const [refusal, setRefusal] = useState<{ reason: "type" | "size"; text: string } | null>(null);
  // A local preview of the picked file, released when it is replaced or the dialog goes.
  const pickedUrl = useMemo(() => (value ? URL.createObjectURL(value) : ""), [value]);
  useEffect(() => () => (pickedUrl ? URL.revokeObjectURL(pickedUrl) : undefined), [pickedUrl]);

  const shownUrl = value ? pickedUrl : value === null ? "" : currentUrl;
  const hasIcon = shownUrl !== "";

  function pick(file: File | undefined) {
    if (!file) return;
    const why = iconRefusal(file);
    if (why !== null) {
      setRefusal({
        reason: why,
        text:
          why === "type"
            ? t("apps.icon.wrongType", { name: file.name })
            : t("apps.icon.tooBig", { name: file.name, size: formatFileSize(file.size), limit: formatFileSize(APP_LIMITS.iconBytes) }),
      });
      return;
    }
    setRefusal(null);
    onChange(file);
  }

  return (
    <Stack gap="1.5" data-testid={testId}>
      <Flex align="center" gap="3" wrap="wrap">
        <AppIcon name={name.trim() || "?"} url={shownUrl} size="detail" glyph={glyph} testId={`${testId}-preview`} />
        <Text fontSize="sm" color={hasIcon ? undefined : "fg.muted"} flex="1" minW="8rem" lineClamp={2} data-testid={`${testId}-caption`}>
          {value
            ? `${value.name} · ${formatFileSize(value.size)}`
            : hasIcon
              ? t("apps.icon.current")
              : glyph
                ? t("apps.connector.iconNone")
                : t("apps.icon.none")}
        </Text>
        <Flex gap="2" flexShrink={0}>
          {/* Remounted per pick, so picking the same file again is still a pick. */}
          <FileUpload.Root
            key={value ? `${value.name}:${value.lastModified}` : String(value)}
            accept="image/*"
            maxFiles={1}
            onFileChange={(details) => pick(details.acceptedFiles[0] ?? details.rejectedFiles[0]?.file)}
            w="auto"
          >
            <FileUpload.HiddenInput data-testid={`${testId}-input`} />
            <FileUpload.Trigger asChild>
              <Button size="xs" variant="outline" data-testid={`${testId}-pick`} data-action={hasIcon ? "replace" : "pick"}>
                <Icon as={hasIcon ? RefreshCw : ImagePlus} boxSize="4" />
                {hasIcon ? t("apps.icon.replace") : t("apps.icon.pick")}
              </Button>
            </FileUpload.Trigger>
          </FileUpload.Root>
          {hasIcon && (
            <Button
              size="xs"
              variant="ghost"
              colorPalette="error"
              color="fg.error"
              data-testid={`${testId}-remove`}
              onClick={() => {
                setRefusal(null);
                // A picked file over an app with no icon goes back to none; anything else is a removal.
                onChange(value && currentUrl === "" ? undefined : null);
              }}
            >
              <Icon as={Trash2} boxSize="4" />
              {t("apps.icon.remove")}
            </Button>
          )}
        </Flex>
      </Flex>
      {refusal && (
        <Text color="fg.error" fontSize="sm" data-testid={`${testId}-refusal`} data-reason={refusal.reason}>
          {refusal.text}
        </Text>
      )}
    </Stack>
  );
}
