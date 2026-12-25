import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Icon, Span, Spacer, Stack, Text, chakra } from "@chakra-ui/react";
import { Truck, UserRound, Users } from "lucide-react";

import { BrandLogo, courierLogo } from "../../../components/badges/BrandLogo";
import { CopyText } from "../../../components/chrome/CopyText";
import { RowMenuButton } from "../../../components/chrome/RowMenu";
import { SearchMark } from "../../../components/chrome/SearchMark";
import { toaster } from "../../../components/feedback/Toaster";
import { FoundProduct } from "../../../components/products/FoundProduct";
import { CustomShipmentKindBadge, CustomShipmentStatusBadge, payerKey } from "../../../features/customShipment/CustomShipmentBadges";
import { CustomShipmentIdentityCard } from "../../../features/customShipment/CustomShipmentIdentityCard";
import type { CustomShipment } from "../../../features/customShipment/customShipments";
import { GoodsMissingBlockLine } from "../../../features/customShipment/GoodsMissing";
import { useCustomShipmentRowMenu } from "../../../features/customShipment/rowMenu";
import { CustomShipmentRowTags } from "../../../features/customShipment/tags/CustomShipmentRowTags";
import type { ShipmentChannel } from "../../../gen/warehouse/shipment/v1/shipment_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { PRESSABLE } from "../../../lib/motion";
import { isRecordNumber } from "../../../lib/searchHit";
import { useHold } from "../../../lib/useHold";
import { FoundRecipient } from "./FoundRecipient";

