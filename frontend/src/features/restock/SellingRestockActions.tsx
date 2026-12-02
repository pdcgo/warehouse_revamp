import { useState } from "react";
import type { MouseEvent, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCanWrite } from "../team/TeamContext";
import { useLocation, useNavigate } from "react-router-dom";
import { Alert, Button, Field, HStack, Icon, RadioGroup, Stack, Text, Textarea, chakra } from "@chakra-ui/react";
import { Ban, NotebookText, PackageX, Pencil, PencilLine, Tag } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { useCancelRestockRequest, useMarkLostRestockRequest } from "./queries";
import { committedValue } from "./summary";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { formatRupiahNumber } from "../../lib/money";
import { CompactActions } from "../../components/chrome/CompactActions";
import { RowMenu, RowMenuButton, RowMenuDots } from "../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { fromHere } from "../../lib/cameFrom";
import { RestockNotesDialog } from "./RestockNotesDialog";

// WHAT THE SELLING TEAM MAY DO TO ITS RESTOCK, BY STATUS — the one matrix both the selling list's row menu and the
// selling detail's header read (the-warehouse-signs-and-accepts-the-team-does-the-rest):
//
//   ongoing  → Edit · Cancel · Mark Lost   everything is still the team's to change (a-restock-is-edited-only-while-
//                                          ongoing, a-restock-is-cancelled-only-while-ongoing, lost-is-set-only-before-
//                                          the-box-arrives)
//   arrived  → Edit Lines                  the box is in the building; only the lines move
//                                          (the-lines-stay-editable-until-accepted) — the SAME edit route, whose form
//                                          applies the arrived rules
//   accepted · lost · cancelled → nothing  a record of what happened
//
// …and, on the list only, Catatan in every status (`withNotes`, the-list-opens-the-notes-in-a-dialog): the notes are
// read whatever the status, and the selling team's is edited while it is on its way. The restock's page shows them in a
// section of its own, so it does not offer them. Likewise *Ubah Tag*, in every status, for whoever may tag the restock
// (`onTags` — the list asks tagQueries `mayTagRestock`, the restock pages' gate; #234, ubah-tag-is-in-every-tagged-lists-
// row-menu): it opens the restock pages' Tag box in the shared row-tag popup (RestockRowTags); the page has its own box.
//
// Signing for the box and accepting it are the WAREHOUSE's, and never appear here.
//
// ON THE LIST, NO BUTTON (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): the team's
// work on a restock ends once it is sent, so none of these is a row's next step — every one is in the row's menu, opened
// by the ⋯ at the row's end (`restock-actions-<id>`; the block's ⋯ sheet on a phone — a right-click opens nothing): the
// edits first (Ubah, Ubah Baris, then Ubah Tag), then Catatan, then Tandai Hilang, Batalkan last in red after a rule
// (`SellingRestockRowMenu` + `SellingRestockRowMenuDots`, `SellingRestockRowDots`). The restock's page keeps its buttons /
// phone icons.
export type SellingAction = "edit" | "editLines" | "cancel" | "markLost" | "notes" | "tags";

export function sellingActions(status: RestockRequestStatus): SellingAction[] {
  switch (status) {
    case RestockRequestStatus.ONGOING:
      return ["edit", "cancel", "markLost"];
    case RestockRequestStatus.ARRIVED:
      return ["editLines"];
    default:
      return [];
  }
}

const LOOK: Record<SellingAction, { icon: LucideIcon; labelKey: string; slug: string; danger?: boolean }> = {
  edit: { icon: Pencil, labelKey: "restock.actions.edit", slug: "edit" },
  editLines: { icon: PencilLine, labelKey: "restock.actions.editLines", slug: "edit-lines" },
  cancel: { icon: Ban, labelKey: "restock.actions.cancel", slug: "cancel", danger: true },
  markLost: { icon: PackageX, labelKey: "restock.actions.markLost", slug: "mark-lost" },
  notes: { icon: NotebookText, labelKey: "restock.actions.notes", slug: "notes" },
  tags: { icon: Tag, labelKey: "restock.tags.editItem", slug: "tags" },
};

/** The row menu's reading order — the edits (Ubah Tag the last of them), the notes, the status move; the risky cancel the
 *  menu draws last anyway. */
const ROW_ORDER: SellingAction[] = ["edit", "editLines", "tags", "notes", "markLost", "cancel"];

