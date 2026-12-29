import { useState } from "react";
import type { MouseEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useCanWrite, useTeam } from "../team/TeamContext";
import { useLocation, useNavigate } from "react-router-dom";
import { Alert, Box, Button, Field, Flex, HStack, Icon, RadioCard, SimpleGrid, Stack, Text, Textarea, chakra } from "@chakra-ui/react";
import {
  ArrowRight,
  Ban,
  CircleCheck,
  HandCoins,
  Hourglass,
  NotebookText,
  PackageX,
  Pencil,
  PencilLine,
  Tag,
  TriangleAlert,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { useCancelRestockRequest, useMarkLostRestockRequest } from "./queries";
import { canCreateBatch, isCreatedBatch } from "./createBatchRules";
import { committedValue } from "./summary";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { formatRupiahNumber } from "../../lib/money";
import { CompactActions } from "../../components/chrome/CompactActions";
import { FootActions } from "../../components/chrome/FootActions";
import { RowMenu, RowMenuButton, RowMenuDots, RowMenuSheet } from "../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { fromHere } from "../../lib/cameFrom";
import { RestockNotesDialog } from "./RestockNotesDialog";
import { RestockIdentityCard } from "./RestockIdentityCard";
import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";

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
// A CREATED BATCH (the-selling-owner-creates-a-batch — `kind` CREATE_BATCH, created straight at arrived) is the selling
// Owner's and up's alone, and stays theirs until Terima (⚠ the decision's readings, *cancel* and *edit*):
//
//   arrived  → Edit Lines · Cancel         for the Owner and up (`canCreateBatch`) — its lines at their unit price, and a
//                                          cancel that asks no money question (it paid nothing); the Admin and CS get
//                                          nothing, as the server refuses them (create_batch_owner_only)
//   accepted · cancelled → nothing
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

export function sellingActions(
  request: Pick<RestockRequest, "status" | "kind">,
  /** The reader may create a batch (`canCreateBatch`) — the only one who may change a created batch. */
  createsBatch: boolean,
): SellingAction[] {
  if (isCreatedBatch(request)) {
    return request.status === RestockRequestStatus.ARRIVED && createsBatch ? ["editLines", "cancel"] : [];
  }

  switch (request.status) {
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
  /** Offer Catatan, in every status — the list's rows. */
  withNotes?: boolean;
  /** Offer *Ubah Tag*, in every status — a list's row, given only when the reader may tag (`mayTagRestock`). It opens
   *  the row's tag popup, which the list mounts. */
  onTags?: () => void;
}

/** What this restock offers the reader now, what pressing one does, and the dialog of the one pressed. */
function useSellingRestockActs(request: RestockRequest, teamId: bigint, { withNotes = false, onTags }: ActsOptions) {
  const navigate = useNavigate();
  const location = useLocation();
  const [dialog, setDialog] = useState<"" | "cancel" | "markLost" | "notes">("");
  // Nothing to change here while the admin team monitors the team (the-admin-team-monitors-read-only) — the notes are
  // still there to read.
  const writable = useCanWrite();
  const { current } = useTeam();

  const actions: SellingAction[] = [
    ...(writable ? sellingActions(request, canCreateBatch(current)) : []),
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
      {dialog === "cancel" && <CancelRestockDialog request={request} teamId={teamId} onClose={() => setDialog("")} />}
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
   * its menu with `SellingRestockRowMenu` / `SellingRestockRowDots`. `foot` — a phone page's: the main act (the edit) a big button at the foot
   * of the screen, a second its icon, the rest behind ⋯ in a drawer (FootActions,
   * a-phone-pages-main-act-is-the-big-button-at-the-foot).
   */
  variant: "buttons" | "compact" | "foot";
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
  idSuffix = "",
  withNotes = false,
}: SellingRestockActionsProps) {
  const { t } = useTranslation();
  const { actions, run, dialogs } = useSellingRestockActs(request, teamId, { withNotes });
  if (actions.length === 0) return null;

  const id = request.id.toString();

  return (
    <>
      {variant === "foot" ? (
        <FootActions
          menuLabel={t("restock.actions.menu")}
          menuTestId={`restock-actions-${id}${idSuffix}`}
          testId="restock-detail-foot"
          actions={actions.map((action) => ({
            id: action,
            label: t(LOOK[action].labelKey),
            icon: LOOK[action].icon,
            danger: LOOK[action].danger,
            // The edit leads: it is what the team comes back to its restock to do.
            primary: action === "edit" || action === "editLines",
            testId: `restock-action-${LOOK[action].slug}-${id}${idSuffix}`,
            onClick: () => run(action),
          }))}
        />
      ) : variant === "compact" ? (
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
function useRowItems(request: RestockRequest, teamId: bigint, onTags: (() => void) | undefined) {
  const { t } = useTranslation();
  const { actions, run, dialogs } = useSellingRestockActs(request, teamId, { withNotes: true, onTags });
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
  onTags,
  children,
}: {
  request: RestockRequest;
  teamId: bigint;
  /** *Ubah Tag* — given only when the reader may tag (`mayTagRestock`); the list mounts the popup it opens. */
  onTags?: () => void;
  /** The row — one element taking a ref and props. */
  children: ReactElement;
}) {
  const { title, items, dialogs } = useRowItems(request, teamId, onTags);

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
  onTags,
}: {
  request: RestockRequest;
  teamId: bigint;
  /** *Ubah Tag* — given only when the reader may tag (`mayTagRestock`); the list mounts the sheet it opens. */
  onTags?: () => void;
}) {
  const { t } = useTranslation();
  const { title, items, dialogs } = useRowItems(request, teamId, onTags);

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

/**
 * A PHONE BLOCK HELD (owner, 2026-12-21, a-phone-restock-card-opens-its-acts-when-held): the block draws no ⋯ — a tap opens
 * the restock, a HOLD opens these items as a bottom sheet (`restock-menu-<id>`, the ⋯'s sheet). Mount it BESIDE the block:
 * the sheet and the dialogs behind its items are portalled, and a click in them must not reach the block's own tap.
 */
export function SellingRestockRowSheet({
  request,
  teamId,
  onTags,
  open,
  onOpenChange,
}: {
  request: RestockRequest;
  teamId: bigint;
  onTags?: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { title, items, dialogs } = useRowItems(request, teamId, onTags);

  return (
    <>
      <RowMenuSheet title={title} items={items} open={open} onOpenChange={onOpenChange} menuTestId={`restock-menu-${request.id}`} />
      <chakra.span display="contents" onClick={stop}>
        {dialogs}
      </chakra.span>
    </>
  );
}

// CANCEL — and it ASKS whether the money came back (a-restock-names-its-paying-account). Yes refunds the paying
// account; no posts nothing. There is no default: either answer moves money differently, so the confirm waits.
//
// A CANCEL IS JUST A CANCEL (owner, 2026-12-09: *"cancel is just cancel, not diperiksa"* — the 🔄 on
// a-restock-cancel-warns-it-will-be-checked): nobody reviews one, so the dialog warns of no check — its message and the
// money question, nothing more. The "akan diperiksa" warning and its ⚠ `cancelReview` mark went with that answer.
//
// A CREATED BATCH asks no money question (the-selling-owner-creates-a-batch: *nothing comes back at a cancel*) — it paid
// nothing, so the confirm is open at once, `money_returned` is sent false (the server ignores it on one), and a muted
// line says why. ⚠ my spec: its title *Batalkan Buat Batch #N* and that line; the card, the cannot-be-undone warning and
// the status move stay as a restock's.
function CancelRestockDialog({
  request,
  teamId,
  onClose,
}: {
  request: RestockRequest;
  teamId: bigint;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const cancel = useCancelRestockRequest();
  const [answer, setAnswer] = useState<"" | "yes" | "no">("");
  const created = isCreatedBatch(request);

  async function confirm() {
    try {
      await cancel.mutateAsync({ teamId, requestId: request.id, moneyReturned: !created && answer === "yes" });
      toaster.create({ type: "success", title: t("restock.actions.toast.cancelled") });
    } catch (err) {
      toaster.create({ type: "error", title: t("restock.actions.toast.cancelFailed"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(created ? "restock.createBatch.cancelTitle" : "restock.cancel.title", { id: request.id.toString() })}
      confirmLabel={t("restock.cancel.confirm")}
      dismissLabel={t("restock.cancel.keep")}
      // A phone's acts open from the bottom (owner, 2026-12-21, a-phones-restock-acts-are-drawers).
      sheetOnPhone
      confirmDisabled={!created && answer === ""}
      onConfirm={confirm}
    >
      <Stack gap="field">
        <RestockIdentityCard request={request} testId="restock-cancel-identity" />
        {/* A CANCEL CANNOT BE UNDONE — said as a warning on a grey ground under the restock's card, as Tandai Tiba's
            check-first (owner, 2026-12-21, a-restock-cancel-warns-it-cannot-be-undone). */}
        <Alert.Root status="warning" bg="bg.muted" color="fg" data-testid="restock-cancel-warning">
          <Alert.Indicator color="warning.fg">
            <Icon as={TriangleAlert} />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title fontWeight="bold">{t("restock.cancel.warnTitle")}</Alert.Title>
            <Alert.Description color="fg.muted">{t("restock.cancel.warnLine")}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
        {/* The money first, then what the status becomes (owner, 2026-12-21) — a created batch has none to ask about. */}
        {created ? (
          <Text fontSize="sm" color="fg.muted" data-testid="restock-cancel-no-money">
            {t("restock.createBatch.cancelNoMoney")}
          </Text>
        ) : (
          <Field.Root required>
            <Field.Label>
              <HStack gap="1.5">
                {t("restock.cancel.moneyQuestion")}
                <Field.RequiredIndicator />
              </HStack>
            </Field.Label>
            <Text fontSize="xs" color="fg.muted" data-testid="restock-cancel-money-pick">
              {t("restock.cancel.moneyPick")}
            </Text>
            <MoneyChoice answer={answer} onAnswer={setAnswer} />
            <Field.HelperText>
              {t("restock.cancel.moneyHint", { amount: formatRupiahNumber(committedValue(request)) })}
            </Field.HelperText>
          </Field.Root>
        )}
        <StatusChange from={request.status} to={RestockRequestStatus.CANCELLED} testId="restock-cancel-status" />
      </Stack>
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
      sheetOnPhone
      onConfirm={confirm}
    >
      <Stack gap="field">
        <RestockIdentityCard request={request} testId="restock-lost-identity" />
        <StatusChange from={request.status} to={RestockRequestStatus.LOST} testId="restock-lost-status" />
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
      </Stack>
    </ConfirmDialog>
  );
}

/**
 * WHAT THE ACT DOES TO THE STATUS — *Status berubah*, the restock's badge now → the badge it will have (owner, 2026-12-21,
 * a-status-move-says-from-what-to-what). Tandai Hilang and Batalkan Restok draw it under the restock's identity card.
 */
function StatusChange({ from, to, testId }: { from: RestockRequestStatus; to: RestockRequestStatus; testId: string }) {
  const { t } = useTranslation();

  return (
    <Stack gap="1.5" fontSize="sm" data-testid={testId}>
      <Text fontWeight="bold">{t("restock.lost.statusChange")}</Text>
      <Flex align="center" gap="2" wrap="wrap">
        <Box display="inline-flex" data-testid={`${testId}-from`}>
          <RestockStatusBadge status={from} />
        </Box>
        <Icon as={ArrowRight} boxSize="4" color="fg.muted" />
        <Box display="inline-flex" data-testid={`${testId}-to`}>
          <RestockStatusBadge status={to} />
        </Box>
      </Flex>
    </Stack>
  );
}

/**
 * DID THE MONEY COME BACK — two cards side by side, as Tandai Tiba's Tanpa / Ada Ongkir COD
 * (the-tandai-tiba-cod-choice-is-two-cards): each its icon over its label, the picked one in the main tone with a ✓ at its
 * top-right. Nothing is picked at first — either answer moves money differently, so the confirm waits for one.
 */
function MoneyChoice({ answer, onAnswer }: { answer: "" | "yes" | "no"; onAnswer: (answer: "yes" | "no") => void }) {
  const { t } = useTranslation();
  const options = [
    { value: "yes", icon: HandCoins, label: t("restock.cancel.moneyYesShort"), testId: "restock-cancel-money-yes" },
    { value: "no", icon: Hourglass, label: t("restock.cancel.moneyNoShort"), testId: "restock-cancel-money-no" },
  ] as const;

  return (
    <RadioCard.Root
      value={answer || null}
      onValueChange={(e) => e.value && onAnswer(e.value as "yes" | "no")}
      aria-label={t("restock.cancel.moneyQuestion")}
      w="full"
      pt="1"
      data-testid="restock-cancel-money"
    >
      <SimpleGrid columns={2} gap="3">
        {options.map((option) => {
          const picked = option.value === answer;

          return (
            <RadioCard.Item
              key={option.value}
              value={option.value}
              // A card that is picked by a click says so under the pointer (owner, 2026-12-21).
              cursor="pointer"
              _checked={{ bg: "colorPalette.subtle" }}
              data-testid={option.testId}
            >
              <RadioCard.ItemHiddenInput />
              <RadioCard.ItemControl alignItems="flex-start" gap="2">
                <Stack gap="2" flex="1" minW="0">
                  <Icon as={option.icon} boxSize="5" color={picked ? "colorPalette.fg" : "fg.muted"} />
                  <RadioCard.ItemText fontWeight="bold">{option.label}</RadioCard.ItemText>
                </Stack>
                {picked && (
                  <Icon
                    as={CircleCheck}
                    boxSize="5"
                    flexShrink={0}
                    color="colorPalette.contrast"
                    fill="colorPalette.solid"
                    data-testid={`${option.testId}-check`}
                  />
                )}
              </RadioCard.ItemControl>
            </RadioCard.Item>
          );
        })}
      </SimpleGrid>
    </RadioCard.Root>
  );
}
