import { useTranslation } from "react-i18next";
import { CalendarClock } from "lucide-react";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import type { PublicUser } from "../../../gen/warehouse/user/v1/user_pb";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { TeamItem } from "../../../components/entity/TeamItem";
import type { PreviewTarget } from "../../../components/feedback/ImagePreview";
import { type OrderFact, OrderFactSheet, orderFacts } from "../../../features/orders/orderFacts";
import type { ShopNames } from "../../../features/shops/queries";
import { formatUnixDateTime } from "../../../lib/datetime";

// THE ORDER'S FACTS, IN TWO SECTIONS — as the return page's (ReturnFacts), from the same facts:
//
//   parcel   KIRIMAN — the ship-by while it is in the building, the courier, its label file, who it goes to and the whole
//            address. Nothing folded: it is what the crew writes on the parcel and hands over
//   info     INFO    — the team and who typed it in · folded: the shop, when it was recorded and ordered, the buyer's
//            username (info-folds-under-created-by)
//
// On a phone the two are ONE tab, Kiriman (`all`), a list by icons with nothing folded.
export function OrderFacts({
  order,
  teamId,
  inTheBuilding,
  deadline,
  seller,
  shop,
  typistName,
  typist,
  part,
  narrow,
  asList,
  onPreview,
}: {
  order: Order;
  /** The team reading — the label file opens through the order as it. */
  teamId: bigint;
  /** Until it is handed over — after that the ship-by is no question any more. */
  inTheBuilding: boolean;
  /** The marketplace's ship-by; none when it gave none. */
  deadline?: bigint;
  seller?: { name: string; imageUrl: string };
  shop: ReturnType<ShopNames["get"]>;
  /** Who typed it in, by name — "" when nobody is recorded. */
  typistName: string;
  typist?: PublicUser;
  part: "parcel" | "info" | "all";
  /** In a side column — one fact a row. */
  narrow: boolean;
  /** A phone's list. */
  asList: boolean;
  /** Opens the team's picture big. */
  onPreview: (target: PreviewTarget) => void;
}) {
  const { t } = useTranslation();
  const facts = orderFacts(t, { order, teamId, sellerName: seller?.name ?? "", shop, typistName, typist });

  const parcel: OrderFact[] = [
    ...(inTheBuilding
      ? [
          {
            key: "ship-by",
            label: t("orderDetail.shipping.deadline"),
            icon: CalendarClock,
            value: deadline !== undefined ? formatUnixDateTime(deadline) : undefined,
          },
        ]
      : []),
    facts.courier,
    facts.label,
    { ...facts.buyer, label: t("orderDetail.recipient.title") },
    facts.address,
  ];

  const info: OrderFact[] = [
    {
      ...facts.seller,
      label: t("warehouseOrderDetail.team"),
      value: (
        <TeamItem
          size="xs"
          shape="full"
          team={{ teamId: order.teamId, teamName: seller?.name, teamType: TeamType.SELLING, imageUrl: seller?.imageUrl }}
          onImageClick={seller?.imageUrl ? () => onPreview({ src: seller.imageUrl, title: seller.name }) : undefined}
        />
      ),
    },
    facts.typist,
  ];
  const infoRest = [facts.shop, facts.created, facts.orderedAt, facts.username];

  return (
    <OrderFactSheet
      lead={part === "info" ? info : parcel}
      rest={part === "info" ? infoRest : part === "all" ? [...info, ...infoRest] : []}
      narrow={narrow}
      asList={asList}
      testId={part === "info" ? "warehouse-order-info" : "warehouse-order-shipping"}
      idPrefix="warehouse-order"
    />
  );
}
