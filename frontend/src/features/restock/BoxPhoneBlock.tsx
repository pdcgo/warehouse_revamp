import type { ElementType, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { Truck } from "lucide-react";

import { BrandLogo, courierLogo } from "../../components/badges/BrandLogo";
import { CopyText } from "../../components/chrome/CopyText";
import type { ShipmentChannel } from "../../gen/warehouse/shipment/v1/shipment_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { PRESSABLE } from "../../lib/motion";
import { useHold } from "../../lib/useHold";
import { RestockTagChips } from "./RestockTagChips";
import type { RestockTag } from "./restockTags";

/** Who is at an end of the box: an icon, the name, and what stands after it. */
interface End {
  icon: ElementType;
  name: string;
  after?: ReactNode;
}

// ONE BOX COMING IN, ON A PHONE (the-phones-restock-card-is-held-to-select) — a restock, or a supplier's reshipping beside it:
//
//   ╭────────────────────────────────────────╮
//   │ #501 [Dalam Perjalanan]    29 Okt 13:05 │   #902 ↷ [Tiba]                21 Des 15:24
//   │ ⚇ Toko Melati                     ☺ Ani │   ▥ CV Cahaya Abadi           ⚇ Toko Melati
//   │                                         │   Restok #504             Tiba 23 Des 15:24
//   │ [JNE] JNE                    [3 produk] │   …
//   │       JNE0123456789 ⧉          [48 pcs] │
//   │ (Pecah Belah) (Prioritas) +2 lainnya    │
//   ╰────────────────────────────────────────╯
//
// A TAP PICKS IT for printing, and another lets it go — there is no box to tick: a picked card turns pale rose with a rose
// edge. HOLDING it opens it, where its acts are; the line above the list says both.
export function BoxPhoneBlock({
  id,
  number,
  status,
  createdAtUnix,
  from,
  by,
  line,
  channelId,
  channel,
  receipt,
  parcel,
  products,
  units,
  tags,
  resiTerm,
  found,
  picked,
  onPick,
  onOpen,
}: {
  /** Its test ids: `row`, `from`, `created-by`, `receipt`, `products`, `units`, `tags`. */
  id: (part: string) => string;
  /** Its number, as the list's # column draws it. */
  number: ReactNode;
  /** The status, and what stands after it. */
  status: ReactNode;
  createdAtUnix: bigint;
  /** Who sends it. */
  from: End;
  /** The other name beside it; left out when it is not known. */
  by?: End;
  /** A quiet line under the two. */
  line?: ReactNode;
  channelId: bigint;
  channel?: ShipmentChannel;
  receipt: string;
  /**
   * Drawn where the courier's tile and name are, for a box with no parcel — a created batch's *Buat Batch* badge over
   * *tanpa pengiriman* (the-selling-owner-creates-a-batch, point 5 part 3). The counts stay.
   */
  parcel?: ReactNode;
  products: number;
  units: bigint;
  tags: RestockTag[];
  /** The list's search term, where that search reads the resi — the matched piece is marked. */
  resiTerm?: string;
  /** What a search found it by that the card does not draw — its product, its order id. */
  found?: ReactNode;
  picked: boolean;
  /** A tap: picks it, or lets it go — or says why it cannot be picked. */
  onPick: () => void;
  /** A hold. */
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const hold = useHold(onOpen);
  const resi = receipt.trim();
  const courierName = channel?.name ?? (channelId > 0n ? `#${channelId}` : "—");

  return (
    <Stack
      gap="2.5"
      p="4"
      borderWidth="1px"
      borderRadius="md"
      data-testid={id("row")}
      data-picked={picked || undefined}
      {...PRESSABLE}
      // Over PRESSABLE's grey: a phone keeps the hover of the last touch, which would hide the colour just put on.
      {...(picked
        ? { bg: "brand.subtle", borderColor: "brand.solid", _hover: { bg: "brand.subtle" }, _active: { bg: "brand.subtle", scale: "0.99" } }
        : {})}
      {...hold}
      onClick={onPick}
    >
      <Flex align="center" gap="2" wrap="wrap">
        {number}
        {status}
        <Text fontSize="xs" color="fg.muted" ms="auto" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(createdAtUnix)}>
          {formatUnixDateTimeShort(createdAtUnix)}
        </Text>
      </Flex>

      <Flex align="center" justify="space-between" gap="3" fontSize="xs" data-testid={id("from")}>
        <Flex align="center" gap="1.5" minW="0">
          <Icon as={from.icon} boxSize="3.5" color="fg.muted" flexShrink={0} />
          <Span truncate>{from.name}</Span>
          {from.after}
        </Flex>
        {by && (
          <Flex align="center" gap="1.5" minW="0" maxW="50%" color="fg.muted" data-testid={id("created-by")}>
            <Icon as={by.icon} boxSize="3.5" flexShrink={0} />
            <Span truncate>{by.name}</Span>
            {by.after}
          </Flex>
        )}
      </Flex>

      {line}

      <Flex align="center" gap="3">
        {parcel ? (
          <Box flex="1" minW="0">
            {parcel}
          </Box>
        ) : (
          <>
            <Flex boxSize="11" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted">
              {channel && courierLogo(channel.code) ? <BrandLogo courier={channel.code} /> : <Icon as={Truck} boxSize="5" color="fg.muted" />}
            </Flex>
            <Box flex="1" minW="0">
              <Text fontWeight="bold" truncate textDecoration={channel?.isDeleted ? "line-through" : undefined}>
                {courierName}
              </Text>
              {resi !== "" && <CopyText value={resi} mono maxW="full" highlight={resiTerm} testId={id("receipt")} />}
            </Box>
          </>
        )}
        <Stack gap="1" align="flex-end" flexShrink={0}>
          <Badge colorPalette="gray" data-testid={id("products")}>
            {t("restock.inbound.productsBadge", { count: products })}
          </Badge>
          <Badge colorPalette="gray" data-testid={id("units")}>
            {t("restock.inbound.unitsBadge", { units: units.toString() })}
          </Badge>
        </Stack>
      </Flex>

      {found}

      <RestockTagChips tags={tags} line testId={id("tags")} />
    </Stack>
  );
}
