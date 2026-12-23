import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Box, Flex, Link, SimpleGrid, Span, Stack, StackSeparator, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { CalendarPlus, HandCoins, MapPin, ReceiptText, Shapes, Store, Truck, Undo2, UserRound, Wallet, Warehouse } from "lucide-react";

import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../components/chrome/CopyText";
import { Fact } from "../../components/chrome/DetailSection";
import { InfoFact } from "../../components/chrome/InfoFact";
import { CustomShipmentKindBadge } from "./CustomShipmentBadges";
import type { CustomShipment } from "./customShipments";
import { useShipmentChannelsByIds } from "../shipment/queries";
import { useTeamsByIds } from "../teams/queries";
import { accountIcon } from "../financialAccount/AccountCard";
import { fromHere } from "../../lib/cameFrom";
import { ParcelPaidFrom, ParcelShippingAmount, useParcelAccount } from "./ParcelShippingFacts";
import { formatUnixDateTime } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";

interface ParcelFact {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Absent — a dash. */
  value?: ReactNode;
  /** The grid's whole width, never clamped. */
  full?: boolean;
  /** A phone's list: sits under the fact before it with no rule between them — the same thing, said on two lines. */
  joined?: boolean;
}

// A PARCEL'S FACTS, IN TWO SECTIONS — the restock page's Kiriman (DeliveryFacts) on a parcel:
//
//   parcel   PAKET — who receives it and where, the courier, the resi, the courier's money
//   info     INFO  — whose parcel it is, what kind, when it was asked for
//
// A grid of facts in the section's card on a desktop. On a phone the two are ONE tab, Paket — a list by icons, the
// parcel's facts then its info (`all`). Its tags and the team's note are sections of their own, the page's.
//
// WHO READS IT decides the rest:
//
//   the warehouse      whose parcel it is; the courier's money — what it paid, or that it must not pay
//                      (a-warehouse-sees-no-seller-money)
//   the selling team   ONE section, Paket — the warehouse that sends it, the restock a reship came from (a link) and when it
//                      was made, its kind in the title. Its shipping is a section of its own (ParcelShippingFacts), and on a
//                      phone this list's FIRST facts (`all`): Ongkir, then Dibayar dari on a line of its own under it
export function ParcelFacts({
  shipment,
  side,
  part,
  narrow,
  asList,
}: {
  shipment: CustomShipment;
  side: "selling" | "warehouse";
  /** `all` — both, the parcel's first: a phone's one tab. */
  part: "parcel" | "info" | "all";
  /** In a side column — one fact a row. */
  narrow: boolean;
  /** A phone's list — each fact by its icon. */
  asList: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const selling = side === "selling";
  const other = selling ? shipment.warehouseId : shipment.teamId;
  const teams = useTeamsByIds({ ids: [other] });
  const couriers = useShipmentChannelsByIds([shipment.shipmentChannelId]);
  const paidFrom = useParcelAccount(shipment, selling && part === "all");
  const owner = teams.data?.[other.toString()]?.name ?? "";
  const cost = shipment.shippingCost ?? 0;
  const teamPays = shipment.payer === "TEAM";
  const noFreight = shipment.payer === "NONE";
  const handedOver = shipment.status === "HANDED_OVER";

  const created: ParcelFact = {
    key: "created",
    label: t("customShipment.detail.created"),
    icon: CalendarPlus,
    value: formatUnixDateTime(shipment.createdAtUnix),
  };
  const info: ParcelFact[] = [
    { key: "other-team", label: t("customShipment.detail.owner"), icon: Store, value: owner || undefined },
    {
      key: "kind",
      label: t("customShipment.detail.kind"),
      icon: Shapes,
      value: (
        <Flex align="center" gap="2" wrap="wrap">
          <CustomShipmentKindBadge kind={shipment.kind} />
          {shipment.restockId > 0n && (
            <Span fontSize="sm" fontWeight="normal" color="fg.muted" data-testid="custom-shipment-restock">
              {t("customShipment.detail.fromRestock", { id: shipment.restockId.toString() })}
            </Span>
          )}
        </Flex>
      ),
    },
    created,
  ];
  const parcel: ParcelFact[] = [
    {
      key: "recipient",
      label: t("customShipment.detail.recipient"),
      icon: UserRound,
      value: (
        <Stack gap="0">
          <Span>{shipment.recipient.name}</Span>
          <Span fontWeight="normal">{shipment.recipient.phone}</Span>
        </Stack>
      ),
    },
    {
      key: "address",
      label: t("customShipment.detail.address"),
      icon: MapPin,
      value: (
        <Text fontWeight="normal" whiteSpace="pre-wrap" wordBreak="break-word">
          {shipment.recipient.address}
        </Text>
      ),
      full: true,
    },
    {
      key: "courier",
      label: t("customShipment.detail.courier"),
      icon: Truck,
      value: (
        <ShipmentChannelBadge
          channelId={shipment.shipmentChannelId}
          channel={couriers.data?.get(shipment.shipmentChannelId.toString())}
        />
      ),
    },
    {
      key: "resi",
      label: t("customShipment.detail.resi"),
      icon: ReceiptText,
      value: shipment.resi ? (
        <CopyText value={shipment.resi} />
      ) : (
        <Span color="fg.muted" fontWeight="normal">
          {t(handedOver || shipment.status === "CANCELLED" ? "customShipment.identity.noResiFinal" : "customShipment.identity.noResi")}
        </Span>
      ),
    },
    {
      key: "ongkir",
      label: t("customShipment.detail.ongkir"),
      icon: HandCoins,
      // The amount over who pays, as the list's cell: what the warehouse paid, a dash while it has paid nothing.
      value: (
        <Stack gap="0.5">
          <Text fontSize="md" fontWeight="bold">
            {noFreight ? t("customShipment.payer.none") : !teamPays && cost > 0 ? formatRupiahNumber(cost) : "Rp -"}
          </Text>
          <Text fontSize="xs" fontWeight="normal" color="fg.muted" data-testid="custom-shipment-detail-payer">
            {noFreight
              ? t("customShipment.detail.nothingToPay")
              : teamPays
                ? t("customShipment.detail.doNotPay")
                : handedOver
                  ? t("customShipment.detail.owedByTeam", { amount: formatRupiahNumber(cost), team: owner })
                  : t("customShipment.detail.costAtHandover")}
          </Text>
        </Stack>
      ),
    },
  ];
  // The selling team's Paket: who sends it, then the parcel's own facts without the courier's money, then where a reship came
  // from and when it was made. On a phone (`all`) its shipping leads them.
  const own: ParcelFact[] = [
    ...(part === "all"
      ? [
          { key: "ongkir", label: t("customShipment.detail.ongkir"), icon: Wallet, value: <ParcelShippingAmount shipment={shipment} /> },
          ...(paidFrom
            ? [
                {
                  key: "account",
                  label: t("customShipment.detail.account"),
                  // The kind's icon in the list's square — the identity's own tile stays out.
                  icon: accountIcon(paidFrom.account?.type),
                  value: <ParcelPaidFrom paidFrom={paidFrom} tile={false} />,
                  joined: true,
                },
              ]
            : []),
        ]
      : []),
    {
      key: "other-team",
      label: t("customShipment.detail.warehouse"),
      icon: Warehouse,
      value: owner || t("customShipment.teamRef", { id: other.toString() }),
    },
    ...parcel.filter((fact) => fact.key !== "ongkir"),
    ...(shipment.restockId > 0n
      ? [
          {
            key: "restock",
            label: t("customShipment.detail.restock"),
            icon: Undo2,
            value: (
              <Link
                colorPalette="brand"
                data-testid="custom-shipment-restock"
                onClick={() => navigate(`/inventories/restock/${shipment.restockId}`, { state: fromHere(location) })}
              >
                {t("customShipment.detail.restockRef", { id: shipment.restockId.toString() })}
              </Link>
            ),
          },
        ]
      : []),
    created,
  ];
  const facts = selling ? own : part === "parcel" ? parcel : part === "info" ? info : [...parcel, ...info];
  const testId = part === "info" ? "custom-shipment-info-card" : "custom-shipment-parcel-card";

  const valueOf = (fact: ParcelFact) =>
    fact.value === undefined ? undefined : <Box data-testid={`custom-shipment-detail-${fact.key}`}>{fact.value}</Box>;

  if (asList) {
    // A joined fact goes in its fore-runner's group: a rule parts the groups, never the facts inside one.
    const groups: ParcelFact[][] = [];
    for (const fact of facts) {
      const last = groups[groups.length - 1];
      if (fact.joined && last) last.push(fact);
      else groups.push([fact]);
    }

    return (
      <Stack gap="3" separator={<StackSeparator />} data-testid={testId}>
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
    <SimpleGrid columns={narrow ? 1 : { base: 1, sm: 2 }} gap="card" data-testid={testId}>
      {facts.map((fact) => (
        <Fact key={fact.key} label={fact.label} full={fact.full}>
          {valueOf(fact)}
        </Fact>
      ))}
    </SimpleGrid>
  );
}
