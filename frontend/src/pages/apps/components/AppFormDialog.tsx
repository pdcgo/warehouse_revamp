import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Checkbox, Field, Fieldset, Flex, Icon, Input, Skeleton, Spinner, Stack, Text, Textarea } from "@chakra-ui/react";
import { Plus, Save } from "lucide-react";

import { teamTypeLabel } from "../../../components/badges/TeamTypeBadge";
import { toaster } from "../../../components/feedback/Toaster";
import { ReadyLine } from "../../../components/feedback/ReadyLine";
import type { ReadyLineItem } from "../../../components/feedback/ReadyLine";
import { CharCount } from "../../../components/inputs/CharCount";
import { MarkdownEditor } from "../../../components/markdown/MarkdownEditor";
import { rpcError } from "../../../api/clients";
import { glyphOf } from "../../../features/apps/connector";
import { useAppGet } from "../../../features/apps/queries";
import type { App } from "../../../gen/warehouse/app/v1/app_pb";
import type { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { useSeedOnce } from "../../../lib/useSeedOnce";
import { AppsRefused } from "../actions";
import type { AppDraft, AppsRefusal } from "../actions";
import { SHOW_TO_TYPES } from "../appsAccess";
import { APP_LIMITS } from "../limits";
import { AppsPopup } from "./AppsPopup";
import { IconPicker } from "./IconPicker";

/** The tick's test-id word — `app-form-show-root` / `-selling` / `-warehouse`. */
export const showToWord = (type: TeamType) => teamTypeLabel(type).toLowerCase();

// TAMBAH / UBAH APLIKASI (root-publishes-apps-and-the-teams-download-them, *an app*; apps-get-a-detail-page-an-icon-and-a-
// markdown-guide): the name (required, trimmed, unique, ≤ 80), the ICON (optional — the picker: PNG / JPG / WebP ≤ 1 MB,
// refused inside before any upload), the description (optional, a short *what it does*, ≤ 300), **Tampilkan untuk** —
// the ticks Root · Selling · Warehouse, at least one — and **Cara pakai**, the guide in Markdown (≤ 5000, Tulis /
// Pratinjau). The save stays off, and the ReadyLine by it says what is missing (a-save-button-says-what-it-waits-for),
// until a name is typed and a type ticked.
//
// ⚠ UBAH WAITS FOR THE GUIDE. AppUpdate replaces `usage` whole and AppList leaves it "" — so an edit opened from the list
// holds no guide. The form reads the app through AppGet and takes its guide ONCE (useSeedOnce, an answer given since the
// form opened); until then Simpan stays off and a loading line stands where the ready line goes, so a save can never wipe
// a guide it has not read. A read that fails says so there, and Simpan stays off.
//
// The icon goes up on the SAVE (actions.ts — a pick uploaded as an APP_ICON, then named; Hapus on the app's icon takes it
// off; an untouched icon sends neither). The server's refusals are said inside, each read from its AppServiceError case
// (actions.ts): a name another app has (the name field turns red), an icon refused — not confirmed, or another app's
// (`icon_taken`, the same ALREADY_EXISTS as a taken name, said in its own words under the icon).
//
// Test ids: app-form (-close, -body: the part that scrolls, -footer), -refusal (`data-reason`), -name, -name-count,
// -icon-field, -icon (the picker's own), -description, -description-count, -show-to(-field), -show-<type>, -usage-field,
// -usage (the editor's own), -usage-loading, -loading, -load-failed, -ready, -save.
//
// UBAH OF THE BUILT-IN AGEN AI (MCP) (the-mcp-app-prototype-is-accepted, *Root's Ubah*): the same dialog — name,
// description, icon, ticks, guide — its icon picker speaking of the Bot glyph its tile shows with no icon (glyphOf, by
// the app's key) instead of the first letter.
export function AppFormDialog({
  app,
  teamId,
  phone,
  onClose,
  onSave,
}: {
  /** Ubah — the app (a list row or the page's AppGet); Tambah — none. */
  app?: App;
  /** The current team — Ubah reads the app's guide as it sees the app. */
  teamId: bigint | undefined;
  phone: boolean;
  onClose: () => void;
  onSave: (draft: AppDraft) => Promise<void>;
}) {
  const { t } = useTranslation();
  const editing = app !== undefined;
  // A built-in app's glyph (the MCP's Bot) — what its tile shows with no icon, in place of the letter.
  const glyph = glyphOf(app);
  const [name, setName] = useState(app?.name ?? "");
  const [description, setDescription] = useState(app?.description ?? "");
  const [showTo, setShowTo] = useState<TeamType[]>(app?.showTo ?? []);
  const [icon, setIcon] = useState<File | null | undefined>(undefined);
  const [usage, setUsage] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ reason: AppsRefusal; text: string } | null>(null);

  // A REFUSAL UNDER THE FOLD (the-app-dialog-scrolls-inside-its-box, ⚠ my spec): the form scrolls inside its box, so a
  // save pressed with the guide in view would put the refusal — and the name field under it — above what is shown. It
  // scrolls into view inside the box. (The save stays off until the form is complete, so the server's refusal is the
  // only error a Simpan can raise.)
  const refusalRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (refusal) refusalRef.current?.scrollIntoView({ block: "nearest" });
  }, [refusal]);

  // Ubah's read of the whole app — the one that carries the guide.
  const full = useAppGet({ teamId, appId: app?.id, editing: true });
  const answer = full.data;
  const seeded = useSeedOnce(`${teamId}:${app?.id}`, editing && full.isFetchedAfterMount && answer != null, () => {
    setUsage(answer?.usage ?? "");
  });
  const guideReady = !editing || seeded;
  const loadFailed = editing && !seeded && full.isFetchedAfterMount && (full.isError || answer === null);

  const missing: ReadyLineItem[] = [
    ...(name.trim() === "" ? [{ id: "name", label: t("apps.form.missingName") }] : []),
    ...(showTo.length === 0 ? [{ id: "show-to", label: t("apps.form.missingShowTo") }] : []),
  ];

  const tick = (type: TeamType, on: boolean) =>
    setShowTo((now) => SHOW_TO_TYPES.filter((each) => (each === type ? on : now.includes(each))));

  async function save() {
    setBusy(true);
    setRefusal(null);
    const draft: AppDraft = { name: name.trim(), description: description.trim(), showTo, usage: usage.trim(), icon };
    try {
      await onSave(draft);
      toaster.create({ type: "success", title: t(editing ? "apps.form.saved" : "apps.form.created", { name: draft.name }) });
      onClose();
    } catch (err) {
      if (err instanceof AppsRefused && err.reason === "name-taken") {
        setRefusal({ reason: "name-taken", text: t("apps.form.nameTaken", { name: draft.name }) });
      } else if (err instanceof AppsRefused && err.reason === "icon-refused") {
        setRefusal({ reason: "icon-refused", text: t("apps.icon.refused", { reason: rpcError(err.cause) }) });
      } else {
        toaster.create({ type: "error", title: rpcError(err) });
      }
    } finally {
      setBusy(false);
    }
  }

  const status = loadFailed ? (
    <Text fontSize="xs" color="fg.error" data-testid="app-form-load-failed">
      {t("apps.form.loadFailed", { reason: full.isError ? rpcError(full.error) : t("apps.detail.notFoundTitle") })}
    </Text>
  ) : !guideReady ? (
    <Flex align="center" gap="1.5" fontSize="xs" color="fg.muted" data-testid="app-form-loading">
      <Spinner size="xs" />
      {t("apps.form.loadingUsage")}
    </Flex>
  ) : (
    <ReadyLine missing={missing} readyLabel={editing ? t("apps.form.readySave") : t("apps.form.readyCreate")} testId="app-form-ready" />
  );

  return (
    <AppsPopup
      open
      onOpenChange={(open) => !open && onClose()}
      phone={phone}
      testId="app-form"
      title={editing ? t("apps.form.editTitle") : t("apps.form.addTitle")}
      footer={
        <Flex align="center" gap="3" w="full" wrap="wrap" justify="flex-end">
          {status}
          <Button
            colorPalette="brand"
            loading={busy}
            disabled={missing.length > 0 || !guideReady}
            data-testid="app-form-save"
            onClick={() => void save()}
          >
            <Icon as={editing ? Save : Plus} boxSize="4" />
            {editing ? t("apps.form.save") : t("apps.form.create")}
          </Button>
        </Flex>
      }
    >
      <Stack gap="card">
        {refusal && (
          <Text ref={refusalRef} color="fg.error" fontSize="sm" data-testid="app-form-refusal" data-reason={refusal.reason}>
            {refusal.text}
          </Text>
        )}

        <Field.Root required invalid={refusal?.reason === "name-taken"}>
          <Field.Label>{t("apps.form.name")}</Field.Label>
          <Input
            value={name}
            maxLength={APP_LIMITS.name}
            placeholder={t("apps.form.namePlaceholder")}
            data-testid="app-form-name"
            onChange={(e) => {
              setName(e.target.value);
              if (refusal?.reason === "name-taken") setRefusal(null);
            }}
          />
          <CharCount value={name} max={APP_LIMITS.name} testId="app-form-name-count" />
        </Field.Root>

        <Field.Root data-testid="app-form-icon-field">
          <Field.Label>{t("apps.icon.label")}</Field.Label>
          <IconPicker
            name={name}
            currentUrl={(answer ?? app)?.iconUrl ?? ""}
            value={icon}
            onChange={(next) => {
              setIcon(next);
              if (refusal?.reason === "icon-refused") setRefusal(null);
            }}
            glyph={glyph}
            testId="app-form-icon"
          />
          <Field.HelperText>{glyph ? t("apps.connector.iconHelp") : t("apps.icon.help")}</Field.HelperText>
        </Field.Root>

        <Field.Root>
          <Field.Label>{t("apps.form.description")}</Field.Label>
          <Textarea
            rows={4}
            value={description}
            maxLength={APP_LIMITS.description}
            placeholder={t("apps.usage.descriptionPlaceholder")}
            data-testid="app-form-description"
            onChange={(e) => setDescription(e.target.value)}
          />
          <Field.HelperText>{t("apps.usage.descriptionHelp")}</Field.HelperText>
          <CharCount value={description} max={APP_LIMITS.description} testId="app-form-description-count" />
        </Field.Root>

        {/* A FIELDSET, not a Field: a Field hands its one control id to every checkbox inside it, so each tick's label
            pointed at the first box and every click ticked Root. */}
        <Fieldset.Root spaceY="1.5" data-testid="app-form-show-to-field">
          {/* Drawn as every Field label is (theme.ts `field.label`): 13px bold, its required star after it. */}
          <Fieldset.Legend
            fontSize="0.8125rem"
            lineHeight="1.25rem"
            fontWeight="bold"
            color="fg.label"
            _after={{ content: '"*" / ""', color: "fg.error", ms: "1" }}
          >
            {t("apps.form.showTo")}
          </Fieldset.Legend>
          <Flex gap="5" wrap="wrap" pt="1" data-testid="app-form-show-to">
            {SHOW_TO_TYPES.map((type) => (
              <Checkbox.Root
                key={type}
                checked={showTo.includes(type)}
                onCheckedChange={(e) => tick(type, e.checked === true)}
                data-testid={`app-form-show-${showToWord(type)}`}
              >
                <Checkbox.HiddenInput />
                <Checkbox.Control />
                <Checkbox.Label>{teamTypeLabel(type)}</Checkbox.Label>
              </Checkbox.Root>
            ))}
          </Flex>
          <Fieldset.HelperText fontSize="xs">{t("apps.form.showToHelp")}</Fieldset.HelperText>
        </Fieldset.Root>

        <Field.Root data-testid="app-form-usage-field">
          <Field.Label>{t("apps.usage.label")}</Field.Label>
          {/* Never an editor before the guide is read — what was typed into it would be the guide the seed then replaces. */}
          {guideReady ? (
            <MarkdownEditor value={usage} onChange={setUsage} max={APP_LIMITS.usage} placeholder={t("apps.usage.placeholder")} testId="app-form-usage" />
          ) : (
            <Skeleton h="10rem" w="full" rounded="l2" data-testid="app-form-usage-loading" />
          )}
          <Field.HelperText>{t("apps.usage.help")}</Field.HelperText>
        </Field.Root>
      </Stack>
    </AppsPopup>
  );
}