interface ActsOptions {
  /** The screen's ⚠ mark for the cancel dialog's warning (see SellingRestockActionsProps). */
  cancelReviewMark?: ReactNode;
  /** Offer Catatan, in every status — the list's rows. */
  withNotes?: boolean;
  /** Offer *Ubah Tag*, in every status — a list's row, given only when the reader may tag (`mayTagRestock`). It opens
   *  the row's tag popup, which the list mounts. */
  onTags?: () => void;
}

/** What this restock offers the reader now, what pressing one does, and the dialog of the one pressed. */
function useSellingRestockActs(request: RestockRequest, teamId: bigint, { cancelReviewMark, withNotes = false, onTags }: ActsOptions) {
  const navigate = useNavigate();
  const location = useLocation();
  const [dialog, setDialog] = useState<"" | "cancel" | "markLost" | "notes">("");
  // Nothing to change here while the admin team monitors the team (the-admin-team-monitors-read-only) — the notes are
  // still there to read.
  const writable = useCanWrite();

  const actions: SellingAction[] = [
    ...(writable ? sellingActions(request.status) : []),
    ...(onTags ? (["tags"] as const) : []),
    ...(withNotes ? (["notes"] as const) : []),
  ];

  const id = request.id.toString();

  function run(action: SellingAction) {
    switch (action) {
      case "edit":
      case "editLines":
        // The form returns here — the list, filters and all, or the restock's page (a-form-returns-where-it-was-opened).
        navigate(`/inventories/restock/${id}/edit`, { state: fromHere(location) });
        return;
      case "tags":
        onTags?.();
        return;
      case "cancel":
      case "markLost":
      case "notes":
        setDialog(action);
        return;
    }
  }

  // Mounted only while open, so each opening starts from an unanswered question.
  const dialogs = (
    <>
      {dialog === "cancel" && (
        <CancelRestockDialog request={request} teamId={teamId} reviewMark={cancelReviewMark} onClose={() => setDialog("")} />
      )}
      {dialog === "markLost" && <MarkLostDialog request={request} teamId={teamId} onClose={() => setDialog("")} />}
      {dialog === "notes" && (
        <RestockNotesDialog open onOpenChange={(open) => !open && setDialog("")} teamId={teamId} requestId={request.id} />
      )}
    </>
  );

  return { actions, run, dialogs };
}

export interface SellingRestockActionsProps {
  request: RestockRequest;
  teamId: bigint;
  /**
   * `buttons` — each action a labelled button (a desktop header, where there is room to name them). `compact` — a phone
   * header's: each action its icon, past two all of them in one ⋯ (a-phone-header-action-is-an-icon). A list row draws
   * its menu with `SellingRestockRowMenu` / `SellingRestockRowDots`.
   */
  variant: "buttons" | "compact";
  /**
   * The screen's ⚠ mark for the cancel dialog's warning — nothing checks a cancellation yet
   * (a-restock-cancel-warns-it-will-be-checked). Each screen numbers it in its own pending list.
   */
  cancelReviewMark?: ReactNode;
  /** Appended to every test id — a second copy of the same actions (a sticky title bar) passes `-sticky`. */
  idSuffix?: string;
  /** Offer Catatan, in every status (the-list-opens-the-notes-in-a-dialog). */
  withNotes?: boolean;
}

// The actions, and the two dialogs behind them. Nothing renders when the status allows nothing — a disabled button
// would offer an act the server can only refuse.
export function SellingRestockActions({
  request,
  teamId,
  variant,
  cancelReviewMark,
  idSuffix = "",
  withNotes = false,
}: SellingRestockActionsProps) {
  const { t } = useTranslation();
  const { actions, run, dialogs } = useSellingRestockActs(request, teamId, { cancelReviewMark, withNotes });
  if (actions.length === 0) return null;

  const id = request.id.toString();

  return (
    <>
      {variant === "compact" ? (
        <CompactActions
          menuLabel={t("restock.actions.menu")}
          menuTestId={`restock-actions-${id}${idSuffix}`}
          actions={actions.map((action) => ({
            id: action,
            label: t(LOOK[action].labelKey),
            icon: LOOK[action].icon,
            danger: LOOK[action].danger,
            testId: `restock-action-${LOOK[action].slug}-${id}${idSuffix}`,
            onClick: () => run(action),
          }))}
        />
      ) : (
        <HStack gap="2" wrap="wrap">
          {actions.map((action) => (
            <Button
              key={action}
              variant="outline"
              colorPalette={LOOK[action].danger ? "error" : undefined}
              data-testid={`restock-action-${LOOK[action].slug}-${id}${idSuffix}`}
              onClick={() => run(action)}
            >
              <Icon as={LOOK[action].icon} boxSize="4" />
              {t(LOOK[action].labelKey)}
            </Button>
          ))}
        </HStack>
      )}

      {dialogs}
    </>
  );
}

