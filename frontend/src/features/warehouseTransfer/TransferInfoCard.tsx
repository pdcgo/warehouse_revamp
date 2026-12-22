import type { ReactNode } from "react";
import { Alert, Box, Flex, Grid, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";

import { BrandLogo } from "../../components/badges/BrandLogo";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
import { CopyText } from "../../components/chrome/CopyText";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferStatus } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { useShipmentChannelsByIds } from "../shipment/queries";
import { useTeamsByIds } from "../teams/queries";
import { unitsSent } from "./summary";

// WHICH TRANSFER THIS IS, AT A GLANCE — the grey card a warehouse's act opens with, drawn as the restock's
// (RestockInfoCard): each fact's label at the left, its value at the right, bold.
//
//   ╭───────────────────────────────────────────╮
//   │ Ke                          Gudang Cabang │   ← the other end: where it goes (A), where it comes from (B)
//   │ Pemilik                       Toko Melati │   ← whose goods
//   │ Kurir                        [JNE] JNE    │   ← once shipped only
//   │ Resi                     JNE0123456789 ⧉  │
//   │ Produk                 2 produk · 16 pcs  │
//   ╰───────────────────────────────────────────╯
export function TransferInfoCard({
  transfer,
  side,
  testId,
}: {
  transfer: WarehouseTransfer;
  /** Which end reads it: A names where it goes, B where it comes from. */
  side: "outgoing" | "incoming";
  testId: string;
}) {
  const { t } = useTranslation();
  const otherId = side === "outgoing" ? transfer.toWarehouseId : transfer.fromWarehouseId;
  const teams = useTeamsByIds({ ids: [otherId, transfer.teamId] }).data;
  const courier = useShipmentChannelsByIds([transfer.shipmentId]).data?.get(transfer.shipmentId.toString());
  const shipped = transfer.shippedAtUnix > 0n;
  const nameOf = (id: bigint) => teams?.[id.toString()]?.name ?? t("warehouseTransfer.warehouseRef", { id: id.toString() });

  return (
    <Box bg="bg.muted" borderRadius="l2" px="4" py="3" fontSize="sm" data-testid={testId}>
      <Grid templateColumns="auto minmax(0, 1fr)" columnGap="4" rowGap="3" alignItems="center">
        <Text color="fg.muted">{side === "outgoing" ? t("warehouseTransfer.table.to") : t("warehouseTransfer.table.from")}</Text>
        <Text fontWeight="bold" textAlign="end" truncate data-testid={`${testId}-other`}>
          {nameOf(otherId)}
        </Text>

        <Text color="fg.muted">{t("warehouseTransfer.table.owner")}</Text>
        <Text fontWeight="bold" textAlign="end" truncate data-testid={`${testId}-owner`}>
          {nameOf(transfer.teamId)}
        </Text>

        {shipped && (
          <>
            <Text color="fg.muted">{t("restock.actions.sign.factCourier")}</Text>
            <Flex justify="flex-end" minW="0" data-testid={`${testId}-courier`}>
              {courier && !courier.isDeleted ? (
                <HStack gap="1.5" minW="0">
                  <BrandLogo courier={courier.code} />
                  <Text truncate>{courier.name}</Text>
                </HStack>
              ) : (
                <ShipmentChannelBadge channelId={transfer.shipmentId} channel={courier} />
              )}
            </Flex>

            <Text color="fg.muted">{t("restock.actions.sign.factReceipt")}</Text>
            <Flex justify="flex-end" minW="0" fontWeight="bold" data-testid={`${testId}-receipt`}>
              {transfer.receipt ? (
                <CopyText value={transfer.receipt} testId={`${testId}-receipt-value`} />
              ) : (
                <Text color="fg.muted" fontWeight="normal">
                  {t("restock.actions.sign.noReceipt")}
                </Text>
              )}
            </Flex>
          </>
        )}

        <Text color="fg.muted">{t("restock.actions.sign.factProducts")}</Text>
        <Text fontWeight="bold" textAlign="end" data-testid={`${testId}-products`}>
          {t("restock.actions.sign.productsLine", {
            count: transfer.items.length,
            units: unitsSent(transfer.items).toString(),
          })}
        </Text>
      </Grid>
    </Box>
  );
}

/**
 * WHAT THE ACT CHANGES, THEN WHAT TO KNOW — under the card, as Tandai Tiba's on a restock: the status the transfer takes,
 * its badge and what that means; then the note, a warning on a grey ground.
 */
export function TransferActEffect({
  status,
  line,
  noteTitle,
  note,
  testId,
  children,
}: {
  status: WarehouseTransferStatus;
  line: string;
  noteTitle: string;
  note: string;
  testId: string;
  /** A line over the card — the lost box that turned up. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <>
      {children}
      <Stack gap="1.5" fontSize="sm" data-testid={`${testId}-becomes`}>
        <Text fontWeight="bold">{t("restock.actions.sign.statusAfter")}</Text>
        <Flex align="center" gap="2" wrap="wrap">
          <WarehouseTransferStatusBadge status={status} />
          <Text fontSize="xs" color="fg.muted">
            {line}
          </Text>
        </Flex>
      </Stack>

      <Alert.Root status="warning" bg="bg.muted" color="fg" data-testid={`${testId}-note`}>
        <Alert.Indicator color="warning.fg">
          <Icon as={TriangleAlert} />
        </Alert.Indicator>
        <Alert.Content>
          <Alert.Title fontWeight="bold">{noteTitle}</Alert.Title>
          <Alert.Description color="fg.muted">{note}</Alert.Description>
        </Alert.Content>
      </Alert.Root>
    </>
  );
}
