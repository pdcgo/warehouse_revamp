import { useState } from "react";
import type { MouseEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useCanWrite } from "../team/TeamContext";
import { Alert, Box, Button, Field, Flex, HStack, Icon, IconButton, Menu, Portal, Stack, Text, Textarea, chakra } from "@chakra-ui/react";
import { ArrowRight, Ban, MoreHorizontal, PackageX, TriangleAlert, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferStatus as S } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { useCancelWarehouseTransfer, useMarkLostWarehouseTransfer, useUpdateWarehouseTransfer } from "./queries";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
import { RowMenu, RowMenuDots, RowMenuSheet, useClosingMenuLetsGoOfTheFocus } from "../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { CompactActions } from "../../components/chrome/CompactActions";
import { FootActions } from "../../components/chrome/FootActions";
import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
import { TransferIdentityCard } from "./TransferIdentityCard";

// WHAT THE SELLING TEAM MAY DO TO ITS TRANSFER, BY STATUS — the one matrix both the selling list's row menu and the
// selling detail's header read:
//
//   created  → Edit Cost · Cancel     nobody has touched the goods yet (cancel-before-processed-lost-only-in-transit)
//   process  → Edit Cost              A is picking — no cancel from here on
//   shipped  → Edit Cost · Mark Lost  the box is with the courier, the only time it can be given up
//   arrived  → Edit Cost
//   lost     → Edit Cost              the trip happened, so its cost can still be corrected
//   accepted · cancelled → nothing
//
// Edit Cost covers the shipping cost, its paying account and the note — never the lines
// (a-transfers-lines-are-never-edited), and only until accepted (the-shipping-expense-reaches-the-account-by-event).
// Processing, shipping, signing and accepting are the warehouses', and never appear here.
//
// EACH ACT'S DIALOG IS THE RESTOCK'S: the transfer's identity card at its top (TransferIdentityCard), and *Status berubah*
// — the badge now → the badge after — when the act moves the status (a-status-move-says-from-what-to-what): Batalkan to
// Dibatalkan, Tandai Hilang to Hilang; Ubah Biaya moves none. On a phone each opens as a drawer from the bottom
// (a-phones-restock-acts-are-drawers), a desktop keeps the dialog.
//
// ON THE LIST, NO BUTTON (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): the next
// step of a transfer is always a warehouse's, so every act of the team's is in the row's menu — its ⋯
// (`transfer-actions-<id>`; a right-click opens nothing), a phone card HELD as a bottom sheet — Batalkan Transfer last in
// red after a rule (`SellingTransferRowMenu` + `SellingTransferRowMenuDots`, `SellingTransferRowSheet`). The
// transfer's page draws them as the restock's page does: labelled buttons in its title row on a desktop, their icons in
// the sticky bar, and on a phone at the foot of the Produk tab — Ubah Biaya the big button
// (a-phone-pages-main-act-is-the-big-button-at-the-foot).
export type SellingTransferAction = "editCost" | "cancel" | "markLost";

export function sellingTransferActions(status: S): SellingTransferAction[] {
  switch (status) {
    case S.CREATED:
      return ["editCost", "cancel"];
    case S.SHIPPED:
      return ["editCost", "markLost"];
    case S.PROCESS:
    case S.ARRIVED:
    case S.LOST:
      return ["editCost"];
    default:
      return [];
  }
}

const LOOK: Record<SellingTransferAction, { icon: LucideIcon; labelKey: string; slug: string; danger?: boolean }> = {
  editCost: { icon: Wallet, labelKey: "warehouseTransfer.actions.editCost", slug: "edit-cost" },
  cancel: { icon: Ban, labelKey: "warehouseTransfer.actions.cancel", slug: "cancel", danger: true },
  markLost: { icon: PackageX, labelKey: "warehouseTransfer.actions.markLost", slug: "mark-lost" },
};

