import { useTranslation } from "react-i18next";
import { Box, Stack, Text } from "@chakra-ui/react";

import type { FinancialAccount } from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { Fact } from "../../components/chrome/DetailSection";
import { formatRupiahNumber } from "../../lib/money";
import { AccountCard } from "../financialAccount/AccountCard";
import { useFinancialAccount } from "../financialAccount/queries";
import type { CustomShipment } from "./customShipments";

/**
 * ONGKIR — WHAT THE COURIER COSTS, AS THE SELLING TEAM READS IT: the transfer page's Ongkir (TransferShippingFacts), with
 * who pays (the-courier-is-paid-by-the-team-or-by-the-warehouse):
 *
 *   the team        Rp 18.000                    Belum diisi until the team enters it at Ubah Ongkir
 *                   Dibayar dari
 *                   [🏦] BCA Operasional         the account, as its identity
 *   the warehouse   Rp 12.000                    Belum diisi until the handover
 *                   Dibayar gudang — diganti lewat Saldo Tim
 *
 *   nobody          Tanpa ongkir
 *
 * Handed over or cancelled with no cost: *Tidak ada ongkir*. On a phone it leads Paket's list (ParcelFacts' `all`).
 */
export function ParcelShippingFacts({ shipment }: { shipment: CustomShipment }) {
  const { t } = useTranslation();
  const paidFrom = useParcelAccount(shipment);

  return (
    <Stack gap="2" fontWeight="normal">
      <Box data-testid="custom-shipment-detail-ongkir">
        <ParcelShippingAmount shipment={shipment} />
      </Box>
      {paidFrom && (
        <Fact label={t("customShipment.detail.account")}>
          <Box mt="1" data-testid="custom-shipment-detail-account">
            <ParcelPaidFrom paidFrom={paidFrom} />
          </Box>
        </Fact>
      )}
    </Stack>
  );
}

export interface ParcelAccount {
  /** The account, once read. */
  account?: FinancialAccount;
  /** Its name, else what stands in for it (*Rekening #12*). */
  name: string;
}

/** The parcel's cost is final — nobody can enter one any more. */
const isFinal = (shipment: CustomShipment) => shipment.status === "HANDED_OVER" || shipment.status === "CANCELLED";

/** The account the team pays the courier from — undefined when the warehouse pays, or when it ended with no cost. */
export function useParcelAccount(shipment: CustomShipment, enabled = true): ParcelAccount | undefined {
  const { t } = useTranslation();
  const cost = shipment.shippingCost ?? 0;
  const named = enabled && shipment.payer === "TEAM" && shipment.financeAccountId > 0n && (cost > 0 || !isFinal(shipment));
  const read = useFinancialAccount(named ? shipment.teamId : undefined, shipment.financeAccountId);

  if (!named) return undefined;

  const account = read.data ?? undefined;

  return {
    account,
    name: account?.name ?? t("customShipment.detail.accountRef", { id: shipment.financeAccountId.toString() }),
  };
}

/** The figure, bold — *Belum diisi* until there is one — and under it that the warehouse pays, when it does. */
export function ParcelShippingAmount({ shipment }: { shipment: CustomShipment }) {
  const { t } = useTranslation();
  const cost = shipment.shippingCost ?? 0;
  const final = isFinal(shipment);

  if (shipment.payer === "NONE") {
    return (
      <Text fontSize="md" fontWeight="bold">
        {t("customShipment.payer.none")}
      </Text>
    );
  }

  return (
    <Stack gap="0.5" fontWeight="normal">
      {cost > 0 ? (
        <Text fontSize="md" fontWeight="bold">
          {formatRupiahNumber(cost)}
        </Text>
      ) : (
        <Text fontSize="sm" color="fg.muted">
          {t(final ? "customShipment.freight.none" : "customShipment.detail.costNone")}
        </Text>
      )}
      {shipment.payer === "WAREHOUSE" && (cost > 0 || !final) && (
        <Text fontSize="xs" color="fg.muted" data-testid="custom-shipment-detail-payer">
          {t(cost > 0 ? "customShipment.detail.warehousePaid" : "customShipment.detail.warehouseWillPay")}
        </Text>
      )}
    </Stack>
  );
}

/** The paying account as its identity, with no card round it — `tile={false}` where a list's square already shows its kind. */
export function ParcelPaidFrom({ paidFrom, tile = true }: { paidFrom: ParcelAccount; tile?: boolean }) {
  return <AccountCard account={paidFrom.account} name={paidFrom.name} ground="bare" tile={tile} testId="custom-shipment-account-card" />;
}