/** A list row's items (`restock-action-<slug>-<id>`, as the ⋯ had them) in the menu's order, its title and dialogs. */
function useRowItems(request: RestockRequest, teamId: bigint, cancelReviewMark: ReactNode, onTags: (() => void) | undefined) {
  const { t } = useTranslation();
  const { actions, run, dialogs } = useSellingRestockActs(request, teamId, { cancelReviewMark, withNotes: true, onTags });
  const id = request.id.toString();
  const items: RowMenuItem[] = ROW_ORDER.filter((action) => actions.includes(action)).map((action) => ({
    id: action,
    label: t(LOOK[action].labelKey),
    icon: LOOK[action].icon,
    danger: LOOK[action].danger,
    testId: `restock-action-${LOOK[action].slug}-${id}`,
    onSelect: () => run(action),
  }));

  return { title: t("restock.actions.rowMenuTitle", { id }), items, dialogs };
}

/**
 * A DESKTOP ROW of the selling list: its ⋯ (`SellingRestockRowMenuDots`, in the row's last cell) — and only it — opens
 * the restock's acts and Catatan; no button. The dialogs are mounted beside the row, so a click in one never opens the
 * restock.
 */
export function SellingRestockRowMenu({
  request,
  teamId,
  cancelReviewMark,
  onTags,
  children,
}: {
  request: RestockRequest;
  teamId: bigint;
  cancelReviewMark?: ReactNode;
  /** *Ubah Tag* — given only when the reader may tag (`mayTagRestock`); the list mounts the popup it opens. */
  onTags?: () => void;
  /** The row — one element taking a ref and props. */
  children: ReactElement;
}) {
  const { title, items, dialogs } = useRowItems(request, teamId, cancelReviewMark, onTags);

  return (
    <>
      <RowMenu title={title} items={items} testId={`restock-menu-${request.id}`}>
        {children}
      </RowMenu>
      {dialogs}
    </>
  );
}

/** A DESKTOP ROW's ⋯ (`restock-actions-<id>`, as before) — inside `SellingRestockRowMenu`'s row, its last cell. */
export function SellingRestockRowMenuDots({ request }: { request: RestockRequest }) {
  const { t } = useTranslation();

  return <RowMenuDots label={t("restock.actions.menu")} testId={`restock-actions-${request.id}`} />;
}

const stop = (e: MouseEvent) => e.stopPropagation();

/** A PHONE BLOCK's ⋯ (`restock-actions-<id>`, as before): the same items as a bottom sheet. */
export function SellingRestockRowDots({
  request,
  teamId,
  cancelReviewMark,
  onTags,
}: {
  request: RestockRequest;
  teamId: bigint;
  cancelReviewMark?: ReactNode;
  /** *Ubah Tag* — given only when the reader may tag (`mayTagRestock`); the list mounts the sheet it opens. */
  onTags?: () => void;
}) {
  const { t } = useTranslation();
  const { title, items, dialogs } = useRowItems(request, teamId, cancelReviewMark, onTags);

  return (
    <>
      <RowMenuButton title={title} items={items} label={t("restock.actions.menu")} testId={`restock-actions-${request.id}`} menuTestId={`restock-menu-${request.id}`} />
      {/* The dialogs — portalled, but a click in one bubbles through React's tree to the block: it stops here. */}
      <chakra.span display="contents" onClick={stop}>
        {dialogs}
      </chakra.span>
    </>
  );
}

