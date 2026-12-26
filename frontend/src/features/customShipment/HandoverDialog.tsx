import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Field, Icon, Input, Span, Stack } from "@chakra-ui/react";
import { CircleCheck, TriangleAlert } from "lucide-react";

import { rpcError } from "../../api/clients";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { useTeamsByIds } from "../teams/queries";
import { CustomShipmentStatusBadge } from "./CustomShipmentBadges";
import { CustomShipmentIdentityCard } from "./CustomShipmentIdentityCard";
import { NotImplemented } from "../pending/NotImplemented";
import type { CustomShipment } from "./customShipments";
import { HANDOVER_PENDING } from "./handoverPending";
import { ParcelStatusChange } from "./ParcelStatusChange";
import { useHandOverCustomShipment } from "./queries";

// SERAHKAN KE KURIR — the warehouse's last step, picked → handed over (the parcel is done).
//
// WHO PAYS WAS SETTLED AT CREATE (the-courier-is-paid-by-the-team-or-by-the-warehouse, 🔄 A), so the dialog only reads it:
//
//   Gudang bayar   Ongkir dibayar gudang *  [Rp 0        ]     the REAL cost, typed now — required, 0 allowed; the team
//                  ditagih ke Toko Melati lewat Saldo Tim      owes it back (the-warehouse-cost-is-the-couriers-charge-
//                                                              at-the-door's shape)
//   Tanpa ongkir   ✓ Tanpa ongkir — nothing to pay, and no cost field
//   Kami bayar     ⓘ Ongkir dibayar Toko Melati — gudang tidak membayar kurir     no cost field: the team's cost is not
//                                                              the warehouse's to know (the-warehouse-sees-the-ongkir-it-paid)
//
// The resi is optional — the courier's receipt number as the counter hands it back; tracking itself stays deferred
// (tracking-is-deferred). It is CustomShipmentHandover as the shipping warehouse (the parcel's `warehouse_id`): the cost
// sent only when the warehouse pays, never when the team does — the server refuses either mistake.
export function HandoverDialog({ shipment, onClose }: { shipment: CustomShipment; onClose: () => void }) {
  const { t } = useTranslation();
  const handover = useHandOverCustomShipment();
  const teams = useTeamsByIds({ ids: [shipment.teamId] });
  const owner = teams.data?.[shipment.teamId.toString()]?.name ?? "";
  const [cost, setCost] = useState("");
  const [resi, setResi] = useState("");
  const warehousePays = shipment.payer === "WAREHOUSE";
  const noFreight = shipment.payer === "NONE";

  async function confirm() {
    try {
      await handover.mutateAsync({
        teamId: shipment.warehouseId,
        id: shipment.id,
        shippingCost: warehousePays ? Number(cost || "0") : undefined,
        resi: resi.trim(),
      });
      toaster.create({ type: "success", title: t("customShipment.toast.handedOver") });
    } catch (err) {
      toaster.create({ type: "error", title: t("customShipment.toast.refused"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      // On a phone a drawer from the bottom, as every other act's (a-phones-dialog-is-a-drawer).
      sheetOnPhone
      destructive={false}
      title={t("customShipment.handover.title", { id: shipment.id.toString() })}
      confirmLabel={t("customShipment.handover.confirm")}
      dismissLabel={t("common.cancel")}
      // An empty field is a cost not typed yet — never read as 0 on the warehouse's behalf (CurrencyInput: "" stays "").
      onConfirm={confirm}
    >
      <Stack gap="field" data-testid="custom-shipment-handover">
        <CustomShipmentIdentityCard shipment={shipment} testId="custom-shipment-handover-identity" />
        {/* WHO PAYS THE COURIER, before the form — a grey alert, its icon alone in the tone (the restock's Tandai Tiba). */}
        <Alert.Root status={warehousePays ? "warning" : "success"} bg="bg.muted" color="fg" data-testid="custom-shipment-handover-pay">
          <Alert.Indicator color={warehousePays ? "warning.fg" : "success.fg"}>
            <Icon as={warehousePays ? TriangleAlert : CircleCheck} />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title fontWeight="bold">
              {t(noFreight ? "customShipment.payer.none" : warehousePays ? "customShipment.handover.unpaidTitle" : "customShipment.handover.paidTitle")}
            </Alert.Title>
            <Alert.Description color="fg.muted">
              {noFreight
                ? t("customShipment.handover.noFreightHint")
                : t(warehousePays ? "customShipment.handover.unpaidHint" : "customShipment.handover.paidHint", { team: owner })}
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
        <ParcelStatusChange
          from={<CustomShipmentStatusBadge status={shipment.status} />}
          to={<CustomShipmentStatusBadge status="HANDED_OVER" />}
          testId="custom-shipment-handover-status"
        />
        {warehousePays && (
          <Field.Root>
            <Field.Label>
              {t("customShipment.handover.cost")}
              <Span fontWeight="normal" color="fg.muted">
                {t("restock.accept.courier.optional")}
              </Span>
              <NotImplemented list={HANDOVER_PENDING} id="handoverCost" />
            </Field.Label>
            <CurrencyInput value={cost} onChange={setCost} data-testid="custom-shipment-handover-cost" />
          </Field.Root>
        )}
        <Field.Root>
          <Field.Label>{t("customShipment.handover.resi")}</Field.Label>
          <Input
            value={resi}
            maxLength={100}
            placeholder={t("customShipment.handover.resiPlaceholder")}
            data-testid="custom-shipment-handover-resi"
            onChange={(e) => setResi(e.target.value)}
          />
        </Field.Root>
      </Stack>
    </ConfirmDialog>
  );
}