// ONE PARCEL ON THE WAREHOUSE'S PHONE — the restock list's card (RestockPhoneBlock), for a parcel going out:
//
//   #801 [Diminta] [🎁 Sampel]                          ⋯     which, where it has got to, its menu
//   👥 Toko Melati                           👤 Eko Prasetyo   the team it comes from, and who asked
//   [JNE]  JNE                                    [2 produk]   how it travels — courier, resi (or that there is none)
//          JNE0123… ⧉                              [5 pcs]    — and how much is in it
//   [Fragile] [Sampel VIP]                                    its tags — only while the list is filtered by tag
//   10 Nov 08:47                            [Dibayar gudang]  when it was asked for, and who pays the courier
//
// Neither its product names nor its recipient: those are read on the parcel's page — save the one the search found it by.
export function ParcelPhoneBlock({
  shipment,
  teamName,
  byName,
  courier,
  term,
  showTags,
  holds,
  picked,
  onPick,
  onOpen,
}: {
  shipment: CustomShipment;
  teamName: string;
  /** Who asked for it — "" when it is not known. */
  byName: string;
  courier: ShipmentChannel | undefined;
  /** The list's search term — what it matched is marked yellow. */
  term?: string;
  /** The list is filtered by tag, so each card shows its own. */
  showTags: boolean;
  /** Cards are picked here at all — by a tap; a hold opens. */
  holds: boolean;
  picked: boolean;
  /** Puts it in or lets it go — left out when it cannot be picked. */
  onPick?: () => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const id = shipment.id.toString();
  const menu = useCustomShipmentRowMenu(shipment, "warehouse");
  function pick() {
    if (onPick) onPick();
    else toaster.create({ type: "info", title: t("customShipment.bulk.notPickable") });
  }
  const hold = useHold(onOpen);
  const stop = (e: MouseEvent) => e.stopPropagation();
  const courierName = courier?.name ?? (shipment.shipmentChannelId > 0n ? `#${shipment.shipmentChannelId}` : "—");
  const pieces = shipment.items.reduce((sum, item) => sum + item.quantity, 0n);
  const final = shipment.status === "HANDED_OVER" || shipment.status === "CANCELLED";

  return (
    <Stack
      gap="2.5"
      p="4"
      minW="0"
      borderWidth="1px"
      borderRadius="md"
      data-testid={`custom-shipment-row-${id}`}
      data-picked={picked || undefined}
      {...PRESSABLE}
      {...(picked
        ? { bg: "brand.subtle", borderColor: "brand.solid", _hover: { bg: "brand.subtle" }, _active: { bg: "brand.subtle", scale: "0.99" } }
        : {})}
      {...(holds ? hold : {})}
      onClick={holds ? pick : onOpen}
    >
      <Flex align="center" gap="2" minW="0" wrap="wrap">
        <Text fontWeight="bold" flexShrink={0}>
          <SearchMark text={`#${id}`} term={isRecordNumber(shipment.id, term) ? `#${id}` : undefined} />
        </Text>
        <CustomShipmentStatusBadge status={shipment.status} />
        <CustomShipmentKindBadge kind={shipment.kind} />
        <Spacer />
        <RowMenuButton
          title={menu.title}
          items={menu.items}
          label={t("customShipment.actions.menu")}
          testId={`custom-shipment-actions-${id}`}
          menuTestId={`custom-shipment-row-menu-${id}`}
        />
      </Flex>

      <Flex align="center" justify="space-between" gap="3" fontSize="xs" data-testid={`custom-shipment-other-${id}`}>
        <Flex align="center" gap="1.5" minW="0">
          <Icon as={Users} boxSize="3.5" color="fg.muted" flexShrink={0} />
          <Span truncate>{teamName}</Span>
        </Flex>
        {byName && (
          <Flex align="center" gap="1.5" minW="0" maxW="50%" color="fg.muted">
            <Icon as={UserRound} boxSize="3.5" flexShrink={0} />
            <Span truncate>{byName}</Span>
          </Flex>
        )}
      </Flex>

      <GoodsMissingBlockLine shipment={shipment} />

      <Flex align="center" gap="3">
        <Flex boxSize="11" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted">
          {courier && courierLogo(courier.code) ? <BrandLogo courier={courier.code} /> : <Icon as={Truck} boxSize="5" color="fg.muted" />}
        </Flex>
        <Box flex="1" minW="0">
          <Text fontWeight="bold" truncate textDecoration={courier?.isDeleted ? "line-through" : undefined}>
            {courierName}
          </Text>
          {shipment.resi !== "" ? (
            <CopyText value={shipment.resi} mono maxW="full" testId={`custom-shipment-resi-${id}`} />
          ) : (
            <Text fontSize="xs" color="fg.muted" data-testid={`custom-shipment-resi-${id}`}>
              {t(final ? "customShipment.identity.noResiFinal" : "customShipment.identity.noResi")}
            </Text>
          )}
        </Box>
        <Stack gap="1" align="flex-end" flexShrink={0}>
          <Badge colorPalette="gray" data-testid={`custom-shipment-products-${id}`}>
            {t("restock.inbound.productsBadge", { count: shipment.items.length })}
          </Badge>
          <Badge colorPalette="gray" data-testid={`custom-shipment-units-${id}`}>
            {t("restock.inbound.unitsBadge", { units: pieces.toString() })}
          </Badge>
        </Stack>
      </Flex>

      {/* The card names neither, but the search reads both — so a card found by one says so. */}
      <FoundRecipient name={shipment.recipient.name} term={term} testId={`custom-shipment-found-recipient-${id}`} />
      <FoundProduct items={shipment.items} term={term} testId={`custom-shipment-found-product-${id}`} />

      {/* The tags' line shows only under a tag filter; the ⋯'s Ubah Tag opens its sheet either way. */}
      <Box display={showTags ? "contents" : "none"}>
        <CustomShipmentRowTags
          parcel={shipment}
          identity={<CustomShipmentIdentityCard shipment={shipment} testId={`custom-shipment-list-tag-parcel-${id}`} />}
          phone
          tags={menu.tags}
        />
      </Box>

      <Flex align="center" justify="space-between" gap="3">
        <Text fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={`custom-shipment-when-${id}`} title={formatUnixDateTimeShortHover(shipment.createdAtUnix)}>
          {formatUnixDateTimeShort(shipment.createdAtUnix)}
        </Text>
        <Badge colorPalette="gray" variant="subtle">
          {t(payerKey(shipment.payer, "selling"))}
        </Badge>
      </Flex>

      {/* The menu's dialogs — portalled, but a click in one bubbles through React's tree: it stops here. */}
      <chakra.span display="contents" onClick={stop}>
        {menu.dialog}
      </chakra.span>
    </Stack>
  );
}
