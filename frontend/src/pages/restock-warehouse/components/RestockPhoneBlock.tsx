import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Flex, Icon, Span, Text } from "@chakra-ui/react";
import { ReceiptText, UserRound, Users } from "lucide-react";

import { RestockStatusBadge } from "../../../components/badges/RestockStatusBadge";
import { SearchMark } from "../../../components/chrome/SearchMark";
import { RootTeamBadge } from "../../../components/entity/ActorName";
import { FoundProduct } from "../../../components/products/FoundProduct";
import { BoxPhoneBlock } from "../../../features/restock/BoxPhoneBlock";
import { CreatedBatchParcel, isCreatedBatch } from "../../../features/restock/createBatch";
import { tagsOfRequest } from "../../../features/restock/restockTags";
import { askedQuantity } from "../../../features/restock/summary";
import type { RestockRequest } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import type { ShipmentChannel } from "../../../gen/warehouse/shipment/v1/shipment_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { isFoundIn, isRecordNumber } from "../../../lib/searchHit";

/** ONE RESTOCK ON A PHONE — the card every box coming in is drawn on (BoxPhoneBlock), over a restock. */
export function RestockPhoneBlock({
  request,
  teamName,
  byName,
  channel,
  badges,
  term,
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
  /** The list's search term — what it matched is marked yellow. */
  term?: string;
  picked: boolean;
  /** A tap: picks it, or lets it go — or says why it cannot be picked. */
  onPick: () => void;
  /** A hold. */
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const id = request.id.toString();
  const orderId = request.invoiceRefId.trim();

  return (
    <BoxPhoneBlock
      id={(part) => `restock-${part}-${id}`}
      number={
        <Text fontWeight="bold" data-testid={`restock-open-${id}`}>
          <SearchMark text={`#${id}`} term={isRecordNumber(request.id, term) ? `#${id}` : undefined} />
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
      // A batch the selling Owner created (its kind, isCreatedBatch) — its badge where the courier would be.
      parcel={isCreatedBatch(request) ? <CreatedBatchParcel testId={`restock-created-batch-${id}`} /> : undefined}
      products={request.items.length}
      units={askedQuantity(request.items)}
      tags={tagsOfRequest(request)}
      resiTerm={term}
      found={
        <>
          {/* The card draws no order id, but the search reads it — so a card found by it says so. */}
          {isFoundIn(orderId, term) && (
            <Flex align="center" gap="1.5" minW="0" fontSize="xs" data-testid={`restock-found-order-${id}`}>
              <Icon as={ReceiptText} boxSize="3.5" color="fg.muted" flexShrink={0} />
              <Span truncate>
                <SearchMark text={orderId} term={term} />
              </Span>
            </Flex>
          )}
          <FoundProduct items={request.items} term={term} testId={`restock-found-product-${id}`} />
        </>
      }
      picked={picked}
      onPick={onPick}
      onOpen={onOpen}
    />
  );
}