export interface SellingTransferActionsProps {
  transfer: WarehouseTransfer;
  teamId: bigint;
  /**
   * `buttons` — labelled buttons (a desktop header). `compact` — a sticky bar's: each act its icon, past two all of them
   * under ⋯ (a-phone-header-action-is-an-icon). `menu` — one ⋯ trigger. `foot` — a phone page's: Ubah Biaya a big button
   * at the foot of the screen, the rest small beside it (FootActions). A list row: `SellingTransferRowMenu`.
   */
  variant: "menu" | "buttons" | "compact" | "foot";
  /** Appended to every test id — the sticky bar's copy (`-sticky`). */
  idSuffix?: string;
}

/** What this transfer offers the reader now (none while monitored), and the dialog of the one picked. */
function useSellingTransferActs(transfer: WarehouseTransfer, teamId: bigint) {
  const [dialog, setDialog] = useState<"" | SellingTransferAction>("");
  // Nothing to do here while the admin team monitors the team (the-admin-team-monitors-read-only).
  const writable = useCanWrite();
  const actions = writable ? sellingTransferActions(transfer.status) : [];

  // Mounted only while open, so each opening starts from the transfer as it is now.
  const dialogs = (
    <>
      {dialog === "editCost" && <EditCostDialog transfer={transfer} teamId={teamId} onClose={() => setDialog("")} />}
      {dialog === "cancel" && <CancelDialog transfer={transfer} teamId={teamId} onClose={() => setDialog("")} />}
      {dialog === "markLost" && <MarkLostDialog transfer={transfer} teamId={teamId} onClose={() => setDialog("")} />}
    </>
  );

  return { actions, setDialog, dialogs };
}

