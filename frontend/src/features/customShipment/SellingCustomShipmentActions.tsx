import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Button, Field, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { ArrowDownLeft, ArrowUpRight, Ban, TriangleAlert, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import { useCanWrite } from "../team/TeamContext";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { CompactActions } from "../../components/chrome/CompactActions";
import { FootActions } from "../../components/chrome/FootActions";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
import { formatRupiahNumber } from "../../lib/money";
import { useFinancialAccountsByIds } from "../financialAccount/queries";
import { NotImplemented } from "../pending/NotImplemented";
import { usePendingMarks } from "../pending/PendingMarks";
import { COST_PENDING } from "./costPending";
import { CustomShipmentStatusBadge } from "./CustomShipmentBadges";
import { CustomShipmentIdentityCard } from "./CustomShipmentIdentityCard";
import { ParcelStatusChange } from "./ParcelStatusChange";
import { PayerField } from "./PayerField";
import type { CustomShipment, SellingAction } from "./customShipments";
import { sellingActions } from "./customShipments";
import { useCancelCustomShipment, useSetCustomShipmentCost } from "./queries";

const LOOK: Record<SellingAction, { icon: LucideIcon; labelKey: string; slug: string; danger?: boolean }> = {
  editCost: { icon: Wallet, labelKey: "customShipment.actions.editCost", slug: "edit-cost" },
  cancel: { icon: Ban, labelKey: "customShipment.actions.cancel", slug: "cancel", danger: true },
};

// THE SELLING TEAM'S ACTS ON ITS PARCEL — the matrix in customShipments.ts `sellingActions`, read by the detail's header
// (this component) and by the list rows' menu (`useSellingActItems`, #207), as SellingTransferActions is for a transfer.
// Nothing is offered when the status allows nothing, or while the admin team monitors the team
// (the-admin-team-monitors-read-only). Picking and the handover are the warehouse's, and never appear here. Each act is
// the owning team's RPC (CustomShipmentCostSet / CustomShipmentCancel, as the parcel's `team_id`); a refusal says the
// server's sentence and the screen re-reads the parcel as it now is.
//
// EACH DIALOG IS THE RESTOCK'S AND THE TRANSFER'S: the parcel's identity card at its top, and *Status berubah* when the act
// moves the status — Batalkan does, Ubah Ongkir does not (an-act-names-its-record-and-its-status-move). On a phone each
// opens as a drawer from the bottom.
//
// THE PARCEL'S PAGE DRAWS THEM AS THE TRANSFER'S DOES: labelled buttons in its title row on a desktop, their icons in the
// sticky bar, and on a phone at the foot of the Barang tab — Ubah Ongkir the big button, Batalkan its icon beside it, or the
// big one itself when it is alone (a-phone-pages-main-act-is-the-big-button-at-the-foot).
export function SellingCustomShipmentActions({
  shipment,
  variant,
  idSuffix = "",
}: {
  shipment: CustomShipment;
  /** `buttons` — labelled buttons (a desktop header). `compact` — a sticky bar's icons. `foot` — a phone page's, at its foot. */
  variant: "buttons" | "compact" | "foot";
  /** Appended to every test id — the sticky bar's copy (`-sticky`). */
  idSuffix?: string;
}) {
  const { t } = useTranslation();
  const { items, dialog } = useSellingActItems(shipment);

  if (items.length === 0) return null;

  const menuLabel = t("customShipment.actions.menu");
  const menuTestId = `custom-shipment-actions-${shipment.id}${idSuffix}`;
  const acts = items.map((item) => ({
    id: item.id,
    label: item.label,
    icon: item.icon,
    danger: item.danger,
    testId: `${item.testId}${idSuffix}`,
    onClick: item.onSelect,
  }));

  return (
    <>
      {variant === "foot" ? (
        <FootActions
          menuLabel={menuLabel}
          menuTestId={menuTestId}
          testId="custom-shipment-detail-foot"
          // Ubah Ongkir leads: it is what the team comes back to its parcel to do — the courier prices by the packed parcel.
          actions={acts.map((act) => ({ ...act, primary: act.id === "editCost" }))}
        />
      ) : variant === "compact" ? (
        <CompactActions menuLabel={menuLabel} menuTestId={menuTestId} actions={acts} />
      ) : (
        <HStack gap="2" wrap="wrap">
          {acts.map((act) => (
            <Button key={act.id} variant="outline" colorPalette={act.danger ? "error" : undefined} data-testid={act.testId} onClick={act.onClick}>
              <Icon as={act.icon} boxSize="4" />
              {act.label}
            </Button>
          ))}
        </HStack>
      )}

      {dialog}
    </>
  );
}

/**
 * The selling team's acts as row-menu items (`custom-shipment-action-<slug>-<id>`), and the dialog of the one picked —
 * Ubah Ongkir, then Batalkan (risky: the row menu draws it last, red, after a rule). None while `enabled` is false (the
 * warehouse's queue), the status allows none, or the team is monitored. The caller mounts `dialog` OUTSIDE anything that
 * opens the parcel on a click (a dialog is portalled, but its clicks still bubble through React's tree).
 */
export function useSellingActItems(shipment: CustomShipment, enabled = true): { items: RowMenuItem[]; dialog: ReactNode } {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<"" | SellingAction>("");
  const writable = useCanWrite();
  const id = shipment.id.toString();

  const items =
    enabled && writable
      ? sellingActions(shipment).map((action) => ({
          id: action,
          label: t(LOOK[action].labelKey),
          icon: LOOK[action].icon,
          danger: LOOK[action].danger,
          testId: `custom-shipment-action-${LOOK[action].slug}-${id}`,
          onSelect: () => setDialog(action),
        }))
      : [];
  const close = () => setDialog("");

  return {
    items,
    // Mounted only while open, so each opening starts from the parcel as it is now.
    dialog: (
      <>
        {dialog === "editCost" && <EditCostDialog shipment={shipment} onClose={close} />}
        {dialog === "cancel" && <CancelDialog shipment={shipment} onClose={close} />}
      </>
    ),
  };
}

// The stored cost exactly (the-backend-never-rounds-money) — saving untouched never moves it.
const digitsOf = (n: number | undefined) => (n !== undefined && n > 0 ? String(n) : "");
const amountOf = (digits: string) => (digits === "" ? 0 : Number(digits));

// UBAH ONGKIR — who pays the courier, and the team's account and cost when it is the team, until the handover
// (the-courier-is-paid-by-the-team-or-by-the-warehouse). The courier prices by the packed parcel, so the team often knows
// the cost only after the warehouse has packed it — as a transfer's Edit Cost. The account stays required: *Dibayar tim* is
// the team paying from one of its accounts.
//
// WHAT IT DOES TO THE ACCOUNTS IS SAID BEFORE SIMPAN (AccountMoves). A changed PAYER cannot be saved yet (costPending.ts),
// so Simpan waits for it.
function EditCostDialog({ shipment, onClose }: { shipment: CustomShipment; onClose: () => void }) {
  const { t } = useTranslation();
  const costSet = useSetCustomShipmentCost();
  const [payer, setPayer] = useState(shipment.payer);
  const [cost, setCost] = useState(digitsOf(shipment.shippingCost));
  const [accountId, setAccountId] = useState(shipment.financeAccountId);
  const teamPays = payer === "TEAM";
  const payerChanged = payer !== shipment.payer;
  const marks = usePendingMarks();

  async function confirm() {
    try {
      await costSet.mutateAsync({ teamId: shipment.teamId, id: shipment.id, financeAccountId: accountId, shippingCost: amountOf(cost) });
      toaster.create({ type: "success", title: t("customShipment.toast.costSaved") });
    } catch (err) {
      toaster.create({ type: "error", title: t("customShipment.toast.refused"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      destructive={false}
      title={t("customShipment.cost.title", { id: shipment.id.toString() })}
      message={t("customShipment.cost.message")}
      confirmLabel={t("customShipment.cost.confirm")}
      dismissLabel={t("common.cancel")}
      sheetOnPhone
      confirmDisabled={payerChanged || !teamPays || accountId === 0n}
      onConfirm={confirm}
    >
      <Stack gap="field">
        <CustomShipmentIdentityCard shipment={shipment} testId="custom-shipment-cost-identity" />
        <PayerField
          value={payer}
          onChange={setPayer}
          mark={<NotImplemented list={COST_PENDING} id="payerChange" />}
          testId="custom-shipment-cost-payer"
        />
        {/* Why Simpan waits — a phone has no hover to read the mark's words by. */}
        {payerChanged && marks && (
          <Text fontSize="xs" color="warning.fg" data-testid="custom-shipment-cost-payer-pending">
            {t("customShipment.pending.payerChange.reason")}
          </Text>
        )}
        {teamPays && (
          <>
            <Field.Root>
              <Field.Label>{t("customShipment.form.cost")}</Field.Label>
              <CurrencyInput fraction value={cost} onChange={setCost} data-testid="custom-shipment-cost-amount" />
            </Field.Root>
            <Field.Root required>
              <Field.Label>
                {t("customShipment.form.account")}
                <Field.RequiredIndicator />
              </Field.Label>
              <FinancialAccountSelect
                teamId={shipment.teamId}
                value={accountId > 0n ? accountId : undefined}
                onChange={setAccountId}
                testId="custom-shipment-cost-account"
              />
            </Field.Root>
          </>
        )}
        <AccountMoves
          teamId={shipment.teamId}
          before={{ accountId: shipment.payer === "TEAM" ? shipment.financeAccountId : 0n, amount: shipment.shippingCost ?? 0 }}
          after={{ accountId: teamPays ? accountId : 0n, amount: amountOf(cost) }}
        />
      </Stack>
    </ConfirmDialog>
  );
}

interface Paid {
  /** 0 — no account pays. */
  accountId: bigint;
  amount: number;
}

/**
 * WHAT SAVING DOES TO THE TEAM'S ACCOUNTS — the money already out comes back to the account that paid, and the new cost
 * leaves the one that pays now; the same account moves by the difference alone. Nothing when no money moves.
 *
 *   ↙  Rp 18.000 kembali ke BCA Operasional
 *   ↗  Rp 20.000 keluar dari Mandiri Toko
 */
function AccountMoves({ teamId, before, after }: { teamId: bigint; before: Paid; after: Paid }) {
  const { t } = useTranslation();
  const accounts = useFinancialAccountsByIds(teamId, [before.accountId, after.accountId].filter((id) => id > 0n));
  const nameOf = (id: bigint) => accounts.data?.get(id.toString())?.name ?? t("customShipment.detail.accountRef", { id: id.toString() });
  const same = before.accountId === after.accountId;
  // The sen exactly, without a float's tail.
  const diff = Math.round((after.amount - before.amount) * 100) / 100;
  const back = before.accountId === 0n ? 0 : same ? Math.max(0, -diff) : before.amount;
  const out = after.accountId === 0n ? 0 : same ? Math.max(0, diff) : after.amount;

  if (back === 0 && out === 0) return null;

  return (
    <Stack gap="1.5" bg="bg.muted" borderRadius="l2" px="4" py="3" fontSize="sm" data-testid="custom-shipment-cost-moves">
      {back > 0 && (
        <HStack gap="2" data-testid="custom-shipment-cost-back">
          <Icon as={ArrowDownLeft} boxSize="4" color="success.fg" aria-hidden />
          <Text>{t("customShipment.cost.back", { amount: formatRupiahNumber(back), account: nameOf(before.accountId) })}</Text>
        </HStack>
      )}
      {out > 0 && (
        <HStack gap="2" data-testid="custom-shipment-cost-out">
          <Icon as={ArrowUpRight} boxSize="4" color="error.fg" aria-hidden />
          <Text>{t("customShipment.cost.out", { amount: formatRupiahNumber(out), account: nameOf(after.accountId) })}</Text>
        </HStack>
      )}
    </Stack>
  );
}

// BATALKAN — only while nobody has touched the goods (sellingActions). A sample's units go back on the racks they were
// taken from; a reship's broken units are free for another reship.
function CancelDialog({ shipment, onClose }: { shipment: CustomShipment; onClose: () => void }) {
  const { t } = useTranslation();
  const cancel = useCancelCustomShipment();

  async function confirm() {
    try {
      await cancel.mutateAsync({ teamId: shipment.teamId, id: shipment.id });
      toaster.create({ type: "success", title: t("customShipment.toast.cancelled") });
    } catch (err) {
      toaster.create({ type: "error", title: t("customShipment.toast.refused"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("customShipment.cancel.title", { id: shipment.id.toString() })}
      confirmLabel={t("customShipment.cancel.confirm")}
      dismissLabel={t("customShipment.cancel.dismiss")}
      sheetOnPhone
      onConfirm={confirm}
    >
      <Stack gap="field">
        <CustomShipmentIdentityCard shipment={shipment} testId="custom-shipment-cancel-identity" />
        {/* A CANCEL CANNOT BE UNDONE — a warning on a grey ground under the card, as the restock's and the transfer's. */}
        <Alert.Root status="warning" bg="bg.muted" color="fg" data-testid="custom-shipment-cancel-warning">
          <Alert.Indicator color="warning.fg">
            <Icon as={TriangleAlert} />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title fontWeight="bold">{t("customShipment.cancel.warnTitle")}</Alert.Title>
            <Alert.Description color="fg.muted">
              {t(shipment.kind === "SAMPLE" ? "customShipment.cancel.messageSample" : "customShipment.cancel.messageReship")}
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
        <ParcelStatusChange
          from={<CustomShipmentStatusBadge status={shipment.status} />}
          to={<CustomShipmentStatusBadge status="CANCELLED" />}
          testId="custom-shipment-cancel-status"
        />
      </Stack>
    </ConfirmDialog>
  );
}
