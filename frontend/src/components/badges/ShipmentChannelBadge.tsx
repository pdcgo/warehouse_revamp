import { Badge, HStack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { ShipmentChannel } from "../../gen/warehouse/shipment/v1/shipment_pb";
import { BrandLogo } from "./BrandLogo";

// ShipmentChannelBadge shows an order's courier from its shipment_channel_id.
//
// PRESENTATIONAL: the caller resolves ids once for the whole screen (useShipmentChannelsByIds) and
// hands each row its channel — a badge per row fetching for itself would be one request per row.
//
// Three cases, each a decision (docs/business/shipment/context_decision.md):
//  - no id           → "—". A draft may not have a channel yet.
//  - a DELETED one   → its name, muted, marked deleted — never blank
//                      (a-deleted-channel-still-resolves-by-id).
//  - an unknown id   → "#id", gray. Never a borrowed name.
//
// For records that store the channel ID; ShippingBadge serves records still storing a CODE, from the
// same catalogue (the-old-catalogue-bridges-by-code). Both are gray with the courier's logo — the logo is its only
// colour (a-marketplace-and-a-courier-carry-their-logo).
export const description =
  "An order's courier from its shipment_channel_id — a gray badge with its logo by code (BrandLogo), a deleted channel still named and marked, an unknown id shown as #id, no id as “—”.";

export interface ShipmentChannelBadgeProps {
  channelId: bigint;
  /** The resolved channel, or undefined when the id resolved to nothing (or is still loading). */
  channel?: ShipmentChannel;
  /** `sm` (12px, the default) on a record; `md` (14px, its logo a step up) as a picker's option, at the field's size. */
  size?: "sm" | "md";
}

export function ShipmentChannelBadge({ channelId, channel, size = "sm" }: ShipmentChannelBadgeProps) {
  const { t } = useTranslation();

  if (channelId === 0n) {
    return (
      <Text as="span" color="fg.muted" data-testid="shipment-channel-badge-none">
        —
      </Text>
    );
  }

  if (!channel) {
    return (
      <Badge colorPalette="gray" variant="outline" data-testid={`shipment-channel-badge-unknown-${channelId}`}>
        #{channelId.toString()}
      </Badge>
    );
  }

  if (channel.isDeleted) {
    return (
      <HStack gap="1" display="inline-flex" data-testid={`shipment-channel-badge-${channel.code}`}>
        <Badge colorPalette="gray" variant="subtle" size={size} textDecoration="line-through">
          {channel.name}
        </Badge>
        <Text as="span" fontSize="xs" color="fg.muted" data-testid={`shipment-channel-badge-deleted-${channel.code}`}>
          {t("shipmentChannels.deleted")}
        </Text>
      </HStack>
    );
  }

  return (
    <Badge colorPalette="gray" size={size} gap={size === "md" ? "1.5" : undefined} data-testid={`shipment-channel-badge-${channel.code}`}>
      <BrandLogo courier={channel.code} size={size} />
      {channel.name}
    </Badge>
  );
}