// The actions, and the three dialogs behind them. Nothing renders when the status allows nothing — a disabled button
// would offer an act the server can only refuse.
export function SellingTransferActions({ transfer, teamId, variant, idSuffix = "" }: SellingTransferActionsProps) {
  const { t } = useTranslation();
  const { actions, setDialog, dialogs } = useSellingTransferActs(transfer, teamId);
  // Closing, the ⋯ menu lets go of the focus — a dialog an item opens gives it back to the ⋯ (#246).
  const letGo = useClosingMenuLetsGoOfTheFocus();

  if (actions.length === 0) return null;

  const id = transfer.id.toString();
  const compactOf = (action: SellingTransferAction) => ({
    id: action,
    label: t(LOOK[action].labelKey),
    icon: LOOK[action].icon,
    danger: LOOK[action].danger,
    // Ubah Biaya leads: it is what the team comes back to its transfer to do — the courier prices by the packed box.
    primary: action === "editCost",
    testId: `transfer-action-${LOOK[action].slug}-${id}${idSuffix}`,
    onClick: () => setDialog(action),
  });

  return (
    <>
      {variant === "foot" ? (
        <FootActions
          menuLabel={t("warehouseTransfer.actions.menu")}
          menuTestId={`transfer-actions-${id}${idSuffix}`}
          testId="transfer-detail-foot"
          actions={actions.map(compactOf)}
        />
      ) : variant === "compact" ? (
        <CompactActions
          menuLabel={t("warehouseTransfer.actions.menu")}
          menuTestId={`transfer-actions-${id}${idSuffix}`}
          actions={actions.map((action) => ({ ...compactOf(action), primary: false }))}
        />
      ) : variant === "buttons" ? (
        <HStack gap="2" wrap="wrap">
          {actions.map((action) => (
            <Button
              key={action}
              variant="outline"
              colorPalette={LOOK[action].danger ? "error" : undefined}
              data-testid={`transfer-action-${LOOK[action].slug}-${id}${idSuffix}`}
              onClick={() => setDialog(action)}
            >
              <Icon as={LOOK[action].icon} boxSize="4" />
              {t(LOOK[action].labelKey)}
            </Button>
          ))}
        </HStack>
      ) : (
        <Menu.Root onOpenChange={letGo.onOpenChange}>
          <Menu.Trigger asChild>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label={t("warehouseTransfer.actions.menu")}
              data-testid={`transfer-actions-${id}`}
            >
              <Icon as={MoreHorizontal} boxSize="4" />
            </IconButton>
          </Menu.Trigger>
          <Portal>
            <Menu.Positioner>
              <Menu.Content ref={letGo.contentRef}>
                {actions.map((action) => (
                  <Menu.Item
                    key={action}
                    value={action}
                    color={LOOK[action].danger ? "error.fg" : undefined}
                    data-testid={`transfer-action-${LOOK[action].slug}-${id}`}
                    onSelect={() => setDialog(action)}
                  >
                    <Icon as={LOOK[action].icon} boxSize="4" />
                    {t(LOOK[action].labelKey)}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Positioner>
          </Portal>
        </Menu.Root>
      )}

      {dialogs}
    </>
  );
}

/** A list row's items (`transfer-action-<slug>-<id>`, as the ⋯ had them), its menu's first line and the dialogs. */
function useRowItems(transfer: WarehouseTransfer, teamId: bigint) {
  const { t } = useTranslation();
  const { actions, setDialog, dialogs } = useSellingTransferActs(transfer, teamId);
  const id = transfer.id.toString();
  const items: RowMenuItem[] = actions.map((action) => ({
    id: action,
    label: t(LOOK[action].labelKey),
    icon: LOOK[action].icon,
    danger: LOOK[action].danger,
    testId: `transfer-action-${LOOK[action].slug}-${id}`,
    onSelect: () => setDialog(action),
  }));

  return { title: t("warehouseTransfer.actions.rowMenuTitle", { id }), items, dialogs };
}

/** A DESKTOP ROW of the selling list: its ⋯ opens the team's acts; the dialogs stand beside the row. */
export function SellingTransferRowMenu({
  transfer,
  teamId,
  children,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  /** The row — one element taking a ref and props. */
  children: ReactElement;
}) {
  const { title, items, dialogs } = useRowItems(transfer, teamId);

  return (
    <>
      <RowMenu title={title} items={items} testId={`transfer-menu-${transfer.id}`}>
        {children}
      </RowMenu>
      {dialogs}
    </>
  );
}

/** A DESKTOP ROW's ⋯ (`transfer-actions-<id>`, as before) — inside `SellingTransferRowMenu`'s row, its last cell. */
export function SellingTransferRowMenuDots({ transfer }: { transfer: WarehouseTransfer }) {
  const { t } = useTranslation();

  return <RowMenuDots label={t("warehouseTransfer.actions.menu")} testId={`transfer-actions-${transfer.id}`} />;
}

const stop = (e: MouseEvent) => e.stopPropagation();

/**
 * A PHONE CARD HELD — the selling restock card's way (a-phone-restock-card-opens-its-acts-when-held): the card draws no
 * ⋯, a tap opens the transfer, a HOLD opens these items as a bottom sheet (`transfer-menu-<id>`). Mount it BESIDE the
 * card: the sheet and the dialogs behind its items are portalled, and a click in them must not reach the card's own tap.
 * Nothing when the status allows nothing.
 */
export function SellingTransferRowSheet({
  transfer,
  teamId,
  open,
  onOpenChange,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { title, items, dialogs } = useRowItems(transfer, teamId);

  return (
    <>
      <RowMenuSheet title={title} items={items} open={open} onOpenChange={onOpenChange} menuTestId={`transfer-menu-${transfer.id}`} />
      {/* The dialogs — portalled, but a click in one bubbles through React's tree to the card: it stops here. */}
      <chakra.span display="contents" onClick={stop}>
        {dialogs}
      </chakra.span>
    </>
  );
}

// The stored cost exactly, a fraction included (the-backend-never-rounds-money) — saving untouched never moves it.
const digitsOf = (n: number) => (n > 0 ? String(n) : "");
const amountOf = (digits: string) => (digits === "" ? 0 : Number(digits));

// EDIT COST — the shipping expense and the account that pays it, plus the note. The courier prices by the packed
// weight, so the team usually knows the cost only after A has packed — which is why this stays open until accepted. A
// cost needs an account (a-transfer-names-its-paying-account); a cost of 0 needs none.
function EditCostDialog({
  transfer,
  teamId,
  onClose,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateWarehouseTransfer();
  const [cost, setCost] = useState(digitsOf(transfer.shipmentCost));
  const [accountId, setAccountId] = useState(transfer.financeAccountId);
  const [note, setNote] = useState(transfer.note);

  const needsAccount = amountOf(cost) > 0 && accountId === 0n;

  async function confirm() {
    try {
      await update.mutateAsync({
        teamId,
        transferId: transfer.id,
        shipmentCost: amountOf(cost),
        financeAccountId: amountOf(cost) > 0 ? accountId : 0n,
        note: note.trim(),
      });
      toaster.create({ type: "success", title: t("warehouseTransfer.toast.costSaved") });
    } catch (err) {
      toaster.create({ type: "error", title: t("warehouseTransfer.toast.costFailed"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      destructive={false}
      title={t("warehouseTransfer.cost.title", { id: transfer.id.toString() })}
      message={t("warehouseTransfer.cost.message")}
      confirmLabel={t("warehouseTransfer.cost.confirm")}
      dismissLabel={t("warehouseTransfer.cost.dismiss")}
      sheetOnPhone
      confirmDisabled={needsAccount}
      onConfirm={confirm}
    >
      <Stack gap="field">
        <TransferIdentityCard transfer={transfer} testId="transfer-cost-identity" />
        <Field.Root>
          <Field.Label>{t("warehouseTransfer.cost.shippingCost")}</Field.Label>
          <CurrencyInput fraction value={cost} onChange={setCost} data-testid="transfer-cost-amount" />
          <Field.HelperText>{t("warehouseTransfer.cost.shippingCostHint")}</Field.HelperText>
        </Field.Root>

        <Field.Root required={amountOf(cost) > 0} invalid={needsAccount}>
          <Field.Label>
            {t("warehouseTransfer.cost.account")}
            <Field.RequiredIndicator />
          </Field.Label>
          <FinancialAccountSelect
            teamId={teamId}
            value={accountId > 0n ? accountId : undefined}
            onChange={setAccountId}
            disabled={amountOf(cost) === 0}
            testId="transfer-cost-account"
          />
          {needsAccount && <Field.ErrorText>{t("warehouseTransfer.cost.accountRequired")}</Field.ErrorText>}
        </Field.Root>

        <Field.Root>
          <Field.Label>{t("warehouseTransfer.cost.note")}</Field.Label>
          <Textarea
            value={note}
            maxLength={1000}
            rows={2}
            // Every typed field shows an example (every-form-field-shows-an-example).
            placeholder={t("warehouseTransfer.cost.notePlaceholder")}
            data-testid="transfer-cost-note"
            onChange={(e) => setNote(e.target.value)}
          />
        </Field.Root>
      </Stack>
    </ConfirmDialog>
  );
}

// CANCEL — only while created: the units go back on A's book. The paying account gets back whatever was posted for the
// shipping, by itself; there is no money question to ask (the-shipping-expense-reaches-the-account-by-event).
function CancelDialog({
  transfer,
  teamId,
  onClose,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const cancel = useCancelWarehouseTransfer();
  const [reason, setReason] = useState("");

  async function confirm() {
    try {
      await cancel.mutateAsync({ teamId, transferId: transfer.id, description: reason.trim() });
      toaster.create({ type: "success", title: t("warehouseTransfer.toast.cancelled") });
    } catch (err) {
      toaster.create({ type: "error", title: t("warehouseTransfer.toast.cancelFailed"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("warehouseTransfer.cancel.title", { id: transfer.id.toString() })}
      confirmLabel={t("warehouseTransfer.cancel.confirm")}
      dismissLabel={t("warehouseTransfer.cancel.keep")}
      sheetOnPhone
      onConfirm={confirm}
    >
      <Stack gap="field">
        <TransferIdentityCard transfer={transfer} testId="transfer-cancel-identity" />
        {/* A CANCEL CANNOT BE UNDONE — a warning on a grey ground under the card, as the restock's
            (a-restock-cancel-warns-it-cannot-be-undone). */}
        <Alert.Root status="warning" bg="bg.muted" color="fg" data-testid="transfer-cancel-warning">
          <Alert.Indicator color="warning.fg">
            <Icon as={TriangleAlert} />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title fontWeight="bold">{t("warehouseTransfer.cancel.warnTitle")}</Alert.Title>
            <Alert.Description color="fg.muted">{t("warehouseTransfer.cancel.warnLine")}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
        <StatusChange from={transfer.status} to={S.CANCELLED} testId="transfer-cancel-status" />
        <Field.Root>
          <Field.Label>{t("warehouseTransfer.cancel.reason")}</Field.Label>
          <Textarea
            value={reason}
            maxLength={200}
            rows={2}
            placeholder={t("warehouseTransfer.cancel.reasonPlaceholder")}
            data-testid="transfer-cancel-reason"
            onChange={(e) => setReason(e.target.value)}
          />
          <Field.HelperText>{t("warehouseTransfer.reasonHint")}</Field.HelperText>
        </Field.Root>
      </Stack>
    </ConfirmDialog>
  );
}

// MARK LOST — only while shipped: the box never came. The loss is the team's
// (the-selling-team-bears-broken-missing-and-lost). Not final: a box that turns up is signed for at B as arrived.
function MarkLostDialog({
  transfer,
  teamId,
  onClose,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const markLost = useMarkLostWarehouseTransfer();
  const [reason, setReason] = useState("");

  async function confirm() {
    try {
      await markLost.mutateAsync({ teamId, transferId: transfer.id, description: reason.trim() });
      toaster.create({ type: "success", title: t("warehouseTransfer.toast.lost") });
    } catch (err) {
      toaster.create({ type: "error", title: t("warehouseTransfer.toast.lostFailed"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("warehouseTransfer.lost.title", { id: transfer.id.toString() })}
      message={t("warehouseTransfer.lost.message")}
      confirmLabel={t("warehouseTransfer.lost.confirm")}
      dismissLabel={t("warehouseTransfer.lost.keep")}
      sheetOnPhone
      onConfirm={confirm}
    >
      <Stack gap="field">
        <TransferIdentityCard transfer={transfer} testId="transfer-lost-identity" />
        <StatusChange from={transfer.status} to={S.LOST} testId="transfer-lost-status" />
        <Field.Root>
          <Field.Label>{t("warehouseTransfer.lost.reason")}</Field.Label>
          <Textarea
            value={reason}
            maxLength={200}
            rows={2}
            placeholder={t("warehouseTransfer.lost.reasonPlaceholder")}
            data-testid="transfer-lost-reason"
            onChange={(e) => setReason(e.target.value)}
          />
          <Field.HelperText>{t("warehouseTransfer.reasonHint")}</Field.HelperText>
        </Field.Root>
      </Stack>
    </ConfirmDialog>
  );
}

/**
 * WHAT THE ACT DOES TO THE STATUS — *Status berubah*, the transfer's badge now → the badge it will have, under its identity
 * card (a-status-move-says-from-what-to-what, as the restock's acts).
 */
function StatusChange({ from, to, testId }: { from: S; to: S; testId: string }) {
  const { t } = useTranslation();

  return (
    <Stack gap="1.5" fontSize="sm" data-testid={testId}>
      <Text fontWeight="bold">{t("warehouseTransfer.statusChange")}</Text>
      <Flex align="center" gap="2" wrap="wrap">
        <Box display="inline-flex" data-testid={`${testId}-from`}>
          <WarehouseTransferStatusBadge status={from} />
        </Box>
        <Icon as={ArrowRight} boxSize="4" color="fg.muted" />
        <Box display="inline-flex" data-testid={`${testId}-to`}>
          <WarehouseTransferStatusBadge status={to} />
        </Box>
      </Flex>
    </Stack>
  );
}
