import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, SimpleGrid, Span, Stack, StackSeparator, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CalendarPlus,
  HandCoins,
  ImageIcon,
  PackageCheck,
  PackageOpen,
  Send,
  Store,
  Truck,
  Wallet,
  Warehouse,
} from "lucide-react";

import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferStatus as S } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { accountIcon } from "../financialAccount/AccountCard";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { Fact } from "../../components/chrome/DetailSection";
import { InfoFact } from "../../components/chrome/InfoFact";
import { useShipmentChannelsByIds } from "../shipment/queries";
import { TransferLabelPhoto } from "./TransferLabelPhoto";
import { PaidFromIdentity, ShippingAmount, useShippingAccount } from "./TransferShippingFacts";
import { formatUnixDateTime } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";

interface DeliveryFact {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Absent — a dash. */
  value?: ReactNode;
  /** A phone's list: sits under the fact before it with no rule between them — the same thing, said on two lines. */
  joined?: boolean;
}

// PENGIRIMAN — where it goes, how it travels and when; both transfer pages'. WHO READS IT decides its first facts:
//
//   a warehouse (`outgoing` / `incoming`)   the OTHER warehouse — where it goes, or comes from — and whose goods
//   the selling team (`owner`)              both warehouses — Dari, Ke — the goods are its own; and Diterima last
//
// The selling team's note is a section of its own, the page's. The courier's charge at the door is warehouse B's own
// money, so only the incoming side reads it, once it has counted the box in. The shipping is the selling team's: its page
// reads it as a section of its own (TransferShippingFacts), and on a phone as this list's FIRST facts (`shipping`):
// Ongkir, then Dibayar dari on a line of its own under it — no rule between the two.
export function TransferDeliveryFacts({
  transfer,
  teamId,
  side,
  fromName,
  toName,
  ownerName,
  narrow,
  asList,
  shipping,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  side: "outgoing" | "incoming" | "owner";
  fromName: string;
  toName: string;
  /** Whose goods — a warehouse's page; the selling team knows. */
  ownerName?: string;
  /** In a side column — one fact a row. */
  narrow: boolean;
  /** A phone's list — each fact by its icon. */
  asList: boolean;
  /** Ongkir and Dibayar dari as the first facts — the selling team's phone. */
  shipping?: boolean;
}) {
  const { t } = useTranslation();
  const couriers = useShipmentChannelsByIds([transfer.shipmentId]);
  const shipped = transfer.shippedAtUnix > 0n;
  const charge = transfer.warehouseAdditionalCost;
  const when = (unix: bigint) => (unix > 0n ? formatUnixDateTime(unix) : undefined);
  const paidFrom = useShippingAccount(transfer, teamId, shipping === true);

  const facts: DeliveryFact[] = [
    ...(shipping
      ? [
          {
            key: "shipping",
            label: t("warehouseTransfer.detail.shipping"),
            icon: Wallet,
            value: <ShippingAmount transfer={transfer} />,
          },
        ]
      : []),
    ...(paidFrom
      ? [
          {
            key: "paid-from",
            label: t("warehouseTransfer.detail.paidFrom"),
            // The kind's icon in the list's square — the identity's own tile stays out.
            icon: accountIcon(paidFrom.account?.type),
            value: <PaidFromIdentity paidFrom={paidFrom} tile={false} />,
            joined: true,
          },
        ]
      : []),
    ...(side === "owner"
      ? [
          {
            key: "from",
            label: t("warehouseTransfer.detail.from"),
            icon: ArrowUpFromLine,
            value: fromName,
          },
          {
            key: "to",
            label: t("warehouseTransfer.detail.to"),
            icon: ArrowDownToLine,
            value: toName,
          },
        ]
      : [
          {
            key: "other",
            label: side === "incoming" ? t("warehouseTransfer.detail.from") : t("warehouseTransfer.detail.to"),
            icon: Warehouse,
            value: side === "incoming" ? fromName : toName,
          },
          {
            key: "owner",
            label: t("warehouseTransfer.detail.owner"),
            icon: Store,
            value: ownerName,
          },
        ]),
    {
      key: "courier",
      label: t("warehouseTransfer.detail.courier"),
      icon: Truck,
      value: shipped ? (
        <ShipmentChannelBadge
          channelId={transfer.shipmentId}
          channel={couriers.data?.get(transfer.shipmentId.toString())}
        />
      ) : (
        <Span color="fg.muted" fontWeight="normal">
          {t("warehouseTransfer.detail.notShipped")}
        </Span>
      ),
    },
  ];

  if (side === "incoming" && transfer.status === S.ACCEPTED) {
    facts.push({
      key: "on-site",
      label: t("restock.detail.section.courier"),
      icon: HandCoins,
      value:
        charge > 0 ? (
          <Stack gap="0.5" fontWeight="normal">
            <Text fontSize="md" fontWeight="bold">
              {formatRupiahNumber(charge)}
            </Text>
            {transfer.warehouseAdditionalCostNote && (
              <Text fontSize="sm" wordBreak="break-word">
                {transfer.warehouseAdditionalCostNote}
              </Text>
            )}
            <Text fontSize="xs" color="fg.muted">
              {t("restock.detail.courierChargeBilled")}
            </Text>
          </Stack>
        ) : (
          <Text fontSize="sm" fontWeight="normal" color="fg.muted">
            {t("restock.detail.courierChargeNone")}
          </Text>
        ),
    });
  }

  if (shipped) {
    facts.push({
      key: "label-photo",
      label: t("warehouseTransfer.detail.labelPhoto"),
      icon: ImageIcon,
      value: <TransferLabelPhoto transfer={transfer} teamId={teamId} />,
    });
  }

  facts.push(
    {
      key: "created",
      label: t("warehouseTransfer.detail.created"),
      icon: CalendarPlus,
      value: when(transfer.createdAtUnix),
    },
    {
      key: "shipped",
      label: t("warehouseTransfer.detail.shippedAt"),
      icon: Send,
      value: when(transfer.shippedAtUnix),
    },
    {
      key: "arrived",
      label: t("warehouseTransfer.detail.arrivedAt"),
      icon: PackageOpen,
      value: when(transfer.arrivedAtUnix),
    },
  );
  // The selling team's last: when B counted it in, the goods its own again.
  if (side === "owner") {
    facts.push({
      key: "accepted",
      label: t("warehouseTransfer.detail.acceptedAt"),
      icon: PackageCheck,
      value: when(transfer.acceptedAtUnix),
    });
  }

  const valueOf = (fact: DeliveryFact) =>
    fact.value === undefined ? undefined : <Box data-testid={`transfer-detail-${fact.key}`}>{fact.value}</Box>;

  if (asList) {
    // A joined fact goes in its fore-runner's group: a rule parts the groups, never the facts inside one.
    const groups: DeliveryFact[][] = [];
    for (const fact of facts) {
      const last = groups[groups.length - 1];
      if (fact.joined && last) last.push(fact);
      else groups.push([fact]);
    }

    return (
      <Stack gap="3" separator={<StackSeparator />} data-testid="transfer-detail-facts-list">
        {groups.map((group) => (
          <Stack key={group[0]!.key} gap="3">
            {group.map((fact) => (
              <InfoFact key={fact.key} label={fact.label} icon={fact.icon}>
                {valueOf(fact)}
              </InfoFact>
            ))}
          </Stack>
        ))}
      </Stack>
    );
  }

  return (
    <SimpleGrid columns={narrow ? 1 : { base: 1, sm: 2 }} gap="card">
      {facts.map((fact) => (
        <Fact key={fact.key} label={fact.label}>
          {valueOf(fact)}
        </Fact>
      ))}
    </SimpleGrid>
  );
}
