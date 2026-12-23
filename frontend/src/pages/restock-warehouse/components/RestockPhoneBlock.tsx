import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "@chakra-ui/react";
import { UserRound, Users } from "lucide-react";

import { RestockStatusBadge } from "../../../components/badges/RestockStatusBadge";
import { RootTeamBadge } from "../../../components/entity/ActorName";
import { BoxPhoneBlock } from "../../../features/restock/BoxPhoneBlock";
import { tagsOfRequest } from "../../../features/restock/restockTags";
import { askedQuantity } from "../../../features/restock/summary";
import type { RestockRequest } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import type { ShipmentChannel } from "../../../gen/warehouse/shipment/v1/shipment_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";

/** ONE RESTOCK ON A PHONE — the card every box coming in is drawn on (BoxPhoneBlock), over a restock. */
export function RestockPhoneBlock({
  request,
  teamName,
  byName,
  channel,
  badges,
  picked,
  onPick,
  onOpen,
}: {
  request: RestockRequest;
  teamName: string;
  /** Who raised it — "" when it was not recorded. */
  byName: string;
  channel?: ShipmentChannel;
  /** What the count found wrong, after the status. */
  badges: ReactNode;
  picked: boolean;
  /** A tap: picks it, or lets it go — or says why it cannot be picked. */
  onPick: () => void;
  /** A hold. */
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const id = request.id.toString();

  return (
    <BoxPhoneBlock
      id={(part) => `restock-${part}-${id}`}
      number={
        <Text fontWeight="bold" data-testid={`restock-open-${id}`}>
          #{id}
        </Text>
      }
      status={
        <>
          <RestockStatusBadge status={request.status} />
          {badges}
        </>
      }
      createdAtUnix={request.createdAtUnix}
      from={{ icon: Users, name: teamName }}
      by={byName ? { icon: UserRound, name: byName, after: request.createdByIsOverride && <RootTeamBadge size="xs" /> } : undefined}
      line={
        request.arrivedAtUnix > 0n && (
          <Text fontSize="xs" color="fg.muted" data-testid={`restock-arrived-${id}`} title={formatUnixDateTimeShortHover(request.arrivedAtUnix)}>
            {t("restock.table.arrived")} {formatUnixDateTimeShort(request.arrivedAtUnix)}
          </Text>
        )
      }
      channelId={request.shipmentId}
      channel={channel}
      receipt={request.receipt}
      products={request.items.length}
      units={askedQuantity(request.items)}
      tags={tagsOfRequest(request)}
      picked={picked}
      onPick={onPick}
      onOpen={onOpen}
    />
  );
}
