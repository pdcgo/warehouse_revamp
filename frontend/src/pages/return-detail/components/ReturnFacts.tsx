import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Span, Stack } from "@chakra-ui/react";
import { CalendarCheck, Clock, Warehouse } from "lucide-react";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { ActorName } from "../../../components/entity/ActorName";
import { type OrderFact, OrderFactSheet, orderFacts } from "../../../features/orders/orderFacts";
import { RETURN_LATE_AFTER_SECONDS } from "../../../features/orders/ReturnBadges";
import { acceptedLog, waitingSince } from "../../../features/orders/returnDates";
import { useTypists } from "../../../features/orders/typists";
import { useShopsByIds } from "../../../features/shops/queries";
import { useActors } from "../../../features/users/queries";
import { formatUnixDateTime, formatUnixRelative } from "../../../lib/datetime";
import { personName } from "../../../lib/users";

// A RETURN'S FACTS, IN TWO SECTIONS — as a parcel's (features/customShipment/ParcelFacts):
//
//   parcel   KIRIMAN — how long it has waited, or when and by whom it was accepted; the courier it went out with, its
//            label file · folded: who is sending it back, the address it comes back from
//   info     INFO    — when the order was recorded and placed · folded: the selling team, the shop, who typed it in, the
//            buyer's username
//
// WHAT THE DOOR LOOKS AT LEADS, THE REST IS FOLDED until asked for, as the order page's Info folds. On a phone the two are
// ONE tab, Kiriman (`all`), nothing folded (OrderFactSheet).
export function ReturnFacts({
  order,
  warehouseId,
  teamName,
  part,
  narrow,
  asList,
}: {
  order: Order;
  /** The team reading — the label file opens through the order as it. */
  warehouseId: bigint;
  /** A team's name, by id — the seller, and the warehouse that accepted it. */
  teamName: (id: bigint) => string;
  /** `all` — both, the parcel's first: a phone's one tab. */
  part: "parcel" | "info" | "all";
  /** In a side column — one fact a row. */
  narrow: boolean;
  /** A phone's list — each fact by its icon, none folded. */
  asList: boolean;
}) {
  const { t } = useTranslation();
  const accepted = order.status === OrderStatus.RETURN_COMPLETED;
  const log = accepted ? acceptedLog(order) : undefined;
  const since = waitingSince(order);
  // The moment is taken once, on opening.
  const [lateBefore] = useState(() => BigInt(Math.floor(Date.now() / 1000)) - RETURN_LATE_AFTER_SECONDS);
  const late = since > 0n && since < lateBefore;

  const actors = useActors([order.createdByUserId, log?.actorId ?? 0n]);
  const typistName = useTypists([order])(order.createdByUserId);
  const shop = useShopsByIds({ shopIds: [order.shopId] }).data?.get(order.shopId.toString());
  const acceptedBy = log ? personName(actors.data?.get(log.actorId.toString())) : undefined;
  const acceptedIn = log?.acceptingWarehouseId ?? 0n;

  const facts = orderFacts(t, {
    order,
    teamId: warehouseId,
    sellerName: teamName(order.teamId),
    shop,
    typistName,
    typist: actors.data?.get(order.createdByUserId.toString()),
  });

  const parcel: OrderFact[] = [
    accepted
      ? {
          key: "accepted-at",
          label: t("warehouseOrderDetail.return.acceptedAt"),
          icon: CalendarCheck,
          value:
            log && log.createdAtUnix > 0n ? (
              <Stack gap="0">
                <Span>{formatUnixDateTime(log.createdAtUnix)}</Span>
                {acceptedBy && (
                  <Box fontWeight="normal" data-testid="warehouse-order-return-accepted-by">
                    <ActorName name={acceptedBy} isOverride={log.isOverride} size="xs" />
                  </Box>
                )}
              </Stack>
            ) : undefined,
        }
      : {
          key: "waiting",
          label: t("warehouseOrderDetail.return.waitingSince"),
          icon: Clock,
          value:
            since > 0n ? (
              <Stack gap="0">
                <Span>{formatUnixDateTime(since)}</Span>
                <Span fontSize="xs" fontWeight="normal" color={late ? "error.fg" : "fg.muted"} data-late={late || undefined}>
                  {formatUnixRelative(since)}
                </Span>
              </Stack>
            ) : undefined,
        },
    // Only when it was taken in somewhere else: here, the page already says so.
    ...(acceptedIn > 0n && acceptedIn !== warehouseId
      ? [{ key: "accepted-in", label: t("returnDetail.acceptedIn"), icon: Warehouse, value: teamName(acceptedIn) || undefined }]
      : []),
    facts.courier,
    facts.label,
  ];
  const parcelRest = [facts.buyer, facts.address];
  const info = [facts.created, facts.orderedAt];
  const infoRest = [facts.seller, facts.shop, facts.typist, facts.username];

  // The parcel's and the info's, each led by its own on a phone's one list.
  const all = part === "all" && asList;
  const lead = all ? [...parcel, ...parcelRest] : part === "parcel" ? parcel : part === "info" ? info : [...parcel, ...info];
  const rest = all
    ? [...info, ...infoRest]
    : part === "parcel"
      ? parcelRest
      : part === "info"
        ? infoRest
        : [...parcelRest, ...infoRest];

  return (
    <OrderFactSheet
      lead={lead}
      rest={rest}
      narrow={narrow}
      asList={asList}
      testId={part === "info" ? "warehouse-order-info" : "warehouse-order-shipping"}
      idPrefix="warehouse-order-return"
    />
  );
}
