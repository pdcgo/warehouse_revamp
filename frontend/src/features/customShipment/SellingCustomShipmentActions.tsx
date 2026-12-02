import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, Field, HStack, Icon, IconButton, Menu, Portal, Stack } from "@chakra-ui/react";
import { Ban, MoreHorizontal, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import { useCanWrite } from "../team/TeamContext";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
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
export function SellingCustomShipmentActions({
  shipment,
  variant,
}: {
  shipment: CustomShipment;
  /** `menu` — one ⋯ trigger (a phone header). `buttons` — labelled buttons (a desktop header). */
  variant: "menu" | "buttons";
}) {
  const { t } = useTranslation();
  const { items, dialog } = useSellingActItems(shipment);
  if (items.length === 0) return null;

  return (
    <>
      {variant === "buttons" ? (
        <HStack gap="2" wrap="wrap">
          {items.map((item) => (
            <Button
              key={item.id}
              variant="outline"
              colorPalette={item.danger ? "error" : undefined}
              data-testid={item.testId}
              onClick={item.onSelect}
            >
              <Icon as={item.icon} boxSize="4" />
              {item.label}
            </Button>
          ))}
        </HStack>
      ) : (
        <Menu.Root>
          <Menu.Trigger asChild>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label={t("customShipment.actions.menu")}
              data-testid={`custom-shipment-actions-${shipment.id}`}
            >
              <Icon as={MoreHorizontal} boxSize="4" />
            </IconButton>
          </Menu.Trigger>
          <Portal>
            <Menu.Positioner>
              <Menu.Content>
                {items.map((item) => (
                  <Menu.Item
                    key={item.id}
                    value={item.id}
                    color={item.danger ? "error.fg" : undefined}
                    data-testid={item.testId}
                    onSelect={item.onSelect}
                  >
                    <Icon as={item.icon} boxSize="4" />
                    {item.label}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Positioner>
          </Portal>
        </Menu.Root>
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
  useFocusBackOnTheDots(dialog !== "", shipment.id);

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

/**
 * A ROW MENU'S DIALOG GIVES THE FOCUS BACK TO THE ⋯ IT CAME FROM (#234 — the TagEdit story *"Desktop — a dialog as Ubah
 * Ongkir's…"* found it ~1 run in 3). ConfirmDialog returns the focus to whatever held it as the dialog opened. Picked from
 * the row's menu, that is usually the ⋯ (the menu puts it there on select) — but the closing menu's own refocus, queued
 * when the pointer reached the item, can run after that and take the focus back into the menu for the moment the dialog
 * opens; the menu is gone once the dialog closes, so the focus fell to the page (`<body>`) and the keyboard lost its place.
 * Once the dialog has gone, a focus left on the page goes to the parcel's ⋯ (`custom-shipment-actions-<id>`: the desktop
 * row's, the phone block's or the parcel page's phone header); a focus anywhere else is left where it is. Run after the
 * dialog's own return (its focus trap's, a 0 ms timer started as the dialog unmounts).
 */
function useFocusBackOnTheDots(open: boolean, shipmentId: bigint) {
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;

    const timer = setTimeout(() => {
      if (document.activeElement !== null && document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>(`[data-testid="custom-shipment-actions-${shipmentId}"]`)?.focus({ preventScroll: true });
    }, 0);

    return () => clearTimeout(timer);
  }, [open, shipmentId]);
}

// The stored cost exactly (the-backend-never-rounds-money) — saving untouched never moves it.
const digitsOf = (n: number | undefined) => (n !== undefined && n > 0 ? String(n) : "");
const amountOf = (digits: string) => (digits === "" ? 0 : Number(digits));

// UBAH ONGKIR — *Kami bayar*: the team's account and its cost, until the handover
// (the-courier-is-paid-by-the-team-or-by-the-warehouse, 🔄 A). The courier prices by the packed parcel, so the team
// often knows the cost only after the warehouse has packed it — as a transfer's Edit Cost. The account stays required:
// *Kami bayar* is the team paying from one of its accounts.
function EditCostDialog({ shipment, onClose }: { shipment: CustomShipment; onClose: () => void }) {
  const { t } = useTranslation();
  const costSet = useSetCustomShipmentCost();
  const [cost, setCost] = useState(digitsOf(shipment.shippingCost));
  const [accountId, setAccountId] = useState(shipment.financeAccountId);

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
      confirmDisabled={accountId === 0n}
      onConfirm={confirm}
    >
      <Stack gap="field">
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
      </Stack>
    </ConfirmDialog>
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
      message={t(shipment.kind === "SAMPLE" ? "customShipment.cancel.messageSample" : "customShipment.cancel.messageReship")}
      confirmLabel={t("customShipment.cancel.confirm")}
      dismissLabel={t("customShipment.cancel.dismiss")}
      onConfirm={confirm}
    />
  );
}