// CANCEL — and it ASKS whether the money came back (a-restock-names-its-paying-account). Yes refunds the paying
// account; no posts nothing. There is no default: either answer moves money differently, so the confirm waits.
function CancelRestockDialog({
  request,
  teamId,
  reviewMark,
  onClose,
}: {
  request: RestockRequest;
  teamId: bigint;
  reviewMark?: ReactNode;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const cancel = useCancelRestockRequest();
  const [answer, setAnswer] = useState<"" | "yes" | "no">("");

  async function confirm() {
    try {
      await cancel.mutateAsync({ teamId, requestId: request.id, moneyReturned: answer === "yes" });
      toaster.create({ type: "success", title: t("restock.actions.toast.cancelled") });
    } catch (err) {
      toaster.create({ type: "error", title: t("restock.actions.toast.cancelFailed"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("restock.cancel.title", { id: request.id.toString() })}
      message={t("restock.cancel.message")}
      confirmLabel={t("restock.cancel.confirm")}
      dismissLabel={t("restock.cancel.keep")}
      confirmDisabled={answer === ""}
      onConfirm={confirm}
    >
      {/* A CANCELLATION IS CHECKED (owner: *"untuk cancel order kasih warning akan diperiksa katanya"*,
          a-restock-cancel-warns-it-will-be-checked) — said before the confirm, in the warning tone, so nobody cancels
          thinking it goes unseen. Who checks it, and how, is not on this screen. */}
      <Alert.Root status="warning" mb="field" data-testid="restock-cancel-review">
        <Alert.Indicator />
        <Alert.Title>
          <HStack gap="1.5">
            {t("restock.cancel.review")}
            {reviewMark}
          </HStack>
        </Alert.Title>
      </Alert.Root>
      <Field.Root required>
        <Field.Label>
          <HStack gap="1.5">
            {t("restock.cancel.moneyQuestion")}
            <Field.RequiredIndicator />
          </HStack>
        </Field.Label>
        <RadioGroup.Root
          value={answer}
          onValueChange={(e) => setAnswer((e.value ?? "") as "yes" | "no")}
          data-testid="restock-cancel-money"
        >
          <Stack gap="2" pt="1">
            <RadioGroup.Item value="yes" data-testid="restock-cancel-money-yes">
              <RadioGroup.ItemHiddenInput />
              <RadioGroup.ItemIndicator />
              <RadioGroup.ItemText>{t("restock.cancel.moneyYes")}</RadioGroup.ItemText>
            </RadioGroup.Item>
            <RadioGroup.Item value="no" data-testid="restock-cancel-money-no">
              <RadioGroup.ItemHiddenInput />
              <RadioGroup.ItemIndicator />
              <RadioGroup.ItemText>{t("restock.cancel.moneyNo")}</RadioGroup.ItemText>
            </RadioGroup.Item>
          </Stack>
        </RadioGroup.Root>
        <Field.HelperText>
          {t("restock.cancel.moneyHint", { amount: formatRupiahNumber(committedValue(request)) })}
        </Field.HelperText>
      </Field.Root>
    </ConfirmDialog>
  );
}

// MARK LOST — the parcel never came (lost-is-set-only-before-the-box-arrives). The reason is optional and rides on the
// trail row. Not final: a box that turns up after all is signed for as arrived (a-late-lost-box-is-signed-for-as-
// arrived), which is why the message says so — this is a status, not a write-off.
function MarkLostDialog({
  request,
  teamId,
  onClose,
}: {
  request: RestockRequest;
  teamId: bigint;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const markLost = useMarkLostRestockRequest();
  const [description, setDescription] = useState("");

  async function confirm() {
    try {
      await markLost.mutateAsync({ teamId, requestId: request.id, description: description.trim() });
      toaster.create({ type: "success", title: t("restock.actions.toast.lost") });
    } catch (err) {
      toaster.create({ type: "error", title: t("restock.actions.toast.lostFailed"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("restock.lost.title", { id: request.id.toString() })}
      message={t("restock.lost.message")}
      confirmLabel={t("restock.lost.confirm")}
      dismissLabel={t("restock.lost.keep")}
      onConfirm={confirm}
    >
      <Field.Root>
        <Field.Label>
          <HStack gap="1.5">
            {t("restock.lost.reason")}
          </HStack>
        </Field.Label>
        <Textarea
          value={description}
          maxLength={200}
          rows={2}
          placeholder={t("restock.lost.reasonPlaceholder")}
          data-testid="restock-lost-reason"
          onChange={(e) => setDescription(e.target.value)}
        />
        <Field.HelperText>
          <Text as="span">{t("restock.lost.reasonHint")}</Text>
        </Field.HelperText>
      </Field.Root>
    </ConfirmDialog>
  );
}
