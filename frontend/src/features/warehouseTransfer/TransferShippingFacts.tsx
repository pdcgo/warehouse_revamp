import { useTranslation } from "react-i18next";
import { Box, Stack, Text } from "@chakra-ui/react";

import type { FinancialAccount } from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { useFinancialAccount } from "../financialAccount/queries";
import { AccountCard } from "../financialAccount/AccountCard";
import { Fact } from "../../components/chrome/DetailSection";
import { formatRupiahNumber } from "../../lib/money";

/**
 * ONGKIR — THE SHIPPING THE SELLING TEAM PAYS FOR ITS TRANSFER, and the account it is paid from
 * (a-transfer-names-its-paying-account):
 *
 *   Rp 25.000                         the figure, bold — Belum diisi until the team enters it at Ubah Biaya
 *   Dibayar dari
 *   [🏦] BCA Operasional              once there is a cost (a cost of 0 names no account) — the identity, no card round it
 *        [BCA] •••7890
 *
 * On a phone the two are two lines of Pengiriman's list, one under the other with no rule between them
 * (TransferDeliveryFacts' `shipping`): ShippingAmount, then PaidFromIdentity by the kind's icon.
 * The courier prices by the packed box, so the figure often comes after A has packed — Ubah Biaya sets it until accepted.
 */
export function TransferShippingFacts({ transfer, teamId }: { transfer: WarehouseTransfer; teamId: bigint }) {
  const { t } = useTranslation();
  const paidFrom = useShippingAccount(transfer, teamId);

  return (
    <Stack gap="2" fontWeight="normal">
      <ShippingAmount transfer={transfer} />
      {paidFrom && (
        <Fact label={t("warehouseTransfer.detail.paidFrom")}>
          <Box mt="1">
            <PaidFromIdentity paidFrom={paidFrom} />
          </Box>
        </Fact>
      )}
    </Stack>
  );
}

export interface ShippingAccount {
  /** The account, once read. */
  account?: FinancialAccount;
  /** Its name, else what stands in for it (*Akun #12*). */
  name: string;
}

/** The account the shipping is paid from — undefined while there is no cost, or none is named. */
export function useShippingAccount(
  transfer: WarehouseTransfer,
  teamId: bigint,
  enabled = true,
): ShippingAccount | undefined {
  const { t } = useTranslation();
  const named = enabled && transfer.shipmentCost > 0 && transfer.financeAccountId > 0n;
  const read = useFinancialAccount(named ? teamId : undefined, transfer.financeAccountId);

  if (!named) return undefined;

  const account = read.data ?? undefined;

  return {
    account,
    name: account?.name ?? t("warehouseTransfer.detail.accountRef", { id: transfer.financeAccountId.toString() }),
  };
}

/** The shipping's figure, bold — Belum diisi, quiet, until there is one. */
export function ShippingAmount({ transfer }: { transfer: WarehouseTransfer }) {
  const { t } = useTranslation();

  if (transfer.shipmentCost <= 0) {
    return (
      <Text fontSize="sm" fontWeight="normal" color="fg.muted" data-testid="transfer-detail-shipping-none">
        {t("warehouseTransfer.detail.noCostYet")}
      </Text>
    );
  }

  return (
    <Text fontSize="md" fontWeight="bold" data-testid="transfer-detail-shipping-cost">
      {formatRupiahNumber(transfer.shipmentCost)}
    </Text>
  );
}

/** The paying account as its identity, with no card round it — `tile={false}` where a list's square already shows its kind. */
export function PaidFromIdentity({ paidFrom, tile = true }: { paidFrom: ShippingAccount; tile?: boolean }) {
  return (
    <AccountCard
      account={paidFrom.account}
      name={paidFrom.name}
      ground="bare"
      tile={tile}
      testId="transfer-detail-account-card"
      nameTestId="transfer-detail-account"
      numberTestId="transfer-detail-account-number"
    />
  );
}
