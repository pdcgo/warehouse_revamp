import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Box, Button, HStack, Icon, IconButton, Menu, Portal } from "@chakra-ui/react";
import { LayoutGrid, MoreHorizontal, PackageOpen, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import { RestockStatus, type Restock } from "../../gen/warehouse/stock/v1/restock_pb";
import { CompactActions } from "../../components/chrome/CompactActions";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { useCanWrite } from "../team/TeamContext";
import { MarkArrivedDialog } from "./MarkArrivedDialog";
import { useCancelStockRestock } from "./queries";

// WHAT EACH SIDE MAY DO TO A STOCK RESTOCK, BY ITS LAST STATUS — restock_flow.md, the one matrix the lists' rows and the
// detail pages' headers read:
//
//   selling team   ongoing → Cancel             (Catat Pembatalan — CS or the team's admin, never the warehouse)
//   warehouse      ongoing → Mark Arrived       (Tandai Tiba, an optional extra courier fee)
//                  arrived → Place on Racks     (Penempatan Rak, its own page)
//
// Anything else is read only: approved and cancelled are records.
export type StockRestockSide = "selling" | "warehouse";
export type StockRestockAction = "cancel" | "arrive" | "place";

export function stockRestockActions(side: StockRestockSide, status: RestockStatus): StockRestockAction[] {
  if (side === "selling") return status === RestockStatus.ONGOING ? ["cancel"] : [];
  if (status === RestockStatus.ONGOING) return ["arrive"];
  if (status === RestockStatus.ARRIVED) return ["place"];
  return [];
}

const LOOK: Record<StockRestockAction, { icon: LucideIcon; labelKey: string; primary?: boolean; danger?: boolean }> = {
  cancel: { icon: XCircle, labelKey: "stock.restockDetail.cancel.action", danger: true },
  arrive: { icon: PackageOpen, labelKey: "stock.restockDetail.arrive.action", primary: true },
  place: { icon: LayoutGrid, labelKey: "stock.restockDetail.place", primary: true },
};

export function RestockActions({
  side,
  restock,
  teamId,
  variant,
  proofMark,
  idSuffix = "",
}: {
  side: StockRestockSide;
  restock: Restock;
  /** The reading team — the selling team for a cancel, the warehouse for an arrival. */
  teamId: bigint;
  /** `row` small named buttons · `buttons` a desktop header · `menu` one ⋯ · `compact` a phone header's icons. */
  variant: "row" | "buttons" | "menu" | "compact";
  /** The page's `dropped` mark for the arrival dialog's photo. */
  proofMark?: ReactNode;
  /** Appended to every test id — the sticky bar's copy, so a test finds the page's once. */
  idSuffix?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const writable = useCanWrite();
  const cancel = useCancelStockRestock();
  const [cancelling, setCancelling] = useState(false);
  const [arriving, setArriving] = useState(false);

  // Nothing changes while the admin team only monitors this team (the-admin-team-monitors-read-only).
  const actions = writable ? stockRestockActions(side, restock.status) : [];
  if (actions.length === 0) return null;

  const id = restock.id.toString();
  const testId = (action: StockRestockAction) => `restock-action-${action}-${id}${idSuffix}`;

  function run(action: StockRestockAction) {
    if (action === "cancel") setCancelling(true);
    if (action === "arrive") setArriving(true);
    if (action === "place") navigate(`/stock/restock/${id}/placement`);
  }

  async function doCancel() {
    try {
      await cancel.mutateAsync({ teamId, txId: restock.id });
      toaster.create({ type: "success", title: t("stock.restockDetail.cancel.done", { receipt: restock.receipt }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("stock.restockDetail.failed"), description: rpcError(err) });
    }
  }

  return (
    // A list row opens the restock — no click here may reach it, dialogs included (they bubble through the portal).
    <Box display="inline-flex" onClick={(e) => e.stopPropagation()}>
      {variant === "compact" ? (
        <CompactActions
          menuLabel={t("stock.restockList.actions")}
          menuTestId={`restock-actions-${id}${idSuffix}`}
          actions={actions.map((action) => ({
            id: action,
            label: t(LOOK[action].labelKey),
            icon: LOOK[action].icon,
            danger: LOOK[action].danger,
            testId: testId(action),
            onClick: () => run(action),
          }))}
        />
      ) : variant === "menu" ? (
        <Menu.Root>
          <Menu.Trigger asChild>
            <IconButton size="xs" variant="ghost" aria-label={t("stock.restockList.actions")} data-testid={`restock-actions-${id}${idSuffix}`}>
              <Icon as={MoreHorizontal} boxSize="4" />
            </IconButton>
          </Menu.Trigger>
          <Portal>
            <Menu.Positioner>
              <Menu.Content>
                {actions.map((action) => (
                  <Menu.Item
                    key={action}
                    value={action}
                    color={LOOK[action].danger ? "error.fg" : undefined}
                    data-testid={testId(action)}
                    onSelect={() => run(action)}
                  >
                    <Icon as={LOOK[action].icon} boxSize="4" />
                    {t(LOOK[action].labelKey)}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Positioner>
          </Portal>
        </Menu.Root>
      ) : (
        <HStack gap={variant === "row" ? "1" : "2"} justify="end" wrap="wrap">
          {actions.map((action) => (
            <Button
              key={action}
              size={variant === "row" ? "xs" : undefined}
              variant={LOOK[action].primary ? "solid" : "outline"}
              colorPalette={LOOK[action].primary ? "brand" : LOOK[action].danger ? "error" : undefined}
              data-testid={testId(action)}
              onClick={() => run(action)}
            >
              <Icon as={LOOK[action].icon} boxSize="4" />
              {t(LOOK[action].labelKey)}
            </Button>
          ))}
        </HStack>
      )}

      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={t("stock.restockDetail.cancel.title")}
        message={t("stock.restockDetail.cancel.confirm", { receipt: restock.receipt })}
        confirmLabel={t("stock.restockDetail.cancel.action")}
        dismissLabel={t("stock.restockDetail.cancel.keep")}
        destructive
        onConfirm={doCancel}
      />

      {arriving && (
        <MarkArrivedDialog warehouseId={teamId} restock={restock} proofMark={proofMark} onClose={() => setArriving(false)} />
      )}
    </Box>
  );
}
