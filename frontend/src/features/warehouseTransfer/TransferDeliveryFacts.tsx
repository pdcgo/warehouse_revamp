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
// The selling team's note is a section of its own, the page's. The courier's charge at the door (Ongkir COD) is paid by
// warehouse B and owed to it by the selling team, so both read it once B has counted the box in: the incoming side among
// these facts, after the courier; the selling team as a section of its own, between Ongkir and Pengiriman, and on a
// phone in this list after Dibayar dari (#543 — the restock page's Ongkir COD). The shipping is the selling team's: its
// page reads it as a section of its own (TransferShippingFacts), and on a phone as this list's FIRST facts (`shipping`):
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
  /** Ongkir and Dibayar dari as the first facts, then once accepted Ongkir COD — the selling team's phone. */
  shipping?: boolean;
}) {
  const { t } = useTranslation();
  const couriers = useShipmentChannelsByIds([transfer.shipmentId]);
  const shipped = transfer.shippedAtUnix > 0n;
  const accepted = transfer.status === S.ACCEPTED;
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
    // The team's phone: the charge it owes B, after its own shipping — the charge alone, as a restock's phone reads it
    // (the-phones-payment-is-its-own-tab drops the who-owes-whom line there).
    ...(shipping && accepted
      ? [
          {
            key: "on-site",
            label: t("restock.detail.section.courier"),
            icon: HandCoins,
            value: <TransferCourierCharge transfer={transfer} />,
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

  if (side === "incoming" && accepted) {
    facts.push({
      key: "on-site",
      label: t("restock.detail.section.courier"),
      icon: HandCoins,
      value: <TransferCourierCharge transfer={transfer} owed={t("restock.detail.courierChargeBilled")} />,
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

/**
 * ONGKIR COD — THE COURIER'S CHARGE AT B'S DOOR: B pays it there and enters it at accept, and the selling team owes it to
 * B (the-on-site-charge-is-paid-by-b-at-accept, balance-posts-the-transfers-on-site-debt-from-the-event). Read once
 * accepted — Tandai Tiba notes none on a transfer:
 *
 *   Rp 5.000                          the figure, bold
 *   Biaya bongkar kurir               the note B typed, when it typed one
 *   Akan ditagih ke tim penjual       `owed` — who owes it to whom, small; B's facts say the team is billed, the team's
 *                                     page that B paid it and the team owes it; a phone's Pengiriman leaves it out
 *
 * None reads *Tidak ada*, small — as the restock's CourierChargeFacts, which both of the restock's pages share.
 */
export function TransferCourierCharge({ transfer, owed }: { transfer: WarehouseTransfer; owed?: string }) {
  const { t } = useTranslation();
  const charge = transfer.warehouseAdditionalCost;

  if (charge <= 0) {
    return (
      <Text fontSize="sm" fontWeight="normal" color="fg.muted">
        {t("restock.detail.courierChargeNone")}
      </Text>
    );
  }

  return (
    <Stack gap="0.5" fontWeight="normal">
      <Text fontSize="md" fontWeight="bold">
        {formatRupiahNumber(charge)}
      </Text>
      {transfer.warehouseAdditionalCostNote && (
        <Text fontSize="sm" wordBreak="break-word">
          {transfer.warehouseAdditionalCostNote}
        </Text>
      )}
      {owed && (
        <Text fontSize="xs" color="fg.muted">
          {owed}
        </Text>
      )}
    </Stack>
  );
}
